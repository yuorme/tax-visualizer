import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { jurisdictionDataSchema, type Parameter, type ProgramSet } from "../../../src/us/data/schema.ts";
import certified from "./ia-certified-rates.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "../../..");
const codes = ["IL", "IN", "MI", "OH", "WI", "IA", "KS", "MN", "MO", "NE", "ND", "SD"];
const states = new Map(
  codes.map(code => [
    code,
    jurisdictionDataSchema.parse(parse(fs.readFileSync(path.join(root, `data/us/2026/midwest/${code}.yaml`), "utf8"))),
  ]),
);
function state(code: string) {
  const s = states.get(code);
  assert.ok(s, code);
  return s;
}
function program(set: ProgramSet, id: string) {
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("Unavailable programs");
  const p = set.programs.find(p => p.id === id);
  assert.ok(p, id);
  return p;
}
function datum(p: Parameter | undefined) {
  assert.ok(p && typeof p === "object" && !Array.isArray(p) && "status" in p && p.status === "available");
  return p;
}
const n = (p: Parameter | undefined) => datum(p).value;
function group(p: Parameter | undefined) {
  assert.ok(p && typeof p === "object" && !Array.isArray(p) && "fields" in p);
  return p.fields;
}
function rows(p: Parameter | undefined) {
  assert.ok(Array.isArray(p));
  return p.map(group);
}
const source = (id: string) =>
  fs.readFileSync(path.join(root, `docs/verification/2026/sources/p4-mw-${id}.txt`), "utf8");
function bracketTax(code: string, taxable: number, status = "single") {
  const set = state(code).incomeTax.schedule;
  assert.equal(set.status, "available");
  if (set.status !== "available") throw new Error("Unavailable schedule");
  const p = set.programs.find(p => p.filingStatuses.some(s => s === status));
  assert.ok(p);
  const brackets = rows(p.params.brackets);
  return brackets.reduce(
    (sum, b, i) =>
      sum +
      Math.max(0, Math.min(taxable, brackets[i + 1] ? n(brackets[i + 1].from) : Infinity) - n(b.from)) * n(b.rate),
    0,
  );
}

test("Iowa certified calendar-2026 surtaxes replace all 105 changed districts, including Gladbrook–Reinbeck", () => {
  const input = JSON.parse(
    fs.readFileSync(path.join(import.meta.dirname, "inputs/IA-local-income.json.fixture"), "utf8"),
  );
  assert.equal(certified.length, 324);
  // previousPercent retains the 2025 source transcription at the reviewed head, for this change-count audit.
  assert.equal(certified.filter(r => r.previousPercent !== r.total).length, 105);
  const published = source("r1-ia-certified-schools").split("\n");
  for (const row of certified) {
    assert.equal(row.total, row.instructional + row.improvement + row.vppel);
    assert.ok(published.some(l => l.startsWith(`${row.district},`) && Number(l.split(",").at(-1)) === row.total));
    const levy = input.levies.find((l: { key: string }) => l.key === `ia-school-${row.district}`);
    assert.ok(levy, row.district);
    assert.equal(levy.source, "p4-mw-r1-ia-certified-schools");
    assert.equal(levy.calculation.brackets[0].rateFraction, row.total / 100);
  }
  const gladbrook = input.levies.find((l: { key: string }) => l.key === "ia-school-2502");
  assert.equal(certified.find(r => r.district === "2502")?.previousPercent, 2);
  assert.equal(gladbrook.calculation.brackets[0].rateFraction, 0.19);
  assert.equal(Math.round(gladbrook.calculation.baseAtBenchmark * 0.19 * 100) / 100, 417.66);
  const local = state("IA").localIncome;
  assert.equal(local.status, "available");
  if (local.status === "available") assert.equal(n(local.basicEffectivePercentOfGross), 0.09697616166896253);
});

test("Iowa dissolves Orient–Macksburg and reconciles its real blocks to the two official successors", () => {
  const crosswalk = source("r1-ia-boundary-crosswalk")
    .split("\n")
    .filter(l => /^\d{15},/.test(l))
    .map(l => l.split(","));
  assert.equal(crosswalk.length, 185);
  const input = JSON.parse(
    fs.readFileSync(path.join(import.meta.dirname, "inputs/IA-local-income.json.fixture"), "utf8"),
  );
  assert.ok(!input.levies.some((l: { key: string }) => l.key === "ia-school-4978"));
  const totals: Record<string, number> = {};
  for (const [block, residents, , , , , district] of crosswalk) {
    totals[district] = (totals[district] ?? 0) + Number(residents);
    const county = input.counties.find((c: { blocks: { id: string }[] }) => c.blocks.some(b => b.id === block));
    assert.ok(county, block);
    const area = county.areas.find((a: { blockIds: string[] }) => a.blockIds.includes(block));
    assert.ok(area.levyKeys.includes(`ia-school-${district}`), block);
    assert.ok(!area.levyKeys.includes("ia-school-4978"));
  }
  assert.deepEqual(totals, { "2673": 1171, "7056": 82 });
  // EMS is a separate county levy; dissolution cannot remove its residents from that charge.
  assert.ok(input.levies.some((l: { component: string }) => l.component === "county"));
});

test("North Dakota $70,000 per spouse marriage case deducts $16,100, with a $319 credit", () => {
  const p = program(state("ND").incomeTax.credits, "nd-marriage-credit");
  const offset = n(p.params["lower-spouse-standard-deduction"]);
  assert.equal(offset, 16100);
  assert.notEqual(offset, n(p.params["lower-spouse-qualified-income-above"]));
  const taxable = 140000 - offset * 2;
  assert.ok(taxable > n(p.params["joint-taxable-income-above"]));
  assert.ok(70000 > n(p.params["lower-spouse-qualified-income-above"]));
  const singleTaxes = bracketTax("ND", 70000 - offset) + bracketTax("ND", taxable - (70000 - offset));
  assert.ok(Math.abs(singleTaxes - 168.675) < 1e-9);
  const credit = bracketTax("ND", taxable, "married-filing-jointly") - singleTaxes;
  assert.equal(Math.round(Math.min(credit, n(p.params.maximum))), 319);
});

test("Minnesota itemized $5,000 charitable gifts at $100,000 AGI become $4,000", () => {
  const itemized = group(program(state("MN").incomeTax.base, "mn-base").params.itemized);
  const charity = (gifts: number) => Math.max(0, gifts - 100000 * n(itemized["charity-agi-floor"]));
  assert.equal(charity(5000), 4000);
  assert.equal(charity(500), 0);
});

test("Minnesota renter worksheet uses actual $50,000 income and $18,000 rent to return $1,339", () => {
  const p = program(state("MN").housingCredits, "mn-renter-credit");
  const rentTax = 18000 * n(p.params["rent-tax-fraction"]);
  assert.ok(rentTax >= n(p.params["worksheet-rent-tax-from"]));
  assert.equal(n(p.params["worksheet-rent-tax-from"]), 2500);
  assert.equal(p.params["worksheet-income-basis"], "actual-household-income");
  const row = rows(p.params.rows).find(r => n(r.from) <= 50000 && n(r.through) >= 50000);
  assert.ok(row);
  const credit = (income: number) =>
    Math.round(Math.min(n(row.maximum), (rentTax - n(row.threshold) * income) * (1 - n(row.copay))));
  assert.equal(credit(50000), 1339);
  assert.equal(credit(n(row["income-midpoint"])), 1326);
});

test("Minnesota marriage credit is joint-only and Missouri working-family credit excludes separate returns", () => {
  assert.deepEqual(program(state("MN").incomeTax.credits, "mn-marriage").filingStatuses, ["married-filing-jointly"]);
  const statuses = program(state("MO").incomeTax.credits, "mo-working-family").filingStatuses;
  assert.ok(statuses.includes("married-filing-jointly"));
  assert.ok(!statuses.includes("married-filing-separately"));
});

test("Iowa's separate after-tax premium deduction is unavailable to in-scope under-65 adults", () => {
  const p = program(state("IA").incomeTax.base, "ia-base");
  assert.equal(n(p.params["additional-health-deduction-minimum-age"]), 65);
  for (const adultAge of [18, 40, 64])
    assert.equal(adultAge >= n(p.params["additional-health-deduction-minimum-age"]), false);
  assert.match(String(p.params["additional-health-deduction"]), /no separate premium subtraction/);
});

test("Wisconsin subtracts $5,000 after-tax premiums before looking up the sliding standard deduction", () => {
  const p = program(state("WI").incomeTax.base, "wi-base");
  assert.deepEqual(p.params["base-order"], [
    "federal-agi",
    "wisconsin-additions-and-subtractions-including-after-tax-premiums",
    "sliding-standard-deduction",
    "personal-dependent-exemptions",
  ]);
  const agi = 50000 - 5000 * n(p.params["after-tax-health-premium-subtraction-rate"]);
  const row = rows(p.params["standard-deduction-table"]).find(r => n(r.from) <= agi && n(r["through-exclusive"]) > agi);
  assert.ok(row);
  assert.equal(n(row.single), 10944);
  assert.equal(agi - n(row.single) - n(p.params["personal-exemption"]), 33356);
});

test("Kansas newborn gets an extra $2,320 and Indiana first-year child gets $3,000 plus basic exemption", () => {
  const ks = program(state("KS").incomeTax.base, "ks-base").params;
  const ind = program(state("IN").incomeTax.base, "in-base").params;
  const ksExemption = (age: number) =>
    n(ks["dependent-exemption"]) + (age === n(ks["newborn-age"]) ? n(ks["newborn-additional-exemption"]) : 0);
  assert.equal(ksExemption(0), 4640);
  assert.equal(ksExemption(1), 2320);
  const inExemption = (age: number) =>
    n(ind["dependent-exemption"]) +
    n(
      ind[age === n(ind["newborn-age"]) ? "first-year-child-total-exemption" : "qualifying-child-additional-exemption"],
    );
  assert.equal(inExemption(0), 4000);
  assert.equal(inExemption(1), 2500);
});

test("one ITIN dependent disqualifies the entire Kansas EITC even when another SSN child qualifies federally", () => {
  const p = program(state("KS").incomeTax.credits, "ks-eitc");
  assert.equal(p.params["all-listed-persons-require-eligible-ssn"], true);
  const credit = (dependents: { eligibleSsn: boolean }[]) =>
    p.params["all-listed-persons-require-eligible-ssn"] && dependents.some(d => !d.eligibleSsn)
      ? 0
      : 1000 * n(p.params.rate);
  assert.equal(credit([{ eligibleSsn: true }, { eligibleSsn: false }]), 0);
  assert.equal(credit([{ eligibleSsn: true }, { eligibleSsn: true }]), 170);
});

test("Minnesota accepts otherwise qualifying older ITIN children and honors supplied student status", () => {
  const p = program(state("MN").incomeTax.credits, "mn-child-working-family");
  assert.equal(p.params["child-identification-accepts-itin"], true);
  const qualifies = (age: number, fullTimeStudent: boolean, eligibleSsn: boolean) =>
    (eligibleSsn || p.params["child-identification-accepts-itin"] === true) &&
    age >= n(p.params["child-age-exclusive"]) &&
    (age < n(p.params["student-status-required-from-age"]) ||
      (age <= n(p.params["student-status-required-through-age"]) && fullTimeStudent));
  assert.equal(qualifies(18, false, false), true);
  const amounts = p.params["older-child-amounts"];
  assert.ok(Array.isArray(amounts));
  assert.equal(n(amounts[1]), 1020);
  assert.equal(qualifies(18, false, false) ? n(amounts[1]) : 0, 1020);
  assert.equal(qualifies(20, false, true), false);
  assert.equal(qualifies(20, true, false), true);
  assert.equal(qualifies(24, true, true), false);
  const ind = program(state("IN").incomeTax.base, "in-base").params;
  const inAdditional = (age: number, fullTimeStudent: boolean) =>
    age < n(ind["student-status-required-from-age"]) ||
    (age <= n(ind["student-status-required-through-age"]) && fullTimeStudent)
      ? n(ind["qualifying-child-additional-exemption"])
      : 0;
  assert.equal(inAdditional(20, false), 0);
  assert.equal(inAdditional(20, true), 1500);
});

test("Kansas bracket arithmetic is above $100,000, while the inclusive $100,000 table result is $5,491", () => {
  const p = program(state("KS").incomeTax.schedule, "ks-schedule-single");
  assert.equal(n(p.params["tax-table-through"]), 100000);
  assert.ok(Math.abs(bracketTax("KS", 100050) - 5495.39) < 1e-9);
  const tableMidpoint = Math.ceil(100000 / 50) * 50 - 25;
  assert.equal(tableMidpoint, 99975);
  assert.equal(Math.round(bracketTax("KS", tableMidpoint)), 5491);
  assert.ok(/99,951\s+100,000\s+5,491/.test(source("ks-instructions")));
});

test("Michigan sales state rate cites Treasury and every untaxed Missouri local area cites the state inventory", () => {
  assert.deepEqual(datum(state("MI").sales.stateRate).evidence.sources, ["p4-mw-r1-mi-sales"]);
  assert.equal(n(state("MI").sales.stateRate), 6);
  assert.match(source("r1-mi-sales"), /michigan.gov\/taxes/);
  const input = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "inputs/MO-local-income.json"), "utf8"));
  for (const county of input.counties)
    for (const area of county.areas) if (!area.levyKeys.length) assert.equal(area.noLevySource, "p4-mw-mo-local");
  assert.match(source("mo-local"), /St\. Louis|St Louis/);
});

test("Kansas $11,480 head-of-household total and Wisconsin finite sentinels are explicitly derived", () => {
  const ks = group(program(state("KS").incomeTax.base, "ks-base").params["personal-exemption"]);
  assert.equal(n(ks["head-of-household"]), 9160 + 2320);
  assert.equal(datum(ks["head-of-household"]).evidence.estimated, true);
  assert.match(datum(ks["head-of-household"]).evidence.derivation ?? "", /9,160.*2,320/);
  const wi = program(state("WI").housingCredits, "wi-homestead");
  for (const key of ["table-a", "table-b"]) {
    const last = rows(wi.params[key]).at(-1);
    assert.ok(last);
    assert.equal(n(last["through-exclusive"]), Number.MAX_SAFE_INTEGER);
    assert.equal(datum(last["through-exclusive"]).evidence.estimated, true);
    assert.match(datum(last["through-exclusive"]).evidence.derivation ?? "", /Synthetic exclusive sentinel/);
  }
});

test("all twelve states preserve dependent-care and narrow-population credits as sourced deferred programs", () => {
  let total = 0;
  for (const code of codes) {
    const s = state(code);
    const sets: ProgramSet[] = [s.incomeTax.credits, s.housingCredits];
    const deferred = sets
      .flatMap(set => (set.status === "available" ? set.programs : []))
      .filter(p => p.params["not-yet-modelled"] === true);
    assert.ok(deferred.length >= 2, code);
    assert.ok(
      deferred.some(p => p.id === `${code.toLowerCase()}-dependent-care-deferred`),
      code,
    );
    for (const p of deferred) {
      assert.equal(p.program, "deferred-credit-parameters");
      assert.ok(p.evidence.sources.length);
      assert.deepEqual(p.effective, { from: "2026-01-01", through: "2026-12-31" });
    }
    total += deferred.length;
  }
  assert.equal(total, 77);
  const wi = program(state("WI").incomeTax.credits, "wi-dependent-care-deferred").params;
  assert.equal(n(wi["expense-cap-one"]), 10000);
  assert.equal(n(wi["second-phaseout-start-joint"]), 150000);
  const ne = program(state("NE").incomeTax.credits, "ne-dependent-care-deferred").params;
  assert.equal(n(ne["maximum-federal-rate"]), 1);
  assert.equal(n(ne["nonrefundable-federal-rate"]), 0.25);
  const mo = program(state("MO").housingCredits, "mo-property-relief-deferred").params;
  assert.equal(n(mo["owner-maximum"]), 1550);
  assert.equal(n(mo["renter-maximum"]), 1055);
});
