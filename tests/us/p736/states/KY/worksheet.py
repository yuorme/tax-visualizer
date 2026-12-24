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

# QCC1, NFC city table, Campbell Figure 2, CN-1 and Warsaw all use the Social Security base.
FICA_CITIES = {
    "ky-city-17848": 0.0245, "ky-city-27982": 0.02, "ky-city-55884": 0.025,
    "ky-city-00802": 0.015, "ky-city-36604": 0.015, "ky-city-83172": 0.0225,
    "ky-city-16372": 0.01, "ky-city-28612": 0.0099, "ky-city-18442": 0.0115,
    "ky-city-80706": 0.01,
}
SPECIAL = {"ky-county-015", "ky-county-117", "ky-county-037", "ky-city-81930", "ky-city-09226"}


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
    capped_residents = dict.fromkeys(FICA_CITIES.keys() | SPECIAL, 0)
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
                        capped_residents[levy_id] += pop
                    else:
                        uncapped_totals[level] += pop * tax
    assert (population, count) == (4606864, 560)
    assert min(capped_residents.values()) > 0
    uncapped_rates = {level: total / (population * 75000) for level, total in uncapped_totals.items()}
    return population, uncapped_rates, capped_residents


def kentucky_local(worker_wages):
    population, rates, residents = kentucky_inventory()
    city_factor = sum(residents[key] * rate for key, rate in FICA_CITIES.items())
    assert abs(city_factor - 2569.224) < 1e-9
    county = city = 0
    for w in worker_wages:
        fica = min(w, 184500)
        # NFC county footnotes 1–2 publish the fee at the wage ceiling in cents.
        boone = min(w * 0.008, 635.95) + (25 if w >= 16666 else w * 0.0015)
        kenton = 1290.95 if w >= 184500 else w * 0.006997
        campbell = fica * 0.01 + min(w * 0.0005, 25)
        county += (residents["ky-county-015"] * boone + residents["ky-county-117"] * kenton
                   + residents["ky-county-037"] * campbell)
        city += city_factor * fica + residents["ky-city-81930"] * min(500, w / 100)
        if w >= 20000:
            city += residents["ky-city-09226"] * min(w, 200000) * 0.00333
    gross = sum(worker_wages)
    return gross * rates["county"] + county / population, gross * rates["city"] + city / population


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
