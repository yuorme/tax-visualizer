"""2026 Oregon launch fixtures. See p736-or.md for the publisher lines and scope."""
import json
import sys
from copy import deepcopy
from math import floor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from west_worksheet import or_local_shares, or_metro_multnomah, place_population, state_population, west_rows


def or_city_shares():
    places = place_population("p4-w-or-places.txt")
    total = state_population("41")
    return places["Portland city"] / total, places["Eugene city"] / total


def or_eugene(workers, eugene_share):
    # EC 3.724(3) 0.44% on ORS Ch. 316 withholding wages; exempt at/below full-time
    # Oregon Standard minimum wage ($15.05/hr H1 = $31,304; $15.55/hr H2 = $32,344).
    total = 0.0
    for gross, _, health, traditional in workers:
        subject = max(0.0, gross - health - traditional)
        if gross <= 0 or subject <= 0:
            continue
        if gross > 15.05 * 2080:
            total += 0.5 * subject * 0.0044 * eugene_share
        if gross > 15.55 * 2080:
            total += 0.5 * subject * 0.0044 * eugene_share
    return total


def or_portland_arts(wage_taxable, single, adults, children, has_wages, portland_share):
    # PCC 6.10.110 / 6.10.140 / 6.10.160 (2026): $50 per adult >= 18 above $20k single / $40k joint/HoH
    # after dependent deduction ($5,680 full step single, $2,840 half step joint/HoH).
    if not has_wages:
        return 0.0
    dep_ded = len(children) * (5680 if single else 2840)
    threshold = 20_000 if single else 40_000
    if max(0.0, wage_taxable - dep_ded) <= threshold:
        return 0.0
    taxable_adults = sum(a["age"] >= 18 for a in adults)
    return taxable_adults * 50 * portland_share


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
    or_shares = or_local_shares()
    portland_share, eugene_share = or_city_shares()
    pensions = sum(a.get("annualQualifyingPension", 0) for a in adults)
    has_wages = sum(gross for gross, *_ in workers) > 0
    for prefix in ("", "default-"):
        if prefix:
            eugene = or_eugene(workers, eugene_share)
            prelim_city = eugene
        else:
            eugene = 0.0
            prelim_city = result["city-income"]
        prelim_base = income - max(standard, itemized + whole(prelim_city))
        prelim_wage_ti = max(0, prelim_base - federal - pensions)
        prelim_county = (
            or_metro_multnomah(prelim_wage_ti, single, or_shares)
            if prefix and has_wages
            else 0
        )
        prelim_portland = (
            or_portland_arts(prelim_wage_ti, single, adults, children, has_wages, portland_share)
            if prefix
            else 0
        )
        local_paid = prelim_city + prelim_portland + prelim_county
        base = income - max(standard, itemized + whole(local_paid))
        preliminary = max(0, chart(prelim_base, single) - exemption)
        tax = chart(base - federal, single)
        final_wage_ti = max(0, base - federal - pensions)
        final_county = (
            or_metro_multnomah(final_wage_ti, single, or_shares)
            if prefix and has_wages
            else 0
        )
        final_portland = (
            or_portland_arts(final_wage_ti, single, adults, children, has_wages, portland_share)
            if prefix
            else 0
        )
        if prefix:
            result["default-county-income"] = final_county
            result["default-city-income"] = eugene + final_portland
            if itemizes:
                result["default-local-payment"] = local_paid
        result[prefix + "or-exemption"] = min(tax, exemption)
        result[prefix + "or-net"] = max(0, tax - exemption) - refunds
        result[prefix + "state-payment"] = preliminary + plans
        if itemizes:
            # Schedule A retains cents, unlike OR-A. Reprice both payment
            # splits even where the legacy West remittance differs by $1.
            salt = min(40_400, preliminary + plans + local_paid + result["property"])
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
    if row["profile"] in ("single", "mfj-two-children"):
        result.update(editor_totals(row, result, joint))
    return result


def spending(income, family):
    # No Oregon Schedule A sales table. Invert each donor's own heading rate
    # before taking the population mean for the single 9% rate override.
    from worksheet import FIPS, sales_tables, source
    tables, _ = sales_tables()
    census = {fields[1]: int(fields[3]) for line in source("p4-w-population-irs.txt").splitlines()
              if (fields := line.split("|"))[0] == "040"}
    residents = sum(census[FIPS[state]] for state in tables)
    assert len(tables) == 46 and residents == 333_154_013
    total = 0
    for state, (rate, bands) in tables.items():
        amounts = next(values for lower, values in reversed(bands) if income >= lower)
        total += census[FIPS[state]] * amounts[family - 1] * 100 / rate
    return total / residents


def editor_income(joint, agi, prelim_local, local, bill, plans, medical, gift, interest, retirement):
    # OR-A excludes Oregon income tax. Neither profile reaches a SALT cap
    # or has a refundable Oregon award in any offered edit.
    expenses = max(0, medical - agi * .075)
    gifts = max(0, gift - agi * .005)
    prelim_itemized = whole(prelim_local) + whole(bill) + whole(expenses) + whole(gifts) + interest
    prelim_base = agi - max(5820 if joint else 2910, prelim_itemized)
    itemized = whole(local) + whole(bill) + whole(expenses) + whole(gifts) + interest
    base = agi - max(5820 if joint else 2910, itemized)
    exemptions = 263 * (4 if joint else 1)
    preliminary = max(0, chart(prelim_base, not joint) - exemptions)
    standard = (32_200 if joint else 16_100) + min(gift, 2000 if joint else 1000)
    # With a 9% sales override both returns still take the standard deduction.
    schedule_a = preliminary + plans + local + bill + expenses + gifts + interest
    taxable = agi - max(standard, schedule_a)
    midpoint = floor(taxable / 50) * 50 + 25
    assert (24_800 < midpoint < 100_800) if joint else (12_400 < midpoint < 50_400)
    regular = whole(.12 * midpoint - (496 if joint else 248))
    # Form 8880 line 9, two $2,000 contributions at 10%. The unused
    # child credit fits both the earned-income and refundable limits.
    saver = 400 if joint and retirement and 52_500 < agi <= 80_500 else 0
    assert joint or agi > 40_250
    federal = regular - saver - (4400 if joint else 0)
    assert federal >= -3400 and federal < 8750
    state = max(0, chart(base - max(0, federal), not joint) - exemptions)
    return federal + state


def editor_totals(row, hand, joint):
    from worksheet import housing, worker_payments
    portland_share, eugene_share = or_city_shares()
    edits = ["taxable-spending", "sales-rate", "county-rate", "city-rate", "charitable-gifts",
             "medical-expenses", "health-premium", "driving-distance", "no-gasoline",
             "traditional-401k", "roth-401k"]
    if joint:
        edits.append("premium-payer")
    edits += (["home-value", "mortgage-interest", "property-bill", "property-bill-before-relief"]
              if row["tenure"] == "owner" else ["rent", "housing-subsidy"])
    totals = {}
    for edit in edits:
        unit = deepcopy(row["filingUnit"])
        if edit == "premium-payer":
            unit["defaultPremiumPayerId"] = "adult-2"
        for adult in unit["adults"]:
            if edit == "health-premium":
                adult.update(annualHealthPremium=3000, healthPremiumTreatment="after-tax")
            if edit == "traditional-401k":
                adult["traditional401kAnnual"] = 10_000
        workers = worker_payments("OR", unit)
        gross = sum(g for g, *_ in workers)
        covered = sum(g - h for g, _, h, _ in workers)
        agi = sum(g - h - k for g, _, h, k in workers)
        assert all(0 < g < 184_500 for g, *_ in workers)
        plans = .006 * covered + .001 * agi
        payroll = .0765 * covered + plans + len(workers) * 52 * 40 * .009
        county_local = gross * .01 if edit == "county-rate" else 0
        if edit == "city-rate":
            prelim_city = gross * .015
            city_local = prelim_city
        else:
            prelim_city = or_eugene(workers, eugene_share)
            # Both offered profiles remain well above Portland's Arts Tax threshold in every edit.
            portland = len(unit["adults"]) * 50 * portland_share
            city_local = prelim_city + portland
        prelim_local = county_local + prelim_city
        local = county_local + city_local
        bill = hand["property"]
        if edit == "home-value":
            tax, _, value = housing("OR")
            bill = 500_000 * tax / value
        if edit in ("property-bill", "property-bill-before-relief"):
            bill = 6000
        sales = spending(agi, 4 if joint else 1) * .09 if edit == "sales-rate" else 0
        fuel = hand["federal_gasoline"] + hand["state_gasoline"]
        if edit == "driving-distance":
            fuel = 15_000 * 1.609344 * .09 / 3.785411784 * (.184 + .401)
        if edit == "no-gasoline":
            fuel = 0
        medical = 15_000 if edit == "medical-expenses" else sum(p - h for _, p, h, _ in workers)
        gift = 8000 if edit == "charitable-gifts" else 0
        interest = 15_000 if edit == "mortgage-interest" else 0
        income = editor_income(joint, agi, prelim_local, local, bill, plans, medical, gift, interest,
                               edit in ("traditional-401k", "roth-401k"))
        totals["edit-" + edit] = income + payroll + local + bill + sales + fuel
    return totals
