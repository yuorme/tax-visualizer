"""Check every changed historical senior assertion at the observed elections.

Input is the temporary JSON from the coder's golden diff audit: case inputs, selected elections,
and old/new assertions. It supplies no tax parameters. All constants below are transcribed from
the cached annual T1, provincial worksheets, S2 and Schedule B, indexed in 196-history/*.md.
No engine imports or production YAML reads. --write applies only independently checked cells.
"""
import argparse
import json
from collections import Counter
from decimal import Decimal
from pathlib import Path

D = lambda n: Decimal(str(n))
FED_BPA = dict(zip(range(2019, 2025), [12069, 13229, 13808, 14398, 15000, 15705]))
FED_AGE = dict(zip(range(2019, 2025), [7494, 7637, 7713, 7898, 8396, 8790]))
# BPA, age base, pension cap, supplementary base, child base, first bracket/credit rate.
PROV = {
    "AB": {2019: (19369, 5397, 1491, 0, 0, '.1'), 2020: (19369, 5397, 1491, 0, 0, '.1'),
           2021: (19369, 5397, 1491, 0, 0, '.1'), 2022: (19814, 5521, 1526, 0, 0, '.1'),
           2023: (21003, 5853, 1617, 0, 0, '.1'), 2024: (21885, 6099, 1685, 0, 0, '.1')},
    "SK": {2019: (16065, 4894, 1000, 1292, 6094, '.105'), 2020: (16065, 4894, 1000, 1292, 6094, '.105'),
           2021: (16225, 4942, 1000, 1305, 6155, '.105'), 2022: (16615, 5061, 1000, 1336, 6303, '.105'),
           2023: (17661, 5380, 1000, 1421, 6700, '.105'), 2024: (18491, 5633, 1000, 1487, 7015, '.105')},
    "ON": {2022: (11302, 5440, 1541, 0, 0, '.0505'), 2024: (12399, 6054, 1714, 0, 0, '.0505')},
}
# BPA, age, retirement cap, family threshold, credit rate.
QC = {2019: (15269, 3212, 2853, 34610, '.15'), 2020: (15532, 3267, 2902, 35205, '.15'),
      2021: (15728, 3308, 2939, 35650, '.15'), 2022: (16143, 3395, 3017, 36590, '.15'),
      2023: (17183, 3614, 3211, 38945, '.14'), 2024: (18056, 3798, 3374, 40925, '.14')}


def values(case, selected):
    year, province = case['year'], case['province']
    hh = case['household']
    people = hh['people']
    donor = next(i for i, p in enumerate(people) if p.get('retirementIncome'))
    recipient = 1-donor
    own_pension = sum(D(r['amount']) for r in people[donor]['retirementIncome'])
    assert len(people) == 2 and own_pension in [2000, 4000]
    s = D(selected['federal']['amount'])
    assert s <= own_pension / 2
    assert not s or selected['federal']['from'] == donor
    result = {}
    prefix = f'list.{recipient}.breakdown.'
    if province == 'QC':
        bpa, age, cap, threshold, rate = QC[year]
        q = D(selected['provincial']['amount'])
        assert q <= own_pension / 2
        assert not q or selected['provincial']['from'] == donor
        family = own_pension + sum(D(p.get('oth', 0)) for p in people)
        ages = sum(age for p in people if p.get('age', -1) >= 65)
        pool = max(D(0), ages + min(D(cap), D('1.25')*(own_pension-q))
                   + min(D(cap), D('1.25')*q) - D('.1875')*max(D(0), family-threshold))
        result[prefix+'seniorCredits.quebecPoolBase'] = pool
        result[prefix+'seniorCredits.provincialApplied'] = pool*D(rate)
        result[prefix+'seniorCredits.quebecTransfer'] = (D(bpa)-own_pension+q)*D(rate)
        return result
    income = D(people[donor].get('oth', 0)) + own_pension - s
    if province == 'MB':
        # These are the strict S2 age > capacity boundary cases; all six use the same age/base.
        bpa = dict(zip(range(2019, 2025), [9626, 9838, 9936, 10145, 15000, 15780]))[year]
        capacity = max(D(0), income-bpa)
        result[prefix+'seniorCredits.familyAgeBase'] = D(2065 if 3728 > capacity else 0)
        return result
    bpa, age, cap, supplement, child, rate = PROV[province][year]
    child *= hh.get('kids', 0)
    capacity = max(D(0), income-bpa)
    child_unused = max(D(0), child-capacity)
    senior_unused = max(D(0), child+age+min(D(cap), own_pension-s)+supplement-capacity)-child_unused
    result[prefix+'seniorCredits.provincialTransfer'] = senior_unused
    result[prefix+'seniorCredits.provincialApplied'] = (senior_unused+min(D(cap), s))*D(rate)
    result[prefix+'childTransfer.base'] = child_unused
    f_unused = max(D(0), D(FED_AGE[year])+min(D(2000), own_pension-s)-max(D(0), income-FED_BPA[year]))
    result[prefix+'seniorCredits.federalApplied'] = (f_unused+min(D(2000), s))*D('.15')
    return result


parser = argparse.ArgumentParser()
parser.add_argument('elections', type=Path)
parser.add_argument('--write', action='store_true')
args = parser.parse_args()
changes = json.loads(args.elections.read_text())
counts = Counter()
files = {}
for case in changes:
    assert case['group'] == 'senior-credits-history', 'New baseline group needs independent verification'
    after = values(case, case['split'])
    no_split = dict(federal=dict(amount=0), provincial=dict(amount=0))
    before = values(case, no_split)
    file = Path(f'tests/golden/features/{case["group"]}/{case["year"]}.json')
    if file not in files:
        files[file] = json.loads(file.read_text())
    fixture = next(c for c in files[file]['cases'] if c['id'] == case['id'])
    for path, (old, new) in case['diff'].items():
        for observed, computed in [(old, before[path]), (new, after[path])]:
            # Existing fixtures round to four decimals; account for the final rounding only.
            assert abs(D(observed)-computed) <= D('.00005001'), (case['id'], path, observed, computed)
        counts[case['year'], case['province']] += 1
        assert fixture['expected'][path] in [old, new]
        if args.write:
            fixture['expected'][path] = new
if args.write:
    for file, fixture in files.items():
        file.write_text(json.dumps(fixture, indent=2)+'\n')
print(f'Independently checked {sum(counts.values())} changed assertions in {len(changes)} cases.')
for (year, province), cells in sorted(counts.items()):
    print(f'{year} {province}: {cells} assertions')
