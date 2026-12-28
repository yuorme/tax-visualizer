import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { input } from "../p6c-sc/helpers.ts";

test("filed 538-S at $50,000 still needs the child's domicile with visitor defaults present", () => {
  const year = productionYear(2026);
  const filed = input(
    {
      id: "538-S raised income limit",
      jurisdiction: "US-OK",
      status: "head-of-household",
      tenure: "renter",
      income: 50000,
      childAges: [8],
      childMonths: [9],
      federalChild: 2200,
      tax: 0,
      net: 0,
      expected: {},
    },
    year,
  );
  filed.federalCareSource = "filed";
  filed.jurisdictionInputs.visitorDefaults = new Set(["okSalesResident-1"]);
  filed.filingUnit.okSalesClaim = "ordinary";
  filed.filingUnit.okOtherReceipts = 0;
  filed.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  const credits = createStateCreditCalculator({ federalData: year.federal });
  const unanswered = credits(filed);
  assert.equal(unanswered.status, "incomplete");
  assert.deepEqual(
    unanswered.gaps.map(gap => gap.path),
    ["okSalesResident"],
  );
  // 538-S steps 1–3. Without a resident child the $20,000 limit applies.
  // With one, the inclusive $50,000 limit allows two $40 exemptions.
  for (const resident of [false, true]) {
    filed.filingUnit.dependents[0].okSalesResident = resident;
    const result = credits(filed);
    assert.equal(result.status, "complete");
    assert.equal(result.value.returnLines["credit:ok-sales-relief:applied"], resident ? 80 : 0);
  }
});
