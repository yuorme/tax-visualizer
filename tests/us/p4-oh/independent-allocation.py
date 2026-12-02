"""Independent Decimal/integer check; reads publisher extracts, never P3a input/output.

Usage: python3 tests/us/p4-oh/independent-allocation.py
2020 geography is already independently reproducible with normalize-geography.py.
"""

import datetime
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction
import json
import pathlib
import re

SOURCES = pathlib.Path(__file__).resolve().parents[3] / "docs/verification/2026/sources"


def body(name):
    return (SOURCES / f"p4-oh-{name}.txt").read_text().split("=" * 80 + "\n\n")[1]


def active(name):
    return [r.split(",") for r in body(name).splitlines()
            if r[:8].isdigit() and r[:8] <= "20261231" and r.split(",")[1] >= "20260101"]


def norm(name):
    name = re.sub(r"\s+(?:CITY|VILLAGE)(?: MUNICIPAL)? (?:INCOME TAX(?: DIVISION)?|DIVISION OF TAXATION)$", "", name.upper())
    return " ".join(re.sub(r"\s+(?:MUNICIPAL )?INCOME TAX(?: DIVISION)?$", "", name).split())


def cent(amount):
    return int((amount * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def liability(row, is_jedd=False):
    start = datetime.date.fromisoformat(max(row[0], "20260101")[:4] + "-" +
                                       max(row[0], "20260101")[4:6] + "-" +
                                       max(row[0], "20260101")[6:8])
    end = datetime.datetime.strptime(min(row[1], "20261231"), "%Y%m%d").date()
    rate = Decimal(row[4]) / (100 if is_jedd else 1)
    return cent(Decimal(73328) * rate * Decimal((end - start).days + 1) / 365)


def calculate():
    geo = json.loads(body("geography"))
    population = json.loads(body("population"))["rows"]
    municipality = {r[2]: r for r in active("municipal-rates")}
    for code, rate in {"81214": ".0175", "76582": ".005"}.items():
        municipality[code][0], municipality[code][4] = "20260101", rate
    for code, rate, start in [("29932", ".015", "20200101"), ("56588", ".01", "20250701"),
                              ("74748", ".01", "20230701"), ("86492", ".01", "20260701")]:
        municipality[code] = [start, "99991231", code, code, rate]
    aliases = {"81718": "81214", "81935": "81942", "83090": "83111"}
    schools = {r[3]: r for r in active("school-rates")}
    jedds = {r[2]: r for r in active("jedd-rates")}
    credit = {}
    for name, _, _, factor, limit in json.loads(body("columbus-roster"))["rows"]:
        credit[norm(name)] = (Decimal(str(factor)) / 100, Decimal(str(limit)) / 100)
    cca = body("cca-credits").split("Municipality | Must file | Tax Rate | Tax Credit | Credit Limit")[1]
    for line in cca.splitlines():
        cells = line.split(" | ")
        if len(cells) == 5 and re.match(r"^[\d*]", cells[3]) and "**" not in cells[0]:
            credit[norm(cells[0])] = (Decimal(1) if cells[3] == "*" else Decimal(cells[3].strip("%")) / 100,
                                     Decimal(cells[4].strip("%")) / 100)
    cells = json.loads(body("rita-credits"))
    for i in range(5, len(cells), 5):
        name = re.search('title="([^"]+)"', cells[i])
        if name:
            credit[norm(name[1])] = tuple(Decimal(re.sub("<[^>]+>", "", c).strip("%")) / 100
                                          for c in cells[i+3:i+5])
    weighted = [0, 0]
    allocations = []
    for _, county, _, _, county_total in (r for r in population if r[0] == "050"):
        groups = [r for r in geo["groups"] if r[0] == county and
                  not (county == "155" and r[1] == "88000" and r[2] != "7807")]
        totals = {r[2]: r[4] for r in population if r[0] == "157" and r[1] == county and r[2] != "99990"}
        totals["99999"] = county_total - sum(totals.values())
        for place in sorted({r[1] for r in groups}):
            rows = [r for r in groups if r[1] == place]
            total, weight = totals[place], sum(r[4] for r in rows)
            ids = [f"oh-{county}-p{place}-s{r[2]}" + ("-j" + "-".join(r[6]) if r[6] else "") for r in rows]
            if len(rows) == 1:
                assigned = [total]
            else:
                assert weight > 0 or total == 0
                assigned = [total * r[4] // weight if weight else 0 for r in rows]
                ranked = sorted(range(len(rows)), key=lambda i: (-(total * rows[i][4] % weight if weight else 0), ids[i]))
                for i in ranked[:total - sum(assigned)]:
                    assigned[i] += 1
            for row, residents, area_id in zip(rows, assigned, ids):
                municipal = municipality.get(aliases.get(place, place))
                city = liability(municipal) if municipal else 0
                special = [jedds[k] for k in row[6] if k in jedds]
                assert len(special) <= 1
                jedd = sum(liability(j, True) for j in special)
                if city and special:
                    factor, limit = credit[norm(municipal[3])]
                    city -= min(city, cent(Decimal(jedd) / 100 * factor), cent(Decimal(73328) * limit))
                city += jedd
                school = schools.get(row[2])
                school_cents = 0
                if school:
                    base = 73328 if "EARNED INC" in school[4] else 71178
                    school_cents = 100 * int((Decimal(base) * Decimal(school[5])).quantize(Decimal(1), rounding=ROUND_HALF_UP))
                weighted[0] += residents * school_cents
                weighted[1] += residents * city
                allocations.append([area_id, residents, school_cents, city, bool(municipal and Decimal(municipal[4]) > 0), bool(special)])
    state = 11900510
    assert sum(r[1] for r in allocations) == state
    result = {
        "statePopulation2025": state, "blockPopulation2020": sum(r[4] for r in geo["groups"]),
        "blockCount": sum(r[3] for r in geo["groups"]), "countyCount": 88,
        "rawIntersections": len(geo["groups"]), "outputAreas": len(allocations),
        "untaxedResidents": sum(r[1] for r in allocations if r[2] == 0 and r[3] == 0),
        "municipalResidents": sum(r[1] for r in allocations if r[4] or r[5]),
        "schoolTaxResidents": sum(r[1] for r in allocations if r[2] > 0),
        "franklinColumbusWestervilleResidents": next(r[1] for r in allocations if r[0] == "oh-049-p18000-s2514"),
        "countyEffectivePercentOfGross": float(Fraction(weighted[0], state * 75000)),
        "cityEffectivePercentOfGross": float(Fraction(weighted[1], state * 75000)),
        "basicEffectivePercentOfGross": float(Fraction(sum(weighted), state * 75000)),
        "countyPopulationWeightedCents": weighted[0], "cityPopulationWeightedCents": weighted[1],
    }
    return result


if __name__ == "__main__":
    print(json.dumps(calculate(), indent=2))
