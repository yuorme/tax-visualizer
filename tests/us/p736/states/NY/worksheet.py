"""Independent IT-201 worksheet for the 15 New York launch profiles only."""
import csv
from functools import cache
from math import ceil, floor
from worksheet import SOURCES, common, housing, sales_tables

# §615(a) imports pre-TCJA IRC §§68(b) and 1(f). Only joint filers here
# reach line 40. Check the other two statuses and prior vintage independently.
@cache
def indexed(year):
    totals = {}
    for line in (SOURCES / "p736-ny-index.txt").read_text().splitlines():
        if line[:4] in ("2012", "2024", "2025"):
            end, *indices = line.split()
            assert len(indices) == 12
            totals[int(end)] = sum(int(cell.replace(".", "")) for cell in indices)
    return tuple(50 * (base * totals[year - 1] // (50 * totals[2012]))
                 for base in (300_000, 275_000, 250_000))


CARRY = indexed(2025)[0]
CURRENT = indexed(2026)[0]
assert indexed(2025) == (408_850, 374_800, 340_700)
assert indexed(2026) == (419_700, 384_750, 349_750)

SINGLE, JOINT, HEAD = "single", "married-filing-jointly", "head-of-household"
STANDARD = {SINGLE: 8_000, JOINT: 16_050, HEAD: 11_200}


def whole(value):
    return floor(value + .5)


# IT-2105-I pp. 8 and 10: (over, base tax, rate), then fixed credit, first band end and rate-reduction base.
NYC = {SINGLE: ([(0, 0, .03078), (12_000, 369, .03762), (25_000, 858, .03819), (50_000, 1_813, .03876)], 63, 21),
       JOINT: ([(0, 0, .03078), (21_600, 665, .03762), (45_000, 1_545, .03819), (90_000, 3_264, .03876)], 125, 37),
       HEAD: ([(0, 0, .03078), (14_400, 443, .03762), (30_000, 1_030, .03819), (60_000, 2_176, .03876)], 63, 25)}
# IT-270-I federal AGI thresholds for one and two dependents.
ELIMINATION = {JOINT: (37_765, 47_580), HEAD: (32_339, 37_801)}


@cache
def residents():
    lines = (SOURCES / "p4-ne-ny-population-2025.txt").read_text().splitlines()
    population = {r["NAME"]: int(r["POPESTIMATE2025"]) for r in csv.DictReader(lines[5:])}
    counties = [name for name in population if name.endswith(" County")]
    assert len(counties) == 62 and sum(population[c] for c in counties) == population["New York"]
    assert sum(population[name + " County"] for name in ("Bronx", "Kings", "New York", "Queens",
                                                        "Richmond")) == population["New York city"]
    return tuple(population[k] for k in ("New York city", "Yonkers city", "New York"))


def city_eic(nyagi, eic):
    # IT-215-I Worksheet C. The rate falls .002% per dollar on each ramp, at four decimals.
    for top, rate, over in ((5_000, 3_000, 0), (7_500, 3_000, 4_999), (15_000, 2_500, 0), (17_500, 2_500, 14_999),
                            (20_000, 2_000, 0), (22_500, 2_000, 19_999), (40_000, 1_500, 0), (42_500, 1_500, 39_999),
                            (float("inf"), 1_000, 0)):
        if nyagi < top:
            return whole(eic * (rate - (whole((nyagi - over) / 5) if over else 0)) / 10_000)


def city_bills(status, people, kids, agi, nyagi, taxable, state, eic):
    """NYC tax less credits (IT-201 lines 47-54, 69-70a) and the Yonkers surcharge (line 55)."""
    brackets, fixed, base = NYC[status]
    over, tax, rate = [b for b in brackets if taxable > b[0]][-1] if taxable else brackets[0]
    tax = whole(tax + rate * (taxable - over))
    if status == SINGLE:
        household = 15 if agi <= 10_000 else 10 if agi <= 12_500 else 0
    else:
        household = people * next((a for top, a in ((15_000, 30), (17_500, 25), (20_000, 15), (22_500, 10))
                                   if agi <= top), 0)
    line54 = max(0, tax - household)
    earned = city_eic(nyagi, eic)
    eliminated = 0
    if kids:
        left = max(0, 5_000 - max(0, agi - ELIMINATION[status][kids - 1]))
        eliminated = whole(max(0, line54 - earned) * left / 5_000)
    first = brackets[1][0]
    reduction = whole(.00171 * taxable) if taxable <= first else base + whole(.00228 * (taxable - first))
    assert taxable <= 500_000
    school = (fixed if agi <= 250_000 else 0) + reduction
    return line54 - earned - eliminated - school, whole(.1675 * max(0, state)), line54


@cache
def table(name, columns):
    rows = []
    for line in (SOURCES / name).read_text().replace(",", "").replace("|", " ").splitlines():
        fields = line.split()
        if len(fields) == columns and all(x.isdigit() for x in fields):
            rows.append(tuple(map(int, fields)))
            if columns == 5 and rows[-1][1] == 65_000:
                break  # Stop before the NYC table.
    return rows


def lookup(rows, income, column):
    hit, = [row for row in rows if row[0] <= income < row[1]]
    return hit[2 + column]


def schedule(status, income, taxable):
    # IT-2105-I page 10 and recapture worksheets 1, 3 and 8.
    if status == JOINT and taxable > 323_200:
        assert 373_200 <= income < 2_155_350
        return whole(17_928 + .0685 * (taxable - 323_200)) + 1_140 + 3_071
    if status == SINGLE and taxable > 215_400:
        assert 265_400 <= income < 1_077_550
        return whole(12_141 + .0685 * (taxable - 215_400)) + 567 + 2_047
    if status == SINGLE and taxable > 80_650:
        return whole(4_191 + .059 * (taxable - 80_650))
    lower = {JOINT: 27_900, SINGLE: 13_900, HEAD: 20_900}[status]
    if taxable <= lower:
        assert taxable <= {JOINT: 17_150, SINGLE: 8_500, HEAD: 12_800}[status]
        return whole(taxable * 39 / 1_000)
    tax = {JOINT: 1_174, SINGLE: 586, HEAD: 879}[status] + .054 * (taxable - lower)
    if income > 107_650:
        assert status == JOINT and income < 157_650
        tax += (.054 * taxable - tax) * whole((income - 107_650) / 5) / 10_000
    return whole(tax)


def itemized(joint, agi, gifts, mortgage, bill, payment, threshold, medical):
    # IT-196 lines 5, 6, 10, 16, 40, 41 (Worksheet 2) and 46 (Worksheet 3).
    assert agi <= 475_000 and gifts <= .60 * agi
    if agi <= 100_000:
        return whole(max(0, medical - agi * .10)) + whole(bill) + mortgage + whole(max(0, gifts - agi * .005))
    assert not medical and (joint or agi < indexed(2025)[2])
    line5 = whole(payment)
    subject = line5 + whole(bill) + mortgage + whole(max(0, gifts - agi * .005))
    limit = min(whole(.80 * subject), whole(.03 * max(0, agi - (threshold if joint else indexed(2025)[2]))))
    ratio = whole(10_000 * limit / subject) if subject else 0
    line41 = line5 - whole(line5 * ratio / 10_000)
    line45 = subject - limit - line41
    assert agi >= (250_000 if joint else 150_000)
    return line45 - whole(line45 / 4)


def federal(status, agi, earned, ages, children, expenses, eic, salt, charity, mortgage, medical, saver):
    joint = status == JOINT
    seniors = sum(age >= 65 for age in ages)
    standard = {SINGLE: 16_100, JOINT: 32_200, HEAD: 24_150}[status] + seniors * (1_650 if joint else 2_050)
    senior = seniors * max(0, 6_000 - .06 * max(0, agi - (150_000 if joint else 75_000)))
    assert agi <= 505_000 and salt <= 40_400
    itemized = salt + mortgage + max(0, charity - .005 * agi) + max(0, medical - .075 * agi)
    standard += min(charity, 2_000 if joint else 1_000)
    taxable = max(0, agi - max(standard, itemized) - senior)
    if taxable < 100_000:
        tax = lookup(table("p672-tax-table.txt", 6), taxable, {SINGLE: 0, JOINT: 1, HEAD: 3}[status])
    elif joint:
        assert 211_400 < taxable < 403_550
        tax = 35_932 + .24 * (taxable - 211_400)
    elif taxable <= 201_775:
        assert status == SINGLE and taxable > 105_700
        tax = 17_966 + .24 * (taxable - 105_700)
    elif taxable <= 256_225:
        tax = 41_024 + .32 * (taxable - 201_775)
    else:
        tax = 58_448 + .35 * (taxable - 256_225)
    # No AMT on the selected routes, even before child and care credits.
    amti = agi - itemized + salt if itemized > standard else agi
    excess = max(0, amti - (140_200 if joint else 90_100))
    assert .26 * excess + .02 * max(0, excess - 244_500) <= tax
    rate = max(35, 50 - ceil(max(0, agi - 15_000) / 2_000))
    if expenses:
        assert agi <= (150_000 if joint else 75_000)
    care = min(tax, expenses * rate / 100)
    award = max(0, 2_200 * children - 50 * ceil(max(0, agi - (400_000 if joint else 200_000)) / 1_000))
    ctc = min(tax - care - saver, award)
    actc = min(award - ctc, 1_700 * children, .15 * max(0, earned - 2_500))
    return {"federal-income": tax - care - saver - ctc - actc - eic, "federal-care": care,
            "federal-saver": saver, "regular": tax,
            "federal-ctc": ctc, "federal-actc": actc, "federal-taxable": taxable,
            "federal-deduction": max(standard, itemized), "schedule-1a": senior,
            "salt": salt if itemized > standard else 0}


def calculate(row, quantities, cells):
    unit = row["filingUnit"]
    status = unit["filingStatus"]
    joint = status == JOINT
    adults, kids = unit["adults"], unit["dependents"]
    assert row["county"] == "ALBANY_COUNTY_NY" and not row.get("caseFacts")
    assert unit["eligibleForFilingStatus"] and all(a["eligibleSsn"] for a in adults)
    assert len(adults) == 1 + joint and len(kids) <= 2
    assert all(k["eligibleSsn"] and k["monthsInHome"] == 12 and k["relationship"] == "child"
               and k["childTaxCreditQualifyingChild"] and k["eitcQualifyingChild"] for k in kids)
    workers = quantities["workers"]
    gross = sum(g for g, *_ in workers)
    wages = [g - h - k for g, _, h, k in workers]
    pfl = sum(min(g * .00432, 411.91) for g, *_ in workers)
    disability = sum(min(.005 * g / 52, .60) * 52 for g, *_ in workers)
    overrides = row.get("homeOverrides", {})
    county = gross * overrides.get("countyEffectivePercentOfGross", 0) / 100
    percent = overrides.get("cityEffectivePercentOfGross")
    medical = row["medical"] + sum(p - h for _, p, h, _ in workers)
    assert all(g == 0 or g / 52 > 120 for g, *_ in workers)
    pension = [a.get("annualQualifyingPension", 0) for a in adults]
    benefits = sum(a.get("socialSecurityBenefits", {}).get("gross", 0) for a in adults)
    other = sum(wages) + sum(pension)
    provisional = other + benefits / 2
    base, upper = (32_000, 44_000) if joint else (25_000, 34_000)
    ssa = min(.85 * benefits, .5 * min(benefits, max(0, min(upper, provisional) - base))
              + .85 * max(0, provisional - upper))
    agi = other + ssa
    assert all(not p or a["age"] >= 60 for a, p in zip(adults, pension, strict=True))
    nyagi = agi - ssa - sum(min(20_000, p) for p in pension)

    # IT-214 and the p858 representative parcel. Lowest line 12 rent factor is 50%.
    senior = row.get("seniorResidence")
    owner = row["tenure"] == "owner"
    star = 0
    if owner and senior:
        assert max(a["age"] for a in adults) >= 65 and 30_000 <= 110_750
        star = 1_000
        assert senior["billCredit"] == star and [v["mills"] for v in senior["levies"]] == [10, 15]
        assert all(v["taxableValue"] == 300_000 * .50 for v in senior["levies"])
        cells["property"] = 300_000 * .50 * (10 + 15) / 1_000 - star
    if agi <= 18_000:
        assert not senior
        assert quantities["valuation"] > 85_000 if owner else quantities["rent"] * .5 / 12 > 450

    # IT-201 household tables 1 and 2, IT-215 lines 10-16 and IT-213 lines 1-9.
    household = 0
    if status == SINGLE and agi <= 28_000:
        assert 7_000 < agi <= 25_000
        household = 45 if agi <= 20_000 else 40
    if status != SINGLE and agi <= 32_000:
        assert 7_000 < agi <= 22_000
        household = 60 + (len(adults) + len(kids) - 1) * (15 if agi <= 20_000 else 10)
    ceiling = ((19_540, 51_593, 58_629), (26_820, 58_863, 65_899))[joint][len(kids)]
    eic = 0
    if gross and agi < ceiling:
        assert agi == sum(wages)
        eic = lookup(table("p736-ok-tables.txt", 10), agi, 4 * joint + len(kids))
    children = sum(1_000 if k["age"] < 4 else 500 for k in kids if k["age"] < 17)
    excess = max(0, agi // 1_000 - (110 if joint else 75))
    child = max(0, children - whole(16.50 * excess))

    # 2026 IT-216 lines 1-11, 16 and 17-21. Both paying households exceed the NYC ceiling.
    expenses = care = 0
    if "dependentCare" in unit:
        care_bills = {p["personId"]: p["netExpenses"] for p in unit["dependentCare"]["persons"]}
        eligible = [k for k in kids if k["age"] < 13]
        assert len(eligible) in (1, 2) and not unit["dependentCare"].get("excludedDependentCareBenefits")
        assert all(p["ageAtCare"] < 13 for p in unit["dependentCare"]["persons"])
        assert set(care_bills) == {k["id"] for k in eligible} and agi > 30_000 and nyagi <= 750_000
        expenses = min(sum(care_bills.values()), 3_000 * len(eligible), *wages)
        rate = max(400, 5_500 - whole(max(0, nyagi - 15_000) / 40))
        care = whole(expenses * rate / 10_000)

    def liability(payment, threshold=CARRY):
        deduction = STANDARD[status]
        if row["charity"] or row["mortgageInterest"] or medical:
            deduction = max(deduction, itemized(joint, agi, row["charity"], row["mortgageInterest"],
                                                cells["property"], payment, threshold, medical))
        else:
            assert cells["property"] < deduction
        taxable = max(0, nyagi - deduction - 1_000 * len(kids))
        tax = schedule(status, nyagi, taxable)
        filed = tax
        if nyagi <= 107_650 and taxable < 65_000:
            filed = lookup(table("p858-ny-table.txt", 5), taxable, (SINGLE, JOINT, HEAD).index(status))
        earned = max(0, (3 * eic + 5) // 10 - household)
        refunds = earned + child + care
        return dict(net=max(0, tax - household) - refunds,
                    filed=max(0, filed - household) - refunds, earned=earned,
                    refund=refunds, deduction=deduction, applied=min(tax, household), taxable=taxable)

    def city(state):
        # Each return's own IT-201 line 38 and line 46 less refundable state credits, at the same rates
        # as the app's estimated schedule. Neither city taxes anyone else, so weight by residents.
        if percent is not None:
            return gross * percent / 100, 0, gross * percent / 100
        nyc, yonkers, line54 = city_bills(status, len(adults) + len(kids), len(kids), agi, nyagi, state["taxable"],
                                  state["net"], eic)
        here, there, everyone = residents()
        return ((max(0, nyc) * here + yonkers * there) / everyone, max(0, -nyc) * here / everyone,
                (line54 * here + yonkers * there) / everyone)

    # Topic 424 keeps deferrals in FICA wages. Form 8880 lines 6-12.
    fica = [g - h for g, _, h, _ in workers]
    ss = sum(.062 * min(184_500, wage) for wage in fica)
    medicare = .0145 * sum(fica)
    extra = .009 * max(0, sum(fica) - (250_000 if joint else 200_000))
    saver = 0
    for a, (_, _, _, deferred) in zip(adults, workers, strict=True):
        contribution = deferred + a.get("roth401kAnnual", 0)
        if contribution and agi <= (80_500 if joint else 40_250):
            assert joint and agi > 60_375
            saver += .10 * min(2_000, contribution)

    # Price the preliminary remittance with the carried estimate used to
    # define the PE input. Recompute the resident tax at that *same* payment.
    prelim = liability(0)
    ordinary = prelim["net"] + prelim["refund"]
    # A New York City refund does not reduce the local payment on Schedule A.
    local_payment = county + city(prelim)[2]

    def us(remitted, qualifying=expenses):
        return federal(status, agi, sum(wages), [a["age"] for a in adults], len(kids), qualifying, eic,
                       max(remitted, cells["sales"]) + cells["property"], row["charity"],
                       row["mortgageInterest"], medical, saver)

    result = {
        "federal-social-security": ss, "federal-medicare": medicare, "federal-additional-medicare": extra,
        "property": cells["property"], "ny-star": star, "ny-real-property-credit": 0,
        "state_gasoline": quantities["gallons"] * (.08 + .158 + .0005 + .1375 / 42),
        "ny-paid-family-leave": pfl, "ny-disability": disability, "ny-ui": 0,
        "county-income": 0, "city-income": 0, "local-refund": 0,
        "default-county-income": county,
        "default-local-payment": local_payment,
        "ny-household": prelim["applied"], "ny-earned-income": prelim["earned"],
        "ny-empire-child": child, "ny-dependent-care-2026": care, "nyc-dependent-care-inventory": 0,
        "state-refund": prelim["refund"], "federal-eic": eic, "ny-agi": nyagi, "federal-agi": agi,
    }
    for prefix, remitted in (("", 0), ("default-", local_payment)):
        candidate = ordinary + remitted + pfl + disability
        include = candidate >= cells["sales"] and us(candidate)["salt"] > 0
        payment = ordinary + (pfl + disability if include else 0)
        paid = payment + remitted
        carried = liability(paid)

        def local(state):
            charge, refund, _ = city(state) if prefix else (0, 0, 0)
            return charge - refund + (county if prefix else 0)

        final = liability(paid, CURRENT)
        result.update({prefix + "state-payment": payment, prefix + "state-income": final["filed"],
                       prefix + "carried-income": carried["net"], prefix + "ny-deduction": carried["deduction"],
                       prefix + "line5a": max(paid, cells["sales"])})
        fed = us(paid)
        result.update({prefix + field: value for field, value in fed.items()})
        direct = (cells["property"] + cells["sales"] + cells["federal_gasoline"] + result["state_gasoline"]
                  + ss + medicare + extra)
        direct += local(carried)
        if prefix:
            result["default-city-income"], result["default-local-refund"], _ = city(carried)
            if result["default-local-refund"]:  # PE has no NYC refund in the Albany return.
                result["review-nyc-refund"] = result["default-local-refund"]
        signed = direct + pfl + disability + fed["federal-income"] + final["filed"]
        result[prefix + "signed"] = signed
        result[prefix + "carried-signed"] = signed + carried["filed"] - final["filed"]
        if row.get("scenario"):
            continue

        if care:
            # Holding the federal claim fixed versus losing qualifying expenses on both forms.
            # A smaller NY refundable credit also raises the Yonkers surcharge.
            def denied(lost):
                return signed + lost + local(dict(carried, net=carried["net"] + lost)) - local(carried)

            result[prefix + "no-ny-care"] = denied(care)
            result[prefix + "no-care"] = denied(care) + us(paid, 0)["federal-income"] - fed["federal-income"]
            if joint:
                # Either bill alone clears the two-person cap only if it reaches 6,000.
                for cost in care_bills.values():
                    one = min(cost, 6_000)
                    result[prefix + "only-" + str(cost)] = (denied(care - whole(one * rate / 10_000))
                                                             + us(paid, one)["federal-income"] - fed["federal-income"])
        # Keep the same gross wages. Rerun the deduction for a smaller worker remittance.
        for label, removed in (("no-db", disability), ("no-pfl", pfl), ("neither", pfl + disability)):
            revised = paid - (removed if include else 0)
            changed = liability(revised)
            result[prefix + label] = (direct - local(carried) + local(changed) + pfl + disability - removed
                                      + us(revised)["federal-income"] + changed["filed"])
            if row["charity"]:
                result[prefix + "paid-" + label] = result[prefix + label] + removed
        if joint and row["charity"]:
            # First hold the fixture payment fixed. Then reprice both returns with a new estimate.
            for limit in (CARRY, 418_350, CURRENT):
                tag = prefix + "limit-" + str(limit) + "-"
                fixed = liability(paid, limit)
                first = liability(0, limit)
                new_local = county + city(first)[2] if prefix else 0
                new_paid = first["net"] + first["refund"] + pfl + disability + new_local
                changed = liability(new_paid, limit)
                result.update({tag + "fixed": fixed["net"], tag + "deduction": fixed["deduction"],
                               tag + "payment": new_paid, tag + "net": changed["net"],
                               tag + "local": local(changed), tag + "federal": us(new_paid)["federal-income"]})
            if prefix and not owner:
                result["review-ny-it196"] = final["filed"]
    return result


def scenario(row, sample):
    """Independent default, column or edit. Use home quantities with NY rates and parcel."""
    home = row["home"][3:]
    assert home in ("NV", "NY")
    cells, quantities = common(dict(row, state=home))
    hh, over = row["household"], row.get("homeOverrides", {})
    bill, _, value = housing("NY")
    if row["tenure"] == "owner":
        cells["property"] = over.get("annualPropertyBill", hh.get("homeValue", quantities["valuation"]) * bill / value)
    spend = hh.get("annualTaxableSpending", cells["sales"] * 100 / sales_tables()[1][home])
    cells["sales"] = spend * over.get("combinedSalesPercent", sales_tables()[1]["NY"]) / 100
    if "annualMiles" in hh:
        quantities["gallons"] = hh["annualMiles"] * 1.609344 * .09 / 3.785411784
    if hh.get("litresPer100Km") == 0:
        quantities["gallons"] = 0
    cells["federal_gasoline"] = quantities["gallons"] * .184
    facts = dict(row, scenario=True, county="ALBANY_COUNTY_NY", seniorResidence=sample.get("seniorResidence"),
                 medical=hh.get("annualUnreimbursedMedical", 0), charity=hh.get("annualCharitableGifts", 0),
                 mortgageInterest=hh.get("annualMortgageInterest", 0))
    cells.update(calculate(facts, quantities, cells))
    return cells
