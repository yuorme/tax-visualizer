"""Independent cent-by-cent pension/GIS optima; no engine or application YAML imports.

Uses the sourced FED.md quarterly ledger and verify.py's independently published-table-checked formula.
Payroll rates below are the annual T4127 / pension-components figures cached by #237/#239/#258.
Run without arguments to verify committed goldens. --write only creates the new fixture, never overwrites.
"""
import argparse
import json
import runpy
from decimal import Decimal as D
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
REFERENCE = runpy.run_path(str(HERE / 'verify.py'))
RATES, monthly = REFERENCE['RATES'], REFERENCE['monthly']
CPP = ['.051', '.0525', '.0545', '.057', '.0595', '.0595']
QPP = ['.0555', '.057', '.059', '.0615', '.064', '.064']
ENHANCED = ['.0015', '.003', '.005', '.0075', '.01', '.01']
EI = ['.0162', '.0158', '.0158', '.0158', '.0163', '.0166']
EI_QC = ['.0125', '.012', '.0118', '.012', '.0127', '.0132']
QPIP = ['.00526', '.00494', '.00494', '.00494', '.00494', '.00494']


def money(cents):
    return float(D(cents) / 100)


def receipt(year, code, claim, pension=400000, other=260000):
    i = year - 2019
    contribution = D(450000) * D(QPP[i] if code == 'QC' else CPP[i])
    ei = D(800000) * D(EI_QC[i] if code == 'QC' else EI[i])
    working = D(800000) - contribution - ei
    old = working - 350000
    modern = working - 500000 - (working - 500000) / 2
    incomes = []
    gis = allowance = 0
    june = None
    for month in range(1, 13):
        income = (old if year == 2019 or year == 2020 and month <= 6 else modern) + pension + other - claim
        g, a, _ = monthly(year, (month - 1) // 3, income, 'spouse-allowance')
        gis += g
        allowance += a
        incomes.append(income)
        if month == 6:
            june = g, a
    tax_free = [20000 if june[0] else 0, 50000 if june[1] else 0] if year == 2020 else [0, 0]
    oas_payment = 30000 if year == 2020 else 0
    payroll = contribution + ei + (D(800000) * D(QPIP[i]) if code == 'QC' else 0)
    return dict(gis=gis, allowance=allowance, tax_free=tax_free, incomes=incomes,
                benefits=gis + allowance + sum(tax_free) + oas_payment, payroll=payroll)


def people(pension=4000, other=2600):
    return [dict(age=70, birthMonth=6, oas=True, gis=True, oth=other),
            dict(age=62, birthMonth=6, allowance=True, ord=8000,
                 retirementIncome=[dict(type='rppLifetime', amount=pension)])]


def assertions(r):
    return {'breakdown.gisAllowance.adults.0.gis': money(r['gis']),
            'breakdown.gisAllowance.adults.1.allowance': money(r['allowance']),
            'breakdown.gisAllowance.adults.0.oneTimeTaxFree': money(r['tax_free'][0]),
            'breakdown.gisAllowance.adults.1.oneTimeTaxFree': money(r['tax_free'][1]),
            'breakdown.gisAllowance.adults.0.monthly.0.income': money(r['incomes'][0]),
            'breakdown.gisAllowance.adults.0.monthly.6.income': money(r['incomes'][6]),
            'benefits': money(r['benefits'])}


def generate():
    defaults = dict(active=0, adults=2, spouse=True, kids=0, under6=0, useBpa=True, useCredits=False,
                    whRate=0, homeValue=0, rent=0, monthlySpending=0,
                    childcare=dict(mode='automatic', children=[dict(age=19, infirm=True, expenses=1200)],
                                   earnedIncome=[0, 8000]))
    cases = []
    for year in range(2019, 2025):
        for code in ['ON', 'QC']:
            before = receipt(year, code, 0)
            after = receipt(year, code, 120000)
            oas = sum(RATES[year, q][4] * 3 for q in range(4))
            pre_older = oas + 260000
            pre_younger = D(1200000) - D(450000) * D(ENHANCED[year-2019])
            # T778 selects the lower net income before childcare/recovery; equality selects adult 0.
            # All legal cent elections are enumerated. Taxes are zero throughout this specimen; the
            # older adult has age/pension credits, the younger has BPA/employment/pension credits.
            optimum = None
            first = None
            for transfer in range(200001):
                has_claim = pre_younger - transfer < pre_older + transfer
                award = after if has_claim else before
                objective = award['payroll'] - award['benefits']
                if optimum is None or objective < optimum:
                    optimum, first = objective, transfer
            expected = assertions(after)
            expected.update({'payroll': money(after['payroll']), 'fed': 0, 'prov': 0,
                             'breakdown.pensionSplit.saving': money(after['benefits']-before['benefits'])})
            cases.append(dict(id=f'{year}-{code}-splitting-changes-gis', year=year, province=code,
                              household=dict(people=people()), expected=expected, optimum=money(optimum),
                              baselineNet=money(before['payroll']-before['benefits']),
                              firstOptimalElection=-money(first), bruteForceElections=200001))
    # A distinct June Allowance cliff: a legal split changes the proxy claimant, creating eligibility
    # for the tax-free 500 payment. Only independently calculated benefit paths are asserted here.
    for code in ['ON', 'QC']:
        for transfer, claim in [(0, 0), (-200, 120000)]:
            r = receipt(2020, code, claim, pension=1500000, other=1540000)
            cases.append(dict(id=f'2020-{code}-june-payment-election-{transfer}', year=2020, province=code,
                              household=dict(people=people(pension=15000, other=15400)),
                              election=dict(federal=transfer, provincial=0), expected=assertions(r)))
    return dict(source='Independent cent-by-cent arithmetic in docs/verification/203-history/splitting.py',
                defaults=defaults, cases=cases)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    fixture = generate()
    path = ROOT / 'tests/golden/features/gis-pension-history.json'
    if args.write:
        with path.open('x') as output:
            json.dump(fixture, output, indent=2)
            output.write('\n')
    else:
        assert json.loads(path.read_text()) == fixture
    print(f'{len(fixture["cases"])} independent cases; 12 exhaustive searches of 200,001 legal cent elections.')
