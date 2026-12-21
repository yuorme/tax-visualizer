"""Exercise the Midwest worksheet without using any resolved amounts."""

import json
import unittest
from pathlib import Path

from midwest_worksheet import extract, kansas_homestead_refund, midwest_rows, ohio_credit, ohio_groups


class MidwestWorksheetTest(unittest.TestCase):
    def test_ohio_credit_rate_order_depends_on_the_roster(self):
        cities = ohio_groups()[2]["municipalities"]
        rita = cities["16014"]["credit"]
        # Cleveland Heights: half of the smaller of $733 and the tax paid.
        self.assertEqual(ohio_credit(rita, 73328, 1467, 1650), 367)
        self.assertEqual(ohio_credit(rita, 73328, 550, 1650), 275)
        # Perrysburg's $750 cap applies to the credit after the 50% factor.
        self.assertEqual(ohio_credit(cities["62148"]["credit"], 100000, 2000, 1500), 750)

    def test_ohio_rebuilds_the_retired_couples_local_payments(self):
        inputs = {
            "state": "OH", "profile": "mfj-senior-retired", "tenure": "owner", "county": None,
            "localPayment": 999, "incomeTaxPayment": 1234, "workers": [],
            "filingUnit": {"filingStatus": "married-filing-jointly", "adults": [
                {"id": "a", "age": 68, "grossAnnualWages": 0, "annualQualifyingPension": 18000,
                 "socialSecurityBenefits": {"gross": 24000, "taxable": 6660}},
                {"id": "b", "age": 66, "grossAnnualWages": 0, "annualQualifyingPension": 12000,
                 "socialSecurityBenefits": {"gross": 16000, "taxable": 4440}}],
                "dependents": []},
        }
        row, = midwest_rows([json.dumps(inputs)])
        # p1050-ohio-local.md: one SD 100 senior credit and one Indian Hill deduction.
        self.assertEqual(row["county-income"], "24.4104")
        self.assertEqual(row["city-income"], "0.0668")

    def test_indiana_uses_household_inputs_and_the_ct40_tax_base(self):
        inputs = {
            "state": "IN", "profile": "single", "tenure": "owner", "county": "ADAMS_COUNTY_IN",
            "filingUnit": {"filingStatus": "single", "adults": [
                {"id": "a", "age": 35, "grossAnnualWages": 60000}], "dependents": []},
        }
        poisoned = dict(inputs, workers=[], salesTax=5, property=20, homeValue=10,
                        miles=10, litresPer100Km=0, incomeTaxPayment=0, localPayment=0)
        single, replay = midwest_rows(map(json.dumps, [inputs, poisoned]))
        self.assertEqual(single, replay)
        # IT-40 line 7 = $60,000 - $1,672 - $1,956 - $1,000. Adams at 1.6%.
        self.assertEqual(single["county-income"], "886.0000")
        self.assertEqual(single["default-county-income"], "971.0654")
        self.assertEqual(single["sales"], "759.0000")
        self.assertEqual(single["state_gasoline"], "96.8812")

    def test_minnesota_caps_each_workers_gross_for_paid_leave(self):
        inputs = {
            "state": "MN", "profile": "joint", "tenure": "renter", "county": None, "homesteadReceipt": False,
            "filingUnit": {"filingStatus": "married-filing-jointly", "adults": [
                {"id": "a", "age": 35, "grossAnnualWages": 186000, "traditional401kAnnual": 10000},
                {"id": "b", "age": 35, "grossAnnualWages": 90000}], "dependents": []},
        }
        row, = midwest_rows([json.dumps(inputs)])
        self.assertEqual(row["mn-paid-leave"], "1210.0000")
        self.assertEqual(row["mn-other-payroll"], "0.0000")
        self.assertEqual(row["mn-homeowner-refund"], "0.0000")

    def test_kansas_care_owner_counts_all_eitc_received_in_2026(self):
        rates = [(int(r["Line 10 income through"]), int(r["Line 14 refund percent"]))
                 for r in extract("p808-ks-k40h-2026.txt", "Line 10 income through,")]
        for receipt, refund in [(0, 35), (9902, 35), (9903, 0), (10000, 0)]:
            with self.subTest(receipt=receipt):
                self.assertEqual(kansas_homestead_refund(34529, receipt, 3112.69, rates), refund)

    def test_filed_kansas_claim_goldens_against_independent_worksheet(self):
        goldens = json.loads((Path(__file__).parents[1] / "p810" / "k40h-golden.json").read_text())
        rates = [(int(r["Line 10 income through"]), int(r["Line 14 refund percent"]))
                 for r in extract("p808-ks-k40h-2026.txt", "Line 10 income through,")]
        incomes = {"hoh-child-care": 34529, "hoh-eitc-two-children": 16529, "mfj-eitc-two-children": 20529}
        for profile, income in incomes.items():
            case = goldens[profile]
            for claim in case["claims"]:
                with self.subTest(profile=profile, received=claim["received"]):
                    refund = kansas_homestead_refund(income, claim["received"], 3112.69, rates)
                    self.assertEqual(claim["refund"], refund)
                    self.assertAlmostEqual(claim["signed"], case["unrefundedOwner"] - refund, places=2)

    def test_iowa_local_tax_uses_both_senior_tax_breaks(self):
        inputs = {
            "state": "IA", "profile": "working", "tenure": "renter", "county": None,
            "charity": 0, "mortgageInterest": 0,
            "filingUnit": {"filingStatus": "single", "adults": [
                {"id": "a", "age": 70, "eligibleSsn": True, "grossAnnualWages": 100000,
                 "annualHealthPremium": 0, "annualQualifyingPension": 20000,
                 "socialSecurityBenefits": {"gross": 24000, "taxable": 20400, "nontaxable": 3600}}],
                "dependents": []},
        }
        row, = midwest_rows([json.dumps(inputs)])
        # $2,076 enhanced deduction. Line 18 is round($79,774 × 3.8%) - $60.
        self.assertEqual(row["county-income"], "0.5782")
        self.assertEqual(row["city-income"], "97.7693")


if __name__ == "__main__":
    unittest.main()
