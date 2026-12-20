"""Replay Iowa school surtax with corrected county weights, outside the frozen control CSV."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from midwest_worksheet import midwest_rows

json.dump({f"{r['state']}/{r['profile']}/{r['tenure']}": r["city-income"]
           for r in midwest_rows(sys.stdin)}, sys.stdout)
