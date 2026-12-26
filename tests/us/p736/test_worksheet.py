"""Check state worksheets without installing PolicyEngine or reading engine liabilities."""
import json
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts/us/acceptance"))
from worksheet import FIPS, common, fuel, generate, keyed, mileage, numeric_row, source, worker_payments


def fixture(state="NC"):
    return dict(year=2026, state=state, profile="single", tenure="owner", county=None,
                filingUnit={"adults": [{"id": "a", "grossAnnualWages": 60000}], "dependents": []})


class WorksheetTest(unittest.TestCase):
    def test_tables_and_worker_wages(self):
        self.assertEqual(len(FIPS), 51)
        self.assertEqual(mileage().keys(), FIPS.keys())
        self.assertEqual(fuel()[1].keys(), FIPS.keys())
        for state in FIPS:
            cells, _ = common(fixture(state))
            self.assertGreater(cells["property"], 0)
            self.assertGreater(cells["federal_gasoline"], 0)
        unit = fixture()["filingUnit"]
        self.assertEqual(worker_payments("NC", unit), [(60000, 1672, 1672, 0)])
        unit["dependents"] = [{"id": "d"}]
        self.assertEqual(worker_payments("NC", unit), [(60000, 7471, 7471, 0)])

    def test_nc_bands_acs_and_dated_gallons_are_independent(self):
        row = fixture()
        poisoned = dict(row, salesTax=5, miles=0, incomeTaxPayment=8, litresPer100Km=0,
                        property=0, homeValue=0, workers=[], spending=0, localPayment=1)
        with TemporaryDirectory() as directory:
            clean, replay = generate("NC", [fixture("SC"), row, poisoned], Path(directory))
        self.assertEqual(clean, replay)
        # IRS one-person $50–60k band, EIA D42 plus the federal rate.
        self.assertEqual(clean["sales"], f"{611 * 7 / 4.75:.4f}")
        self.assertEqual(clean["property"], "2175.3180")
        self.assertEqual(clean["federal_gasoline"], "103.9976")
        self.assertEqual(clean["state_gasoline"], "233.1469")
        _, quantities = common(row)
        adjusted, _ = common(row, [(181, .25), (184, .41)])
        self.assertAlmostEqual(adjusted["state_gasoline"], quantities["gallons"] * (181 * .25 + 184 * .41) / 365)

    def test_one_state_module_sees_only_inputs_and_independent_quantities(self):
        row = dict(fixture(), seniorResidence={"levies": [1]}, caseFacts={"filingUnit": {"ncFact": 4}})
        with TemporaryDirectory() as directory:
            folder = Path(directory)
            original, = generate("NC", [row], folder)
            self.assertEqual(original["property"], "")
            (folder / "worksheet.py").write_text(
                'def calculate(row, quantities, cells):\n'
                '    assert "salesTax" not in row and "property" not in row\n'
                '    return {"property": quantities["valuation"] * .01, "county-income": 0,\n'
                '            "city-income": row["caseFacts"]["filingUnit"]["ncFact"]}\n')
            changed, = generate("NC", [dict(row, salesTax=999, property=7)], folder)
            self.assertEqual(changed["county-income"], "0.0000")
            self.assertEqual(changed["city-income"], "4.0000")
            self.assertEqual(changed["property"], "3428.0000")

    def test_keys_sources_and_malformed_numbers(self):
        row = fixture()
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            keyed([row, json.loads(json.dumps(row))])
        with self.assertRaises(ValueError):
            list(generate("NC", [dict(row, year=2025)]))
        with self.assertRaises(ValueError):
            numeric_row(row, {"property": float("nan")})
        with self.assertRaises(ValueError):
            source("../unsourced.txt")
        with self.assertRaises(FileNotFoundError):
            source("absent-source.txt")


class StatewideOracleTest(unittest.TestCase):
    def test_raw_vermont_inputs_exclude_worksheet_credits_and_refunds(self):
        from io import StringIO
        from unittest.mock import patch
        import oracle

        row = dict(fixture("VT"), profile="single-eitc", tenure="renter", county="county", digest="a" * 64)
        worksheet = StringIO(
            "state,profile,tenure,default-county-income,default-city-income,default-state-payment,"
            "default-local-refund,default-vt-renter-credit\nVT,single-eitc,renter,0,0,0,10,1871.14\n"
        )
        raw, = oracle.statewide_inputs([row], worksheet)
        self.assertNotIn("vtCredit", raw)
        self.assertNotIn("localRefund", raw)

        def household(situation, _):
            situation["tax_units"]["vt"] = {}
            situation["households"]["vt"] = {}
            return "vt"

        with patch.object(oracle, "add_household", household), patch.object(oracle, "simulate", side_effect=StopIteration) as pe:
            with self.assertRaises(StopIteration):
                oracle.capture([raw], statewide=True)
        situation, = pe.call_args.args
        self.assertNotIn("vt_renter_credit", situation["tax_units"]["vt"])
        self.assertNotIn("household_refundable_local_tax_credits", situation["households"]["vt"])


class ScWorksheetTest(unittest.TestCase):
    def test_childless_eitc_phaseout_endpoints_match_rev_proc_2025_32(self):
        import importlib.util

        spec = importlib.util.spec_from_file_location(
            "sc_worksheet",
            Path(__file__).resolve().parent / "states/SC/worksheet.py",
        )
        sc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(sc)

        # Rev. Proc. 2025-32 §4.06 (0 qualifying children):
        # Single: phaseout start $10,860, completed phaseout $19,540.
        # MFJ (+$7,280): phaseout start $18,140, completed phaseout $26,820.
        # At $24,703 ($17,423 single), award_floor = 664 - 0.0765 * (x + 25 - starts) = 160.018 >= 160;
        # at $24,704 ($17,424 single), award_floor = 159.9415 < 160, pinning starts to the exact dollar.
        self.assertEqual(sc.earned_income_credit(17_423, 17_423, 0, False), 200)
        with self.assertRaises(AssertionError):
            sc.earned_income_credit(17_424, 17_424, 0, False)
        self.assertEqual(sc.earned_income_credit(19_540, 19_540, 0, False), 0)
        with self.assertRaises(AssertionError):
            sc.earned_income_credit(19_539, 19_539, 0, False)

        # Childless MFJ start ($18,140) and end ($26,820) endpoints.
        self.assertEqual(sc.earned_income_credit(24_703, 24_703, 0, True), 200)
        with self.assertRaises(AssertionError):
            sc.earned_income_credit(24_704, 24_704, 0, True)
        self.assertEqual(sc.earned_income_credit(26_820, 26_820, 0, True), 0)
        with self.assertRaises(AssertionError):
            sc.earned_income_credit(26_819, 26_819, 0, True)


if __name__ == "__main__":
    unittest.main()
