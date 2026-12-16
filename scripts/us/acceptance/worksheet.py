"""Independent launch inputs shared by the regional and single-state worksheets."""
import csv
import json
import math
import re
import sys
from collections import defaultdict
from functools import cache
from pathlib import Path
from runpy import run_path

ROOT = Path(__file__).resolve().parents[3]
SOURCES = ROOT / "docs/verification/2026/sources"
STATES = ROOT / "tests/us/p736/states"
KEY = ("state", "profile", "tenure")
# USPS, FIPS and the spelling used in the publisher tables.
NAMES = dict(line.split(" ", 1) for line in """AL01 Alabama
AK02 Alaska
AZ04 Arizona
AR05 Arkansas
CA06 California
CO08 Colorado
CT09 Connecticut
DE10 Delaware
DC11 District of Columbia
FL12 Florida
GA13 Georgia
HI15 Hawaii
ID16 Idaho
IL17 Illinois
IN18 Indiana
IA19 Iowa
KS20 Kansas
KY21 Kentucky
LA22 Louisiana
ME23 Maine
MD24 Maryland
MA25 Massachusetts
MI26 Michigan
MN27 Minnesota
MS28 Mississippi
MO29 Missouri
MT30 Montana
NE31 Nebraska
NV32 Nevada
NH33 New Hampshire
NJ34 New Jersey
NM35 New Mexico
NY36 New York
NC37 North Carolina
ND38 North Dakota
OH39 Ohio
OK40 Oklahoma
OR41 Oregon
PA42 Pennsylvania
RI44 Rhode Island
SC45 South Carolina
SD46 South Dakota
TN47 Tennessee
TX48 Texas
UT49 Utah
VT50 Vermont
VA51 Virginia
WA53 Washington
WV54 West Virginia
WI55 Wisconsin
WY56 Wyoming""".splitlines())
FIPS = {key[:2]: key[2:] for key in NAMES}
CODES = {name: key[:2] for key, name in NAMES.items()}


def source(file):
    if Path(file).name != file or not file.endswith(".txt"):
        raise ValueError(f"Expected publisher extract: {file}")
    return (SOURCES / file).read_text()


@cache
def sales_tables():
    # IRS 2025 Schedule A, three states per group except Wyoming.
    tables = {}
    lines = source("p4-mw-irs-2025.txt").splitlines()
    for i, heading in enumerate(lines):
        if not heading.startswith("Income | "):
            continue
        cols = [cell.strip() for cell in heading.split("|")[1:]]
        for slot, (name, _, rate) in enumerate(zip(cols[::3], cols[1::3], cols[2::3])):
            if name not in CODES:
                continue
            bands = []
            for line in lines[i + 1:i + 20]:
                lower, _, *cells = [cell.strip() for cell in line.split("|")]
                amounts = tuple(float(cell) for cell in cells[slot * 6:slot * 6 + 6])
                assert len(amounts) == 6
                bands.append((int(lower[1:].replace(",", "")), amounts))
            assert len(bands) == 19 and CODES[name] not in tables
            tables[CODES[name]] = (float(rate[:-1]), bands)
    combined = {}
    for line in source("p4-mw-sales-2026.txt").splitlines():
        parts = [cell.strip() for cell in line.split("|")]
        name = parts[0].split(" (")[0]
        if len(parts) >= 6 and name in CODES:
            combined[CODES[name]] = float(parts[5].removesuffix("%"))
    assert combined.keys() == FIPS.keys() and tables.keys() == FIPS.keys() - {"AK", "DE", "MT", "NH", "OR"}
    return tables, combined


@cache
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


def retirement_receipts(unit):
    return sum(a.get("annualQualifyingPension", 0) + a.get("socialSecurityBenefits", {}).get("gross", 0)
               for a in unit["adults"])


@cache
def premiums():
    text = source("p4-fed-kff.txt")
    match = re.search(r"covered workers are \$([\d,]+) for single\s+coverage and \$([\d,]+) for family", text)
    return tuple(int(amount.replace(",", "")) for amount in match.groups())


def worker_payments(state, unit):
    # KFF worker contributions are scenario inputs. Compute them from the household
    # and raw overrides, including the payer, without reading the priced premium.
    adults = unit["adults"]
    default_payer = max(adults, key=lambda a: a["grossAnnualWages"])["id"]
    payer = unit.get("defaultPremiumPayerId", default_payer)
    single, family = premiums()
    default_premium = family if len(adults) + len(unit["dependents"]) > 1 else single
    workers = []
    for adult in adults:
        gross = adult["grossAnnualWages"]
        premium = min(gross, adult.get("annualHealthPremium", default_premium if adult["id"] == payer else 0))
        if state == "HI" and "annualHealthPremium" not in adult and gross >= 12 * 1387:
            premium -= max(0, min(premium, single) - .015 * gross)
        section125 = premium if adult.get("healthPremiumTreatment", "section125") == "section125" else 0
        traditional = adult.get("traditional401kAnnual", 0)
        workers.append((gross, premium, section125, traditional))
    return workers


def sales_tax(state, unit, workers):
    tables, rates = sales_tables()
    family = len(unit["adults"]) + len(unit["dependents"])
    if not rates[state]:
        return 0
    income = retirement_receipts(unit)
    if state == "AK":
        income += sum(a["grossAnnualWages"] + a.get("railroadEquivalentBenefits", {}).get("gross", 0)
                      for a in unit["adults"])
        return alaska_spending()[min(4, income // 25000), min(5, family)] * rates[state] / 100
    income += sum(g - health - k for g, _, health, k in workers)
    income += unit.get("dependentCare", {}).get("excludedDependentCareBenefits", 0)
    heading, bands = tables[state]
    cells = next(cells for lower, cells in reversed(bands) if income >= lower)
    return cells[min(family, 6) - 1] * rates[state] / heading


@cache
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


def housing(state):
    table, fips = census_housing(), FIPS[state]
    value = table["B25077_E001"][fips]
    return (value * table["B25090_E001"][fips] / table["B25082_E001"][fips],
            table["B25064_E001"][fips] * 12, value)


@cache
def mileage():
    def records(suffix):
        return (SOURCES / f"p4-mw-fhwa-{suffix}-2024.txt").read_text().splitlines()

    vm2, vm4, dl201 = (records(name) for name in ("vm2", "vm4", "drivers"))
    result = {}
    for name, state in CODES.items():
        def cells(lines):
            return [line.split(" | ")[1:] for line in lines
                    if line.split(" | ")[0].removesuffix(" (2)").replace("Dist. of Col.", "District of Columbia") == name]

        travel, = cells(vm2)
        rural, urban = cells(vm4)
        drivers, = cells(dl201)
        # VM-2 has seven road classes per geography and a subtotal. VM-4
        # groups interstate, other arterials and the remaining three classes.
        car_miles = 0
        for offset, share in ((0, rural), (8, urban)):
            volume = [int(n.replace(",", "")) if n != "-" else 0 for n in travel[offset:offset + 7]]
            by_class = [volume[0], sum(volume[1:4]), sum(volume[4:])]
            if not sum(volume):
                continue
            car_miles += sum(miles * (float(share[i + 1].replace("-", "0")) + float(share[i + 2].replace("-", "0"))) / 100
                             for miles, i in zip(by_class, (0, 7, 14), strict=True))
        result[state] = car_miles * 1_000_000 / int(drivers[-1].replace(",", ""))
    return result


@cache
def fuel():
    """EIA January and July gasoline column D. Use dated state schedules where fees differ."""
    text = source("p4-sa-eia-fuel.txt")
    tables = []
    for month, days in (("January", 181), ("July", 184)):
        section = text.split(f"SHEET: {month} 2026")[1].split("SHEET:")[0]
        table = {}
        for name, rate in re.findall(r"^A\d+=([^|]+)\| B\d+=.*?\| D\d+=([\d.E+-]+)", section, re.M):
            name = name.split("[")[0].strip()
            if name in CODES:
                table[CODES[name]] = (days, float(rate))
        tables.append(table)
    federal = float(re.search(r"^A4=Federal .*?E4=([\d.]+)", text, re.M)[1])
    return federal, {state: [table[state] for table in tables] for state in FIPS}


def common(row, schedule=None):
    state, unit = row["state"], row["filingUnit"]
    workers = worker_payments(state, unit)
    bill, rent, value = housing(state)
    # Distance-weighted NRCan proxy, at one decimal L/100 km.
    car, truck = 9.871 * 13261, 11.506 * 15180
    efficiency = round((7.7 * car + 10 * truck) / (car + truck), 1)
    gallons = mileage()[state] * len(workers) * 1.609344 * efficiency / 100 / 3.785411784
    federal, rates = fuel()
    cells = {"sales": sales_tax(state, unit, workers), "property": bill if row["tenure"] == "owner" else 0,
             "federal_gasoline": gallons * federal,
             "state_gasoline": gallons * sum(days * rate for days, rate in
                                             (rates[state] if schedule is None else schedule)) / 365}
    return cells, dict(workers=workers, valuation=value, rent=rent, gallons=gallons)


def numeric_row(row, cells):
    result = {k: row[k] for k in KEY}
    for name, amount in cells.items():
        if name in KEY or (amount is not None and (isinstance(amount, bool) or not math.isfinite(amount))):
            raise ValueError(f"Invalid worksheet cell {name}")
        result[name] = "" if amount is None else f"{amount:.4f}"
    return result


def keyed(rows):
    result = {}
    for row in rows:
        key = tuple(row[k] for k in KEY)
        if key in result:
            raise ValueError(f"Duplicate {key}")
        result[key] = row
    return result


def generate(state, inputs, folder=None):
    if state not in FIPS:
        raise ValueError(state)
    folder = folder or STATES / state
    module = folder / "worksheet.py"
    rows = [row for row in inputs if row["state"] == state]
    if any(row["year"] != 2026 for row in rows):
        raise ValueError("Expected 2026 inputs")
    calculate = run_path(str(module))["calculate"] if module.is_file() else None
    if not calculate:
        # Reuse reviewed regional arithmetic (including the dated fuel exceptions) when available.
        from hand import PAYROLL, first_rows
        sys.path.insert(0, str(STATES.parent))
        import west_worksheet
        import midwest_worksheet
        for region, generate_rows in ((PAYROLL, first_rows), (west_worksheet.FUEL, west_worksheet.west_rows),
                                      (midwest_worksheet.STATES, midwest_worksheet.midwest_rows)):
            if state in region:
                yield from generate_rows(map(json.dumps, rows))
                return
    for row in rows:
        # A state module receives only household facts and independent quantities.
        facts = {k: row[k] for k in (*KEY, "year", "filingUnit", "county", "seniorResidence", "caseFacts",
                                     "charity", "medical", "mortgageInterest") if k in row}
        cells, quantities = common(facts)
        if facts.get("seniorResidence", {}).get("levies") and facts["tenure"] == "owner":
            cells["property"] = None  # Requires the independent parcel worksheet.
        if calculate:
            cells.update(calculate(facts, quantities, cells.copy()))
        yield numeric_row(facts, cells)


def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("state", choices=FIPS)
    parser.add_argument("--merge", type=Path, help="merge by key into this table on stdout")
    parser.add_argument("--exceptions", type=Path, help="print only differences from this capture")
    args = parser.parse_args()
    rows = keyed(generate(args.state, map(json.loads, sys.stdin)))
    if not rows:
        parser.error("no inputs for state")
    if args.merge or args.exceptions:
        with (args.merge or args.exceptions).open(newline="") as file:
            previous = keyed(csv.DictReader(file))
        if args.exceptions:
            old = {k: v for k, v in previous.items() if k[0] == args.state}
            for k in sorted(rows.keys() | old.keys()):
                fields = rows.get(k, {}).keys() | old.get(k, {}).keys()
                changed = sorted(field for field in fields if rows.get(k, {}).get(field, "") != old.get(k, {}).get(field, ""))
                if changed or k not in rows:
                    print("/".join(k), *changed or ["missing"])
            return
        previous.update({k: {**previous.get(k, {}), **v} for k, v in rows.items()})
        rows = previous
    fields = list(dict.fromkeys(field for row in rows.values() for field in row))
    writer = csv.DictWriter(sys.stdout, fieldnames=fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows.values())


if __name__ == "__main__":
    main()
