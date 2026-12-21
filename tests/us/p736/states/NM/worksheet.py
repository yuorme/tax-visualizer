"""Resolve PIT-RC lines 14 and 18c using the December 21 project ruling."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from west_worksheet import west_rows


def calculate(row, quantities, cells):
    # Preserve the two independently calculated alternatives in the regional archive.
    west = next(west_rows([json.dumps(row)]))
    result = {k: float(v) for k, v in west.items() if k not in ("state", "profile", "tenure")}
    result["nm-low-income-comprehensive-rebate"] = result["nm-line14-after-section125"]
    if "nm-county-rebate-after-section125" in result:
        result["nm-county-low-income-property-rebate"] = result["nm-county-rebate-after-section125"]
    return result
