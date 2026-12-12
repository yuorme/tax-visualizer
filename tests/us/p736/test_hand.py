"""Exercise the worksheet capture with inconsistent engine outputs."""
import csv
import json
import subprocess
import sys
import unittest
from pathlib import Path


class SalesWorksheetTest(unittest.TestCase):
    def test_alaska_counts_retirement_receipts_in_both_survey_weights(self):
        capture = Path(__file__).resolve().parents[3] / "scripts/us/acceptance/hand.py"
        row = {
            "state": "AK", "profile": "retired", "tenure": "renter", "spending": 0,
            "miles": 0, "litresPer100Km": 0, "filingUnit": {"filingStatus": "married-filing-jointly",
                "adults": [{"id": "a", "grossAnnualWages": 0, "annualQualifyingPension": 18000,
                            "socialSecurityBenefits": {"gross": 24000, "taxable": 6660}},
                           {"id": "b", "grossAnnualWages": 0, "annualQualifyingPension": 12000,
                            "railroadEquivalentBenefits": {"gross": 16000, "taxable": 4440}}],
                "dependents": []},
        }
        output = subprocess.run([sys.executable, capture], input=json.dumps(row), text=True,
                                capture_output=True, check=True).stdout
        self.assertEqual(next(csv.DictReader(output.splitlines()))["sales"], "381.2668")

    def test_texas_table_boundary_uses_household_facts(self):
        capture = Path(__file__).resolve().parents[3] / "scripts/us/acceptance/hand.py"
        # Feed both cases the wrong resolved spending and eligible tax from the $768 row.
        rows = []
        for wages in (61671.99, 61672):
            rows.append(json.dumps({
                "state": "TX", "profile": "boundary", "tenure": "renter", "spending": 768 / .0625,
                "salesTax": 768 * 8.20 / 6.25, "miles": 0, "litresPer100Km": 0,
                "filingUnit": {"adults": [{"id": "a", "grossAnnualWages": wages}],
                               "dependents": [], "filingStatus": "single"},
            }))
        output = subprocess.run([sys.executable, capture], input="\n".join(rows), text=True,
                                capture_output=True, check=True).stdout
        self.assertEqual([r["sales"] for r in csv.DictReader(output.splitlines())],
                         ["945.9520", "1007.6160"])


if __name__ == "__main__":
    unittest.main()
