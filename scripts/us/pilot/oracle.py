"""Run the external comparator on synthetic full-year wage households. See p1.md."""

import csv
import os
import sys
from importlib.metadata import version


def offline(event, args):
    if event in {"socket.connect", "socket.getaddrinfo", "socket.sendto"}:
        raise RuntimeError(f"Offline comparison attempted {event}")


sys.addaudithook(offline)
os.environ["HF_HUB_OFFLINE"] = "1"
if version("policyengine-us") != "2.162.1":
    raise RuntimeError("Use policyengine-us==2.162.1")
from policyengine_us import Simulation

# Each tuple gives gross pay, Section 125 premium and traditional deferral.
# Advanced also pays $1,200 after tax. Neither household itemizes.
cases = {
    "basic": [(49971, 7471, 0), (15000, 0, 0)],
    "advanced": [(110000, 3000, 8000), (37800, 0, 0)],
    "before": [(24771, 7471, 0), (9499, 0, 0)],
    "after": [(24771, 7471, 0), (9500, 0, 0)],
    "cap": [(185500, 1000, 0), (65501, 0, 0)],
}
year = 2026
situation = {k: {} for k in ("people", "tax_units", "marital_units", "families", "spm_units", "households")}
rows = []
for case, workers in cases.items():
    for state in ("TX", "CA", "NY"):
        key = f"{case}_{state}"
        rows.append((case, state))
        members = []
        for i, (gross, premium, deferral) in enumerate(workers):
            person = f"{key}_{i}"
            members.append(person)
            situation["people"][person] = {
                "age": {year: 37 - i * 2},
                "employment_income": {year: gross},
                "pre_tax_health_insurance_premiums": {year: premium},
                "traditional_401k_contributions": {year: deferral},
                "health_insurance_premiums": {year: 1200 if case == "advanced" and i == 1 else 0},
            }
        for entity in ("marital_units", "tax_units", "families", "spm_units", "households"):
            situation[entity][key] = {"members": members}
        situation["households"][key]["state_code"] = {year: state}
        situation["households"][key]["tenure_type"] = {year: "OWNED_OUTRIGHT"}
        bills = ({"TX": 4358.17, "CA": 2464.22, "NY": 3000} if case == "advanced"
                 else {"TX": 3960.96, "CA": 2239.62, "NY": 3880.34})
        situation["people"][members[0]]["real_estate_taxes"] = {year: bills[state]}

sim = Simulation(situation=situation)
columns = ("adjusted_gross_income", "income_tax", "eitc", "state_income_tax", "employee_social_security_tax",
           "employee_medicare_tax", "additional_medicare_tax", "ca_employee_state_disability_insurance_contribution",
           "ny_employee_paid_family_leave_contribution", "ny_employee_disability_benefits_contribution")
values = [sim.calculate(name, year, map_to="household") for name in columns]
out = csv.writer(sys.stdout, lineterminator="\n")
out.writerow(("case", "state", *columns))
for i, row in enumerate(rows):
    out.writerow((*row, *(f"{v[i]:.2f}" for v in values)))
