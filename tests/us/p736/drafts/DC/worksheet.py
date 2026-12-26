"""2026 DC launch returns by hand. Reads household facts and publisher tables, never a calculated return.

Rental answers are the three in docs/verification/2026/us/p928-dc-renters.md#the-question-to-ask.
"""
import csv
import json
import math
import re
import sys
from functools import cache
from pathlib import Path

from worksheet import common, generate, housing, mileage, sales_tables, sales_tax, source


def published(file, phrase, value):
    """Return an amount only while the cached publisher text still states it."""
    assert phrase in source(file + ".txt"), f"{file}: {phrase}"
    return value


def usd(x):
    return math.floor(x + 0.5)


NOTICE, RETURN, LAW = "p4-sa-dc-notice", "p4-sa-dc-return", "p4-sa-dc-income-law"
STANDARD = {
    "single": published(NOTICE, "Filing Separately: $15,000", 15000),
    "head-of-household": published(NOTICE, "Head of Household: $22,500", 22500),
    "married-filing-jointly": published(NOTICE, "Surviving Spouse: $30,000", 30000),
}
H_CAP = published(NOTICE, "maximum Schedule H credit increases to $1,475", 1475)
H_LIMIT = published(NOTICE, "increase to $67,600 for taxpayers who are not seniors", 67600)
H_SENIOR_LIMIT = published(NOTICE, "and $92,100 for seniors", 92100)
RENT_SHARE = published("p4-sa-dc-housing-law", "means 20% of the rent paid", 0.2)
ELC_CAP = published(NOTICE, "maximum credit increases to $1,225 per eligible child", 1225)
ELC_LIMIT = published(NOTICE, "increases to $184,300", 184300)
EITC_MATCH = published(NOTICE, "equal to 85% of the federal", 85)
LINE_21 = published("p4-sa-fix-dc-care", "an amount equal to 32% of the credit allowed", 0.32)
F_LIMIT = published(RETURN, "j Enter $200,000 ($100,000 if married filing separately). j", (200000, 100000))
F_RATE = published(RETURN, "l Multiply amount on Line k by 5%", 0.05)
CHILDLESS = published("p736-dc-irs-eic", "Maximum Amount of Credit | $664", 664)
SALES = published(NOTICE, "will remain 6.0%", 6)


def number_rows(file):
    for line in source(file + ".txt").replace(",", "").splitlines():
        yield [int(n) for n in re.findall(r"\d+", line)]


@cache
def tables():
    """D-40 rows by lower bound, federal rows by filing column, and EIC rows by lower bound."""
    d40 = {}
    for row in number_rows("p4-sa-dc-tax-table"):
        if len(row) == 12:
            for i in range(0, 12, 3):
                low, high, due = row[i : i + 3]
                assert high == low + 49
                d40[low] = due
        elif len(row) == 2 and row[0] == 100000:
            d40[100000] = row[1]
    assert len(d40) == 2001
    federal = {r[0]: r[2:] for r in number_rows("p672-tax-table") if len(r) == 6 and r[1] == r[0] + 50}
    eic = {r[0]: r[2:] for r in number_rows("p736-nm-eic") if len(r) == 10}
    return d40, federal, eic


@cache
def d40_tax(taxable):
    if taxable <= 100000:
        return tables()[0][50 * (taxable // 50)]
    # Calculation I in integer arithmetic, because a half dollar rounds up.
    if taxable <= 250000:
        base = published(LAW, "$3,500, plus 8.5% of the excess over $60,000", 3500)
        return base + (85 * (taxable - 60000) + 500) // 1000
    assert taxable < 500000
    base = published(LAW, "$19,650, plus 9.25% of the excess", 19650)
    return base + (925 * (taxable - 250000) + 5000) // 10000


@cache
def district(incomes, standard, pool, protected):
    """Least tax on a joint D-40 or separate returns on one form. `standard` is None when itemizing."""
    agi = sum(incomes)
    choices = []
    for separate in range(len(incomes)):
        # Calculation F g to n. Medical expenses (line g) escape the reduction.
        reduction = min(pool - protected, usd(max(0, agi - F_LIMIT[separate]) * F_RATE))
        deduction = pool - reduction if standard is None else standard
        taxable = max(0, agi - deduction)
        if separate:
            # Calculation J f allows any whole-dollar split of the deduction. Try every one.
            first = range(max(0, taxable - incomes[1]), min(incomes[0], taxable) + 1)
            tax = min(d40_tax(i) + d40_tax(taxable - i) for i in first)
        else:
            tax = d40_tax(taxable)
        choices.append((tax, separate, deduction, taxable, reduction if standard is None else 0))
    return min(choices)


def federal_tax(taxable, joint, head):
    if taxable <= 0:
        return 0
    if 93000 <= taxable < 100000:
        assert joint  # The cached table ends below this row. Price its midpoint.
        return usd(2480 + 0.12 * (int(taxable // 50) * 50 + 25 - 24800))
    if taxable < 100000:
        return tables()[1][int(taxable // 50) * 50][3 if head else int(joint)]
    brackets = (
        ((403550, 82048, 0.32), (211400, 35932, 0.24), (100800, 11600, 0.22))
        if joint
        else ((256225, 58448, 0.35), (201775, 41024, 0.32), (105700, 17966, 0.24))
    )
    floor, base, rate = next(b for b in brackets if taxable > b[0])
    return base + rate * (taxable - floor)


def care(unit, agi):
    """Form 2441 tentative credit and Schedule ELC."""
    people = unit.get("dependentCare", {}).get("persons", [])
    if not people:
        return 0, 0
    assert all(p["ageAtCare"] < 13 for p in people)
    assert (len(people), agi) in ((1, 34529), (2, 102529))
    expenses = min(3000 * len(people), sum(p["netExpenses"] for p in people))
    award = 0
    for child in unit["dependents"]:
        claim = child.get("dcChildCare")
        if not claim or claim["receivedDistrictSubsidy"] or claim["claimedByAnotherTaxpayer"]:
            continue
        # The test is age on September 30. A child of pre-K age stops qualifying in September.
        september_age = child["age"] - int(claim["birthMonth"] > 9)
        if september_age < 4:
            paid = sum(
                p["amountPaid"]
                for p in claim["payments"]
                if p["qualifiedDcFacility"] and (september_age < 3 or p["serviceMonth"] < 9)
            )
            award += min(ELC_CAP, usd(paid))
    return usd(expenses * (0.40 if len(people) == 1 else 0.35)), award


def schedule_h(row, agi, bill, monthly_rent):
    """Basis (A2 or B6), award before assistance, and award. An open rental question is refused."""
    unit = row["filingUnit"]
    older = unit["adults"][0]["age"] >= 70
    percent = 3 if older or agi < 25000 else 4 if agi < 52000 else 5
    basis = usd(bill if row["tenure"] == "owner" else monthly_rent * 12 * RENT_SHARE)
    eligible = agi <= (H_SENIOR_LIMIT if older else H_LIMIT)
    award = usd(min(H_CAP, max(0, basis - agi * percent / 100))) if eligible else 0
    if row["tenure"] == "owner" or not award:
        return basis, award, award
    rental, lease = unit.get("dcRental"), row.get("overrides", {}).get("dcScheduleH")
    if rental:
        if rental["housing"] == "public-or-exempt":
            return basis, award, 0
        return basis, award, max(0, award - rental.get("annualRentalSupplement", 0))
    if lease:
        assert lease["priorDcRentalMonths"] + lease["finalDcRentalMonths"] == 12
        return basis, award, max(0, award - lease["annualRentalSupplement"]) if lease["taxablePrivateRental"] else 0
    senior = row["filingUnit"]["adults"][0]["age"] >= 65
    assert senior or row.get("unsubsidized"), f"unanswered DC rental: {row['profile']}"
    return basis, award, award


def calculate(row, q, cells):
    unit, owner = row["filingUnit"], row["tenure"] == "owner"
    adults, kids = unit["adults"], unit["dependents"]
    joint, head = len(adults) == 2, unit["filingStatus"] == "head-of-household"
    home, entries, overrides = row.get("home", "DC"), row.get("household", {}), row.get("overrides", {})
    workers = q["workers"]
    assert all(a["eligibleSsn"] for a in adults + kids)
    for kid in kids:
        assert kid["monthsInHome"] == 12 and kid["childTaxCreditQualifyingChild"] and kid["eitcQualifyingChild"]

    # Income and federal deductions.
    incomes = tuple(
        gross - health - deferral + a.get("annualQualifyingPension", 0)
        for a, (gross, _, health, deferral) in zip(adults, workers, strict=True)
    )
    fica_wages = [gross - health for gross, _, health, _ in workers]
    earned = sum(fica_wages) - sum(w[3] for w in workers)
    benefits = sum(a.get("socialSecurityBenefits", {}).get("gross", 0) for a in adults)
    provisional = sum(incomes) + benefits / 2
    first, second = (32000, 44000) if joint else (25000, 34000)
    taxed_benefits = min(
        0.85 * benefits, 0.5 * max(0, min(provisional, second) - first) + 0.85 * max(0, provisional - second)
    )
    agi = sum(incomes) + taxed_benefits
    seniors = sum(a["age"] >= 65 for a in adults)
    age_amount = seniors * (1650 if joint else 2050)
    part_v = seniors * max(0, 6000 - 0.06 * max(0, agi - (150000 if joint else 75000)))
    federal_standard = (32200 if joint else 24150 if head else 16100) + age_amount
    dc_standard = STANDARD[unit["filingStatus"]] + age_amount + usd(part_v)

    # Earned income credits. DC pays a childless filer the federal maximum on its longer plateau.
    count = len(kids)
    eic = 0
    if earned and agi < ((65900 if joint else 58500) if count else (26820 if joint else 20700)):
        band = tables()[2].get(int(agi // 50) * 50)
        assert band or (count <= 1 and agi >= 51593)
        eic = band[4 * joint + count] if band else 0
    dc_eic = (EITC_MATCH * eic + 50) // 100 if count else 0
    childless = CHILDLESS if not count and 8680 <= earned and agi < 23839 and not seniors else 0
    assert count or not earned or agi < 23839 or agi > 31664  # No launch filer is in the phaseout.
    potential, elc = care(unit, agi)

    # Spending, fuel and housing. Quantities come from the home, the tax rates and senior examples from DC.
    rental = unit.get("dcRental", {})
    assistance = 0 if owner else rental.get("annualRentalSupplement", 0)
    if home == "DC" and assistance:
        # The IRS sales worksheet counts public assistance. Any receipt field moves the table row alike.
        helped = {**adults[0], "annualQualifyingPension": adults[0].get("annualQualifyingPension", 0) + assistance}
        cells = {**cells, "sales": sales_tax("DC", {**unit, "adults": [helped, *adults[1:]]}, workers)}
    rate = overrides.get("combinedSalesPercent", SALES)
    sales = (cells["sales"] if home == "DC" else sales_tax(home, unit, workers)) * rate / sales_tables()[1][home]
    if "annualTaxableSpending" in entries:
        sales = entries["annualTaxableSpending"] * rate / 100
    gallons = q["gallons"]
    if home != "DC" or "annualMiles" in entries or "litresPer100Km" in entries:
        miles = entries.get("annualMiles", mileage()[home] * len(adults))
        gallons = miles * 1.609344 * entries.get("litresPer100Km", 9) / 100 / 3.785411784
    levy, _, median = housing("DC")
    value = entries.get("homeValue", q["valuation"] if home == "DC" else housing(home)[2])
    bill = overrides.get("annualPropertyBill", value * levy / median) if owner else 0
    if seniors and owner:
        bill = 600000 * 0.0085 * 0.5  # p702 example, half relief on a net assessment.
    monthly_rent = entries.get("monthlyQualifyingRent", 1200 if seniors else housing(home)[1] / 12)
    basis, maximum, award = schedule_h(row, agi, bill, monthly_rent)

    gifts, interest = row["charity"], row["mortgageInterest"]
    medical = max(0, row["medical"] + sum(p - h for _, p, h, _ in workers) - agi * 0.075)
    non_salt = max(0, gifts - 0.005 * agi) + interest + medical
    pool = usd(non_salt + bill) + usd(part_v)

    result = {
        "sales": sales,
        "property": bill,
        "federal_gasoline": gallons * 0.184,
        "state_gasoline": gallons * (273 * 0.357 + 92 * 0.359) / 365,
        "county-income": 0,
        "city-income": 0,
        "dc-employer-only-paid-leave": 0,
        "federal-social-security": sum(0.062 * min(w, 184500) for w in fica_wages),
        "federal-medicare": 0.0145 * sum(fica_wages),
        "federal-additional-medicare": 0.009 * max(0, sum(fica_wages) - (250000 if joint else 200000)),
    }
    other_taxes = sum(result.values())
    result.update(
        {
            "agi": agi,
            "benefits": taxed_benefits,
            "part-v": part_v,
            "form-2441": potential,
            "eitc": eic,
            "h-basis": basis,
            "h-maximum": maximum,
            "dc-schedule-h": award,
            "dc-eitc-with-children": dc_eic,
            "dc-eitc-without-children": childless,
            "dc-noncustodial-parent-eitc": 0,
            "dc-child-tax-credit-conservative-default": 0,
            "dc-keeping-child-care-affordable-credit": elc,
        }
    )

    def election(itemize):
        standard = None if itemize else dc_standard
        tax, _, deduction, dc_taxable, reduction = district(incomes, standard, pool, usd(medical))
        assert not elc or dc_taxable <= ELC_LIMIT
        line_21 = min(tax, usd(LINE_21 * potential))
        refund = dc_eic + childless + award + elc
        net = tax - line_21 - refund
        # Schedule A line 5a counts withholding, before any refundable credit (p1151.md).
        payment = tax - line_21
        salt = min(40400, bill + max(sales, payment))
        federal_deduction = non_salt + salt if itemize else federal_standard + min(gifts, 2000 if joint else 1000)
        taxable = max(0, agi - federal_deduction - part_v)
        regular = federal_tax(taxable, joint, head)
        # Section 56 restores SALT and the standard deduction. Keeping Part V in the base can only raise AMT.
        excess = max(0, agi - (non_salt if itemize else 0) - (140200 if joint else 90100))
        amt = max(0, 0.26 * excess + 0.02 * max(0, excess - 244500) - regular)
        due = regular + amt
        saved = sum(min(2000, a.get("traditional401kAnnual", 0) + a.get("roth401kAnnual", 0)) for a in adults)
        saver = 0.10 * saved if joint and 52500 < agi <= 80500 else 0
        used = min(due, potential)
        ceiling = max(0, count * 2200 - 50 * math.ceil(max(0, agi - (400000 if joint else 200000)) / 1000))
        ctc = min(ceiling, max(0, due - used - saver))
        actc = min(ceiling - ctc, count * 1700, 0.15 * max(0, earned - 2500))
        federal = due - used - saver - ctc - actc - eic
        return {
            "dc-deduction": deduction,
            "dc-taxable": dc_taxable,
            "dc-before": tax,
            "dc-f-limit": reduction,
            # Blank without a Form 2441, where the return has no line 21 to compare.
            "dc-dependent-care": line_21 if potential else None,
            "state-refund": refund,
            "state-income": net,
            "payment": payment,
            "fed-taxable": taxable,
            "regular": regular,
            "amt": amt,
            "saver": saver,
            "used": used,
            "ctc": ctc,
            "actc": actc,
            "federal-income": federal,
            "signed": other_taxes + federal + net,
        }

    result.update(min((election(itemize) for itemize in (False, True)), key=lambda r: r["signed"]))
    if home == "DC" and not row.get("edited"):
        result.update(modeled(row, result, incomes, earned, age_amount, non_salt + bill))
    return result


def modeled(row, sheet, incomes, earned, age_amount, itemized):
    """Rebuild the two PolicyEngine lines from its formulas, and the proposed replacements.

    `pe-*` cells must equal the capture. `review-*` cells keep every amount PolicyEngine already has right,
    including its continuous EIC, so that a replacement changes only the cited rule.
    """
    unit, agi = row["filingUnit"], sheet["agi"]
    joint, count = len(incomes) == 2, len(unit["dependents"])

    def continuous(x):
        steps = ((0, 0.04), (10000, 0.02), (40000, 0.005), (60000, 0.02), (250000, 0.0075))
        return sum(rate * max(0, x - floor) for floor, rate in steps)

    basic = {"single": 15300, "head-of-household": 23000, "married-filing-jointly": 30650}
    deduction = basic[unit["filingStatus"]] + age_amount
    if row["profile"].endswith("high-itemizing"):
        deduction = itemized - 0.05 * (agi - 200000)
    base = max(0, sum(incomes) - deduction)
    gross = continuous(base)
    if joint:
        # Its split equalizes the two taxable shares as far as the lower income permits.
        small = min(min(incomes), base / 2)
        gross = min(gross, continuous(small) + continuous(base - small))
    eic = sheet["eitc"]
    if count == 1:
        eic = max(0, 4427 - 0.1598 * (agi - 23890))
    if count == 2 and not joint:
        eic = 0.4 * earned
    dc_eic = 0.85 * eic if count else sheet["dc-eitc-without-children"]
    # It assumes every rental qualifies without assistance, and tests care age at the end of the year.
    elc = ELC_CAP if row["profile"] == "mfj-child-care" else 0
    refund = sheet["h-maximum"] + elc + dc_eic
    correct = sheet["dc-schedule-h"] + sheet["dc-keeping-child-care-affordable-credit"] + dc_eic
    before = max(0, gross - 0.2425 * sheet["form-2441"])
    rebuilt = sheet["dc-before"] - (sheet["dc-dependent-care"] or 0)
    return {
        "pe-refund": refund,
        "pe-net": before - refund,
        "review-net": rebuilt - refund if abs(rebuilt - before) > 15 else None,
        "review-refund": correct if abs(correct - refund) > 15 else None,
    }


def scenario_return(case):
    """Price one editor or comparison scenario from its entries."""
    _, profile, tenure = case["id"].split("/")
    s = case["scenario"]
    entries = s["household"]
    row = {
        "edited": case["view"] != "home",
        "state": "DC",
        "profile": profile,
        "tenure": tenure,
        "year": s["year"],
        "county": None,
        "filingUnit": s["filingUnit"],
        "home": s["home"][3:],
        "household": entries,
        "overrides": s.get("homeOverrides", {}),
        "unsubsidized": s.get("housingSubsidyStatus") == "unsubsidized",
        "charity": entries.get("annualCharitableGifts", 0),
        "medical": entries.get("annualUnreimbursedMedical", 0),
        "mortgageInterest": entries.get("annualMortgageInterest", 0),
    }
    cells, q = common(row)
    return calculate(row, q, cells)


def main():
    """Read {inputs: [[answer, launch row]], cases: scenarios}. Print the hand rows and the priced cases."""
    bundle = json.load(sys.stdin)
    out = csv.writer(sys.stdout, lineterminator="\n")
    # One generator keeps its table lookups and split searches cached across the three answers.
    sheets = generate("DC", [row for _, row in bundle["inputs"]], Path(__file__).parent)
    for i, ((answer, _), sheet) in enumerate(zip(bundle["inputs"], sheets, strict=True)):
        cells = {**{k: sheet.pop(k) for k in ("state", "profile", "tenure")}, "rental": answer, **sheet}
        if not i:
            out.writerow(cells)
        out.writerow(cells.values())
    print(json.dumps([scenario_return(case) for case in bundle["cases"]]))
