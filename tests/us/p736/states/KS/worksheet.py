"""Complete only the missing K-40H cells. Keep every Midwest sensitivity."""
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(ROOT / "scripts/us/acceptance"))
sys.path.insert(0, str(ROOT / "tests/us/p736"))
from worksheet import KEY, common, housing, mileage, sales_tables, source
from midwest_worksheet import FUEL, extract, kansas_homestead_refund, midwest_rows, whole


def calculate(row, quantities, _cells):
    regional, = midwest_rows([json.dumps(row)])
    amounts = {k: float(v) if v else None for k, v in regional.items() if k not in KEY}
    if amounts["ks-homestead-deferred"] is None:
        assert row["tenure"] == "owner" and row["filingUnit"]["dependents"]
        received = row["caseFacts"]["homeOverrides"]["ksHomestead"]["federalEitcReceived"]
        wages = sum(g - h - k for g, _, h, k in quantities["workers"])
        rates = [(int(r["Line 10 income through"]), int(r["Line 14 refund percent"]))
                 for r in extract("p808-ks-k40h-2026.txt", "Line 10 income through,")]
        amounts["ks-homestead-deferred"] = kansas_homestead_refund(wages, received, amounts["property"], rates)
    return amounts
