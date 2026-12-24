"""PA 2026 launch worksheet. No priced lines are inputs."""
import csv
import hashlib
import json
from collections import Counter
from functools import cache
from math import ceil, floor
from pathlib import Path
import worksheet as shared

directory = Path(__file__).resolve().parent
population = 13_059_432
denom = 365 * 1_000_000  # days times ten-thousandths of a percentage point


def source(name):
    return shared.source(name + ".txt").splitlines()


def register(name):
    return csv.DictReader(source("p4-pa-" + name)[7:])


@cache
def districts():
    def schedules(name):
        return {r["PSD Code"]: r for r in register("register-" + name)}

    prior, update = schedules("2025-prior"), schedules("realtime")
    rates = {k: v for part in (1, 2, 3) for k, v in schedules(f"2026-{part}").items()}
    weights = Path("tests/us/p4-pa/population-weights.csv")
    assert hashlib.sha256(weights.read_bytes()).hexdigest() == "8077b35326b63fa09970cb3ddfc0c4727f715326d9a8d127b278354086b4de2d"
    areas, counties = Counter(), Counter()
    with weights.open() as f:
        for r in csv.DictReader(f):
            psd, n = r["PSD"], int(r["Residents"])
            counties[r["County FIPS"]] += n
            row = rates[psd]
            first = prior[psd] if "07/01/2026" in row.values() else row
            last = update[psd] if psd in ("510101", "360999") else row
            assert float(row["School District PIT (percent)"]) == 0
            assert max(float(row[k]) for k in row if "EIT LIE" in k) <= 12_000
            def points(record):
                return sum(round(10_000 * float(record[name + " EIT (percent)"]))
                           for name in ("Municipal Resident", "School District"))
            rate = points(first) * 181 + points(last) * 184
            fees = tuple((int(float(last[k + " LST (dollars)"])),
                          int(float(last[k + " LST LIE (dollars)"])))
                         for k in ("Municipal", "School District"))
            if psd == "580401":
                assert rate == sum(amount for amount, _ in fees) == 0
                assert float(row["Municipal Nonresident EIT (percent)"]) == 0
            areas[psd == "510101", rate, fees] += n
    assert len(counties) == 67 and len(weights.read_text().splitlines()) - 1 == 2631
    assert len(rates) == 2619 and sum(counties.values()) == population
    assert counties == {r["COUNTY"]: int(r["POPESTIMATE2025"])
                        for r in register("census-population") if r["SUMLEV"] == "050"}
    return areas


@cache
def local(gross, base, periods=52, cap=False):
    # One resident annual return per worker. Bracket the LST collection frequency.
    if gross == 0:
        return (0,) * 4
    assert base >= 12_000
    act = phila = fee = relief = 0
    for (city, rate, fees), n in districts().items():
        if city:
            phila += n * gross * rate / denom
            relief += n * gross * (rate / denom - .015)
        else:
            act += n * ((base * rate + denom // 2) // denom)
        amount = sum(v for v, low in fees if base >= low)
        if cap:
            amount = min(52, amount)
        fee += n * (amount if amount <= 10 else (100 * amount // periods) * periods / 100)
    return tuple(v / population for v in (act, phila, fee, relief))


def whole(v):
    return floor(v + .5)


@cache
def table(name, count):
    values = []
    for line in source(name):
        row = line.replace(",", "").split()
        if len(row) == count and all(part.isdigit() for part in row):
            values.append(tuple(map(int, row)))
    return values


def lookup(name, width, amount, index):
    hit, = [v for v in table(name, width) if v[0] <= amount < v[1]]
    return hit[2 + index]


def federal_tax(status, income):
    if income < 100_000:
        return lookup("p672-tax-table", 6, income, (0, 1, 3)[status])
    if status == 1:
        assert 211_400 < income <= 403_550
        return 35_932 + .24 * (income - 211_400)
    assert status == 0 and 105_700 < income < 640_600
    if income <= 201_775:
        return 17_966 + .24 * (income - 105_700)
    if income <= 256_225:
        return 41_024 + .32 * (income - 201_775)
    return 58_448 + .35 * (income - 256_225)


def oregon_spending(unit, workers):
    # The no-sales-tax home shares implied spending with the destination column.
    pop = {row.split("|")[1]: int(row.split("|")[-1]) for row in source("p4-w-population-irs")
           if row.startswith("040|")}
    tables, _ = shared.sales_tables()
    income = shared.retirement_receipts(unit) + sum(g - h - k for g, _, h, k in workers)
    size = len(workers) + len(unit["dependents"])
    weighted = people = 0
    for code, (rate, bands) in tables.items():
        n = pop[shared.FIPS[code]]
        people += n
        amount = next(c[size - 1] for lower, c in reversed(bands) if income >= lower)
        weighted += n * amount * 100 / rate
    assert len(tables) == 46 and people == 333_154_013
    return weighted / people


def price(row, quantities, cells, view, scenario=None, *, periods=52, petition=True,
          basis=None, saver=True, benchmark=False, exempt=False, phila_days=181,
          cap=False, taxable_pa_health=False, claim=True, pa_care=True):
    unit = row["filingUnit"]
    status = ("single", "married-filing-jointly", "head-of-household").index(unit["filingStatus"])
    joint = status == 1
    adults, kids = unit["adults"], unit["dependents"]
    assert len(adults) == 1 + joint and unit["eligibleForFilingStatus"]
    assert all(a["eligibleSsn"] for a in adults)
    assert all(c["eligibleSsn"] and c["relationship"] == "child" and c["monthsInHome"] == 12
               and c["childTaxCreditQualifyingChild"] and c["eitcQualifyingChild"] for c in kids)
    workers = quantities["workers"]
    gross = sum(g for g, *_ in workers)
    wages = [g - h - k for g, _, h, k in workers]
    fica = [g - h for g, _, h, _ in workers]
    pa_wages = [g for g, *_ in workers] if taxable_pa_health else fica
    income = sum(pa_wages)  # PA-40 includes both kinds of elective deferral
    pension = sum(a.get("annualQualifyingPension", 0) for a in adults)
    benefits = sum(a.get("socialSecurityBenefits", {}).get("gross", 0) for a in adults)
    provisional = sum(wages) + pension + benefits / 2
    lo, hi = (32_000, 44_000) if joint else (25_000, 34_000)
    taxable_ss = min(.85 * benefits, .5 * min(benefits, max(0, min(provisional, hi) - lo))
                     + .85 * max(0, provisional - hi))
    agi = sum(wages) + pension + taxable_ss
    seniors = sum(a["age"] >= 65 for a in adults)
    owner = row["tenure"] == "owner"
    home = (scenario or {}).get("home", "US-PA")[3:]
    h = (scenario or {}).get("household", {})
    o = (scenario or {}).get("homeOverrides", {})
    assert home == ("OR" if view == "column" else "PA")
    spending = (oregon_spending(unit, workers) if home == "OR" else cells["sales"] / .0634)
    sales = h.get("annualTaxableSpending", spending) * o.get("combinedSalesPercent", 6.34) / 100
    _, rent, value = shared.housing(home)
    rent = h.get("monthlyQualifyingRent", rent / 12) * h.get("qualifyingRentMonths", 12)
    prop = o.get("annualPropertyBill", h.get("homeValue", value) * 14_778_233_600 / 1_321_387_827_500) if owner else 0
    if seniors:
        residence = row["seniorResidence"]
        assert residence["ordinaryPrivatePension"] and residence["levies"] == [{"taxableValue":100000,"mills":30}]
        if owner:
            prop = 100_000 * 30 / 1_000
    miles = h.get("annualMiles", shared.mileage()[home] * len(adults))
    gallons = miles * 1.609344 * h.get("litresPer100Km", 9) / 100 / 3.785411784
    if not scenario:
        assert abs(gallons - quantities["gallons"]) < 1e-8
        assert abs(gallons * .587 - cells["state_gasoline"]) < 1e-8
        assert abs(gallons * .184 - cells["federal_gasoline"]) < 1e-8
        if not seniors:
            assert abs(prop - cells["property"]) < 1e-8

    # EIC table and PA Schedule SP. No partial forgiveness band is reached here.
    ceiling = ((19_540, 51_593, 58_629), (26_820, 58_863, 65_899))[joint][len(kids)]
    eic = 0
    if gross and agi < ceiling:
        assert agi == sum(wages)
        eic = lookup("p736-ok-tables", 10, agi, 4 * joint + len(kids))
    sp_max = (13_000 if joint else 6_500) + len(kids) * 9_500
    # Schedule SP Part C, lines 1 and 10. No other additions for these workers.
    sp_income = income + (0 if taxable_pa_health else sum(w[2] for w in workers))
    assert sp_income == gross and (sp_income <= sp_max or sp_income > sp_max + 2_250)
    pa_tax = (income * 307 + 5_000) // 10_000
    sp = pa_tax if sp_income <= sp_max else 0
    working = whole(eic / 10)
    count = 0
    if "dependentCare" in unit:
        care = unit["dependentCare"]
        assert not care.get("excludedDependentCareBenefits")
        assert all(p["ageAtCare"] < 13 for p in care["persons"])
        assert {p["personId"] for p in care["persons"]} == {c["id"] for c in kids}
        count = len(kids)
        if basis is None:
            basis = min(3_000 * count, *wages, sum(p["netExpenses"] for p in care["persons"]))
    else:
        basis = 0
    steps = ceil(max(0, agi - 15_000) / 2_000)
    assert not count or agi <= (150_000 if joint else 75_000)
    dc = min(whole(basis * max(20, 35 - steps) / 100), count * (1_050 if income <= 43_000 else 600))
    if not pa_care:
        dc = 0
    pit = pa_tax - sp - working - dc
    line13 = gross + pension + benefits / 2
    rebate = 0
    if seniors and claim:
        maximum = next((v for cap, v in [(8900,1000),(16700,770),(20030,460),(50080,380)]
                        if line13 <= cap), 0)
        extra = maximum / 2 if owner and line13 <= 33_390 and prop > .15 * line13 else 0
        rebate = min(maximum + extra, prop if owner else whole(20 * rent) / 100)

    county = o.get("countyEffectivePercentOfGross", 0) * gross / 100
    act, phila, fee, refund = map(sum, zip(*(local(g, w, periods, cap)
                                             for (g, *_), w in zip(workers, pa_wages))))
    if phila_days != 181:
        change = (phila_days - 181) * .00005 / 365 * gross * 1_574_281 / population
        phila += change
        refund += change
    if exempt:
        fee = 0
    if not sp or not petition:
        refund = 0
    if benchmark:
        act, phila, fee = [n * gross / 75_000 for n in local(75_000, 75_000, 1)[:3]]
        refund = 0
    if view == "aligned":
        assert row["county"] == "SUSQUEHANNA_COUNTY_PA"
        act = phila = fee = refund = 0
    if "cityEffectivePercentOfGross" in o:
        rate = o["cityEffectivePercentOfGross"]
        act = gross * o.get("paCityIncomeTaxPercentOfGross", rate) / 100
        fee, phila, refund = gross * rate / 100 - act, 0, 0
    local_paid = county + act + phila
    uc = gross * .0007

    # Evaluate the standard and both Schedule A alternatives. LST is never an income remittance.
    gifts, medical, interest = row["charity"], row["medical"], row["mortgageInterest"]
    std = (16_100, 32_200, 24_150)[status] + seniors * (1650 if joint else 2050)
    std += min(gifts, 2000 if joint else 1000)
    senior = seniors * max(0, 6000 - .06 * max(0, agi - (150_000 if joint else 75_000)))
    item = interest + max(0, gifts - .005 * agi) + max(0, medical - .075 * agi)
    line5a = max(0, pa_tax - sp) + local_paid + uc
    salt = prop + max(sales, line5a)
    assert salt < 40_400 and agi <= 505_000
    itemize = item + salt > std
    assert not itemize or line5a > sales
    state_paid = max(0, pa_tax - sp) + (uc if itemize else 0)
    deduction = max(std, item + salt)
    taxable = max(0, agi - deduction - senior)
    tax = federal_tax(status, taxable)
    excess = max(0, agi - (item if itemize else 0) - (140_200 if joint else 90_100))
    assert .26 * excess + .02 * max(0, excess - 244_500) <= tax
    care_fed = min(tax, whole(basis * max(35, 50 - steps) / 100))
    assert not dc or care_fed > 0
    savings = sum(min(2_000, a.get("traditional401kAnnual", 0) + a.get("roth401kAnnual", 0))
                  for a in adults)
    if savings:
        assert agi > (52_500 if joint else 26_250)
    retirement = min(tax - care_fed, .1 * savings) if saver and agi <= (80_500 if joint else 40_250) else 0
    award = max(0, 2_200 * len(kids) - 50 * ceil(max(0, agi - (400_000 if joint else 200_000)) / 1_000))
    ctc = min(tax - care_fed - retirement, award)
    actc = min(award - ctc, 1_700 * len(kids), .15 * max(0, sum(wages) - 2_500))
    lines = {"sales":sales, "property":prop, "federal-gasoline":gallons * .184,
             "state-gasoline":gallons * .587, "county-income":county, "city-income":act + phila + fee,
             "local-refund":-refund, "pa-employee-unemployment":uc,
             "federal-social-security":sum(min(w, 184_500) for w in fica) * .062,
             "federal-medicare":sum(fica) * .0145,
             "federal-additional-medicare":max(0, sum(fica) - (250_000 if joint else 200_000)) * .009,
             "federal-income":tax - care_fed - retirement - ctc - actc - eic, "state-income":pit - rebate}
    return dict(lines, signed=sum(lines.values()), agi=agi, deduction=deduction, senior=senior,
                taxable=taxable, salt=salt if itemize else 0, eit=act, wage=phila, lst=fee,
                paid=local_paid, statePaid=state_paid, payment=state_paid + local_paid,
                sp=sp, working=working, care=dc, ptrr=rebate, eic=eic, ctc=ctc, actc=actc,
                pa_base=income, pa_tax=pa_tax, sp_income=sp_income, ptrr_income=line13,
                federal_tax=tax, spending=spending,
                federalCare=care_fed, saver=retirement)


def calculate(row, quantities, cells):
    a, b = [price(row, quantities, cells, view) for view in ("aligned", "home")]
    hand = {k.replace("-gasoline", "_gasoline"): v for k, v in a.items()}
    hand["local-refund"] = -a["local-refund"]
    for key in ("city-income", "county-income", "eit", "wage", "lst", "signed", "federal-income", "salt"):
        hand["default-" + key] = b[key]
    return {**hand, "default-local-refund": -b["local-refund"], "default-local-payment": b["paid"],
            "default-state-payment": b["statePaid"], "default-state-income": b["state-income"],
            "state-refund": a["working"] + a["care"] + a["ptrr"],
            "default-state-refund": b["working"] + b["care"] + b["ptrr"],
            "review-philadelphia": -b["local-refund"] or 0,
            "review-care-and-working": a["care"] + a["working"],
            "review-rebate": a["ptrr"]}


if __name__ == "__main__":
    keys = shared.keyed(map(json.loads, (directory.parent / "pa.jsonl").read_text().splitlines()))
    assert len(keys) == 30
    records = list(shared.generate("PA", keys.values(), directory))
    with (directory / "hand.csv").open("w") as f:
        writer = csv.DictWriter(f, fieldnames=records[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)
    refs, alternatives = {}, {}
    def record(row, q, cells, view, scenario=None):
        key = "/".join((row["profile"], row["tenure"], view))
        assert key not in refs
        def run(**options):
            return price(row, q, cells, view, scenario, **options)
        main = refs[key] = run()
        options = {"benchmark":run(benchmark=True)}
        if main["lst"] and "cityEffectivePercentOfGross" not in (scenario or {}).get("homeOverrides", {}):
            options.update(monthly=run(periods=12), annual=run(periods=1), exempt=run(exempt=True),
                           early=run(phila_days=365), late=run(phila_days=0), capped=run(cap=True))
            if any(h for _, _, h, _ in q["workers"]):
                options["taxablePAHealth"] = run(taxable_pa_health=True)
        if main["ptrr"]:
            options["noRebate"] = run(claim=False)
        if main["local-refund"]:
            options["noPetition"] = run(petition=False)
        if main["care"]:
            options.update(denied=run(basis=0), noScheduleDC=run(pa_care=False))
            if row["profile"] == "mfj-child-care":
                options.update(only5000=run(basis=5000), onePerson=run(basis=3000))
                for name, reduction in (("only5000", 1000), ("onePerson", 3000)):
                    for line, rate in (("federal-income", 35), ("state-income", 20)):
                        assert options[name][line] - main[line] == reduction * rate // 100, (key, name, line)
        if main["saver"]:
            options["noSaver"] = run(saver=False)
        alternatives[key] = {k:r["signed"] for k,r in options.items()}
        alternatives[key]["benchmarkPayment"] = options["benchmark"]["payment"]
    for (_, profile, tenure), raw in keys.items():
        row = {k: raw[k] for k in (*shared.KEY, "year", "filingUnit", "county", "seniorResidence",
                                    "charity", "medical", "mortgageInterest") if k in raw}
        cells, q = shared.common(row)
        for view in ("aligned", "home"):
            record(row, q, cells, view)
    for case in json.loads((directory.parent / "facts.json").read_text()):
        scenario, view = case["scenario"], case["view"]
        profile, tenure = case["profile"], case["tenure"]
        h = scenario["household"]
        row = dict(state="PA", year=2026, profile=profile, tenure=tenure, filingUnit=scenario["filingUnit"],
                   charity=h.get("annualCharitableGifts", 0), medical=h.get("annualUnreimbursedMedical", 0),
                   mortgageInterest=h.get("annualMortgageInterest", 0),
                   seniorResidence=keys["PA", profile, tenure].get("seniorResidence"))
        cells, q = shared.common(row)
        record(row, q, cells, view, scenario)
    assert len(refs) == 152
    (directory.parent / "alternatives.json").write_text(json.dumps(alternatives, sort_keys=True))
    (directory.parent / "refs.json").write_text(json.dumps(refs, sort_keys=True))
    print("Act 32, Philadelphia, annual LST benchmark", *local(75_000, 75_000, 1)[:3])
