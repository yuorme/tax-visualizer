import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { input } from "../p6c-mw/helpers.ts";
import { input as paInput } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import golden from "./golden.json" with { type: "json" };

function forState(home: UsScenario["home"]) {
  return { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
}
const stateResult = (s: UsScenario, data = forState(s.home)) => complete(s, data);
const overrides = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
test("PA uses the allowed federal line and its own frozen percentage and chart", () => {
  const s = household("US-PA", { status: "head-of-household", wages: [50000], dependents: [child(4)], overrides });
  s.filingUnit.dependentCare = { persons: [{ personId: "child-4", ageAtCare: 4, netExpenses: 3000 }] };
  const result = stateResult(s);
  assert.deepEqual(
    {
      federal: result.income.federal.additionalLines.dependentCareCredit,
      state: result.credit("pa-child-dependent-care"),
    },
    golden.pa,
  );
  // Hold the other federal lines fixed to separate line 11 receipt from the line 18 tax proxy.
  const stage = paInput(
    { id: "receipt", jurisdiction: "US-PA", income: 50000, programs: ["pa-schedule-dc"], tax: 0, expected: {}, net: 0 },
    forState("US-PA"),
  );
  assert.equal(stage.federal.pass, "final");
  stage.federal.lines = {
    ...result.income.federal,
    additionalLines: { ...result.income.federal.additionalLines, dependentCareCredit: 0 },
  };
  const noReceipt = calculateStateCredits(stage);
  assert.equal(noReceipt.status, "complete");
  assert.equal(noReceipt.value.returnLines["credit:pa-child-dependent-care:applied"], 0);
  s.filingUnit.adults[0].grossAnnualWages = 0;
  assert.equal(stateResult(s).credit("pa-child-dependent-care"), 0);
  s.filingUnit.adults[0].grossAnnualWages = 50000;
  s.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [3000] };
  assert.throws(() => parseScenario(s));
  delete s.filingUnit.dependentCare;
  const legacy = stateResult(s);
  assert.equal(legacy.income.federal.additionalLines.dependentCareCredit, 1050);
  assert.equal(legacy.credit("pa-child-dependent-care"), 0);
});

test("DC Schedule ELC reads the same itemized payments and applies its own facility and date rules", () => {
  const data = forState("US-DC");
  const s = household("US-DC", {
    status: "head-of-household",
    wages: [50000],
    tenure: "owner",
    dependents: [
      child(3, { dcChildCare: { birthMonth: 5, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false } }),
    ],
    overrides: { annualPropertyBill: 0 },
  });
  const payments = [
    { amountPaid: 600, qualifiedDcFacility: true, serviceMonth: 8 },
    { amountPaid: 100, qualifiedDcFacility: true, serviceMonth: 9 },
    { amountPaid: 300, qualifiedDcFacility: false, serviceMonth: 8 },
  ];
  s.filingUnit.dependentCare = { persons: [{ personId: "child-3", ageAtCare: 3, netExpenses: payments }] };
  const result = stateResult(s, data);
  assert.deepEqual(
    {
      federal: result.income.federal.additionalLines.dependentCareCredit,
      state: result.credit("dc-keeping-child-care-affordable-credit"),
    },
    golden.dc,
  );
  const dc = s.filingUnit.dependents[0].dcChildCare;
  assert.ok(dc);
  delete s.filingUnit.dependents[0].dcChildCare;
  assert.ok(incomplete(s, data).some(g => g.path.includes("dcChildCare")));
  // At age four in December, even the youngest possible September age is pre-K.
  s.filingUnit.dependents[0].age = 4;
  s.filingUnit.dependentCare.persons[0].netExpenses = [payments[1], payments[2]];
  assert.equal(stateResult(s, data).credit("dc-keeping-child-care-affordable-credit"), 0);
  s.filingUnit.dependents[0].age = 5;
  s.filingUnit.dependentCare.persons[0].ageAtCare = 5;
  s.filingUnit.dependentCare.persons[0].netExpenses = payments;
  assert.equal(stateResult(s, data).credit("dc-keeping-child-care-affordable-credit"), 0);
  s.filingUnit.dependents[0].age = 3;
  s.filingUnit.dependentCare.persons[0].ageAtCare = 3;
  s.filingUnit.dependents[0].dcChildCare = dc;
  dc.payments = payments;
  assert.throws(() => parseScenario(s));
  delete dc.payments;
  s.filingUnit.dependentCare.persons[0].netExpenses = 1000;
  assert.ok(incomplete(s, data).some(g => g.path.includes("dcChildCare.payments")));
});

test("Ohio Schedule of Credits line 6 selects federal lines 9c and 11 at the MAGI boundaries", () => {
  const data = forState("US-OH");
  const stage = input({
    id: "line6",
    jurisdiction: "US-OH",
    income: 33000,
    taxableIncome: 28200,
    exemptions: 4800,
    status: "married-filing-jointly",
    wages: [25000, 8000],
    tax: 500,
    expected: {},
    net: 0,
  });
  stage.data = data.jurisdictions[0];
  stage.filingUnit.ohPriorLumpSumRetirementCredit = false;
  assert.equal(stage.federal.pass, "final");
  stage.federal.lines.additionalLines = {
    ...stage.federal.lines.additionalLines,
    careTentativeCredit: 600,
    dependentCareCredit: 202,
  };
  const lines = () => {
    const result = calculateStateCredits(stage);
    assert.equal(result.status, "complete", JSON.stringify(result));
    return result.value.returnLines;
  };
  for (const [magi, expected] of golden.ohWorksheet) {
    stage.base.adjustedGrossIncome = magi;
    const ledger = lines();
    assert.equal(ledger["credit:oh-dependent-care:entitlement"], expected);
    assert.equal(ledger["credit:oh-dependent-care:applied"], Math.min(500, expected));
    if (magi === 19999) assert.equal(ledger["credit:oh-exemption-credit:applied"], 0);
  }
  stage.base.adjustedGrossIncome = 33000;
  assert.equal(lines()["credit:oh-joint-credit:applied"], 61);

  const s = household("US-OH", {
    status: "married-filing-jointly",
    wages: [20000, 19000],
    dependents: [child(4)],
    overrides,
  });
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  s.filingUnit.dependentCare = { persons: [{ personId: "child-4", ageAtCare: 4, netExpenses: 3000 }] };
  const actual = stateResult(s, data);
  assert.equal(actual.income.federal.additionalLines.careTentativeCredit, golden.ohJoint.tentative);
  assert.equal(actual.income.federal.additionalLines.dependentCareCredit, golden.ohJoint.allowed);
  assert.equal(actual.credit("oh-dependent-care"), golden.ohJoint.state);
});
