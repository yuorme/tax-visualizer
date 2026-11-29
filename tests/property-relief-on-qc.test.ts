// Property-tax relief for Ontario and Quebec (#224, part of #22), 2026 only. The cases in
// tests/golden/features/property-relief-on-qc.json have hand-calculated expectations (the `calc` field of each case);
// there is no capture path. Derivations: docs/verification/22-property-tax-relief.md, "Slice 4 (#224)".
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { scaleHousehold } from "../src/engine/history.ts";
import {
  blank,
  type Household,
  household as householdOf,
  type Person,
  type PropertyReliefFacts,
  propertyReliefOf,
  type ReliefLine,
} from "../src/engine/index.ts";

const y = loadYear(2026);
const province = (code: string, year = y) => {
  const p = year.provinces.find(p => p.code === code);
  assert.ok(p, code);
  return p;
};

interface Case {
  id: string;
  province: string;
  calc: string;
  hh: {
    homeValue?: number;
    rent?: number; // monthly
    bill?: number;
    basis?: "gross" | "net";
    applied?: Record<string, number>;
    facts?: PropertyReliefFacts;
    rate?: number;
    kids?: number;
    people?: Partial<Person>[];
  };
  /** program id -> [entitlement on the gross levy, remaining relief credited], or the status that carries no amount */
  expect: Record<string, [number, number] | "incomplete" | "city-bill-required">;
  burden?: number; // bill entered less the relief credited
  eligible?: Record<string, Record<string, number>>; // components a line must report
}
const fixture: { cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/property-relief-on-qc.json", import.meta.url), "utf8"),
);

const near = (actual: number | null, expected: number, message: string) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-6, `${message}: ${actual} != ${expected}`);

const householdFor = (c: Pick<Case, "province" | "hh">): Household => {
  const h = c.hh;
  const people = (h.people ?? [{ oth: 50000 }]).map(x => ({
    ...blank(0),
    ...(x.age === undefined ? {} : { birthMonth: 6 }),
    ...x,
  }));
  return {
    people,
    active: 0,
    spouse: people.length > 1,
    adults: people.length,
    kids: h.kids ?? 0,
    under6: 0,
    useBpa: true,
    useCredits: true,
    whRate: 0,
    homeValue: h.homeValue ?? 500000,
    rent: h.rent ?? 0,
    monthlySpending: 0,
    ...(h.bill === undefined ? {} : { propertyTaxBills: { [c.province]: h.bill } }),
    ...(h.rate === undefined ? {} : { propertyRates: { [c.province]: h.rate } }),
    ...(h.basis === undefined ? {} : { propertyBillBasis: { [c.province]: h.basis } }),
    ...(h.applied === undefined ? {} : { propertyReliefApplied: { [c.province]: h.applied } }),
    ...(h.facts === undefined ? {} : { propertyReliefFacts: { [c.province]: h.facts } }),
  };
};

for (const c of fixture.cases)
  test(`ON/QC relief golden: ${c.id}`, () => {
    const result = householdOf(y, province(c.province), householdFor(c));
    const relief = result.breakdown.propertyRelief;
    assert.ok(relief, "relief was evaluated");
    for (const [id, want] of Object.entries(c.expect)) {
      const line: ReliefLine | undefined = relief.lines.find(l => l.program === id);
      assert.ok(line, `${id} line`);
      if (want === "incomplete" || want === "city-bill-required") {
        assert.deepEqual([line.status, line.entitled, line.remaining], [want, null, null], id);
      } else {
        assert.equal(line.status, "modelled", `${id}: ${line.reason ?? ""}`);
        near(line.entitled, want[0], `${id} entitlement`);
        assert.equal(line.remaining, Math.round(want[1] * 100) / 100, `${id} remaining`);
      }
    }
    for (const [id, parts] of Object.entries(c.eligible ?? {}))
      for (const [key, want] of Object.entries(parts))
        near(relief.lines.find(l => l.program === id)?.eligible[key] ?? null, want, `${id} ${key}`);
    if (c.burden !== undefined)
      near(relief.bill - relief.lines.reduce((sum, l) => sum + (l.remaining ?? 0), 0), c.burden, "final burden");
    // Each relief line reaches the household's credits once, by its own amount; none repeats an existing credit.
    for (const l of relief.lines) {
      if (l.remaining)
        assert.equal(result.credits.filter(([n, v]) => n === l.name && v === l.remaining).length, 1, l.name);
      if (l.status === "incomplete") assert.equal(result.credits.filter(([n]) => n === l.name).length, 0, l.name);
    }
    const names = result.credits.map(([n]) => n);
    assert.equal(new Set(names).size, names.length, "no credit appears twice");
  });

const OEPTC = "Ontario energy and property tax credit";
const GRANT = "ontario-senior-homeowners-property-grant";
const SENIOR = "ontario-energy-property-tax-credit-senior-overlap";
const TORONTO = "toronto-property-tax-increase-cancellation";
const creditOf = (r: ReturnType<typeof householdOf>, name: string) => r.credits.find(([n]) => n === name)?.[1];

test("Ontario 2026 declares the senior programs, Quebec its grant; historical years declare their own programs", () => {
  assert.deepEqual(
    province("ON").propertyRelief?.map(r => r.program),
    [GRANT, SENIOR, TORONTO],
  );
  assert.deepEqual(
    province("QC").propertyRelief?.map(r => [r.program, r.scope]),
    [["qc-senior-municipal-tax-increase-grant", "provincial"]],
  );
  for (const p of loadYear(2024).provinces)
    assert.equal(!!p.propertyRelief?.length, !["AB", "SK", "NB", "PE"].includes(p.code), `2024 ${p.code}`);
});

test("a senior household has one OEPTC line (the senior schedule), never the ordinary and the senior credit", () => {
  const senior = householdFor({ province: "ON", hh: { bill: 4000, people: [{ oth: 35000, age: 65 }] } });
  const r = householdOf(y, province("ON"), senior);
  // The ordinary credit at 35,000 would be 290 + 473 - 0.02 x (35,000 - 29,047) = 643.94; the senior one is 1,307.
  // Both counted would make 1,950.94, and the household would show two credits with the same name.
  assert.deepEqual(
    r.credits.filter(([n]) => n === OEPTC),
    [[OEPTC, 1307]],
  );
  const ordinary = householdFor({ province: "ON", hh: { bill: 4000, people: [{ oth: 35000, age: 64 }] } });
  near(creditOf(householdOf(y, province("ON"), ordinary), OEPTC) ?? null, 643.94, "age 64 keeps the ordinary credit");
});

test("an ordinary household's OEPTC is unchanged from the whole credit it had before the senior programs", () => {
  // 4,000 bill, income 40,000, family of two adults: 290 + min(4000, 400 + 73) - 0.02 x (40,000 - 36,309) = 763 - 73.82
  const hh = householdFor({ province: "ON", hh: { bill: 4000, people: [{ oth: 20000 }, { oth: 20000 }] } });
  assert.equal(creditOf(householdOf(y, province("ON"), hh), OEPTC), 763 - 0.02 * Math.max(0, 40000 - 36309));
});

test("the evaluator refuses a senior credit when the ordinary one is also counted", () => {
  const rules = province("ON").propertyRelief;
  assert.ok(rules);
  const base = {
    bill: { amount: 4000, supplied: true, basis: "gross", applied: {}, defaultCity: false },
    people: [{ ...blank(0), age: 70 }],
    couple: false,
    kids: 0,
    famNet: 30000,
    provincialFamNet: 30000,
    federalNets: [30000],
    homeValue: 500000,
    rent: 0,
  } as const;
  const line = (existing: number) =>
    propertyReliefOf(rules, {
      ...base,
      existingCredits: { "ontario-energy-property-tax-credit": existing },
    }).lines.find(l => l.program === SENIOR);
  assert.equal(line(0)?.status, "modelled");
  assert.equal(line(763)?.status, "incomplete");
});

test("the grant and the credit are never on a tax bill: a net bill states 0, and a stated amount is refused", () => {
  const net = (applied: Record<string, number>) =>
    householdOf(
      y,
      province("ON"),
      householdFor({
        province: "ON",
        hh: { bill: 4000, basis: "net", applied, people: [{ oth: 35000, age: 65 }] },
      }),
    ).breakdown.propertyRelief;
  const zero = net({ [GRANT]: 0, [SENIOR]: 0 });
  assert.equal(zero?.grossLevy, 4000);
  assert.deepEqual(
    zero?.lines.map(l => [l.program, l.remaining]),
    [
      [GRANT, 500],
      [SENIOR, 1307],
      [TORONTO, null], // a custom bill is not the reference city's: no automatic award
    ],
  );
  // The same household as a gross bill ends at the same burden.
  const gross = householdOf(
    y,
    province("ON"),
    householdFor({ province: "ON", hh: { bill: 4000, people: [{ oth: 35000, age: 65 }] } }),
  ).breakdown.propertyRelief;
  assert.equal(gross?.credited, zero?.credited);
  // Omitting an amount leaves the gross levy, and so both lines, unknown; a non-zero amount is refused.
  assert.deepEqual(
    net({ [GRANT]: 0 })?.lines.map(l => l.status),
    ["incomplete", "incomplete", "city-bill-required"],
  );
  assert.deepEqual(
    net({ [GRANT]: 500, [SENIOR]: 0 })?.lines.map(l => l.status),
    ["incomplete", "incomplete", "city-bill-required"],
  );
});

test("OSHPTG raises a payable small grant to the statutory minimum without extending income eligibility", () => {
  const grant = (income: number) =>
    householdOf(
      y,
      province("ON"),
      householdFor({ province: "ON", hh: { bill: 4000, people: [{ oth: income, age: 70 }] } }),
    ).breakdown.propertyRelief?.lines.find(l => l.program === GRANT)?.entitled;
  // Act s.104.1(7)-(8): 500 - 0.0333 x 14,900 = 3.83 becomes 25; 0.50 at 50,000 pays nothing.
  assert.equal(grant(49900), 25);
  assert.equal(grant(49999), 25);
  assert.equal(grant(50000), 0);
  assert.equal(grant(50001), 0);
});

for (const couple of [false, true])
  test(`OSHPTG minimum boundary uses ${couple ? "couple" : "single"} family income`, () => {
    const grant = (income: number) =>
      householdOf(
        y,
        province("ON"),
        householdFor({
          province: "ON",
          hh: { bill: 3000, people: [{ oth: income, age: 70 }, ...(couple ? [{ oth: 10000, age: 60 }] : [])] },
        }),
      ).breakdown.propertyRelief?.lines.find(l => l.program === GRANT)?.entitled;
    // The couple's extra 10,000 income matches its extra 10,000 threshold.
    // 500 - 0.0333 x 14,264 = 25.0088; one more dollar gives 24.9755, raised to 25.
    near(grant(49264) ?? null, 25.0088, "just above the minimum");
    assert.equal(grant(49265), 25, "just below the minimum");
    assert.equal(grant(50000), 0, "no minimum at the income cutoff");
  });

test("OSHPTG's small-amount exclusion uses the calculated grant before rounding or applying the minimum", () => {
  const grant = (bill: number, income = 30000, age = 70, homeValue = 500000) =>
    householdOf(
      y,
      province("ON"),
      householdFor({ province: "ON", hh: { bill, homeValue, people: [{ oth: income, age }] } }),
    ).breakdown.propertyRelief?.lines.find(l => l.program === GRANT)?.entitled;
  assert.equal(grant(0.49), 0);
  assert.equal(grant(0.5), 0);
  assert.equal(grant(0.51), 25);
  assert.equal(grant(300, 43994), 0, "300 - 0.0333 x 8,994 = 0.4998");
  assert.equal(grant(300, 43993), 25, "300 - 0.0333 x 8,993 = 0.5331");
  assert.equal(grant(300, 43993.9), 25, "300 - 0.0333 x 8,993.90 = 0.50313; do not round to 0.50 first");
  assert.equal(grant(300, 45000), 0, "a negative calculated award remains zero");
  assert.equal(grant(0), 0, "zero tax remains zero");
  assert.equal(grant(3000, 49900, 64), 0, "an ineligible age remains zero");
  assert.equal(grant(0, 30000, 70, 0), 0, "a non-owner remains ineligible");
});

test("OSHPTG reads both statutory minimum amounts from the program's data", () => {
  const on = structuredClone(province("ON"));
  const rule = on.propertyRelief?.find(r => r.program === GRANT);
  assert.ok(rule);
  rule.params.minimum = { amount: 30, payableAbove: 1 };
  const grant = (bill: number, income: number) =>
    householdOf(
      y,
      on,
      householdFor({ province: "ON", hh: { bill, people: [{ oth: income, age: 70 }] } }),
    ).breakdown.propertyRelief?.lines.find(l => l.program === GRANT)?.entitled;
  assert.equal(grant(3000, 49900), 30, "the configured minimum amount applies");
  assert.equal(grant(0.75, 30000), 0, "the configured payable threshold applies");
  assert.equal(grant(1.01, 30000), 30, "a calculated grant above that threshold is payable");
});

test("the credits switch turns the Ontario relief off with the other credits", () => {
  const hh = {
    ...householdFor({ province: "ON", hh: { bill: 4000, people: [{ oth: 35000, age: 65 }] } }),
    useCredits: false,
  };
  const r = householdOf(y, province("ON"), hh);
  assert.equal(r.breakdown.propertyRelief, undefined);
  assert.deepEqual(r.credits, []);
});

const torontoLine = (over: Partial<Parameters<typeof propertyReliefOf>[1]> & { people: Person[] }) => {
  const rules = province("ON").propertyRelief;
  assert.ok(rules);
  return propertyReliefOf(rules, {
    bill: { amount: 3800, supplied: false, basis: "gross", applied: {}, defaultCity: true },
    couple: false,
    kids: 0,
    famNet: 30000,
    provincialFamNet: 30000,
    federalNets: [30000],
    totalIncomes: [30000],
    homeValue: 500000,
    rent: 0,
    existingCredits: {},
    ...over,
  }).lines.find(l => l.program === TORONTO);
};

test("Toronto tests gross income: a deduction that lowers net income does not bring a household under the limit", () => {
  const people = [{ ...blank(0), age: 70 }];
  assert.equal(torontoLine({ people, federalNets: [60000], totalIncomes: [70000] })?.entitled, 0);
  assert.ok((torontoLine({ people, federalNets: [60000], totalIncomes: [60000] })?.entitled ?? 0) > 0);
  // Total income is required: without it the line is incomplete, never silently net income.
  const unknown = torontoLine({ people, federalNets: [60000], totalIncomes: undefined });
  assert.deepEqual([unknown?.status, unknown?.entitled], ["incomplete", null]);
});

test("Toronto's 60-64 route needs an OAS Allowance; age alone or the Allowance under 60 does not qualify", () => {
  const entitled = (age: number, allowance?: boolean) =>
    torontoLine({ people: [{ ...blank(0), age, ...(allowance === undefined ? {} : { allowance }) }] })?.entitled;
  assert.ok((entitled(62, true) ?? 0) > 0);
  assert.ok((entitled(60, true) ?? 0) > 0);
  assert.equal(entitled(59, true), 0);
  assert.equal(entitled(62, false), 0);
  assert.equal(entitled(62), 0);
  assert.ok((entitled(65) ?? 0) > 0);
});

test("Toronto's cancellation is not a flat grant: it scales with the levy and needs a stated first-time basis", () => {
  const at = (amount: number) =>
    torontoLine({
      people: [{ ...blank(0), age: 70 }],
      bill: { amount, supplied: false, basis: "gross", applied: {}, defaultCity: true },
    })?.entitled ?? 0;
  assert.ok(Math.abs(at(2000) - (2000 * 0.022) / 1.022) < 1e-9);
  assert.ok(Math.abs(at(8000) - (8000 * 0.022) / 1.022) < 1e-9);
});

test("a custom net bill that already includes a Toronto cancellation states it once and reaches the gross burden", () => {
  const hh = (bill: number, basis: "gross" | "net", applied: Record<string, number>) =>
    householdFor({ province: "ON", hh: { bill, basis, applied, people: [{ oth: 30000, age: 64 }] } });
  const gross = householdOf(y, province("ON"), hh(3800, "gross", {})).breakdown.propertyRelief;
  const net = householdOf(y, province("ON"), hh(3700, "net", { [GRANT]: 0, [SENIOR]: 0, [TORONTO]: 100 })).breakdown
    .propertyRelief;
  // Neither is the reference city's bill, so the line is city-bill-required in both; the net bill's 100 is grossed up
  // into the levy and is not credited again.
  assert.equal(gross?.grossLevy, 3800);
  assert.equal(net?.grossLevy, 3800);
  assert.equal(net?.lines.find(l => l.program === TORONTO)?.status, "city-bill-required");
  assert.equal(net?.credited, gross?.credited);
});

// An independent calculation of the household's one OEPTC amount from the CRA sheets' published 2026 figures: the senior
// sheet (with step 5's grant overlap) for a couple or a single person with no child and someone 64 at the prior year end
// (app age 65), the ordinary sheet for everyone else. Written here from the note's formulas; it reads no engine code.
function expectedOeptc(o: { ages: (number | undefined)[]; kids: number; income: number; tax: number }) {
  const couple = o.ages.length === 2;
  const senior = (couple || o.kids === 0) && o.ages.some(a => a !== undefined && a >= 65);
  const energy = Math.min(o.tax, 290);
  if (!senior) {
    const threshold = couple || o.kids > 0 ? 36309 : 29047; // the ordinary family / single thresholds
    const property = Math.min(o.tax, 73 + Math.min(0.1 * o.tax, 944));
    return Math.max(0, energy + property - 0.02 * Math.max(0, o.income - threshold));
  }
  const property = Math.min(o.tax, 617 + Math.min(0.1 * o.tax, 581));
  const raw = Math.max(0, energy + property - 0.02 * Math.max(0, o.income - (couple ? 43571 : 36309)));
  const [start, cutoff] = couple ? [45000, 60000] : [35000, 50000];
  const grant = o.income >= cutoff ? 0 : Math.min(500, o.tax) - 0.0333 * Math.max(0, o.income - start);
  return Math.max(0, raw - Math.max(0, Math.max(0, raw + grant - energy) - o.tax));
}

test("one OEPTC line, at the schedule the household is on, across ages, family shapes, bills and incomes", () => {
  let seniors = 0;
  for (const ages of [[undefined], [63], [64], [65], [80], [40, 40], [40, 64], [40, 65], [65, 65]])
    for (const kids of [0, 1])
      for (const tax of [300, 600, 1500, 4000])
        for (const income of [20000, 45000, 70000]) {
          const people = ages.map(age => ({ oth: income / ages.length, ...(age === undefined ? {} : { age }) }));
          const r = householdOf(y, province("ON"), householdFor({ province: "ON", hh: { bill: tax, kids, people } }));
          const lines = r.credits.filter(([n]) => n === OEPTC);
          const where = `ages ${ages} kids ${kids} tax ${tax} income ${income}`;
          assert.ok(lines.length <= 1, `${where}: the ordinary and senior credits are never both counted`);
          near(lines[0]?.[1] ?? 0, expectedOeptc({ ages, kids, income, tax }), where);
          if (ages.some(a => a !== undefined && a >= 65) && (ages.length === 2 || kids === 0)) seniors++;
        }
  // Two single seniors without a child and two senior couples with or without one, each over 12 bill and income pairs.
  assert.equal(seniors, 2 * 12 + 2 * 2 * 12, "the sweep covers every senior-schedule household shape");
});

test("the grant and the credit together stay within the energy cost plus the occupancy cost (wrong readings fail)", () => {
  // Low income, occupancy cost 600: the credit alone is 890 and the grant 500. Independent addition would pay 1,390,
  // and capping the pair at the 600 bill would pay 600 and lose the energy component. The sheet's step 5 pays 890.
  const pair = (tax: number) => {
    const r = householdOf(
      y,
      province("ON"),
      householdFor({ province: "ON", hh: { bill: tax, people: [{ oth: 30000, age: 70 }] } }),
    ).breakdown.propertyRelief;
    const entitled = (id: string) => r?.lines.find(l => l.program === id)?.entitled ?? Number.NaN;
    return entitled(GRANT) + entitled(SENIOR);
  };
  assert.equal(pair(600), 890);
  assert.notEqual(pair(600), 1390);
  assert.notEqual(pair(600), 600);
  for (const tax of [300, 600, 700, 790, 800, 4000])
    assert.ok(pair(tax) <= 290 + tax + 1e-9, `tax ${tax}: the pair stays within energy 290 plus occupancy cost`);
});

test("Quebec: the 500 cap is on the new roll only, and co-owners' shares add to one whole grant (wrong readings fail)", () => {
  const claim = (others?: number) =>
    householdOf(
      y,
      province("QC"),
      householdFor({
        province: "QC",
        hh: {
          people: [{ oth: 40000, age: 66 }],
          facts: {
            qcOwnershipYears: 20,
            qcPotentialGrant: 500,
            qcPrecedingRollGrant: 120,
            ...(others === undefined ? {} : { qcOtherClaims: others }),
          },
        },
      }),
    ).breakdown.propertyRelief?.lines.find(l => l.program === "qc-senior-municipal-tax-increase-grant")?.entitled;
  // Capping the sum at 500 would give 500; the whole property has 620.
  assert.equal(claim(), 620);
  // Two co-owners: whatever the first takes, the second's claim is the rest, so together they claim 620 once.
  for (const first of [0, 120, 300, 320, 620]) assert.equal(first + (claim(first) ?? Number.NaN), 620);
  // Claiming the whole 620 each would double it.
  assert.equal(claim(620), 0);
});

test("history scaling carries Toronto's and Quebec's dollar figures with the bill, not the years of ownership", () => {
  const hh = householdFor({ province: "QC", hh: {} });
  const facts = {
    torontoPriorYearLevy: 3700,
    torontoCarryover: 268,
    qcOwnershipYears: 20,
    qcPotentialGrant: 500,
    qcPrecedingRollGrant: 120,
    qcOtherClaims: 320,
  };
  assert.deepEqual(scaleHousehold({ ...hh, propertyReliefFacts: { QC: facts } }, 0.5).propertyReliefFacts, {
    QC: {
      torontoPriorYearLevy: 1850,
      torontoCarryover: 134,
      qcOwnershipYears: 20,
      qcPotentialGrant: 250,
      qcPrecedingRollGrant: 60,
      qcOtherClaims: 160,
    },
  });
});
