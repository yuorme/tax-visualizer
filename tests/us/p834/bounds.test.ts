import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, household, year } from "../p414-midwest/production.ts";
import golden from "./bounds.json" with { type: "json" };
import final from "./final.json" with { type: "json" };

const { mn, wi } = golden;
const data = (s: UsScenario) => ({ ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) });
const result = (s: UsScenario) => complete(s, data(s));
const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const calculate = createStateCreditCalculator({ federalData: year.federal });
function filed(s: UsScenario) {
  const { bar, income } = result(s);
  const { quantities } = calculateHousehold(s, data(s));
  assert.equal(quantities.workers.status, "complete");
  const input = {
    data: data(s).jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: bar.inputs,
    elections: income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: income.federal },
    base: income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(input);
  assert.equal(schedule.status, "complete");
  return { ...input, schedule: schedule.value };
}
function checkTotal(s: UsScenario, expected: number) {
  for (const scenario of [s, saved(s)]) {
    const r = result(scenario);
    assert.equal(r.bar.tax.netYearlyTax?.toFixed(2), expected.toFixed(2));
    const input = filed(scenario);
    const credits = calculate(input);
    assert.equal(credits.status, "complete");
    assert.equal(credits.value.netIncomeTax, r.income.stateTaxes[0].netIncomeTax);
  }
}
function gap(s: UsScenario, path: string) {
  for (const scenario of [s, saved(s)]) {
    const r = calculateHousehold(scenario, data(scenario)).results[0];
    assert.equal(r.tax.netYearlyTax, null);
    assert.equal(r.incomeTax.status, "incomplete");
    assert.ok(
      r.incomeTax.gaps.some(g => g.path === path),
      JSON.stringify(r.incomeTax.gaps),
    );
  }
}
function creditGap(input: ReturnType<typeof filed>, path: string) {
  const r = calculate(input);
  assert.equal(r.status, "incomplete");
  assert.ok(
    r.gaps.some(g => g.path === path),
    JSON.stringify(r.gaps),
  );
}
function renter(home: "US-MN" | "US-WI", age: number, wages: number[], monthlyQualifyingRent = 0) {
  return household(home, {
    adultAge: age,
    wages,
    status: wages.length === 1 ? "single" : "married-filing-jointly",
    entries: { monthlyQualifyingRent },
  });
}

for (const [wages, gross, taxable, total] of mn.benefits)
  test(`MN Box 5 invariant at ${wages} wages`, () => {
    const s = renter("US-MN", wages === 12000 ? 65 : 66, [wages]);
    const a = s.filingUnit.adults[0];
    a.socialSecurityBenefits = { gross, taxable, nontaxable: gross - taxable };
    const input = filed(s);
    delete a.socialSecurityBenefits.nontaxable;
    const base = calculateStateBase(input);
    assert.equal(base.status, "complete");
    assert.equal(base.value[0].taxableIncome, input.base.taxableIncome);
    checkTotal(s, total);
  });
for (const [taxable, total] of mn.marriage)
  test(`MN M1MA cannot reach the lesser floor at ${taxable} each`, () => {
    const s = renter("US-MN", 66, [100000, 0]);
    if (taxable === 1700) delete s.filingUnit.adults[0].annualHealthPremium;
    for (const a of s.filingUnit.adults)
      a.socialSecurityBenefits = { gross: taxable === 1700 ? 2000 : 3000, taxable, nontaxable: 0 };
    gap(s, "filingUnit.adults");
    // Start the filed replay at a feasible joint line 6b before omitting both splits.
    for (const { socialSecurityBenefits: b } of s.filingUnit.adults) {
      assert.ok(b);
      b.nontaxable = b.gross - b.taxable;
    }
    const input = filed(s);
    for (const a of s.filingUnit.adults) delete a.socialSecurityBenefits?.nontaxable;
    assert.equal(calculate(input).status, "complete");
    checkTotal(s, total);
  });

test("MN M1MA enforces joint taxable floor even when both earners qualify", () => {
  const s = household("US-MN", {
    wages: [50000, 50000],
    status: "married-filing-jointly",
    adultAge: 65,
    tenure: "owner",
    entries: { annualMortgageInterest: 52000 },
    overrides: { annualPropertyBill: 0 },
  });
  for (const scenario of [s, saved(s)]) {
    const input = filed(scenario);
    assert.equal(input.base.taxableIncome, 48000);
    assert.equal(result(scenario).credit("mn-marriage"), mn.floor);
    const r = calculate(input);
    assert.equal(r.status, "complete");
    assert.equal(r.value.returnLines["credit:mn-marriage:applied"], mn.floor);
    // On filed lines the joint floor must short-circuit even when the lesser
    // earner cannot be determined. Replace part of the wages with a pension.
    const split = structuredClone(input);
    split.filingUnit.adults[0].annualQualifyingPension = 20000;
    split.filingUnit.adults[0].grossAnnualWages = 30000;
    const partial = calculate({
      ...split,
      workers: split.workers.map((w, i) => (i ? w : { ...w, grossAnnualWages: 30000, federalIncomeWages: 30000 })),
    });
    assert.equal(partial.status, "complete");
    assert.equal(partial.value.returnLines["credit:mn-marriage:applied"], mn.floor);
  }
  s.household.annualMortgageInterest = 51000;
  assert.equal(filed(s).base.taxableIncome, 49000);
  assert.equal(result(s).credit("mn-marriage"), 49);
});

for (const fact of [{ legallyBlind: true }, { mnDisabilityIncome: 5000 }])
  test(`MN M1RENT already established by ${Object.keys(fact)[0]}`, () => {
    const s = renter("US-MN", fact.legallyBlind ? 64 : 55, [23500], 1357);
    Object.assign(s.filingUnit.adults[0], fact);
    s.filingUnit.mnRenterDisabled = true;
    const input = filed(s);
    for (const flag of [undefined, false, true]) {
      s.filingUnit.mnRenterDisabled = flag;
      const r = calculate(input);
      assert.equal(r.status, "complete");
      assert.equal(r.value.returnLines["credit:mn-renter-credit:applied"], mn.renter);
      for (const scenario of [s, saved(s)]) assert.equal(result(scenario).credit("mn-renter-credit"), mn.renter);
    }
  });

test("MN classify pensions independently in either order", () => {
  const s = renter("US-MN", 65, [60000, 30900]);
  const [a, b] = s.filingUnit.adults;
  delete a.annualHealthPremium;
  a.annualQualifyingPension = b.annualQualifyingPension = 110;
  a.mnPension = b.mnPension = "ordinary";
  checkTotal(s, mn.mixed[0]);
  b.mnPension = "railroad";
  checkTotal(s, mn.mixed[1]);
  a.mnPension = b.mnPension = "military";
  checkTotal(s, mn.mixed[2]);
  const input = filed(s);
  delete a.mnPension;
  delete b.mnPension;
  assert.equal(calculateStateBase(input).status, "incomplete");
  creditGap(input, "annualQualifyingPension");
  gap(s, "annualQualifyingPension");
  s.filingUnit.adults.reverse();
  gap(s, "annualQualifyingPension");
});

test("MN missing M1PR and pension together cross the threshold", () => {
  const s = household("US-MN", {
    wages: [250000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 15, propertyReliefAlreadyIncluded: false },
  });
  const a = s.filingUnit.adults[0];
  a.annualQualifyingPension = 150;
  a.mnPension = "ordinary";
  checkTotal(s, mn.combined[0]);
  assert.ok(s.homeOverrides);
  s.homeOverrides.mnHomesteadRefundReceived = { priorYearHouseholdIncome: 0 };
  a.mnPension = "military";
  checkTotal(s, mn.combined[1]);
  const input = filed(s);
  assert.equal(result(s).credit("mn-homeowner-refund"), 1);
  delete s.homeOverrides.mnHomesteadRefundReceived;
  delete input.jurisdictionInputs.mnHomesteadRefundReceived;
  delete a.mnPension;
  assert.equal(calculateStateBase(input).status, "incomplete");
  gap(s, "annualPropertyBill");
  gap(s, "annualQualifyingPension");
});

for (const [age, januaryFirstBirthday] of [
  [63, false],
  [61, true],
] as const)
  test(`WI H pension and heat from attained age ${age + Number(januaryFirstBirthday)}`, () => {
    const s = renter("US-WI", age, [0], 500);
    Object.assign(s.filingUnit.adults[0], {
      januaryFirstBirthday,
      annualQualifyingPension: 10000,
      wiPension: "ordinary",
    });
    const u = s.filingUnit;
    u.wiAdditionalHomesteadIncome = 0;
    u.wiRentIncludesHeat = true;
    checkTotal(s, wi.pension[0]);
    u.wiRentIncludesHeat = false;
    checkTotal(s, wi.pension[1]);
    u.wiAdditionalHomesteadIncome = 15000;
    checkTotal(s, wi.pension[2]);
    const input = filed(s);
    delete u.wiAdditionalHomesteadIncome;
    creditGap(input, "wiAdditionalHomesteadIncome");
    gap(s, "wiAdditionalHomesteadIncome");
    u.wiAdditionalHomesteadIncome = 0;
    delete u.wiRentIncludesHeat;
    creditGap(input, "wiRentIncludesHeat");
    gap(s, "wiRentIncludesHeat");
  });

test("WI H receipts without taxable pension", () => {
  const s = renter("US-WI", 70, [0], 800);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 10000, taxable: 0, nontaxable: 10000 };
  s.filingUnit.wiRentIncludesHeat = true;
  s.filingUnit.wiAdditionalHomesteadIncome = 0;
  checkTotal(s, wi.receipts[0]);
  s.filingUnit.wiAdditionalHomesteadIncome = 15000;
  checkTotal(s, wi.receipts[1]);
  const input = filed(s);
  delete s.filingUnit.wiAdditionalHomesteadIncome;
  creditGap(input, "wiAdditionalHomesteadIncome");
  gap(s, "wiAdditionalHomesteadIncome");
});

test("WI H age 64 with zero earnings", () => {
  const s = renter("US-WI", 64, [0], 500);
  s.filingUnit.wiAdditionalHomesteadIncome = 0;
  s.filingUnit.wiRentIncludesHeat = true;
  checkTotal(s, wi.heat[0]);
  s.filingUnit.wiRentIncludesHeat = false;
  checkTotal(s, wi.heat[1]);
  const input = filed(s);
  delete s.filingUnit.wiRentIncludesHeat;
  creditGap(input, "wiRentIncludesHeat");
  gap(s, "wiRentIncludesHeat");
});

test("WI H disability after deferral eliminates Box 1 wages", () => {
  const s = renter("US-WI", 40, [10000], 500);
  delete s.filingUnit.adults[0].annualHealthPremium;
  Object.assign(s.filingUnit.adults[0], { legallyBlind: true, wiBlindTransport: 0, traditional401kAnnual: 10000 });
  Object.assign(s.filingUnit, { wiHomesteadDisabled: false, wiRentIncludesHeat: true, wiAdditionalHomesteadIncome: 0 });
  checkTotal(s, wi.blind[0]);
  s.filingUnit.wiHomesteadDisabled = true;
  checkTotal(s, wi.blind[1]);
  const input = filed(s);
  delete s.filingUnit.wiHomesteadDisabled;
  creditGap(input, "wiHomesteadDisabled");
  gap(s, "wiHomesteadDisabled");
});

for (const path of ["wiBlindTransport", "wiRentIncludesHeat"] as const)
  test(`WI Form 1 omitted ${path} and explicit outcomes`, () => {
    const s = renter("US-WI", 64, [50000], path === "wiBlindTransport" ? 0 : 500);
    const a = s.filingUnit.adults[0];
    Object.assign(a, { legallyBlind: true, wiBlindTransport: 0 });
    s.filingUnit.wiRentIncludesHeat = true;
    for (const i of [0, 1]) {
      if (path === "wiBlindTransport") a.wiBlindTransport = i * 3000;
      else s.filingUnit.wiRentIncludesHeat = !i;
      const input = filed(saved(s));
      const credits = calculate(input);
      assert.equal(credits.status, "complete");
      const expected = path === "wiBlindTransport" ? wi.transport[i] : wi.transport[0] - wi.school[i];
      assert.equal(credits.value.netIncomeTax, expected);
      checkTotal(s, expected + 3577 + 3825);
    }
    const input = filed(s);
    if (path === "wiBlindTransport") delete a.wiBlindTransport;
    else delete s.filingUnit.wiRentIncludesHeat;
    creditGap(input, path);
    gap(s, path);
  });

test("WI H net assessment and school credit payment use different years", () => {
  const s = household("US-WI", {
    wages: [17000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 1000 },
  });
  s.filingUnit.wiAdditionalHomesteadIncome = 0;
  const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "wiPropertyTaxPaid");
  assert.ok(field?.set);
  field.set("1000");
  checkTotal(s, wi.owner[0]);
  field.set("0");
  checkTotal(s, wi.owner[1]);
  const input = filed(saved(s));
  delete input.jurisdictionInputs.wiPropertyTaxPaid;
  creditGap(input, "wiPropertyTaxPaid");
  field.set("");
  gap(s, "wiPropertyTaxPaid");
});

test("WI gross assessor bill cannot be claimed as net", () => {
  const s = household("US-WI", {
    wages: [60000],
    adultAge: 70,
    tenure: "owner",
    overrides: { annualPropertyBill: 3000 },
  });
  assert.ok(s.homeOverrides);
  delete s.filingUnit.adults[0].annualHealthPremium;
  Object.assign(s.homeOverrides, { wiPropertyTaxPaid: 3000 });
  // The ledger still needs the assessment at either income. Filed credits need it
  // only when H can pay. Keep that gap check below the H ceiling.
  const low = saved(s);
  low.filingUnit.adults[0].grossAnnualWages = 17000;
  low.filingUnit.wiAdditionalHomesteadIncome = 0;
  const input = filed(low);
  s.homeOverrides.propertyReliefAlreadyIncluded = input.jurisdictionInputs.propertyReliefAlreadyIncluded = false;
  creditGap(input, "annualPropertyBill");
  for (const age of [70, 40]) {
    s.filingUnit.adults[0].age = age;
    gap(s, "annualPropertyBill");
    const bar = calculateHousehold(saved(s), data(s)).results[0];
    assert.equal(bar.inputs.annualOwnerTax.status, "available");
    assert.equal(bar.inputs.annualOwnerTax.value, 3000);
    assert.equal(bar.inputs.propertyReliefAlreadyIncluded, false);
    assert.equal(bar.tax.lines.find(line => line.id === "property")?.status, "missing");
  }
});

test("WI working renter needs heat even without disability or a pension", () => {
  const s = renter("US-WI", 40, [50000], 500);
  s.filingUnit.wiRentIncludesHeat = true;
  const input = filed(s);
  delete s.filingUnit.wiRentIncludesHeat;
  gap(s, "wiRentIncludesHeat");
  creditGap(input, "wiRentIncludesHeat");
});

test("WI H and Form 1 use independent assessor and payment facts in both directions", () => {
  const s = household("US-WI", {
    wages: [90000],
    adultAge: 70,
    tenure: "owner",
    entries: { annualMortgageInterest: 40000 },
    overrides: { annualPropertyBill: 1000, wiPropertyTaxPaid: 3000 },
  });
  const r = result(saved(s));
  assert.equal(r.credit("wi-school-property-credit"), 300);
  assert.equal(r.tax("property"), 1000);
  assert.equal(r.income.federal.allowedSalt, 3000 + r.income.estimatedStateLocalIncomeTaxPaid.value);
  const tenure = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "tenure");
  assert.ok(tenure?.set);
  tenure.set("renter");
  assert.equal(saved(s).homeOverrides?.wiPropertyTaxPaid, undefined);
});

test("WI only requests facts affecting the award", () => {
  const s = renter("US-WI", 70, [0], 1300);
  const r = calculateHousehold(s, data(s)).results[0].incomeTax;
  assert.equal(r.status, "incomplete");
  assert.deepEqual(
    r.gaps.map(g => g.path),
    ["wiAdditionalHomesteadIncome"],
  );
});

function missing(s: UsScenario, ...paths: string[]) {
  const r = calculateHousehold(s, data(s)).results[0];
  assert.equal(r.tax.netYearlyTax, null);
  assert.equal(r.incomeTax.status, "incomplete");
  for (const path of paths)
    assert.ok(
      r.incomeTax.gaps.some(g => g.path === path),
      JSON.stringify(r.incomeTax.gaps),
    );
}

for (const path of ["household", "saved", "filed"] as const) {
  const restore = (s: UsScenario) => (path === "saved" ? saved(s) : s);
  for (const home of ["US-WI", "US-MN"] as const)
    test(`${home} second spouse disability, both orders, ${path}`, () => {
      const wi = home === "US-WI";
      const s = wi ? renter(home, 60, [0, 0], 500) : renter(home, 64, [23500, 0], 1357);
      const key = wi ? "wiHomesteadDisabled" : "mnRenterDisabled";
      const u = s.filingUnit;
      if (wi) {
        Object.assign(u.adults[1], { age: 61, annualQualifyingPension: 10000, wiPension: "ordinary" });
        u.wiRentIncludesHeat = true;
      }
      for (let i = 0; i < 2; i++) {
        const totals = wi ? final.wi.renter : final.mn.renter;
        for (const [index, total] of totals.entries()) {
          u[key] = index !== 0;
          if (wi) u.wiAdditionalHomesteadIncome = index === 2 ? 15000 : 0;
          const scenario = restore(s);
          assert.equal(result(scenario).bar.tax.netYearlyTax?.toFixed(2), total.toFixed(2));
          if (path === "filed") {
            const r = calculate(filed(scenario));
            assert.equal(r.status, "complete");
            assert.equal(
              r.value.returnLines[wi ? "credit:wi-homestead:applied" : "credit:mn-renter-credit:applied"],
              wi ? -total || 0 : index ? 2151 : 1951,
            );
          }
        }
        const input = filed(s);
        delete u[key];
        delete u.wiAdditionalHomesteadIncome;
        const fields = wi ? [key, "wiAdditionalHomesteadIncome"] : [key];
        if (path === "filed") for (const field of fields) creditGap(input, field);
        else if (wi) missing(restore(s), ...fields);
        else assert.equal(result(restore(s)).bar.tax.netYearlyTax?.toFixed(2), totals[0].toFixed(2));
        u.adults.reverse();
      }
    });

  test(`WI gross assessment affects the ledger only above the H ceiling, ${path}`, () => {
    const s = restore(
      household("US-WI", {
        wages: [60000],
        adultAge: 70,
        tenure: "owner",
        overrides: { annualPropertyBill: 3000, wiPropertyTaxPaid: 2500 },
      }),
    );
    const input = filed(s);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    const scenario = restore(s);
    if (path !== "filed") missing(scenario, "annualPropertyBill");
    const bar = calculateHousehold(scenario, data(scenario)).results[0];
    const r = calculate({ ...input, jurisdictionInputs: bar.inputs });
    assert.equal(r.status, "complete");
    assert.equal(r.value.netIncomeTax, final.wi.filed);
    assert.equal(r.value.returnLines["credit:wi-school-property-credit:applied"], 300);
  });

  test(`MN Box 5 within one M1 table row, ${path}`, () => {
    const s = renter("US-MN", 66, [25007]);
    const a = s.filingUnit.adults[0];
    for (let nontaxable = 0; nontaxable <= 4; nontaxable++) {
      a.socialSecurityBenefits = { gross: 10, taxable: 6, nontaxable };
      if (nontaxable === 0) {
        gap(restore(s), "filingUnit.adults");
        // 85% of $6.48 rounds to $6 on line 6b, and M1 still rounds Box 5 to $6.
        a.socialSecurityBenefits.nontaxable = 0.48;
      }
      const r = result(restore(s));
      assert.equal(r.income.stateReturn.bases[0].taxableIncome, 3364 + nontaxable);
      assert.equal(r.income.stateTaxes[0].netIncomeTax, final.mn.box5.state);
    }
    const input = filed(s);
    delete a.socialSecurityBenefits?.nontaxable;
    const scenario = restore(s);
    assert.equal(result(scenario).bar.tax.netYearlyTax?.toFixed(2), final.mn.box5.annual.toFixed(2));
    const lines = { ...input, filingUnit: scenario.filingUnit };
    const bases = calculateStateBase(lines);
    assert.equal(bases.status, "complete");
    const base = bases.value[0];
    const schedule = calculateStateSchedule({ ...lines, base });
    assert.equal(schedule.status, "complete");
    const credits = calculate({ ...lines, base, schedule: schedule.value });
    assert.equal(credits.status, "complete");
    assert.equal(credits.value.netIncomeTax, final.mn.box5.state);
  });

  test(`MN intermediate net bills cross an M1 row, ${path}`, () => {
    const s = household("US-MN", {
      wages: [65000],
      adultAge: 70,
      tenure: "owner",
      entries: { annualMortgageInterest: 25000 },
      overrides: { annualPropertyBill: 15, propertyReliefAlreadyIncluded: true },
    });
    const a = s.filingUnit.adults[0];
    a.annualQualifyingPension = 50;
    assert.ok(s.homeOverrides);
    for (const [bill, state, total] of final.mn.owner) {
      a.mnPension = bill === 15 ? "ordinary" : "public";
      s.homeOverrides.annualPropertyBill = bill;
      const r = result(restore(s));
      assert.equal(r.income.stateTaxes[0].netIncomeTax, state);
      assert.equal(r.bar.tax.netYearlyTax, total);
    }
    const input = filed(s);
    delete a.mnPension;
    Object.assign(s.homeOverrides, { annualPropertyBill: 15, propertyReliefAlreadyIncluded: false });
    if (path !== "filed") missing(restore(s), "annualPropertyBill", "annualQualifyingPension");
    else {
      const bill = input.jurisdictionInputs.annualOwnerTax;
      assert.equal(bill.status, "available");
      const r = calculateStateBase({
        ...input,
        jurisdictionInputs: {
          ...input.jurisdictionInputs,
          annualOwnerTax: { ...bill, value: 15 },
          propertyReliefAlreadyIncluded: false,
        },
      });
      assert.equal(r.status, "incomplete");
      assert.ok(
        r.gaps.some(g => g.path === "annualPropertyBill"),
        JSON.stringify(r.gaps),
      );
    }
  });
}

test("MN filed M1MA compares the applied second spouse allocation within tolerance", () => {
  const s = renter("US-MN", 66, [54000, 30900]);
  const [a, b] = s.filingUnit.adults;
  a.socialSecurityBenefits = { gross: 500, taxable: 150, nontaxable: 350 };
  b.socialSecurityBenefits = { gross: 1000, taxable: 50, nontaxable: 950 };
  assert.equal(result(s).credit("mn-marriage"), 12);
  const input = filed(s);
  delete b.socialSecurityBenefits.nontaxable;
  for (const scenario of [s, saved(s)]) {
    assert.equal(result(scenario).credit("mn-marriage"), 0);
    const r = calculate({ ...input, filingUnit: scenario.filingUnit });
    assert.equal(r.status, "complete");
    assert.equal(r.value.netIncomeTax, 2772);
  }
});

for (const state of ["US-MN", "US-WI"] as const)
  test(`${state} filed second pension cannot create tax below both deductions`, () => {
    const s = renter(state, 66, [0, 0]);
    const b = s.filingUnit.adults[1];
    b.annualQualifyingPension = 10000;
    b.mnPension = b.wiPension = "ordinary";
    const input = filed(s);
    delete b.mnPension;
    delete b.wiPension;
    checkTotal(s, 0);
    for (const scenario of [s, saved(s)]) {
      const r = calculateStateBase({ ...input, filingUnit: scenario.filingUnit });
      assert.equal(r.status, "complete");
      assert.equal(r.value[0].taxableIncome, 0);
    }
  });
