"""Read export.ts JSON lines on stdin. Emit independently calculated 2026 liabilities."""

import argparse
import csv
import hashlib
import json
import math
import os
import sys
from copy import deepcopy
from functools import cache
from worksheet import KEY, STATES, generate, keyed
from importlib.metadata import version


def offline(event, args):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.sendto"}:
        raise RuntimeError(f"Offline comparison attempted {event}")


@cache
def simulation_type():
    # Input validation and tests can run offline without installing the model.
    sys.addaudithook(offline)
    os.environ["HF_HUB_OFFLINE"] = "1"
    for package, pin in (("policyengine-us", "2.162.1"), ("policyengine-core", "3.39.0")):
        if version(package) != pin:
            raise RuntimeError(f"Use {package}=={pin}")

    from policyengine_us import Simulation
    return Simulation


def simulate(situation):
    return simulation_type()(situation=situation)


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
            if row["state"] == "MO":
                data["mo_kansas_city_earnings_tax_taxable_earnings"] = (
                    person["grossAnnualWages"] - data["pre_tax_health_insurance_premiums"] - worker["traditional"]
                )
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
    # TC-90CB paid in 2026 uses the 2025 claim income and qualifying rent. PE evaluates
    # the renter worksheet in one period. Supply the published profile facts on those lines.
    claim = row.get("seniorResidence", {}).get("utRenterClaim")
    if row["state"] == "UT" and not owner and claim and row["seniorResidence"]["levies"]:
        situation["households"][key]["ut_homeowner_renter_relief_household_income"] = {year: claim["priorIncome"]}
        situation["people"][members[0]]["rent"] = {year: claim["priorQualifyingRent"]}
    situation["households"][key].update({"state_code": {year: row["state"]}, "tenure_type": {year: tenure}})
    if row["county"]:
        situation["households"][key]["county"] = {year: row["county"]}
    tax_unit = situation["tax_units"][key]
    if row["incomeTaxPayment"] is not None:
        # Use the same estimated payments, including deductible state-plan remittances. PE
        # still calculates the actual state, county/city and occupational liabilities independently.
        # Arkansas keeps its net payment. Other estimates use withholding before refundable credits.
        local = min(row["localPayment"], row["incomeTaxPayment"])
        tax_unit["state_withheld_income_tax"] = {year: row["incomeTaxPayment"] - local}
        tax_unit["local_income_tax"] = {year: local}
    if row["state"] == "AL":
        tax_unit["local_occupational_tax"] = {year: row["localPayment"]}
    if row["state"] == "WV" and "municipalServiceFee" in row:
        # A weekly service fee is an occupational charge outside Schedule A line 5a.
        tax_unit["local_occupational_tax"] = {year: row["municipalServiceFee"]}
    if row["state"] == "MI" and not row["heatingClaim"]:
        tax_unit["mi_home_heating_credit"] = {year: 0}
    if row["state"] == "MN" and not row["homesteadReceipt"]:
        tax_unit["mn_homestead_credit_refund"] = {year: 0}
    if row["state"] == "ND" and not row["renterRefundClaim"]:
        tax_unit["nd_renters_refund"] = {year: 0}
    return key


def capture(rows, statewide=False):
    situation = {k: {} for k in ("people", "marital_units", "tax_units", "spm_units", "families", "households")}
    keys = [add_household(situation, row) for row in rows]
    if statewide:
        for key, row in zip(keys, rows, strict=True):
            # Supply the benchmark charges and payments. Credits and refunds stay PE outputs.
            # The hand replacements are evaluated separately in scoreCase.
            unit = situation["tax_units"][key]
            occupational = row["state"] in {"KY", "CO"}
            fee = row["localPayment"] if occupational else 0
            if row["state"] == "PA":
                fee = row["localServicesTax"]
            unit["local_occupational_tax"] = {2026: fee}
            charge = row.get("localCharge", row["localPayment"])
            unit["local_income_tax_before_refundable_credits"] = {2026: 0 if occupational else charge}
    sim = simulate(situation)
    # Idaho's senior examples report no Part B premiums on 39R. PE imputes them even
    # at zero entered premiums. Supplying one flag defaults all peers to false, so
    # preserve PE's own enrollment for everyone outside these eight comparisons.
    no_part_b = {f"{key}_{a['id']}" for key, row in zip(keys, rows, strict=True)
                 if row["state"] == "ID" and row.get("seniorResidence")
                 for a in row["filingUnit"]["adults"]}
    if no_part_b:
        enrolled = sim.calculate("medicare_part_b_enrolled", 2026)
        for person, default in zip(sim.populations["person"].ids, enrolled, strict=True):
            situation["people"][person]["medicare_part_b_enrolled"] = {2026: person not in no_part_b and bool(default)}
        sim = simulate(situation)
    # Virginia permits either EITC election. When both give the same tax, the launch
    # household claims the refundable option. Price both PE elections before breaking its tie.
    va_keys = [key for key, row in zip(keys, rows, strict=True) if row["state"] == "VA"]
    if va_keys:
        units = {key: i for i, key in enumerate(sim.populations["tax_unit"].ids)}
        ref = sim.calculate("va_income_tax_if_claiming_refundable_eitc", 2026)
        nonref = sim.calculate("va_income_tax_if_claiming_non_refundable_eitc", 2026)
        for key in va_keys:
            i = units[key]
            situation["tax_units"][key]["va_claims_refundable_eitc"] = {2026: bool(ref[i] <= nonref[i])}
        sim = simulate(situation)
    columns = (
        "adjusted_gross_income", "taxable_income", "income_tax", "income_tax_refundable_credits", "eitc",
        "state_income_tax", "state_refundable_credits", "local_income_tax_before_refundable_credits",
        "household_refundable_local_tax_credits", "employee_social_security_tax", "employee_medicare_tax",
        "additional_medicare_tax", "employee_state_payroll_tax", "local_occupational_tax",
        "state_property_tax_refunds", "nj_anchor", "state_withheld_income_tax", "local_income_tax",
        "wv_sctc", "wv_homestead_excess_property_tax_credit", "tn_elderly_property_tax_relief",
        "wa_senior_disabled_property_tax_exemption", "mi_home_heating_credit", "ok_stc", "wi_homestead_credit",
        "state_and_local_sales_or_income_tax", "ks_nonrefundable_eitc", "mn_renters_credit", "vt_renter_credit", "nj_property_tax_relief", "md_montgomery_eitc",
    )
    # Programs exposed separately by both ledgers in states with multiple payroll charges.
    columns += (
        "or_employee_paid_leave_contribution", "or_employee_statewide_transit_tax",
        "wa_employee_paid_leave_contribution", "wa_employee_long_term_care_contribution",
        "ny_employee_paid_family_leave_contribution", "ny_employee_disability_benefits_contribution",
        "nj_employee_temporary_disability_insurance_contribution", "nj_employee_family_leave_insurance_contribution",
        "nj_employee_unemployment_insurance_contribution", "nj_employee_workforce_fund_contribution",
    )
    if statewide:
        columns += ("tax_unit_itemizes", "taxable_income_deductions", "salt_deduction", "additional_senior_deduction")
    values = {name: sim.calculate(name, 2026, map_to="household") for name in columns}
    index = {key: i for i, key in enumerate(sim.populations["household"].ids)}
    counties = sim.calculate("county_str", 2026)
    out = csv.writer(sys.stdout, lineterminator="\n")
    identifiers = (*KEY, "digest", "statewideDigest") if statewide else (*KEY, "digest")
    out.writerow((*identifiers, *columns))
    for key, row in zip(keys, rows, strict=True):
        i = index[key]
        if row["county"] and counties[i] != row["county"]:
            raise ValueError(f"Unmatched county at {key}: {counties[i]}")
        payment = row["incomeTaxPayment"]
        if payment is not None and not math.isclose(values["state_and_local_sales_or_income_tax"][i],
                                                   max(payment, row["salesTax"]), rel_tol=1e-6, abs_tol=.01):
            raise ValueError(f"Unmatched Schedule A payment at {key}")
        amounts = [float(values[name][index[key]]) for name in columns]
        if not all(map(math.isfinite, amounts)):
            raise ValueError(f"Non-finite oracle value at {key}")
        out.writerow((*(row[k] for k in identifiers), *(f"{v:.4f}" for v in amounts)))


def preliminary_payments(situation, year):
    sim = simulate(situation)
    taxes = sim.calculate("state_income_tax", year)
    return {key: max(0, math.floor(float(tax) + .5))
            for key, tax in zip(sim.populations["tax_unit"].ids, taxes, strict=True)}


def capture_supplement(rows, worksheet, region):
    """Price income taxes with statewide local payments; also isolate West's NM rebate."""
    hand = keyed(csv.DictReader(worksheet))
    states = ("CO", "NM", "OR") if region == "--west" else ("IN", "MO")
    # A blank county or city amount supplies no statewide payment to reprice.
    rows = [r for r in rows if r["state"] in states and
            (r["state"] == "NM" or
             all(hand[r["state"], r["profile"], r["tenure"]][f"default-{level}-income"]
                 for level in ("county", "city")))]
    situation = {k: {} for k in ("people", "marital_units", "tax_units", "spm_units", "families", "households")}
    keys = [add_household(situation, r) for r in rows]
    year = 2026
    # IN uses IT-40's AGI base. The MO preliminary federal deduction excludes
    # all income tax payments on Schedule A line 5a, so the state remittance
    # stays fixed. The final returns receive the statewide local payment.
    preliminary = deepcopy(situation) if region == "--west" else None
    if preliminary is not None:
        for key, row in zip(keys, rows, strict=True):
            if row["state"] == "OR":
                preliminary["tax_units"][key]["or_federal_tax_liability_subtraction"] = {year: 0}
        aligned = preliminary_payments(preliminary, year)
        # The regional CSV records charges only. Rebuild Oregon's Schedule A payments
        # from the same household facts as the full state worksheet.
        oregon = keyed(generate("OR", rows))
        # The pinned capture priced Colorado's city charge as a share of gross wages, deducted on Schedule A.
        # Later worksheets price it per worker outside Schedule A, so keep the captured input.
        sys.path.insert(0, str(STATES.parent))
        from west_worksheet import default_city_rates, or_eugene_payroll
        from worksheet import worker_payments
        co_rate = default_city_rates()["CO"]
    for key, row in zip(keys, rows, strict=True):
        state = row["state"]
        if state == "NM":
            continue
        sheet = hand[state, row["profile"], row["tenure"]]
        local = sum(float(sheet[f"default-{level}-income"]) for level in ("county", "city"))
        if state == "CO":
            local = round(sum(a["grossAnnualWages"] for a in row["filingUnit"]["adults"]) * co_rate, 4)
        paid = local
        if state == "OR":
            payment = oregon[state, row["profile"], row["tenure"]].get("default-local-payment")
            if payment:
                paid = float(payment)
        situation["tax_units"][key]["local_income_tax"] = {year: paid}
        if preliminary is not None:
            # Oregon paychecks withhold only Eugene's payroll tax. Portland, Metro and Multnomah bill later.
            prelim_local = or_eugene_payroll(worker_payments("OR", row["filingUnit"])) if state == "OR" else local
            preliminary["tax_units"][key]["local_income_tax"] = {year: prelim_local}
    if preliminary is not None:
        # Reprice the preliminary state payment for the West locality change.
        statewide = preliminary_payments(preliminary, year)
        for key, row in zip(keys, rows, strict=True):
            if row["state"] != "NM" and row["incomeTaxPayment"] is not None:
                unit = situation["tax_units"][key]
                payment = unit["state_withheld_income_tax"][year] + statewide[key] - aligned[key]
                unit["state_withheld_income_tax"] = {year: max(0, payment)}

    sim = simulate(situation)
    columns = ("income_tax", "state_income_tax")
    if region == "--west":
        columns += ("nm_low_income_comprehensive_tax_rebate",)
    amounts = [sim.calculate(name, year) for name in columns]
    index = {key: i for i, key in enumerate(sim.populations["tax_unit"].ids)}
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(("state", "profile", "tenure", "digest", *columns))
    for key, row in zip(keys, rows, strict=True):
        out.writerow((*(row[k] for k in ("state", "profile", "tenure", "digest")),
                      *(f"{v[index[key]]:.4f}" for v in amounts)))


def statewide_inputs(inputs, worksheet):
    hand = keyed(csv.DictReader(worksheet))
    for row in inputs:
        if not row["county"]:
            raise ValueError(f"No substituted locality for {row['state']}")
        key = tuple(row[k] for k in KEY)
        sheet = hand.pop(key)
        # The worksheet supplies remittances, never the final liability or a fitted difference.
        def amount(field):
            cell = sheet.get("default-" + field)
            if not cell:
                raise ValueError(f"Missing {key} {field}")
            value = float(cell)
            if not math.isfinite(value) or value < 0:
                raise ValueError(f"Invalid {key} {field}")
            return value
        county, city = amount("county-income"), amount("city-income")
        local = county + city
        state_paid = amount("state-payment")
        split = row["state"] == "PA"
        paid = amount("local-payment") if split or sheet.get("default-local-payment") else local
        amounts = [county, city, paid, state_paid]
        if split:
            # PA's local income is fully remitted. LST is billed separately outside line 5a.
            # Gross and its two parts are independently rounded to four decimals.
            fee = amount("lst")
            if abs(round(local * 10000) - round(paid * 10000) - round(fee * 10000)) > 1:
                raise ValueError(f"Invalid payment split at {key}")
            # The aligned PA return has zero local tax and the same state payment.
            if (row["localPayment"] != 0 or row["incomeTaxPayment"] is None or
                    abs(row["incomeTaxPayment"] - state_paid) >= .0001):
                raise ValueError(f"Invalid state payment at {key}")
            amounts.append(fee)
            row = dict(row, localServicesTax=fee)
            local = paid
        elif row["state"] == "NY":
            # NY itemizers deduct the city tax of the preliminary return. The final return's charge can
            # differ (#1180). The state payment must stay the aligned one, so nothing moves between them.
            if (row["localPayment"] != 0 or row["incomeTaxPayment"] is None or
                    not abs(row["incomeTaxPayment"] - state_paid) < .0001):
                raise ValueError(f"Invalid state payment at {key}")
            if not abs(row.get("statewidePayment", math.inf) - (state_paid + paid)) < .0001:
                raise ValueError(f"Invalid preliminary payment at {key}")
            row = dict(row, localCharge=local)
            local = paid
        elif row["state"] == "OR" and sheet.get("default-local-payment"):
            if paid < local:
                raise ValueError(f"Invalid Oregon payment split at {key}")
            row = dict(row, localCharge=local)
            local = paid
        elif paid != min(local, paid + state_paid):
            raise ValueError(f"Invalid payment split at {key}")
        # Keep the original case digest and separately bind the actual payment inputs.
        payload = "|".join([row["digest"], *(f"{v:.4f}" for v in amounts)])
        yield {**row, "localPayment": local, "incomeTaxPayment": paid + state_paid,
               "statewideDigest": hashlib.sha256(payload.encode("ascii")).hexdigest()}
    if hand:
        raise ValueError(f"Orphan worksheet: {next(iter(hand))}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    for flag in ("west", "midwest", "supplement"):
        mode.add_argument("--" + flag, type=argparse.FileType("r"))
    args = parser.parse_args()
    inputs = list(keyed(map(json.loads, sys.stdin)).values())
    if args.west or args.midwest:
        capture_supplement(inputs, args.west or args.midwest, "--west" if args.west else "--midwest")
    elif args.supplement:
        capture(list(statewide_inputs(inputs, args.supplement)), statewide=True)
    else:
        capture(inputs)
