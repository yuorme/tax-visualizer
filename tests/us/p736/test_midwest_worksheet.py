"""Exercise the Midwest worksheet without using any resolved amounts."""

import json
import unittest

from midwest_worksheet import midwest_rows


class MidwestWorksheetTest(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
