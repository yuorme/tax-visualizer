"""First-wave hand/table worksheet. Input is export.ts JSONL; see p736.md for source lines."""
import csv
import json
import sys

from worksheet import SOURCES, common, numeric_row, worker_payments

# Washington includes the cents-per-barrel and wholesale fees shown in p736.md.
WA_FUEL = [(181, .554 + 1.53 / 42 + .00939), (184, .565 + 1.54 / 42 + .00939)]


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
    workers = worker_payments(row["state"], row["filingUnit"])
    for adult, (gross, _, health, traditional) in zip(row["filingUnit"]["adults"], workers, strict=True):
        wages = gross - health - traditional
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


def first_rows(inputs):
    counties = wy_counties()
    for line in inputs:
        r = json.loads(line)
        if r["state"] not in PAYROLL:
            continue
        cells, _ = common(r, WA_FUEL if r["state"] == "WA" else None)
        bill = cells["property"]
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
        workers = sum(a["grossAnnualWages"] > 0 for a in r["filingUnit"]["adults"])
        payroll = workers * 2080 * (.0099 + .0003 + .1912) / 2 if r["state"] == "WA" else 0
        refund = wy_refund(r, bill, counties) if r["state"] == "WY" and not parcel else 0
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
        yield numeric_row(r, {**cells, "property": bill, "county-income": 0, "city-income": 0, **expected})


def main():
    fields = ("state", "profile", "tenure", "sales", "property", "federal_gasoline", "state_gasoline",
              "county-income", "city-income", *EXCLUDED)
    writer = csv.DictWriter(sys.stdout, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(first_rows(sys.stdin))


if __name__ == "__main__":
    main()
