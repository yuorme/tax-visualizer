"""First-wave hand/table worksheet. Input is export.ts JSONL; see p736.md for source lines."""
import csv
import json
import sys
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
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("state", "profile", "tenure", "sales", "property", "federal_gasoline", "state_gasoline",
                     "county-income", "city-income", *EXCLUDED))
    for line in sys.stdin:
        r = json.loads(line)
        if r["state"] not in TABLE:
            continue
        fips, sales, jan, jul = TABLE[r["state"]]
        # B25077 median value times B25090 aggregate tax / B25082 aggregate value.
        bill = (housing["B25077_E001"][fips] * housing["B25090_E001"][fips] / housing["B25082_E001"][fips]
                if r["tenure"] == "owner" else 0)
        gallons = r["miles"] * 1.609344 * r["litresPer100Km"] / 100 / 3.785411784
        workers = sum(a["grossAnnualWages"] > 0 for a in r["filingUnit"]["adults"])
        payroll = workers * 2080 * (.0099 + .0003 + .1912) / 2 if r["state"] == "WA" else 0
        refund = wy_refund(r, bill, counties) if r["state"] == "WY" else 0
        amounts = (r["spending"] * sales / 100, bill, gallons * .184, gallons * (181 * jan + 184 * jul) / 365,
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
        writer.writerow((*(r[k] for k in ("state", "profile", "tenure")), *(f"{v:.4f}" for v in amounts),
                         *(f"{expected[k]:.4f}" if k in expected else "" for k in EXCLUDED)))


if __name__ == "__main__":
    main()
