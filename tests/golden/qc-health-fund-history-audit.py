"""Independent #240 Schedule F arithmetic from 240-history/QC and 237-history/QC.

No engine or YAML imports. --write creates only the additive fixture; otherwise audit it.
Decimal statutory component rates preserve the payroll engine's existing unrounded contract.
"""
import json
import sys
from decimal import Decimal as D
from pathlib import Path

DEST = Path(__file__).parent / 'features/qc-health-fund-history.json'
ROWS = {
    2019: (14915, 51855, 57400, 57400, '.0015', 76500, '.00934', '.43683'),
    2020: (15170, 52745, 58700, 58700, '.003', 78500, '.00878', '.43736'),
    2021: (15360, 53410, 61600, 61600, '.005', 83500, '.00878', '.43736'),
    2022: (15765, 54820, 64900, 64900, '.0075', 88000, '.00878', '.43736'),
    2023: (16780, 58350, 66600, 66600, '.01', 91000, '.00878', '.43736'),
    2024: (17630, 61315, 68500, 73200, '.01', 94000, '.00878', '.43736'),
}
DEFAULTS = dict(active=0, spouse=True, adults=1, kids=0, under6=0, useBpa=False,
                whRate=0, useCredits=False, homeValue=0, rent=0, monthlySpending=0)


def amounts(year, person):
    lower, upper, ympe, yampe, additional, qpip_max, qpip_rate, qpip_share = map(lambda v: D(str(v)), ROWS[year])
    wages, profit = D(person.get('ord', 0)), D(person.get('selfEmployment', 0))
    contributing = not (year >= 2024 and person.get('age', 0) >= 73)
    employee_first = max(D(0), min(wages, ympe) - 3500) if contributing else D(0)
    combined_first = max(D(0), min(wages + profit, ympe) - 3500) if contributing else D(0)
    employee_second = max(D(0), min(wages, yampe) - ympe) if contributing else D(0)
    combined_second = max(D(0), min(wages + profit, yampe) - ympe) if contributing else D(0)
    second_rate = D('.04') if year == 2024 else D(0)
    employee_enhanced = employee_first * additional + employee_second * second_rate
    employer_base = (combined_first - employee_first) * D('.054')
    business_enhanced = 2 * ((combined_first - employee_first) * additional +
                             (combined_second - employee_second) * second_rate)
    qpip_deduction = (min(profit, max(D(0), qpip_max - wages)) * qpip_rate * qpip_share
                      if wages + profit >= 2000 else D(0))
    deduction = employer_base + business_enhanced + qpip_deduction
    if year == 2019:
        deduction += employee_enhanced
    # F 10 less employment and dividend gross-ups. RRSP/FHSA/generic claims are absent from F 41–62.
    income = max(D(0), D(person.get('oth', 0)) + profit +
                 max(D(0), D(person.get('cg', 0))) / 2 +
                 sum(D(person.get(k, 0)) for k in ('ed', 'nd', 'fd')) - deduction)
    # Follow exactly one of the two published columns, including the separate $150 plateau.
    if income > upper:
        contribution = min(D(1000), D(150) + (income - upper) / 100)
    else:
        contribution = min(D(150), max(D(0), income - lower) / 100)
    return income, contribution, deduction


cases = []
for year, row in ROWS.items():
    lower, upper, ympe = row[:3]
    specimens = []
    for name, boundary in [('threshold', lower), ('first-cap', lower+15000),
                            ('upper-threshold', upper), ('overall-cap', upper+85000)]:
        for suffix, delta in [('below', -1), ('at', 0), ('above', 1)]:
            specimens.append((f'{name}-{suffix}', [dict(oth=boundary+delta)]))
    specimens.extend([
        ('eligible-dividend-cash', [dict(ed=25000)]),
        ('noneligible-dividend-cash', [dict(nd=25000)]),
        ('foreign-dividend-cash', [dict(fd=25000)]),
        ('taxable-capital-gain', [dict(cg=50000)]),
        ('capital-loss-cannot-offset', [dict(cg=-10000, oth=25000)]),
        ('unlisted-deductions', [dict(oth=25000, rrsp=5000, fhsa=3000, ded=2000)]),
        ('two-people', [dict(oth=25000), dict(oth=25000)]),
        ('two-person-caps', [dict(oth=200000), dict(oth=200000)]),
        ('employee-enhancement', [dict(ord=ympe, oth=20000)]),
        ('deduction-floors-base', [dict(ord=ympe, oth=1)]),
        ('explicit-zero-profit', [dict(ord=ympe, oth=20000, selfEmployment=0)]),
        ('business-75000', [dict(selfEmployment=75000)]),
        ('mixed-first-band', [dict(ord=10000, selfEmployment=20000)]),
        ('mixed-employee-ceiling', [dict(ord=ympe, selfEmployment=10000, oth=20000)]),
        ('business-qpip-ceiling', [dict(selfEmployment=row[5]+10000)]),
        ('retired-legacy-pension', [dict(age=73, birthMonth=6, ord=25000, oth=25000)]),
        ('retired-business-and-pension', [dict(age=73, birthMonth=6, selfEmployment=30000, oth=20000)]),
    ])
    for name, people in specimens:
        expected, deductions = {}, []
        total = D(0)
        for i, person in enumerate(people):
            income, contribution, deduction = amounts(year, person)
            expected[f'list.{i}.breakdown.healthServicesFund.income'] = float(round(income, 4))
            expected[f'list.{i}.breakdown.healthServicesFund.contribution'] = float(round(contribution, 4))
            deductions.append(float(deduction))
            total += contribution
        expected['breakdown.healthServicesFund'] = float(round(total, 4))
        marginal = {}
        for key in ('ord', 'oth', 'cg', 'ed', 'nd', 'fd', 'selfEmployment'):
            if key == 'selfEmployment' and key not in people[0]:
                continue
            bumped = dict(people[0], **{key: people[0].get(key, 0) + 100})
            marginal[key] = float(round((amounts(year, bumped)[1] - amounts(year, people[0])[1]) / 100, 8))
        without_investment = [dict(p, cg=0, ed=0, nd=0, fd=0) for p in people]
        investment = total - sum(amounts(year, p)[1] for p in without_investment)
        cases.append(dict(id=f'{year}-{name}', year=year, household=dict(people=people, adults=len(people)),
                          deductions=deductions, expected=expected, marginal=marginal,
                          investmentContribution=float(round(investment, 8))))

fixture = dict(description='Independent historical Schedule F arithmetic; docs/verification/240-history/README.md.',
               defaults=DEFAULTS, cases=cases)
if '--write' in sys.argv:
    DEST.write_text(json.dumps(fixture, indent=2) + '\n')
else:
    assert json.loads(DEST.read_text()) == fixture
print(f'{len(cases)} independent historical Health Services Fund goldens verified')
