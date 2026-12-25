// Fails when a local income tax or state employee payroll line is one flat percentage of wages at every income (#1193),
// unless data/us/2026/flat-wage-lines.json records it as truly flat with its legal rate, or an open issue covers it.
//
// It can't catch a wrong rate, cap or credit on a line that varies with wages, a tax missing from the tables below,
// or rules outside these households: other income, dependents, ages, or limits below $15,000 or above $1,000,000.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { z } from "zod";
import flatWageLinesRaw from "../../data/us/2026/flat-wage-lines.json" with { type: "json" };
import { productionYear } from "../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../src/us/contracts/household.ts";
import type { UsYearData } from "../../src/us/data/schema.ts";
import { calculateHousehold } from "../../src/us/engine/household.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");

// ---- What must be priced. Written out, never derived from the loaded data or from the household builder. ----

/** The required households: filing status and every worker's wages, at each total below. */
const REQUIRED_TOTALS = "15000 30000 75000 150000 300000 500000 1000000".split(" ");
const REQUIRED_WORKERS = {
  single: "single: 15000 30000 75000 150000 300000 500000 1000000",
  "joint-one": "married-filing-jointly: 15000+0 30000+0 75000+0 150000+0 300000+0 500000+0 1000000+0",
  "joint-two":
    "married-filing-jointly: 7500+7500 15000+15000 37500+37500 75000+75000 150000+150000 250000+250000 500000+500000",
};
const REQUIRED_HOUSEHOLDS = new Map<string, string>(
  Object.entries(REQUIRED_WORKERS).flatMap(([profile, text]) => {
    const [status, ...workers] = text.split(" ");
    return REQUIRED_TOTALS.map((total, i) => [`${profile}@${total}`, `${status} ${workers[i]} = ${total}`]);
  }),
);
const SLOTS = [...REQUIRED_HOUSEHOLDS.keys()];
const wageOf = (slot: string): number => Number(slot.split("@")[1]);

/** Every state must report a county and a city line, positive in the states listed here and $0 elsewhere. */
const STATES = `
  AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS
  MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY`
  .trim()
  .split(/\s+/);
const COUNTY_TAX_STATES = "AL IA IN KY MD OH OR".split(" ");
const CITY_TAX_STATES = "AL CO DE IA KY MD MI MO NY OH OR PA WV".split(" ");

/** State employee payroll lines. The first two letters of each id are its state. */
const POSITIVE_PAYROLL = `
  ak-unemployment-employee ca-state-disability co-famli ct-paid-leave de-full-coverage-state-plan
  hi-temporary-disability ma-pfml-family ma-pfml-medical me-pfml mn-paid-leave nj-family-leave
  nj-temporary-disability nj-unemployment nj-workforce nm-workers-compensation-assessment ny-disability
  ny-paid-family-leave or-paid-family-medical-leave or-statewide-transit or-workers-benefit-fund
  pa-employee-unemployment ri-tdi-tci vt-child-care-contribution wa-cares-long-term-care
  wa-paid-family-medical-leave wa-workers-compensation-employee`;
const ZERO_PAYROLL = `
  ak-other-employee-programs-zero al-employee-payroll-zero ar-employee-payroll-zero az-employee-payroll-zero
  ca-other-employee-payroll-zero dc-employer-only-paid-leave fl-employee-program-default ga-employee-program-default
  hi-prepaid-health-premium-limit ia-other-worker-payroll id-employee-payroll-zero il-other-worker-payroll
  in-other-worker-payroll ks-other-worker-payroll ky-employee-payroll-zero la-employee-payroll-zero
  md-no-2026-famli-contribution mi-other-worker-payroll mn-other-payroll mo-other-worker-payroll
  ms-employee-payroll-zero mt-employee-payroll-zero nc-employee-program-default nd-other-worker-payroll
  ne-other-worker-payroll nh-no-mandatory-worker-premium nv-employee-payroll-zero oh-other-worker-payroll
  ok-employee-payroll-zero ri-ui-worker-zero sc-employee-program-default sd-other-worker-payroll
  tn-employee-payroll-zero tx-employee-payroll-zero ut-employee-payroll-zero va-no-2026-paid-leave-contribution
  wa-ui-employee-zero wi-other-worker-payroll wv-employee-program-default wy-employee-payroll-zero`;
const FEDERAL_PAYROLL = ["federal-social-security", "federal-medicare", "federal-additional-medicare"];

const BELOW_STANDARD_DEDUCTION = "single@15000 joint-one@15000 joint-one@30000 joint-two@15000 joint-two@30000".split(
  " ",
);
/** Positive lines that the law makes $0 for some of the households. */
const LOW_INCOME_ZEROS: Readonly<Record<string, readonly string[]>> = {
  // Surtax on Iowa tax, which is $0 below the $16,100 single or $32,200 joint standard deduction.
  "US-IA local-income/county-income": BELOW_STANDARD_DEDUCTION,
  "US-IA local-income/city-income": BELOW_STANDARD_DEDUCTION,
  // Maryland's standard deduction, exemptions and local poverty-level credit.
  "US-MD local-income/county-income": BELOW_STANDARD_DEDUCTION,
  "US-MD local-income/city-income": BELOW_STANDARD_DEDUCTION,
  // New York City's $16,050 joint standard deduction.
  "US-NY local-income/city-income": ["joint-one@15000", "joint-two@15000"],
  // Taxable income above $128,000 single or $205,000 joint for Metro Supportive Housing Services, and above
  // $125,000 single or $200,000 joint for Multnomah County's Preschool for All.
  "US-OR local-income/county-income": SLOTS.filter(
    slot => wageOf(slot) <= 75_000 || (slot.startsWith("joint") && wageOf(slot) === 150_000),
  ),
};

/** Every line that must appear, with the households where it must be $0. It must be positive for all others. */
const EXPECTED_ZEROS = new Map<string, readonly string[]>();
for (const state of STATES) {
  for (const [id, taxed] of Object.entries({ "county-income": COUNTY_TAX_STATES, "city-income": CITY_TAX_STATES })) {
    const key = `US-${state} local-income/${id}`;
    EXPECTED_ZEROS.set(key, taxed.includes(state) ? (LOW_INCOME_ZEROS[key] ?? []) : SLOTS);
  }
}
for (const [ids, zeros] of [
  [POSITIVE_PAYROLL, []],
  [ZERO_PAYROLL, SLOTS],
] as const) {
  for (const id of ids.trim().split(/\s+/)) {
    EXPECTED_ZEROS.set(`US-${id.slice(0, 2).toUpperCase()} employee-payroll/${id}`, zeros);
  }
}

/**
 * Flat lines that an open issue covers: [line, issue, percent of wages priced today]. These shares are records of the
 * shortcut, not legal rates. Remove the entry when its fix merges; the test then fails.
 */
type Finding = readonly [line: string, issue: number, currentPercent: number];
const OPEN_FINDINGS: readonly Finding[] = [
  ["US-AL local-income/city-income", 1006, 0.10738523976485667], // Wage bases; #1024 covers the city weights.
  ["US-AL local-income/county-income", 1024, 0.001599818836114466], // Macon County's weight.
  ["US-CO local-income/city-income", 1202, 0.01152111188560083], // Fixed monthly fees priced as a percentage.
  ["US-DE local-income/city-income", 1183, 0.0866926049481486], // Wilmington's wage base.
  // Portland Arts Tax and Eugene payroll tax. The fix adds low-income zeros.
  ["US-OR local-income/city-income", 1203, 0.02829766851538731],
];

const flatWageLinesSchema = z.object({
  year: z.literal(2026),
  description: z.string().min(1),
  lines: z
    .array(
      z.object({
        jurisdiction: z.string().regex(/^US-[A-Z]{2}$/),
        category: z.enum(["local-income", "employee-payroll"]),
        lineId: z.string().min(1),
        ratePercent: z.number().positive(),
        source: z.object({
          publisher: z.string().min(1),
          title: z.string().min(1),
          url: z.string().regex(/^https:\/\//),
          supplementaryUrls: z.array(z.string().regex(/^https:\/\//)).min(1),
          cachedSources: z.array(z.string().min(1)).min(1),
        }),
        reason: z.string().min(20),
        checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      }),
    )
    .min(1),
});
const flatEntries = flatWageLinesSchema.parse(flatWageLinesRaw).lines;
type FlatRate = readonly [line: string, ratePercent: number];
const FLAT_RATES: readonly FlatRate[] = flatEntries.map(e => [
  `${e.jurisdiction} ${e.category}/${e.lineId}`,
  e.ratePercent,
]);

// ---- Pricing ----

interface Line {
  jurisdiction: string;
  category: string;
  id: string;
  status: string;
  amount?: number;
}
/** One priced household: the scenario actually passed to the engine, and the lines that came back. */
interface Run {
  slot: string;
  household: string;
  columns: { jurisdiction: string; grossWages: number; lines: Line[] }[];
}

const WAGES = [15_000, 30_000, 75_000, 150_000, 300_000, 500_000, 1_000_000];
const PROFILES = [
  { name: "single", status: "single", split: (w: number) => [w] },
  { name: "joint-one", status: "married-filing-jointly", split: (w: number) => [w, 0] },
  { name: "joint-two", status: "married-filing-jointly", split: (w: number) => [w / 2, w / 2] },
] as const;

function describeHousehold({ filingUnit }: UsScenario): string {
  const wages = filingUnit.adults.map(adult => adult.grossAnnualWages);
  return `${filingUnit.filingStatus}: ${wages.join("+")} = ${wages.reduce((sum, w) => sum + w, 0)}`;
}

/** Working-age renters who leave every local tax question blank. */
function priceAll(data: UsYearData): Run[] {
  return PROFILES.flatMap(profile =>
    WAGES.map(wage => {
      const scenario = defaultUsScenario();
      scenario.tenure = "renter";
      scenario.seniorResidence = "launch-2026";
      scenario.housingSubsidyStatus = "unsubsidized";
      Object.assign(scenario.filingUnit, {
        filingStatus: profile.status,
        okOtherReceipts: 0,
        okSalesClaim: "ordinary",
        okEitcReceived: { federal: 0, oklahoma: 0 },
      });
      scenario.filingUnit.adults = profile.split(wage).map((grossAnnualWages, index) => ({
        id: `adult-${index + 1}`,
        age: 35,
        eligibleSsn: true,
        grossAnnualWages,
      }));
      const columns = calculateHousehold(scenario, data).results.map(({ jurisdiction, tax }) => ({
        jurisdiction,
        grossWages: tax.grossAnnualWageDenominator,
        lines: [...tax.lines],
      }));
      return { slot: `${profile.name}@${wage}`, household: describeHousehold(scenario), columns };
    }),
  );
}

// ---- Audit ----

/** The one share of wages that explains every positive amount, allowing for rounding to cents or whole dollars. */
function flatShare(amounts: ReadonlyMap<string, number>): number | null {
  const positive = [...amounts].filter(([, amount]) => amount > 0);
  if (new Set(positive.map(([slot]) => wageOf(slot))).size < 2) return null;
  const rounding = positive.every(([, amount]) => Number.isInteger(amount)) ? 1 : 0.01;
  const low = Math.max(...positive.map(([slot, amount]) => (amount - rounding) / wageOf(slot)));
  const high = Math.min(...positive.map(([slot, amount]) => (amount + rounding) / wageOf(slot)));
  return low <= high ? (low + high) / 2 : null;
}

function audit(runs: readonly Run[], flatRates = FLAT_RATES, findings = OPEN_FINDINGS): string[] {
  const problems: string[] = [];
  const amounts = new Map([...EXPECTED_ZEROS.keys()].map(key => [key, new Map<string, number>()]));

  if (runs.map(run => run.slot).join() !== SLOTS.join()) problems.push("Households are missing, repeated or extra");
  for (const { slot, household, columns } of runs) {
    if (household !== REQUIRED_HOUSEHOLDS.get(slot)) problems.push(`Wrong household for ${slot}: ${household}`);
    for (const column of columns) {
      const at = `${column.jurisdiction} at ${slot}`;
      if (!STATES.includes(column.jurisdiction.slice(3))) problems.push(`Unexpected jurisdiction: ${at}`);
      if (column.grossWages !== wageOf(slot)) problems.push(`Wrong total wages: ${at} priced ${column.grossWages}`);
      for (const line of column.lines) {
        if (line.category !== "local-income" && line.category !== "employee-payroll") continue;
        if (line.jurisdiction === "US" && FEDERAL_PAYROLL.includes(line.id)) continue;
        const key = `${column.jurisdiction} ${line.category}/${line.id}`;
        if (line.jurisdiction !== column.jurisdiction)
          problems.push(`Wrong jurisdiction: ${key} at ${slot} is labelled ${line.jurisdiction}`);
        const seen = amounts.get(key);
        if (!seen) {
          problems.push(`Unexpected line: ${key} at ${slot}`);
          continue;
        }
        if (seen.has(slot)) problems.push(`Repeated line: ${key} at ${slot}`);
        const amount = line.status === "inapplicable" ? 0 : (line.amount ?? Number.NaN);
        if (!Number.isFinite(amount) || amount < 0) problems.push(`Invalid amount: ${key} at ${slot} is ${amount}`);
        seen.set(slot, amount);
      }
    }
  }

  for (const [key, zeros] of EXPECTED_ZEROS) {
    for (const slot of SLOTS) {
      const amount = amounts.get(key)?.get(slot);
      if (amount === undefined) problems.push(`Missing line: ${key} at ${slot}`);
      else if (zeros.includes(slot) && amount !== 0) problems.push(`Expected $0: ${key} at ${slot} is ${amount}`);
      else if (!zeros.includes(slot) && !(amount > 0)) problems.push(`Expected a tax: ${key} at ${slot} is ${amount}`);
    }
  }

  const listed = [...flatRates, ...findings].map(([key]) => key);
  for (const key of new Set(listed)) {
    if (!amounts.has(key)) problems.push(`Listed line doesn't exist: ${key}`);
    if (listed.indexOf(key) !== listed.lastIndexOf(key)) problems.push(`Listed twice: ${key}`);
  }
  // Every wage here gives a whole number of cents at the listed rates, so rounding to cents can't excuse a difference.
  for (const [key, ratePercent] of flatRates) {
    for (const [slot, amount] of amounts.get(key) ?? []) {
      const legal = (wageOf(slot) * ratePercent) / 100;
      if (!(Math.abs(amount - legal) < 1e-6))
        problems.push(`Not the legal rate: ${key} at ${slot} is ${amount}, not ${ratePercent}% = ${legal}`);
    }
  }
  for (const [key, seen] of amounts) {
    const share = flatShare(seen);
    if (share !== null && !listed.includes(key))
      problems.push(`Flat share of wages: ${key} is ${(share * 100).toFixed(4)}% at every income`);
  }
  // Compared unrounded, like the legal rates: the rounding allowance above is only for finding unlisted lines.
  for (const [key, issue, percent] of findings) {
    for (const [slot, amount] of amounts.get(key) ?? []) {
      if (!(Math.abs(amount - (wageOf(slot) * percent) / 100) < 1e-6))
        problems.push(
          `Not the recorded share: ${key} at ${slot} is ${amount}. If #${issue} is fixed, remove its entry`,
        );
    }
  }
  return problems;
}

const yearData = productionYear(2026);
const baseRuns = priceAll(yearData);

test("each verified flat line has cached official sources and gives whole cents at its legal rate", () => {
  const sources =
    "docs/verification/2026/sources/INDEX.md data/us/2026/sources.yaml data/us/2026/sources/northeast.yaml"
      .split(" ")
      .map(file => fs.readFileSync(path.join(ROOT, file), "utf8"))
      .join("\n");
  for (const { ratePercent, source } of flatEntries) {
    for (const file of source.cachedSources) {
      const extract = fs.readFileSync(path.join(ROOT, file), "utf8");
      assert.match(extract, /^URL: https:\/\//m, file);
      assert.match(extract, /^SHA-256 of the original: [0-9a-f]{64}$/m, file);
      const id = path.basename(file, ".txt");
      assert.ok(sources.includes(`(${id}.txt)`) || sources.includes(`${id}:`), `${file} is not indexed`);
    }
    for (const wage of WAGES) {
      const cents = wage * ratePercent; // Percent of dollars is cents.
      assert.ok(Math.abs(cents - Math.round(cents)) < 1e-6, `${ratePercent}% of ${wage}`);
    }
  }
});

test("no local income or state payroll line is a flat share of wages unless verified or tracked", () => {
  assert.deepEqual(audit(baseRuns), []);
});

// ---- Self-tests: break one thing and expect the audit to name it. Findings here are made up. ----

/** Replaces one state's line in every household. Return [] to drop it, or two lines to repeat it. */
function editLine(state: string, id: string, edit: (line: Line, wage: number) => Line[]): Run[] {
  let edited = 0;
  const runs = baseRuns.map(run => ({
    ...run,
    columns: run.columns.map(column => ({
      ...column,
      lines: column.lines.flatMap(line => {
        if (column.jurisdiction !== `US-${state}` || line.id !== id) return [line];
        edited++;
        return edit(line, wageOf(run.slot));
      }),
    })),
  }));
  assert.equal(edited, SLOTS.length, `${state} ${id}`);
  return runs;
}
const setAmount = (state: string, id: string, amount: (wage: number, now: number) => number): Run[] =>
  editLine(state, id, (line, wage) => [{ ...line, amount: amount(wage, line.amount ?? 0) }]);

type StateData = UsYearData["jurisdictions"][number];
/** Changes one state's data and prices it again with the real engine. */
function reprice(state: string, edit: (data: StateData) => void): Run[] {
  const jurisdictions = yearData.jurisdictions
    .filter(j => ["US-CA", `US-${state}`].includes(j.jurisdiction))
    .map(j => structuredClone(j));
  const target = jurisdictions.find(j => j.jurisdiction === `US-${state}`);
  assert.ok(target);
  edit(target);
  const changed = priceAll({ ...yearData, jurisdictions });
  return baseRuns.map((run, index) => {
    const priced = changed[index].columns.filter(c => c.jurisdiction === `US-${state}`);
    return { ...run, columns: [...run.columns.filter(c => c.jurisdiction !== `US-${state}`), ...priced] };
  });
}
function payrollPrograms(data: StateData) {
  assert.ok(data.employeePayroll.status === "available");
  return data.employeePayroll.programs;
}

function raiseFamliCap(data: StateData): void {
  const cap = payrollPrograms(data).find(p => p.id === "co-famli")?.params["wage-cap"];
  assert.ok(cap && typeof cap === "object" && "value" in cap);
  cap.value = 10_000_000;
}
function dropCityReturns({ localIncome }: StateData): void {
  assert.ok(localIncome.status === "available" && localIncome.residentCityReturns);
  delete localIncome.residentCityReturns;
}
const floorThenFlat = (wage: number, now: number): number => (now > 0 ? wage * 0.002655 : 0);
const taxFiveDollars = (line: Line): Line[] => [{ ...line, status: "estimated", amount: 5 }];

const CARES = "wa-cares-long-term-care";
const city = (amount: (wage: number, now: number) => number) => () => setAmount("MI", "city-income", amount);
const caresTax = (amount: (wage: number) => number) => () => setAmount("WA", CARES, amount);
const cares = (edit: (line: Line, wage: number) => Line[]) => () => editLine("WA", CARES, edit);
const cents = (amount: number): number => Math.round(amount * 100) / 100;

/** Replaces one part of every household's run. */
const editRuns = (edit: (run: Run, index: number) => Partial<Run>) => () =>
  baseRuns.map((run, index) => ({ ...run, ...edit(run, index) }));

const MUTATIONS: readonly [name: string, runs: () => Run[], expected: RegExp][] = [
  // Real data changes, priced by the engine.
  [
    "a deleted program",
    () => reprice("NJ", nj => void payrollPrograms(nj).pop()),
    /^Missing line: US-NJ .*nj-workforce/,
  ],
  ["one percentage for Michigan's cities", () => reprice("MI", dropCityReturns), /^Flat share of wages: US-MI/],
  ["a cap above every wage", () => reprice("CO", raiseFamliCap), /^Flat share of wages: US-CO .*co-famli is 0\.4400%/],
  // Listed flat lines.
  ["a $999,998 cap in cents", caresTax(w => cents(Math.min(w, 999_998) * 0.0058)), /^Not the legal rate: US-WA/],
  ["a $2 exemption in cents", caresTax(w => cents((w - 2) * 0.0058)), /^Not the legal rate: US-WA/],
  ["a tenfold rate", () => setAmount("PA", "pa-employee-unemployment", w => w * 0.007), /^Not the legal rate: US-PA/],
  // Unlisted flat lines.
  [
    "a flat share above a floor",
    () => setAmount("MD", "city-income", floorThenFlat),
    /^Flat share .* US-MD .* 0\.2655%/,
  ],
  ["a flat share in cents", city(w => cents(w * 0.00246453)), /^Flat share .* US-MI/],
  ["a flat share in dollars", city(w => Math.round(w * 0.00246)), /^Flat share .* US-MI/],
  // Amounts.
  ["a negative tax", city(w => w * -0.002), /^Invalid amount: US-MI/],
  ["a tax of NaN", city((w, now) => (w === 15_000 ? Number.NaN : now)), /^Invalid amount: US-MI .*@15000 is NaN/],
  ["a missing answer", cares(({ amount: _, ...line }) => [{ ...line, status: "missing" }]), /^Invalid amount: US-WA/],
  ["an added floor", city((w, now) => (w === 15_000 ? 0 : now)), /^Expected a tax: US-MI .* at single@15000/],
  ["a tax the law lacks", () => editLine("TX", "city-income", taxFiveDollars), /^Expected \$0: US-TX/],
  // Lines and labels.
  ["a line gone at $1M", cares((line, w) => (w === 1_000_000 ? [] : [line])), /^Missing line: US-WA .*@1000000/],
  ["a repeated line", cares(line => [line, line]), /^Repeated line: US-WA/],
  ["a renamed line", cares(line => [{ ...line, id: "wa-other" }]), /^Unexpected line: US-WA/],
  ["another state's label", cares(line => [{ ...line, jurisdiction: "US-PA" }]), /^Wrong jurisdiction: US-WA/],
  ["a federal label", cares(line => [{ ...line, jurisdiction: "US" }]), /^Wrong jurisdiction: US-WA/],
  ["a state left out", editRuns(run => ({ columns: run.columns.slice(1) })), /^Missing line/],
  // Households. Each profile has seven runs, in the order single, one earner, two earners.
  [
    "one earner priced as two",
    editRuns((_, i) => ({ household: baseRuns[i < 7 ? i : 14 + (i % 7)].household })),
    /^Wrong household for joint-one/,
  ],
  [
    "couples priced as single",
    editRuns((_, i) => ({ household: baseRuns[i % 7].household })),
    /^Wrong household for joint/,
  ],
  ["other wages priced", editRuns((_, i) => ({ columns: baseRuns[i - (i % 7)].columns })), /^Wrong total wages/],
  ["a household left out", () => baseRuns.slice(1), /^Households are missing/],
];

for (const [name, runs, expected] of MUTATIONS) {
  test(`catches ${name}`, () => {
    const problems = audit(runs());
    assert.ok(
      problems.some(problem => expected.test(problem)),
      `${expected} not in:\n${problems.slice(0, 20).join("\n")}`,
    );
  });
}

test("open findings excuse only a line that exists, keeps its recorded share and isn't listed twice", () => {
  const withFinding = (runs: Run[], percent: number, line = "city-income"): string =>
    audit(runs, FLAT_RATES, [...OPEN_FINDINGS, [`US-MI local-income/${line}`, 1, percent]]).join("\n");
  const changed = /^Not the recorded share: US-MI .* If #1 is fixed/;
  assert.equal(withFinding(city(w => w * 0.0008)(), 0.08), "");
  assert.match(withFinding(baseRuns, 0.08), changed);
  assert.match(withFinding(city(w => w * 0.0016)(), 0.08), changed, "doubled rate");
  // Both are within a cent of flat at every household.
  assert.match(withFinding(city(w => Math.min(w, 999_985) * 0.0008)(), 0.08), changed, "$999,985 cap");
  assert.match(withFinding(city(w => (w - 500) * 0.000016)(), 0.0016), changed, "$500 exemption");
  assert.match(withFinding(baseRuns, 0.08, "old"), /^Listed line doesn't exist: US-MI/);
  assert.match(audit(baseRuns, [...FLAT_RATES, FLAT_RATES[0]]).join("\n"), /^Listed twice: US-PA/);
});
