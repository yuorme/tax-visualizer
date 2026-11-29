"""Independent #237 arithmetic from the reviewed FED/QC notes; no engine or YAML imports.

--write creates only the new feature fixture. Other invocations verify it. Direct statutory
component rates avoid the historical worksheets' rounded conversion coefficients.
"""
import json
import sys
from decimal import Decimal as D
from pathlib import Path

DEST = Path(__file__).parent / "features/self-employment-history.json"
# FED/QC parameter tables; existing sourced CEA, EI and Quebec worker-deduction data.
ROWS = {
    2019: (57400, 57400, '.0015', 76500, '.00526', '.00934', '.43683', 53100, '.0162', '.0125', 1222, 1170),
    2020: (58700, 58700, '.003', 78500, '.00494', '.00878', '.43736', 54200, '.0158', '.012', 1245, 1190),
    2021: (61600, 61600, '.005', 83500, '.00494', '.00878', '.43736', 56300, '.0158', '.0118', 1257, 1205),
    2022: (64900, 64900, '.0075', 88000, '.00494', '.00878', '.43736', 60300, '.0158', '.012', 1287, 1235),
    2023: (66600, 66600, '.01', 91000, '.00494', '.00878', '.43736', 61500, '.0163', '.0127', 1368, 1315),
    2024: (68500, 73200, '.01', 94000, '.00494', '.00878', '.43736', 63200, '.0166', '.0132', 1433, 1380),
}
DEFAULTS = dict(active=0, spouse=False, adults=1, kids=0, under6=0, useBpa=True,
                whRate=.15, useCredits=True, homeValue=0, rent=0, monthlySpending=0)
CASES = []


def add(year, code, name, profit, wages=0, months=12, employee=None, extra=None):
    y, z, enhancement, ceiling, employee_qpip, business_qpip, deductible, ei_max, ei, ei_qc, cea, worker = (
        D(str(x)) for x in ROWS[year])
    qc = code == 'QC'
    fraction = D(months) / 12
    e = D(wages if employee is None else employee)
    s = D(profit) * fraction
    scale = D(1) if qc else fraction
    exemption, low, high = D(3500) * scale, y * scale, z * scale
    base_rate = D('.054') if qc else D('.0495')
    second_rate = D('.04') if year == 2024 else D(0)

    # Form residual method: total required one-share contributions less the employee share,
    # then pay both shares of the residual. This independently checks shared exemption/ceilings.
    def shares(income):
        first = max(D(0), min(income, low) - exemption)
        second = max(D(0), min(income, high) - low)
        return first * base_rate, first * enhancement + second * second_rate

    employee_base, employee_enh = shares(e)
    all_base, all_enh = shares(e + s)
    base, enh = 2 * (all_base - employee_base), 2 * (all_enh - employee_enh)
    qp = (min(D(profit), max(D(0), ceiling - wages)) * business_qpip
          if qc and wages + profit >= 2000 else D(0))
    qp_ded = qp * deductible
    refund = D(wages) * employee_qpip if qc and profit > 0 and wages + profit < 2000 else D(0)
    employee_premium = min(D(wages), ceiling) * employee_qpip if qc else D(0)
    insurance = min(D(wages), ei_max) * (ei_qc if qc else ei)
    detail = dict(base=base, enhanced=enh, baseCredit=base / 2, employerBaseDeduction=base / 2,
                  qpip=qp, qpipDeduction=qp_ded, qpipCredit=qp - qp_ded, employeeQpipRefund=refund,
                  pensionDeduction=base / 2 + enh, healthServicesDeduction=base / 2 + enh + qp_ded,
                  pensionableEarnings=s, contributoryMonths=list(range(1, months + 1)))
    pay = dict(base=employee_base + base, enh=employee_enh + enh, ei=insurance,
               qpip=employee_premium + qp - refund, terr=D(wages) * D('.02') if code in ('NT', 'NU') else D(0))
    expected = {'pay.' + key: value for key, value in pay.items()}
    expected.update({'selfEmployment.' + key: value for key, value in detail.items()})
    person = dict(ord=wages, selfEmployment=profit, **(extra or {}))
    personal = {}
    if not extra:  # Historical age/pension credits remain a separate feature; these cases test payroll directly.
        deductions = base / 2 + qp_ded
        net = max(D(0), wages + profit - deductions - pay['enh'])
        personal = dict(ti=net, tiP=max(D(0), net - min(worker, D('.06') * (wages + profit))) if qc else net,
                        cash=D(wages + profit),
                        fEmpFull=(min(D(wages), cea) + employee_base + base / 2 + insurance + pay['qpip'] - qp_ded) * D('.15'))
        if qc:
            personal['pEmpFull'] = D(0)
    def rounded(obj):
        return {k: float(round(v, 4)) if isinstance(v, D) else v for k, v in obj.items()}
    CASES.append(dict(id=f'{year}-{code.lower()}-{name}', year=year, province=code,
                      person=person, expected=rounded(expected), personal=rounded(personal)))


for year, values in ROWS.items():
    y, z, _, ceiling = values[:4]
    for code in ('ON', 'QC'):
        for name, profit in [('profit-75000', 75000), ('below-exemption', 3499), ('at-exemption', 3500),
                             ('above-exemption', 3501), ('below-ympe', y-1), ('at-ympe', y),
                             ('above-ympe', y+1), ('below-yampe', z-1), ('at-yampe', z), ('above-yampe', z+1)]:
            add(year, code, name, profit)
        for name, wages, profit in [('unused-exemption', 1000, 3000), ('mixed-first-band', 30000, 30000),
                                    ('mixed-cross-ympe', y-5000, 10000), ('employee-at-ympe', y, 20000),
                                    ('employee-in-second-band', y+1000, 20000), ('employee-at-max', z, 20000)]:
            add(year, code, name, profit, wages)
    for name, wages, profit in [('below-minimum', 0, 1999), ('at-minimum', 0, 2000), ('above-minimum', 0, 2001),
                                ('combined-minimum', 1000, 1000), ('employee-refund', 1000, 999),
                                ('below-ceiling', 0, ceiling-1), ('at-ceiling', 0, ceiling),
                                ('above-ceiling', 0, ceiling+1), ('shared-ceiling', ceiling-1000, 3000),
                                ('employee-at-ceiling', ceiling, 1000)]:
        add(year, 'QC', 'qpip-' + name, profit, wages)
    for age, month, months in [(69, 6, 12), (70, 1, 1), (70, 6, 6), (70, 12, 12), (71, 6, 0)]:
        add(year, 'ON', f'age-{age}-month-{month}', 75000, months=months,
            extra=dict(age=age, birthMonth=month))
    for age in (72, 73, 90):
        add(year, 'QC', f'age-{age}', 75000, months=0 if year == 2024 and age > 72 else 12,
            extra=dict(age=age, birthMonth=6))
    payroll = dict(retirementPensionSince=dict(year=year-1, month=1), cppElection=dict(stop=dict(year=year, month=6)),
                   qppElection=dict(stop=dict(year=year, month=6)))
    add(year, 'ON', 'mixed-cpt30', 45000, 30000, months=6, employee=15000,
        extra=dict(age=66, birthMonth=1, employeePayroll=payroll))
    # Before 2024 RR-50 cannot stop either source. In 2024 it stops wages only.
    add(year, 'QC', 'mixed-rr50', 45000, 30000, employee=15000 if year == 2024 else 30000,
        extra=dict(age=66, birthMonth=1, employeePayroll=payroll))
    for code in ('NT', 'NU', 'YT'):
        add(year, code, 'business-is-not-wages', 45000, 30000)
    # Explicit zero still activates historical retirement timing; omission does not.
    # Uniform wages through June: 15000 - (3500 * 6/12) is the CPP first-band base.
    add(year, 'ON', 'zero-profit-turns-70-june', 0, 30000, months=6, employee=15000,
        extra=dict(age=70, birthMonth=6))
    # Historical QPP has no age cap. The modern 2024 configuration stops both pension shares at this age.
    add(year, 'QC', 'zero-profit-age-90', 0, 30000, months=0 if year == 2024 else 12,
        employee=0 if year == 2024 else 30000, extra=dict(age=90, birthMonth=6))

fixture = dict(defaults=DEFAULTS, cases=CASES)
if '--write' in sys.argv:
    DEST.write_text(json.dumps(fixture, indent=2) + '\n')
else:
    assert json.loads(DEST.read_text()) == fixture
print(f'{len(CASES)} independently calculated historical self-employment cases verified')
