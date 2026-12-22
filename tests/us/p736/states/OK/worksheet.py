"""Oklahoma 2026, limited to the 15 launch households and their two tenures."""
from functools import cache
from pathlib import Path
from math import ceil

SOURCES = Path("docs/verification/2026/sources")
TABLES = "p736-ok-tables.txt"


@cache
def bands(source, width):
    result = []
    for line in (SOURCES / source).read_text().replace(",", "").splitlines():
        cells = line.split()
        if len(cells) == width and all(c.isdigit() for c in cells):
            result.append(tuple(map(int, cells)))
    return result


def lookup(source, width, income, column):
    match, = [row for row in bands(source, width) if row[0] <= income < row[1]]
    return match[2 + column]


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    adults, kids = unit["adults"], unit["dependents"]
    assert not row["county"] and not row["medical"]
    assert all(k["eligibleSsn"] and k["monthsInHome"] == 12 and
               k["childTaxCreditQualifyingChild"] and k["eitcQualifyingChild"] for k in kids)
    assert "okPriorYearEic" not in unit and not unit.get("okOtherReceipts")
    joint = len(adults) == 2
    people = len(adults) + len(kids)
    senior = any(a["age"] >= 65 for a in adults)
    before = sum(g - k for g, _, _, k in quantities["workers"])
    wages = before - sum(h for _, _, h, _ in quantities["workers"])
    pension = [a.get("annualQualifyingPension", 0) for a in adults]
    benefits = sum(a.get("socialSecurityBenefits", {}).get("gross", 0) for a in adults)

    # County Form 994. Frozen assessment already includes ordinary homestead.
    if row["tenure"] == "owner" and senior:
        parcel = row["seniorResidence"]
        levy, = parcel["levies"]
        extra = 1_000 if parcel["priorRefundIncome"] <= 30_000 else 0
        cells["property"] = (levy["taxableValue"] - extra) * levy["mills"] / 1_000

    # Federal Schedule 1-A and Schedule A. The only itemizers here take line 5a income.
    # The state calculation can precede the federal one for them (AGI > $100,000).
    status = unit["filingStatus"]
    assert status in ("single", "head-of-household", "married-filing-jointly")
    head = status == "head-of-household"
    agi = wages + sum(pension) + sum(a.get("socialSecurityBenefits", {}).get("taxable", 0)
                                     for a in adults)
    older = sum(a["age"] >= 65 for a in adults)
    standard = (32_200 if joint else 24_150 if head else 16_100) + older * (1_650 if joint else 2_050)
    enhanced = older * max(0, 6_000 - .06 * max(0, agi - (150_000 if joint else 75_000)))
    # Form 511-A, D and H. Federal AGI precludes any additional age exemptions.
    if senior:
        assert wages + sum(pension) > (25_000 if joint else 15_000)
        assert agi > (25_000 if joint else 15_000)
    income = wages + sum(max(0, p - 10_000) for p in pension)
    deduction = 12_700 if joint else 9_350 if head else 6_350
    fed_deduction = standard + enhanced
    if row["charity"]:
        assert agi > 100_000 and not senior
        gifts = row["charity"] - .005 * agi
        expenses = row["mortgageInterest"] + cells["property"]
        deduction = int(gifts + min(17_000, expenses) + .5)
    taxable = max(0, income - deduction - 1_000 * people)
    if taxable < 95_000:
        tax = lookup(TABLES, 4, taxable, int(status != "single"))
    else:
        tax = (3_845 if joint else 4_060) + (45 * (taxable - 95_000) + 500) // 1_000
    if row["charity"]:
        assert tax > cells["sales"] and tax + cells["property"] < 40_000
        fed_deduction = gifts + expenses + tax
        assert fed_deduction > standard

    base = max(0, agi - fed_deduction)
    if base < 100_000:
        regular = lookup("p672-tax-table.txt", 6, base, 1 if joint else 3 if head else 0) if base else 0
    elif joint:
        assert 211_400 < base < 403_550
        regular = 35_932 + .24 * (base - 211_400)
    elif base > 256_225:
        regular = 58_448 + .35 * (base - 256_225)
    elif base > 201_775:
        regular = 41_024 + .32 * (base - 201_775)
    else:
        assert 105_700 < base
        regular = 17_966 + .24 * (base - 105_700)

    # Forms 2441 and 8812, then 511-F. Preserve cents in federal ACTC.
    care = 0
    if "dependentCare" in unit:
        persons = unit["dependentCare"]["persons"]
        assert len(persons) == len(kids) and all(p["netExpenses"] >= 3_000 for p in persons)
        assert (joint and 43_000 < agi <= 150_000) or (head and 33_000 < agi <= 35_000)
        care = min(regular, 3_000 * len(persons) * (35 if joint else 40) // 100)
    excess = max(0, agi - (400_000 if joint else 200_000))
    ctc = max(0, 2_200 * len(kids) - 50 * ceil(excess / 1_000))
    used = min(ctc, regular - care)
    actc = min(ctc - used, 1_700 * len(kids), max(0, wages - 2_500) * .15)
    if kids and wages <= 100_000 and tax:
        assert not senior and wages >= 34_500
        if "dependentCare" in unit:
            assert not joint and 33_000 < wages <= 35_000 and len(persons) == 1
            assert care * .20 > 2_200 * len(kids) * .05
        else:
            assert regular >= 2_200 * len(kids)
    child = min(tax, int(max(care / 5, (used + actc) / 20) + .5)) if agi <= 100_000 else 0

    # Equal earned income and AGI on all wage-only returns. Senior AGI is out of range.
    column = 4 * joint + len(kids)
    federal_limit = ((19_540, 51_593, 58_629), (26_820, 58_863, 65_899))[joint][len(kids)]
    state_limit = ((15_820, 41_756, 47_440), (21_710, 47_646, 53_330))[joint][len(kids)]
    federal = ok = 0
    if not senior and 0 < wages < federal_limit:
        federal = lookup(TABLES, 10, wages, column)
    if not senior and 0 < wages < state_limit:
        ok = (lookup("p591-ok-511-eic.txt", 10, wages, column) + 10) // 20

    # 538-S line 9. Combine payments in cents before rounding once.
    ceiling = 50_000 if kids or senior else 20_000
    other = benefits + sum(pension)
    assert wages + other > 12_000  # 538-H fails even at the lower bound.
    def credit(pay, federal_cents, ok_cents):
        line9 = (federal_cents + ok_cents + 50) // 100
        return 40 * people if pay + other + line9 <= ceiling else 0

    # Use only supplied payments or the p849 senior history. Preserve original blanks.
    received = unit.get("okEitcReceived")
    assert bool(received) == bool(row.get("caseFacts"))
    sensitive = not senior and wages + other <= ceiling
    line9 = received["federal"] + received["oklahoma"] if received else 0 if senior else None
    low = credit(wages, (line9 or 0) * 100, 0)
    conditional = sensitive and line9 is None
    relief = None if conditional else low
    scenarios = {}
    for label, pay in (("gross", before), ("box1", wages)):
        prefix = "ok-" + label
        margin = ceiling - pay - other
        scenarios[prefix + "-zero"] = credit(pay, 0, 0)
        scenarios[prefix + "-relief"] = credit(pay, federal * 100, ok * 100)
        scenarios[prefix + "-prior"] = (credit(pay, (4_213 + 4_328) * 100, 0)
                                        if len(kids) == 1 else None)
        scenarios[prefix + "-cutoff"] = max(0, margin + .50)
        if margin >= 0:
            # Separate rounding would miss the loss at 25 + 25 cents.
            assert credit(pay, margin * 100 + 24, 25) == 40 * people
            assert credit(pay, margin * 100 + 25, 25) == 0
        else:
            assert credit(pay, 0, 0) == 0
    fica = [g - h for g, _, h, _ in quantities["workers"]]
    return {
        "federal-social-security": .062 * sum(min(184_500, pay) for pay in fica),
        "federal-medicare": .0145 * sum(fica),
        "federal-additional-medicare": .009 * max(0, sum(fica) - (250_000 if joint else 200_000)),
        "federal-income": regular - care - used - actc - federal, "federal-taxable": base,
        "federal-eic": federal, "federal-actc": actc, "federal-ctc": used, "federal-care": care,
        "ok-taxable": taxable, "ok-tax": tax, "ok-line9": line9,
        "property": cells["property"], "county-income": 0, "city-income": 0,
        "ok-employee-payroll-zero": 0, "ok-property-refund": 0,
        "ok-child-credit": child, "ok-eitc": ok, "ok-other-credits": 0,
        "ok-line9-proxy": federal + ok, "ok-conditional": int(conditional), **scenarios,
        "ok-before-relief": tax - child - ok, "ok-sales-relief": relief,
        "state-refund": None if relief is None else ok + relief,
        "state-income": None if relief is None else tax - child - ok - relief,
    }

if __name__ == "__main__":
    import csv
    import json
    from worksheet import common, generate, keyed, numeric_row, sales_tables

    folder = Path(__file__).parent
    def inputs(name):
        rows = list(map(json.loads, (folder.parent / name).read_text().splitlines()))
        assert len({r["digest"] for r in rows}) == len(rows)
        return {r["digest"]: r for r in rows}

    original = inputs("ok.jsonl")
    changes = inputs("changed.jsonl")
    assert len(original) == 30 and len(changes) == 10 and not changes.keys() & original.keys()
    for row in original.values():
        assert not row.get("caseFacts")
        assert not any(k in row["filingUnit"] for k in ("okPriorYearEic", "okEitcReceived", "okOtherReceipts"))
    rows = keyed(generate("OK", original.values(), folder))
    changed = keyed(generate("OK", changes.values(), folder))
    assert changed.keys() <= rows.keys()
    def save(name, records):
        with (folder / name).open("w") as output:
            writer = csv.DictWriter(output, fieldnames=next(iter(rows.values())), lineterminator="\n")
            writer.writeheader()
            writer.writerows(records)

    save("../original.csv", [rows[k] for k in changed])
    rows.update(changed)
    save("hand.csv", rows.values())
    # OH supplies spending, home value and miles. Apply Oklahoma rates and senior parcel.
    column = []
    raw = {(r["profile"], r["tenure"]): r for r in [*original.values(), *changes.values()]}
    for r in raw.values():
        fields = {k: r[k] for k in ("profile", "tenure", "state", "filingUnit", "charity", "medical",
                                    "mortgageInterest", "county", "seniorResidence", "caseFacts") if k in r}
        cells, _ = common(fields)
        ohio, q = common({**fields, "state": "OH"})
        cells["sales"] = ohio["sales"] / sales_tables()[1]["OH"] * 9.06
        cells["property"] = cells["property"] * q["valuation"] / 234_000
        cells["federal_gasoline"] = q["gallons"] * .184
        cells["state_gasoline"] = q["gallons"] * .20
        column.append(numeric_row(fields, {**cells, **calculate(fields, q, cells)}))
    save("../column.csv", column)
