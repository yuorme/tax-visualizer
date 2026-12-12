"""Read export.ts JSON lines on stdin. Emit independently calculated 2026 liabilities."""

import csv
import json
import math
import os
import sys
from importlib.metadata import version


def offline(event, args):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.sendto"}:
        raise RuntimeError(f"Offline comparison attempted {event}")


sys.addaudithook(offline)
os.environ["HF_HUB_OFFLINE"] = "1"
for package, pin in (("policyengine-us", "2.162.1"), ("policyengine-core", "3.39.0")):
    if version(package) != pin:
        raise RuntimeError(f"Use {package}=={pin}")

from policyengine_us import Simulation


def add_household(situation, row):
    year = row["year"]
    if year != 2026:
        raise ValueError(f"Unsupported tax year {year}")
    unit = row["filingUnit"]
    key = "_".join(row[k] for k in ("state", "profile", "tenure"))
    members = []
    spouses = []
    workers = {w["id"]: w for w in row["workers"]}
    care = {p["personId"]: p["netExpenses"] for p in unit.get("dependentCare", {}).get("persons", [])}
    for person in unit["adults"] + unit["dependents"]:
        pid = person["id"]
        member = f"{key}_{pid}"
        members.append(member)
        data = {
            "age": person["age"],
            "ssn_card_type": "CITIZEN" if person["eligibleSsn"] else "NONE",
            # No dividend is among the launch household's reported receipts.
            "ak_permanent_fund_dividend": 0,
            "takes_up_ssi_if_eligible": False,
        }
        if pid in workers:
            worker = workers[pid]
            spouses.append(member)
            data.update({
                "tax_unit_role_input": "HEAD" if len(spouses) == 1 else "SPOUSE",
                "employment_income": person["grossAnnualWages"],
                "pre_tax_health_insurance_premiums": worker["premium"] if worker["treatment"] == "section125" else 0,
                "health_insurance_premiums": worker["premium"] if worker["treatment"] == "after-tax" else 0,
                "traditional_401k_contributions": worker["traditional"],
                "roth_401k_contributions": worker["roth"],
                "social_security_retirement": person.get("socialSecurityBenefits", {}).get("gross", 0),
                "taxable_private_pension_income": person.get("annualQualifyingPension", 0),
            })
        else:
            data.update({
                "tax_unit_role_input": "DEPENDENT",
                "is_full_time_student": person["fullTimeStudent"],
                "pre_subsidy_childcare_expenses": care.get(pid, 0),
            })
            situation["marital_units"][member] = {"members": [member]}
        situation["people"][member] = {k: {year: v} for k, v in data.items()}

    owner = row["tenure"] == "owner"
    primary = {
        "primary_residence_value": row["homeValue"] if owner else 0,
        "rent": 0 if owner else row["rent"],
        "pre_subsidy_rent": 0 if owner else row["rent"],
        "deductible_mortgage_interest": row["mortgageInterest"] if owner else 0,
        "charitable_cash_donations": row["charity"],
        "other_medical_expenses": row["medical"],
    }
    # Missing owner bills are identified by the input digest and excluded from acceptance.
    if row["property"] is not None:
        primary["real_estate_taxes"] = row["property"] if owner else 0
    situation["people"][members[0]].update({k: {year: v} for k, v in primary.items()})
    situation["marital_units"][key] = {"members": spouses}
    for entity in ("families", "tax_units", "spm_units", "households"):
        situation[entity][key] = {"members": members}
    situation["spm_units"][key]["childcare_expenses"] = {year: sum(care.values())}
    # No marketplace enrolment or cash/food assistance is reported by these synthetic households.
    # PE otherwise imputes transfers that flow into state income tests and Oregon's federal tax subtraction.
    situation["spm_units"][key].update({
        "takes_up_tanf_if_eligible": {year: False},
        "takes_up_snap_if_eligible": {year: False},
    })
    situation["tax_units"][key]["takes_up_aca_if_eligible"] = {year: False}
    if row["state"] == "MN":
        situation["tax_units"][key]["mn_renters_credit_qualifying_crp"] = {year: not owner}
    if row["state"] == "ME":
        # Schedule PTFC line 5c estimates included utilities for the ACS gross-rent proxy.
        situation["tax_units"][key]["utilities_included_in_rent"] = {
            year: not owner and row["rentBasis"] == "acs-gross-rent-proxy"
        }
    # Both calculators use the same estimated combined general sales taxes paid on Schedule A.
    situation["tax_units"][key].update({
        "state_sales_tax": {year: row["salesTax"]},
        "local_sales_tax": {year: 0},
    })
    tenure = "RENTED" if not owner else "OWNED_WITH_MORTGAGE" if row["mortgageInterest"] else "OWNED_OUTRIGHT"
    situation["households"][key].update({"state_code": {year: row["state"]}, "tenure_type": {year: tenure}})
    return key


def capture(rows):
    situation = {k: {} for k in ("people", "marital_units", "tax_units", "spm_units", "families", "households")}
    keys = [add_household(situation, row) for row in rows]
    sim = Simulation(situation=situation)
    columns = (
        "adjusted_gross_income", "taxable_income", "income_tax", "income_tax_refundable_credits", "eitc",
        "state_income_tax", "state_refundable_credits", "local_income_tax_before_refundable_credits",
        "household_refundable_local_tax_credits", "employee_social_security_tax", "employee_medicare_tax",
        "additional_medicare_tax", "employee_state_payroll_tax", "local_occupational_tax",
        "state_property_tax_refunds", "nj_anchor", "state_withheld_income_tax", "local_income_tax",
        "wv_sctc", "wv_homestead_excess_property_tax_credit", "tn_elderly_property_tax_relief",
        "wa_senior_disabled_property_tax_exemption", "mi_home_heating_credit", "ok_stc", "wi_homestead_credit",
        "mn_renters_credit", "vt_renter_credit", "nj_property_tax_relief", "md_montgomery_eitc",
    )
    values = {name: sim.calculate(name, 2026, map_to="household") for name in columns}
    # Keep the independent run intact. A second run prices the filing with a common
    # Schedule A line 5a input so a payment proxy can be distinguished from a formula error.
    for key, row in zip(keys, rows, strict=True):
        payment = row["incomeTaxPayment"]
        if payment is not None:
            situation["tax_units"][key]["state_and_local_sales_or_income_tax"] = {
                2026: max(payment, row["salesTax"])
            }
    matched = Simulation(situation=situation)
    for variable in ("income_tax", "state_income_tax"):
        values[f"matched_payment_{variable}"] = matched.calculate(variable, 2026, map_to="household")
    columns = tuple(values)
    index = {key: i for i, key in enumerate(sim.populations["household"].ids)}
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(("state", "profile", "tenure", "digest", *columns))
    for key, row in zip(keys, rows, strict=True):
        amounts = [float(values[name][index[key]]) for name in columns]
        if not all(map(math.isfinite, amounts)):
            raise ValueError(f"Non-finite oracle value at {key}")
        out.writerow((*(row[k] for k in ("state", "profile", "tenure", "digest")), *(f"{v:.4f}" for v in amounts)))


if __name__ == "__main__":
    capture([json.loads(line) for line in sys.stdin])
