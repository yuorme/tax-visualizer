"""2026 Form 740, Lawrenceburg and statewide per-worker occupational fees. See p736-de-ky.md and p1182-ky.md."""

import csv
import hashlib
import json
from datetime import date
from functools import cache, partial
from pathlib import Path
from runpy import run_path
from worksheet import source

# Both states use the same federal return and dual-payment worksheet.
shared = run_path(str(Path(__file__).parents[1] / "DE" / "worksheet.py"))
whole = shared["whole"]

# Statutory per-employee occupational limits from the pinned official forms (see p1182-ky.md):
# key -> (exempt_below_wages, [(rate_fraction, max_wages, max_tax), ...])
CAPPED_LEVIES = {
    "ky-county-015": (None, [(0.008, 79494, 635.95), (0.0015, None, 25.0)]),
    "ky-county-117": (None, [(0.006997, 184500, None)]),
    "ky-county-037": (None, [(0.009, 184500, None), (0.001, 184500, None), (0.0005, 50000, None)]),
    "ky-city-17848": (None, [(0.0245, 184500, None)]),
    "ky-city-27982": (None, [(0.02, 184500, None)]),
    "ky-city-55884": (None, [(0.025, 184500, None)]),
    "ky-city-00802": (None, [(0.015, 184500, None)]),
    "ky-city-36604": (None, [(0.015, 184500, None)]),
    "ky-city-83172": (None, [(0.0225, 184500, None)]),
    "ky-city-16372": (None, [(0.01, 184500, None)]),
    "ky-city-28612": (None, [(0.0099, 184500, None)]),
    "ky-city-18442": (None, [(0.0115, 184500, None)]),
    "ky-city-80706": (None, [(0.01, 184500, None)]),
    "ky-city-81930": (None, [(0.01, None, 500.0)]),
    "ky-city-09226": (20000, [(0.00333, 200000, None)]),
}


def worker_capped_tax(wages, schedule):
    exempt_below, tiers = schedule
    if wages <= 0 or (exempt_below is not None and wages < exempt_below):
        return 0.0
    total = 0.0
    for rate, max_wages, max_tax in tiers:
        base = min(wages, max_wages) if max_wages is not None else wages
        raw = base * rate
        total += min(raw, max_tax) if max_tax is not None else raw
    return total


@cache
def kentucky_inventory():
    # Reaggregate the normalized publisher schedules, including overlap populations.
    path = Path("tests/us/p4-sc/packets/KY-local.json")
    assert (
        hashlib.sha256(path.read_bytes()).hexdigest()
        == "44a54957b04e7c69543788732426fac728fbff48dbd4956e22ac7502764c9aef"
    )
    assert "The FICA limit is the maximum earnings subject\nto the fee" in source("p1182-ky-newport-cn1.txt")
    packet = json.loads(path.read_text())
    for pin in packet["pins"]:
        assert hashlib.sha256((path.parent / pin["path"]).read_bytes()).hexdigest() == pin["sha256"], pin[
            "source"
        ]
    census = {
        (r[0], r[2], r[3]): int(r[-1])
        for r in csv.reader(source("p4-sc-ky-population.txt").splitlines())
        if r and r[0] in ("050", "157")
    }
    charges = {}
    for levy in packet["levies"]:
        c = levy["calculation"]
        key = levy["key"]
        if c["kind"] == "schedule":
            bands = c["brackets"]
            tax = c["fixedAnnualAmount"] - c["nonrefundableCredit"]
            for i, b in enumerate(bands):
                end = bands[i + 1]["from"] if i + 1 < len(bands) else 75000
                tax += max(0, min(c["baseAtBenchmark"], end) - b["from"]) * b["rateFraction"]
        else:
            tax = {
                "ky-county-015": 75000 * 0.008 + 25,
                "ky-county-037": 75000 * 0.010 + 25,
                "ky-clark-winchester-credit": max(0, 75000 * (0.015 - 0.0215)),
            }[key]
            assert tax == c["taxForEffectivePeriod"]
        period = levy["effective"]
        days = (date.fromisoformat(period["through"]) - date.fromisoformat(period["from"])).days + 1
        charges[key] = (levy["id"], levy["component"], tax * days / 365)
    uncapped_totals = dict(county=0.0, city=0.0)
    capped_residents = {levy_id: [None, 0] for levy_id in CAPPED_LEVIES}
    population = count = 0
    for county in packet["counties"]:
        code = county["id"][-3:]
        residents = census["050", code, "00000"]
        assert residents == county["residents"]
        blocks = {b["id"]: b["residents"] for b in county.get("blocks", [])}
        areas = {a["id"]: a for a in county["areas"]}
        groups = []
        remaining = set(areas)
        for p in county["places"]:
            n = census["157", code, p["id"][-5:]]
            assert n == p["residents"]
            groups.append((p["areaIds"], n))
            residents -= n
            remaining.difference_update(p["areaIds"])
        groups.append((sorted(remaining), residents))
        for ids, n in groups:
            weights = {
                i: sum(blocks[b] for b in areas[i].get("blockIds", [])) if len(ids) > 1 else 1 for i in ids
            }
            total = sum(weights.values())
            parts = {i: n * w // total for i, w in weights.items()}
            for i in sorted(ids, key=lambda i: (-(n * weights[i] % total), i))[: n - sum(parts.values())]:
                parts[i] += 1
            for i, pop in parts.items():
                population += pop
                count += 1
                if i == "ky-county-005-place-44146":
                    assert pop == 12329 and not areas[i]["levyKeys"]
                for key in areas[i]["levyKeys"]:
                    levy_id, level, tax = charges[key]
                    if levy_id in capped_residents:
                        capped_residents[levy_id][0] = level
                        capped_residents[levy_id][1] += pop
                    else:
                        uncapped_totals[level] += pop * tax
    assert (population, count) == (4606864, 560)
    assert all(level is not None and pop > 0 for level, pop in capped_residents.values())
    uncapped_rates = {level: total / (population * 75000) for level, total in uncapped_totals.items()}
    return population, uncapped_rates, {k: tuple(v) for k, v in capped_residents.items()}


def kentucky_local(worker_wages):
    population, uncapped_rates, capped_residents = kentucky_inventory()
    gross = sum(worker_wages)
    totals = {level: gross * uncapped_rates[level] for level in ("county", "city")}
    for levy_id, (level, residents) in capped_residents.items():
        schedule = CAPPED_LEVIES[levy_id]
        levy_total = sum(worker_capped_tax(w, schedule) for w in worker_wages)
        totals[level] += residents * levy_total / population
    return totals["county"], totals["city"]


@cache
def extension():
    notice = source("p4-sc-ky-gas-extension.txt").split("the cities of ")[1].split(";")[0]
    towns = set(notice.replace(" and ", ", ").split(", "))
    counties = {"Jefferson", "Carter", "Graves", "Magoffin", "Morgan", "Wolfe"}
    records = list(csv.reader(source("p4-sc-ky-population.txt").splitlines()))
    covered = {r[2] for r in records if r and r[0] == "050" and r[8].removesuffix(" County") in counties}
    population = sum(
        int(r[-1])
        for r in records
        if r
        and (
            r[0] == "050"
            and r[2] in covered
            or r[0] == "157"
            and r[2] not in covered
            and r[8].removesuffix(" city") in towns
        )
    )
    assert len(towns) == 27 and len(covered) == 6 and population == 1081666, population
    return population / 4606864


def resident(people, wages, agi, k, care, ky_items):
    n = len(people)
    ages = [p["age"] for p in people]
    pension = [p.get("annualQualifyingPension", 0) for p in people]
    inc = [w + max(0, p - 31110) for w, p in zip(wages, pension)]

    def due(x, d):
        return whole(max(0, x - d) * 35 / 1000)

    options = [due(sum(inc), max(3360, ky_items))]
    if min(inc) > 0 and n == 2:
        options.append(sum(due(x, 3360) for x in inc))
        options.append(sum(due(x, whole(ky_items * x / sum(inc))) for x in inc))
    tax = min(options)
    personal = min(tax, 40 * sum(a >= 65 for a in ages))
    tax -= personal
    limit = (15960, 21640, 27320, 33000)[n + k - 1]
    assert agi <= limit or agi > 1.33 * limit
    family = tax if agi <= limit else 0
    credits = {
        "ky-personal": personal,
        "ky-family-size": family,
        "ky-dependent-care": min(tax - family, whole(care * 0.2)),
    }
    return min(options) - sum(credits.values()), credits


def compute(row, view, **kw):
    home = row.get("home", "US-KY")[3:]
    workers = shared["worker_payments"](home, row["filingUnit"])
    if kw.get("after_tax"):
        workers = [(g, p, 0, t) for g, p, h, t in workers]
    worker_bases = [g - h - t for g, _, h, t in workers] if kw.get("local_net") else [g for g, _, _, _ in workers]
    base = sum(worker_bases)
    county, city = kentucky_local(worker_bases) if base else (0.0, 0.0)
    rates = (county / base, city / base) if base else (0.0, 0.0)
    return shared["compute"](
        row,
        view,
        ky_return=resident,
        local_rates=lambda: rates,
        fuel_rate=0.264 - 0.10 * (31 + 20 * extension()) / 365,
        **kw,
    )


calculate = partial(shared["hand_rows"], compute)
