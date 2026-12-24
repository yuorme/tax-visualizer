import assert from "node:assert/strict";
import test from "node:test";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase, stateBaseCandidates } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete as covered, inputFor } from "../p6a-ne/helpers.ts";
import { child, complete, household, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

const code = "US-NJ";
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === code) };
const launch = loadProfiles(2026);
const result = (s: UsScenario) => complete(parseScenario(s), data);
const annual = (s: UsScenario) => Number(result(s).bar.tax.netYearlyTax?.toFixed(2));
const anchor = "nj-anchor-prior-year-proxy";

function launchBill(id: string) {
  const profile = launch.profiles.find(p => p.id === id);
  const edit = launch.editableInputs.edits.find(e => e.id === "property-bill");
  assert.ok(profile && edit);
  const homeOverrides = profile.caseFacts?.find(f => f.jurisdiction === code && f.edit === edit.id)?.homeOverrides;
  const s = editedScenario({ ...profileScenario(profile, "owner", code), homeOverrides }, edit);
  assert.ok(!("invalid" in s) && s.homeOverrides);
  assert.equal(s.homeOverrides.njEmbeddedRelief, 1500);
  return { ...s, homeOverrides: s.homeOverrides };
}

for (const c of golden.owners) {
  test(`NJ levy ${c.id} with ${c.amount} embedded`, () => {
    const s = launchBill(c.id);
    for (const flag of [undefined, true]) {
      s.homeOverrides.propertyReliefAlreadyIncluded = flag;
      s.homeOverrides.njEmbeddedRelief = c.amount;
      const r = result(s);
      assert.equal(r.tax("property"), 6000);
      assert.equal(r.income.elections.federal, "standard");
      assert.equal(r.income.stateReturn.bases[0].taxableIncome, c.taxable);
      assert.equal(r.income.stateTaxes[0].taxBeforeCredits, c.tax);
      assert.equal(r.credit(anchor), 0);
      assert.equal(r.line("priorYearPropertyTaxRefund"), c.amount);
      assert.equal(annual(s), c.annual);
    }
    // A stale embedded answer cannot alter a gross bill. Actual receipts
    // supersede the current-income proxy for the reduced and zero awards.
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    s.homeOverrides.annualPropertyBill = 6000 + c.amount;
    if (c.amount !== 1500) Object.assign(s.filingUnit, { njPropertyPayments: c.amount, njTaxableRecovery: 0 });
    assert.equal(result(s).credit(anchor) + result(s).credit("nj-senior-property-programs"), c.amount);
    assert.equal(annual(s), c.annual);
  });
}

function owner(bill: number, njEmbeddedRelief?: number) {
  return household(code, {
    wages: [60000],
    tenure: "owner",
    overrides: { annualPropertyBill: bill, njEmbeddedRelief },
  });
}

function filed(s: UsScenario, preliminary: boolean) {
  const o = s.homeOverrides;
  const f = inputFor({
    jurisdiction: code,
    wages: s.filingUnit.adults.map(a => a.grossAnnualWages),
    status: s.filingUnit.filingStatus,
    dependents: s.filingUnit.dependents.length,
    roth: s.filingUnit.adults.map(a => a.roth401kAnnual ?? 0),
    gifts: s.household.annualCharitableGifts,
    ownerTax: o?.annualPropertyBill,
    preliminary,
  });
  return {
    ...f,
    filingUnit: s.filingUnit,
    data: data.jurisdictions[0],
    jurisdictionInputs: {
      ...f.jurisdictionInputs,
      njEmbeddedRelief: o?.njEmbeddedRelief,
      propertyReliefAlreadyIncluded: o?.propertyReliefAlreadyIncluded ?? true,
    },
  };
}

const credits = createStateCreditCalculator({ federalData: year.federal });
function checkFiled(s: UsScenario, expected: number | string) {
  for (const preliminary of [true, false]) {
    const f = filed(s, preliminary);
    if (typeof expected === "string") {
      for (const calc of [calculateStateBase, stateBaseCandidates]) {
        const r = calc(f);
        assert.equal(r.status, "incomplete");
        assert.ok(r.gaps.some(g => g.path === expected));
      }
      continue;
    }
    const taxes = [...covered(stateBaseCandidates(f))].map(({ bases: [base] }) => {
      const schedule = covered(calculateStateSchedule({ ...f, base }));
      return covered(credits({ ...f, base, schedule })).netIncomeTax;
    });
    assert.equal(Number(Math.min(...taxes).toFixed(2)), expected);
  }
}

function checkGap(s: UsScenario, path: string) {
  const bar = calculateHousehold(s, data).results[0];
  assert.equal(bar.tax.netYearlyTax, null);
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.ok(bar.incomeTax.status === "incomplete" && bar.incomeTax.gaps.some(g => g.path === path));
}

function checkAnswer(s: UsScenario, g: { filedNJ: number; annual: number }) {
  assert.equal(annual(s), g.annual);
  checkFiled(s, g.filedNJ);
}

for (const [name, bill, cash, material] of [
  ["offset", 0, 50, true],
  ["bounded", 6000, 10, false],
  ["residentRow", 6000, 16, true],
  ["exact", 15000, 15, false],
  ["federalRow", 15000, 17, true],
] as const) {
  test(`NJ embedded relief with known payments: ${name}`, () => {
    const s = owner(bill);
    assert.ok(s.homeOverrides);
    Object.assign(s.filingUnit, { njPropertyPayments: cash, njTaxableRecovery: 0 });
    if (name === "federalRow") s.household.annualMortgageInterest = 20;
    for (const flag of [undefined, true]) {
      s.homeOverrides.propertyReliefAlreadyIncluded = flag;
      delete s.homeOverrides.njEmbeddedRelief;
      if (material) {
        checkGap(s, "njEmbeddedRelief");
        checkFiled(s, "njEmbeddedRelief");
      } else checkAnswer(s, golden[name][0]);
      for (const g of golden[name]) {
        s.homeOverrides.njEmbeddedRelief = g.included;
        checkAnswer(s, g);
      }
    }
  });
}

test("NJ federal tax step within one rounded levy can exceed materiality by one cent", () => {
  const s = owner(15000);
  assert.ok(s.homeOverrides);
  Object.assign(s.filingUnit, { njPropertyPayments: 16, njTaxableRecovery: 0 });
  s.household.annualMortgageInterest = 21.64;
  assert.equal(annual(s), 25943.4);
  checkFiled(s, "njEmbeddedRelief");
  s.household.annualMortgageInterest = 21.63;
  checkGap(s, "njEmbeddedRelief");
  for (const [included, expected] of [
    [0, 25943.4],
    [15.01, 25958.41],
    [15.02, 25952.42],
    [16, 25953.4],
  ]) {
    s.homeOverrides.njEmbeddedRelief = included;
    assert.equal(annual(s), expected);
  }
});

test("NJ first positive levy still qualifies with a fixed Worksheet H amount", () => {
  const s = owner(0);
  assert.ok(s.homeOverrides);
  Object.assign(s.filingUnit, { njPropertyPayments: 50, njTaxableRecovery: 0, njWorksheetH: 0 });
  checkGap(s, "njEmbeddedRelief");
  checkFiled(s, "njEmbeddedRelief");
  for (const g of golden.offset) {
    s.homeOverrides.njEmbeddedRelief = g.included;
    checkAnswer(s, g);
  }
});

test("NJ child credit starts at the inclusive income ceiling inside the same resident table row", () => {
  const s = household(code, {
    wages: [90000],
    status: "head-of-household",
    dependents: [child(5)],
    tenure: "owner",
    overrides: { annualPropertyBill: 7400 },
  });
  assert.ok(s.homeOverrides);
  Object.assign(s.filingUnit, { njPropertyPayments: 250, njTaxableRecovery: 0 });
  checkGap(s, "njEmbeddedRelief");
  checkFiled(s, "njEmbeddedRelief");
  for (const g of golden.child) {
    s.homeOverrides.njEmbeddedRelief = g.included;
    checkAnswer(s, g);
  }
});

test("NJ child credit alone makes the range material within one resident row", () => {
  const s = household(code, {
    wages: [90000],
    status: "head-of-household",
    dependents: [child(6)],
    tenure: "owner",
    overrides: { annualPropertyBill: 7490 },
  });
  Object.assign(s.filingUnit, { njPropertyPayments: 17, njTaxableRecovery: 0 });
  // Without the child credit, $17 less the $2 tax drop spans exactly $15.
  checkAnswer(s, { annual: 21923.4, filedNJ: 1629 });
  s.filingUnit.dependents = [child(5)];
  checkGap(s, "njEmbeddedRelief");
  checkFiled(s, "njEmbeddedRelief");

  // Scale just this credit in a private copy so neither endpoint nor the
  // adjacent table change suffices. At $9.49 and $9.50 the range is $17.99.
  for (const preliminary of [true, false]) {
    const f = filed(s, preliminary);
    f.data = structuredClone(f.data);
    const set = f.data.incomeTax.credits;
    assert.ok(set.status === "available");
    const bands = set.programs.find(p => p.program === "nj-child-credit")?.params["credit-bands-through"];
    assert.ok(Array.isArray(bands));
    const band = bands.at(-1);
    assert.ok(band && typeof band === "object" && "fields" in band);
    const credit = band.fields.credit;
    assert.ok(credit && typeof credit === "object" && "status" in credit && credit.status === "available");
    assert.equal(credit.value, 250);
    credit.value = 18;
    const r = stateBaseCandidates(f);
    assert.equal(r.status, "incomplete");
    assert.equal(r.gaps[0].path, "njEmbeddedRelief");
  }
});

test("NJ recovery crosses Schedule 8812 immediately after the last full credit", () => {
  const s = household(code, {
    wages: [199000],
    status: "head-of-household",
    dependents: [child(8)],
    tenure: "owner",
    entries: { annualMortgageInterest: 25000 },
    overrides: { annualPropertyBill: 14000 },
  });
  assert.ok(s.homeOverrides);
  checkGap(s, "njEmbeddedRelief");
  checkFiled(s, "njEmbeddedRelief");
  for (const g of golden.phaseout) {
    s.homeOverrides.njEmbeddedRelief = g.included;
    checkAnswer(s, g);
    assert.equal(result(s).income.federal.childTaxCredit, g.ctc);
  }
});

test("NJ capped levy still crosses Schedule 8812 between nearly equal endpoints", () => {
  const s = household(code, {
    wages: [199600],
    status: "head-of-household",
    dependents: [child(8)],
    tenure: "owner",
    entries: { annualCharitableGifts: 130000 },
    overrides: { annualPropertyBill: 31250 },
  });
  assert.ok(s.homeOverrides);
  checkGap(s, "njEmbeddedRelief");
  checkFiled(s, golden.cappedPhaseout[0].filedNJ);
  for (const g of golden.cappedPhaseout) {
    s.homeOverrides.njEmbeddedRelief = g.included;
    checkAnswer(s, g);
    assert.equal(result(s).income.federal.childTaxCredit, g.ctc);
  }
});

test("NJ blank recovery proxy can cross Form 8880 even with a capped Worksheet H", () => {
  const s = household(code, {
    wages: [40230],
    tenure: "owner",
    entries: { annualCharitableGifts: 28000, annualMortgageInterest: 0 },
    overrides: { annualPropertyBill: 15000 },
  });
  s.filingUnit.adults[0].roth401kAnnual = 500;
  assert.ok(s.homeOverrides);
  checkFiled(s, golden.saver[0].filedNJ);
  for (const g of golden.saver) {
    s.homeOverrides.njEmbeddedRelief = g.included;
    checkAnswer(s, g);
    assert.equal(result(s).tax("federal-income"), g.federal);
  }
  delete s.homeOverrides.njEmbeddedRelief;
  checkGap(s, "njEmbeddedRelief");
});

for (const c of golden.freeze) {
  test(`NJ fully offset owner age ${c.age} needs the PAS-1 base`, () => {
    const s = owner(0, c.included);
    s.filingUnit.adults[0].age = c.age;
    Object.assign(s.filingUnit, { njPropertyPayments: c.payments, njTaxableRecovery: 0, njSpecialExclusion: false });
    checkGap(s, "njWorksheetH");
    checkFiled(s, "njWorksheetH");
    for (const g of c.answers) {
      s.filingUnit.njWorksheetH = g.worksheet;
      checkAnswer(s, g);
    }
  });
}

test("NJ default spending stays fixed across embedded proxy payments in every column", () => {
  const s = household(code, {
    wages: [49000],
    tenure: "owner",
    entries: { annualMortgageInterest: 17000 },
    overrides: { annualPropertyBill: 16000 },
  });
  assert.ok(s.homeOverrides);
  delete s.household.annualTaxableSpending;
  assert.equal(annual(s), golden.spending[0].annual);
  assert.equal(Number(result(s).tax("sales")?.toFixed(2)), golden.spending[0].sales);
  // A standalone state return holds the federal lines fixed and has no sales ledger.
  checkFiled(s, golden.spending[0].filedNJ);
  const others = () => calculateHousehold(s, year).results.filter(bar => bar.jurisdiction !== code);
  const baseline = others();
  assert.equal(baseline.length, 50);
  const indiana = baseline.find(b => b.jurisdiction === "US-IN");
  assert.equal(Number(indiana?.tax.netYearlyTax?.toFixed(2)), golden.indianaAnnual);
  for (const g of golden.spending) {
    s.homeOverrides.njEmbeddedRelief = g.included;
    checkAnswer(s, g);
    assert.equal(Number(result(s).tax("sales")?.toFixed(2)), g.sales);
  }
  assert.deepEqual(others(), baseline);
  delete s.homeOverrides.njEmbeddedRelief;
  s.household.annualTaxableSpending = 694 / 0.0663;
  checkAnswer(s, golden.spending[0]);
});

for (const c of golden.elections) {
  test(`NJ H net ${c.net} plus ${c.included} rounds before cap and election`, () => {
    const s = owner(c.net, c.included);
    const r = result(s);
    assert.equal(r.income.stateReturn.bases[0].returnLines.propertyTaxDeduction ?? null, c.deduction);
    assert.equal(r.credit("nj-property-tax-election"), c.credit);
    assert.equal(r.income.stateTaxes[0].taxBeforeCredits, c.tax);
    for (const pass of [true, false]) {
      const f = filed(s, pass);
      const routes = [...covered(stateBaseCandidates(f))];
      const base = routes[c.credit ? 1 : 0].bases[0];
      assert.equal(base.returnLines.propertyTaxDeduction ?? null, c.deduction);
      const schedule = covered(calculateStateSchedule({ ...f, base }));
      const tax = covered(createStateCreditCalculator({ federalData: year.federal })({ ...f, base, schedule }));
      assert.equal(tax.netIncomeTax, c.tax - c.credit);
    }
  });
}

test("NJ blank amounts withhold only material totals on household and supplied federal lines", () => {
  const g = golden.blank;
  for (const bill of [6000, g.materialBill, 0]) {
    const s = owner(bill);
    const bar = calculateHousehold(s, data).results[0];
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.match(JSON.stringify(bar.tax.gaps), /njEmbeddedRelief/);
    for (const pass of [true, false])
      for (const calc of [calculateStateBase, stateBaseCandidates]) {
        const value = calc(filed(s, pass));
        assert.equal(value.status, "incomplete");
        assert.equal(value.gaps[0].path, "njEmbeddedRelief");
      }
  }
  for (const bill of [g.immaterialBill, 15000]) {
    const s = owner(bill);
    assert.equal(result(s).income.stateTaxes[0].taxBeforeCredits, bill === 15000 ? g.cappedTax : g.immaterialTax);
    assert.equal(annual(s), annual(owner(bill, 0)));
    for (const pass of [true, false]) assert.equal(stateBaseCandidates(filed(s, pass)).status, "complete");
  }
});

test("NJ PAS-1 fixes H independently of Schedule A and the prior taxable recovery", () => {
  const g = golden.itemizer;
  for (const included of [0, 500, 1000]) {
    const s = household(code, {
      wages: [90000, 0],
      status: "married-filing-jointly",
      tenure: "owner",
      entries: { annualMortgageInterest: 40000 },
      overrides: { annualPropertyBill: 8000 - included, njEmbeddedRelief: included },
    });
    Object.assign(s.filingUnit.adults[1], { age: 65, legallyBlind: true });
    Object.assign(s.filingUnit, {
      njWorksheetH: g.pas,
      njPropertyPayments: 1000,
      njTaxableRecovery: 1000,
      njSpecialExclusion: false,
    });
    const r = result(s);
    assert.equal(r.income.stateReturn.bases[0].taxableIncome, g.taxable);
    assert.equal(r.income.stateTaxes[0].taxBeforeCredits, g.njTax);
    assert.equal(r.credit("nj-senior-property-programs"), 1000 - included);
    assert.equal(r.income.elections.federal, "itemized-income-tax");
    assert.equal(r.income.federal.additionalLines.schedule1Line8z, 1000);
    assert.equal(r.tax("federal-income"), g.federal);
    assert.equal(annual(s), g.annual);
    for (const pass of [true, false])
      assert.equal(
        [...covered(stateBaseCandidates(filed(s, pass)))][0].bases[0].returnLines.propertyTaxDeduction,
        g.pas,
      );
  }
});

test("NJ proxy recovery and federal itemization agree across equivalent bills", () => {
  const s = owner(6000, 1500);
  s.household.annualMortgageInterest = 20000;
  const net = result(s);
  assert.equal(net.income.federal.additionalLines.schedule1Line8z, 1500);
  assert.ok(s.homeOverrides);
  Object.assign(s.homeOverrides, { annualPropertyBill: 7500, propertyReliefAlreadyIncluded: false });
  const gross = result(s);
  assert.equal(net.income.federal.allowedSalt, gross.income.federal.allowedSalt);
  assert.equal(net.bar.tax.netYearlyTax, gross.bar.tax.netYearlyTax);
});

test("NJ embedded benefits cannot exceed an entered combined payment", () => {
  const s = owner(6000, 1000);
  Object.assign(s.filingUnit, { njPropertyPayments: 999, njTaxableRecovery: 0 });
  const bar = calculateHousehold(s, data).results[0];
  assert.equal(bar.tax.eligibleForRanking, false);
  assert.match(JSON.stringify(bar.tax.gaps), /njEmbeddedRelief/);
  for (const pass of [true, false]) {
    const f = filed(s, pass);
    const base = [...covered(stateBaseCandidates(f))][0].bases[0];
    const schedule = covered(calculateStateSchedule({ ...f, base }));
    const tax = createStateCreditCalculator({ federalData: year.federal })({ ...f, base, schedule });
    assert.equal(tax.status, "incomplete");
    assert.equal(tax.gaps[0].path, "njEmbeddedRelief");
  }
});

test("NJ Home entry survives reload and clears with its bill, tenure or relief flag", () => {
  for (const [key, value] of [
    ["annualPropertyBill", ""],
    ["annualPropertyBill", "6500"],
    ["tenure", "renter"],
    ["relief", "false"],
  ]) {
    const s = owner(6000);
    const edit = (id: string, text: string) => {
      const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === id);
      assert.ok(field?.set, id);
      field.set(text);
    };
    edit("njEmbeddedRelief", "1500");
    assert.equal(parseScenario(s).homeOverrides?.njEmbeddedRelief, 1500);
    assert.equal(changeHome(s, "US-NH").homeOverrides, undefined);
    edit(key, value);
    assert.equal(parseScenario(s).homeOverrides?.njEmbeddedRelief, undefined);
  }
});

test("Only NJ reads the single owner's embedded relief across every jurisdiction", () => {
  const s = launchBill("single");
  const full = calculateHousehold(s, year).results;
  s.homeOverrides.njEmbeddedRelief = 0;
  const zero = calculateHousehold(s, year).results;
  assert.equal(full.length, year.jurisdictions.length);
  for (const [i, bar] of full.entries()) {
    if (bar.jurisdiction === code) assert.notEqual(bar.tax.netYearlyTax, zero[i].tax.netYearlyTax);
    else assert.deepEqual(bar, zero[i], bar.jurisdiction);
  }
});
