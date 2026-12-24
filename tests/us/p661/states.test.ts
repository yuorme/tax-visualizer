import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateCredits } from "../../../src/us/engine/state/credits/index.ts";
import { calculate, candidate } from "../p5/helpers.ts";
import { input } from "../p6c-mw/helpers.ts";
import { input as paInput } from "../p6c-sc/helpers.ts";
import { child, complete, household, incomplete, year } from "../p414-south-central/production.ts";
import care763 from "../p763/golden.json" with { type: "json" };
import care765 from "../p765/golden.json" with { type: "json" };
import care766 from "../p766/golden.json" with { type: "json" };
import care767 from "../p767/golden.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

function forState(home: UsScenario["home"]) {
  return { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === home) };
}
const stateResult = (s: UsScenario, data = forState(s.home)) => complete(s, data);
const overrides = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
test("PA uses the allowed federal line and its own frozen percentage and chart", () => {
  const s = household("US-PA", {
    status: "head-of-household",
    wages: [50000],
    dependents: [child(4)],
    overrides: { ...overrides, pa1000: { permanentlyDisabledUnableToWork: false } },
  });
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

test("PA rounds entered expenses to whole dollars before its frozen percentage", () => {
  const s = household("US-PA", {
    status: "head-of-household",
    wages: [42000],
    dependents: [child(5)],
    overrides: { ...overrides, pa1000: { permanentlyDisabledUnableToWork: false } },
  });
  s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: 2.4 }] };
  const result = stateResult(s);
  assert.equal(result.income.federal.additionalLines.dependentCareCredit, 1);
  assert.equal(result.line("credit:pa-child-dependent-care:applied"), 0);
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
      line21: result.line("credit:dc-dependent-care:applied"),
      netDcIncomeTax: result.tax("state-income"),
      netYearlyTax: result.bar.tax.netYearlyTax,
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
  const noClaim = stage.federal.lines.additionalLines;
  stage.federal.lines.additionalLines = {
    ...noClaim,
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

  stage.federal.lines.additionalLines = noClaim;
  assert.deepEqual(
    Object.keys(lines()).filter(key => key.startsWith("credit:oh-dependent-care:")),
    [],
  );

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

for (const [age, month] of [
  [4, 8],
  [3, 9],
]) {
  test(`DC Schedule ELC needs the missing birth and claimant facts at age ${age} for month ${month}`, () => {
    const s = household("US-DC", { wages: [50000], dependents: [child(age)], tenure: "owner" });
    s.filingUnit.dependentCare = {
      persons: [
        {
          personId: `child-${age}`,
          ageAtCare: age,
          netExpenses: [{ amountPaid: 600, qualifiedDcFacility: true, serviceMonth: month }],
        },
      ],
    };
    assert.ok(incomplete(s, forState("US-DC")).some(g => g.path === "dcChildCare"));
  });
}

test("DC Schedule ELC requires a District declaration when federal work-related expenses are zero", () => {
  const s = household("US-DC", {
    wages: [50000],
    tenure: "owner",
    dependents: [
      child(2, { dcChildCare: { birthMonth: 5, receivedDistrictSubsidy: false, claimedByAnotherTaxpayer: false } }),
    ],
  });
  s.filingUnit.dependentCare = { persons: [{ personId: "child-2", ageAtCare: 2, netExpenses: 0 }] };
  assert.ok(incomplete(s, forState("US-DC")).some(g => g.path === "dcChildCare.payments"));
  const care = s.filingUnit.dependents[0].dcChildCare;
  assert.ok(care);
  care.payments = [];
  assert.equal(stateResult(s).line("credit:dc-keeping-child-care-affordable-credit:applied"), 0);
});

test("legacy DC payments require a federal eligibility declaration", () => {
  const payment = { amountPaid: 600, qualifiedDcFacility: true, serviceMonth: 8 };
  const s = household("US-DC", {
    wages: [50000],
    tenure: "owner",
    dependents: [
      child(2, {
        dcChildCare: {
          birthMonth: 5,
          receivedDistrictSubsidy: false,
          claimedByAnotherTaxpayer: false,
          payments: [payment],
        },
      }),
    ],
  });
  assert.ok(incomplete(s, forState("US-DC")).some(g => g.path === "dependentCare" && /work-related/.test(g.reason)));
  s.filingUnit.ohPriorLumpSumRetirementCredit = false;
  // A PA amount carries no declaration about the work purpose of the separate DC payments.
  for (const expense of [0, 600]) {
    s.filingUnit.paScheduleDC = { receivedFederalCredit: false, qualifyingExpenses: [expense] };
    for (const { jurisdiction } of year.jurisdictions) {
      const column = forState(jurisdiction);
      const result = calculateHousehold(
        {
          ...s,
          home: jurisdiction,
          homeOverrides: {
            year: s.year,
            home: jurisdiction,
            annualPropertyBill: 0,
            ...(jurisdiction === "US-IA" && { iaRentReceipts: [] }),
            ...(["US-PA", "US-OH"].includes(jurisdiction) && overrides),
          },
        },
        column,
      ).results[0];
      assert.equal(result.incomeTax.status, "incomplete", jurisdiction);
      assert.ok(
        result.incomeTax.gaps.some(g => g.path === "dependentCare" && g.reason.includes("/issues/679")),
        jurisdiction,
      );
      assert.equal(result.tax.eligibleForRanking, false, jurisdiction);
    }
  }
  delete s.filingUnit.paScheduleDC;
  s.filingUnit.dependentCare = { persons: [] };
  const dcOnly = stateResult(s);
  assert.equal(dcOnly.line("credit:dc-keeping-child-care-affordable-credit:applied"), 600);
  assert.equal(dcOnly.income.federal.additionalLines.careTentativeCredit, undefined);
  delete s.filingUnit.dependentCare;
  const care = s.filingUnit.dependents[0].dcChildCare;
  assert.ok(care?.payments);
  care.payments[0].amountPaid = 0;
  assert.equal(stateResult(s).line("credit:dc-keeping-child-care-affordable-credit:applied"), 0);
});

test("all 51 jurisdictions report their modeled awards or the deferred program for eligible care expenses", () => {
  const probe = golden.coverageProbe;
  assert.equal(year.jurisdictions.length, 51);
  for (const { jurisdiction } of year.jurisdictions) {
    const data = forState(jurisdiction);
    const s = household(jurisdiction, {
      status: "head-of-household",
      wages: [50000],
      dependents: [child(5)],
      tenure: "owner",
      overrides: {
        annualPropertyBill: 0,
        ...(jurisdiction === "US-IA" && { iaRentReceipts: [] }),
        ...(jurisdiction === "US-NJ" && { njEmbeddedRelief: 0 }),
        ...(["US-PA", "US-OH"].includes(jurisdiction) && overrides),
      },
    });
    if (jurisdiction === "US-UT") s.seniorResidence = "launch-2026"; // No qualifying prior-year rent.
    if (jurisdiction === "US-OK") s.filingUnit.okEitcReceived = { federal: 251, oklahoma: 0 };
    if (jurisdiction === "US-HI") {
      Object.assign(s.filingUnit.adults[0], { hiDisability: false, hiPresenceMonths: 12 });
      s.filingUnit.dependents[0].hiPresenceMonths = 12;
      s.household.monthlyQualifyingRent = 0;
    }
    s.filingUnit.ohPriorLumpSumRetirementCredit = false;
    const result = () => calculateHousehold(s, data).results[0];
    const baseline = result();
    s.filingUnit.dependentCare = { persons: [] };
    assert.deepEqual(result(), baseline, jurisdiction);
    s.filingUnit.dependentCare.persons.push({ personId: "child-5", ageAtCare: 5, netExpenses: 3000 });
    if (jurisdiction === "US-AR" || jurisdiction === "US-KY") {
      const actual = stateResult(s, data);
      assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.federal);
      assert.equal(
        jurisdiction === "US-AR" ? actual.credit("ar-dependent-care") : actual.credit("ky-dependent-care"),
        jurisdiction === "US-AR" ? care763.ar.ordinary : care763.ky.ordinary,
      );
    } else if (jurisdiction === "US-MS" || jurisdiction === "US-OK" || jurisdiction === "US-WV") {
      // One eligible child, $3,000 at 35%, full resident share and sufficient state liability.
      const awards = {
        "US-MS": ["ms-dependent-care", Math.round(probe.federal * 0.25)],
        "US-OK": ["ok-child-credit", Math.max(probe.federal * 0.2, 2200 * 0.05)],
        "US-WV": ["wv-dependent-care", probe.federal * 0.5],
      } as const;
      const [id, amount] = awards[jurisdiction];
      const actual = stateResult(s, data);
      assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.federal);
      assert.equal(actual.credit(id), amount);
    } else if (jurisdiction === "US-RI" || jurisdiction === "US-HI") {
      const actual = stateResult(s, data);
      assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.federal);
      const id = jurisdiction === "US-RI" ? "ri-child-dependent-care" : "hi-dependent-care-credit";
      assert.equal(actual.line(`credit:${id}:applied`), care766.ordinary[jurisdiction]);
    } else if (jurisdiction === "US-DE" || jurisdiction === "US-GA" || jurisdiction === "US-SC") {
      const actual = stateResult(s, data);
      assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.federal);
      assert.equal(
        actual.credit(`${jurisdiction.slice(3).toLowerCase()}-dependent-care`),
        care765.ordinary[jurisdiction],
      );
    } else if (jurisdiction === "US-AZ" || jurisdiction === "US-ID" || jurisdiction === "US-VA") {
      const actual = stateResult(s, data);
      assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.federal);
      const line = jurisdiction === "US-VA" ? "dependentCareDeduction" : "dependentCareSubtraction";
      assert.equal(actual.income.stateReturn.bases[0].returnLines[line], care767.ordinary[jurisdiction]);
    } else if (jurisdiction === "US-NE") {
      assert.equal(result().assumedAnswers?.[0].control, "neReservation");
      assert.deepEqual(
        incomplete(s, data).map(g => g.path),
        ["nePtcQualifiedPaid"],
      );
    } else if (probe.deferred.includes(jurisdiction.slice(3))) {
      const gaps = incomplete(s, data);
      assert.ok(
        gaps.some(g =>
          g.reason.includes(`https://github.com/yuorme/tax-visualizer/issues/${jurisdiction === "US-ME" ? 700 : 669}`),
        ),
        jurisdiction,
      );
    } else {
      const actual = stateResult(s, data);
      assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.federal, jurisdiction);
      if (jurisdiction === "US-CA") {
        assert.equal(actual.line("credit:ca-dependent-care:entitlement"), probe.caEntitlement);
        assert.equal(actual.line("credit:ca-dependent-care:applied"), probe.caApplied);
      }
      if (jurisdiction === "US-CO") assert.equal(actual.credit("co-dependent-care"), probe.co);
      if (jurisdiction === "US-DC") {
        assert.equal(actual.credit("dc-keeping-child-care-affordable-credit"), probe.dcElc);
        assert.equal(actual.credit("dc-dependent-care"), probe.dcCare);
      }
      if (jurisdiction === "US-KS") assert.equal(actual.credit("ks-dependent-care"), probe.ksCare);
      if (jurisdiction === "US-NY") assert.equal(actual.credit("ny-dependent-care-2026"), probe.nyCare);
      if (jurisdiction === "US-NJ") assert.equal(actual.credit("nj-child-dependent-care"), probe.njCare);
      if (jurisdiction === "US-VT") assert.equal(actual.credit("vt-dependent-care"), probe.vtCare);
      if (jurisdiction === "US-MD") assert.equal(actual.credit("md-dependent-care"), probe.mdCare);
      if (jurisdiction === "US-OR") assert.equal(actual.credit("or-working-family-dependent-care"), probe.or);
      if (jurisdiction === "US-PA") assert.equal(actual.line("credit:pa-child-dependent-care:applied"), probe.pa);
      if (jurisdiction === "US-OH") assert.equal(actual.line("credit:oh-dependent-care:applied"), probe.oh);
    }
  }
});

for (const home of ["US-CA", "US-WI"] as const)
  test(`${home} evaluates care before whole-dollar rounding or liability limits`, () => {
    const s = household(home, { wages: [0], tenure: "owner", dependents: [child(5)] });
    // With zero wages, rule out a separate Schedule H disability claim for this care-only example.
    if (home === "US-WI") s.filingUnit.wiHomesteadDisabled = false;
    const person = { personId: "child-5", ageAtCare: 5, residenceTestMet: false, netExpenses: 0.01 };
    s.filingUnit.dependentCare = { persons: [person] };
    const baseline = stateResult(s).income.federal.additionalLines;
    assert.equal(baseline.careTentativeCredit, undefined);
    person.residenceTestMet = true;
    const result = stateResult(s);
    assert.equal(result.income.federal.additionalLines.careNetExpenses, 0.01);
    const credit = home === "US-CA" ? "ca-dependent-care" : "wi-dependent-care";
    assert.equal(result.line(`credit:${credit}:entitlement`), 0);
    person.netExpenses = 0;
    assert.equal(stateResult(s).income.federal.additionalLines.dependentCareCredit, 0);
  });

for (const probe of golden.stateCareProbes) {
  test(`51 jurisdictions price or flag care at wages ${probe.wages}, age ${probe.age}, excluded ${probe.excluded}`, () => {
    for (const { jurisdiction } of year.jurisdictions) {
      const data = forState(jurisdiction);
      const s = household(jurisdiction, {
        status: "head-of-household",
        wages: [probe.wages],
        dependents: [child(probe.age)],
        tenure: "owner",
        overrides: {
          annualPropertyBill: 0,
          ...(jurisdiction === "US-IA" && { iaRentReceipts: [] }),
          ...(["US-PA", "US-OH"].includes(jurisdiction) && overrides),
        },
      });
      if (jurisdiction === "US-HI") {
        Object.assign(s.filingUnit.adults[0], { hiDisability: false, hiPresenceMonths: 12 });
        s.filingUnit.dependents[0].hiPresenceMonths = 12;
        s.household.monthlyQualifyingRent = 0;
      }
      s.filingUnit.ohPriorLumpSumRetirementCredit = false;
      const baseline = calculateHousehold(s, data).results[0];
      s.filingUnit.dependentCare = {
        persons:
          probe.netExpenses === null
            ? []
            : [{ personId: `child-${probe.age}`, ageAtCare: probe.age, netExpenses: probe.netExpenses }],
        excludedDependentCareBenefits: probe.excluded,
      };
      const bar = calculateHousehold(s, data).results[0];
      assert.equal(calculate(s, candidate(), year.federal).additionalLines.dependentCareCredit ?? 0, probe.federal);
      if (jurisdiction === "US-OR" && probe.or !== undefined)
        assert.equal(stateResult(s, data).credit("or-working-family-dependent-care"), probe.or);
      if (jurisdiction === "US-AR" || jurisdiction === "US-KY") {
        const actual = stateResult(s, data);
        // A qualifying, fully reimbursed row produces an explicit zero. No qualifying row omits Form 2441.
        assert.equal(actual.income.federal.additionalLines.dependentCareCredit, probe.excluded ? 0 : undefined);
        assert.equal(actual.credit(jurisdiction === "US-AR" ? "ar-dependent-care" : "ky-dependent-care"), 0);
      } else if (jurisdiction === "US-NE" && probe.deferred.includes("NE")) {
        assert.equal(bar.assumedAnswers?.[0].control, "neReservation");
        assert.deepEqual(
          incomplete(s, data).map(g => g.path),
          ["nePtcQualifiedPaid"],
        );
      } else if (probe.deferred.includes(jurisdiction.slice(3))) {
        assert.equal(bar.incomeTax.status, "incomplete", jurisdiction);
        assert.ok(
          bar.incomeTax.gaps.some(g => g.reason.includes(`/issues/${jurisdiction === "US-NJ" ? 700 : 669}`)),
          jurisdiction,
        );
        assert.equal(bar.tax.netYearlyTax, null);
        assert.equal(bar.tax.eligibleForRanking, false);
      } else if (baseline.incomeTax.status === "incomplete") {
        // Unrelated coverage gaps (e.g. Mississippi marital status) still preclude ranking.
        assert.deepEqual(bar.incomeTax, baseline.incomeTax, jurisdiction);
        assert.ok(
          baseline.incomeTax.gaps.every(g => !g.reason.includes("/issues/669")),
          jurisdiction,
        );
      } else {
        assert.equal(bar.incomeTax.status, "complete", jurisdiction);
        assert.equal(bar.tax.eligibleForRanking, true, jurisdiction);
      }
    }
  });
}

test("New Mexico tests December age, gross income and actual net payments for PIT-RC", () => {
  const s = household("US-NM", {
    wages: [30160],
    status: "head-of-household",
    dependents: [child(14)],
    tenure: "owner",
  });
  const person = {
    personId: "child-14",
    ageAtCare: 14,
    residenceTestMet: false,
    netExpenses: [{ amountPaid: 800, qualifiedDcFacility: false, serviceMonth: 8 }],
  };
  s.filingUnit.dependentCare = { persons: [person] };
  const gap = () => incomplete(s, forState(s.home)).some(g => g.path === "nm-child-day-care");
  assert.ok(gap());
  s.filingUnit.adults[0].grossAnnualWages += 1;
  s.filingUnit.nmPitRc = { additionalHouseholdIncome: 0 };
  stateResult(s);
  s.filingUnit.adults[0].grossAnnualWages = 25000;
  s.filingUnit.dependents[0].age = 15;
  stateResult(s);
  s.filingUnit.dependents[0].age = 14;
  person.netExpenses[0].amountPaid = 0;
  assert.ok(gap());
  s.filingUnit.nmPitRc = { allPaymentsInCareClaim: true, additionalHouseholdIncome: 0 };
  stateResult(s);
});

test("Wisconsin tests the state exclusion cap even with an empty person list or a legacy claim", () => {
  const s = household("US-WI", {
    wages: [50000],
    status: "head-of-household",
    dependents: [child(5)],
    tenure: "owner",
  });
  for (const legacy of [false, true]) {
    for (const excluded of [5000, 5001, 7500]) {
      if (legacy)
        s.filingUnit.paScheduleDC = {
          receivedFederalCredit: false,
          qualifyingExpenses: [0],
          excludedDependentCareBenefits: excluded,
        };
      else s.filingUnit.dependentCare = { persons: [], excludedDependentCareBenefits: excluded };
      const result = stateResult(s);
      const addition = Math.max(0, excluded - 5000);
      assert.equal(result.income.stateReturn.bases[0].additions, addition);
      assert.equal(result.line("credit:wi-dependent-care:entitlement"), Math.round(addition * 0.35));
    }
    delete s.filingUnit.dependentCare;
  }
});

test("Nebraska Form 7203 tests the poverty line, family size, age and alternative enrollment", () => {
  const s = household("US-NE", {
    wages: [21640],
    status: "head-of-household",
    dependents: [child(5)],
    tenure: "owner",
    overrides: { nePtcQualifiedPaid: 0 },
  });
  const young = s.filingUnit.dependents[0];
  const worker = s.filingUnit.adults[0];
  const assumed = () => stateResult(s).bar.assumedAnswers?.some(a => a.control === "neReservation") ?? false;
  young.neQualifyingCareProgram = false;
  assert.ok(assumed()); // Omitted federal claim, no qualifying provider.
  worker.grossAnnualWages++;
  assert.equal(assumed(), false);
  s.filingUnit.dependents.push(child(12));
  worker.grossAnnualWages = 27320;
  assert.ok(assumed());
  worker.grossAnnualWages++;
  assert.equal(assumed(), false);
  young.neQualifyingCareProgram = true;
  worker.grossAnnualWages = 150000;
  assert.ok(assumed());
  worker.grossAnnualWages++;
  assert.equal(assumed(), false);
  worker.grossAnnualWages = 18000;
  young.age = 6;
  assert.equal(assumed(), false);
});
