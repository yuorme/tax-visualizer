"""AR1000F, AR3 and AR2441 for the 2026 launch and editor households."""
from itertools import product
from math import ceil, floor
from pathlib import Path
from runpy import run_path

shared = run_path(str(Path(__file__).resolve().parents[1] / "AL/worksheet.py"))


def whole(amount):
    return floor(amount + .5)


def regular(net):
    # DFA $100 rows change at $75,000. Above $100,000 use the exact base.
    offset = int(net >= 75_000)
    x = (net - offset) // 100 * 100 + 50 if net <= 100_000 else net
    if net > 94_700:
        adjustment = max(0, 290 - 10 * ((net - 94_701) // 100))
        return whole(94 + .037 * (x - 4_700)) - adjustment
    return whole((20 * max(0, x - 5_600) + 10 * max(0, x - 11_200)
                  + 4 * max(0, x - 16_000) + 3 * max(0, x - 26_400)) / 1000)


def additional(net):
    return max(0, 60 - 5 * ceil(max(0, net - 26_500) / 100))


def returns(unit, wages, bill, mortgage, gifts, medical):
    adults = unit["adults"]
    joint = len(adults) == 2
    head = unit["filingStatus"] == "head-of-household"
    children = unit["dependents"]
    assert all(c["eligibleSsn"] and c["monthsInHome"] == 12 for c in children)
    pensions = [a.get("annualQualifyingPension", 0) for a in adults]
    seniors = sum(a["age"] >= 65 for a in adults)
    care = 0
    if claim := unit.get("dependentCare"):
        persons = claim["persons"]
        basis = min(3_000 * len(persons), sum(p["netExpenses"] for p in persons), *wages)
        pct = max(20, 35 - ceil(max(0, sum(wages) - 15_000) / 2_000))
        care = whole(whole(basis * pct / 100) / 5)

    for excluded in product(*[(min(6_000, p), 0) if p else (0,) for p in pensions]):
        incomes = [w + p - e for w, p, e in zip(wages, pensions, excluded, strict=True)]
        agi = sum(incomes)
        boxes = len(adults) + head + len(children) + 2 * seniors - sum(e > 0 for e in excluded)
        itemized = whole(bill) + mortgage + gifts + max(0, medical - whole(.10 * agi))
        for split in range(1 + joint):
            if split:
                first = whole(itemized * whole(100 * incomes[0] / agi) / 100)
                columns = incomes
                deductions = [first, itemized - first]
            else:
                columns, deductions = [agi], [itemized]
            # The only eligible low-income households are in the printed zero bands.
            receipts = sum(wages) + sum(pensions) + sum(a.get("socialSecurityBenefits", {}).get("gross", 0)
                                                        for a in adults)
            zero = (29_722 if len(children) == 2 else 24_695) if joint else (
                (24_818 if len(children) == 2 else 20_820) if head else 14_643)
            low = not split and receipts <= zero and not any(excluded)
            standard = [2_470] * 2 if split else [2_470 * len(adults)]
            for method in ([None] if low else [standard, deductions]):
                bases = [agi] if method is None else [max(0, x - d) for x, d in zip(columns, method, strict=True)]
                gross = 0 if method is None else sum(map(regular, bases))
                personal = min(gross, 29 * boxes)
                assert gross - personal >= care  # Even zero approved attendance days use the full award.
                extra = min(gross - personal - care, sum(map(additional, bases)) * (2 if joint and not split else 1))
                yield {
                    "ar-split": split, "ar-primary": bases[0], "ar-spouse": bases[1] if split else 0,
                    "ar-gross": gross, "ar-personal-credit": personal, "ar-additional-credit": extra,
                    "ar-care": care, "state-refund": 0, "state-income": gross - personal - care - extra,
                }


def ar1000f(row, quantities, cells):
    unit, workers = row["filingUnit"], quantities["workers"]
    bill = cells["property"]
    if bill is None:
        bill = 40_000 * .050 - 600
    gross = sum(w[0] for w in workers)
    county, city = (gross * rate / 100 for rate in quantities.get("rates", (0, 0)))
    wages = [g - health - k for g, _, health, k in workers]
    medical = row["medical"] + sum(p - h for _, p, h, _ in workers)
    choices = returns(unit, wages, bill, row["mortgageInterest"], row["charity"], medical)
    best = min(choices, key=lambda r: r["state-income"])
    payment = best["state-income"] + county + city
    net, fica = shared["federal"](unit, workers, payment, bill, cells["sales"], row["mortgageInterest"], medical, row["charity"])
    indexed = row.get("profile") in ("mfj-no-children", "mfj-two-children", "mfj-child-care", "mfj-senior-working")
    return {
        "property": bill, "county-income": county, "city-income": city, "ar-employee-payroll-zero": 0,
        **best, "payment": payment, "federal-net": net, "fica": fica,
        **({"review-ar-index": best["state-income"]} if indexed else {}),
    }


def calculate(row, quantities, cells):
    return {**ar1000f(row, quantities, cells),
            "column-total": shared["column_total"](row, quantities, cells, ar1000f)}
