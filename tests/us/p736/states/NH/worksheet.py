"""NH: retain the first-wave worksheet and complete DP-8 for the four new parcel statements."""
import json
from decimal import Decimal, ROUND_HALF_UP

from hand import first_rows, household_income

RELIEF = "nh-low-moderate-property-relief"


def cents(value):
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def calculate(row, quantities, cells):
    baseline = next(first_rows([json.dumps(row)]))
    amounts = {key: float(value) for key, value in baseline.items()
               if key not in ("state", "profile", "tenure")}
    if RELIEF in amounts:  # Renter, over the cap, or covered by the original senior parcel.
        assert "caseFacts" not in row
        return amounts

    parcel = row["caseFacts"]["homeOverrides"]["nhHomesteadRelief"]
    assert row["tenure"] == "owner" and parcel == {
        "assessedValueAfterExemptions": 487100,
        "qualifyingHomesteadPercent": 100,
        "equalizationRatio": .99,
        "stateEducationTaxPerThousand": .99,
    }
    # RSA 198:56 III and 198:57 IV. Wages only, no additional residents or trust income.
    agi = household_income(row, "taxable")
    single = row["filingUnit"]["filingStatus"] == "single"
    bands = (23100, 27800, 32400) if single else (29400, 35300, 41100)
    percent = (100, 60, 40, 20)[sum(agi >= lower for lower in bands)]
    # Lines 12-17: the municipal state education rate and the provisional ratio
    # are separate inputs. Never net this payment into the Schedule A property bill.
    eligible = min(Decimal(487100), 220000 * Decimal("0.990"))
    education = cents(eligible * Decimal("0.99") / 1000)
    amounts[RELIEF] = cents(education * percent / 100)
    return amounts
