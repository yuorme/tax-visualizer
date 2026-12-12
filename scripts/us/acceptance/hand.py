"""First-wave hand/table worksheet. Input is export.ts JSONL; see p736.md for source lines."""
import csv
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

SOURCES = Path(__file__).resolve().parents[3] / "docs/verification/2026/sources"
# Tax Foundation January combined rates and state gasoline dollars per US gallon (first/second half).
# Washington includes the cents-per-barrel and wholesale fees shown in the verification note.
TABLE = {
    "AK": ("02", 1.82, .0895, .0895),
    "FL": ("12", 6.98, .40096, .40096),
    "NH": ("33", 0, .23746, .23746),
    "NV": ("32", 8.24, .23805, .23805),
    "SD": ("46", 6.11, .30, .30),
    "TN": ("47", 9.61, .274, .274),
    "TX": ("48", 8.20, .20, .20),
    "WA": ("53", 9.51, .554 + 1.53 / 42 + .00939, .565 + 1.54 / 42 + .00939),
    "WY": ("56", 5.56, .24, .24),
}


def sales_tables():
    # Three states per printed group (Wyoming stands alone), six family sizes per state.
    names = {"Florida": "FL", "Nevada": "NV", "South Dakota": "SD", "Tennessee": "TN",
             "Texas": "TX", "Washington": "WA", "Wyoming": "WY"}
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
                    continue
                lower, cells = re.split(r" (?:\$[\d,]+|or more) ", line, maxsplit=1)
                amounts = [int(n) for n in cells.split()]
                assert len(amounts) == 6 * len(headings)
                bands.append((int(lower[1:].replace(",", "")), amounts[index * 6:index * 6 + 6]))
            assert len(bands) == 19
            tables[names[name.strip()]] = (float(percent), bands)
    assert tables.keys() == set(names.values())
    return tables


def alaska_spending():
    # P4's normalized BLS observations. Interview and Diary have separate sample weights.
    packet = json.loads((SOURCES.parents[3] / "tests/us/p4-w/inputs/AK-alaska-spending.json").read_text())
    categories = {c["id"]: c for c in packet["categories"]}
    weights, amounts = defaultdict(float), defaultdict(float)
    for record in packet["records"]:
        cell = (min(4, max(0, int(record["incomeBeforeTaxes"] // 25000))), min(5, record["familySize"]))
        group = (*cell, record["survey"])
        weight = record["calendarWeight"]
        weights[group] += weight
        for key, cost in record["expenditures"].items():
            c = categories[key]
            amounts[group] += weight * record["annualizationFactor"] * cost * c["taxableFraction"] / (1 + c["includedSalesTaxRateFraction"])
    return {(band, size): sum(amounts[band, size, survey] / weights[band, size, survey] for survey in ("interview", "diary"))
            for band in range(5) for size in range(1, 6)}


def sales_tax(row, tables, alaska):
    state = row["state"]
    rate = TABLE[state][1]
    unit = row["filingUnit"]
    adults = unit["adults"]
    family = len(adults) + len(unit["dependents"])
    if not rate:
        return 0
    income = sum(a["grossAnnualWages"] + a.get("annualQualifyingPension", 0) for a in adults)
    if state == "AK":
        income += sum(a.get(kind, {}).get("gross", 0) for a in adults
                      for kind in ("socialSecurityBenefits", "railroadEquivalentBenefits"))
        return alaska[min(4, income // 25000), min(5, family)] * rate / 100
    # Schedule A line 1. Rebuild the launch premiums from the KFF fixture and the payer's wage cap.
    payer = unit.get("defaultPremiumPayerId", max(adults, key=lambda a: a["grossAnnualWages"])["id"])
    for a in adults:
        premium = a.get("annualHealthPremium", (7471 if family > 1 else 1672) if a["id"] == payer else 0)
        if a.get("healthPremiumTreatment", "section125") == "section125":
            income -= min(a["grossAnnualWages"], premium)
        income -= a.get("traditional401kAnnual", 0)
        benefit = a.get("socialSecurityBenefits", {})
        income += benefit.get("taxable", 0) + benefit.get("nontaxable", 0)
    income += unit.get("dependentCare", {}).get("excludedDependentCareBenefits", 0)
    heading, bands = tables[state]
    cells = next(cells for lower, cells in reversed(bands) if income >= lower)
    return cells[min(family, 6) - 1] * rate / heading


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


def wy_counties():
    def money(value):
        return float(value.replace("$", "").replace(",", "").strip())

    def table(filename):
        return csv.reader((SOURCES / filename).read_text().splitlines())

    limits = {r[0].strip(): (money(r[3]), money(r[6]))
              for r in table("p4-w-wy-median-income.txt") if len(r) == 7 and "$" in r[3] and "$" in r[6]}
    caps = {r[0].strip(): money(r[3]) for r in table("p4-w-wy-median-tax.txt") if len(r) == 4 and "$" in r[3]}
    counties = []
    for line in (SOURCES / "p4-w-population-west.txt").read_text().splitlines():
        if line.startswith("050|56|"):
            county, pop = line.split("|")[-2:]
            name = county.removesuffix(" County")
            full, partial = map(max, zip(limits[name], limits["Wyoming"]))
            counties.append((int(pop), full, partial, caps[name]))
    assert len(counties) == 23
    return counties


def household_income(row, social_security_field):
    income = 0
    for adult, worker in zip(row["filingUnit"]["adults"], row["workers"], strict=True):
        assert adult["id"] == worker["id"]
        wages = adult["grossAnnualWages"] - worker["traditional"]
        if worker["treatment"] == "section125":
            wages -= worker["premium"]
        benefits = adult.get("socialSecurityBenefits", {})
        income += wages + adult.get("annualQualifyingPension", 0) + benefits.get(social_security_field, 0)
    return income


def wy_refund(row, bill, counties):
    # Application, annual income report: line 9 total income plus nontaxable benefits.
    # No other income or adjustments in these profiles. Prior-year receipts use the launch input proxy.
    income = household_income(row, "gross")
    weighted = sum(pop * min(bill * .75, cap) * (1 if income <= full else .65 if income <= partial else 0)
                   for pop, full, partial, cap in counties)
    return weighted / sum(c[0] for c in counties)


# Each out-of-scope employee program has its own independent worksheet cell (P7 inventory).
PAYROLL = {
    "AK": "ak-other-employee-programs-zero", "FL": "fl-employee-program-default",
    "NH": "nh-no-mandatory-worker-premium", "NV": "nv-employee-payroll-zero",
    "SD": "sd-other-worker-payroll", "TN": "tn-employee-payroll-zero",
    "TX": "tx-employee-payroll-zero", "WA": "wa-ui-employee-zero", "WY": "wy-employee-payroll-zero",
}
EXCLUDED = (*PAYROLL.values(), "wa-workers-compensation-employee",
            "wy-property-tax-refund", "nh-low-moderate-property-relief")


def main():
    housing = census_housing()
    counties = wy_counties()
    tables, alaska = sales_tables(), alaska_spending()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("state", "profile", "tenure", "sales", "property", "federal_gasoline", "state_gasoline",
                     "county-income", "city-income", *EXCLUDED))
    for line in sys.stdin:
        r = json.loads(line)
        if r["state"] not in TABLE:
            continue
        fips, _, jan, jul = TABLE[r["state"]]
        # B25077 median value times B25090 aggregate tax / B25082 aggregate value.
        bill = (housing["B25077_E001"][fips] * housing["B25090_E001"][fips] / housing["B25082_E001"][fips]
                if r["tenure"] == "owner" else 0)
        # Rebuild the assumed assessment rolls from the profile facts and sources in p771.md.
        # Separate WY refund applications are unclaimed. NH DP-8 uses the filed AGI and pays separately.
        parcel = r.get("seniorResidence") and r["tenure"] == "owner"
        if parcel:
            bill = {
                "AK": (300000 - 150000) * .00992,
                "FL": (250000 - 25000 - 26411 - 50000) * .005 + (250000 - 25000) * .008,
                "NV": 300000 * .35 * .030,
                "SD": 180000 * .015,
                "TN": 300000 * .25 * .022,
                "TX": min((300000 - 140000 - 60000) * .010, 900) + 300000 * .006,
                "WA": 300000 * (1 - .60) * .006,
                "WY": 28500 * .50 * .070,
                "NH": (400000 - 240000) * .01436,
            }[r["state"]]
        gallons = r["miles"] * 1.609344 * r["litresPer100Km"] / 100 / 3.785411784
        workers = sum(a["grossAnnualWages"] > 0 for a in r["filingUnit"]["adults"])
        payroll = workers * 2080 * (.0099 + .0003 + .1912) / 2 if r["state"] == "WA" else 0
        refund = wy_refund(r, bill, counties) if r["state"] == "WY" and not parcel else 0
        amounts = (sales_tax(r, tables, alaska), bill, gallons * .184, gallons * (181 * jan + 184 * jul) / 365,
                   0, 0)
        # NH DP-8 lines 12-17 need the actual parcel and municipal equalization/rate to price an eligible owner.
        cap = 37000 if r["filingUnit"]["filingStatus"] == "single" else 47000
        needs_parcel = r["state"] == "NH" and r["tenure"] == "owner" and household_income(r, "taxable") <= cap
        expected = {PAYROLL[r["state"]]: 0}
        if r["state"] == "WA":
            expected["wa-workers-compensation-employee"] = payroll
        if r["state"] == "WY":
            expected["wy-property-tax-refund"] = refund
        if r["state"] == "NH" and not needs_parcel:
            expected["nh-low-moderate-property-relief"] = 0
        if needs_parcel and parcel:
            income = household_income(r, "taxable")
            bands = ((23100, 27800, 32400) if cap == 37000 else (29400, 35300, 41100))
            share = (1, .6, .4, .2)[sum(income >= start for start in bands)]
            tax = round(min(160000, 220000 * .648) * .99 / 1000, 2)
            expected["nh-low-moderate-property-relief"] = round(tax * share, 2)
        writer.writerow((*(r[k] for k in ("state", "profile", "tenure")), *(f"{v:.4f}" for v in amounts),
                         *(f"{expected[k]:.4f}" if k in expected else "" for k in EXCLUDED)))


if __name__ == "__main__":
    main()
