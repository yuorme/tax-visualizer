"""Ohio 2026 launch returns, rebuilt from the publishers' tables.

Reads household facts and cached extracts only. The app's Ohio schedules, resolved
charges, tax payments and return lines are never opened. `--edits` prices the
publication edits and `--columns` prices Ohio beside a neighbouring home.
"""
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from fractions import Fraction as F
from functools import cache
from math import ceil, floor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(ROOT / "scripts/us/acceptance"))
from worksheet import KEY, common, housing, sales_tables, source

# Motor fuel holiday page: 38.5 cents through October 3, then $0.0001 a gallon.
FUEL = [(276, .385), (89, .0001)]
INDIAN_HILL = "76582"
SENIOR_LEVY = (200_000, 29_000, F(15, 1000))  # Approved 2025 roll, homestead reduction, effective mills.
YEAR = date(2026, 1, 1), date(2026, 12, 31)


def whole(amount):
    """Nearest dollar, a half rounds up. Exact for integers and fractions."""
    return floor(amount + F(1, 2))


def table(name):
    return source(f"p420-{name}.txt").split("=" * 80 + "\n", 1)[1].strip()


def place(name):
    """Join rosters by the municipality's own name."""
    name = re.sub(r"\(.*?\)", "", name).upper().replace("SAINT ", "ST. ")
    return re.sub(r"\s+(CITY|VILLAGE)$", "", re.sub(r"\s+INCOME TAX.*", "", name).strip())


def days(start, end):
    start, end = (date(int(d[:4]), int(d[4:6]), int(d[6:])) if d < "2200" else YEAR[1] for d in (start, end))
    return max(0, (min(end, YEAR[1]) - max(start, YEAR[0])).days + 1)


@cache
def school_levies():
    """Finder rate table against the base printed on the state's January 2026 list."""
    finder = {}
    for line in table("school-rates").splitlines():
        start, end, _, code, *_, rate = line.split(",")
        if days(start, end):
            assert code not in finder and days(start, end) == 365, code
            finder[code] = F(rate)
    base = code = None
    listed = {}
    for line in table("school-list").splitlines():
        if line.startswith("Earned Income Only Tax Base"):
            base = "earned"
        elif line.startswith("Traditional Tax Base"):
            base = "traditional"
        if base and re.match(r"\d{4}( |$)", line):
            code = line[:4]
        if base and (rate := re.search(r" (\.\d{4}) ", line)):
            listed[code] = (base, F(rate[1]))
    assert len(listed) == 214 and {c: r for c, (_, r) in listed.items()} == {c: r for c, r in finder.items() if r}
    return listed


@cache
def credit_rosters():
    """(Name, rate) to (publisher, credit factor, limit). The rate separates Union from Union City."""
    def percent(cell):
        return F(re.sub("<.*?>", "", str(cell)).strip().rstrip("%")) / 100

    rows = []  # RITA and CCA publish 2026 and take priority. The Columbus roster carries forward.
    cells = json.loads(table("rita-credits"))[5:]
    for link, _, *terms in zip(*[iter(cells)] * 5, strict=True):
        rows.append(("RITA", re.sub("<.*?>", "", link), *terms))
    for line in table("cca-credits").splitlines()[1:]:
        name, _, *terms = [c.strip() for c in line.split("|")] if line.count("|") == 4 else ("", "")
        if terms and terms[1].endswith("%"):
            rows.append(("CCA", name, *terms))  # 2026 is the first of the yearly tables.
    rows += [("Columbus", name, *terms) for name, _, *terms in json.loads(table("columbus-roster"))["rows"]]
    result = {}
    for publisher, name, rate, factor, limit in rows:
        result.setdefault((place(name), percent(rate)), (publisher, percent(factor), percent(limit)))
    return result


@cache
def residents():
    """Vintage 2025 county-place totals split by 2020 block counts, largest remainders."""
    geography = json.loads(table("geography"))["groups"]
    blocks = defaultdict(list)
    for county, code, school, _, count, _, workplaces in geography:
        assert len(workplaces) <= 1
        job = workplaces[0] if workplaces else ""
        blocks[county, code].append((f"s{school}" + (f"-j{job}" if job else ""), count, school, job))
    rows = json.loads(table("population"))["rows"]
    totals = {(county, "99999" if code == "99990" else code): n for level, county, code, _, n in rows if level == "157"}
    names = {code: name for level, _, code, name, _ in rows if level == "162"}
    areas = Counter()
    for (county, code), n in totals.items():
        parts = sorted(blocks.get((county, code), []))
        weight = sum(p[1] for p in parts)
        if not weight:
            # Blocks empty in 2020. Lynchburg's Clinton County part has one school district. The one
            # resident of Youngstown's Trumbull part could be in three, so take Girard (no levy in any).
            if n:
                (_, _, school, job), = [p for p in parts if len(parts) == 1 or p[2] == "7807"]
                assert n == 1 and not job
                areas[code, school, job] += n
            continue
        shares = [n * p[1] // weight for p in parts]
        order = sorted(range(len(parts)), key=lambda i: (-(n * parts[i][1] % weight), parts[i][0]))
        for i in order[:n - sum(shares)]:
            shares[i] += 1
        for (_, _, school, job), share in zip(parts, shares):
            areas[code, school, job] += share
    state, = (n for level, *_, n in rows if level == "040")
    assert areas.total() == state == 11_900_510
    return +areas, names


@cache
def city_levies():
    """Rate and days taxed in 2026 by Census place. Two Finder rows join by name."""
    areas, names = residents()
    rates = {}
    for line in table("municipal-rates").splitlines():
        start, end, code, _, rate = line.split(",")
        code = {"81942": "81935", "83111": "83090"}.get(code, code)
        if n := days(start, end):
            assert code not in rates, code
            rates[code] = (F(rate), n)
    # Places without a Finder row have no levy unless one of the three rosters names them.
    rosters = {name: rate for name, rate in credit_rosters() if rate}
    named = {n: c for c, n in names.items() if c not in rates and place(n) in rosters}
    # The Gallia County village shares its name with the taxing city of Centerville in Montgomery County.
    assert named.keys() == {"Stockport village", "Centerville (Thurman) village"}
    rates[named["Stockport village"]] = (rosters["STOCKPORT"], 365)
    assert "TAX RATE IS 0.5%" in source("p420-indian-hill-2026.txt") and rates[INDIAN_HILL][0] == F("0.0045")
    rates[INDIAN_HILL] = (F("0.005"), 365)
    # Without a 2026 rate row, a workplace boundary adds no charge (9069 ended in 2017).
    jobs = {}
    for line in table("jedd-rates").splitlines()[1:]:
        start, end, code, *_, rate = line.split(",")
        if n := days(start, end):
            assert code not in jobs
            jobs[code] = (F(rate) / 100, n)
    return rates, jobs


def local_returns(federal_wages, city_wages, magi, exempt, pension, senior):
    """Average SD 100 and city returns over every resident, including those with no levy."""
    areas, names = residents()
    schools, (cities, jobs), credits = school_levies(), city_levies(), credit_rosters()
    base = {"traditional": max(0, magi - exempt), "earned": min(federal_wages, magi)}
    # Village lines 3-5: nothing through $5,000, then up to $4,000 of retirement income that
    # earns Ohio's retirement credit (over $500, under $100,000 after exemptions).
    hill = 0 if magi <= 5_000 else magi - (min(4_000, pension) if pension > 500 and magi - exempt < 100_000 else 0)
    sums = Counter()
    for (code, school, job), n in areas.items():
        kind, rate = schools.get(school, ("traditional", 0))
        levy = whole(base[kind] * rate)
        relief = min(50, levy) if senior else 0
        resident, taxed = cities.get(code, (F(0), 365))
        home = whole((hill if code == INDIAN_HILL else city_wages) * resident * taxed / 365)
        rate, taxed = jobs.get(job, (F(0), 365))
        work = whole(city_wages * rate * taxed / 365)
        credit = 0
        if home and work:
            publisher, factor, limit = credits[place(names[code]), resident]
            # Form 37 limits the tax paid first, then applies the factor. Elsewhere the limit applies last.
            credit = (whole(factor * min(work, whole(city_wages * limit))) if publisher == "RITA"
                      else min(whole(work * factor), whole(city_wages * limit)))
            credit = min(home, credit)
        for name, amount in (("school-levy", levy), ("school-senior", relief), ("city-home", home),
                             ("city-work", work), ("city-credit", credit)):
            sums[name] += n * amount
    return {name: F(sums[name], areas.total())
            for name in ("school-levy", "school-senior", "city-home", "city-work", "city-credit")}


# Rev. Proc. 2025-32: upper bound and rate of each ordinary bracket.
BRACKETS = {
    "single": [(12_400, 10), (50_400, 12), (105_700, 22), (201_775, 24), (256_225, 32), (640_600, 35)],
    "head-of-household": [(17_700, 10), (67_450, 12), (105_700, 22), (201_750, 24), (256_200, 32), (640_600, 35)],
    "married-filing-jointly": [(24_800, 10), (100_800, 12), (211_400, 22), (403_550, 24), (512_450, 32), (768_700, 35)],
}
EIC = {0: (664, 8_680, 10_860, F("0.0765"), F("0.0765")), 1: (4_427, 13_020, 23_890, F("0.34"), F("0.1598")),
       2: (7_316, 18_290, 23_890, F("0.40"), F("0.2106"))}


def federal_schedule(taxable, status):
    """The tax table prices the middle of a $50 row. Schedules apply from $100,000."""
    if taxable < 100_000:
        if taxable < 3_000:
            assert taxable <= 0
            return 0
        amount = floor(taxable / 50) * 50 + 25
    else:
        amount = taxable
    tax, low = F(0), 0
    for high, rate in BRACKETS[status]:
        tax += max(0, min(amount, high) - low) * F(rate, 100)
        low = high
    assert amount <= low
    return whole(tax) if taxable < 100_000 else tax


def federal_eic(earned, agi, children, joint, excluded):
    if excluded or not earned:
        return 0
    most, _, threshold, phase_in, phase_out = EIC[children]
    if joint:
        threshold = 31_160 if children else 18_140

    def row(income):
        middle = income // 50 * 50 + 25
        return whole(max(0, min(most, middle * phase_in) - max(0, middle - threshold) * phase_out))
    return min(row(earned), row(agi))


def price(unit, tenure, household, overrides=None, spender="OH", senior=False):
    overrides = overrides or {}
    status, adults, kids = unit["filingStatus"], unit["adults"], unit["dependents"]
    joint = status == "married-filing-jointly"
    people = len(adults) + len(kids)
    older = sum(a["age"] >= 65 for a in adults)
    assert all(a["age"] >= 18 and a["eligibleSsn"] for a in adults) and older < 2 + joint
    assert all(k["age"] < 17 and k["eligibleSsn"] and k["monthsInHome"] == 12 for k in kids)

    # Spending, miles and an ordinary home's value follow the household. Rates are Ohio's.
    cells, q = common({"state": spender, "tenure": tenure, "filingUnit": unit}, FUEL)
    rates = sales_tables()[1]
    spending = household.get("annualTaxableSpending", cells["sales"] * 100 / rates[spender])
    sales = spending * overrides.get("combinedSalesPercent", rates["OH"]) / 100
    ordinary, _, median = housing("OH")
    bill = 0
    if tenure == "owner" and senior:
        value, reduction, mills = SENIOR_LEVY
        bill = float((value - reduction) * mills)
    elif tenure == "owner":
        bill = overrides.get("annualPropertyBill", ordinary * household.get("homeValue", q["valuation"]) / median)
    gallons = q["gallons"]
    if "annualMiles" in household:
        gallons = household["annualMiles"] * 1.609344 * .09 / 3.785411784
    gallons *= household.get("litresPer100Km", 9) / 9

    # Form 1040 income. Section 125 leaves every wage base, a traditional deferral only federal wages.
    workers = q["workers"]
    gross = sum(w[0] for w in workers)
    covered = [g - h for g, _, h, _ in workers]
    wages = [g - h - k for g, _, h, k in workers]
    after_tax = sum(p - h for _, p, h, _ in workers)
    pensions = [a.get("annualQualifyingPension", 0) for a in adults]
    benefits = sum(a.get("socialSecurityBenefits", {}).get("taxable", 0) for a in adults)
    agi = sum(wages) + sum(pensions) + benefits
    # Section 86: the presets state taxable benefits, so check them against the two income tiers.
    received = sum(a.get("socialSecurityBenefits", {}).get("gross", 0) for a in adults)
    first, second = (32_000, 44_000) if joint else (25_000, 34_000)
    provisional = sum(wages) + sum(pensions) + F(received, 2)
    lower = min(F(received, 2), max(0, min(provisional, second) - first) / 2)
    assert benefits == min(F(85, 100) * received, lower + F(85, 100) * max(0, provisional - second))

    # IT 1040. Taxable Social Security leaves AGI. After-tax premiums sit on worksheet line 3
    # and other medical costs on line 4, above the rounded 7.5% floor (full-year employer plan).
    medical = household.get("annualUnreimbursedMedical", 0)
    ohio_medical = max(0, whole(after_tax) + whole(medical) - whole(F(75, 1000) * agi))
    magi = agi - benefits - ohio_medical
    exempt = people * (2_400 if magi <= 40_000 else 2_150 if magi <= 80_000 else 1_900 if magi < 500_000 else 0)
    taxable = max(0, magi - exempt)
    tax = whole(332 + F(275, 10_000) * (taxable - 26_050)) if taxable > 26_050 else 0
    due = tax

    def use(entitlement):
        nonlocal due
        amount = min(due, entitlement)
        due -= amount
        return amount

    # Schedule of Credits order: retirement, senior, care, exemptions, joint, EITC. No prior lump sum.
    annual = taxable < 100_000
    tiers = ((500, 0), (1_500, 25), (3_000, 50), (5_000, 80), (8_000, 130), (float("inf"), 200))
    retirement = use(next(award for top, award in tiers if sum(pensions) <= top) if annual else 0)
    age_credit = use(50 if older and annual else 0)

    # Form 2441 and its Ohio share. Then Schedule A against the standard deduction.
    standard = {"single": 16_100, "head-of-household": 24_150, "married-filing-jointly": 32_200}[status]
    standard += older * (1_650 if joint else 2_050)
    enhanced = older * max(0, 6_000 - F(6, 100) * max(0, agi - (150_000 if joint else 75_000)))
    gifts, interest = household.get("annualCharitableGifts", 0), household.get("annualMortgageInterest", 0)

    def care_credits(regular):
        care = unit.get("dependentCare")
        if not care:
            return 0, 0
        persons = care["persons"]
        assert all(p["ageAtCare"] < 13 for p in persons) and not care.get("excludedDependentCareBenefits")
        paid = min(sum(p["netExpenses"] for p in persons), 3_000 * min(2, len(persons)), *wages)
        percent = max(35, 50 - ceil(max(0, agi - 15_000) / 2_000))
        assert agi <= (150_000 if joint else 75_000)
        tentative = whole(F(paid * percent, 100))
        allowed = min(tentative, regular)
        return allowed, tentative if magi < 20_000 else whole(F(allowed, 4)) if magi < 40_000 else 0

    eic = federal_eic(sum(wages), agi, len(kids), joint, older or (not kids and min(a["age"] for a in adults) < 25))
    # The two care returns take the standard deduction, so Ohio's payment cannot feed back into it.
    care_regular = federal_schedule(agi - standard - enhanced, status) if unit.get("dependentCare") else 0
    care, ohio_care = care_credits(care_regular)
    ohio_care = use(ohio_care)
    exemption_credit = use(20 * people if taxable < 30_000 else 0)
    qualifying = [w + p for w, p in zip(wages, pensions)]
    share = 20 if taxable <= 25_000 else 15 if taxable <= 50_000 else 10 if taxable <= 75_000 else 5
    joint_credit = use(min(650, whole(F(due * share, 100))) if joint and min(qualifying) >= 500 and magi < 500_000 else 0)
    match = use(whole(F(3, 10) * eic))

    local = local_returns(sum(wages), sum(covered), magi, exempt, sum(pensions), bool(older))
    school = local["school-levy"] - local["school-senior"]
    city = local["city-home"] + local["city-work"] - local["city-credit"]
    if "countyEffectivePercentOfGross" in overrides:
        school = gross * F(str(overrides["countyEffectivePercentOfGross"])) / 100
    if "cityEffectivePercentOfGross" in overrides:
        city = gross * F(str(overrides["cityEffectivePercentOfGross"])) / 100
    payment = float(due + school + city)  # Withholding and estimates equal the 2026 liability.

    salt = min(40_400 - .30 * max(0, agi - 505_000), bill + max(sales, payment))
    itemized = interest + max(0, gifts - .005 * agi) + max(0, medical + after_tax - .075 * agi) + salt
    chosen = max(standard + min(gifts, 2_000 if joint else 1_000), itemized)
    assert not unit.get("dependentCare") or chosen == standard
    federal_taxable = max(0, agi - chosen - enhanced)
    regular = federal_schedule(federal_taxable, status)
    # 2026 Form 8880 (p672-form-8880.txt:37,61): two $2,000 caps at 10% give $400 in both joint edits.
    saver = 0
    if joint and any(w[3] for w in workers) and agi <= 80_500:
        assert agi > 52_500
        saver = min(regular, sum(min(2_000, w[3]) for w in workers) // 10)
    child = max(0, 2_200 * len(kids) - 50 * ceil(max(0, agi - (400_000 if joint else 200_000)) / 1_000))
    used = min(child, regular - care - saver)
    refund = min(child - used, 1_700 * len(kids), F(15, 100) * max(0, sum(wages) - 2_500))
    federal = regular - care - saver - used - refund - eic
    result = {
        "sales": sales, "property": bill, "federal_gasoline": gallons * .184,
        "state_gasoline": gallons * sum(n * rate for n, rate in FUEL) / 365,
        "county-income": school, "city-income": city, "default-county-income": school, "default-city-income": city,
        "default-local-refund": 0, "oh-other-worker-payroll": 0,
        "federal-social-security": .062 * sum(min(184_500, w) for w in covered),
        "federal-medicare": .0145 * sum(covered),
        "federal-additional-medicare": .009 * max(0, sum(covered) - (250_000 if joint else 200_000)),
        "federal-agi": agi, "federal-taxable": federal_taxable, "federal-regular": regular, "federal-care": care,
        "federal-ctc": used, "federal-actc": refund, "federal-eic": eic, "federal-income": federal,
        "oh-agi": magi, "oh-exemption": exempt, "oh-taxable": taxable, "oh-tax": tax,
        "oh-retirement": retirement, "oh-lump-sum-retirement-carryforward": 0, "oh-senior": age_credit,
        "oh-dependent-care": ohio_care if unit.get("dependentCare") else None, "oh-exemption-credit": exemption_credit,
        "oh-joint-credit": joint_credit if joint else None, "oh-eitc": match, "oh-working-age-housing-credit": 0,
        "state-income": due, "state-refund": 0, **{f"oh-{k}": v for k, v in local.items()}, "state-payment": payment,
    }
    charges = ("sales", "property", "federal_gasoline", "state_gasoline", "county-income", "city-income",
               "federal-social-security", "federal-medicare", "federal-additional-medicare", "federal-income",
               "state-income")
    return {k: None if v is None else float(v) for k, v in {**result, "signed": sum(result[k] for k in charges)}.items()}


def calculate(row, _quantities=None, _cells=None, spender="OH"):
    facts = row.get("seniorResidence", {})
    senior = any(a["age"] >= 65 for a in row["filingUnit"]["adults"])
    assert facts["ohPriorRetirementElection"] is False if "ohPriorRetirementElection" in facts else senior
    assert senior or facts["ohFullYearEmployerPlan"] and facts["ohScheduleAMedicalOnly"]
    assert not row["county"] and not row["medical"] and row["year"] == 2026
    if senior and facts["levies"]:
        value, _, mills = SENIOR_LEVY
        assert [(v["taxableValue"], v["mills"]) for v in facts["levies"]] == [(value, mills * 1000)]
        assert facts["priorRefundIncome"] <= 40_000
    return price(row["filingUnit"], row["tenure"], {"annualCharitableGifts": row["charity"],
                 "annualMortgageInterest": row["mortgageInterest"]}, spender=spender, senior=senior)


if __name__ == "__main__":
    mode, *args = sys.argv[1:]
    for entry in map(json.loads, sys.stdin):
        if mode == "--edits":
            s = entry["scenario"]
            assert s["home"] == "US-OH"
            print(entry["id"], f"{price(s['filingUnit'], s['tenure'], s['household'], s.get('homeOverrides'))['signed']:.4f}")
        elif mode == "--columns":
            print("/".join(entry[k] for k in KEY), f"{calculate(entry, spender=args[0])['signed']:.4f}")
        else:
            raise SystemExit("--edits or --columns HOME")
