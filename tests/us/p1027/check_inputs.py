"""Inspect the actual statewide simulation inputs without installing PolicyEngine."""
import csv
import io
import json
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts/us/acceptance"))
import oracle


def inputs(row, sheet):
    stream = io.StringIO()
    writer = csv.DictWriter(stream, fieldnames=sheet)
    writer.writeheader()
    writer.writerow(sheet)
    stream.seek(0)
    result, = oracle.statewide_inputs([row], stream)
    return result


row, sheet, digest = json.load(sys.stdin)
raw = inputs(row, sheet)
assert raw["statewideDigest"] == digest
with patch.object(oracle, "simulate", side_effect=StopIteration) as simulate:
    try:
        oracle.capture([raw], statewide=True)
    except StopIteration:
        pass
    situation, = simulate.call_args.args
unit = situation["tax_units"]["PA_single_owner"]
assert unit["local_occupational_tax"][2026] == 39.2785
assert unit["local_income_tax_before_refundable_credits"][2026] == 904.2223
assert unit["local_income_tax"][2026] == 904.2223
assert abs(unit["state_withheld_income_tax"][2026] - 1791) < .0001

for change in ({"lst": ""}, {"lst": "-1"}, {"lst": "39.2784"}, {"local-payment": ""},
               {"lst": "0", "local-payment": "943.5008", "state-payment": "1751.7215"}):
    mutated = {**sheet, **{"default-" + field: value for field, value in change.items()}}
    try:
        inputs(row, mutated)
    except ValueError:
        continue
    raise AssertionError(change)
