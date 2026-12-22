import assert from "node:assert/strict";
import test from "node:test";
import materiality from "../../../data/us/materiality.json" with { type: "json" };
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { checkJurisdiction, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { input } from "../p6c-sc/helpers.ts";
import { child, household, near, year } from "../p414-south-central/production.ts";
import eligibility from "../p1023/eligibility.json" with { type: "json" };
import golden from "../p1023/golden.json" with { type: "json" };

const { property, sales } = eligibility;
const launch = loadProfiles(2026);
const profile = launch.profiles.find(p => p.id === "single-eitc");
assert.ok(profile);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => ["US-OH", "US-OK"].includes(j.jurisdiction)) };

function editor(s: UsScenario, destination?: UsScenario["home"]) {
  const view = viewSchema.parse({ destination });
  const estimate = topicEstimate({ scenario: s, destination }, data);
  const column = destination ? estimate.destination : estimate.home;
  assert.equal(column.status, "available");
  const fields = fieldsFor("Household", s, view, estimate).filter(f => f.id.startsWith("ok"));
  return {
    tax: column.tax,
    ids: fields.map(f => f.id),
    fields,
    enter(id: string, text: string) {
      const field = fields.find(f => f.id === id);
      assert.ok(field?.alwaysEditable && field.set, id);
      applyTopicPending("Household", s, view, new Map([[id, text]]));
      assert.deepEqual(parseScenario(JSON.parse(JSON.stringify(s))).filingUnit, s.filingUnit);
    },
    withheld(path: string) {
      assert.equal(column.tax.netYearlyTax, null);
      assert.equal(column.tax.eligibleForRanking, false);
      assert.ok(estimate.okRelief.gaps.includes(path), path);
    },
  };
}

const federal = "okReceived-federal";
const state = "okReceived-oklahoma";

function residenceCase(
  tenure: UsScenario["tenure"],
  received: NonNullable<UsScenario["filingUnit"]["okEitcReceived"]>,
) {
  const s = household("US-OK", {
    wages: [48000],
    tenure,
    dependents: [child(8, { monthsInHome: 7 })],
    ...(tenure === "owner" && { overrides: { annualPropertyBill: 500, propertyReliefAlreadyIncluded: true } }),
  });
  s.filingUnit.okEitcReceived = received;
  return s;
}

// Complete the unanswered OK questions independently. On these standard-deduction
// households the receipt endpoints cover maximum relief and no relief. Check
// the combined range, including both claims and each claimed child's domicile.
function checkExposure(s: UsScenario) {
  const unit = s.filingUnit;
  const possibilities = <T>(entered: T | undefined, options: T[]) => (entered === undefined ? options : [entered]);
  const amounts = (entered?: number) => possibilities(entered, [0, 51000]);
  const claims = possibilities(unit.okSalesClaim, ["ordinary", "disability", "excluded"] as const);
  const owners =
    s.tenure === "owner" ? possibilities(unit.okPropertyClaim, ["eligible", "excluded"] as const) : [undefined];
  let families: (typeof unit.dependents)[] = [[]];
  for (const d of unit.dependents)
    families = families.flatMap(family =>
      possibilities(d.okSalesResident, [true, false]).map(okSalesResident => [...family, { ...d, okSalesResident }]),
    );
  const totals: number[] = [];
  for (const okSalesClaim of claims)
    for (const okPropertyClaim of owners)
      for (const dependents of families)
        for (const federal of amounts(unit.okEitcReceived?.federal))
          for (const oklahoma of amounts(unit.okEitcReceived?.oklahoma))
            for (const okOtherReceipts of amounts(unit.okOtherReceipts)) {
              const filingUnit = {
                ...unit,
                dependents,
                okSalesClaim,
                okPropertyClaim,
                okOtherReceipts,
                okEitcReceived: { federal, oklahoma },
              };
              const result = calculateHousehold({ ...s, filingUnit }, data).results.find(
                r => r.jurisdiction === "US-OK",
              );
              assert.ok(result?.tax.eligibleForRanking);
              totals.push(result.tax.netYearlyTax);
            }
  const low = Math.min(...totals);
  const high = Math.max(...totals);
  const { tax } = editor(s);
  if (high - low <= materiality.annualTaxUsd) {
    assert.equal(tax.eligibleForRanking, true, `unnecessary hold for totals ${low} to ${high}`);
    assert.ok(Math.max(high - tax.netYearlyTax, tax.netYearlyTax - low) <= materiality.annualTaxUsd);
  } else {
    assert.equal(tax.eligibleForRanking, false, `unresolved totals ${low} to ${high}`);
  }
  return { low, high };
}

test("actual receipts above the highest 538-S limit settle the return before residence or owner eligibility", () => {
  const owner = residenceCase("owner", { federal: 2001 });
  assert.deepEqual(checkExposure(owner), { low: 6446, high: 6446 });
  assert.equal(editor(owner).tax.netYearlyTax, 6446);
  for (const topic of ["Household", "Retirement"] as const) {
    const estimate = topicEstimate({ scenario: owner }, data);
    const ids = fieldsFor(topic, owner, viewSchema.parse({}), estimate)
      .filter(f => f.id.startsWith("ok"))
      .map(f => f.id);
    assert.deepEqual(ids, [federal]);
  }
  for (const tenure of ["owner", "renter"] as const) {
    for (const paid of [{ oklahoma: 2000.5 }, { federal: 1999.25, oklahoma: 1.25 }]) {
      const s = residenceCase(tenure, paid);
      checkExposure(s);
      assert.equal(editor(s).tax.netYearlyTax, tenure === "owner" ? 6446 : 5946);
    }
    const below = residenceCase(tenure, { federal: 1999.24, oklahoma: 1.25 });
    editor(below).withheld("okSalesResident");
    const { low, high } = checkExposure(below);
    assert.equal(high - low, 80);
  }
});

test("a settled preliminary Schedule A estimate still uses current awards independently of filed payments", () => {
  const credits = createStateCreditCalculator({ federalData: year.federal });
  const filed = input(
    {
      id: "538-S residence",
      jurisdiction: "US-OK",
      income: 48000,
      ownerTax: 500,
      childAges: [8],
      childMonths: [7],
      federalEitc: 570,
      federalChild: 2200,
      tax: 1571,
      net: 1461,
      expected: {},
    },
    year,
  );
  assert.equal(filed.federal.pass, "final");
  const preliminary = { pass: "preliminary" as const, linesBeforeIncomeTaxSalt: filed.federal.lines };
  const unit = filed.filingUnit;
  for (const federal of [filed.federal, preliminary]) {
    unit.okEitcReceived = { federal: 2000 };
    delete unit.dependents[0].okSalesResident;
    const unresolved = credits({ ...filed, federal });
    assert.equal(unresolved.status, "incomplete");
    assert.equal(unresolved.gaps[0].path, "okSalesResident");
    unit.okEitcReceived = { federal: 2001 };
    for (const resident of [undefined, false, true]) {
      if (resident !== undefined) unit.dependents[0].okSalesResident = resident;
      const result = credits({ ...filed, federal });
      assert.equal(result.status, "complete");
      const relief = federal.pass === "preliminary" && resident ? 80 : 0;
      assert.equal(result.value.returnLines["credit:ok-sales-relief:applied"], relief);
      assert.equal(result.value.netIncomeTax, 1461 - relief);
    }
  }
});

test("538-S can be settled by declining the claim or by one payment without placeholder zeros", () => {
  const low = household("US-OK", { wages: [15000] });
  editor(low).withheld("okEitcReceived");
  editor(low).enter("okSalesClaim", "excluded");
  assert.equal(editor(low).tax.netYearlyTax, 930.5);
  assert.equal(low.filingUnit.okEitcReceived, undefined);
  assert.equal(low.filingUnit.okOtherReceipts, undefined);

  const high = household("US-OK", { wages: [sales.wages] });
  editor(high).enter("okSalesClaim", "disability");
  editor(high).withheld("okOtherReceipts");
  editor(high).enter(federal, "2");
  near(editor(high).tax.netYearlyTax, sales.ordinary.annual, "federal payment alone");
  assert.deepEqual(high.filingUnit.okEitcReceived, { federal: 2 });
  assert.equal(high.filingUnit.okOtherReceipts, undefined);
});

test("each Oklahoma gap exposes every single answer that can settle the return", () => {
  const renter = (wages: number) => household("US-OK", { wages: [wages] });
  const disability = renter(sales.wages);
  disability.filingUnit.okSalesClaim = "disability";
  const family = household("US-OK", { wages: [24000], dependents: [child(8, { monthsInHome: 7 })] });
  Object.assign(family.filingUnit, {
    okSalesClaim: "ordinary",
    okOtherReceipts: 0,
    okEitcReceived: { federal: 0, oklahoma: 0 },
  });
  // A full year in the home presumes Oklahoma residence. Overriding that
  // presumption can settle the ordinary claim even with both payments unknown.
  const presumed = structuredClone(family);
  presumed.filingUnit.dependents[0].monthsInHome = 12;
  delete presumed.filingUnit.okEitcReceived;
  const owner = household("US-OK", {
    wages: [0],
    tenure: "owner",
    overrides: { annualPropertyBill: 116, propertyReliefAlreadyIncluded: true },
  });
  owner.filingUnit.okSalesClaim = "excluded";
  const eligible = structuredClone(owner);
  eligible.filingUnit.okPropertyClaim = "eligible";
  const partial = structuredClone(eligible);
  partial.filingUnit.okOtherReceipts = property.other;
  partial.filingUnit.okEitcReceived = { oklahoma: 0 };
  const cases: [string, UsScenario][] = [
    ["okSalesResident", residenceCase("owner", { federal: 2000 })],
    ["okSalesClaim", renter(sales.wages)],
    ["okSalesResident", family],
    ["okOtherReceipts", disability],
    ["okEitcReceived", renter(15000)],
    ["okEitcReceived", presumed],
    ["okPropertyClaim", owner],
    ["okOtherReceipts", eligible],
    ["okEitcReceived", partial],
  ];
  for (const [gap, s] of cases) {
    editor(s).withheld(gap);
    checkExposure(s);
    const estimate = topicEstimate({ scenario: s }, data);
    const view = viewSchema.parse({});
    // Probe the engine with each answer independently of the editor's visibility rules.
    const answers: [string, string, Partial<UsScenario["filingUnit"]>][] = [];
    for (const okSalesClaim of ["ordinary", "disability", "excluded"] as const)
      answers.push(["okSalesClaim", okSalesClaim, { okSalesClaim }]);
    if (s.tenure === "owner")
      for (const okPropertyClaim of ["eligible", "excluded"] as const)
        answers.push(["okPropertyClaim", okPropertyClaim, { okPropertyClaim }]);
    if (s.filingUnit.dependents.length)
      for (const okSalesResident of [true, false])
        answers.push([
          "okSalesResident-1",
          String(okSalesResident),
          {
            dependents: [{ ...s.filingUnit.dependents[0], okSalesResident }],
          },
        ]);
    for (const amount of [0, 2, 51000]) {
      answers.push(["okOtherReceipts", String(amount), { okOtherReceipts: amount }]);
      for (const key of ["federal", "oklahoma"] as const)
        answers.push([
          `okReceived-${key}`,
          String(amount),
          {
            okEitcReceived: { ...s.filingUnit.okEitcReceived, [key]: amount },
          },
        ]);
    }
    let decisive = 0;
    for (const [id, text, answer] of answers) {
      const direct = structuredClone(s);
      Object.assign(direct.filingUnit, answer);
      const expected = calculateHousehold(direct, data).results.find(r => r.jurisdiction === "US-OK")?.tax;
      assert.ok(expected);
      if (!expected.eligibleForRanking) continue;
      decisive++;
      for (const topic of ["Household", "Retirement"] as const) {
        const draft = structuredClone(s);
        const field = fieldsFor(topic, draft, view, estimate).find(f => f.id === id);
        assert.ok(field?.alwaysEditable && field.set, `${topic}: ${gap} hides ${id}=${text}`);
        if (field.choices) assert.ok(field.choices.some(([value]) => value === text));
        applyTopicPending(topic, draft, view, new Map([[id, text]]));
        assert.deepEqual(draft.filingUnit, direct.filingUnit);
        assert.equal(editor(draft).tax.netYearlyTax, expected.netYearlyTax);
      }
    }
    assert.ok(decisive > 0, gap);
  }
});

test("only federally claimed dependents with eligible SSNs get a 538-S residence question", () => {
  const s = household("US-OK", {
    wages: [24000],
    dependents: [
      child(8, { monthsInHome: 7 }),
      child(19, { eligibleSsn: false, otherDependentCreditEligible: true }),
      child(20, { otherDependentCreditEligible: false }),
    ],
  });
  editor(s).withheld("okSalesResident");
  assert.deepEqual(
    editor(s).ids.filter(id => id.startsWith("okSalesResident")),
    ["okSalesResident-1"],
  );
});

for (const tenure of profile.tenures) {
  const base = profileScenario(profile, tenure, "US-OK");
  test(`538-S ${tenure} requires both actual payments and preserves cents`, () => {
    const s = structuredClone(base);
    // Start with all three questions unanswered, before the wave 7 claim history.
    delete s.filingUnit.okSalesClaim;
    delete s.filingUnit.okOtherReceipts;
    delete s.filingUnit.okEitcReceived;
    const current = () => editor(s);
    current().withheld("okEitcReceived");
    assert.ok(!current().ids.includes("okPropertyClaim"));
    current().enter(state, "0");
    current().withheld("okEitcReceived");
    current().enter(federal, "0");
    const zero = golden.find(g => g.name === "zero history");
    assert.ok(zero?.[tenure]);
    assert.equal(current().tax.eligibleForRanking, true);
    assert.equal(current().tax.netYearlyTax?.toFixed(2), zero[tenure].toFixed(2));
    current().enter(state, "");
    current().withheld("okEitcReceived");
    current().enter(federal, "4999.24");
    current().enter(state, "1.25");
    assert.deepEqual(s.filingUnit.okEitcReceived, { federal: 4999.24, oklahoma: 1.25 });
    assert.equal(current().tax.netYearlyTax?.toFixed(2), zero[tenure].toFixed(2));
    current().enter(federal, "4999.25");
    assert.equal(current().tax.netYearlyTax?.toFixed(2), zero[tenure].toFixed(2));
    current().enter(federal, "6671.24");
    assert.equal(current().tax.netYearlyTax?.toFixed(2), zero[tenure].toFixed(2));
    current().enter(federal, "6671.25");
    current().withheld("okSalesClaim");
    current().enter("okSalesClaim", "ordinary");
    const paid = golden.find(g => g.name === "prior federal maximum");
    assert.ok(paid?.[tenure]);
    assert.equal(current().tax.netYearlyTax?.toFixed(2), paid[tenure].toFixed(2));
    current().enter(federal, "7152");
    current().enter(state, "0");
    assert.equal(current().tax.netYearlyTax?.toFixed(2), paid[tenure].toFixed(2));
  });
}

test("538-S eligibility changes the signed total and clearing restores the hold", () => {
  const s = household("US-OK", { wages: [sales.wages] });
  s.filingUnit.okEitcReceived = { federal: 0, oklahoma: 0 };
  s.filingUnit.okOtherReceipts = 0;
  editor(s).withheld(sales.gap);
  for (const claim of ["ordinary", "disability"] as const) {
    editor(s).enter("okSalesClaim", claim);
    near(editor(s).tax.netYearlyTax, sales[claim].annual, claim);
  }
  editor(s).enter("okSalesClaim", "");
  editor(s).withheld(sales.gap);
});

test("538-H asks only owners with a material refund, then shares the two payment entries", () => {
  for (const row of property.cases) {
    const s = household("US-OK", {
      wages: [0],
      tenure: "owner",
      overrides: { annualPropertyBill: row.bill, propertyReliefAlreadyIncluded: true },
    });
    Object.assign(s.filingUnit.adults[0], { age: 64, januaryFirstBirthday: true });
    s.seniorResidence = "launch-2026";
    s.filingUnit.okSalesClaim = "excluded";
    if (!row.gap) {
      s.filingUnit.okOtherReceipts = property.other;
      assert.deepEqual(checkExposure(s), { low: row.zero, high: row.missing });
      assert.equal(editor(s).tax.netYearlyTax, row.missing);
      assert.ok(!editor(s).ids.includes("okPropertyClaim"));
      assert.ok(!editor(s).ids.includes(federal));
      continue;
    }
    editor(s).withheld("okPropertyClaim");
    assert.equal(editor(s).fields.find(f => f.id === "okPropertyClaim")?.effective, "Unconfirmed");
    editor(s).enter("okPropertyClaim", "eligible");
    editor(s).withheld("okOtherReceipts");
    editor(s).enter("okOtherReceipts", String(property.other));
    editor(s).withheld(row.gap);
    editor(s).enter(state, "0");
    editor(s).withheld(row.gap);
    editor(s).enter(federal, "0");
    assert.equal(editor(s).tax.netYearlyTax, row.zero);
    editor(s).enter(federal, String(property.federal));
    assert.equal(editor(s).tax.netYearlyTax, row.paid);
    editor(s).enter(federal, "");
    editor(s).withheld(row.gap);
  }
});

test("Oklahoma questions follow the selected comparison and skip settled claims", () => {
  const s = household("US-OH", { wages: [15000] });
  assert.deepEqual(editor(s).ids, []);
  const comparison = () => editor(s, "US-OK");
  comparison().withheld("okEitcReceived");
  comparison().enter(federal, "0");
  comparison().enter(state, "0");
  assert.equal(comparison().tax.eligibleForRanking, true);
  assert.deepEqual(editor(s).ids, []);
  assert.deepEqual(editor(household("US-OK", { wages: [90000] })).ids, []);
  const excluded = household("US-OK", { wages: [15000] });
  excluded.filingUnit.okSalesClaim = "excluded";
  assert.deepEqual(editor(excluded).ids, ["okSalesClaim"]);
  const partial = household("US-OK", { wages: [sales.wages] });
  partial.filingUnit.okEitcReceived = { federal: 1.5 };
  assert.deepEqual(editor(partial).ids, [federal]);
});

test("publication names each missing payment at home and away, including after a partial entry", () => {
  const p = structuredClone(profile);
  assert.ok(p);
  p.tenures = ["renter"];
  delete p.caseFacts;
  const paths = () =>
    checkJurisdiction(
      data,
      {
        ...launch,
        profiles: [p],
        editableInputs: { profiles: [], edits: [] },
      },
      "US-OK",
    )
      .findings.filter(f => f.check === "complete")
      .map(f => [f.view, f.path]);
  const expected = (...keys: string[]) => ["home", "column:US-OH"].flatMap(view => keys.map(k => [view, k]));
  assert.deepEqual(paths(), expected("okEitcReceived.federal", "okEitcReceived.oklahoma"));
  p.filingUnit.okEitcReceived = { federal: 0 };
  assert.deepEqual(paths(), expected("okEitcReceived.oklahoma"));
  p.filingUnit.okEitcReceived = { oklahoma: 0 };
  assert.deepEqual(paths(), expected("okEitcReceived.federal"));
  p.filingUnit.okEitcReceived.federal = 0;
  assert.deepEqual(paths(), []);
  p.filingUnit.okEitcReceived.federal = 7152;
  assert.deepEqual(paths(), expected("okSalesClaim"));
  p.filingUnit.okSalesClaim = "ordinary";
  assert.deepEqual(paths(), []);
});

test("publication tracks 538-H eligibility, other receipts and the missing payment independently", () => {
  const p = structuredClone(profile);
  assert.ok(p);
  p.tenures = ["owner"];
  Object.assign(p.filingUnit.adults[0], {
    grossAnnualWages: 0,
    age: 64,
    januaryFirstBirthday: true,
    annualHealthPremium: 0,
  });
  p.filingUnit.okSalesClaim = "excluded";
  p.caseFacts = [
    {
      jurisdiction: "US-OK",
      tenure: "owner",
      homeOverrides: { home: "US-OK", year: 2026, annualPropertyBill: 116, propertyReliefAlreadyIncluded: true },
    },
  ];
  const paths = () =>
    checkJurisdiction(
      { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === "US-OK") },
      {
        ...launch,
        profiles: [p],
        editableInputs: { profiles: [], edits: [] },
      },
      "US-OK",
    )
      .findings.filter(f => f.check === "complete")
      .map(f => f.path);
  assert.deepEqual(paths(), ["okPropertyClaim"]);
  p.filingUnit.okPropertyClaim = "eligible";
  assert.deepEqual(paths(), ["okOtherReceipts"]);
  p.filingUnit.okOtherReceipts = property.other;
  p.filingUnit.okEitcReceived = { federal: 0 };
  assert.deepEqual(paths(), ["okEitcReceived.oklahoma"]);
  p.filingUnit.okEitcReceived.oklahoma = 0;
  assert.deepEqual(paths(), []);
});
