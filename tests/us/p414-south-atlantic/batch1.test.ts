// South Atlantic batch 1 (DE, FL, GA, NC): imported collector columns, hand-calculated households, probes and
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
import { pilotAmount, pilotColumn, pilotFields, pilotPrograms } from "../p4-fed/pilot-parameters.ts";
import references from "../p4-sa/reference-values.json" with { type: "json" };
import households from "../p8b/households.json" with { type: "json" };
import { child, complete, household, moved, near, year } from "../p414-south-central/production.ts";
import golden from "./golden-batch1.json" with { type: "json" };
import imports from "./imports-batch1.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const label = "South Atlantic batch 1";
const codes = ["DE", "FL", "GA", "NC"] as const;
type Status = UsScenario["filingUnit"]["filingStatus"];
type Code = (typeof codes)[number];

interface ExpectedHousehold {
  elections: { federal: string; state: string };
  payment: number;
  federalTaxable: number;
  stateTaxable: number[];
  federalTaxSubtraction?: number[];
  score: number;
  netYearlyTax: number;
  lines: Record<string, number>;
}

// The South Atlantic collector keeps its publisher packets in p4-sa/inputs/derive, named by derive script.
const packetNames = {
  housing: "housing",
  driving: "driving",
  spending: "irs-spending",
  local: "local-income",
};
type PacketKind = keyof typeof packetNames;

function packetFile(code: string, kind: PacketKind) {
  const file = fileURLToPath(new URL(`../p4-sa/inputs/derive/${code}-${packetNames[kind]}.json`, import.meta.url));
  return fs.existsSync(file) ? file : undefined;
}

test(`${label} files match collector commit e5c15f6 byte for byte, except reviewed changes`, () => {
  assert.equal(imports.commit, "e5c15f62c23d13b2a32b29edd7386f59c5392011");
  assert.equal(imports.files.length, 103);
  assert.deepEqual(imports.jurisdictions, codes);
  const changed: string[] = [];
  for (const file of imports.files) {
    const bytes = fs.readFileSync(path.join(root, file.path));
    const expected = "productionSha256" in file ? file.productionSha256 : file.sha256;
    assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, file.path);
    if ("change" in file) {
      const reviewed = file.path.endsWith("/DE.yaml") ? "#586 review; #587 election wording" : "#586 review";
      const care = file.path.endsWith("/DE.yaml") || file.path.endsWith("/GA.yaml");
      const seniors = file.path.endsWith("/GA.yaml") || file.path.endsWith("/NC.yaml");
      assert.equal(
        file.change,
        reviewed +
          (care ? "; #765 dependent care" : "") +
          (seniors
            ? "; #843 seniors"
            : file.path.endsWith("/DE.yaml")
              ? "; #856 seniors; #1183 Wilmington wage base"
              : ""),
        file.path,
      );
      changed.push(file.path);
    }
  }
  assert.deepEqual(
    changed,
    codes.map(code => `data/us/2026/south-atlantic/${code}.yaml`),
  );
  for (const code of codes) assert.ok(year.jurisdictions.some(j => j.jurisdiction === `US-${code}`));
});

function registerHouseholdTests(code: Code, golden: Record<string, ExpectedHousehold>) {
  const home = `US-${code}` as const;
  for (const [id, expected] of Object.entries(golden)) {
    test(`${label} ${code} production household ${id}`, () => {
      const { bar, income } = complete(moved(id, home));
      assert.deepEqual(bar.selectedElections, { status: "complete", value: expected.elections });
      near(income.estimatedStateLocalIncomeTaxPaid.value, expected.payment, "preliminary payment");
      near(income.federal.taxableIncome, expected.federalTaxable, "federal taxable income");
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.taxableIncome),
        expected.stateTaxable,
      );
      assert.deepEqual(
        income.stateReturn.bases.map(base => base.federalTaxSubtraction),
        expected.federalTaxSubtraction ?? income.stateReturn.bases.map(() => 0),
      );
      near(income.score, expected.score, "combined income tax");

      const { lines } = expected;
      assert.deepEqual(bar.tax.lines.map(line => line.id).sort(), Object.keys(lines).sort());
      for (const line of bar.tax.lines) near(line.amount, lines[line.id], line.id);
      near(bar.tax.netYearlyTax, expected.netYearlyTax, "yearly tax");
      near(bar.tax.knownTaxSubtotal, expected.netYearlyTax, "known subtotal");
      assert.equal(bar.healthCost.status, "complete");
      assert.equal(bar.healthCost.value.annualEmployeePremium, households.find(h => h.id === id)?.annualHealthPremium);
    });
  }

  test(`${label} ${code} publisher packets reproduce production defaults`, () => {
    const column = year.jurisdictions.find(j => j.jurisdiction === home);
    assert.ok(column, home);
    const packet = (kind: PacketKind) => {
      const found = packetFile(code, kind);
      assert.ok(found, `${code} ${kind} packet`);
      return readPinned(found);
    };
    const { gasoline: _gasoline, ...driving } = column.driving;
    assert.deepEqual(deriveHousing(packet("housing")).housing, column.housing);
    assert.deepEqual(deriveDriving(packet("driving")).driving, driving);
    assert.deepEqual(deriveIrsSpending(packet("spending")).sales.spending, column.sales.spending);
    if (packetFile(code, "local")) {
      if (code === "DE") {
        assert.equal(column.localIncome.status, "available");
        // The original packet contains the complete benchmark. #1183 tests the Wilmington wage-base schedule.
        const { cityWageTaxes, ...benchmark } = column.localIncome;
        assert.equal(cityWageTaxes?.program, "de-wilmington-wage-tax-v1");
        assert.deepEqual(deriveLocalIncome(packet("local")).localIncome, benchmark);
      } else {
        assert.deepEqual(deriveLocalIncome(packet("local")).localIncome, column.localIncome);
      }
    }
  });
}

for (const code of codes) registerHouseholdTests(code, golden[code]);

test(`${label} DE local-income packet reproduces the Wilmington default`, () => {
  assert.ok(packetFile("DE", "local"));
  for (const code of ["FL", "GA", "NC"]) assert.equal(packetFile(code, "local"), undefined, code);
  assert.equal(pilotColumn("DE").localIncome.status, "available");
});

test(`${label} DE renting family saves $683 with PIT-RES status 4`, () => {
  const de = complete(moved("tx-renting-family", "US-DE"));
  assert.equal(de.income.stateReturn.filing, "separate-on-one-return");
  assert.equal(de.tax("state-income"), 4495 - 683);
  near(de.bar.tax.netYearlyTax, 17474.692604948148 - 683, "savings against joint filing");
});

interface Probe {
  home: Code;
  name: string;
  status?: string;
  wages: number[];
  age?: number;
  children?: number[];
  childMonthsInHome?: number;
  owner?: { annualMortgageInterest: number; homeValue: number; annualPropertyBill: number };
  taxable: number[];
  schedule: number[];
  credits: number;
  state: number;
  payroll?: number;
  jointTax?: number;
  federalEitc?: number;
}

function scenario(spec: Probe) {
  const { owner } = spec;
  const built = household(`US-${spec.home}`, {
    status: spec.status as Status | undefined,
    wages: spec.wages,
    dependents: (spec.children ?? []).map(age => child(age, { monthsInHome: spec.childMonthsInHome ?? 12 })),
    tenure: owner ? "owner" : "renter",
    entries: owner ? { annualMortgageInterest: owner.annualMortgageInterest, homeValue: owner.homeValue } : undefined,
    overrides: owner ? { annualPropertyBill: owner.annualPropertyBill } : undefined,
  });
  if (spec.age === undefined) return built;
  const copy = structuredClone(built);
  copy.filingUnit.adults[0].age = spec.age;
  return parseScenario(copy);
}

const scheduleLine: Record<Code, string> = {
  DE: "de-resident-schedule",
  FL: "fl-verified-zero-wage-tax",
  GA: "ga-flat-wage-tax",
  NC: "nc-flat-wage-tax",
};
const payrollLine: Record<Code, string> = {
  DE: "de-full-coverage-state-plan",
  FL: "fl-employee-program-default",
  GA: "ga-employee-program-default",
  NC: "nc-employee-program-default",
};

for (const expected of golden.probes as Probe[]) {
  test(`${label} ${expected.home} probe: ${expected.name}`, () => {
    const result = complete(scenario(expected));
    const { bases } = result.income.stateReturn;
    assert.deepEqual(
      bases.map(base => base.taxableIncome),
      expected.taxable,
    );
    for (const base of bases) assert.equal(base.federalTaxSubtraction, 0);
    if (expected.home !== "FL") {
      assert.deepEqual(
        result.income.stateTaxes.map(tax => tax.returnLines[scheduleLine[expected.home]]),
        expected.schedule,
      );
    }
    if (expected.jointTax !== undefined) {
      for (const base of bases) assert.equal(base.filingStatus, "married-filing-separately");
      assert.ok(expected.state < expected.jointTax);
    }
    if (expected.federalEitc !== undefined)
      near(result.income.federal.earnedIncomeCredit, expected.federalEitc, "federal EITC");
    near(result.tax("state-income"), expected.state, "state income tax");
    near(
      result.tax(payrollLine[expected.home]),
      expected.payroll ??
        (expected.home === "DE"
          ? 0.004 * expected.wages.reduce((cappedWages, wages) => cappedWages + Math.min(184500, wages), 0)
          : 0),
      "state payroll",
    );
    // No federal income tax deduction in these states, so the yearly total is FICA, federal and state tax, the
    // state payroll line, the default Wilmington share in Delaware and any entered property bill.
    const others = result.bar.tax.lines
      .filter(line => !["federal-income", "state-income", "sales", "property"].includes(line.id))
      .reduce((sum, line) => sum + (line.amount ?? Number.NaN), 0);
    const city =
      expected.home === "DE"
        ? (references.DE.wilmingtonEffectivePercentOfGross / 100) * expected.wages.reduce((a, b) => a + b, 0)
        : 0;
    near(result.tax("city-income"), city, "city income tax");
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

// Published references, transcribed from the extracts and checked against the data, never the engine.
const bracketRows = (code: Code) => {
  const [program] = pilotPrograms(pilotColumn(code).incomeTax.schedule);
  return (program.params.brackets as Parameters<typeof pilotFields>[0][])
    .map(pilotFields)
    .map(row => [pilotAmount(row.from), pilotAmount(row.rate)]);
};
const baseParams = (code: Code) => pilotPrograms(pilotColumn(code).incomeTax.base)[0].params;
const creditParams = (code: Code, id: string) => {
  const found = pilotPrograms(pilotColumn(code).incomeTax.credits).find(program => program.id === id);
  assert.ok(found, `${code} ${id}`);
  return found.params;
};
const byStatus = (value: unknown) =>
  Object.fromEntries(
    Object.entries(pilotFields(value as Parameters<typeof pilotFields>[0])).map(([status, amount]) => [
      status,
      pilotAmount(amount),
    ]),
  );

test("US 2026: South Atlantic batch 1 published top rates and transcribed schedules", () => {
  for (const code of ["DE", "FL", "GA", "NC"] as const) {
    const reference = references[code];
    for (const source of reference.sources) assert.ok(year.sources[source], `${code} ${source}`);
    assert.deepEqual(bracketRows(code), reference.schedule, code);
    assert.equal(Math.max(...reference.schedule.map(([, rate]) => rate)), reference.topWageRatePercent, code);
  }
});

test("US 2026: Delaware DOR worked examples and the $60,000 table boundary", () => {
  const rows = bracketRows("DE");
  const exact = (income: number) =>
    rows.reduce(
      (tax, [from, rate], i) => tax + (Math.max(0, Math.min(income, rows[i + 1]?.[0] ?? Infinity) - from) * rate) / 100,
      0,
    );
  const [program] = pilotPrograms(pilotColumn("DE").incomeTax.schedule);
  const below = pilotAmount(program.params["table-below"]);
  const bin = pilotAmount(program.params["table-bin"]);
  const tax = (income: number) => {
    if (income < below) return Math.floor(exact(Math.floor(income / bin) * bin + bin / 2) + 0.5);
    return Math.floor(exact(below) + Math.round((exact(income) - exact(below)) * 100) / 100 + 0.5);
  };
  const reference = references.DE;
  assert.equal(exact(below), reference.baseAtTableBoundary);
  for (const example of reference.workedExamples)
    assert.equal(tax(example.taxableIncome), example.tax, `${example.taxableIncome}`);
  assert.equal(tax(below), reference.tableBoundaryTax);
  assert.deepEqual(byStatus(baseParams("DE")["standard-deduction"]), reference.standardDeductions);
  const personal = creditParams("DE", "de-personal-credit");
  assert.equal(pilotAmount(personal["per-person"]), reference.personalCredit);
  assert.equal(pilotAmount(personal["additional-age-credit"]), reference.personalCredit);
  assert.equal(pilotAmount(personal["additional-age-minimum"]), reference.additionalCreditAge);
  const eitc = creditParams("DE", "de-eitc-election");
  assert.equal(pilotAmount(eitc["nonrefundable-federal-percent"]), reference.eitcNonrefundablePercent);
  assert.equal(pilotAmount(eitc["refundable-federal-percent"]), reference.eitcRefundablePercent);
});

test("US 2026: Delaware paid leave, Wilmington share and default inputs", () => {
  const reference = references.DE;
  const [plan] = pilotPrograms(pilotColumn("DE").employeePayroll);
  const total = reference.paidLeave.employerTotalPercent;
  assert.equal(pilotAmount(plan.params["employer-total-rate"]), total);
  assert.equal(pilotAmount(plan.params["employee-share"]), reference.paidLeave.employeeSharePercent);
  assert.equal(
    pilotAmount(plan.params["combined-employee-rate"]),
    (total * reference.paidLeave.employeeSharePercent) / 100,
  );
  assert.equal(pilotAmount(plan.params["per-worker-wage-cap"]), reference.paidLeave.wageCap);
  assert.equal(
    pilotAmount(plan.params["maximum-annual-per-worker"]),
    Math.round((reference.paidLeave.wageCap * pilotAmount(plan.params["combined-employee-rate"])) / 100),
  );
  const local = pilotColumn("DE").localIncome;
  assert.equal(local.status, "available");
  if (local.status === "available") {
    assert.equal(pilotAmount(local.cityEffectivePercentOfGross), reference.wilmingtonEffectivePercentOfGross);
    assert.equal(pilotAmount(local.countyEffectivePercentOfGross), 0);
  }
});

test("US 2026: Georgia deductions, SALT cap, credits and wage exclusion", () => {
  const reference = references.GA;
  const base = baseParams("GA");
  assert.deepEqual(byStatus(base["standard-deduction"]), reference.standardDeductions);
  assert.deepEqual(byStatus(base["itemized-salt-cap"]), reference.saltCap);
  assert.equal(pilotAmount(base["dependent-deduction"]), reference.dependentDeduction);
  const [, exclusion] = pilotPrograms(pilotColumn("GA").incomeTax.base);
  assert.equal(pilotAmount(exclusion.params["minimum-age"]), reference.wageExclusion.minimumAge);
  assert.equal(pilotAmount(exclusion.params["earned-income-cap"]), reference.wageExclusion.cap);
  const child = creditParams("GA", "ga-qualifying-child-under-six");
  assert.equal(pilotAmount(child["per-child"]), reference.underSixCredit.perChild);
  assert.equal(pilotAmount(child["age-under"]), reference.underSixCredit.ageUnder);
  assert.equal(pilotAmount(child["custody-months-must-exceed"]), 6);
  assert.equal(pilotAmount(creditParams("GA", "ga-eligible-itemizer")["per-taxpayer"]), 300);
  const low = creditParams("GA", "ga-low-income-credit")["per-person-bands"] as Parameters<typeof pilotFields>[0][];
  assert.deepEqual(
    low.map(pilotFields).map(row => [pilotAmount(row.from), pilotAmount(row["per-person"])]),
    reference.lowIncomeCredit,
  );
});

test("US 2026: North Carolina deductions, child deduction and itemized cap", () => {
  const reference = references.NC;
  const base = baseParams("NC");
  assert.deepEqual(byStatus(base["standard-deduction"]), reference.standardDeductions);
  assert.equal(pilotAmount(base["mortgage-property-tax-itemized-cap"]), reference.mortgagePropertyTaxCap);
  const bands = (base["child-deduction-bands-single"] as Parameters<typeof pilotFields>[0][]).map(pilotFields);
  const multipliers = byStatus(base["child-band-income-multipliers"]);
  // The single table times each multiplier reproduces DOR's joint and head-of-household tables.
  for (const [status, table] of Object.entries(reference.childDeduction)) {
    assert.deepEqual(
      bands.map(row => [pilotAmount(row["agi-above"]) * multipliers[status], pilotAmount(row["per-qualifying-child"])]),
      table,
      status,
    );
  }
});

test("US 2026: South Atlantic batch 1 default-input references match the columns", () => {
  for (const code of ["DE", "FL", "GA", "NC"] as const) {
    const reference = references[code].defaults;
    const column = pilotColumn(code);
    assert.equal(pilotAmount(column.sales.combinedRate), reference.combinedSalesPercent, code);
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
