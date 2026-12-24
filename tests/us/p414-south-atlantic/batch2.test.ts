// South Atlantic batch 2 (MD, SC, VA, WV): imported collector columns, hand-calculated households, probes and
// references. Expectations come from docs/verification/2026/us/p414-south-atlantic.md, never from an engine capture.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { deriveLocalIncome } from "../../../scripts/us/derive/local-income.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { filedSeniorState } from "../filed-senior-state.ts";
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sa/reference-values.json" with { type: "json" };
import households from "../p8b/households.json" with { type: "json" };
import { child, complete, household, moved, near, year } from "../p414-south-central/production.ts";
import golden from "./golden-batch2.json" with { type: "json" };
import imports from "./imports-batch2.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const label = "South Atlantic batch 2";
const codes = ["MD", "SC", "VA", "WV"] as const;
type Status = UsScenario["filingUnit"]["filingStatus"];
type Code = (typeof codes)[number];
type Field = Parameters<typeof pilotFields>[0];

function packetFile(code: Code, kind: string) {
  const file = fileURLToPath(new URL(`../p4-sa/inputs/derive/${code}-${kind}.json`, import.meta.url));
  return fs.existsSync(file) ? file : undefined;
}

type ImportRecord = { path: string; sha256: string; productionSha256?: string; change?: string };
const returnRuleReviews: Record<string, string> = {
  "data/us/2026/south-atlantic/SC.yaml": "#606 review; #765 dependent care; #843 seniors",
  "data/us/2026/south-atlantic/MD.yaml":
    "#606 review, #612 return rules, #645 poverty boundary and #669 dependent care; #856 seniors",
  "data/us/2026/south-atlantic/WV.yaml": "#606 review; #764 RECAP care; #857 seniors; #945 city worker-weeks",
  "data/us/2026/south-atlantic/VA.yaml": "#606 review, #612 return rules and #767 dependent care; #857 seniors",
};
const fileDigest = (file: string) =>
  createHash("sha256")
    .update(fs.readFileSync(path.join(root, file)))
    .digest("hex");

function assertImportHashes(files: ImportRecord[], digest = fileDigest) {
  const changed: string[] = [];
  for (const file of files) {
    const actual = digest(file.path);
    if (actual === file.sha256) {
      assert.ok(!("productionSha256" in file) && !("change" in file), `Unexpected review fields for ${file.path}`);
      continue;
    }
    assert.equal(file.productionSha256, actual, `Production hash for ${file.path}`);
    assert.equal(file.change, returnRuleReviews[file.path] ?? "#606 review", `Review marker for ${file.path}`);
    changed.push(file.path);
  }
  assert.deepEqual(
    changed.sort(),
    codes.map(code => `data/us/2026/south-atlantic/${code}.yaml`),
    "Exact reviewed import paths",
  );
}

test(`${label} files match collector commit e5c15f6 byte for byte, except reviewed changes`, () => {
  assert.equal(imports.commit, "e5c15f62c23d13b2a32b29edd7386f59c5392011");
  assert.equal(imports.files.length, 88);
  assert.equal(new Set(imports.files.map(file => file.path)).size, imports.files.length);
  assert.deepEqual(imports.jurisdictions, codes);
  assertImportHashes(imports.files);
});

test(`${label} import audit rejects a fifth changed file with a production hash`, () => {
  const extra = "tests/us/p4-sa/derived/SC-driving.json";
  assert.ok(imports.files.some(file => file.path === extra));
  const bytes = fs.readFileSync(path.join(root, extra));
  const productionSha256 = createHash("sha256").update(bytes).update("\n").digest("hex");
  const digest = (file: string) => (file === extra ? productionSha256 : fileDigest(file));
  const files = imports.files.map(file => (file.path === extra ? { ...file, productionSha256 } : file));
  assert.throws(() => assertImportHashes(files, digest), /Review marker/);
  const marked = files.map(file => (file.path === extra ? { ...file, change: "#606 review" } : file));
  assert.throws(() => assertImportHashes(marked, digest), /Exact reviewed import paths/);
});

for (const code of codes) {
  for (const [id, expected] of Object.entries(golden[code])) {
    test(`${label} ${code} production household ${id}`, () => {
      const { bar, income } = complete(moved(id, `US-${code}`));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.taxableIncome),
        expected.stateTaxable,
      );
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.federalTaxSubtraction),
        [0],
      );
      near(income.score, expected.score, "combined income tax");
      const lines: Record<string, number> = expected.lines;
      assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(lines).sort());
      for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
      near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
      near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
      assert.equal(bar.healthCost.status, "complete");
      assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
    });
  }

  test(`${label} ${code} publisher packets reproduce production defaults`, () => {
    const column = pilotColumn(code);
    const packet = (kind: string) => {
      const file = packetFile(code, kind);
      assert.ok(file, `${code} ${kind} packet`);
      return readPinned(file);
    };
    const { gasoline: _gasoline, ...driving } = column.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, column.sales.spending);
    if (code === "MD" || code === "WV") {
      const { localIncome } = column;
      assert.deepEqual(deriveLocalIncome(packet("local-income")).localIncome, localIncome);
      assert.ok(localIncome.status === "available");
      const reference = references[code].localEffectivePercentOfGross;
      assert.equal(pilotAmount(localIncome.countyEffectivePercentOfGross), reference.county);
      assert.equal(pilotAmount(localIncome.cityEffectivePercentOfGross), reference.city);
    } else {
      assert.equal(packetFile(code, "local-income"), undefined);
    }
  });
}

test(`${label} VA renting family ranks on its cheaper joint return`, () => {
  const result = complete(moved("tx-renting-family", "US-VA"));
  const expected = golden.returns["VA tx-renting-family"].expected;
  assert.equal(result.income.stateReturn.filing, "federal-unit");
  assert.deepEqual(result.income.elections, expected.elections);
  assert.deepEqual(
    result.income.stateReturn.bases.map(b => b.taxableIncome),
    expected.stateTaxable,
  );
  near(result.income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
  near(result.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "SALT payment");
  near(result.income.score, expected.score, "combined income tax");
  for (const [id, amount] of Object.entries(expected.lines)) near(result.tax(id), amount, id);
  near(result.bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
  const tax = (taxable: number) => Math.round(scheduleTax(bracketRows("VA"), taxable));
  const exemption = references.VA.personalExemption;
  assert.equal(95000 - references.VA.standardDeductions["married-filing-jointly"] - 3 * exemption, 74710);
  assert.equal(tax(74710), expected.jointTax);
  assert.equal(expected.jointTax - expected.spouseTaxAdjustment, expected.lines["state-income"]);
  const single = references.VA.standardDeductions["married-filing-separately"];
  assert.deepEqual(
    [
      tax(55000 - single - 2 * exemption) + tax(40000 - single - exemption),
      tax(55000 - single - exemption) + tax(40000 - single - 2 * exemption),
    ].sort(),
    expected.separateAlternatives,
  );
  for (const alternative of expected.separateAlternatives) assert.ok(alternative > expected.lines["state-income"]);
  near(
    Object.values(expected.lines).reduce((a, b) => a + b, 0),
    expected.netYearlyTax,
    "expected yearly tax",
  );
});

test(`${label} VA childless itemizing couple: ranks on the joint return with unallocated expenses`, () => {
  const expected = golden.returns["VA itemizing couple"];
  const input = household("US-VA", {
    status: "married-filing-jointly",
    wages: expected.wages,
    tenure: "owner",
    entries: { annualMortgageInterest: expected.interest },
    overrides: { annualPropertyBill: expected.property },
  });
  const result = complete(input);
  assert.equal(result.income.stateReturn.filing, "federal-unit");
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, expected.jointTaxable);
  assert.equal(result.tax("state-income"), expected.jointLiability);
  const { personalExemption, spouseTaxAdjustment } = references.VA;
  const gross = expected.wages.reduce((sum, wage) => sum + wage, 0);
  const taxable = gross - expected.interest - expected.property - 2 * personalExemption;
  assert.equal(taxable, expected.jointTaxable);
  assert.equal(roundedVirginiaTax(taxable), expected.jointTax);
  assert.ok(taxable > spouseTaxAdjustment.jointThreshold);
  assert.ok(Math.min(...expected.wages) - personalExemption > spouseTaxAdjustment.splitThreshold);
  assert.equal(expected.spouseTaxAdjustment, spouseTaxAdjustment.maximum);
  assert.equal(expected.jointTax - expected.spouseTaxAdjustment, expected.jointLiability);
});

interface Probe {
  home: Code;
  name: string;
  status?: string;
  wages: number[];
  children?: number[];
  owner?: { annualMortgageInterest: number; homeValue: number; annualPropertyBill: number };
  taxable: number[];
  schedule: number[];
  state: number;
  credits?: Record<string, number>;
  federalEitc?: number;
  refundOnly?: {
    refundableEitc: number;
    netStateTax: number;
    local?: { county: number; city: number; netLiability: number };
  };
}

function scenario(spec: Probe) {
  const { owner } = spec;
  return household(`US-${spec.home}`, {
    status: spec.status as Status | undefined,
    wages: spec.wages,
    dependents: (spec.children ?? []).map(age => child(age)),
    tenure: owner ? "owner" : "renter",
    entries: owner ? { annualMortgageInterest: owner.annualMortgageInterest, homeValue: owner.homeValue } : undefined,
    overrides: owner ? { annualPropertyBill: owner.annualPropertyBill } : undefined,
  });
}

const scheduleLines: Record<Code, string[]> = {
  MD: ["md-single-schedule", "md-joint-head-schedule"],
  SC: ["sc-two-bracket-wage-tax"],
  VA: ["va-resident-schedule"],
  WV: ["wv-full-schedule", "wv-separate-schedule"],
};
const payrollLine: Record<Code, string> = {
  MD: "md-no-2026-famli-contribution",
  SC: "sc-employee-program-default",
  VA: "va-no-2026-paid-leave-contribution",
  WV: "wv-employee-program-default",
};
// Form 502 bills times residents, before dividing by Maryland population (p1181).
const mdLocalNumerators: Record<number, [number, number]> = {
  36750: [6435218726, 670316472],
  49999: [8753621945, 911995200],
  50000: [8754828705, 911995200],
  65550: [11479100905, 1195853706],
  93400: [16476577908, 1703721033],
  95001: [16759518611, 1732790880],
  99999: [17643858300, 1823990400],
  100000: [17644461680, 1823990400],
  213750: [37952893602, 3898779480],
};

function localAmounts(expected: Probe, gross: number) {
  if (expected.home === "MD" && !expected.refundOnly) {
    const [county, city] = mdLocalNumerators[expected.taxable[0]];
    return [county / 6265347, city / 6265347];
  }
  // Each WV probe has one wage earner, including the joint cases with a nonworking spouse.
  return expected.home === "WV"
    ? [(references.WV.localEffectivePercentOfGross.county / 100) * gross, 19.27247207916752]
    : [0, 0];
}

function scheduleAmounts(result: ReturnType<typeof complete>, code: Code) {
  return result.income.stateTaxes.map(tax =>
    scheduleLines[code].reduce((sum, id) => sum + (tax.returnLines[id] ?? 0), 0),
  );
}

for (const expected of golden.probes as Probe[]) {
  test(`${label} ${expected.home} probe: ${expected.name}`, () => {
    const result = complete(scenario(expected));
    const { bases } = result.income.stateReturn;
    assert.deepEqual(
      bases.map(base => base.taxableIncome),
      expected.taxable,
    );
    for (const base of bases) assert.equal(base.federalTaxSubtraction, 0);
    assert.deepEqual(scheduleAmounts(result, expected.home), expected.schedule);
    for (const [id, amount] of Object.entries(expected.credits ?? {})) near(result.credit(id), amount, id);
    if (expected.federalEitc !== undefined)
      near(result.income.federal.earnedIncomeCredit, expected.federalEitc, "federal EITC");
    near(result.tax("state-income"), expected.state, "state income tax");
    near(result.tax(payrollLine[expected.home]), 0, "state payroll");
    const gross = expected.wages.reduce((a, b) => a + b, 0);
    const [county, city] = localAmounts(expected, gross);
    near(result.tax("county-income"), county, "county income tax");
    near(result.tax("city-income"), city, "city income tax");
    if (expected.refundOnly) assertMarylandRefundOnly(result, expected, gross);
    // None of the four deducts federal income tax, so the yearly total is FICA, federal and state tax, the local
    // lines and any entered property bill.
    const others = result.bar.tax.lines
      .filter(line => !["federal-income", "state-income", "sales", "property"].includes(line.id))
      .reduce((sum, line) => sum + (line.amount ?? Number.NaN), 0);
    near(
      result.bar.tax.netYearlyTax,
      others +
        (result.tax("federal-income") ?? Number.NaN) +
        expected.state +
        (expected.owner?.annualPropertyBill ?? 0),
      "yearly tax",
    );
  });
}

function assertMarylandRefundOnly(result: ReturnType<typeof complete>, expected: Probe, gross: number) {
  const { credits, federalEitc, refundOnly } = expected;
  assert.ok(refundOnly && credits && federalEitc !== undefined);
  const status = expected.status ?? "single";
  assert.ok(status === "single" || status === "head-of-household");
  assert.ok(gross < references.MD.ordinaryWageFilingThresholds[status]);
  const percent = status === "single" ? references.MD.eitc.childlessPercent : references.MD.eitc.refundablePercent;
  assert.equal(Math.round((percent * federalEitc) / 100), refundOnly.refundableEitc);
  near(result.credit("md-eitc-reconciliation:refundable"), refundOnly.refundableEitc, "refund-only EITC");
  const otherRefunds = (credits["md-child-credit"] ?? 0) + (credits["md-renters-credit"] ?? 0);
  assert.equal(-refundOnly.refundableEitc - otherRefunds, refundOnly.netStateTax);
  assert.equal(expected.state, refundOnly.netStateTax);
  assert.equal(result.income.estimatedStateLocalIncomeTaxPaid.value, 0);
  if (refundOnly.local) {
    const county = result.tax("county-income");
    const city = result.tax("city-income");
    assert.ok(county !== undefined && city !== undefined);
    const cents = (dollars: number) => Math.round(dollars * 100) / 100;
    assert.equal(cents(county), refundOnly.local.county);
    assert.equal(cents(city), refundOnly.local.city);
    assert.equal(cents(county + city), refundOnly.local.netLiability);
    assert.equal(refundOnly.local.netLiability, 0);
  }
}

test(`${label} MD dependent age 65 qualifies for one more phased exemption`, () => {
  const gap = golden.returns["MD senior dependent"];
  const { additionalDependentExemption, exemptionBands } = references.MD;
  const { minimumAge, maximum } = additionalDependentExemption;
  for (const [age, expected] of [
    [minimumAge - 1, gap.age64],
    [minimumAge, gap.age65Return],
  ] as const) {
    const result = complete(
      household("US-MD", {
        status: "head-of-household",
        wages: [gap.wages],
        dependents: [child(age, { relationship: "other" })],
      }),
    );
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, expected.taxable);
    assert.deepEqual(scheduleAmounts(result, "MD"), [expected.state]);
  }
  const [fullExemption, firstPhaseout] = exemptionBands["joint-and-head"];
  assert.ok(gap.wages <= firstPhaseout[0]);
  assert.equal(maximum, fullExemption[1]);
  assert.equal(gap.age64.taxable - maximum, gap.age65Return.taxable);
  assert.equal(
    Math.round(scheduleTax(references.MD.jointSchedule, gap.age65Return.taxable + 25)),
    gap.age65Return.state,
  );
  assert.equal(gap.age64.state - gap.age65Return.state, 152);
});

test(`${label} MD state and Anne Arundel tables at $50,000 taxable`, () => {
  for (const [taxable, state, county] of references.MD.anneArundelSingleRows) {
    const wages = taxable + 3400 + 3200;
    const input = household("US-MD", { wages: [wages] });
    const result = complete(input);
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.deepEqual(scheduleAmounts(result, "MD"), [state]);
    near(result.tax("county-income"), mdLocalNumerators[taxable][0] / 6265347, "county default");
    // The return takes a taxable-income table. An effective-gross override can represent its bill for this household.
    const localBill = complete(
      household("US-MD", {
        wages: [wages],
        overrides: { countyEffectivePercentOfGross: (100 * county) / wages, cityEffectivePercentOfGross: 0 },
      }),
    );
    near(localBill.tax("county-income"), county, "Anne Arundel bill");
    near(localBill.income.estimatedStateLocalIncomeTaxPaid.value, state + county, "county and state SALT payment");
  }
});

test(`${label} MD 6.25% bracket reaches the half-dollar rounding boundary`, () => {
  for (const [taxable, tax] of [
    [500000, 27135],
    [500007, 27135],
    [500008, 27136],
  ]) {
    const result = complete(household("US-MD", { wages: [taxable + 3400] }));
    assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.deepEqual(scheduleAmounts(result, "MD"), [tax]);
  }
});

test(`${label} SC last lower-rate table row before $30,000`, () => {
  const result = complete(household("US-SC", { status: "married-filing-jointly", wages: [59999, 0] }));
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, 29999);
  assert.deepEqual(scheduleAmounts(result, "SC"), [596]);
});

function assertVirginiaPovertyEdge(data: typeof year, wages: number, credit: number) {
  const input = household("US-VA", { wages: [wages] });
  // A single 24-year-old without children has no federal EITC, isolating the Virginia low-income credit.
  const result = complete(
    parseScenario({
      ...input,
      filingUnit: { ...input.filingUnit, adults: [{ ...input.filingUnit.adults[0], age: 24 }] },
    }),
    data,
  );
  assert.deepEqual(scheduleAmounts(result, "VA"), [184]);
  assert.equal(result.income.federal.earnedIncomeCredit, 0);
  near(result.credit("va-low-income-credit-election:nonrefundable"), credit, "Virginia low-income credit");
  near(result.tax("state-income"), 184 - credit, "Virginia state tax after low-income credit");
}

test(`${label} VA single low-income credit ends one dollar above the poverty guideline`, () => {
  assertVirginiaPovertyEdge(year, 15960, 184);
  assertVirginiaPovertyEdge(year, 15961, 0);
});

test(`${label} VA age deduction worksheet and the January 1 birthday`, () => {
  const { minimumAge, latestBirthDate, maximum, singlePhaseoutStart, additionalExemption } = references.VA.ageDeduction;
  const gap = golden.returns["VA January 1 birthday"];
  for (const [afagi, expected] of [
    [50000, 12000],
    [50001, 11999],
    [61999, 1],
    [62000, 0],
  ]) {
    assert.equal(Math.max(0, maximum - Math.max(0, afagi - singlePhaseoutStart)), expected);
  }
  const input = household("US-VA", { wages: [gap.wages] });
  const atAge = (age: number) => ({
    ...input,
    filingUnit: { ...input.filingUnit, adults: [{ ...input.filingUnit.adults[0], age }] },
  });
  // Omission keeps the ordinary December 31 calendar age.
  const result = complete(parseScenario(atAge(gap.ageAtYearEnd)));
  assert.equal(result.income.stateReturn.bases[0].taxableIncome, gap.laterBirthday.taxable);
  assert.deepEqual(scheduleAmounts(result, "VA"), [gap.laterBirthday.state]);
  assert.deepEqual(scheduleAmounts(complete(parseScenario(atAge(minimumAge))), "VA"), [gap.return.state]);
  const january = atAge(gap.ageAtYearEnd);
  const birthday = filedSeniorState(
    parseScenario({
      ...january,
      filingUnit: { ...january.filingUnit, adults: [{ ...january.filingUnit.adults[0], januaryFirstBirthday: true }] },
    }),
    gap.wages,
  );
  assert.equal(birthday.base.taxableIncome, gap.return.taxable);
  assert.equal(birthday.schedule.taxBeforeCredits, gap.return.state);
  assert.equal(gap.birthDate, latestBirthDate);
  const ageDeduction = Math.max(0, maximum - Math.max(0, gap.wages - singlePhaseoutStart));
  const taxable =
    gap.wages -
    references.VA.standardDeductions.single -
    references.VA.personalExemption -
    additionalExemption -
    ageDeduction;
  assert.equal(taxable, gap.return.taxable);
  assert.equal(roundedVirginiaTax(taxable), gap.return.state);
});

test(`${label} VA Schedule A line 5a whole-dollar rounding`, () => {
  const gap = golden.returns["VA Schedule A line 5a"];
  const result = complete(
    household("US-VA", {
      wages: [gap.wages],
      tenure: "owner",
      entries: { annualMortgageInterest: gap.interest },
      overrides: { annualPropertyBill: gap.property },
    }),
  );
  const base = result.income.stateReturn.bases[0];
  assert.equal(base.election, "itemized");
  near(result.income.federal.additionalLines.saltCap, gap.federalSaltCap, "federal SALT cap");
  near(
    base.returnLines.itemizedBeforeLimitation,
    gap.interest + gap.property + Math.round(gap.federalSaltCap),
    "whole-dollar worksheet total",
  );
  assert.equal(base.returnLines.itemizedReductionRatio, gap.return.ratio);
  assert.equal(base.deduction, gap.return.deduction);
  assert.equal(base.taxableIncome, gap.return.taxable);
  assert.deepEqual(scheduleAmounts(result, "VA"), [gap.return.state]);

  const line5a = Math.round(gap.federalSaltCap);
  const worksheetTotal = gap.interest + gap.property + line5a;
  const limit = references.VA.itemizedLimitation;
  const reduction = Math.round(
    Math.min(
      ((gap.wages - limit.singleThreshold) * limit.ratePercent) / 100,
      (worksheetTotal * limit.maximumPercent) / 100,
    ),
  );
  assert.equal(reduction, gap.worksheetLimitation);
  const ratio = Number((reduction / worksheetTotal).toFixed(limit.ratioDecimals));
  assert.equal(ratio, gap.return.ratio);
  const incomeTaxRemoval = line5a - Math.round(line5a * ratio);
  const deduction = worksheetTotal - reduction - incomeTaxRemoval;
  assert.equal(deduction, gap.return.deduction);
  const taxable = gap.wages - deduction - references.VA.personalExemption;
  assert.equal(taxable, gap.return.taxable);
  assert.equal(roundedVirginiaTax(taxable), gap.return.state);
});

test(`${label} WV full table on both sides of each bracket threshold`, () => {
  for (const [threshold, lower, upper] of [
    [10000, 210, 212],
    [25000, 631, 633],
    [40000, 1106, 1108],
    [60000, 1949, 1952],
  ]) {
    for (const [taxable, tax] of [
      [threshold - 1, lower],
      [threshold, upper],
    ]) {
      const result = complete(household("US-WV", { wages: [taxable + 2000] }));
      assert.equal(result.income.stateReturn.bases[0].taxableIncome, taxable);
      assert.deepEqual(scheduleAmounts(result, "WV"), [tax], `WV taxable income ${taxable}`);
    }
  }
});

// $80,000 wages and $18,000 mortgage interest. Federal single rows at $54,950 and $55,000 yield $6,807 and $6,818.
const saltEdges = {
  MD: { bill: 1953, stateTaxable: 56847, state: 2647, local: 2400, countyPercent: 3 },
  SC: { bill: 4009, stateTaxable: 75900, state: 2991, local: 0 },
  VA: { bill: 3975, stateTaxable: 57095, state: 3025, local: 0 },
  WV: { bill: 4224, stateTaxable: 78000, state: 2776, local: 0 },
} satisfies Record<Code, { bill: number; stateTaxable: number; state: number; local: number; countyPercent?: number }>;

function assertSaltEdge(code: Code, extraPropertyTax: number, data = year) {
  const expected = saltEdges[code];
  const input = household(`US-${code}`, {
    wages: [80000],
    tenure: "owner",
    entries: { annualMortgageInterest: 18000 },
    overrides: {
      annualPropertyBill: expected.bill + extraPropertyTax,
      ...(code === "MD"
        ? { countyEffectivePercentOfGross: saltEdges.MD.countyPercent, cityEffectivePercentOfGross: 0 }
        : {}),
    },
  });
  const { bar, income, tax } = complete(input, data);
  assert.equal(
    bar.selectedElections.status === "complete" && bar.selectedElections.value.federal,
    "itemized-income-tax",
  );
  near(
    income.estimatedStateLocalIncomeTaxPaid.value,
    expected.state + expected.local,
    "rounded SALT income-tax payment",
  );
  assert.equal(income.federal.taxableIncome, 55000 - extraPropertyTax);
  assert.equal(income.federal.regularIncomeTax, extraPropertyTax ? 6807 : 6818);
  assert.equal(
    income.stateReturn.bases[0].taxableIncome,
    expected.stateTaxable - (code === "MD" || code === "VA" ? extraPropertyTax : 0),
  );
  near(tax("state-income"), expected.state, "state income tax");
}

for (const code of codes) {
  test(`${label} ${code} rounded SALT payment preserves the federal $55,000 row edge`, () => {
    assertSaltEdge(code, 0);
    assertSaltEdge(code, 1);
  });
}

// Published references, transcribed from the extracts and checked against the data, never the engine.
const scheduleRows = (code: Code, index = 0) => {
  const program = pilotPrograms(pilotColumn(code).incomeTax.schedule)[index];
  return (program.params.brackets as Field[])
    .map(pilotFields)
    .map(row => [pilotAmount(row.from), pilotAmount(row.rate)]);
};
const bracketRows = (code: Code) => scheduleRows(code);
const scheduleTax = (rows: number[][], income: number) =>
  rows.reduce(
    (tax, [from, rate], i) => tax + (Math.max(0, Math.min(income, rows[i + 1]?.[0] ?? Infinity) - from) * rate) / 100,
    0,
  );
const roundedVirginiaTax = (taxable: number) => Math.round(scheduleTax(references.VA.schedule, taxable));
const program = (code: Code, set: "base" | "credits" | "schedule", id: string) => {
  const found = pilotPrograms(pilotColumn(code).incomeTax[set]).find(p => p.id === id);
  assert.ok(found, `${code} ${id}`);
  return found.params;
};
const housingProgram = (code: Code, id: string) => {
  const found = pilotPrograms(pilotColumn(code).housingCredits).find(p => p.id === id);
  assert.ok(found, `${code} ${id}`);
  return found.params;
};
const byStatus = (value: unknown) =>
  Object.fromEntries(
    Object.entries(pilotFields(value as Field)).map(([status, amount]) => [status, pilotAmount(amount)]),
  );
const bands = (value: unknown, from: string, amount: string) =>
  (value as Field[]).map(pilotFields).map(row => [pilotAmount(row[from]), pilotAmount(row[amount])]);
// Each table row taxes its midpoint at the schedule and rounds half up; the first row is $0 (Maryland prints $0 for
// $0-$50 although its midpoint would round to $1).
const tableMismatches = (code: Code) => {
  const [first] = pilotPrograms(pilotColumn(code).incomeTax.schedule);
  const rows = (first.params["tax-table-rows"] as Field[]).map(pilotFields);
  const schedule = bracketRows(code);
  return rows.filter((row, index) => {
    const mid = (pilotAmount(row.from) + pilotAmount(row.below)) / 2;
    const tax = index === 0 ? 0 : Math.floor(scheduleTax(schedule, mid) + 0.5 + 1e-9);
    return tax !== pilotAmount(row.tax);
  }).length;
};

test("US 2026: South Atlantic batch 2 published top rates and transcribed schedules", () => {
  for (const code of ["MD", "SC", "VA", "WV"] as const) {
    const reference = references[code];
    for (const source of reference.sources) assert.ok(year.sources[source], `${code} ${source}`);
    assert.deepEqual(bracketRows(code), reference.schedule, code);
    assert.equal(Math.max(...reference.schedule.map(([, rate]) => rate)), reference.topWageRatePercent, code);
  }
  assert.deepEqual(scheduleRows("MD", 1), references.MD.jointSchedule);
  assert.equal(scheduleTax(references.MD.schedule, 500000), references.MD.scheduleBaseAt500000);
  assert.deepEqual(scheduleRows("WV", 1), references.WV.separateSchedule);
  assert.equal(scheduleTax(references.WV.schedule, 60000), references.WV.baseOver60000);
  assert.equal(scheduleTax(references.WV.separateSchedule, 30000), references.WV.separateBaseOver30000);
  // SC1040TT, MD and WV tables: every row is the schedule tax on the row midpoint, rounded half up.
  for (const code of ["MD", "SC", "WV"] as const) assert.equal(tableMismatches(code), 0, code);
  const sc = pilotPrograms(pilotColumn("SC").incomeTax.schedule)[0].params;
  assert.equal(pilotAmount(sc["upper-bracket-offset"]), references.SC.upperBracketOffset);
  // The offset form of the SC schedule equals the bracket form at every upper-rate income.
  for (const income of [30000, 64050, 100000])
    assert.ok(Math.abs(scheduleTax(references.SC.schedule, income) - (0.0521 * income - 966)) < 1e-9, `${income}`);
  for (const code of ["MD", "SC", "WV"] as const) {
    const params = pilotPrograms(pilotColumn(code).incomeTax.schedule)[0].params;
    assert.equal(pilotAmount(params["table-below"]), 100000, code);
  }
});

test("US 2026: Maryland deductions, exemptions, credits and renters' credit", () => {
  const reference = references.MD;
  const base = program("MD", "base", "md-resident-base");
  assert.equal(byStatus(base["standard-deduction"]).single, reference.standardDeductionSingle);
  const exemptions = pilotFields(base["exemption-bands"] as Field);
  for (const [group, table] of Object.entries(reference.exemptionBands))
    assert.deepEqual(bands(exemptions[group], "agi-above", "per-person"), table, group);
  assert.equal(pilotAmount(base["two-income-subtraction-cap"]), reference.twoIncomeSubtractionCap);
  assert.equal(pilotAmount(base["itemized-phaseout-rate"]), reference.itemizedPhaseout.ratePercent);
  assert.equal(byStatus(base["itemized-phaseout-threshold"]).single, reference.itemizedPhaseout.singleThreshold);
  const child = program("MD", "credits", "md-child-credit");
  assert.equal(pilotAmount(child["per-child"]), reference.childCredit.perChild);
  assert.equal(pilotAmount(child["income-phaseout-start"]), reference.childCredit.threshold);
  assert.equal(pilotAmount(child["phaseout-step"]), reference.childCredit.step);
  assert.equal(pilotAmount(child["reduction-per-step-per-child"]), reference.childCredit.reductionPerStep);
  assert.equal(pilotAmount(child["ordinary-age-under"]), reference.childCredit.ageUnder);
  const eitc = program("MD", "credits", "md-eitc-reconciliation");
  assert.equal(pilotAmount(eitc["nonrefundable-federal-percent"]), reference.eitc.nonrefundablePercent);
  assert.equal(pilotAmount(eitc["refundable-federal-percent"]), reference.eitc.refundablePercent);
  assert.equal(pilotAmount(eitc["unmarried-childless-percent"]), reference.eitc.childlessPercent);
  const renters = housingProgram("MD", "md-renters-credit");
  assert.equal(pilotAmount(renters["rent-property-tax-percent"]), reference.renters.rentPercent);
  assert.equal(pilotAmount(renters.maximum), reference.renters.maximum);
  assert.deepEqual(bands(renters["income-contribution-bands"], "from", "rate"), reference.renters.contributionBands);
  assert.equal(pilotAmount(renters["minimum-age"]), reference.renters.minimumAge);
  assert.equal(pilotAmount(renters["dependent-age-under"]), reference.renters.dependentAgeUnder);
  assert.equal(pilotAmount(renters["minimum-rental-months"]), reference.renters.minimumRentalMonths);
  assert.equal(pilotAmount(renters["eligibility-age-lookback"]), reference.renters.ageLookbackYears);
  assert.equal(pilotAmount(renters["minimum-credit"]), reference.renters.minimumCredit);
  const owners = housingProgram("MD", "md-homeowners-credit");
  assert.equal(pilotAmount(owners["minimum-credit"]), reference.ownersMinimumCredit);
  // Chart 2's published limits follow the supplement's intercept and increment.
  const first = pilotAmount(renters["income-first-person"]);
  const next = pilotAmount(renters["income-additional-person"]);
  for (const [persons, limit] of reference.renters.chart2) assert.equal(first + next * (persons - 1), limit);
  const [famli] = pilotPrograms(pilotColumn("MD").employeePayroll);
  assert.equal(pilotAmount(famli.params["annual-amount"]), reference.famliEmployeeAnnual);
});

test("US 2026: South Carolina SCIAD, dependent deductions and credits", () => {
  const reference = references.SC;
  const base = program("SC", "base", "sc-agi-sciad-base");
  assert.deepEqual(byStatus(base["sciad-maximum"]), reference.sciad.maximum);
  assert.deepEqual(byStatus(base["sciad-phaseout-start"]), reference.sciad.start);
  assert.deepEqual(byStatus(base["sciad-phaseout-end"]), reference.sciad.end);
  assert.equal(pilotAmount(base["sciad-rounding-increment"]), reference.sciad.roundingIncrement);
  assert.equal(pilotAmount(base["dependent-exemption"]), reference.dependentExemption);
  assert.equal(pilotAmount(base["additional-under-six-deduction"]), reference.underSixDeduction);
  assert.equal(pilotAmount(base["additional-dependent-age-exclusive"]), reference.underSixAgeExclusive);
  const earner = program("SC", "credits", "sc-two-wage-earner");
  assert.equal(pilotAmount(earner["lower-spouse-income-percent"]), reference.twoWageEarner.percent);
  assert.equal(pilotAmount(earner["lower-spouse-income-cap"]), reference.twoWageEarner.incomeCap);
  assert.equal(pilotAmount(earner["credit-cap"]), reference.twoWageEarner.creditCap);
  const eitc = program("SC", "credits", "sc-capped-eitc");
  assert.equal(pilotAmount(eitc["federal-credit-multiplier"]), reference.eitc.multiplier);
  assert.equal(pilotAmount(eitc["annual-cap"]), reference.eitc.cap);
});

test("US 2026: Virginia deductions, spouse tax adjustment example and itemized limitation", () => {
  const reference = references.VA;
  const base = program("VA", "base", "va-resident-base");
  assert.deepEqual(byStatus(base["standard-deduction"]), reference.standardDeductions);
  assert.equal(pilotAmount(base["per-person-exemption"]), reference.personalExemption);
  assert.deepEqual(byStatus(base["filing-threshold"]), reference.filingThresholds);
  assert.equal(pilotAmount(base["itemized-phaseout-rate"]), reference.itemizedLimitation.ratePercent);
  assert.equal(pilotAmount(base["itemized-phaseout-maximum-percent"]), reference.itemizedLimitation.maximumPercent);
  const thresholds = byStatus(base["itemized-phaseout-threshold"]);
  assert.equal(thresholds.single, reference.itemizedLimitation.singleThreshold);
  assert.equal(thresholds["married-filing-jointly"], reference.itemizedLimitation.jointThreshold);
  const salt = byStatus(base["sales-income-salt-cap"]);
  assert.equal(salt.single, reference.saltCap.single);
  assert.equal(salt["married-filing-separately"], reference.saltCap["married-filing-separately"]);
  const sta = program("VA", "credits", "va-spouse-tax-adjustment");
  assert.equal(pilotAmount(sta.maximum), reference.spouseTaxAdjustment.maximum);
  assert.equal(pilotAmount(sta["split-threshold"]), reference.spouseTaxAdjustment.splitThreshold);
  assert.equal(pilotAmount(sta["joint-threshold"]), reference.spouseTaxAdjustment.jointThreshold);
  // Form 760 line 17 example: $47,000 joint, $12,000 smaller share; worksheet lines 6-12.
  const { example } = reference.spouseTaxAdjustment;
  const tax = (income: number) => Math.round(scheduleTax(bracketRows("VA"), income));
  assert.equal(tax(example.jointTaxable), example.tax);
  const larger = example.jointTaxable - example.smaller;
  const half = example.jointTaxable / 2;
  assert.equal(example.tax - tax(Math.min(example.smaller, half)) - tax(Math.max(larger, half)), example.adjustment);
  const low = program("VA", "credits", "va-low-income-credit-election");
  assert.equal(pilotAmount(low["low-income-per-person"]), reference.lowIncomeCredit.perPerson);
  assert.equal(pilotAmount(low["federal-eitc-percent"]), reference.lowIncomeCredit.eitcPercent);
  assert.equal(pilotAmount(low["poverty-first-person"]), reference.lowIncomeCredit.firstPersonPoverty);
  assert.equal(pilotAmount(low["poverty-additional-person"]), reference.lowIncomeCredit.additionalPersonPoverty);
});

test("US 2026: West Virginia exemption, low-income exclusion, family tax credit and HEPTC", () => {
  const reference = references.WV;
  assert.equal(
    pilotAmount(program("WV", "base", "wv-resident-base")["per-person-exemption"]),
    reference.personalExemption,
  );
  const exclusion = program("WV", "base", "wv-low-income-earned-income-exclusion");
  const limits = byStatus(exclusion["agi-eligibility-maximum"]);
  const maxima = byStatus(exclusion["exclusion-maximum"]);
  for (const [status, amount] of Object.entries(reference.lowIncomeExclusion)) {
    assert.equal(limits[status], amount, status);
    assert.equal(maxima[status], amount, status);
  }
  const ftc = program("WV", "credits", "wv-family-tax-credit");
  assert.equal(pilotAmount(ftc["phaseout-step"]), reference.familyTaxCredit.step);
  assert.equal(pilotAmount(ftc["separate-phaseout-step"]), reference.familyTaxCredit.separateStep);
  assert.equal(pilotAmount(ftc["credit-step"]), reference.familyTaxCredit.creditStepPercent);
  assert.equal(pilotAmount(ftc["phaseout-end-above-poverty"]), reference.familyTaxCredit.endAbovePoverty);
  assert.equal(pilotAmount(ftc["separate-threshold-percent"]), reference.familyTaxCredit.separateThresholdPercent);
  const heptc = housingProgram("WV", "wv-homestead-excess-property-tax-credit");
  assert.equal(pilotAmount(heptc["income-contribution-percent"]), reference.heptc.incomePercent);
  assert.equal(pilotAmount(heptc.maximum), reference.heptc.maximum);
  assert.equal(pilotAmount(heptc["poverty-eligibility-multiplier"]), reference.heptc.povertyMultiplier);
  assert.equal(pilotAmount(heptc["minimum-refund"]), reference.heptc.minimumRefund);
});

test("US 2026: South Atlantic batch 2 default-input references match the columns", () => {
  for (const code of ["MD", "SC", "VA", "WV"] as const) {
    const reference = references[code].defaults;
    const column = pilotColumn(code);
    assert.equal(pilotAmount(column.sales.combinedRate), reference.combinedSalesPercent, code);
    if (code !== "MD") {
      const { combinedRate, stateRate, weightedLocalRate } = column.sales;
      assert.ok(combinedRate.status === "available");
      assert.equal(combinedRate.evidence.estimated, true, code);
      assert.equal(combinedRate.evidence.basis, "derived", code);
      assert.ok(combinedRate.evidence.derivation, code);
      near(
        combinedRate.value,
        pilotAmount(stateRate) + pilotAmount(weightedLocalRate),
        `${code} combined sales default`,
      );
    }
    assert.equal(pilotAmount(column.housing.medianOwnerValue), reference.medianOwnerValue, code);
    assert.equal(pilotAmount(column.housing.aggregateOwnerTaxes), reference.aggregateOwnerTaxes, code);
    assert.equal(pilotAmount(column.housing.aggregateOwnerValue), reference.aggregateOwnerValue, code);
    assert.equal(pilotAmount(column.housing.monthlyGrossRent), reference.monthlyGrossRent, code);
    assert.ok(column.driving.gasoline.status === "available");
    assert.deepEqual(
      column.driving.gasoline.periods.map(period => pilotAmount(period.rate)),
      reference.gasolinePerGallon,
      code,
    );
  }
});

function withColumnMutation(code: Code, mutate: (column: JurisdictionData) => void) {
  const original = pilotColumn(code);
  const changed = structuredClone(original);
  mutate(changed);
  return {
    ...year,
    jurisdictions: year.jurisdictions.map(column => (column.jurisdiction === original.jurisdiction ? changed : column)),
  };
}

function setAmount(parameter: Field, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function changeTableAmount(column: JurisdictionData, from: number, tax: number) {
  const [schedule] = pilotPrograms(column.incomeTax.schedule);
  const rows = (schedule.params["tax-table-rows"] as Field[]).map(pilotFields);
  const row = rows.find(fields => pilotAmount(fields.from) === from);
  assert.ok(row, `table row starts at ${from}`);
  setAmount(row.tax, tax);
}

const scheduleMutations: Record<Code, (column: JurisdictionData) => void> = {
  MD: column => changeTableAmount(column, 56800, 2648),
  SC: column => changeTableAmount(column, 75900, 2992),
  VA: column => {
    const [schedule] = pilotPrograms(column.incomeTax.schedule);
    const top = (schedule.params.brackets as Field[]).map(pilotFields).at(-1);
    assert.ok(top);
    setAmount(top.rate, 5.76);
  },
  WV: column => changeTableAmount(column, 78000, 2777),
};

for (const code of codes) {
  test(`${label} ${code} schedule mutation fails the rounded SALT payment check`, () => {
    const data = withColumnMutation(code, scheduleMutations[code]);
    assert.throws(() => assertSaltEdge(code, 0, data), /rounded SALT income-tax payment/);
  });
}

test(`${label} MD county default mutation fails the county-income check`, () => {
  const wages = 56600;
  const data = withColumnMutation("MD", column => {
    assert.ok(column.localIncome.status === "available");
    setAmount(column.localIncome.countyEffectivePercentOfGross, 2.5);
  });
  const input = household("US-MD", { wages: [wages] });
  const result = complete(input, data);
  const expected = mdLocalNumerators[50000][0] / 6265347;
  near(result.tax("county-income"), expected, "county independent of benchmark");
  const column = data.jurisdictions.find(j => j.jurisdiction === "US-MD");
  assert.ok(column?.localIncome.status === "available");
  // The published benchmark is still checked separately against the collector packet.
  const benchmark = pilotAmount(column.localIncome.countyEffectivePercentOfGross);
  assert.throws(
    () => near(benchmark, references.MD.localEffectivePercentOfGross.county, "county default"),
    /county default/,
  );
  const area = column.localIncome.population?.areas.find(a => a.id === "md-003");
  assert.ok(area?.residents.status === "available");
  area.residents.value = 0;
  assert.throws(() => near(complete(input, data).tax("county-income"), expected, "county weight"), /county weight/);
});

test(`${label} SC SCIAD mutation fails the whole-dollar phaseout check`, () => {
  const data = withColumnMutation("SC", column => {
    const [base] = pilotPrograms(column.incomeTax.base);
    setAmount(base.params["sciad-rounding-increment"], 20);
  });
  const result = complete(household("US-SC", { wages: [40037] }), data);
  assert.throws(
    () => near(result.income.stateReturn.bases[0].taxableIncome, 25047, "SC taxable income"),
    /SC taxable income/,
  );
});

test(`${label} VA poverty mutation fails the low-income credit check`, () => {
  const data = withColumnMutation("VA", column => {
    const credit = pilotPrograms(column.incomeTax.credits).find(item => item.id === "va-low-income-credit-election");
    assert.ok(credit);
    setAmount(credit.params["poverty-first-person"], 15959);
  });
  assert.throws(() => assertVirginiaPovertyEdge(data, 15960, 184), /Virginia low-income credit/);
});

test(`${label} WV HEPTC-1 floor mutation fails the minimum refund check`, () => {
  const data = withColumnMutation("WV", column => {
    const credit = pilotPrograms(column.housingCredits).find(
      item => item.id === "wv-homestead-excess-property-tax-credit",
    );
    assert.ok(credit);
    setAmount(credit.params["minimum-refund"], 11);
  });
  const input = household("US-WV", { wages: [12000], tenure: "owner", overrides: { annualPropertyBill: 490 } });
  const result = complete(input, data);
  assert.throws(() => near(result.tax("state-income"), -10, "WV HEPTC refund"), /WV HEPTC refund/);
});
