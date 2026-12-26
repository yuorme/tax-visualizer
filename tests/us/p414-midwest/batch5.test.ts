import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { deriveDriving } from "../../../scripts/us/derive/driving.ts";
import { deriveHousing } from "../../../scripts/us/derive/housing.ts";
import { deriveIrsSpending } from "../../../scripts/us/derive/irs-spending.ts";
import { readPinned } from "../../../scripts/us/derive/shared.ts";
import { scheduleInput } from "../../../scripts/us/test-fixtures/schedule-input.ts";
import type { StateFilingStatus } from "../../../src/us/contracts/values.ts";
import type { JurisdictionData, Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-mw/reference-values.json" with { type: "json" };
import { input as creditInput } from "../p6c-mw/helpers.ts";
import households from "../p8b/households.json" with { type: "json" };
import golden from "./golden-batch5.json" with { type: "json" };
import imports from "./imports-batch5.json" with { type: "json" };
import { child, complete, household, moved, near, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const home = "US-OH";
const loadedOhio = year.jurisdictions.find(column => column.jurisdiction === home);
assert.ok(loadedOhio);
const ohio = loadedOhio;
const ref = references.OH;
const joint = "married-filing-jointly";
const localOverrides = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };

function onlyOhio(data: JurisdictionData) {
  return { ...year, jurisdictions: [data] };
}

function program(set: ProgramSet, id: string) {
  const found = pilotPrograms(set).find(entry => entry.id === id);
  assert.ok(found, id);
  return found;
}

function result(options: Parameters<typeof household>[1], data = ohio) {
  return complete(
    household(home, {
      ...options,
      overrides: {
        countyEffectivePercentOfGross: options.overrides?.ohSchoolDistrict ? undefined : 0,
        cityEffectivePercentOfGross: options.overrides?.ohMunicipalRatePercent === undefined ? 0 : undefined,
        ...options.overrides,
      },
    }),
    onlyOhio(data),
  );
}

function schedule(taxableIncome: number, filingStatus: StateFilingStatus, data = ohio) {
  const evaluation = calculateStateSchedule(
    scheduleInput(
      { id: "oh-it1040", jurisdiction: home, taxableIncome, filingStatus, calculation: "IT 1040 line 8a" },
      data,
    ),
  );
  assert.equal(evaluation.status, "complete", JSON.stringify(evaluation));
  return evaluation.value.scheduleTax;
}

test("Ohio makes exactly the documented changes to the pinned collector imports", () => {
  assert.equal(imports.commit, "efff0289f6e0ef995427ae7349f2783f4ba0cbca");
  assert.deepEqual(imports.jurisdictions, ["OH"]);
  assert.equal(imports.files.length, 25);
  assert.equal(new Set(imports.files.map(file => file.path)).size, imports.files.length);
  const changed: string[] = [];
  for (const file of imports.files) {
    const actual = createHash("sha256")
      .update(fs.readFileSync(path.join(root, file.path)))
      .digest("hex");
    if ("productionSha256" in file) {
      assert.ok(typeof file.change === "string", file.path);
      assert.match(file.change, /^Production review:/, file.path);
      assert.equal(actual, file.productionSha256, file.path);
      assert.notEqual(file.productionSha256, file.sha256, file.path);
    } else {
      assert.equal(actual, file.sha256, file.path);
    }
    if (actual !== file.sha256) changed.push(file.path);
  }
  assert.deepEqual(changed, ["data/us/2026/midwest/OH.yaml"]);
});

test("Ohio collector packets reproduce housing, driving and IRS spending", () => {
  const packet = (kind: string) => readPinned(path.join(root, "tests/us/p4-mw/inputs", `OH-${kind}.json`));
  const { gasoline: _gasoline, ...driving } = ohio.driving;
  assert.deepEqual(deriveHousing(packet("housing")).housing, ohio.housing);
  assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
  assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, ohio.sales.spending);
});

for (const [id, expected] of Object.entries(golden.OH)) {
  test(`Ohio production P8b household ${id} with zero local taxes entered`, () => {
    const scenario = moved(id, home);
    scenario.filingUnit.ohPriorLumpSumRetirementCredit = false;
    assert.equal(scenario.homeOverrides, undefined);
    const { bar, income } = complete(
      { ...scenario, homeOverrides: { home, year: 2026, ...localOverrides } },
      onlyOhio(ohio),
    );
    assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
    near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "Schedule A payment");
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
    assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(expected.lines).sort());
    for (const line of bar.tax.lines)
      near(line.amount, expected.lines[line.id as keyof typeof expected.lines], line.id);
    near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
    near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
    assert.equal(bar.healthCost.status, "complete");
    assert.equal(
      bar.healthCost.value.annualEmployeePremium,
      households.find(household => household.id === id)?.annualHealthPremium,
    );
  });
}

function scheduleProbes(data = ohio) {
  const p = program(data.incomeTax.schedule, "oh-schedule");
  assert.ok(p.evidence.sources.includes(ref.source));
  for (const status of ["single", "head-of-household", joint, "married-filing-separately"] as const) {
    for (const [taxable, expected] of [
      [26049, 0],
      [26050, 0],
      [26051, 332],
      [26249, 337],
      [26250, 338],
      [26251, 338],
      [ref.publishedMitchellExample.taxable, ref.publishedMitchellExample.tax],
      [99999, 2366],
      [ref.scheduleCalculation.taxable, ref.scheduleCalculation.tax],
      [100001, 2366],
      [200000, 5116],
    ])
      assert.equal(schedule(taxable, status, data), expected, "IT 1040 schedule");
  }
  const bracket = p.params.brackets;
  assert.ok(Array.isArray(bracket) && bracket.length === 1);
  const fields = pilotFields(bracket[0]);
  assert.equal(pilotAmount(fields.rate) * 100, ref.topWageRatePercent);
  assert.equal(pilotAmount(fields.from), ref.zeroThrough);
  assert.equal(pilotAmount(fields["base-tax"]), ref.baseTax);
}

test("Ohio enacted 2026 schedule preserves the zero-band jump and rounds the filed amount", () => scheduleProbes());

function exemptionProbes(data = ohio) {
  for (const [through, amount] of ref.exemptionTiers) {
    for (const delta of [-1, 0, 1]) {
      const magi = through + delta;
      const expected = delta <= 0 ? amount : (ref.exemptionTiers.find(([upper]) => magi <= upper)?.[1] ?? 0);
      assert.equal(
        result({ status: joint, wages: [magi - 1000, 1000], dependents: [child(8)] }, data).income.stateReturn.bases[0]
          .exemptions,
        expected * 3,
        "IT 1040 MAGI exemption",
      );
    }
  }
  // $41,000 federal AGI minus $1,000 deductible medical ($4,075 paid less $3,075 floor) reaches the first tier.
  const ordinaryMedical = household(home, {
    wages: [41000],
    entries: { annualUnreimbursedMedical: 4075 },
    overrides: localOverrides,
  });
  ordinaryMedical.filingUnit.ohMedicalPremiums = {
    withoutMedicareOrEmployerPlan: 0,
    longTermCare: 0,
    includedInOtherMedical: 0,
  };
  const [medicalBase] = complete(ordinaryMedical, onlyOhio(data)).income.stateReturn.bases;
  assert.deepEqual(
    [medicalBase.adjustedGrossIncome, medicalBase.exemptions],
    [40000, 2400],
    "Ohio MAGI after medical deduction",
  );
  for (const [wages, expected] of [
    [32399, 20],
    [32400, 0],
    [32401, 0],
  ]) {
    assert.equal(result({ wages: [wages] }, data).credit("oh-exemption-credit"), expected, "exemption credit cutoff");
  }
}

test("Ohio personal exemptions use Ohio MAGI and the exemption credit uses MAGI less exemptions", () => {
  exemptionProbes();
  const evidence = program(ohio.incomeTax.base, "oh-base").evidence;
  assert.ok(evidence.sources.includes(ref.exemptionSource));
  assert.ok(evidence.sources.includes("p4-mw-oh-book"));
  assert.equal(evidence.basis, "published");
  assert.equal(evidence.estimated, false);
});

function firstJointTier(data = ohio) {
  // The 20% tier lies inside the state zero band. A supplied $1,000 pre-credit liability isolates the credit stage.
  const calculate = createStateCreditCalculator({ federalData: year.federal });
  for (const [taxableIncome, expected] of [
    [24999, 192],
    [25000, 192],
    [25001, 144],
  ]) {
    const fixture = creditInput({
      id: "oh-first-joint-tier",
      jurisdiction: home,
      status: joint,
      wages: [20000, taxableIncome + 4800 - 20000],
      income: taxableIncome + 4800,
      exemptions: 4800,
      taxableIncome,
      tax: 1000,
      expected: {},
      net: 0,
    });
    fixture.filingUnit.ohPriorLumpSumRetirementCredit = false;
    const calculated = calculate({ ...fixture, data });
    assert.equal(calculated.status, "complete", JSON.stringify(calculated));
    assert.equal(calculated.value.returnLines["credit:oh-joint-credit:applied"], expected, "joint first tier");
  }
}

function jointProbes(data = ohio) {
  for (const [wages, spouse, expected] of [
    [33000, 499, 0],
    [33000, 500, 53],
    [33000, 501, 53],
    [54299, 1000, 149],
    [54300, 1000, 149],
    [54301, 1000, 99],
    [79299, 1000, 168],
    [79300, 1000, 168],
    [79301, 1000, 84],
    [490122, 1000, 649],
    [490123, 1000, 650],
    [490200, 1000, 650],
    [499999, 1000, 650],
    [500000, 1000, 0],
    [500001, 1000, 0],
  ]) {
    const value = result({ status: joint, wages: [wages - spouse, spouse] }, data);
    assert.equal(value.credit("oh-joint-credit"), expected, "IT 1040 joint filing credit");
  }
}

test("Ohio joint credit checks each spouse, MAGI less exemptions, the credit cap and the MAGI cutoff", () => {
  firstJointTier();
  jointProbes();
  const p = program(ohio.incomeTax.credits, "oh-joint-credit");
  assert.ok(p.evidence.sources.includes(ref.jointCreditSource));
  const tiers = p.params.tiers;
  assert.ok(Array.isArray(tiers));
  assert.deepEqual(
    tiers.map(tier => pilotAmount(pilotFields(tier).rate)),
    ref.jointTiers.map(([, rate]) => rate),
  );
});

function eitcProbes(data = ohio) {
  for (const [wages, federalEitc, entitlement, exemption, jointCredit, applied, net] of [
    [34000, 3969, 1191, 60, 44, 249, 0],
    [50000, 1412, 424, 0, 122, 424, 267],
  ]) {
    const value = result({ status: joint, wages: [wages - 1000, 1000], dependents: [child(8)] }, data);
    assert.equal(value.income.federal.earnedIncomeCredit, federalEitc);
    assert.equal(value.credit("oh-exemption-credit"), exemption);
    assert.equal(value.credit("oh-joint-credit"), jointCredit);
    assert.equal(value.line("credit:oh-eitc:entitlement"), entitlement, "Ohio EITC share");
    assert.equal(value.credit("oh-eitc"), applied, "Ohio EITC liability cap");
    assert.equal(value.tax("state-income"), net);
    const state = value.income.stateTaxes[0];
    assert.equal(state.nonrefundableCredits.find(credit => credit.programId === "oh-eitc")?.amount, applied);
    assert.ok(!state.refundableCredits.some(credit => credit.programId === "oh-eitc"));
  }
}

test("Ohio EITC is 30% of the federal credit and applies after exemption and joint filing credits", () => {
  eitcProbes();
  const p = program(ohio.incomeTax.credits, "oh-eitc");
  assert.ok(p.evidence.sources.includes(ref.eitcSource));
  assert.equal(pilotAmount(p.params.rate), ref.eitcShare);
});

test("Ohio senior and retirement credit parameters match section 5747.055 and its boundaries", () => {
  const senior = program(ohio.incomeTax.credits, "oh-senior");
  const retirement = program(ohio.incomeTax.credits, "oh-retirement");
  for (const p of [senior, retirement]) {
    assert.ok(p.evidence.sources.includes(ref.retirementSource));
    assert.equal(p.params["not-yet-modelled"], undefined);
    assert.equal(p.params.refundable, false);
    assert.equal(
      pilotAmount(p.params["income-less-exemptions-through-exclusive"]),
      ref.retirementAndSeniorMagiLessExemptionsBelow,
    );
  }
  assert.equal(pilotAmount(senior.params["minimum-age"]), ref.seniorAge);
  assert.equal(pilotAmount(senior.params.amount), ref.seniorCredit);
  const limits = retirement.params["retirement-income-through"];
  const amounts = retirement.params.amounts;
  assert.ok(Array.isArray(limits) && Array.isArray(amounts));
  const through = limits.map(pilotAmount);
  assert.deepEqual(through, ref.retirementIncomeThrough);
  assert.deepEqual(amounts.map(pilotAmount), ref.retirementCredits);
  const calculate = createStateCreditCalculator({ federalData: year.federal });
  const fixture = creditInput({
    id: "oh-annual-credits",
    jurisdiction: home,
    income: 101899,
    exemptions: 1900,
    taxableIncome: 99999,
    tax: 2300,
    expected: {},
    net: 0,
  });
  fixture.data = ohio;
  fixture.filingUnit.ohPriorLumpSumRetirementCredit = false;
  fixture.filingUnit.ohPriorLumpSumDistributionCredit = false;
  const award = (id: string) => {
    const result = calculate(fixture);
    assert.equal(result.status, "complete", JSON.stringify(result));
    return result.value.returnLines[`credit:${id}:applied`];
  };
  const creditAt = (income: number) => {
    Object.assign(fixture.filingUnit.adults[0], { annualQualifyingPension: income, ohRetirementIncome: income });
    return award("oh-retirement");
  };
  for (const [i, limit] of through.entries()) {
    assert.equal(creditAt(limit - 1), ref.retirementCredits[i]);
    assert.equal(creditAt(limit), ref.retirementCredits[i]);
    assert.equal(creditAt(limit + 1), ref.retirementCredits[i + 1]);
  }
  for (const [age, magiLessExemptions, expected] of [
    [64, 99999, 0],
    [65, 99999, 50],
    [66, 99999, 50],
    [65, 100000, 0],
    [65, 100001, 0],
  ]) {
    fixture.filingUnit.adults[0].age = age;
    fixture.base.adjustedGrossIncome = magiLessExemptions + fixture.base.exemptions;
    assert.equal(award("oh-senior"), expected);
  }
});

test("Ohio verifies both 2026 district rates used in the shared Schedule A test", () => {
  const { source, arcadia, athens } = ref.sditDistricts;
  const extract = fs.readFileSync(path.join(root, "docs/verification/2026/sources", `${source}.txt`), "utf8");
  const csvRows = extract
    .split("\n")
    .filter(line => /^\d{8},/.test(line))
    .map(line => line.split(","));
  for (const district of [arcadia, athens]) {
    const entry = csvRows.find(
      ([from, through, , id]) => id === district.id && from <= "20260101" && through >= "20261231",
    );
    assert.ok(entry, district.id);
    assert.ok(entry[4].endsWith(`(${district.type})`), district.id);
    assert.equal(Number(entry[5]), district.rate, district.id);
  }
});

test("Ohio's $100 dependent-care worksheet entitlement applies $0 when there is no liability", () => {
  const { params } = program(ohio.incomeTax.credits, "oh-dependent-care");
  const magi = 25000;
  const state = result({ wages: [magi], dependents: [child(4)] }).income.stateTaxes[0];
  assert.ok(magi >= pilotAmount(params["full-rate-income-through-exclusive"]));
  assert.ok(magi < pilotAmount(params["income-through-exclusive"]));
  assert.equal(params.refundable, false);
  const entitlement = 400 * pilotAmount(params["middle-income-federal-allowed-rate"]);
  assert.equal(entitlement, 100);
  assert.equal(state.taxBeforeCredits, 0);
  assert.equal(Math.min(entitlement, state.taxBeforeCredits), 0);
});

test("Ohio prices local defaults, assumes no past election and verifies both published SD 100 bases", () => {
  assert.equal(ohio.localIncome.status, "missing");
  assert.match(ohio.localIncome.reason, /#420/);
  const totals: (string | undefined)[] = [];
  for (const id of Object.keys(golden.OH)) {
    const [bar] = calculateHousehold(moved(id, home), onlyOhio(ohio)).results;
    assert.equal(bar.tax.eligibleForRanking, true);
    assert.equal(bar.incomeTax.status, "complete");
    // Worked by hand with an explicit No in docs/verification/2026/us/p1050-ohio-local.md.
    totals.push(bar.tax.netYearlyTax?.toFixed(2));
  }
  assert.deepEqual(totals, ["28881.58", "16813.02"]);
  const traditional = ref.sditTraditionalPublishedExample;
  assert.equal(Math.round(traditional.magiLessExemptions * traditional.residency), traditional.base);
  const earned = ref.sditEarnedPublishedExample;
  const compensation = earned.wages + Math.round(earned.annualNetSelfEmployment * earned.residency);
  const residentMagi = compensation - Math.round(earned.annualAdjustment * earned.residency);
  assert.equal(Math.min(compensation, residentMagi), earned.base);
});

function saltProbes(data = ohio) {
  // Enter the statutory rates directly. The federal row depends on both filed local returns.
  const wages = 100003;
  const municipalTax = Math.round(wages * 0.015);
  assert.equal(municipalTax, 1500);
  for (const [method, base, districtTax, mortgageAtEdge] of [
    ["traditional", 98103, 981, 18209],
    ["earned", 100003, 1000, 18190],
  ] as const) {
    assert.equal(Math.round(base * 0.01), districtTax);
    for (const [additionalInterest, federalTax] of [
      [0, 11218],
      [1, 11207],
    ]) {
      const value = result(
        {
          wages: [wages],
          tenure: "owner",
          entries: { homeValue: 400000, annualMortgageInterest: mortgageAtEdge + additionalInterest },
          overrides: {
            annualPropertyBill: 2000,
            ohSchoolDistrict: { base: method, ratePercent: 1 },
            ohMunicipalRatePercent: 1.5,
            ohMunicipalBase: { kind: "qualifying-wages" },
          },
        },
        data,
      );
      assert.equal(value.tax("state-income"), 2313, "filed Ohio state payment");
      assert.equal(value.tax("county-income"), districtTax);
      assert.equal(value.tax("city-income"), municipalTax);
      assert.equal(
        value.income.estimatedStateLocalIncomeTaxPaid.value,
        2313 + districtTax + municipalTax,
        "Schedule A line 5a",
      );
      assert.equal(value.income.federal.allowedSalt, 4313 + districtTax + municipalTax);
      assert.equal(value.income.federal.taxableIncome, 75000 - additionalInterest);
      assert.equal(value.income.federal.regularIncomeTax, federalTax);
    }
  }
}

test("Ohio whole-dollar state, district and municipal payments preserve both federal table rows", () => saltProbes());

function consumptionProbes(data = ohio) {
  const { sales, gasoline } = ref;
  const value = result(
    { wages: [100000], entries: { annualTaxableSpending: 10000, annualMiles: 10000, litresPer100Km: 8 } },
    data,
  );
  assert.equal(data.sales.stateRate.status, "available");
  assert.equal(data.sales.stateRate.value, sales.statePercent);
  assert.equal(data.sales.weightedLocalRate.status, "available");
  assert.equal(data.sales.weightedLocalRate.value, sales.januaryWeightedLocalPercent);
  near(value.tax("sales"), 100 * sales.januaryWeightedCombinedPercent, "Ohio weighted sales tax");
  assert.equal(value.bar.tax.lines.find(line => line.id === "sales")?.status, "estimated");
  near(value.tax("state-gasoline"), 99.02368028610813, "Ohio gasoline tax");
  assert.equal(value.bar.tax.lines.find(line => line.id === "state-gasoline")?.status, "calculated");
  assert.equal(data.driving.gasoline.status, "available");
  assert.equal(data.driving.gasoline.salesTaxExcluded, true);
  assert.deepEqual(
    data.driving.gasoline.periods.map(({ effective, rate }) => [effective.from, effective.through, pilotAmount(rate)]),
    [gasoline.ordinary, gasoline.holiday],
  );
}

test("Ohio weighted sales is estimated, the Hamilton override is 7.80%, and both fuel periods apply", () => {
  consumptionProbes();
  const sales = result({
    wages: [100000],
    entries: { annualTaxableSpending: 10000 },
    overrides: { combinedSalesPercent: ref.sales.hamiltonQ4CombinedPercent },
  });
  near(sales.tax("sales"), 780, "Hamilton County sales");
  assert.equal(sales.bar.tax.lines.find(line => line.id === "sales")?.status, "calculated");
});

function setAmount(parameter: Parameter | undefined, value: number) {
  assert.ok(parameter && typeof parameter === "object" && "status" in parameter && parameter.status === "available");
  parameter.value = value;
}

function row(parameter: Parameter | undefined, index: number) {
  assert.ok(Array.isArray(parameter));
  return pilotFields(parameter[index]);
}

const mutations: {
  name: string;
  mutate: (data: JurisdictionData) => void;
  probe: (data: JurisdictionData) => void;
  failure: RegExp;
}[] = [];
function mutation(
  name: string,
  mutate: (data: JurisdictionData) => void,
  probe: (data: JurisdictionData) => void,
  failure: RegExp,
) {
  mutations.push({ name, mutate, probe, failure });
}
const scheduleParams = (data: JurisdictionData) => program(data.incomeTax.schedule, "oh-schedule").params;
const baseParams = (data: JurisdictionData) => program(data.incomeTax.base, "oh-base").params;
const creditParams = (data: JurisdictionData, id: string) => program(data.incomeTax.credits, id).params;
mutation(
  "zero-band tax",
  data => setAmount(row(scheduleParams(data)["tax-table-rows"], 0).tax, 1),
  scheduleProbes,
  /IT 1040 schedule/,
);
mutation(
  "schedule base tax",
  data => setAmount(row(scheduleParams(data).brackets, 0)["base-tax"], 342),
  scheduleProbes,
  /IT 1040 schedule/,
);
mutation(
  "schedule rate",
  data => setAmount(row(scheduleParams(data).brackets, 0).rate, 0.03),
  scheduleProbes,
  /IT 1040 schedule/,
);
mutation(
  "state return rounding",
  data => {
    const p = program(data.incomeTax.schedule, "oh-schedule");
    p.program = "zero-band-with-base-tax";
    const band = row(p.params["tax-table-rows"], 0);
    const bracket = row(p.params.brackets, 0);
    p.params = { "zero-through": band.through, "base-tax": bracket["base-tax"], "excess-rate": bracket.rate };
  },
  saltProbes,
  /filed Ohio state payment/,
);
for (const [i, amount] of [
  [0, 2350],
  [1, 2100],
  [2, 1850],
]) {
  mutation(
    `exemption amount ${i + 1}`,
    data => setAmount(row(baseParams(data)["exemption-tiers"], i)["per-person"], amount),
    exemptionProbes,
    /IT 1040 MAGI exemption/,
  );
}
mutation(
  "exemption credit cutoff",
  data => setAmount(creditParams(data, "oh-exemption-credit")["taxable-income-below"], 30001),
  exemptionProbes,
  /exemption credit cutoff/,
);
mutation(
  "joint lesser earner",
  data => setAmount(creditParams(data, "oh-joint-credit")["minimum-earned-income-each"], 501),
  jointProbes,
  /joint filing credit/,
);
mutation(
  "joint cap",
  data => setAmount(creditParams(data, "oh-joint-credit").cap, 651),
  jointProbes,
  /joint filing credit/,
);
mutation(
  "joint MAGI cutoff",
  data => setAmount(creditParams(data, "oh-joint-credit")["magi-below"], 500001),
  jointProbes,
  /joint filing credit/,
);
for (const [i, rate] of [
  [0, 0.25],
  [1, 0.16],
  [2, 0.11],
  [3, 0.06],
]) {
  mutation(
    `joint tier ${i + 1} rate`,
    data => setAmount(row(creditParams(data, "oh-joint-credit").tiers, i).rate, rate),
    i === 0 ? firstJointTier : jointProbes,
    i === 0 ? /joint first tier/ : /joint filing credit/,
  );
}
mutation("EITC share", data => setAmount(creditParams(data, "oh-eitc").rate, 0.31), eitcProbes, /Ohio EITC share/);
mutation(
  "weighted sales tax",
  data => setAmount(data.sales.combinedRate, 7.3),
  consumptionProbes,
  /Ohio weighted sales tax/,
);
for (const [i, rate] of [
  [0, 0.38],
  [1, 0.001],
]) {
  mutation(
    `gasoline rate period ${i + 1}`,
    data => {
      assert.equal(data.driving.gasoline.status, "available");
      setAmount(data.driving.gasoline.periods[i].rate, rate);
    },
    consumptionProbes,
    /Ohio gasoline tax/,
  );
}

for (const { name, mutate, probe, failure } of mutations) {
  test(`Ohio isolated data change fails a behavior assertion for ${name}`, () => {
    const data = structuredClone(ohio);
    mutate(data);
    assert.throws(() => probe(data), { name: "AssertionError", message: failure });
  });
}
