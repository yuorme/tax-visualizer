"""Build the West worksheet from the launch household export and publisher tables.

Pass the phase-one hand CSV as the first argument and pipe the launch JSONL into
stdin. Only the household inputs are used. See p736.md for the source of each rate.
"""

import csv
import json
import re
import sys
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

SOURCES = Path(__file__).resolve().parents[3] / "docs/verification/2026/sources"
STATE_FIPS = {
    "AZ": "04", "CA": "06", "CO": "08", "HI": "15", "ID": "16",
    "MT": "30", "NM": "35", "OR": "41", "UT": "49",
}
# January combined retail rates, including the modeled GET/GRT pass-through.
SALES = {"AZ": 8.52, "CA": 8.99, "CO": 7.89, "HI": 4.50, "ID": 6.03,
         "MT": 0, "NM": 7.67, "OR": 0, "UT": 7.42}
# (Days in effect, dollars per US gallon). Upstream fuel fees assume full pass-through.
FUEL = {
    "AZ": [(365, .18 + .01)],
    "CA": [(181, .612 + .02 + .096 / 42), (184, .634 + .02 + .099 / 42)],
    "CO": [(181, .22 + .05 + .0125 + .006125 + .003125),
           (92, .22 + .06 + .0125 + .006125 + .003125),
           (92, .22 + .06 + .009375 + .006125 + .003125)],
    "HI": [(365, .16 + 1.05 / 42)],
    "ID": [(365, .32 + .01)],
    "MT": [(365, .33 + .0075)],
    "NM": [(365, .17 + 150 / 8000)],
    "OR": [(365, .40 + .001)],
    "UT": [(181, .379 + .0065), (184, .319 + .0065)],
}
ZERO_PAYROLL = {
    "AZ": "az-employee-payroll-zero",
    "CA": "ca-other-employee-payroll-zero",
    "ID": "id-employee-payroll-zero",
    "MT": "mt-employee-payroll-zero",
    "UT": "ut-employee-payroll-zero",
}
PROGRAMS = (
    *ZERO_PAYROLL.values(),
    "ca-state-disability", "co-famli", "hi-temporary-disability",
    "hi-prepaid-health-premium-limit", "hi-prepaid-health-worker-premium",
    "nm-workers-compensation-assessment",
    "or-paid-family-medical-leave", "or-statewide-transit", "or-workers-benefit-fund",
    "mt-property-tax-assistance", "nm-county-low-income-property-rebate",
    "nm-county-rebate-gross-wages", "nm-county-rebate-after-section125",
    "nm-low-income-comprehensive-rebate", "nm-line14-gross-wages", "nm-line14-after-section125",
    "default-county-income", "default-city-income", "default-local-refund",
)


def sales_tables():
    # Each printed group has three states side by side and six family sizes per state.
    names = {"Arizona": "AZ", "California": "CA", "Colorado": "CO", "Hawaii": "HI",
             "Idaho": "ID", "New Mexico": "NM", "Utah": "UT"}
    tables = {}
    for group in (SOURCES / "p4-w-irs-2025.txt").read_text().split("\nIncome ")[1:]:
        header, *lines = group.splitlines()
        headings = re.findall(r"([A-Za-z ]+?) [\d,]+ ([\d.]+)%", header)
        for index, (name, percent) in enumerate(headings):
            if name.strip() not in names:
                continue
            bands = []
            for line in lines:
                if not line.startswith("$"):
                    break
                lower, cells = re.split(r" (?:\$[\d,]+|or more) ", line, maxsplit=1)
                amounts = [int(n) for n in cells.split()]
                assert len(amounts) == 18
                bands.append((int(lower[1:].replace(",", "")), amounts[index * 6:index * 6 + 6]))
            assert len(bands) == 19
            tables[names[name.strip()]] = (float(percent), bands)
    assert tables.keys() == set(names.values())
    return tables


def sales_tax(state, tables, unit, workers):
    if not SALES[state]:
        return 0
    # Schedule A line 1: AGI plus nontaxable receipts. For these profiles the
    # taxable and nontaxable portions together are the gross SSA-1099 benefit.
    income = sum(gross - health - traditional for gross, _, health, traditional in workers)
    income += retirement_receipts(unit)
    family = len(unit["adults"]) + len(unit["dependents"])
    heading, bands = tables[state]
    cells = next(cells for lower, cells in reversed(bands) if income >= lower)
    return cells[min(family, 6) - 1] * SALES[state] / heading


def miles_per_driver(state):
    # Source transcriptions of FHWA VM-2, VM-4 and DL-201 include each road class.
    packet = Path(__file__).resolve().parents[1] / "p4-w/inputs" / f"{state}-driving.json"
    inputs = json.loads(packet.read_text())
    miles = sum(road["millionVehicleMiles"] * 1_000_000 * (road["carPercent"] + road["lightTruckPercent"]) / 100
                for road in inputs["roads"])
    return miles / inputs["licensedDrivers"]


def retirement_receipts(unit):
    return sum(a.get("annualQualifyingPension", 0) + a.get("socialSecurityBenefits", {}).get("gross", 0)
               for a in unit["adults"])


def census_housing():
    tables = {}
    for line in (SOURCES / "p4-sc-acs-housing.txt").read_text().splitlines():
        if line.startswith("GEO_ID|"):
            field = line.split("|")[1]
            tables[field] = {}
        elif line.startswith("0400000US"):
            geo, estimate, *_ = line.split("|")
            tables[field][geo[-2:]] = int(estimate)
    return tables


def state_population(fips):
    lines = (SOURCES / "p4-w-population-west.txt").read_text().splitlines()
    return next(int(line.split("|")[-1]) for line in lines if line.startswith(f"040|{fips}|"))


def place_population(file):
    lines = (SOURCES / file).read_text().splitlines()
    return {line.split("|")[-2]: int(line.split("|")[-1]) for line in lines if line.startswith("162|")}


def default_city_rates():
    co = place_population("p4-w-co-places.txt")
    oregon = place_population("p4-w-or-places.txt")
    # Population-weight the annual city charge for the $75,000 single-worker benchmark.
    co_monthly = {"Denver city": 5.75, "Glendale city": 5, "Greenwood Village city": 2, "Sheridan city": 3}
    co_total = sum(co[city] * 12 * charge for city, charge in co_monthly.items())
    or_total = oregon["Portland city"] * 50 + oregon["Eugene city"] * (.0044 * 75000)
    return {"CO": co_total / state_population("08") / 75000, "OR": or_total / state_population("41") / 75000}


def nm_county_share():
    counties = {"001", "013", "028", "049"}
    lines = (SOURCES / "p4-w-population-west.txt").read_text().splitlines()
    eligible = sum(int(line.split("|")[-1]) for line in lines
                   if line.startswith("050|35|") and line.split("|")[2] in counties)
    return eligible / state_population("35")


def worker_payments(state, unit):
    # KFF worker contributions are scenario inputs. Compute them from the household
    # and raw overrides, including the payer, without reading the priced premium.
    adults = unit["adults"]
    default_payer = max(adults, key=lambda a: a["grossAnnualWages"])["id"]
    payer = unit.get("defaultPremiumPayerId", default_payer)
    default_premium = 7471 if len(adults) + len(unit["dependents"]) > 1 else 1672
    workers = []
    for adult in adults:
        gross = adult["grossAnnualWages"]
        premium = min(gross, adult.get("annualHealthPremium", default_premium if adult["id"] == payer else 0))
        if state == "HI" and "annualHealthPremium" not in adult and gross >= 12 * 1387:
            premium -= max(0, min(premium, 1672) - .015 * gross)
        section125 = premium if adult.get("healthPremiumTreatment", "section125") == "section125" else 0
        traditional = adult.get("traditional401kAnnual", 0)
        workers.append((gross, premium, section125, traditional))
    return workers


def mt_ptap(unit, workers, house_value, bill):
    if not bill:
        return 0
    income = sum(gross - health - traditional for gross, _, health, traditional in workers)
    income += sum(a.get("annualQualifyingPension", 0) + a.get("socialSecurityBenefits", {}).get("taxable", 0)
                  for a in unit["adults"])
    limits = (14286, 19532, 29037) if unit["filingStatus"] == "single" else (19249, 29085, 38917)
    reduction = next((r for limit, r in zip(limits, (80, 50, 30)) if income <= limit), 0)
    if not reduction:
        return 0

    # ARM 42.19.206 separates the eligible and excess effective assessments.
    # All launch homes are below $756,000, so only the first two tiers apply.
    assert house_value <= 756000
    first_tier = 378000
    eligible = min(418000, house_value)

    def whole(amount):
        return amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP)

    def taxable(market_value, first_tier_value, remaining_percent):
        tier_rates = [whole(Decimal(rate * remaining_percent) / 100) for rate in (76, 90)]
        assessed = whole(first_tier_value * tier_rates[0] / 10000)
        assessed += whole((market_value - first_tier_value) * tier_rates[1] / 10000)
        effective_rate = whole(assessed * 10000 / market_value)
        return whole(market_value * effective_rate / 10000)

    baseline = taxable(house_value, min(first_tier, house_value), 100)
    reduced = taxable(eligible, min(first_tier, eligible), 100 - reduction)
    if house_value > eligible:
        reduced += taxable(house_value - eligible, max(0, first_tier - eligible), 100)
    return bill * float(1 - reduced / baseline)


def nm_rebates(unit, workers, bill, county_share):
    field = "nm-county-low-income-property-rebate"
    # PIT-RC lines 4 and 5 include gross pensions and Social Security.
    income = sum(w[0] for w in workers) + retirement_receipts(unit)
    after_section125 = income - sum(w[2] for w in workers)
    exemptions = len(unit["adults"]) + len(unit["dependents"]) + 2 * sum(a["age"] >= 65 for a in unit["adults"])
    # NMSA 7-2-14(D), (F): inclusive upper bound, exemption column, September CPI-U.
    law = (SOURCES / "p4-w-nm-rebate-law.txt").read_text().split("Over Over 1 2 3 4 5 More")[1].split("E. If")[0]
    bands = [list(map(int, line.replace(",", "").replace("$", "").strip(".").split()))
             for line in law.splitlines() if re.match(r"^(\$ 0|[\d,]+ )", line)]

    def line14(mgi):
        for _, upper, *amounts in bands:
            if mgi <= upper:
                return amounts[min(exemptions, 6) - 1] * 324800 // 274310
        return 0

    def award(mgi):
        rates = (.75, .70, .65, .60, .55, .50, .45, .40, .35)
        rate = next((r for limit, r in zip(range(8000, 24001, 2000), rates) if mgi <= limit), 0)
        return min(350, int(int(bill + .5) * rate + .5)) * county_share

    full_wage_award = award(income)
    reduced_wage_award = award(after_section125)
    gross14, net14 = line14(income), line14(after_section125)
    amounts = {"nm-line14-gross-wages": gross14, "nm-line14-after-section125": net14}
    if gross14 == net14:
        amounts["nm-low-income-comprehensive-rebate"] = gross14
    if full_wage_award == reduced_wage_award:
        amounts[field] = full_wage_award
    else:
        amounts.update({"nm-county-rebate-gross-wages": full_wage_award,
                        "nm-county-rebate-after-section125": reduced_wage_award})
    return amounts


def program_amounts(state, unit, workers, house_value, bill, county_share):
    active = sum(gross > 0 for gross, *_ in workers)
    amounts = {ZERO_PAYROLL[state]: 0} if state in ZERO_PAYROLL else {}
    if state == "CA":
        amounts["ca-state-disability"] = .013 * sum(gross - health for gross, _, health, _ in workers)
    if state == "CO":
        amounts["co-famli"] = .0088 / 2 * sum(min(gross, 184500) for gross, *_ in workers)
    if state == "HI":
        amounts["hi-temporary-disability"] = sum(
            52 * min(.005 * min((gross - health) / 52, 1500.21), 7.50) for gross, _, health, _ in workers)
        amounts["hi-prepaid-health-premium-limit"] = 0
        amounts["hi-prepaid-health-worker-premium"] = sum(w[1] for w in workers)
    if state == "MT":
        amounts["mt-property-tax-assistance"] = mt_ptap(unit, workers, house_value, bill)
    if state == "NM":
        amounts["nm-workers-compensation-assessment"] = active * 4 * 2.25
        amounts.update(nm_rebates(unit, workers, bill, county_share))
    if state == "OR":
        amounts["or-paid-family-medical-leave"] = .006 * sum(
            min(gross - health, 184500) for gross, _, health, _ in workers)
        amounts["or-statewide-transit"] = .001 * sum(gross - health - traditional
                                                   for gross, _, health, traditional in workers)
        amounts["or-workers-benefit-fund"] = .009 * 2080 * active
    return amounts


def west_rows(inputs):
    housing = census_housing()
    city_rates = default_city_rates()
    county_share = nm_county_share()
    sales = sales_tables()
    mileage = {state: miles_per_driver(state) for state in STATE_FIPS}
    # NRCan 2023 gasoline stock × distance, rounded to the proxy's one decimal place.
    car_km, truck_km = 9.871 * 13261, 11.506 * 15180
    efficiency = round((7.7 * car_km + 10.0 * truck_km) / (car_km + truck_km), 1)
    for line in inputs:
        row = json.loads(line)
        state = row["state"]
        if state not in STATE_FIPS:
            continue
        fips = STATE_FIPS[state]
        house_value = housing["B25077_E001"][fips]
        bill = (house_value * housing["B25090_E001"][fips] / housing["B25082_E001"][fips]
                if row["tenure"] == "owner" else 0)
        unit = row["filingUnit"]
        miles = mileage[state] * len(unit["adults"])
        gallons = miles * 1.609344 * efficiency / 100 / 3.785411784
        workers = worker_payments(state, unit)
        programs = program_amounts(state, unit, workers, house_value, bill, county_share)
        if state in {"AZ", "CA", "CO", "HI", "ID", "MT", "NM", "OR", "UT"} and row.get("seniorResidence", {}).get("levies") and row["tenure"] == "owner":
            # Rebuild the assumed rolls from the assessor forms, independently of the resolved bill.
            bill = {
                "HI": (760000 - 160000) * .0035,
                "CA": (200000 - 7000) * .010,
                "OR": 150000 * .012,
                "CO": (400000 - 100000) * (.0705 * .040 + .0625 * .035),
                "AZ": (20000 * .080 + 20000 * .080) / 2,
                "ID": 200000 * .010 - 1500,
                "MT": 300000 * .0015 * .600,
                "NM": 80000 * .020,
                "UT": 400000 * (.55 - .20) * .010 - 835,
            }[state]
            if state == "MT":
                programs["mt-property-tax-assistance"] = 0  # Already included in the net levy.
        expected = {
            "sales": sales_tax(state, sales, unit, workers),
            "property": bill,
            "federal_gasoline": gallons * .184,
            "state_gasoline": gallons * sum(days * rate for days, rate in FUEL[state]) / 365,
            "county-income": 0,
            "city-income": 0,
            "default-local-refund": 0,  # No local refundable credit in the West launch localities.
            "default-county-income": 0,
            "default-city-income": sum(w[0] for w in workers) * city_rates.get(state, 0),
            **programs,
        }
        assert row["county"] == {"CO": "ADAMS_COUNTY_CO", "OR": "BAKER_COUNTY_OR"}.get(state)
        yield dict(state=state, profile=row["profile"], tenure=row["tenure"],
                   **{key: f"{value:.4f}" for key, value in expected.items()})


def main():
    with open(sys.argv[1], newline="") as base:
        reader = csv.DictReader(base)
        writer = csv.DictWriter(sys.stdout, fieldnames=[*reader.fieldnames, *PROGRAMS], lineterminator="\n")
        writer.writeheader()
        writer.writerows(row for row in reader if row["state"] not in STATE_FIPS)
        writer.writerows(west_rows(sys.stdin))


if __name__ == "__main__":
    main()
