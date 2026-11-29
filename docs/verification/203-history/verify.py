"""Independent integer-cent OAS Act calculation; never imports engine code or application YAML.

python3 docs/verification/203-history/verify.py checks committed additive fixtures.
--write creates new fixture files only (exclusive creation), never replaces locked expectations.
"""
import argparse
import json
import math
import re
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent
CODES = 'BC AB SK MB ON QC NB NS PE NL YT NT NU'.split()
DEFAULTS = dict(active=0, spouse=False, adults=1, kids=0, under6=0, useBpa=False,
                whRate=0, useCredits=False, homeValue=0, rent=0, monthlySpending=0)


def cents(value):
    return int(Decimal(str(value).replace(',', '')) * 100)


def dollars(value):
    return float(Decimal(value) / 100)


RATES = {}
for line in (HERE / 'FED.md').read_text().splitlines():
    if re.match(r'\| 20\d\d-\d\d-01 \|', line):
        cells = [v.strip() for v in line.strip('|').split('|')]
        year, month, _ = map(int, cells[0].split('-'))
        RATES[year, (month - 1) // 3] = [cents(v) for v in cells[1:]]
assert len(RATES) == 24


def monthly(year, quarter, income, category):
    # Units: monetary amounts in cents; tested annual income also in cents.
    s, c, st, ct, oas, maximum_allowance = RATES[year, quarter]
    assert maximum_allowance == oas + c
    sbase, cbase = s - st, c - ct
    single_top = max(0, st - max(0, income - 200000) // 4800 * 100)
    couple_top = max(0, ct - max(0, income - 400000) // 9600 * 100)
    neither_top = max(0, st - max(0, income - 400000) // 9600 * 100)
    neither = max(0, sbase - max(0, income - math.ceil(oas / 400) * 4800) // 4800 * 100) + neither_top
    if category == 'single':
        return max(0, sbase - income // 2400 * 100) + single_top, 0, 0
    if category == 'spouse-oas':
        return max(0, cbase - income // 4800 * 100) + couple_top, 0, 0
    if category == 'spouse-neither':
        return neither, 0, 0
    offset = math.ceil(oas / 300) * 4800
    gis = max(0, cbase - max(0, income - offset) // 4800 * 100) + couple_top
    allowance = gis + max(0, oas - income // 4800 * 300)
    protection = max(0, neither - gis - allowance)
    return gis + protection, allowance, protection


def published_rows(year, quarter):
    """Read both numeric columns of older tables, and the French-decimal 2024 Q4 edition."""
    text = (ROOT / f'docs/verification/{year}/sources/203-fed-gis-q{quarter+1}.txt').read_text()
    table = 0
    result = []
    for line in text.splitlines():
        heading = re.search(r'Table ([1-5])\b', line)
        if heading:
            table = int(heading[1])
        if not 1 <= table <= 4:
            continue
        if year == 2024 and quarter == 3:
            line = re.sub(r'\d{1,3}(?: \d{3})*,\d\d', lambda m: m[0].replace(' ', '').replace(',', '.'), line)
        else:
            line = line.replace(',', '')
        if not re.fullmatch(r'\d+\.\d\d(?:\s+\d+\.\d\d)+\s*', line):
            continue
        values = [cents(v) for v in line.split()]
        width = (5 if table == 4 else 4) if year < 2022 or (year == 2022 and quarter < 2) else (6 if table == 4 else 5)
        assert len(values) % width == 0, (year, quarter, table, values)
        for offset in range(0, len(values), width):
            row = values[offset:offset+width]
            result.append((table, row[0], row[1], row[2], row[-1] if table == 4 else 0))
    return result


def check_publications():
    count = 0
    categories = ['single', 'spouse-oas', 'spouse-neither', 'spouse-allowance']
    for year, quarter in RATES:
        rows = published_rows(year, quarter)
        assert {r[0] for r in rows} == {1, 2, 3, 4}, (year, quarter)
        for table, lo, hi, gis, allowance in rows:
            for income in [lo, hi]:
                actual = monthly(year, quarter, income, categories[table-1])
                assert actual[:2] == (gis, allowance), (year, quarter, table, income, actual, gis, allowance)
                count += 1
    return count


def people_for(category, income):
    senior = dict(age=70, birthMonth=6, oas=True, gis=True, oth=dollars(income))
    if category == 'single':
        return [senior]
    partner = dict(age=62, birthMonth=6)
    if category == 'spouse-oas':
        partner.update(age=70, oas=True, gis=True)
    if category == 'spouse-allowance':
        partner['allowance'] = True
    return [senior, partner]


def case(year, code, name, category, income, people=None, monthly_incomes=None, extra=None):
    people = people or people_for(category, income)
    monthly_incomes = monthly_incomes or [income] * 12
    totals = [[0, 0] for _ in people]
    expected = {}
    june = [None for _ in people]
    for month in range(1, 13):
        q = (month - 1) // 3
        actual_category = category
        allowance_active = category == 'spouse-allowance' and (
            people[1]['age'] > 60 or month > people[1]['birthMonth'])
        # The retirement contract continues through the 65th birthday month.
        allowance_active = allowance_active and not (
            people[-1]['age'] > 65 or people[-1]['age'] == 65 and month > people[-1]['birthMonth'])
        if category == 'spouse-allowance' and not allowance_active:
            actual_category = 'spouse-neither'
        gis, allowance, protection = monthly(year, q, monthly_incomes[month-1], actual_category)
        if people[0]['age'] < 65 or people[0]['age'] == 65 and month <= people[0]['birthMonth']:
            gis, allowance, protection = 0, 0, 0
        recipients = [(gis, 0)]
        if len(people) == 2:
            recipients += [(gis if category == 'spouse-oas' else 0, allowance)]
        for adult, (g, a) in enumerate(recipients):
            totals[adult][0] += g
            totals[adult][1] += a
            if month == 6:
                june[adult] = g, a
        # Four quarters plus both sides of the switch, not only the annual sum.
        if month in [1, 4, 6, 7, 10]:
            prefix = f'breakdown.gisAllowance.adults.0.monthly.{month-1}'
            expected.update({f'{prefix}.gis': dollars(gis), f'{prefix}.income': dollars(monthly_incomes[month-1]),
                             f'{prefix}.protection': dollars(protection)})
            if len(people) == 2:
                expected[f'breakdown.gisAllowance.adults.1.monthly.{month-1}.allowance'] = dollars(allowance)
    tax_free = []
    for adult, (gis, allowance) in enumerate(totals):
        g, a = june[adult]
        payment = (20000 if g else 50000 if a else 0) if year == 2020 else 0
        tax_free.append(payment)
        expected.update({f'breakdown.gisAllowance.adults.{adult}.gis': dollars(gis),
                         f'breakdown.gisAllowance.adults.{adult}.allowance': dollars(allowance),
                         f'breakdown.gisAllowance.adults.{adult}.oneTimeTaxFree': dollars(payment)})
    total = sum(sum(t) for t in totals) + sum(tax_free)
    expected['breakdown.gisAllowance.total'] = dollars(total)
    june_oas = sum(bool(p.get('oas')) and (p['age'] > 65 or p['age'] == 65 and p['birthMonth'] < 6) for p in people)
    expected['benefits'] = dollars(total + (30000 * june_oas if year == 2020 else 0))
    return dict(id=f'{year}-{code}-{name}', year=year, province=code,
                household=dict(people=people, spouse=len(people) == 2, adults=len(people), **(extra or {})), expected=expected)


def generate(year):
    cases = []
    categories = ['single', 'spouse-oas', 'spouse-neither', 'spouse-allowance']
    for code in CODES:
        for category in categories:
            for income in [0, 1200000]:
                cases.append(case(year, code, f'{category}-{income}', category, income))
    for q in range(4):
        s, c, st, ct, oas, _ = RATES[year, q]
        pension = math.ceil(oas / 300) * 4800
        neither = math.ceil(oas / 400) * 4800
        # Every material threshold: first reduction, top-up threshold/first reduction/exhaustion,
        # base exhaustion, neither offset, Allowance pension/residual, and protected GIS onset.
        for category in categories:
            top_threshold, top_step, top = (200000, 4800, st) if category == 'single' else (400000, 9600, st if category == 'spouse-neither' else ct)
            step = 2400 if category == 'single' else 4800
            offset = neither if category == 'spouse-neither' else pension if category == 'spouse-allowance' else 0
            base = s-st if category in ['single', 'spouse-neither'] else c-ct
            boundaries = {step, top_threshold, top_threshold+top_step, top_threshold+math.ceil(top/100)*top_step,
                          offset, offset+step, offset+math.ceil(base/100)*step}
            if category == 'spouse-allowance':
                protected = next(i for i in range(0, 6000000, 4800) if monthly(year, q, i, category)[2] > 0)
                boundaries.add(protected)
            for boundary in sorted(boundaries):
                if boundary <= 0:
                    continue
                for delta in [-1, 0, 1]:
                    income = boundary + delta
                    cases.append(case(year, 'ON', f'q{q+1}-{category}-edge-{boundary}-{delta}', category, income))
    for age in [60, 64, 65]:
        for birth in [5, 6, 12]:
            people = people_for('spouse-allowance', 1200000)
            people[1].update(age=age, birthMonth=birth)
            cases.append(case(year, 'ON', f'allowance-age-{age}-birth-{birth}', 'spouse-allowance', 1200000, people))
    for business in [499999, 500000, 500001, 1499999, 1500000, 1500001, 2000000]:
        # At 76 in ON, no business CPP or EI. This isolates the two combined-exemption knees.
        modern_income = Decimal(business) - min(business, 500000) - max(0, min(1000000, business-500000)) / Decimal(2)
        old_income = business
        incomes = [old_income] * 12 if year == 2019 else [old_income] * 6 + [modern_income] * 6 if year == 2020 else [modern_income] * 12
        people = [dict(age=76, birthMonth=6, oas=True, gis=True, selfEmployment=dollars(business))]
        item = case(year, 'ON', f'business-exemption-{business}', 'single', 0, people, incomes)
        for key in list(item['expected']):
            if key.endswith('.income'):
                item['expected'][key] = float(Decimal(incomes[int(key.split('.')[-2])]) / 100)
        cases.append(item)
    if year == 2020:
        for birth in [5, 6, 7, 12]:
            people = people_for('single', 0)
            people[0].update(age=65, birthMonth=birth)
            cases.append(case(year, 'ON', f'payment-oas-birth-{birth}', 'single', 0, people))
            people = people_for('spouse-allowance', 0)
            people[1].update(age=60, birthMonth=birth)
            cases.append(case(year, 'ON', f'payment-allowance-birth-{birth}', 'spouse-allowance', 0, people))
    if year in [2019, 2020]:
        # Over age 70 outside QC: no CPP, EI is still payable on employment wages. Business has no CPP.
        ei_rate = Decimal('.0162' if year == 2019 else '.0158')
        for wages, business in [(349999, 0), (350000, 0), (350001, 0), (0, 1000000), (350000, 1000000)]:
            people = [dict(age=76, birthMonth=6, oas=True, gis=True, ord=dollars(wages), selfEmployment=dollars(business))]
            net = Decimal(wages + business) - Decimal(wages) * ei_rate
            old = net - min(wages, 350000)
            new = net - min(net, 500000) - max(Decimal(0), min(1000000, net - 500000)) / 2
            # Preserve sub-cent proxy income precision for payroll, but choose non-boundary samples.
            incomes = [max(0, old)] * (12 if year == 2019 else 6) + ([] if year == 2019 else [max(0, new)] * 6)
            item = case(year, 'ON', f'earnings-{wages}-{business}', 'single', 0, people, incomes)
            for key, value in list(item['expected'].items()):
                if key.endswith('.income'):
                    month = int(key.split('.')[-2])
                    item['expected'][key] = float(incomes[month] / 100)
            cases.append(item)
        people = [dict(age=76, birthMonth=6, oas=True, gis=True, ord=3500), dict(age=62, birthMonth=6, oth=1000)]
        old_income = 100000 - int(Decimal(350000) * ei_rate)
        incomes = [old_income] * 12 if year == 2019 else [old_income] * 6 + [100000] * 6
        cases.append(case(year, 'ON', 'employment-payroll-spouse-offset', 'spouse-neither', 0, people, incomes))
    return dict(source='Independent statutory integer-cent calculation: docs/verification/203-history/verify.py; FED.md and cached quarterly Tables 1–4',
                defaults=DEFAULTS, cases=cases)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    count = check_publications()
    print(f'Published Tables 1–4: {count} endpoint checks agree across 24 quarters.')
    for year in range(2019, 2025):
        expected = generate(year)
        path = ROOT / f'tests/golden/features/gis-history/{year}.json'
        if args.write:
            path.parent.mkdir(exist_ok=True)
            with path.open('x') as output:
                json.dump(expected, output, indent=2)
                output.write('\n')
        else:
            assert json.loads(path.read_text()) == expected, str(path)
        print(f'{year}: {len(expected["cases"])} independently calculated golden cases.')


if __name__ == '__main__':
    main()
