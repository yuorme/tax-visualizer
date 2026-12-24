import { readFileSync } from "node:fs";
import test from "node:test";
import { context, preview } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { UsScenario } from "../../../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("NE");

const ctx = context();
const ne = preview("NE", ctx);
const evidence = readEvidence("NE");
const samples = assert.cases(new Set(["NE"]), ne.launch, ctx.data);

function price(scenario: UsScenario) {
  const result = calculateHousehold(scenario, {
    ...ctx.data,
    jurisdictions: ctx.data.jurisdictions.filter(j => j.jurisdiction === scenario.home),
  }).results[0];
  assert.equal(result.tax.status, "complete");
  return result.tax.netYearlyTax;
}

// 2025 Lincoln district 1. A different documented net bill uses the p809 example parcel.
function collegePayment(assessed: number) {
  const college = assessed * 0.0002;
  return Math.round(college - (assessed * 0.00119 * 0.02) / 1.666284);
}

const usualPayment = collegePayment(279200);
const schoolCredit = (0.00901141 + 0.00014183 + 0.0001) * (120579124.81 / 425299169.74);
const editedPayment = collegePayment(6000 / (0.01666284 - 0.00119 - schoolCredit));

test("NE Form PTC counts all remittances once and distinguishes a blank from zero", () => {
  assert.equal(usualPayment, 52);
  assert.equal(editedPayment, 87);
  for (const id of ne.launch.editableInputs.profiles) {
    const profile = ne.launch.profiles.find(p => p.id === id);
    assert.ok(profile);
    const scenario = profileScenario(profile, "owner", "US-NE");
    assert.equal(scenario.homeOverrides?.nePtcQualifiedPaid, usualPayment);
    scenario.homeOverrides = { home: "US-NE", year: 2026, annualPropertyBill: 6000 };
    const column = ctx.data.jurisdictions.filter(j => j.jurisdiction === "US-NE");
    const result = calculateHousehold(scenario, { ...ctx.data, jurisdictions: column }).results[0];
    assert.equal(result.incomeTax.status, "incomplete");
    assert.ok(result.incomeTax.gaps.some(g => g.path === "nePtcQualifiedPaid"));
    scenario.homeOverrides.nePtcQualifiedPaid = 0;
    const zero = price(scenario);
    const payments: number[] = [editedPayment, 259 + 275 + 119 + 247];
    for (const amount of payments) {
      scenario.homeOverrides.nePtcQualifiedPaid = amount;
      assert.ok(assert.within(zero - price(scenario), amount, 0.001));
    }
  }
});

test("NE certified children, denial and partial reservation on both tenures", () => {
  let count = 0;
  for (const { input: r, result } of samples) {
    assert.check(["NE", r.profile, r.tenure].join("/"));
    const profile = ne.launch.profiles.find(p => p.id === r.profile);
    assert.ok(profile);
    const s = profileScenario(profile, r.tenure, "US-NE");
    const care = ["hoh-child-care", "mfj-child-care"].includes(r.profile);
    const applies = care || ["hoh-eitc-two-children", "mfj-eitc-two-children"].includes(r.profile);
    const unit = s.filingUnit;
    const earnings = unit.adults.reduce((sum, a) => sum + a.grossAnnualWages, 0);
    const ids = unit.dependents.filter(d => d.age <= 5).map(d => d.id);
    assert.equal(result.incomeTax.status, "complete");
    const credits = result.incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits);
    const credit = (id: string) => credits.find(c => c.programId === id)?.amount;
    assert.equal(credit("ne-community-college-credit"), r.tenure === "owner" ? usualPayment : 0);
    if (!applies) {
      assert.equal(credit("ne-childcare-parent"), 0);
      continue;
    }
    count++;
    assert.deepEqual(unit.neForm7203CertifiedChildIds, ids);
    assert.equal(unit.neForm7203ReservedAmount, 2000);
    for (const child of unit.dependents.filter(d => ids.includes(d.id))) {
      assert.equal(child.neParentOrLegalGuardian, true);
      assert.equal(child.neQualifyingCareProgram, care);
    }
    const magi = earnings - 7471;
    assert.ok(care || magi <= (unit.adults.length === 1 ? 27320 : 33000));
    const award = ids.length * (magi <= 75000 ? 2000 : 1000);
    assert.equal(award, 2000);
    assert.equal(credit("ne-childcare-parent"), award);
    const full = price(s);
    for (const reservation of [0, 737]) {
      unit.neForm7203ReservedAmount = reservation;
      if (!reservation) delete unit.neForm7203CertifiedChildIds;
      assert.ok(assert.within(price(s) - full, award - reservation, 0.001));
      unit.neForm7203CertifiedChildIds = ids;
    }
    if (care) {
      unit.neForm7203ReservedAmount = 2000;
      for (const child of unit.dependents) child.neQualifyingCareProgram = false;
      assert.ok(assert.within(price(s) - full, award, 0.001));
    }
  }
  assert.equal(count, 8);
});

test("NE omitted payroll zero and wrong PTC line fail independently", () => {
  const sample = samples.find(({ input: r }) => r.profile === "single" && r.tenure === "owner");
  assert.ok(sample);
  for (const [field, value] of [
    ["ne-other-worker-payroll", ""],
    ["ne-community-college-credit", "56.0000"],
  ]) {
    const tables = structuredClone(ne.tables);
    const row = tables.hand.get("NE/single/owner");
    assert.ok(row);
    row[field] = value;
    assert.equal(acceptsRun(scoreCase(sample, tables, evidence)), false, field);
  }
});

test("Kansas K-40H actual receipts and the independent advance settlement", () => {
  for (const [profileId, received, zeroAward, paidAward] of [
    ["hoh-child-care", 9902, 35, 35],
    ["hoh-eitc-two-children", 7152, 385, 140],
    ["mfj-eitc-two-children", 7152, 245, 35],
  ] as const) {
    const p = ctx.launch.profiles.find(p => p.id === profileId);
    assert.ok(p);
    const s = profileScenario(p, "owner", "US-KS");
    const tax = (receipt: number) =>
      price({ ...s, homeOverrides: { year: 2026, home: "US-KS", ksHomestead: { federalEitcReceived: receipt } } });
    const none = tax(44432);
    assert.ok(assert.within(none - tax(0), zeroAward, 0.001));
    assert.ok(assert.within(none - tax(received), paidAward, 0.001));
    if (profileId === "hoh-child-care") assert.equal(tax(9903), none);
  }
  const p = ctx.launch.profiles.find(p => p.id === "mfj-two-children");
  assert.ok(p);
  const s = profileScenario(p, "owner", "US-KS");
  const net = (advance: number) =>
    price({ ...s, homeOverrides: { home: "US-KS", year: 2026, annualPropertyBill: 6000, ksRefundAdvance: advance } });
  assert.ok(assert.within(net(385) - net(0), 385, 0.001));
});

// p736-ks-ne.md. Only the two editable wage profiles reach these table bands.
const ksTable = readFileSync(
  new URL("../../../../../docs/verification/2026/sources/p736-ks-ne-table.txt", import.meta.url),
  "utf8",
)
  .replaceAll(",", "")
  .split("\n")
  .flatMap(line => [...line.matchAll(/(\d+) (\d+) (\d+) (\d+)/g)].map(m => m.slice(1).map(Number)));
function editedTotal(s: UsScenario, edit: string) {
  const ks = s.home === "US-KS";
  const joint = s.filingUnit.adults.length === 2;
  const owner = s.tenure === "owner";
  const gross = joint ? 100000 : 60000;
  const adults = joint ? 2 : 1;
  const health = edit === "health-premium" ? 0 : joint ? 7471 : 1672;
  const covered = gross - health;
  const agi = covered - (edit === "traditional-401k" ? 10000 * adults : 0);
  // IRS optional sales table, income bands 40/50/60 thousand or 70/90/100 thousand.
  const band = joint ? (agi < 80000 ? 0 : agi < 100000 ? 1 : 2) : agi < 50000 ? 0 : agi < 60000 ? 1 : 2;
  const cell = (joint ? (ks ? [1199, 1307, 1375] : [967, 1060, 1119]) : ks ? [710, 765, 813] : [598, 647, 691])[band];
  const sales =
    (edit === "taxable-spending" ? 30000 : cell / (ks ? 0.065 : 0.055)) *
    (edit === "sales-rate" ? 0.09 : ks ? 0.0869 : 0.0698);
  const miles = edit === "driving-distance" ? 15000 : adults * (ks ? 15816.08499593184 : 13122.681935921082);
  const fuel = edit === "no-gasoline" ? 0 : ((miles * 1.609344 * 0.09) / 3.785411784) * (0.184 + (ks ? 0.2503 : 0.327));
  const local = gross * (edit === "county-rate" ? 0.01 : edit === "city-rate" ? 0.015 : 0);
  const value = edit === "home-value" ? 500000 : ks ? 252600 : 279200;
  const bill = !owner
    ? 0
    : edit.startsWith("property-bill")
      ? 6000
      : value * (ks ? 3018555000 / 244960807700 : 2240566000 / 176913024300);
  // The home-value edit leaves the actual prior assessment and payment alone.
  const ptc =
    ks || !owner
      ? 0
      : edit === "ne-ptc-qualified-paid"
        ? 259
        : edit.startsWith("property-bill")
          ? editedPayment
          : usualPayment;
  const expenses = edit === "medical-expenses" ? 15000 : edit === "health-premium" ? 3000 * adults : 0;
  const mortgage = edit === "mortgage-interest" ? 15000 : 0;
  const gifts = edit === "charitable-gifts" ? 8000 : 0;
  const other = mortgage + Math.max(0, expenses - 0.075 * agi) + Math.max(0, gifts - 0.005 * agi);
  const saver = joint && edit === "traditional-401k" ? 400 : 0;
  function statePayment(itemized: number) {
    if (ks) {
      const medical = Math.max(0, expenses - Math.round(0.075 * agi));
      const deduction = Math.max(
        joint ? 8240 : 3605,
        Math.round(bill) + mortgage + medical + Math.round(Math.max(0, gifts - 0.005 * agi)),
      );
      const taxable = agi - deduction - (joint ? 18320 + 2 * 2320 : 9160);
      const row = ksTable.find(([low, high]) => low <= taxable && taxable <= high);
      assert.ok(row, String(taxable));
      return row[joint ? 3 : 2];
    }
    const taxable = agi - Math.max(joint ? 17700 : 8850, Math.round(itemized));
    const bands = joint
      ? [
          [79800, 3029.16, 0.0455],
          [49530, 1651.88, 0.0455],
          [8250, 202.95, 0.0351],
        ]
      : [
          [39900, 1514.58, 0.0455],
          [24760, 825.71, 0.0455],
          [4130, 101.6, 0.0351],
        ];
    const bracket = bands.find(([floor]) => taxable > floor);
    assert.ok(bracket);
    const [floor, base, rate] = bracket;
    return Math.round(base + (taxable - floor) * rate) - 176 * (joint ? 4 : 1);
  }
  const totals = ["standard", "sales", "income"].map(election => {
    const payment = statePayment(election === "standard" ? 0 : other + bill + (election === "sales" ? sales : 0));
    const deduction =
      election === "standard"
        ? (joint ? 32200 : 16100) + Math.min(gifts, 1000 * adults)
        : other + bill + (election === "sales" ? sales : payment + local);
    const midpoint = Math.floor((agi - deduction) / 50) * 50 + 25;
    const fed = Math.round(1240 * adults + 0.12 * (midpoint - 12400 * adults)) - saver - (joint ? 4400 : 0);
    return fed + payment - ptc;
  });
  return Math.min(...totals) + covered * 0.0765 + local + sales + bill + fuel;
}

for (const home of ["US-KS", "US-NE"] as const)
  test(`${home} all offered signed editor totals`, () => {
    const launch = home === "US-NE" ? ne.launch : ctx.launch;
    const failures: string[] = [];
    let n = 0;
    for (const id of launch.editableInputs.profiles) {
      const profile = launch.profiles.find(p => p.id === id);
      assert.ok(profile);
      for (const tenure of profile.tenures)
        for (const edit of launch.editableInputs.edits) {
          if (!offered(edit, id, tenure, home)) continue;
          const s = profileScenario(profile, tenure, home);
          const claim: NonNullable<typeof profile.caseFacts>[number] | undefined = profile.caseFacts?.find(
            c => c.edit === edit.id && c.tenure === tenure && c.jurisdiction === home,
          );
          if (claim?.homeOverrides) s.homeOverrides = { ...s.homeOverrides, ...claim.homeOverrides };
          if (home === "US-KS" && id === "mfj-two-children" && edit.id === "property-bill")
            assert.equal(s.homeOverrides?.ksPriorYearRefundAwarded, false);
          const edited = editedScenario(s, edit);
          assert.ok(!("invalid" in edited));
          const expected = editedTotal(edited, edit.id);
          const actual = price(edited);
          if (!assert.within(actual, expected, 0.01)) failures.push([id, tenure, edit.id, expected, actual].join(" "));
          n++;
        }
    }
    assert.equal(n, home === "US-KS" ? 58 : 60);
    assert.deepEqual(failures, []);
  });
