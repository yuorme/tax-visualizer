"""Add Midwest hand calculations to the phase-one + West acceptance ledger.

Read the launch JSONL on stdin. Use household facts and cached publisher tables;
the resolved costs, tax payments, worker calculations and return outputs are ignored.
"""

import csv
import json
import re
import sys
from collections import Counter
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from functools import cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts/us/acceptance"))
from worksheet import ROOT, SOURCES, common, numeric_row, retirement_receipts

STATES = "IL IN IA KS MI MN MO NE ND OH WI".split()
TESTS = Path(__file__).resolve().parents[1]
ZERO_PAYROLL = {state: f"{state.lower()}-other-worker-payroll" for state in STATES}
ZERO_PAYROLL["MN"] = "mn-other-payroll"
EXCLUDED_CREDITS = {
    "IN": ("in-lake-county",),
    "MI": ("mi-home-heating", "mi-farmland-preservation"),
    "MN": ("mn-homeowner-refund",),
    "ND": ("nd-income-return-housing-credit",),
    "NE": ("ne-community-college-credit",),
}
PROGRAMS = (*ZERO_PAYROLL.values(), "mn-paid-leave",
            *(name for credits in EXCLUDED_CREDITS.values() for name in credits),
            "in-acs-property-before-relief", "ks-homestead-deferred", "ks-homestead-no-prior-eitc",
            "ks-homestead-max-prior-eitc", "ks-safesr-deferred", "ks-svr-deferred",
            "ks-homestead-eitc-over-cutoff",
            "mo-st-louis-earnings-tax", "mo-property-relief-deferred")
# 2026 effective dates and gasoline-only state excises/fees. Whole-year rows
# use the EIA January/July totals or the official components cited in p736.md.
FUEL = {
    "IL": [(365, .483 + .003 + .008)],
    "IN": [(125, .36 + .01), (213, .01), (27, .37 + .01)],
    "IA": [(365, .30)],
    "KS": [(365, .24 + .01 + .0003)],
    "MI": [(365, .524 + .01)],
    "MN": [(365, .326 + .001), (123, .02)],  # Temporary fee on top of the full-year amounts.
    "MO": [(365, .295 + .0049)],
    "NE": [(365, .318 + .009)],
    "ND": [(365, .23 + .00025)],
    "OH": [(276, .385), (89, .0001)],
    "WI": [(365, .309 + .02)],
}


def extract(name, heading):
    """Read a CSV table that follows the provenance header in a cached extract."""
    lines = (SOURCES / name).read_text().splitlines()
    start = next(i for i, line in enumerate(lines) if line.startswith(heading))
    return csv.DictReader(lines[start:])


def whole(amount):
    return int(Decimal(str(amount)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def indiana_rates():
    ct40 = (SOURCES / "p414-in-ct40.txt").read_text()
    rates = {f"{2 * int(code) - 1:03d}": Decimal(rate)
             for code, rate in re.findall(r"^(\d\d) [A-Za-z .]+ (\.\d+)\*?$", ct40, re.M)}
    counties = {r["COUNTY"]: int(r["POPESTIMATE2025"])
                for r in extract("p4-mw-county-2025.txt", "SUMLEV,")
                if r["STATE"] == "18" and r["SUMLEV"] == "050"}
    assert rates.keys() == counties.keys()
    return rates, counties


def indiana_local(unit, wages, bill, annual_rent, tenure, rates, counties):
    # IT-40 Schedule 2 (housing and Social Security), Schedule 3 (exemptions),
    # IT-40 line 7, then CT-40 lines 1A–3A. Launch pensions are ordinary private.
    adults = unit["adults"]
    dependents = unit["dependents"]
    seniors = sum(a["age"] >= 65 for a in adults)
    pensions = sum(a.get("annualQualifyingPension", 0) for a in adults)
    taxable_ss = sum(a.get("socialSecurityBenefits", {}).get("taxable", 0) for a in adults)
    exemptions = 1000 * (len(adults) + len(dependents) + seniors)
    exemptions += 500 * seniors * (wages + pensions + taxable_ss < 40000)
    exemptions += sum(2500 if d["age"] == 0 else 1500 for d in dependents if d["age"] < 19)
    housing = min(2500, whole(bill)) if tenure == "owner" else min(3000, annual_rent)
    base = max(0, whole(wages + pensions + taxable_ss) - whole(taxable_ss) - exemptions - housing)
    filed = {county: whole(base * rate) for county, rate in rates.items()}
    average = sum(filed[county] * residents for county, residents in counties.items()) / sum(counties.values())
    return filed["001"], average


def city_rates():
    populations = {r["STATE"]: int(r["POPESTIMATE2025"])
                   for r in extract("p4-mw-county-2025.txt", "SUMLEV,") if r["SUMLEV"] == "040"}
    places = {(r["STATE"], r["NAME"].removesuffix(" city")): int(r["POPESTIMATE2025"])
              for r in extract("p4-mw-place-2025.txt", "SUMLEV,") if r["SUMLEV"] == "162"}
    table = (SOURCES / "p4-mw-mi-city-comparison.txt").read_text()
    mi = {name: (int(exemption.replace(",", "")), Decimal(rate)) for name, exemption, rate in re.findall(
        r"^([A-Za-z ]+)\n\nEffective Date of Ordinance.*?\nExemption Amount\n([\d,]+)\n"
        r"Exemption is prorated for part-year residency\n(?:Yes|No)\nResident Rate\n([\d.]+)%",
        table.replace("Pontaic", "Pontiac"), re.M | re.S)}
    # Use each city's instructions for resident rates and filed-dollar precision.
    mi["Saginaw"] = (750, Decimal("1.5"))
    assert len(mi) == 24
    mi_cities = [(city, places["26", city], exemption, rate)
                 for city, (exemption, rate) in mi.items()]
    mo_shares = [places["29", city] / populations["29"] for city in ("Kansas City", "St. Louis")]
    return mi_cities, populations["26"], mo_shares


def michigan_local(unit, wages, cities, population):
    # MCL 141.612 and .631–.632: covered wages and household exemptions.
    # Assume full-year residents working in their home cities. Use the age
    # exemption on this fixture for seniors, with no taxable retirement income.
    adults = unit["adults"]
    ordinary = len(adults) + len(unit["dependents"])
    senior = sum(a["age"] >= 65 for a in adults)
    total = Decimal(0)
    for city, residents, exemption, rate in cities:
        # The common form and Detroit, Flint, Highland Park and Port Huron round
        # all entries. Hudson's separate instructions list only ordinary exemptions.
        hudson = city == "Hudson"
        covered = Decimal(str(wages)) if hudson else whole(wages)
        taxable = max(0, covered - exemption * (ordinary if hudson else ordinary + senior))
        tax = (taxable * rate / 100).quantize(Decimal(".01") if hudson else Decimal(1), rounding=ROUND_HALF_UP)
        total += residents * tax
    return float(total / population)


def iowa_population(*, control=False):
    # The collector packet transcribes block headcounts and place controls.
    # Ignore its levy tables and join each school's ID to the certified rates.
    packet = json.loads((TESTS / "p4-mw/inputs/IA-local-income.json.fixture").read_text())
    rates = {r["district"]: int(float(r["total"]))
             for r in extract("p4-mw-r1-ia-certified-schools.txt", "district,")}
    ems_counties = {r["county"] for r in extract("p4-mw-ia-local-columns.txt", "county,") if r["emsPercent"] == "1"}
    groups = Counter()
    for county in packet["counties"]:
        area_by_id = {a["id"]: a for a in county["areas"]}
        block_pop = {b["id"]: b["residents"] for b in county["blocks"]}
        allocations = [(p["residents"], p["areaIds"]) for p in county["places"]]
        # The packet omits zero-population place controls. Include their historical
        # blocks (Pella in Mahaska County) in the county balance, regardless of ID.
        placed = {area_id for _, ids in allocations for area_id in ids}
        remainder = [area_id for area_id in area_by_id if area_id not in placed]
        if control:  # Reproduce the pinned p736-hand.csv before the #1037 correction.
            remainder = [i for i in remainder if "-remainder-" in i]
        allocations.append((county["residents"] - sum(pop for pop, _ in allocations), remainder))
        for residents, ids in allocations:
            old = {i: sum(block_pop[b] for b in area_by_id[i]["blockIds"]) for i in ids}
            total = sum(old.values())
            if not residents:
                continue
            if len(ids) == 1:
                assigned = {ids[0]: residents}
            else:
                assigned = {i: residents * n // total for i, n in old.items()}
                order = sorted(ids, key=lambda i: (-(residents * old[i] % total), i))
                for i in order[:residents - sum(assigned.values())]:
                    assigned[i] += 1
            for i, count in assigned.items():
                school = i.rsplit("-", 1)[-1]
                groups[rates[school], int(county["id"][-3:] in ems_counties)] += count
    assert sum(groups.values()) == packet["statePopulation"]
    return groups


def iowa_local(unit, wages, bill, sales, annual_gifts, mortgage_interest, groups):
    # IA 1040 uses the elected federal deduction, excludes Social Security
    # and qualifying pensions, and applies personal credits before line 19.
    status = unit["filingStatus"]
    adults, dependents = unit["adults"], unit["dependents"]
    seniors = sum(a["age"] >= 65 for a in adults)
    assert all(not a.get("annualQualifyingPension") or a["age"] >= 55 for a in adults)
    joint = status == "married-filing-jointly"
    standard = {"single": 16100, "head-of-household": 24150, "married-filing-jointly": 32200}[status]
    standard += seniors * (1650 if joint else 2050)
    standard += min(annual_gifts, 2000 if joint else 1000)
    exemption_credits = 40 * (len(adults) + len(dependents) + (status == "head-of-household"))
    exemption_credits += 20 * seniors
    # Schedule 1-A uses federal MAGI before Iowa's retirement exclusions.
    federal_magi = wages + sum(a.get("annualQualifyingPension", 0)
                              + a.get("socialSecurityBenefits", {}).get("taxable", 0) for a in adults)
    enhanced = sum(a["age"] >= 65 and a["eligibleSsn"] for a in adults) * max(
        0, 6000 - .06 * max(0, federal_magi - (150000 if joint else 75000)))

    def line18(deduction):
        # The low-income single and alternate tax calculations cannot raise the
        # ordinary tax. No modeled launch household owes the alternative amount.
        return max(0, whole((whole(wages) - whole(deduction) - whole(enhanced)) * .038) - exemption_credits)

    def levy(base, school, ems):
        return (base * (school + ems) + 50) // 100

    residents = sum(groups.values())
    charity = max(0, annual_gifts - .005 * wages)
    itemized_before_income_tax = mortgage_interest + charity + bill
    # Low-income launch cases take the standard deduction even after any
    # preliminary payment. The itemizers earn too much for Iowa refundable credits.
    if annual_gifts:
        preliminary = line18(itemized_before_income_tax)
        payment = preliminary + sum(levy(preliminary, *pair) * n for pair, n in groups.items()) / residents
    else:
        payment = 0
    salt_cap = max(10000, 40400 - max(0, wages - 505000) * .30)
    deduction = max(standard, mortgage_interest + charity + min(salt_cap, bill + max(sales, payment)))
    base = line18(deduction)
    school_tax = sum(levy(base, school, 0) * n for (school, _), n in groups.items())
    total_tax = sum(levy(base, *pair) * n for pair, n in groups.items())
    return (total_tax - school_tax) / residents, school_tax / residents


def kansas_homestead_refund(income, eitc_received, eligible_bill, rates):
    percent = next((pct for upper, pct in rates if whole(income + eitc_received) <= upper), 0)
    award = whole(min(whole(eligible_bill), 700) * percent / 100)
    return award if award >= 5 else 0


def kansas_credits(unit, wages, bill, rates):
    # K-40H lines 1–10, 12–15. The ordinary launch home value is below $350,000.
    # Treat the ACS bill as eligible general tax for the illustrative claim.
    adults = unit["adults"]
    children = [d for d in unit["dependents"] if d["age"] in range(1, 18) and d["monthsInHome"] == 12]
    pensions = sum(a.get("annualQualifyingPension", 0) for a in adults)
    receipts = retirement_receipts(unit)
    kansas_agi = wages + pensions
    income = kansas_agi + (receipts - pensions) / 2
    eligible_bill = bill if children or any(a["age"] >= 56 for a in adults) else 0

    def k40h(received):
        return kansas_homestead_refund(income, received, eligible_bill, rates)

    # Line 4 counts EITC actually received in 2026, including multiple returns.
    # The one-return 2025 IRS maximum is a scenario (Rev. Proc. 2024-40).
    max_prior = (649, 4328, 7152, 8046)[min(3, len(children))]
    no_prior, full_prior = k40h(0), k40h(max_prior)
    over_cutoff = k40h(max(0, rates[-1][0] + 1 - whole(income)))
    senior = any(a["age"] >= 66 for a in adults)
    if senior:
        # p852 launch parcel. No EITC receipts. One household chooses one form.
        pt = whole(bill * .75) if wages + receipts <= 25968 else 0
        svr = max(0, whole(bill) - 2600) if max(a["age"] for a in adults) >= 67 and kansas_agi <= 59436 else 0
        winner = max(no_prior, pt, svr)
        return {
            "ks-homestead-deferred": no_prior if winner == no_prior else 0,
            "ks-homestead-no-prior-eitc": no_prior,
            "ks-homestead-max-prior-eitc": full_prior,
            "ks-homestead-eitc-over-cutoff": over_cutoff,
            "ks-safesr-deferred": pt if pt > no_prior and pt >= svr else 0,
            "ks-svr-deferred": svr if svr > max(no_prior, pt) else 0,
        }
    return {
        "ks-homestead-deferred": no_prior if no_prior == over_cutoff else None,
        "ks-homestead-no-prior-eitc": no_prior,
        "ks-homestead-max-prior-eitc": full_prior,
        "ks-homestead-eitc-over-cutoff": over_cutoff,
        "ks-safesr-deferred": whole(bill * .75) if senior and wages + receipts <= 25968 else 0,
        "ks-svr-deferred": None if bill and senior and kansas_agi <= 59436 else 0,
    }


@cache
def ohio_groups():
    # The published #420 schedules are common inputs. Group equal SD 100 rates
    # separately from place/workplace pairs, retaining all untaxed residents.
    data = json.loads((ROOT / "data/us/2026/local/oh/schedules.json").read_text(), parse_float=Decimal)
    districts, places = Counter(), Counter()
    for area in data["population"]["areas"].values():
        school = data["schools"][area["school"]]
        assert school["effective"]["from"] <= "2026-01-01" and school["effective"]["through"] >= "2026-12-31"
        districts[school["base"], school["rate"]] += area["residents"]
        places[area["municipal"], area["workplace"]] += area["residents"]
    assert districts.total() == places.total() == 11900510
    return districts, places, data


def ohio_credit(credit, pay, workplace, resident):
    limit = whole(pay * credit["cap"])
    if "p420-rita-credits" in credit["evidence"]["sources"]:
        # Form 37, page 2. Column E feeds line 5c, then line 6 applies the factor.
        tentative = min(limit, workplace)
        return min(resident, whole(tentative * credit["factor"]))
    return min(resident, whole(workplace * credit["factor"]), limit)


def ohio_local(unit, workers, wages):
    # p1050-ohio-local.md. The launch households have adult workers, ordinary
    # private pensions, no medical adjustment and one exemption per person.
    districts, places, data = ohio_groups()
    adults = unit["adults"]
    assert all(a["age"] >= 18 for a in adults)
    pension = sum(a.get("annualQualifyingPension", 0) for a in adults)
    magi = wages + pension  # Taxable Social Security is removed in full.
    exemption = 2400 if magi <= 40000 else 2150 if magi <= 80000 else 1900 if magi < 500000 else 0
    traditional = max(0, magi - exemption * (len(adults) + len(unit["dependents"])))
    bases = {"traditional": traditional, "earned-income": min(wages, magi), "no-tax": 0}
    senior = 50 if any(a["age"] >= 65 for a in adults) else 0
    school = sum(count * max(0, whole(bases[kind] * rate) - senior)
                 for (kind, rate), count in districts.items())

    pay = sum(gross - premium for gross, _, premium, _ in workers)
    hill = magi if magi > 5000 else 0
    if pension > 500 and traditional < 100000:
        hill = max(0, hill - min(4000, pension))

    def charge(levy, base):
        period = levy["effective"]
        start = max(date(2026, 1, 1), date.fromisoformat(period["from"]))
        end = min(date(2026, 12, 31), date.fromisoformat(period["through"]))
        return whole(Decimal(base) * levy["rate"] * ((end - start).days + 1) / 365)

    municipal = 0
    for (place, job), count in places.items():
        city = data["municipalities"][place] if place else None
        resident = charge(city, hill if place == "76582" else pay) if city else 0
        assert not job or job in data["workplaces"] or job in data["unmatchedBoundaries"]
        workplace = charge(data["workplaces"][job], pay) if job in data["workplaces"] else 0
        offset = ohio_credit(city["credit"], pay, workplace, resident) if resident and workplace else 0
        municipal += count * (resident + workplace - offset)
    return school / districts.total(), municipal / places.total()


def midwest_rows(inputs, *, control=False):
    lincoln = {r["Taxing entity"]: Decimal(r["2025 levy"])
               for r in extract("p809-lincoln-levies.txt", "Taxing entity,")}
    college_levy, total_levy = lincoln["Southeast Community College"], lincoln["Total"]
    certificate = (SOURCES / "p809-ne-bill-credit.txt").read_text()
    credit, per = re.search(r"non-agland\) tax credit rate is \$([\d.]+) per \$([\d,]+)", certificate).groups()
    nonagland_rate = Decimal(credit) / Decimal(per.replace(",", ""))
    in_rates, in_counties = indiana_rates()
    mi_cities, mi_population, mo_shares = city_rates()
    ia_groups = iowa_population(control=control)
    ks_rates = [(int(r["Line 10 income through"]), int(r["Line 14 refund percent"]))
                for r in extract("p808-ks-k40h-2026.txt", "Line 10 income through,")]
    for line in inputs:
        row = json.loads(line)
        state, profile, tenure = (row[k] for k in ("state", "profile", "tenure"))
        if state not in STATES:
            continue
        unit = row["filingUnit"]
        cells, quantities = common(row, FUEL[state])
        workers = quantities["workers"]
        wages = sum(g - h - k for g, _, h, k in workers)
        bill, rent, valuation = cells["property"], quantities["rent"], quantities["valuation"]
        if "-senior-" in profile:
            # These are the p813 launch parcels, before any income-return property credit.
            if state == "IL":
                bill = (68000 - 10000 - 8000) * .060
            elif state == "MI":
                bill = 100000 * .030
            elif state == "OH":
                bill = (200000 - 29000) * .015
            elif state == "IA":
                bill = (100000 - 4850) * .010 + (100000 - 6500 - 4850) * .010
            elif state == "KS":
                bill = 25000 * .120
            elif state == "NE":
                # 2024 income of $70,000 exceeds both 2025 Form 458 ceilings.
                bill = float(valuation * total_levy / 100) - round(float(valuation * nonagland_rate), 2) - 800
            elif state == "MN":
                # 2025 M1PR lines 16–18, assumed timely receipt against this bill.
                gross_bill = 200000 * .020
                regular = min(3480, whole((gross_bill - 45000 * .02) * .68))
                bill = gross_bill - regular - whole(regular * .1488)
            elif state == "WI":
                bill = 200000 * .015
            elif state == "MO":
                bill = min(50000 * 85.679 / 1000, 2000)
        bill = bill if tenure == "owner" else 0
        sales_amount = cells["sales"]
        expected = {
            **cells, "property": bill,
            "county-income": 0, "city-income": 0, "default-local-refund": 0,
            ZERO_PAYROLL[state]: 0,
            **dict.fromkeys(EXCLUDED_CREDITS.get(state, ()), 0),
        }
        assert row["county"] == {"IN": "ADAMS_COUNTY_IN", "MO": "JACKSON_COUNTY_MO"}.get(state)
        if state == "IA":
            expected["county-income"], expected["city-income"] = iowa_local(
                unit, wages, bill, sales_amount, row["charity"], row["mortgageInterest"], ia_groups)
        elif state == "IN":
            if tenure == "owner" and "-senior-" in profile:
                # DLGF pp. 65–72. Preserve the ACS sensitivity alongside the assumed net parcel.
                expected["in-acs-property-before-relief"] = bill
                capped = min(226700 * .01, 107220 * .0217) - 150
                bill = min(capped - min(300, capped * .10), 2092.48 * 1.02)
                expected["property"] = bill
            adams, average = indiana_local(unit, wages, bill, rent, tenure, in_rates, in_counties)
            expected.update({"county-income": adams, "default-county-income": average})
        elif state == "KS":
            expected.update(kansas_credits(unit, wages, bill, ks_rates))
        elif state == "MI":
            assert not row["heatingClaim"]
            expected["city-income"] = michigan_local(unit, wages, mi_cities, mi_population)
        elif state == "MN":
            assert not row["homesteadReceipt"]
            expected["mn-paid-leave"] = sum(min(w[0], 185000) * .0044 for w in workers)
        elif state == "MO":
            # Missouri counts full Social Security in the MO-PTC income test.
            # These households either fail the claimant test or exceed the ceiling.
            joint = unit["filingStatus"] == "married-filing-jointly"
            ceiling = (53800 if joint else 42200) if tenure == "owner" else (43800 if joint else 38200)
            senior = any(a["age"] >= 65 for a in unit["adults"])
            assert not senior or wages + retirement_receipts(unit) > ceiling
            kansas_city = st_louis = wages * .01
            expected.update({"city-income": kansas_city, "default-county-income": 0,
                             "default-city-income": kansas_city * mo_shares[0] + st_louis * mo_shares[1],
                             "mo-st-louis-earnings-tax": st_louis,
                             "mo-property-relief-deferred": 0})
        elif state == "ND":
            assert not row["renterRefundClaim"]
        elif state == "NE" and tenure == "owner":
            # Table 18, Lancaster. Allocate the certified nonagland credit using Lincoln district 1's total levy.
            college = valuation * college_levy / 100
            applied_credit = valuation * nonagland_rate * college_levy / total_levy
            expected["ne-community-college-credit"] = whole(college - applied_credit)
        elif state == "OH":
            assert not row.get("medical") and all(premium == excluded for _, premium, excluded, _ in workers)
            expected["county-income"], expected["city-income"] = ohio_local(unit, workers, wages)
        expected.setdefault("default-county-income", expected["county-income"])
        expected.setdefault("default-city-income", expected["city-income"])
        yield numeric_row(row, expected)


def main():
    if sys.argv[1:] == ["--iowa-city"]:
        json.dump({"/".join(r[k] for k in ("state", "profile", "tenure")): r["city-income"]
                   for r in midwest_rows(sys.stdin)}, sys.stdout)
        return
    with open(sys.argv[1], newline="") as base:
        reader = csv.DictReader(base)
        writer = csv.DictWriter(sys.stdout, fieldnames=[*reader.fieldnames, *PROGRAMS], lineterminator="\n")
        writer.writeheader()
        writer.writerows(row for row in reader if row["state"] not in STATES)
        writer.writerows(midwest_rows(sys.stdin, control=True))


if __name__ == "__main__":
    main()
