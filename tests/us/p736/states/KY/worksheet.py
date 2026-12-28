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

# QCC1, NFC city table, Campbell Figure 2, CN-1 and city ordinances all use the Social Security base.
FICA_CITIES = {
    "ky-city-17848": 0.0245, "ky-city-27982": 0.02, "ky-city-55884": 0.025,
    "ky-city-00802": 0.015, "ky-city-36604": 0.015, "ky-city-83172": 0.0225,
    "ky-city-16372": 0.01, "ky-city-28612": 0.0099, "ky-city-18442": 0.0115,
    "ky-city-80490": 0.02, "ky-city-78384": 0.02, "ky-city-39952": 0.015, "ky-city-23968": 0.015,
}
# Annual fee ceilings, converted independently where the ordinance limits wages.
# A missing maximum here means the rate or the wage exemption replaces the packet entry.
# (rate, fee ceiling, wages exempt for a qualifying senior)
COUNTY = {
    "ky-county-179": (.005, 75, 0), "ky-county-107": (.005, 2500, 0),
    "ky-county-149": (.01, 750, 0), "ky-county-057": (.0125, 750, 0),
    "ky-cumberland-school": (.005, 500, 0), "ky-county-183": (.0125, 10000, 0),
    "ky-county-099": (.008, 10000, 0), "ky-county-041": (.015, 250000, 0),
    "ky-county-125": (.01, None, 2000), "ky-county-147": (.015, 50000, 2000),
    "ky-county-199": (.01, None, 2000), "ky-county-203": (.015, None, 4000),
    "ky-county-217": (.01, None, 2000), "ky-county-049": (.015, None, 10000),
    "ky-county-067": (.0225, None, 3000), "ky-county-173": (.02, None, 10000),
    "ky-county-209": (.01, None, 10000),
}
CITY = {
    "ky-city-27856": (.015, None, 0),  # Flemingsburg, June 2024 increase
    "ky-city-11098": (.02, 750, 0), "ky-city-10000": (.0175, 900, 0),
    "ky-city-81624": (.015, 50000, 0), "ky-city-15742": (.01, 400, 0),
    "ky-city-80706": (.0175, None, 0), "ky-city-02674": (.013, None, 0),
    "ky-city-02638": (.015, 5000, 0), "ky-city-39664": (.0025, None, 0),
    "ky-city-12160": (.015, None, 2000), "ky-city-12052": (.02, None, 10000),
    "ky-city-54174": (.01, None, float("inf")), "ky-city-30700": (.01, None, 10000),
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
    capped_residents = dict.fromkeys(FICA_CITIES.keys() | SPECIAL | COUNTY.keys() | CITY.keys(), 0)
    # Each of these city charges exhausts the county fee, or only one collector taxes the wage.
    # The packet already nets Winchester, Owensboro and Bowling Green.
    single_charge = {
        "019": {"02368", "13420"}, "059": {"82830"}, "073": {"28900"}, "083": {"50898"}, "101": {"35866"},
        "107": {"20224", "23230", "49368", "56910"}, "125": {"17362"},
        "195": {"16110", "24382", "60852"}, "211": {"70050"}, "227": {"71454-school"}, "235": {"17362"},
    }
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
                    if key == county["id"] and i.partition("-place-")[2] in single_charge.get(code, ()):
                        continue
                    if key == "ky-county-081":
                        before = (date(2026, 7, 1) - date(2026, 1, 1)).days
                        tax = 75000 * (before * .025 + (365 - before) * .02) / 365
                    if key == "ky-clark-winchester-credit":
                        assert tax == 0
                        continue
                    if levy_id in capped_residents:
                        assert level == ("county" if levy_id in COUNTY or levy_id.startswith("ky-county") else "city")
                        capped_residents[levy_id] += pop
                    else:
                        uncapped_totals[level] += pop * tax
    assert (population, count) == (4606864, 560)
    assert capped_residents["ky-county-107"] == 45127 - 23910
    assert capped_residents["ky-county-125"] == 63745
    assert min(capped_residents.values()) > 0
    uncapped_rates = {level: total / (population * 75000) for level, total in uncapped_totals.items()}
    return population, uncapped_rates, capped_residents


def extra_fee(w, person, rates, residents):
    total = 0
    for key, (rate, maximum, exemption) in rates.items():
        if key == "ky-county-107" and w < 2500:
            continue
        if (key == "ky-county-183" and w < 1000) or (key == "ky-city-39664" and w < 25000):
            continue
        age = person["age"]
        if key == "ky-county-173" and not person.get("januaryFirstBirthday"):
            age -= 1
        due = max(0, w - exemption if age >= 65 else w) * rate
        total += residents[key] * (min(maximum, due) if maximum else due)
        if key == "ky-county-173":
            # Jeffersonville covers all. Camargo uses year-end age, Montgomery January 1.
            camargo = .02 * (max(0, w - 10000) if person["age"] >= 65 else w)
            total -= 2137 * due + 1051 * min(due, camargo)
        if key == "ky-county-199":
            total -= 12695 * due / 5  # Somerset pays four fifths of the regular fee.
    return total


def kentucky_local(worker_wages, people):
    population, rates, residents = kentucky_inventory()
    city_factor = sum(residents[key] * rate for key, rate in FICA_CITIES.items())
    assert abs(city_factor - 2884.259) < 1e-9
    county = city = 0
    assert residents["ky-county-049"] == 18374
    for w, person in zip(worker_wages, people, strict=True):
        county += extra_fee(w, person, COUNTY, residents)
        city += extra_fee(w, person, CITY, residents)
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
    county, city = kentucky_local(worker_bases, row["filingUnit"]["adults"]) if base else (0.0, 0.0)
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
