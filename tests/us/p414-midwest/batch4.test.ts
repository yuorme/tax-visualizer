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
import { parseScenario } from "../../../src/us/contracts/household.ts";
import type { StateFilingStatus } from "../../../src/us/contracts/values.ts";
import type { JurisdictionData, Parameter, ProgramSet } from "../../../src/us/data/schema.ts";
import { minnesotaHomesteadRefund } from "../../../src/us/engine/state/credits/regions/mw/minnesota-homestead.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { pilotAmount, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-mw/reference-values.json" with { type: "json" };
import { inputFor } from "../p6b/helpers.ts";
import households from "../p8b/households.json" with { type: "json" };
import golden from "./golden-batch4.json" with { type: "json" };
import imports from "./imports-batch4.json" with { type: "json" };
import { child, complete, household, moved, near, year } from "./production.ts";

const root = path.resolve(import.meta.dirname, "../../..");
const states = ["MN", "WI"] as const;
type Home = `US-${(typeof states)[number]}`;
const joint = "married-filing-jointly";
const separate = "married-filing-separately";
const single = "single";
const head = "head-of-household";

function source(id: string) {
  return fs.readFileSync(path.join(root, "docs/verification/2026/sources", `${id}.txt`), "utf8");
}

function column(home: Home, data = year) {
  const value = data.jurisdictions.find(state => state.jurisdiction === home);
  assert.ok(value, home);
  return value;
}

function program(set: ProgramSet, id: string) {
  const found = pilotPrograms(set).find(entry => entry.id === id);
  assert.ok(found, id);
  return found;
}

function amount(params: Record<string, Parameter>, key: string, value: number) {
  const entry = params[key];
  assert.ok(entry && typeof entry === "object" && "status" in entry && entry.status === "available", key);
  params[key] = { ...entry, value };
}

function result(home: Home, options: Parameters<typeof household>[1], data = year) {
  const s = household(home, options);
  // The original MN worksheets use no additional line 6 disability claim.
  if (home === "US-MN") s.filingUnit.mnRenterDisabled = false;
  // The original WI examples assume heat included, no disability claim and no other H receipts.
  if (home === "US-WI")
    Object.assign(s.filingUnit, {
      wiRentIncludesHeat: true,
      wiHomesteadDisabled: false,
      wiAdditionalHomesteadIncome: 0,
    });
  return complete(s, { ...data, jurisdictions: [column(home, data)] });
}

function schedule(home: Home, taxableIncome: number, filingStatus: StateFilingStatus = single, data = year) {
  return calculateStateSchedule(
    scheduleInput(
      {
        id: "batch-4-schedule",
        jurisdiction: home,
        taxableIncome,
        filingStatus,
        calculation: "2026 resident return",
      },
      column(home, data),
    ),
  );
}

function tax(home: Home, taxableIncome: number, filingStatus: StateFilingStatus = single, data = year) {
  const evaluation = schedule(home, taxableIncome, filingStatus, data);
  assert.equal(evaluation.status, "complete", JSON.stringify(evaluation));
  return evaluation.value.scheduleTax;
}

test("Midwest batch 4 makes exactly the documented changes to the pinned collector imports", () => {
  assert.equal(imports.commit, "efff0289f6e0ef995427ae7349f2783f4ba0cbca");
  assert.deepEqual(imports.jurisdictions, states);
  assert.equal(imports.files.length, 70);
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
  assert.deepEqual(changed, ["data/us/2026/midwest/MN.yaml", "data/us/2026/midwest/WI.yaml"]);
});

for (const state of states) {
  const home: Home = `US-${state}`;
  for (const [id, expected] of Object.entries(golden[state])) {
    test(`Midwest batch 4 ${state} production household ${id}`, () => {
      const s = moved(id, home);
      if (home === "US-WI") Object.assign(s.filingUnit, { wiRentIncludesHeat: true, wiAdditionalHomesteadIncome: 0 });
      const { bar, income } = complete(s, { ...year, jurisdictions: [column(home)] });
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

  test(`${state} publisher packets reproduce production defaults`, () => {
    const data = column(home);
    const packet = (kind: string) => readPinned(path.join(root, `tests/us/p4-mw/inputs/${state}-${kind}.json`));
    const { gasoline: _gasoline, ...driving } = data.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, data.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("irs-spending")).sales.spending, data.sales.spending);
  });

  test(`${state} published bracket floors, rates and resident table extent`, () => {
    const ref = references[state];
    for (const p of pilotPrograms(column(home).incomeTax.schedule)) {
      const status = p.filingStatuses[0];
      const brackets = p.params.brackets;
      assert.ok(Array.isArray(brackets));
      const cells = brackets.map(pilotFields);
      assert.deepEqual(
        cells.map(row => pilotAmount(row.from)),
        ref.floors[status],
      );
      assert.deepEqual(
        cells.map(row => pilotAmount(row.rate)),
        ref.rates,
      );
      near(pilotAmount(cells.at(-1)?.rate) * 100, ref.topWageRatePercent, "published top rate");
      const table = p.params["tax-table-rows"];
      assert.ok(Array.isArray(table));
      assert.equal(table.length, state === "MN" ? 901 : 1002);
      assert.equal(pilotAmount(p.params["table-below"]), ref.tableBelow);
      let prior = 0;
      for (const entry of table) {
        const fields = pilotFields(entry);
        assert.equal(pilotAmount(fields.from), prior);
        prior = pilotAmount(fields.below);
      }
      assert.equal(prior, ref.tableBelow);
    }
    assert.match(source(ref.tableSource), /Tax (?:Tables|Table for Form 1 Filers)/);
    const { taxable, tax: expected } = ref.scheduleCalculation;
    assert.equal(tax(home, taxable), expected);
  });
}

function mnStandard(data = year) {
  const ref = references.MN;
  for (const [status, wages, dependents, deductible] of [
    [single, 15300, [], 15300],
    [head, 28300, [child(8)], 23000],
    [joint, 35900, [child(8)], 30600],
  ] as const) {
    for (const delta of [-1, 0, 1]) {
      const check = result(
        "US-MN",
        {
          status,
          wages: status === joint ? [20000, wages - 20000 + delta] : [wages + delta],
          dependents: [...dependents],
          entries: { monthlyQualifyingRent: 0 },
        },
        data,
      );
      const base = check.income.stateReturn.bases[0];
      assert.equal(base.deduction, deductible, "MN standard deduction");
      assert.equal(base.exemptions, dependents.length * ref.dependentExemption);
      assert.equal(base.taxableIncome, Math.max(0, delta));
    }
  }
  const p = program(column("US-MN", data).incomeTax.base, "mn-base");
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(pilotFields(p.params["standard-deduction"])).map(([k, v]) => [k, pilotAmount(v)]),
    ),
    ref.standardDeduction,
  );
}

test("MN standard deduction and dependent exemption meet at the whole-dollar taxable floor", () => mnStandard());

test("MN standard deduction worksheet and dependent exemption step use published AGI limits", () => {
  for (const [wages, deduction, exemptions] of [
    [244399, 15300, 5300],
    [244400, 15300, 5300],
    [244416, 15300, 5300],
    [244417, 15299, 5300],
    [244500, 15297, 5300],
    [244501, 15297, 5194],
    [337799, 12498, 1272],
    [337800, 12498, 1272],
    [337804, 12498, 1272],
    [337805, 12497, 1272],
  ]) {
    const value = result("US-MN", { wages: [wages], dependents: [child(8)] });
    assert.equal(value.income.stateReturn.bases[0].deduction, deduction);
    assert.equal(value.income.stateReturn.bases[0].exemptions, exemptions);
  }
});

function mnBracket(data = year) {
  for (const [income, expected] of [
    [19, 0],
    [20, 3],
    [33299, 1779],
    [33300, 1785],
    [33310, 1785],
    [33311, 1785],
    [51299, 3002],
    [51300, 3009],
    [89999, 5634],
    [90000, 5637],
    [90001, 5637],
    [109429, 6958],
    [109430, 6958],
    [109431, 6958],
    [203149, 14315],
    [203150, 14315],
    [203151, 14315],
    [203160, 14316],
  ]) {
    assert.equal(tax("US-MN", income, single, data), expected, "MN line 10");
  }
}

test("MN line 10 uses the printed table below $90,000 and the rounded schedule from $90,000", () => mnBracket());

function mnFamily(data = year) {
  const family = (wage: number, ages: number[], married = false, age = 40) =>
    result(
      "US-MN",
      {
        status: married ? joint : single,
        wages: married ? [20000, wage - 20000] : [wage],
        adultAge: age,
        dependents: ages.map(a => child(a)),
        entries: { monthlyQualifyingRent: 0 },
      },
      data,
    ).credit("mn-child-working-family");
  for (const [income, expected] of [
    [9674, 387],
    [9688, 388],
    [9690, 388],
    [9713, 388],
  ]) {
    assert.equal(family(income, []), expected, "MN working earnings limit");
  }
  assert.equal(family(20000, [], false, 18), 0);
  assert.equal(family(20000, [], false, 19), 388);
  assert.equal(family(20000, [], false, 64), 388);
  for (const [income, expected] of [
    [32679, 2188],
    [32680, 2188],
    [32684, 2188],
    [32685, 2187],
    [40000, 1310],
    [50909, 1],
    [50910, 0],
  ]) {
    assert.equal(family(income, [8]), expected, "MN child and working family phase-out");
  }
  for (const [income, expected] of [
    [38769, 2188],
    [38770, 2188],
    [38774, 2188],
    [38775, 2187],
  ]) {
    assert.equal(family(income, [8], true), expected, "MN joint phase-out");
  }
  assert.equal(family(32685, [17]), 2187);
  assert.equal(family(32685, [18]), 1408);
  assert.equal(family(32686, [18]), 1407);
  assert.equal(family(32686, [19]), 387);
  assert.equal(family(40000, [18]), 749, "MN older-child phase-out");
}

test("MN family credit applies the published wage cap, child amounts and both phase-out rates", () => mnFamily());

function mnRent(data = year) {
  const rent = (income: number, annualRent: number, children = 0) =>
    result(
      "US-MN",
      {
        wages: [income],
        dependents: Array.from({ length: children }, (_, i) => child(i + 5)),
        entries: { monthlyQualifyingRent: annualRent, qualifyingRentMonths: 1 },
      },
      data,
    ).credit("mn-renter-credit");
  for (const [annual, expected] of [
    [14700, 1391],
    [14706, 1389],
    [14712, 1390],
  ]) {
    assert.equal(rent(36000, annual), expected, "MN rent table to worksheet");
  }
  for (const [income, expected] of [
    [72529, 1390],
    [72530, 1250],
    [74809, 1250],
    [74810, 690],
    [77069, 690],
    [77070, 270],
    [79329, 270],
    [79330, 0],
    [79331, 0],
  ]) {
    assert.equal(rent(income, 30000), expected, "MN renter cutoff and cap");
  }
  assert.equal(rent(86749, 30000, 1), 270, "MN dependent subtraction");
  assert.equal(rent(86750, 30000, 1), 0, "MN dependent subtraction");
  assert.equal(rent(111129, 30000, 5), 270, "MN five-dependent ceiling");
  assert.equal(rent(111129, 30000, 6), 270, "MN five-dependent ceiling");
  assert.equal(rent(111130, 30000, 6), 0, "MN five-dependent ceiling");
}

test("MN M1RENT follows its published table, worksheet threshold, and dependent subtraction", () => mnRent());

function mnRentThresholdTie(data = year) {
  for (const [wages, expected] of [
    [20749, 1921],
    [20750, 1920],
    [20751, 1920],
    [22749, 1786],
    [22750, 1785],
  ]) {
    const evaluated = result("US-MN", { wages: [wages], entries: { monthlyQualifyingRent: 1250 } }, data);
    assert.equal(evaluated.credit("mn-renter-credit"), expected, "MN renter worksheet threshold tie");
  }
}

test("MN M1RENT rounds 1.4% of $20,750 to $291 and awards $1,920 on $1,250 monthly rent", () => mnRentThresholdTie());

function leave(data = year) {
  const cases = [
    [184999, 813.9956],
    [185000, 814],
    [185001, 814],
  ];
  for (const [wages, expected] of cases) {
    near(result("US-MN", { wages: [wages] }, data).tax("mn-paid-leave"), expected, "MN worker contribution");
  }
  const couple = result("US-MN", { status: joint, wages: [185001, 10000] }, data);
  near(couple.tax("mn-paid-leave"), 858, "MN per-worker cap");
  const family = complete(moved("tx-renting-family", "US-MN"), { ...data, jurisdictions: [column("US-MN", data)] });
  near(family.tax("mn-paid-leave"), 457.6, "MN gross wages include Section 125 premiums and traditional deferrals");
}

test("MN paid leave uses the 2026 employee 0.44% maximum and a $185,000 per-worker cap", () => leave());

function wiStandard(data = year) {
  for (const [wages, expected] of [
    [19999, 13960],
    [20000, 13944],
    [20001, 13944],
    [94999, 5004],
    [95000, 4944],
    [95001, 4944],
    [99999, 4404],
    [100000, 4344],
  ]) {
    const value = result("US-WI", { wages: [wages] }, data);
    assert.equal(value.income.stateReturn.bases[0].deduction, expected, "WI standard deduction");
    assert.equal(value.income.stateReturn.bases[0].exemptions, 700);
  }
  const value = result("US-WI", { wages: [55000, 40000], status: joint, dependents: [child(8)] }, data);
  assert.equal(value.income.stateReturn.bases[0].deduction, 12745);
  assert.equal(value.income.stateReturn.bases[0].exemptions, 2100);
}

test("WI Form 1 standard deduction changes at the published income band edges", () => wiStandard());

function wiTable(data = year) {
  for (const [income, expected] of [
    [19, 0],
    [20, 1],
    [39, 1],
    [40, 2],
    [99, 2],
    [100, 5],
    [999, 33],
    [1000, 37],
    [15109, 531],
    [15110, 531],
    [15111, 531],
    [99999, 4694],
  ]) {
    assert.equal(tax("US-WI", income, single, data), expected, "WI line 12 table");
  }
  const smiths = references.WI.publishedSmithExample;
  assert.equal(tax("US-WI", 28599, joint, data), 1075);
  assert.equal(tax("US-WI", 28600, joint, data), 1079);
  assert.equal(tax("US-WI", smiths.taxable, joint, data), smiths.tax, "WI published Smiths example");
}

test("WI Form 1 resident tax table covers low bands, $100,000 cutoff and the published Smiths example", () =>
  wiTable());

test("WI Form 1 rounds 36 computation worksheet probes across all four filing statuses", () => {
  // Form 1 computation worksheet, page 44.
  for (const [status, upperFloor, firstSubtraction, upperSubtraction] of [
    [single, 332720, 603.54, 8422.46],
    [head, 332720, 603.54, 8422.46],
    [joint, 443630, 804.69, 11230],
    [separate, 221820, 402.39, 5615.16],
  ] as const) {
    for (const income of [100000, 100001, 100010, 100011, upperFloor - 1, upperFloor, upperFloor + 1, 500000, 500001]) {
      const expected = Math.round(
        income < upperFloor ? income * 0.053 - firstSubtraction : income * 0.0765 - upperSubtraction,
      );
      assert.equal(tax("US-WI", income, status), expected, `${status} Form 1 worksheet at ${income}`);
    }
  }
});

test("WI line 12 rounds exact half dollars up in both worksheet bands for every status", () => {
  for (const status of [single, head, joint, separate] as const) {
    for (const [income, expected] of golden.probes.WI.worksheetTies[status]) {
      assert.equal(tax("US-WI", income, status), expected);
    }
  }
});

function wiEarnedIncome(data = year) {
  for (const [count, federal, expected] of [
    [0, 0, 0],
    [1, 4427, 177],
    [2, 7316, 805],
    [3, 8231, 2799],
    [4, 8231, 2799],
  ]) {
    const value = result(
      "US-WI",
      {
        wages: [20000],
        dependents: Array.from({ length: count }, (_, i) => child(i + 6)),
        entries: { monthlyQualifyingRent: 0 },
      },
      data,
    );
    assert.equal(value.income.federal.earnedIncomeCredit, federal);
    assert.equal(value.credit("wi-eitc"), expected, "WI federal EITC share");
    if (expected > 0) {
      assert.ok(value.income.stateTaxes[0].refundableCredits.some(credit => credit.programId === "wi-eitc"));
    }
  }
}

test("WI refundable EITC matches 0%, 4%, 11% or 34% of federal EITC", () => wiEarnedIncome());

function owner(home: Home, wages: number, bill: number, interest = 0, data = year) {
  return result(
    home,
    {
      wages: [wages],
      tenure: "owner",
      entries: { homeValue: 300000, annualMortgageInterest: interest },
      overrides: { annualPropertyBill: bill },
    },
    data,
  );
}

function wiHomestead(data = year) {
  for (const [bill, expected] of [
    [0, 0],
    [1, 10],
    [259, 204],
    [260, 212],
    [499, 396],
    [500, 404],
    [749, 596],
    [750, 604],
    [1459, 1164],
    [1460, 1168],
    [1461, 1168],
  ]) {
    assert.equal(owner("US-WI", 8000, bill, 0, data).credit("wi-homestead"), expected, "WI Schedule H Table B");
  }
  for (const [wages, expected] of [
    [8059, 404],
    [8060, 396],
    [8061, 396],
    [8174, 396],
    [8175, 388],
  ]) {
    assert.equal(owner("US-WI", wages, 500, 0, data).credit("wi-homestead"), expected, "WI Schedule H Table A");
  }
  for (const [wages, expected] of [
    [24679, 10],
    [24680, 0],
    [24681, 0],
  ]) {
    assert.equal(owner("US-WI", wages, 1600, 0, data).credit("wi-homestead"), expected, "WI Schedule H income ceiling");
  }
}

test("WI Schedule H selects the corrected adjacent Table A and B rows and caps", () => wiHomestead());

test("WI Schedule H distinguishes adult earners and the age-62 exception", () => {
  for (const [adultAge, wages, expected] of [
    [17, 8000, 0],
    [18, 8000, 404],
    [61, 0, 0],
    [62, 0, 404],
  ]) {
    const value = result("US-WI", {
      adultAge,
      wages: [wages],
      tenure: "owner",
      entries: { homeValue: 100000 },
      overrides: { annualPropertyBill: 500 },
    });
    assert.equal(value.credit("wi-homestead"), expected);
  }
});

function wiSchool(data = year) {
  for (const [bill, expected] of [
    [0, 0],
    [1, 2],
    [24, 2],
    [25, 5],
    [99, 11],
    [100, 14],
    [2499, 299],
    [2500, 300],
    [2501, 300],
  ]) {
    assert.equal(
      owner("US-WI", 70000, bill, 0, data).credit("wi-school-property-credit"),
      expected,
      "WI homeowner school credit",
    );
  }
  for (const [rent, expected] of [
    [5999, 143],
    [6000, 145],
    [6001, 145],
    [12499, 299],
    [12500, 300],
  ]) {
    const value = result(
      "US-WI",
      {
        wages: [70000],
        entries: { monthlyQualifyingRent: rent, qualifyingRentMonths: 1 },
      },
      data,
    );
    assert.equal(value.credit("wi-school-property-credit"), expected, "WI heat-included renter school credit");
  }
  const limited = owner("US-WI", 15000, 3000, 0, data);
  const state = limited.income.stateTaxes[0];
  assert.equal(limited.line("credit:wi-school-property-credit:entitlement"), 300);
  assert.equal(limited.credit("wi-school-property-credit"), 12);
  assert.ok(
    state.nonrefundableCredits.some(credit => credit.programId === "wi-school-property-credit" && credit.amount === 12),
  );
  assert.equal(limited.credit("wi-homestead"), 676);
  assert.equal(limited.tax("state-income"), -676);
}

test("WI school property credits use published owner and heat-included renter tables and are nonrefundable", () =>
  wiSchool());

function consumption(home: Home, data = year) {
  const value = result(
    home,
    {
      wages: [70000],
      entries: {
        annualTaxableSpending: 10000,
        annualMiles: 10000,
        litresPer100Km: 8,
      },
    },
    data,
  );
  const j = column(home, data);
  assert.equal(pilotAmount(j.sales.stateRate), home === "US-MN" ? 6.875 : 5);
  assert.equal(pilotAmount(j.sales.weightedLocalRate), home === "US-MN" ? 1.26 : 0.72);
  assert.equal(j.sales.weightedLocalRate.status, "available");
  assert.equal(j.sales.combinedRate.status, "available");
  assert.equal(j.sales.weightedLocalRate.evidence.estimated, true);
  assert.equal(j.sales.combinedRate.evidence.estimated, true);
  const sales = value.bar.tax.lines.find(line => line.id === "sales");
  assert.equal(sales?.status, "estimated");
  near(sales.amount, home === "US-MN" ? 814 : 572, "weighted sales charge");
  const gallons = (10000 * 1.609344 * 0.08) / 3.785411784;
  near(value.tax("state-gasoline"), (home === "US-MN" ? 0.327 + (0.02 * 123) / 365 : 0.329) * gallons, "gasoline");
  assert.equal(value.tax("county-income"), 0);
  assert.equal(value.tax("city-income"), 0);
}

test("MN and WI identify weighted sales defaults as estimates and apply the correct gasoline levies", () => {
  assert.match(source("p4-mw-sales-2026"), /Minnesota \| 6.875%.*1.26%.*8.14%/);
  assert.match(source("p4-mw-sales-2026"), /Wisconsin \| 5.00%.*0.72%.*5.72%/);
  assert.match(source("p4-mw-mn-fuel-updates"), /Petroleum Tank Cleanup Fee for July-October 2026/);
  for (const snap of ["p4-mw-eia-2026-1", "p4-mw-eia-2026-2"]) {
    assert.match(source(snap), /Wisconsin.*0.309.*0.02.*0.329/);
  }
  consumption("US-MN");
  consumption("US-WI");
});

function rowEdge(home: Home, data = year) {
  const [wages, interest, regular, payment] =
    home === "US-MN" ? [100000, 39034, 3526, 3966] : [80000, 20698, 3242, 2302];
  for (const [dollars, taxable, federal] of [
    [0, 55000, 6818],
    [1, 54999, 6807],
  ]) {
    const out = owner(home, wages, 2000, interest + dollars, data);
    assert.equal(out.bar.selectedElections.status, "complete");
    assert.equal(out.bar.selectedElections.value.federal, "itemized-income-tax");
    assert.equal(
      out.line(home === "US-MN" ? "mn-schedule-single" : "wi-schedule-single"),
      regular,
      "row edge schedule",
    );
    assert.equal(out.income.estimatedStateLocalIncomeTaxPaid.value, payment, "row edge Schedule A line 5a");
    assert.equal(out.income.federal.allowedSalt, payment + 2000);
    assert.equal(out.income.federal.taxableIncome, taxable);
    assert.equal(out.tax("federal-income"), federal);
  }
}

test("MN itemizing homeowner crosses the federal $55,000 tax-table row with rounded M1 and Paid Leave", () =>
  rowEdge("US-MN"));
test("WI itemizing homeowner crosses the federal $55,000 tax-table row with Form 1 tax and credits", () =>
  rowEdge("US-WI"));

test("MN produces the published $9 marriage credit", () => {
  const published = references.MN.publishedMarriageCredit;
  assert.match(source(published.source), /47,500/);
  const spouse = published.jointTaxable + references.MN.standardDeduction[joint] - published.lesserWages;
  const evaluated = result("US-MN", { status: joint, wages: [published.lesserWages, spouse] });
  assert.equal(evaluated.income.stateReturn.bases[0].taxableIncome, published.jointTaxable);
  assert.equal(evaluated.credit("mn-marriage"), published.credit);
});

function mnMarriageTransition(data = year) {
  for (const [lesserWages, taxable, expected] of [
    [124999, 219567, 524],
    [125000, 219568, 526],
  ]) {
    const evaluated = result("US-MN", { status: joint, wages: [125000, lesserWages] }, data);
    assert.equal(evaluated.income.stateReturn.bases[0].taxableIncome, taxable);
    assert.equal(evaluated.credit("mn-marriage"), expected, "MN M1MA table to direct formula");
  }
  const top = result("US-MN", { status: joint, wages: [238189, 125000] }, data);
  assert.equal(top.income.stateReturn.bases[0].taxableIncome, 337930);
  assert.equal(top.credit("mn-marriage"), 25, "MN M1MA top direct bracket");
}

test("MN M1MA moves from the $524 table cell to the $526 direct credit at $125,000 lesser wages", () =>
  mnMarriageTransition());

function refundOwner(
  bill: number,
  priorYearHouseholdIncome: number,
  specialRefund?: { adjustedPriorPropertyTax: number; improvementsAndExclusionsPercent?: number },
  data = year,
  alreadyIncluded = false,
) {
  return result(
    "US-MN",
    {
      wages: [100000],
      tenure: "owner",
      entries: { annualMortgageInterest: 18000 },
      overrides: {
        annualPropertyBill: bill,
        propertyReliefAlreadyIncluded: alreadyIncluded,
        mnHomesteadRefundReceived: { priorYearHouseholdIncome, specialRefund },
      },
    },
    data,
  );
}

function mnReceipt(data = year) {
  const value = refundOwner(4000, 100000, undefined, data);
  const expected = golden.probes.MN.sameYearReceipt;
  assert.equal(value.credit("mn-homeowner-refund"), expected.refund, "MN current-bill M1PR");
  assert.equal(value.tax("property"), expected.grossProperty);
  assert.equal(value.income.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
  assert.equal(value.line("incomeTaxAfterCredits"), expected.stateBeforeRefund);
  assert.equal(value.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  assert.equal(value.income.federal.allowedSalt, expected.allowedSalt);
  assert.equal(value.income.federal.taxableIncome, expected.federalTaxable);
  assert.equal(value.tax("federal-income"), expected.federalTax);
  assert.equal(value.bar.tax.netYearlyTax, expected.yearly);
}

test("MN M1PR receipt nets the owner expense for M1SA and Schedule A and pays the refund once", () => {
  mnReceipt();
  const omitted = owner("US-MN", 100000, 4000, 18000);
  assert.equal(omitted.credit("mn-homeowner-refund"), 0);
  assert.equal(omitted.income.federal.allowedSalt, 9264);
  assert.equal(omitted.tax("federal-income"), 10712);
  assert.equal(omitted.bar.tax.netYearlyTax, 27626);
  assert.equal(refundOwner(2697, 100000, undefined, year, true).credit("mn-homeowner-refund"), 0);
});

test("MN refund and withholding inputs belong to the saved Minnesota home", () => {
  const claim = { priorYearHouseholdIncome: 0 };
  assert.throws(
    () => household("US-MN", { wages: [0], overrides: { mnHomesteadRefundReceived: claim } }),
    /requires owner tenure/,
  );
  assert.throws(
    () => household("US-WI", { wages: [0], tenure: "owner", overrides: { mnHomesteadRefundReceived: claim } }),
    /require a Minnesota home/,
  );
  assert.throws(
    () => household("US-WI", { wages: [0], overrides: { mnPaidLeaveWithheld: 0 } }),
    /require a Minnesota home/,
  );
});

test("MN M1PR uses the final payable-year schedule and retains the following year's draft inventory", () => {
  const active = program(column("US-MN").housingCredits, "mn-homeowner-refund");
  const deferred = program(column("US-MN").incomeTax.credits, "mn-homeowner-refund-following-year");
  const next = pilotFields(deferred.params["property-tax-payable-2027"]);
  assert.equal(deferred.params["not-yet-modelled"], true);
  assert.equal(pilotAmount(active.params["income-maximum-exclusive"]), 142490);
  assert.equal(pilotAmount(next["income-maximum-exclusive"]), 147110);
  assert.equal(year.sources["p414-mn-m1pr-instructions"].publicationStatus, "draft");
  assert.equal(pilotAmount(active.params["worksheet-property-tax-from"]), 3500);
  assert.equal(pilotAmount(active.params["one-time-regular-increase"]), 0.1488);
  assert.equal(next["one-time-regular-increase"], undefined);
  assert.equal(pilotAmount(active.params["special-increase-rate-exclusive"]), 0.12);
  assert.equal(pilotAmount(active.params["special-increase-minimum"]), 100);
  assert.equal(pilotAmount(active.params["special-refund-share"]), 0.6);
  assert.equal(pilotAmount(active.params["special-maximum"]), 1000);
  const bands = active.params["worksheet-rows"];
  assert.ok(Array.isArray(bands));
  const band = bands.map(pilotFields).find(fields => pilotAmount(fields.from) === 98850);
  assert.ok(band);
  assert.equal(pilotAmount(band["through-exclusive"]), 109840);
  assert.equal(
    Math.min(
      pilotAmount(band.maximum),
      Math.round((4000 - 100000 * pilotAmount(band.threshold)) * pilotAmount(band["refund-share"])),
    ),
    1134,
  );
});

test("MN M1PR printed cells, worksheet threshold, rounded lines, cap and exclusive income limit", () => {
  for (const [income, bill, refund] of golden.probes.MN.regular) {
    assert.equal(refundOwner(bill, income).credit("mn-homeowner-refund"), refund, `income ${income}, bill ${bill}`);
  }
});

test("MN M1PR line 17 reproduces every printed cell on pages 14–23", () => {
  const rule = program(column("US-MN").housingCredits, "mn-homeowner-refund");
  const input = inputFor({ jurisdiction: "US-MN", id: "M1PR", taxableIncome: 0, calculation: "2025 line 17" });
  const relief = minnesotaHomesteadRefund.propertyBillRelief;
  assert.ok(relief);
  const table = source("p414-mn-m1pr-payable-2026").split("and line 16 is at least:\n").slice(1);
  let count = 0;
  for (const block of table) {
    const [columns, , , , ...lines] = block.replaceAll(",", "").split("\n");
    const floors = columns.split(" ").map(Number);
    for (const line of lines) {
      if (!/^\d+ \d+ /.test(line)) break;
      const [from, , ...cells] = line.split(" ");
      for (const [index, cell] of cells.entries()) {
        if (cell === "*") continue; // The last column refers to the worksheet.
        // A $1 bill belongs to the first column. A zero line 16 is blank on the form.
        const bill = Math.max(1, floors[index]);
        const { amount } = relief(
          {
            ...input,
            filingStatus: single,
            adjustedGrossIncome: 0,
            jurisdictionInputs: {
              ...input.jurisdictionInputs,
              annualOwnerTax: {
                status: "available",
                unit: "USD/year",
                origin: "User-entered",
                estimated: false,
                value: bill,
              },
              propertyReliefAlreadyIncluded: false,
              mnHomesteadRefundReceived: { priorYearHouseholdIncome: Number(from) },
            },
          },
          rule,
        );
        assert.equal(amount, Number(cell) + Math.round(Number(cell) * 0.1488), `M1PR at ${from}, ${bill}`);
        count++;
      }
    }
  }
  assert.equal(count, 5524);
});

function mnSpecialRefund(data = year) {
  for (const [priorBill, bill, expected] of golden.probes.MN.specialOnly) {
    const result = refundOwner(bill, 142490, { adjustedPriorPropertyTax: priorBill }, data);
    assert.equal(result.credit("mn-homeowner-refund"), expected, "MN special refund worksheet award");
  }
  assert.equal(
    refundOwner(4000, 100000, { adjustedPriorPropertyTax: 2500 }, data).credit("mn-homeowner-refund"),
    golden.probes.MN.combined,
    "line 16 after special refund moves into the printed table",
  );
  assert.equal(
    refundOwner(1000, 142490, { adjustedPriorPropertyTax: 500, improvementsAndExclusionsPercent: 30 }, data).credit(
      "mn-homeowner-refund",
    ),
    60,
    "exclude improvements from current bill on M1PR-SR line 4",
  );
}

test("MN M1PR-SR uses comparable bills and pays independently of the regular income limit", () => mnSpecialRefund());

test("MN uses the actual Paid Leave withheld when supplied and the annual estimate when omitted", () => {
  // IRS Rev. Rul. 2025-4, Situation 1, uses employee contributions withheld.
  const wages = 100001;
  const bill = 2000;
  const interest = 39035;
  const stateTax = 3526;
  const filedLeave = (23 * Math.round(4000 * 0.0044 * 100) + Math.round(8001 * 0.0044 * 100)) / 100;
  assert.equal(filedLeave, 440);
  const filedTaxable = wages - bill - interest - stateTax - filedLeave;
  assert.equal(filedTaxable, 55000);
  // The federal $55,000 row uses the $55,025 midpoint.
  assert.equal(Math.round(5800 + 0.22 * (55025 - 50400)), 6818);

  const evaluated = owner("US-MN", wages, bill, interest);
  assert.equal(evaluated.bar.selectedElections.status, "complete");
  assert.equal(evaluated.bar.selectedElections.value.federal, "itemized-income-tax");
  assert.equal(evaluated.line("mn-schedule-single"), stateTax);
  near(evaluated.tax("mn-paid-leave"), 440.0044, "MN raw Paid Leave contribution");
  near(evaluated.income.estimatedStateLocalIncomeTaxPaid.value, 3966.0044, "MN current Schedule A line 5a");
  near(evaluated.income.federal.allowedSalt, 5966.0044, "MN current allowed SALT");
  near(evaluated.income.federal.taxableIncome, 54999.9956, "MN current federal taxable income");
  assert.equal(evaluated.tax("federal-income"), 6807);
  const filed = result("US-MN", {
    wages: [wages],
    tenure: "owner",
    entries: { annualMortgageInterest: interest },
    overrides: { annualPropertyBill: bill, mnPaidLeaveWithheld: filedLeave },
  });
  const expected = golden.probes.MN.paidLeave;
  assert.equal(filed.tax("mn-paid-leave"), expected.withheld);
  assert.equal(filed.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  assert.equal(filed.income.federal.taxableIncome, expected.taxable);
  assert.equal(filed.tax("federal-income"), expected.federalTax);
  assert.equal(result("US-MN", { wages: [wages], overrides: { mnPaidLeaveWithheld: 0 } }).tax("mn-paid-leave"), 0);
});

function mnOwner(
  overrides: NonNullable<Parameters<typeof household>[1]["overrides"]>,
  bill = 4000,
  wages = 100000,
  interest = 18000,
) {
  return result("US-MN", {
    wages: [wages],
    tenure: "owner",
    entries: { annualMortgageInterest: interest },
    overrides: { annualPropertyBill: bill, propertyReliefAlreadyIncluded: false, ...overrides },
  });
}

test("MN prior-bill receipt settles once with different M1SA and Schedule A deductions", () => {
  const prior = { amountReceived: 720, federallyTaxableAmount: 0 };
  const value = mnOwner({ mnPriorYearPropertyTaxRefund: prior });
  const expected = golden.probes.MN.priorBill;
  assert.equal(value.credit("mn-homeowner-refund"), expected.refund);
  assert.equal(value.income.stateReturn.bases[0].taxableIncome, expected.stateTaxable);
  assert.equal(value.income.federal.allowedSalt - value.income.estimatedStateLocalIncomeTaxPaid.value, 4000);
  assert.equal(value.tax("federal-income"), expected.federalTax);
  assert.equal(value.bar.tax.netYearlyTax, expected.yearly);

  const both = mnOwner({
    mnPriorYearPropertyTaxRefund: prior,
    mnHomesteadRefundReceived: { priorYearHouseholdIncome: 100000 },
  });
  assert.equal(both.credit("mn-homeowner-refund"), 2023);
  assert.equal(both.income.stateReturn.bases[0].taxableIncome, 80023);
  assert.equal(both.income.federal.allowedSalt - both.income.estimatedStateLocalIncomeTaxPaid.value, 2697);
});

test("MN prior-bill tax-benefit recovery adds only the taxable portion to AGI and leaves earned income intact", () => {
  const run = (federallyTaxableAmount: number) =>
    result("US-MN", {
      wages: [5000],
      dependents: [child(4)],
      overrides: { mnPriorYearPropertyTaxRefund: { amountReceived: 720, federallyTaxableAmount } },
    });
  const exempt = run(0);
  const partial = run(300);
  const expected = golden.probes.MN.partialRecovery;
  assert.equal(partial.credit("mn-homeowner-refund"), 720);
  assert.equal(partial.income.federal.adjustedGrossIncome, expected.agi);
  assert.equal(partial.income.stateReturn.bases[0].adjustedGrossIncome, expected.agi);
  assert.equal(partial.income.federal.additionalLines.federalIncomeWages, expected.earned);
  assert.equal(partial.income.federal.additionalLines.earnedIncome, expected.earned);
  assert.equal(partial.income.federal.earnedIncomeCredit, exempt.income.federal.earnedIncomeCredit);
  assert.equal(partial.income.federal.additionalChildTaxCredit, expected.refundableChildCredit);
  assert.throws(() => run(721), /cannot exceed the refund/);
});

test("MN taxable prior-bill recovery lowers federal EITC in the AGI phaseout", () => {
  for (const [federallyTaxableAmount, credit] of [
    [0, 3447],
    [300, 3399],
  ]) {
    const {
      income: { federal },
    } = result("US-MN", {
      wages: [30000],
      dependents: [child(4)],
      tenure: "owner",
      overrides: { mnPriorYearPropertyTaxRefund: { amountReceived: 720, federallyTaxableAmount } },
    });
    assert.equal(federal.additionalLines.earnedIncome, 30000);
    assert.equal(federal.adjustedGrossIncome, 30000 + federallyTaxableAmount);
    assert.equal(federal.earnedIncomeCredit, credit);
  }
});

test("Form 6251 line 2b removes the taxable Minnesota property-tax recovery from AMTI", () => {
  const expected = golden.probes.MN.recoveryAmt;
  for (const amountReceived of [720, 900]) {
    const value = result("US-MN", {
      status: head,
      wages: [240000],
      dependents: [child(18)],
      tenure: "owner",
      overrides: {
        annualPropertyBill: 30000,
        mnPriorYearPropertyTaxRefund: { amountReceived, federallyTaxableAmount: 720 },
      },
    });
    const federal = value.income.federal;
    assert.equal(federal.allowedSalt, 40400);
    assert.equal(federal.taxableIncome, expected.regularTaxable);
    near(federal.regularIncomeTax, expected.regularTax, "regular income tax includes the recovery");
    assert.equal(federal.additionalLines.alternativeMinimumTaxableIncome, expected.amti);
    near(federal.alternativeMinimumTax, expected.amt, "additional AMT");
    near(value.tax("federal-income"), expected.federalTax, "AMT determines federal tax");
  }
});

test("MN filed special-only election skips the regular refund and accepts an omitted line 13", () => {
  for (const priorYearHouseholdIncome of [100000, undefined]) {
    const value = mnOwner({
      mnHomesteadRefundReceived: {
        specialOnly: true,
        priorYearHouseholdIncome,
        specialRefund: { adjustedPriorPropertyTax: 2500 },
      },
    });
    assert.equal(value.credit("mn-homeowner-refund"), golden.probes.MN.filedSpecialOnly.refund);
    assert.equal(value.income.stateReturn.bases[0].taxableIncome, 78720);
    assert.equal(value.income.federal.allowedSalt - value.income.estimatedStateLocalIncomeTaxPaid.value, 3280);
  }
});

test("MN employer pickup enters Schedule A and preserves cash withholding and W-2 wages", () => {
  assert.throws(() => mnOwner({ mnPaidLeaveEmployerPickup: 440 }), /Enter actual withholding/);
  const expected = golden.probes.MN.employerPickup;
  for (const withheld of [0, 40]) {
    const value = mnOwner(
      { mnPaidLeaveWithheld: withheld, mnPaidLeaveEmployerPickup: 440 - withheld },
      2000,
      100440,
      39474,
    );
    assert.equal(value.tax("mn-paid-leave"), withheld);
    assert.equal(value.income.federal.adjustedGrossIncome, 100440);
    assert.equal(value.income.federal.allowedSalt, expected.allowedSalt);
    assert.equal(value.tax("federal-income"), expected.federalTax);
  }
});

test("MN mobile-home lot rent enters Worksheet 1 separately from direct property tax", () => {
  const value = mnOwner(
    { mnHomesteadRefundReceived: { priorYearHouseholdIncome: 100000, qualifyingLotRent: 12000 } },
    2000,
  );
  assert.equal(value.credit("mn-homeowner-refund"), golden.probes.MN.mobileHome.refund);
  assert.equal(value.tax("property"), 2000);
  assert.equal(value.income.stateReturn.bases[0].taxableIncome, 81331);
  assert.equal(value.income.federal.allowedSalt - value.income.estimatedStateLocalIncomeTaxPaid.value, 669);
});

test("MN rounds the mobile-home lot-rent share before choosing the M1PR worksheet", () => {
  const value = mnOwner(
    { mnHomesteadRefundReceived: { priorYearHouseholdIncome: 100000, qualifyingLotRent: 6050 } },
    2471,
  );
  assert.equal(value.tax("property"), 2471);
  assert.equal(value.credit("mn-homeowner-refund"), 941);
});

test("MN saved owner-to-renter edit clears the homeowner claim and preserves withholding", () => {
  const scenario = household("US-MN", {
    wages: [100000],
    tenure: "owner",
    overrides: {
      annualPropertyBill: 4000,
      mnHomesteadRefundReceived: { priorYearHouseholdIncome: 100000 },
      mnPaidLeaveWithheld: 440,
    },
  });
  const edit = fieldsFor("Home", scenario, viewSchema.parse({})).find(field => field.id === "tenure")?.set;
  assert.ok(edit);
  edit("renter");
  const saved = parseScenario(JSON.parse(JSON.stringify(scenario)));
  assert.equal(saved.tenure, "renter");
  assert.equal(saved.homeOverrides?.mnHomesteadRefundReceived, undefined);
  assert.equal(saved.homeOverrides?.mnPaidLeaveWithheld, 440);
});

test("MN special refund rounds the improvement on line 3 before pricing line 4", () => {
  const value = mnOwner(
    {
      mnHomesteadRefundReceived: {
        priorYearHouseholdIncome: 142490,
        specialRefund: { adjustedPriorPropertyTax: 499, improvementsAndExclusionsPercent: 25 },
      },
    },
    1002,
    100000,
    18022,
  );
  const expected = golden.probes.MN.specialRounding;
  assert.equal(value.credit("mn-homeowner-refund"), expected.refund);
  assert.equal(value.income.federal.taxableIncome, expected.taxable);
  assert.equal(value.tax("federal-income"), expected.federalTax);
});

test("MN Paid Leave cents reach employee payroll and Schedule A at the federal table edge", () => {
  const value = mnOwner({ mnPaidLeaveWithheld: 440.01 }, 2000, 100001, 39035);
  const expected = golden.probes.MN.paidLeaveCents;
  assert.equal(value.tax("mn-paid-leave"), 440.01);
  assert.equal(value.income.estimatedStateLocalIncomeTaxPaid.value, expected.payment);
  near(value.income.federal.taxableIncome, expected.taxable, "taxable after actual cents");
  assert.equal(value.tax("federal-income"), expected.federalTax);
});

test("MN cached M1PR form has its publisher URL and original digest in the source INDEX", () => {
  const index = fs.readFileSync(path.join(root, "docs/verification/2026/sources/INDEX.md"), "utf8");
  const row = index.split("\n").find(line => line.startsWith("| [p627-mn-m1pr]"));
  assert.ok(row);
  for (const prefix of ["URL: ", "SHA-256 of the original: "]) {
    const field = source("p627-mn-m1pr")
      .split("\n")
      .find(line => line.startsWith(prefix));
    assert.ok(field);
    assert.ok(row.includes(field.slice(prefix.length)));
  }
});

function wiWorksheetRowEdge(data = year) {
  const evaluated = owner("US-WI", 104515, 2000, 24073, data);
  assert.equal(evaluated.bar.selectedElections.status, "complete");
  assert.equal(evaluated.bar.selectedElections.value.federal, "itemized-income-tax");
  assert.equal(evaluated.income.stateReturn.bases[0].taxableIncome, 100011);
  assert.equal(evaluated.line("wi-schedule-single"), golden.probes.WI.rowEdge.stateTax, "WI rounded Form 1 line 12");
  assert.equal(evaluated.credit("wi-itemized-credit"), 1013);
  assert.equal(evaluated.credit("wi-school-property-credit"), 242);
  assert.equal(
    evaluated.income.estimatedStateLocalIncomeTaxPaid.value,
    golden.probes.WI.rowEdge.payment,
    "WI Schedule A line 5a",
  );
  assert.equal(evaluated.income.federal.allowedSalt, 5442);
  assert.equal(evaluated.income.federal.taxableIncome, golden.probes.WI.rowEdge.taxable);
  // At $75,000, the federal row uses $75,025 × 22% above $50,400 plus $5,800, which rounds to $11,218.
  assert.equal(evaluated.tax("federal-income"), golden.probes.WI.rowEdge.federalTax);
  near(evaluated.bar.tax.netYearlyTax, golden.probes.WI.rowEdge.yearly, "WI yearly tax");
}

test("WI rounded Form 1 worksheet puts an itemizing owner on the $75,000 federal row", () => wiWorksheetRowEdge());

function mutation(
  name: string,
  home: Home,
  edit: (state: JurisdictionData) => void,
  check: (data: typeof year) => void,
  message: RegExp,
) {
  test(`Midwest batch 4 mutation rejects ${name}`, () => {
    const altered = structuredClone(column(home));
    edit(altered);
    assert.throws(() => check({ ...year, jurisdictions: [altered] }), { name: "AssertionError", message });
  });
}

mutation(
  "MN standard deduction",
  "US-MN",
  state => {
    amount(pilotFields(program(state.incomeTax.base, "mn-base").params["standard-deduction"]), single, 15299);
  },
  mnStandard,
  /MN standard deduction/,
);
mutation(
  "MN table cutoff at the former $100,000 estimate",
  "US-MN",
  state => {
    const p = program(state.incomeTax.schedule, "mn-schedule-single");
    amount(p.params, "table-below", 89999);
  },
  mnBracket,
  /MN line 10/,
);
mutation(
  "MN omitted state table in Schedule A",
  "US-MN",
  state => {
    const p = program(state.incomeTax.schedule, "mn-schedule-single");
    delete p.params["table-below"];
    delete p.params["tax-table-rows"];
  },
  data => rowEdge("US-MN", data),
  /row edge schedule/,
);
mutation(
  "MN working earnings cap",
  "US-MN",
  state => {
    amount(program(state.incomeTax.credits, "mn-child-working-family").params, "working-earnings-cap", 9750);
  },
  mnFamily,
  /MN working earnings limit/,
);
mutation(
  "MN family phase-out rate",
  "US-MN",
  state => {
    amount(program(state.incomeTax.credits, "mn-child-working-family").params, "phaseout-rate", 0.11);
  },
  mnFamily,
  /MN child and working family phase-out/,
);
mutation(
  "MN M1MA direct bracket base",
  "US-MN",
  state => {
    const brackets = program(state.incomeTax.schedule, "mn-schedule-single").params["m1ma-direct-brackets"];
    assert.ok(Array.isArray(brackets));
    amount(pilotFields(brackets[2]), "base-tax", 6959.25);
  },
  mnMarriageTransition,
  /MN M1MA table to direct formula/,
);
mutation(
  "MN renter cutoff",
  "US-MN",
  state => {
    amount(program(state.housingCredits, "mn-renter-credit").params, "exclusive-income-limit", 79329);
  },
  mnRent,
  /MN renter cutoff and cap/,
);
mutation(
  "MN renter worksheet threshold",
  "US-MN",
  state => {
    amount(program(state.housingCredits, "mn-renter-credit").params, "worksheet-rent-tax-from", 2499);
  },
  mnRent,
  /MN rent table to worksheet/,
);
mutation(
  "MN sixth-dependent subtraction",
  "US-MN",
  state => {
    amount(program(state.housingCredits, "mn-renter-credit").params, "additional-dependent-subtraction", 5300);
  },
  mnRent,
  /MN five-dependent ceiling/,
);
mutation(
  "MN renter worksheet threshold truncated by floating-point conversion",
  "US-MN",
  state => {
    const rows = program(state.housingCredits, "mn-renter-credit").params.rows;
    assert.ok(Array.isArray(rows));
    const row = rows.map(pilotFields).find(fields => pilotAmount(fields.from) === 20410);
    assert.ok(row);
    amount(row, "threshold", 0.013999999999999999);
  },
  mnRentThresholdTie,
  /MN renter worksheet threshold tie/,
);
mutation(
  "MN regular refund without the payable-year increase",
  "US-MN",
  state => amount(program(state.housingCredits, "mn-homeowner-refund").params, "one-time-regular-increase", 0),
  mnReceipt,
  /MN current-bill M1PR/,
);
mutation(
  "MN special refund without the $100 floor",
  "US-MN",
  state => {
    amount(program(state.housingCredits, "mn-homeowner-refund").params, "special-increase-minimum", 0);
  },
  mnSpecialRefund,
  /MN special refund worksheet award/,
);
mutation(
  "MN paid leave wage cap",
  "US-MN",
  state => {
    amount(program(state.employeePayroll, "mn-paid-leave").params, "wage-cap", 184500);
  },
  leave,
  /MN worker contribution/,
);
mutation(
  "MN paid leave mistakenly charges the combined premium",
  "US-MN",
  state => {
    amount(program(state.employeePayroll, "mn-paid-leave").params, "rate", 0.0088);
  },
  leave,
  /MN worker contribution/,
);
mutation(
  "WI standard deduction boundary",
  "US-WI",
  state => {
    const table = program(state.incomeTax.base, "wi-base").params["standard-deduction-table"];
    assert.ok(Array.isArray(table));
    const row = table.map(pilotFields).find(fields => pilotAmount(fields.from) === 20000);
    assert.ok(row);
    amount(row, "single", 13960);
  },
  wiStandard,
  /WI standard deduction/,
);
mutation(
  "WI worksheet replacing the last resident table row",
  "US-WI",
  state => {
    const p = program(state.incomeTax.schedule, "wi-schedule-single");
    amount(p.params, "table-below", 99999);
  },
  wiTable,
  /WI line 12 table/,
);
mutation(
  "WI above-table income schedule without whole-dollar rounding",
  "US-WI",
  state => {
    program(state.incomeTax.schedule, "wi-schedule-single").program = "marginal-brackets";
  },
  wiWorksheetRowEdge,
  /WI rounded Form 1 line 12/,
);
mutation(
  "WI middle EITC tier",
  "US-WI",
  state => {
    const tiers = program(state.incomeTax.credits, "wi-eitc").params.rates;
    assert.ok(Array.isArray(tiers));
    amount(pilotFields(tiers[2]), "rate", 0.12);
  },
  wiEarnedIncome,
  /WI federal EITC share/,
);
mutation(
  "WI homestead Table A band",
  "US-WI",
  state => {
    const table = program(state.housingCredits, "wi-homestead").params["table-a"];
    assert.ok(Array.isArray(table));
    amount(pilotFields(table[1]), "amount", 0);
  },
  wiHomestead,
  /WI Schedule H Table A/,
);
mutation(
  "WI homestead Table B uses the former $1,168 band",
  "US-WI",
  state => {
    const table = program(state.housingCredits, "wi-homestead").params["table-b"];
    assert.ok(Array.isArray(table));
    for (const fields of table
      .map(pilotFields)
      .filter(row => pilotAmount(row.from) >= 260 && pilotAmount(row.from) < 750)) {
      amount(fields, "amount", 1168);
    }
  },
  wiHomestead,
  /WI Schedule H Table B/,
);
mutation(
  "WI school property credit uses a continuous percentage",
  "US-WI",
  state => {
    const table = program(state.housingCredits, "wi-school-property-credit").params["owner-table"];
    assert.ok(Array.isArray(table));
    amount(pilotFields(table[0]), "amount", 0);
  },
  wiSchool,
  /WI homeowner school credit/,
);
for (const state of states) {
  const home: Home = `US-${state}`;
  mutation(
    `${state} statutory-only sales rate`,
    home,
    column => {
      assert.equal(column.sales.combinedRate.status, "available");
      column.sales.combinedRate = { ...column.sales.combinedRate, value: home === "US-MN" ? 6.875 : 5 };
    },
    data => consumption(home, data),
    /weighted sales charge/,
  );
  mutation(
    `${state} excise gas rate without the period fee`,
    home,
    column => {
      assert.equal(column.driving.gasoline.status, "available");
      const period = column.driving.gasoline.periods[home === "US-MN" ? 1 : 0];
      assert.equal(period.rate.status, "available");
      period.rate = { ...period.rate, value: home === "US-MN" ? 0.327 : 0.309 };
    },
    data => consumption(home, data),
    /gasoline/,
  );
}
