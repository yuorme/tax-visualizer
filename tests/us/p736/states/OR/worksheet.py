"""2026 Oregon launch fixtures. See p736-or.md for the publisher lines and scope."""
import json
import sys
from math import floor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from west_worksheet import west_rows


# 2026 IRS tax table, selected $50 bands by filing status. Only the two
# high-income profiles itemize federally, and their OR-40 line 10 cap is zero.
TAX = {"single": {42_200: 4819},
       "head-of-household": {10_350: 1038, 23_350: 2451},
       "married-filing-jointly": {40_650: 4385, 60_300: 6743, 70_300: 7943, 80_300: 9143}}
# IRS EIC table, nonzero cells (joint, qualifying children, band).
EIC = {(False, 0, 13_300): 475, (False, 1, 47_500): 650, (False, 1, 34_500): 2728,
       (False, 2, 16_500): 6610, (True, 2, 20_500): 7316}


def whole(amount):
    return floor(amount + .5)


def social_security(income, benefits, joint):
    # Publication 915 worksheet 1. No other receipts or repayments.
    base, upper = (32_000, 44_000) if joint else (25_000, 34_000)
    provisional = income + benefits / 2
    lower = min(benefits, max(0, min(provisional, upper) - base))
    return whole(min(.85 * benefits, .5 * lower + .85 * max(0, provisional - upper)))


def subtraction(status, agi, seniors, children, care):
    # OR-40 line 10. Federal tax net of child and care credits, before EIC.
    joint = status == "married-filing-jointly"
    if agi >= (290_000 if joint else 145_000):
        assert status != "head-of-household"
        return 0
    if status == "single" and 140_000 <= agi < 145_000:
        # p841 working pensioner: even before the 24% band, tax exceeds this cap.
        assert agi - 16_100 - 2050 - 6000 > 105_700 and not children
        return 1750
    assert agi < 125_000 and (not seniors or joint or agi <= 75_000)
    standard = {"single": 16_100, "head-of-household": 24_150, "married-filing-jointly": 32_200}
    taxable = agi - standard[status] - seniors * (6000 + (1650 if joint else 2050))
    if taxable <= 0:
        return 0
    tax = TAX[status][taxable // 50 * 50]
    # Form 2441 line 8 for the two claims. No excluded benefits.
    care_credit = min(care, 6000 if joint else 3000) * (.35 if joint else .40)
    return min(8750, max(0, tax - whole(care_credit) - 2200 * children))


def chart(taxable, single):
    # Legislative Revenue Office 2026 chart. Round the result once.
    rows = ((125000, 10619, 990), (11400, 679, 875), (4550, 216, 675)) if single else (
        (250000, 21237, 990), (22800, 1357, 875), (9100, 432, 675))
    for start, base, rate in (*rows, (0, 0, 475)):
        if taxable >= start:
            return base + ((taxable - start) * rate + 5000) // 10000
    return 0


def calculate(row, quantities, cells):
    # Reuse the West arithmetic, including ODOT's load fee and the p841 roll.
    west = next(west_rows([json.dumps(row)]))
    result = {k: float(v) for k, v in west.items() if k not in ("state", "profile", "tenure")}
    unit = row["filingUnit"]
    adults, children, status = unit["adults"], unit["dependents"], unit["filingStatus"]
    joint, single = len(adults) == 2, status == "single"
    workers = quantities["workers"]
    wages = [gross - health - retirement for gross, _, health, retirement in workers]
    income = sum(wages) + sum(a.get("annualQualifyingPension", 0) for a in adults)
    benefits = sum(a.get("socialSecurityBenefits", {}).get("gross", 0) for a in adults)
    agi = income + social_security(income, benefits, joint)
    seniors = sum(a["age"] >= 65 for a in adults)
    care = sum(p["netExpenses"] for p in unit.get("dependentCare", {}).get("persons", []))
    assert not row["medical"] and all(c["childTaxCreditQualifyingChild"] and c["eitcQualifyingChild"]
                                       and c["monthsInHome"] == 12 for c in children)
    federal = subtraction(status, agi, seniors, len(children), care)
    # Rev. Proc. 2025-32 §3.06, 0–2 qualifying children. Do not assume
    # a missing $50 band establishes zero.
    cutoff = (26_820, 58_863, 65_899) if joint else (19_540, 51_593, 58_629)
    eitc = 0 if not sum(wages) or agi >= cutoff[len(children)] else EIC[joint, len(children), agi // 50 * 50]
    match = 17 if any(c["age"] < 3 for c in children) else 14
    result["or-eic"] = whole(eitc * match / 100)
    # All child returns are either below the full award threshold or past the phaseout.
    assert not children or income - federal > 32_250 or income <= 27_250
    result["or-kids"] = 1050 * sum(c["age"] < 6 for c in children) if income <= 27_250 else 0
    result["or-wfhdc"] = 0
    if care and joint:
        assert agi > 3 * 33_000
    elif care:
        assert 1.50 * 21_640 < agi <= 1.60 * 21_640 and children[0]["age"] == 4
        result["or-wfhdc"] = whole(.48 * min(care, 12_000, *wages))
    refunds = result["or-eic"] + result["or-kids"] + result["or-wfhdc"]
    exemption = 263 * (len(adults) + len(children)) if agi <= (100_000 if single else 200_000) else 0
    result["or-federal-subtraction"] = federal
    standard = (5820 if joint else 2910 if single else 4685) + seniors * (1000 if joint else 1200)
    gifts = max(0, row["charity"] - whole(agi * .005))
    itemized = whole(result["property"]) + row["mortgageInterest"] + gifts
    # The only gifts are on the four high-income Schedule A returns.
    itemizes = row["profile"] in ("single-high-itemizing", "mfj-high-itemizing")
    assert itemizes == bool(gifts)
    plans = result["or-paid-family-medical-leave"] + result["or-statewide-transit"] if itemizes else 0
    for prefix in ("", "default-"):
        local = result[prefix + "city-income"] + result[prefix + "county-income"]
        base = income - max(standard, itemized + whole(local))
        preliminary = max(0, chart(base, single) - exemption - refunds)
        tax = chart(base - federal, single)
        result[prefix + "or-exemption"] = min(tax, exemption)
        result[prefix + "or-net"] = max(0, tax - exemption) - refunds
        result[prefix + "state-payment"] = preliminary + plans
        if itemizes:
            # Schedule A retains cents, unlike OR-A. Reprice both payment
            # splits even where the legacy West remittance differs by $1.
            salt = min(40_400, preliminary + plans + local + result["property"])
            taxable = agi - salt - row["mortgageInterest"] - (row["charity"] - .005 * agi)
            if joint:
                assert 211_400 < taxable <= 403_550
                credit = 2200 * len(children) - 50 * ((agi - 400_000 + 999) // 1000)
                result[prefix + "federal-itemized-net"] = 35_932 + .24 * (taxable - 211_400) - credit
            else:
                assert single and 201_775 < taxable <= 256_225
                result[prefix + "federal-itemized-net"] = 41_024 + .32 * (taxable - 201_775)
    # PR 780 reviewed the uncapped family cases. Retain the smaller single-policy differences.
    if (joint or children) and any(health and gross <= 184_500 for gross, _, health, _ in workers):
        result["review-or-leave"] = result["or-paid-family-medical-leave"]
    return result
