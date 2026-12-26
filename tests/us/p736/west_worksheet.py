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

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts/us/acceptance"))
from worksheet import SOURCES, common, numeric_row, retirement_receipts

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


def state_population(fips):
    lines = (SOURCES / "p4-w-population-west.txt").read_text().splitlines()
    return next(int(line.split("|")[-1]) for line in lines if line.startswith(f"040|{fips}|"))


def place_population(file):
    lines = (SOURCES / file).read_text().splitlines()
    return {line.split("|")[-2]: int(line.split("|")[-1]) for line in lines if line.startswith("162|")}


# Colorado employee fee per month, and whether a month of the given pay owes it (p1202-co.md).
CO_FEES = {
    "Denver city": (5.75, lambda pay: pay >= 500),
    "Glendale city": (5, lambda pay: pay >= 750),
    "Greenwood Village city": (2, lambda pay: pay >= 250),
    "Sheridan city": (3, lambda pay: pay > 500),
}


def co_occupational_fees(wages):
    """Twelve months of even pay for each worker, weighted by where residents live."""
    residents = place_population("p4-w-co-places.txt")
    total = sum(residents[city] * 12 * fee for pay in wages
                for city, (fee, owes) in CO_FEES.items() if owes(pay / 12))
    return total / state_population("08")


def default_city_rates():
    # Population-weight the annual city charge for the $75,000 single-worker benchmark.
    # Colorado's rate only replays the inputs of the pinned West capture (oracle.py).
    co = place_population("p4-w-co-places.txt")
    co_total = sum(co[city] * 12 * fee for city, (fee, _) in CO_FEES.items())
    return {"CO": co_total / state_population("08") / 75000}


def or_city_share(city):
    return place_population("p4-w-or-places.txt")[city] / state_population("41")


def or_eugene_payroll(workers):
    """Eugene's 0.44% of wages after pretax premiums and deferrals, weighted by its share of residents.

    Gross pay above 2,080 hours at $15.05 owes for January to June and at $15.55 for July to December.
    """
    owed = 0
    for gross, _, health, traditional in workers:
        halves = (gross > 15.05 * 2080) + (gross > 15.55 * 2080)
        owed += (gross - health - traditional) * .0044 * halves / 2
    return owed * or_city_share("Eugene city")


# Federal tax after credits that Oregon subtracts, for the two profiles its amount decides. IRS table rows:
# 2026 heads of household $23,350-$23,400: $1,770 + 12% of $5,675 = $2,451, less $2,200 for one child.
# 2026 joint $40,650-$40,700: $2,480 + 12% of $15,875 = $4,385.
OR_FEDERAL_SUBTRACTION = {"hoh-one-child": 251, "mfj-senior-working": 4385}


def or_portland_arts(row, workers, bill):
    """Portland's $50 for each adult, weighted by its share of residents, when Oregon taxable wages pass the limit.

    PCC 6.10: $20,000 single or $40,000 joint and head of household, after $5,680 or $2,840 per dependent.
    Every other profile stays on one side of the limit with no federal subtraction and with the largest, $8,750.
    The itemized total leaves out local payments, which are far smaller than any profile's distance to the limit.
    """
    unit = row["filingUnit"]
    adults, dependents = unit["adults"], len(unit["dependents"])
    single, joint = unit["filingStatus"] == "single", len(adults) == 2
    income = sum(gross - health - traditional for gross, _, health, traditional in workers)
    if not income:
        return 0
    limit = 20_000 + 5680 * dependents if single else 40_000 + 2840 * dependents
    standard = 2910 if single else 5820 if joint else 4685
    standard += sum(a["age"] >= 65 for a in adults) * (1000 if joint else 1200)
    itemized = bill + row["mortgageInterest"] + row["charity"]
    known = OR_FEDERAL_SUBTRACTION.get(row["profile"])
    least = income - max(standard, itemized) - (8750 if known is None else known)
    most = income - standard - (known or 0)
    assert (least > limit) == (most > limit), (row["profile"], least, most, limit)
    return 50 * sum(a["age"] >= 18 for a in adults) * or_city_share("Portland city") if least > limit else 0


def or_local_shares():
    lines = (SOURCES / "p4-w-population-west.txt").read_text().splitlines()
    counties = {line.split("|")[2]: int(line.split("|")[-1]) for line in lines if line.startswith("050|41|")}
    three_2025 = counties["005"] + counties["051"] + counties["067"]
    metro_text = (SOURCES / "p1157-or-metro-population.txt").read_text()
    metro_2020 = int(re.search(r"identifies the Metro population as ([\d,]+)", metro_text).group(1).replace(",", ""))
    c2020 = [
        int(m.group(1).replace(",", ""))
        for m in re.finditer(r"TOTAL POPULATION [\d,]+\s+100\.0% ([\d,]+)",
                             (SOURCES / "p1157-or-counties-2020.txt").read_text())
    ]
    assert len(c2020) == 3 and metro_2020 == 1_670_601 and sum(c2020) == 1_837_201
    state = state_population("41")
    return (three_2025 * (metro_2020 / sum(c2020))) / state, counties["051"] / state


def or_metro_multnomah(taxable_wages, single, shares):
    # Form MET-40 (2026: 1% over $128k/$205k) and Form MC-40 (1.5% over $125k/$200k + 1.5% over $250k/$400k).
    # Round MET-40 line 6 and MC-40 lines 6 and 7 separately half-up to whole dollars before weighting.
    metro_share, mult_share = shares
    m_thresh = 128_000 if single else 205_000
    p1_thresh = 125_000 if single else 200_000
    p2_thresh = 250_000 if single else 400_000
    metro = (max(0, taxable_wages - m_thresh) + 50) // 100
    pfa1 = (max(0, taxable_wages - p1_thresh) * 15 + 500) // 1000
    pfa2 = (max(0, taxable_wages - p2_thresh) * 15 + 500) // 1000
    return metro * metro_share + (pfa1 + pfa2) * mult_share


def nm_county_share():
    counties = {"001", "013", "028", "049"}
    lines = (SOURCES / "p4-w-population-west.txt").read_text().splitlines()
    eligible = sum(int(line.split("|")[-1]) for line in lines
                   if line.startswith("050|35|") and line.split("|")[2] in counties)
    return eligible / state_population("35")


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
    county_share = nm_county_share()
    or_shares = or_local_shares()
    for line in inputs:
        row = json.loads(line)
        state = row["state"]
        if state not in FUEL:
            continue
        cells, quantities = common(row, FUEL[state])
        unit, bill = row["filingUnit"], cells["property"]
        workers, house_value = quantities["workers"], quantities["valuation"]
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
        wages = [w[0] for w in workers]
        city_default = co_occupational_fees(wages) if state == "CO" else 0
        if state == "OR":
            withheld = or_eugene_payroll(workers)
            city_default = withheld + or_portland_arts(row, workers, bill)
        county_default = 0
        if state == "OR" and row["profile"] in ("single-high-itemizing", "mfj-high-itemizing"):
            # Both high-income Oregon profiles have zero federal tax subtraction and itemize on OR-A.
            single = unit["filingStatus"] == "single"
            agi = sum(gross - health - traditional for gross, _, health, traditional in workers)
            gifts = max(0, row["charity"] - int(agi * .005 + .5))
            itemized = int(bill + .5) + (row["mortgageInterest"] if row["tenure"] == "owner" else 0) + gifts
            # Paychecks withhold only Eugene's tax. The final OR-A also deducts Portland's and the county's.
            prelim_ti = agi - (itemized + int(withheld + .5))
            prelim_county = or_metro_multnomah(prelim_ti, single, or_shares)
            final_ti = agi - (itemized + int(city_default + prelim_county + .5))
            county_default = or_metro_multnomah(final_ti, single, or_shares)
        expected = {
            **cells, "property": bill,
            "county-income": 0,
            "city-income": 0,
            "default-local-refund": 0,  # No local refundable credit in the West launch localities.
            "default-county-income": county_default,
            "default-city-income": city_default,
            **programs,
        }
        assert row["county"] == {"CO": "ADAMS_COUNTY_CO", "OR": "BAKER_COUNTY_OR"}.get(state)
        yield numeric_row(row, expected)


def main():
    with open(sys.argv[1], newline="") as base:
        reader = csv.DictReader(base)
        writer = csv.DictWriter(sys.stdout, fieldnames=[*reader.fieldnames, *PROGRAMS], lineterminator="\n")
        writer.writeheader()
        writer.writerows(row for row in reader if row["state"] not in FUEL)
        writer.writerows(west_rows(sys.stdin))


if __name__ == "__main__":
    main()
