"""Build Colorado's 2026 launch hand worksheet from publisher extracts and ordinances.

Pipe the launch JSONL export for CO into stdin. Only household inputs and
cached publisher extracts under docs/verification/2026/sources/ are read.
See docs/verification/2026/us/p1202-co.md for the four-city OPT calculations.
"""

import csv
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from west_worksheet import place_population, state_population, west_rows

# Active 2026 Colorado municipal employee OPT rules: (monthly fee USD, monthly earnings minimum USD).
# Aurora repealed its OPT effective January 1, 2025. Employer matching shares are excluded.
CO_OPT = {
    "Denver city": (5.75, 500),
    "Glendale city": (5.00, 750),
    "Greenwood Village city": (2.00, 250),
    "Sheridan city": (3.00, 500),
}
MONTHS = 12


def co_city_occupational_tax(adults):
    places = place_population("p4-w-co-places.txt")
    total_residents = state_population("08")
    weighted = 0.0
    for city, (monthly_fee, monthly_min) in CO_OPT.items():
        residents = places[city]
        annual_min = monthly_min * MONTHS
        annual_fee = monthly_fee * MONTHS
        for adult in adults:
            wages = adult["grossAnnualWages"]
            if wages > 0 and wages >= annual_min:
                weighted += residents * annual_fee
    return weighted / total_residents


def rows(inputs):
    raw = [line for line in inputs if line.strip()]
    parsed = [json.loads(line) for line in raw]
    co_lines = [line for line, row in zip(raw, parsed) if row["state"] == "CO"]
    co_parsed = [row for row in parsed if row["state"] == "CO"]
    for row_data, out in zip(co_parsed, west_rows(co_lines)):
        city_fee = co_city_occupational_tax(row_data["filingUnit"]["adults"])
        yield {
            "state": out["state"],
            "profile": out["profile"],
            "tenure": out["tenure"],
            "sales": out["sales"],
            "property": out["property"],
            "federal_gasoline": out["federal_gasoline"],
            "state_gasoline": out["state_gasoline"],
            "county-income": out["county-income"],
            "city-income": out["city-income"],
            "co-famli": out["co-famli"],
            "default-county-income": out["default-county-income"],
            "default-city-income": f"{city_fee:.4f}",
            "default-local-refund": out["default-local-refund"],
        }


def main():
    generated = list(rows(sys.stdin))
    assert len(generated) == 30, f"expected 30 CO rows, got {len(generated)}"
    fields = list(generated[0].keys())
    target = Path(__file__).resolve().parent / "hand.csv"
    with target.open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        writer.writeheader()
        writer.writerows(generated)


if __name__ == "__main__":
    main()
