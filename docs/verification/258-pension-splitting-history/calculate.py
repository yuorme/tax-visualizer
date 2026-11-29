"""Independent arithmetic for #258; no production engine or YAML imports.

Annual brackets: cached T1/AB428/TP-1 returns; Schedule F thresholds: cached annual Schedule F.
Eligibility and election caps: cached 258-t1032 / 258-schedule-q, linked in the verification note.
Run from the repository root; writes only the NEW pension-splitting-history fixture.
"""
import json
from decimal import Decimal, ROUND_CEILING
from pathlib import Path

D = lambda n: Decimal(str(n))
FED = {
    2019: [47630, 95259, 147667, 210371],
    2020: [48535, 97069, 150473, 214368],
    2021: [49020, 98040, 151978, 216511],
    2022: [50197, 100392, 155625, 221708],
    2023: [53359, 106717, 165430, 235675],
    2024: [55867, 111733, 173205, 246752],
}
AB = {
    2019: [131220, 157464, 209952, 314928],
    2020: [131220, 157464, 209952, 314928],
    2021: [131220, 157464, 209952, 314928],
    2022: [134238, 161086, 214781, 322171],
    2023: [142292, 170751, 227668, 341502],
    2024: [148269, 177922, 237230, 355845],
}
QC = {
    2019: [43790, 87575, 106555],
    2020: [44545, 89080, 108390],
    2021: [45105, 90200, 109755],
    2022: [46295, 92580, 112655],
    2023: [49275, 98540, 119910],
    2024: [51780, 103545, 126000],
}
FUND = {2019: (14915, 51855), 2020: (15170, 52745), 2021: (15360, 53410),
        2022: (15765, 54820), 2023: (16780, 58350), 2024: (17630, 61315)}
OAS = {2019: [601.45, 601.45, 607.46, 613.53], 2020: [613.53, 613.53, 613.53, 614.14],
       2021: [615.37, 618.45, 626.49, 635.26], 2022: [642.25, 648.67, 733.51, 754.05],
       2023: [756.32, 760.10, 768.46, 778.45], 2024: [784.67, 784.67, 790.16, 800.44]}
RECOVERY = {2019: 77580, 2020: 79054, 2021: 79845, 2022: 81761, 2023: 86912, 2024: 90997}


def tax(n, limits, rates):
    n = max(D(0), D(n))
    lower = total = D(0)
    for upper, rate in zip([*limits, n], rates):
        total += max(D(0), min(n, D(upper)) - lower) * D(rate)
        lower = D(upper)
    return total


def federal(year, income):
    return tax(income, FED[year], [.15, .205, .26, .29, .33])


def alberta(year, income):
    return tax(income, AB[year], [.10, .12, .13, .14, .15])


def quebec(year, income):
    return tax(income, QC[year], [.15, .20, .24, .2575] if year <= 2022 else [.14, .19, .24, .2575])


def fund(year, income):
    threshold, upper = FUND[year]
    return (min(D(150), D('.01') * max(D(0), D(income) - threshold)) if income <= upper
            else min(D(1000), D(150) + D('.01') * (D(income) - upper)))


def pension(amount, age=65, kind="rppLifetime", **extra):
    return dict(age=age, birthMonth=1, retirementIncome=[dict(type=kind, amount=amount)], **extra)


cases = []


def add(year, name, province, people, expected, **fields):
    case = dict(id=f"{year}-{province}-{name}", year=year, province=province,
                household=dict(people=people), expected={k: float(v) for k, v in expected.items()})
    for key in ["election", "optimum"]:
        if key in fields:
            case[key] = fields.pop(key)
    case["household"].update(fields)
    cases.append(case)


for year in FED:
    # No personal/refundable credits: the higher earner's marginal rate strictly exceeds the recipient's.
    cap_total = federal(year, 310000) + federal(year, 10000) + alberta(year, 310000) + alberta(year, 10000)
    for kind, age, survivor in [("rppLifetime", 64, False), ("rrif", 65, False),
                                ("rrspAnnuity", 65, False), ("rrif", 64, True), ("rrspAnnuity", 64, True)]:
        donor = pension(20000, age, kind, oth=300000)
        if survivor:
            donor["retirementIncome"][0]["survivorEligible"] = True
        add(year, f"cap-{kind}-{age}-{survivor}", "AB", [donor, {}], {
            "netTotal": cap_total, "cash": 320000, "breakdown.pensionSplit.federal.amount": 10000,
            "breakdown.pensionSplit.federal.from": 0, "breakdown.pensionSplit.federal.share": .5,
            "list.0.ti": 310000, "list.1.ti": 10000,
        })
    for kind in ["rrif", "rrspAnnuity", "rrspWithdrawal"]:
        add(year, f"excluded-{kind}", "AB", [pension(20000, 64, kind, oth=300000), {}], {
            "netTotal": federal(year, 320000) + alberta(year, 320000), "cash": 320000,
        })
    add(year, "both-reverse", "AB", [pension(2000, 64), pension(20000, 64, oth=300000)], {
        "netTotal": cap_total + federal(year, 12000) - federal(year, 10000)
                    + alberta(year, 12000) - alberta(year, 10000),
        "breakdown.pensionSplit.federal.amount": 10000, "breakdown.pensionSplit.federal.from": 1,
        "list.0.ti": 12000, "list.1.ti": 310000,
    })
    add(year, "zero-tie", "AB", [pension(1000, 64), pension(1000, 64)], {
        "netTotal": 0, "breakdown.pensionSplit.federal.amount": 0, "breakdown.pensionSplit.saving": 0,
    }, useBpa=True)

    for age, kind, f, q in [(64, "rppLifetime", 10000, 0), (65, "rppLifetime", 10000, 10000),
                             (65, "rrspWithdrawal", 0, 10000)]:
        total = D('.835') * (federal(year, 220000-f) + federal(year, f))
        total += quebec(year, 220000-q) + quebec(year, q) + fund(year, 220000-q) + fund(year, q)
        add(year, f"age-{age}-{kind}", "QC", [pension(20000, age, kind, oth=200000), {}], {
            "netTotal": total, "cash": 220000, "breakdown.pensionSplit.federal.amount": f,
            "breakdown.pensionSplit.provincial.amount": q,
        })

    mixed = dict(age=65, birthMonth=1, retirementIncome=[dict(type="rppLifetime", amount=1000),
                                                        dict(type="rrif", amount=9000)])
    for recipient_age, incoming in [(64, 500), (65, 2000)]:
        add(year, f"recipient-{recipient_age}-subset", "AB", [mixed, pension(200, recipient_age, oth=30000)], {
            "list.1.breakdown.seniorCredits.eligibleFederal": incoming + 200,
            "list.1.breakdown.seniorCredits.federalPension": min(2000, incoming + 200), "cash": 40200,
        }, useBpa=True, election=dict(federal=2000))

    oas = sum(map(D, OAS[year])) * 3
    add(year, "oas-recovery", "QC", [pension(2000, 76, oas=True, cppQpp=12000,
                                              oth=float(D(RECOVERY[year])-oas-12000)), {}], {
        "list.0.breakdown.netIncome.oasRecovery": 225 if year == 2021 else 150,
    }, election=dict(federal=1000, provincial=0))

    # The signed-income/FTC example has zero recipient tax up to $28,144.57 on each axis.
    # Donor FTC capacities cover the withholding when .12525*(29000-f) + qcRate*(29000-q) <= 1500.
    # Once donor Schedule F is capped, recipient Schedule F rises by .01 per dollar of q.
    # Earlier years attain the $300 household cap plateau; later ones bind the FTC crossover.
    rate = D('.15') if year <= 2022 else D('.14')
    crossing = D(29000) - (D(1500) - D('.12525') * D('855.43')) / rate
    donor_plateau = D(72000 - FUND[year][1])
    q = max(crossing, donor_plateau).quantize(D('.01'), rounding=ROUND_CEILING)
    minimum = D(1500) + fund(year, D(72000)-q) + fund(year, D(10000)+q)
    people = [pension(62000, 68, fd=10000, rrsp=43000), dict(age=68, birthMonth=1, oth=10000, rrsp=38144.57)]
    add(year, "joint-ftc-explicit", "QC", people, {"netTotal": minimum, "wh": 1500},
        election=dict(federal=28144.57, provincial=float(q)), whRate=.15)
    add(year, "joint-ftc-automatic", "QC", people, {"wh": 1500}, optimum=float(minimum), whRate=.15)

care_people = [pension(4000, 64, rrsp=10000), dict(oth=22500)]
care = dict(mode="manual", children=[dict(age=4, expenses=8000)], manualClaims=[8000, 0])
for amount, rate in [(0, D('.73')), (D('.01'), D('.71'))]:
    add(2021, f"enhanced-care-{amount}", "ON", care_people, {
        "breakdown.childcareCredit.income": D(22500)+amount,
        "breakdown.childcareCredit.rate": rate,
        "breakdown.childcareCredit.applied": 8000*rate*D('1.2'),
    }, useCredits=True, childcare=care, election=dict(federal=float(amount)))

fixture = dict(description="Independent annual T1032/Schedule Q and return arithmetic; see "
                           "docs/verification/258-pension-splitting-history.md and calculate.py.",
               defaults=dict(active=0, spouse=True, adults=2, kids=0, under6=0, useBpa=False, useCredits=False,
                             whRate=0, homeValue=0, rent=0, monthlySpending=0), cases=cases)
out = Path("tests/golden/features/pension-splitting-history.json")
out.write_text(json.dumps(fixture, indent=2) + "\n")
print(f"Wrote {len(cases)} independently calculated cases to {out}")
