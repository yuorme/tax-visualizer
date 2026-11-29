"""Independent #238 expectations from the reviewed T778, ON479-A, Schedule C and NL428.

Imports neither YAML nor the engine. Run with --write only to create this additive feature fixture;
without it, verifies the committed fixture. Published tables are transcribed from FED/ON/QC/NL.md.
"""
import argparse
import json
from decimal import Decimal as D
from pathlib import Path

QC = {
    2019: (9660, 5085, 13220, [35950, 37280, 38620, 39940, 41275, 42600, 43950, 45275,
        46605, 47925, 49275, 50600, 51930, 53255, 54595, 98530, 141450, 142795, 144135,
        145470, 146815, 148155, 149490, 150835, 152175, 153500, 154855, 156190, 157545,
        158880, 160220]),
    2020: (9825, 5170, 13445, [36570, 37920, 39285, 40625, 41985, 43335, 44705, 46055,
        47405, 48750, 50125, 51470, 52825, 54170, 55535, 100225, 143885, 145250, 146615,
        147970, 149340, 150705, 152060, 153430, 154790, 156140, 157520, 158875, 160255,
        161615, 162975]),
    2021: (10400, 5235, 14230, [21000, 37030, 38400, 39780, 41135, 42515, 101490]),
    2022: (10675, 5375, 14605, [21555, 38010, 39415, 40830, 42220, 43635, 104170]),
    2023: (11360, 5720, 15545, [22945, 40460, 41955, 43460, 44940, 46445, 110880]),
    2024: (11935, 6010, 16335, [24110, 42515, 44085, 45670, 47225, 48805, 116515]),
}
OLD_RATES = [75, 74, 73, 72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60,
             57, 54, 52, 50, 48, 46, 44, 42, 40, 38, 36, 34, 32, 30, 28, 26]
NEW_RATES = [78, 75, 74, 73, 72, 71, 70, 67]
# ON479-A's printed inclusive upper bounds and percentages, rather than the engine's step formula.
ON_BANDS = [(20000, 75)] + list(zip(range(22500, 40001, 2500), range(73, 58, -2)))
ON_BANDS += list(zip(range(45000, 60001, 5000), range(57, 50, -2)))
ON_BANDS += list(zip(range(63600, 150001, 3600), range(49, 0, -2)))

fixture = {
    'description': 'Independent 2019–2024 childcare goldens; see docs/verification/238-history/README.md.',
    'defaults': dict(active=0, spouse=True, adults=1, kids=0, under6=0, useBpa=True,
                     whRate=0, useCredits=True, homeValue=0, rent=0, monthlySpending=0),
    'rules': {}, 'cases': [], 'ratePeriodCases': [],
}

def number(value):
    return float(D(str(value)).quantize(D('.0001')))

def care(expenses=1000, age=3, earnings=None, **child):
    return dict(mode='automatic', earnedIncome=[60000] if earnings is None else earnings,
                children=[dict(age=age, expenses=expenses, **child)])

def manual(claims=None, expenses=1000):
    return dict(care(expenses), mode='manual', manualClaims=[1000] if claims is None else claims)

def add(year, province, name, childcare, expected, people=None, **household):
    fixture['cases'].append(dict(id=f'childcare-history-{year}-{province.lower()}-{name}',
        year=year, province=province,
        household=dict(people=[dict(fd=60000)] if people is None else people,
                       childcare=childcare, **household), expected=expected))

def credit(**values):
    return {f'breakdown.childcareCredit.{key}': value for key, value in values.items()}

for year, (young, other, severe, edges) in QC.items():
    # Federal: published example, three competing caps and their material age/earnings boundaries.
    pooled = dict(care(19000, earnings=[30000, 60000]), children=[
        dict(age=2, expenses=19000), dict(age=4, expenses=0), dict(age=6, expenses=0)])
    add(year, 'BC', 'published-pool', pooled,
        {'childcare.claims': [19000, 0], 'childcare.annualLimit': 24000,
         'childcare.earnedIncomeLimit': 20000, 'childcare.childCounts': dict(kids=3, under6=2)},
        people=[dict(fd=30000), dict(fd=60000)], adults=2)
    for earnings in [11999, 12000, 12001]:
        limit = D(earnings) * 2 / 3
        add(year, 'BC', f'earnings-{earnings}', care(20000, earnings=[earnings]),
            {'childcare.earnedIncomeLimit': number(limit), 'childcare.claims': [number(min(8000, limit))]})
    for expense in [7999, 8000, 8001]:
        add(year, 'BC', f'expenses-{expense}', care(expense), {'childcare.claims': [min(8000, expense)]})
    for label, age, flags, cap in [('young5', 5, {}, 8000), ('young6', 6, {}, 8000),
        ('other7', 7, {}, 5000), ('age16', 16, {}, 5000), ('age17', 17, {}, 0),
        ('age18', 18, {}, 0), ('infirm22', 22, dict(infirm=True), 5000),
        ('dtc22', 22, dict(disabilityTaxCredit=True), 11000)]:
        add(year, 'BC', label, care(20000, age, **flags),
            {'childcare.claims': [cap], 'childcare.annualLimit': cap,
             'childcare.childCounts': dict(kids=int(age < 18), under6=int(age < 6))})
    for label, people, earnings, claims, claimant in [
        ('lower-second', [dict(fd=60000), dict(fd=30000)], [60000, 9000], [0, 6000], 1),
        ('zero-spouse', [dict(fd=60000), dict(fd=0)], [60000, 0], [0, 0], 1),
        ('equal-election', [dict(fd=30000), dict(fd=30000)], [9000, 30000], [6000, 0], 0),
        ('deduction-flips-claimant', [dict(fd=60000, rrsp=40000), dict(fd=30000)],
         [60000, 30000], [8000, 0], 0)]:
        add(year, 'BC', label, care(10000, earnings=earnings),
            {'childcare.claims': claims, 'childcare.claimant': claimant}, people=people, adults=2)
    add(year, 'BC', 'verified-manual', manual([9000, 1000], 10000),
        {'childcare.status': 'complete', 'childcare.claims': [9000, 1000]},
        people=[dict(fd=60000), dict(fd=30000)], adults=2)
    for label, value, status in [('missing', [None], 'incomplete'), ('zero', [0], 'complete')]:
        add(year, 'BC', f'earnings-{label}', care(10000, earnings=value),
            {'childcare.status': status, 'childcare.claims': [0]})

    # Ontario: each printed band boundary and the first cent of the next band; full-year 2021 enhancement.
    factor = D('1.2') if year == 2021 else D(1)
    program = 'ontario-care-enhanced' if year == 2021 else 'ontario-care'
    for i, (edge, pct) in enumerate(ON_BANDS):
        for label, income, rate in [('at', D(edge), pct),
            ('above', D(edge) + D('.01'), ON_BANDS[i+1][1] if i+1 < len(ON_BANDS) else 0)]:
            add(year, 'ON', f'band-{i}-{label}', manual(),
                credit(program=program, income=float(income), rate=rate/100,
                       calculated=number(D(10)*rate*factor), applied=number(D(10)*rate*factor)),
                people=[dict(fd=float(income))])
    add(year, 'ON', 'refundable-zero-income', manual(),
        credit(income=0, calculated=number(750*factor), applied=number(750*factor)), people=[dict(fd=0)])
    add(year, 'ON', 'disabled-refund', manual(),
        credit(calculated=number(510*factor), applied=0), useCredits=False)
    add(year, 'ON', 'raw-addback-floor', manual([8000, 2000], 10000),
        credit(income=20000, allowedExpenses=10000, calculated=number(7500*factor), applied=number(7500*factor)),
        people=[dict(fd=1000, ded=1500), dict(fd=20000)], adults=2)
    add(year, 'ON', 'automatic-federal-base', care(20000),
        {'childcare.claims': [8000], **credit(income=60000, allowedExpenses=8000,
            calculated=number(4080*factor), applied=number(4080*factor)), 'me.ti': 52000})
    add(year, 'ON', 'unrelated-manual', manual([500, 500]),
        credit(status='unsupported', applied=0), people=[dict(fd=30000), dict(fd=30000)], adults=2, spouse=False)

    # Quebec: all 32 historical or eight enhanced bands. No federal childcare deduction in this base.
    rates = OLD_RATES if year < 2021 else NEW_RATES
    for i, edge in enumerate(edges):
        for label, income, rate in [('below', edge-1, rates[i]), ('at', edge, rates[i]),
                                    ('above', edge+1, rates[i+1])]:
            add(year, 'QC', f'band-{i}-{label}', care(qcEligibleExpenses=1000),
                credit(income=income, rate=rate/100, allowedExpenses=1000, calculated=10*rate, applied=10*rate),
                people=[dict(fd=income)])
    # A 20k provincial base selects the first published band in every year; earned income stays explicit.
    base_pct = rates[0]
    for category, age, flags, cap in [('young', 6, {}, young), ('other', 7, {}, other),
                                     ('severe', 22, dict(qcSevereImpairment=True), severe)]:
        for offset in [-1, 0, 1]:
            expenses = cap + offset
            allowed = min(cap, expenses)
            add(year, 'QC', f'{category}-cap-{offset}', care(expenses, age, qcEligibleExpenses=expenses, **flags),
                credit(annualLimit=cap, allowedExpenses=allowed,
                       applied=number(D(allowed)*base_pct/100)), people=[dict(fd=20000)])
    for label, age, flags, cap in [('young6', 6, {}, young), ('other7', 7, {}, other),
        ('age16', 16, {}, other), ('age17', 17, {}, 0), ('dtc22', 22, dict(disabilityTaxCredit=True), 0),
        ('infirm22', 22, dict(infirm=True), other), ('severe22', 22, dict(qcSevereImpairment=True), severe)]:
        add(year, 'QC', label, care(20000, age, qcEligibleExpenses=20000, **flags),
            credit(annualLimit=cap, allowedExpenses=cap, rate=base_pct/100,
                   calculated=number(D(cap)*base_pct/100), applied=number(D(cap)*base_pct/100)),
            people=[dict(fd=20000)])
    pool = dict(care(30000), children=[dict(age=3, expenses=30000, qcEligibleExpenses=30000),
                                     dict(age=10, expenses=0)])
    add(year, 'QC', 'pooled-zero-cost-child', pool,
        credit(annualLimit=young+other, allowedExpenses=young+other,
               applied=number(D(young+other)*base_pct/100)), people=[dict(fd=20000)])
    for label, amount, status, allowed in [('missing', None, 'incomplete', 0), ('zero', 0, 'complete', 0),
        ('portion', 300, 'complete', 300), ('invalid', 1001, 'invalid', 0)]:
        child_flags = {} if amount is None else dict(qcEligibleExpenses=amount)
        add(year, 'QC', f'expense-{label}', care(**child_flags),
            {'childcare.claims': [1000], **credit(status=status, allowedExpenses=allowed,
                applied=number(D(allowed)*base_pct/100))}, people=[dict(fd=20000)])
    for earnings in [[0], [None]]:
        add(year, 'QC', f'independent-earnings-{earnings[0]}', care(1000, earnings=earnings, qcEligibleExpenses=1000),
            {'childcare.claims': [0], **credit(status='complete', income=20000, applied=10*base_pct)},
            people=[dict(fd=20000)])
    add(year, 'QC', 'disabled-refund', care(qcEligibleExpenses=1000),
        credit(calculated=10*base_pct, applied=0), people=[dict(fd=20000)], useCredits=False)
    # $1,000 wages are below the pension exemption; Quebec's worker deduction is 6% ($60).
    worker_pct = next((rates[i] for i, edge in enumerate(edges) if 40940 <= edge), rates[-1])
    add(year, 'QC', 'worker-deduction-family-base', care(1000, earnings=[1500], qcEligibleExpenses=1000),
        {'childcare.claims': [1000], 'me.workerDed': 60, 'me.ti': 40000, 'me.tiP': 40940,
         **credit(income=40940, rate=worker_pct/100, applied=10*worker_pct)},
        people=[dict(ord=1000, fd=40000)])

    # NL428: federal claim per person at 8.7%, with a tax floor before low-income reductions.
    add(year, 'NL', 'automatic', care(10000),
        {'childcare.claims': [8000], **credit(refundable=False, rate=.087, calculated=696,
            applied=696, perPerson=[696])})
    add(year, 'NL', 'manual-split', manual([6000, 4000], 10000),
        credit(calculated=870, applied=870, perPerson=[522, 348]),
        people=[dict(fd=60000), dict(fd=40000)], adults=2)
    add(year, 'NL', 'no-transfer', manual([6000, 4000], 10000),
        credit(calculated=870, applied=522, perPerson=[522, 0]),
        people=[dict(fd=60000), dict(fd=4000)], adults=2)
    for enabled in [False, True]:
        add(year, 'NL', f'tax-floor-{enabled}', manual([8000], 10000),
            credit(calculated=696, applied=174, perPerson=[174]),
            people=[dict(fd=10000)], useBpa=False, useCredits=enabled)
    for income in [15999, 16000, 16001]:
        applied = min(D(696), D(income-8000)*D('.087'))
        add(year, 'NL', f'floor-boundary-{income}', manual([8000], 10000),
            credit(calculated=696, applied=number(applied), perPerson=[number(applied)]),
            people=[dict(fd=income)], useBpa=False)

add(2019, 'BC', 'msp-half-addback', care(8000),
    {'childcare.claims': [8000], 'famNet': 42000,
     'breakdown.householdPremium.families.0.adjusted': 43000,
     'breakdown.householdPremium.total': 450}, people=[dict(fd=50000)])

path = Path(__file__).parent / 'features/childcare-history.json'
parser = argparse.ArgumentParser()
parser.add_argument('--write', action='store_true')
args = parser.parse_args()
if args.write:
    path.write_text(json.dumps(fixture, indent=2, ensure_ascii=False) + '\n')
else:
    assert json.loads(path.read_text()) == fixture, 'independent childcare fixture differs'
print(f"Verified {len(fixture['cases'])} independent childcare cases")
