import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadYear } from "../src/data/load.ts";
import { scaleHousehold } from "../src/engine/history.ts";
import { blank, compute, type Household, household, type Person, propertyReliefOf } from "../src/engine/index.ts";
import type { PropertyReliefFacts } from "../src/engine/types.ts";

const year = loadYear(2026);
const province = (code: string) => {
  const p = year.provinces.find(p => p.code === code);
  assert.ok(p);
  return p;
};
const H = "halifax-low-income-property-exemption";
const N = "ns-senior-property-rebate";
const J = "stjohns-senior-property-reduction";
interface Case {
  id: string;
  province: string;
  calc: string;
  input: {
    levy?: number;
    income?: number;
    famNet?: number;
    adults?: number;
    homeValue?: number;
    people?: Partial<Person>[];
    benefits?: { gis: number; allowance: number }[];
    supplied?: boolean;
    basis?: "gross" | "net";
    applied?: Record<string, number>;
    rateOverride?: boolean;
    qualified?: number[];
    facts?: PropertyReliefFacts;
  };
  expect: Record<string, number | "incomplete" | "city-bill-required">;
}
const fixture: { cases: Case[] } = JSON.parse(
  fs.readFileSync(new URL("./golden/features/property-relief-atlantic.json", import.meta.url), "utf8"),
);
const evaluate = (c: Pick<Case, "province" | "input">) => {
  const h = c.input;
  const rules = province(c.province).propertyRelief;
  assert.ok(rules);
  const people = (h.people ?? [{ age: 70 }]).map(x => ({ ...blank(0), ...x }));
  return propertyReliefOf(rules, {
    bill: {
      amount: h.levy ?? 1830,
      supplied: h.supplied ?? false,
      basis: h.basis ?? "gross",
      applied: h.applied ?? {},
      defaultCity: !h.supplied && !h.rateOverride,
    },
    people,
    adults: h.adults,
    couple: people.length > 1,
    kids: 0,
    famNet: h.famNet ?? h.income ?? 30000,
    provincialFamNet: h.income ?? 30000,
    federalNets: [h.income ?? 30000],
    totalIncomes: [h.income ?? 30000],
    federalBenefits: h.benefits ?? [{ gis: 1, allowance: 0 }],
    homeValue: h.homeValue ?? 300000,
    rent: 0,
    existingCredits: {},
    facts: h.facts,
  });
};
for (const c of fixture.cases)
  test(`Atlantic relief golden: ${c.id}`, () => {
    const relief = evaluate(c);
    for (const [id, expected] of Object.entries(c.expect)) {
      const line = relief.lines.find(l => l.program === id);
      assert.ok(line, id);
      if (typeof expected === "number") {
        assert.equal(line.status, "modelled", `${c.calc}: ${line.reason}`);
        assert.equal(line.entitled, expected, c.calc);
        assert.equal(line.remaining, Math.max(0, expected - (c.input.applied?.[id] ?? 0)), c.calc);
      } else assert.deepEqual([line.status, line.entitled, line.remaining], [expected, null, null], c.calc);
    }
    if (c.input.qualified) {
      const line = relief.lines.find(l => l.program === H);
      assert.deepEqual([line?.eligible.tableAward, line?.eligible.orderAward], c.input.qualified);
      assert.match(line?.reason ?? "", /qualified.*guide.*AO10/);
    }
  });

test("Atlantic programs exist in 2026; NB and PE declare no placeholder", () => {
  assert.deepEqual(
    province("NS").propertyRelief?.map(r => [r.program, r.scope]),
    [
      [H, "municipal"],
      [N, "provincial"],
    ],
  );
  assert.deepEqual(
    province("NL").propertyRelief?.map(r => [r.program, r.scope]),
    [[J, "municipal"]],
  );
  for (const code of ["NB", "PE"]) assert.equal(province(code).propertyRelief, undefined);
  for (const p of loadYear(2024).provinces)
    assert.equal(!!p.propertyRelief?.length, !["AB", "SK", "NB", "PE"].includes(p.code), `2024 ${p.code}`);
});

test("plausible wrong readings fail: current Halifax exemption cannot reduce the prior bill, nor both maxima apply", () => {
  const relief = evaluate({ province: "NS", input: { income: 35000 } });
  assert.equal(relief.lines.find(l => l.program === N)?.entitled, 435);
  assert.notEqual(435, (1830 - 1200) / 2, "wrong current-year deduction gives 315");
  assert.notEqual(relief.credited, 1200 + 800, "independent provincial/municipal maxima overpay");
  assert.equal(evaluate({ province: "NS", input: {} }).lines[0]?.entitled, 1200);
  assert.notEqual(1200, 1200 - 200, "minimum payable floors remaining bill, not every maximum award");
});

const seniorHousehold = (): Household => ({
  people: [{ ...blank(0), age: 70, birthMonth: 6, oas: true, gis: true }],
  active: 0,
  spouse: true,
  adults: 1,
  kids: 0,
  under6: 0,
  useBpa: true,
  useCredits: true,
  whRate: 0,
  homeValue: 300000,
  rent: 0,
  monthlySpending: 0,
});

for (const [paidTax, expected] of [
  [0, 15],
  [14.99, 15],
  [15, 15],
  [15.01, 15],
  [20, 15],
  [29.98, 15],
  [30, 15],
  [30.02, 15.01],
  [1600, 800],
] as const)
  test(`NS statutory minimum: a qualifying owner with $${paidTax} paid tax receives $${expected}`, () => {
    const result = household(year, province("NS"), {
      ...seniorHousehold(),
      spouse: false,
      propertyTaxBills: { NS: paidTax },
    });
    assert.ok((result.breakdown.gisAllowance?.adults[0].gis ?? 0) > 0);
    const line = result.breakdown.propertyRelief?.lines.find(l => l.program === N);
    assert.equal(line?.eligible.priorPaidTax, paidTax);
    assert.equal(line?.entitled, expected);
    assert.equal(line?.remaining, expected);
  });

for (const [birthday, age, birthMonth, expected] of [
  ["December 31, 2025", 66, 12, 800],
  ["January 1, 2026", 65, 1, 0],
  ["June 2026", 65, 6, 0],
] as const)
  test(`NS GIS age year: turning 65 on ${birthday} gives $${expected}`, () => {
    const result = household(year, province("NS"), {
      ...seniorHousehold(),
      spouse: false,
      people: [{ ...blank(0), age, birthMonth, oas: true, gis: true }],
      propertyTaxBills: { NS: 1600 },
    });
    assert.ok((result.breakdown.gisAllowance?.adults[0].gis ?? 0) > 0, "all three receive GIS during 2026");
    assert.equal(result.breakdown.propertyRelief?.lines.find(l => l.program === N)?.entitled, expected);
  });

test("NS minimum cannot create eligibility or borrow another adult's preceding-year age", () => {
  for (const people of [[{ age: 65 }], [{ age: 65 }, { age: 66 }], [{ age: 66 }, { age: 65 }]]) {
    const benefits = people.map(x => ({ gis: x.age === 65 ? 1 : 0, allowance: 0 }));
    const line = evaluate({
      province: "NS",
      input: { levy: 20, supplied: true, people, benefits },
    }).lines.find(l => l.program === N);
    assert.equal(line?.entitled, 0);
  }
  const noBenefit = evaluate({
    province: "NS",
    input: { levy: 20, supplied: true, benefits: [{ gis: 0, allowance: 0 }] },
  });
  assert.equal(noBenefit.lines.find(l => l.program === N)?.entitled, 0);
});

test("NS minimum applies after municipal relief and also to a qualifying ordinary Allowance recipient", () => {
  const netBill = evaluate({
    province: "NS",
    input: { levy: 20, supplied: true, basis: "net", applied: { [H]: 1000, [N]: 0 } },
  });
  assert.equal(netBill.grossLevy, 1020);
  assert.equal(netBill.lines.find(l => l.program === N)?.eligible.priorPaidTax, 20);
  assert.equal(netBill.lines.find(l => l.program === N)?.entitled, 15);
  const allowance = evaluate({
    province: "NS",
    input: { levy: 20, supplied: true, people: [{ age: 60 }], benefits: [{ gis: 0, allowance: 1 }] },
  });
  assert.equal(allowance.lines.find(l => l.program === N)?.entitled, 15);
});

for (const code of ["NS", "NL"])
  for (const seniorFirst of [false, true])
    test(`${code}: only the age-70 adult receives GIS, ${seniorFirst ? "senior" : "younger adult"} first`, () => {
      const h = seniorHousehold();
      const senior = h.people[0];
      const younger = { ...blank(0), age: 50, birthMonth: 6 };
      h.people = seniorFirst ? [senior, younger] : [younger, senior];
      h.adults = 2;
      const result = household(year, province(code), h);
      const recipients = result.breakdown.gisAllowance?.adults;
      assert.ok(recipients);
      const seniorIndex = seniorFirst ? 0 : 1;
      assert.ok(recipients[seniorIndex].gis > 0, "only the age-70 owner receives GIS");
      assert.equal(recipients[1 - seniorIndex].gis, 0);
      // NS: 300,000 × 0.01135 = 3,405. The prior exemption is 1,300 and half the balance exceeds the 800 cap.
      // NL: 300,000 x 0.0091 = 2,730; 25% x 2,730 = 682.50. Neither depends on adult order.
      const line = result.breakdown.propertyRelief?.lines.find(l => l.program === (code === "NS" ? N : J));
      assert.ok(line);
      assert.equal(line.status, "modelled");
      assert.equal(line.entitled, code === "NS" ? 800 : 682.5);
      assert.equal(line.remaining, line.entitled);
    });

test("Halifax's current assessment cap does not erase the preceding bill year's exemption", () => {
  const result = household(year, province("NS"), {
    ...seniorHousehold(),
    homeValue: 425001,
    people: [blank(30000)], // no GIS election or receipt
  });
  assert.equal(result.breakdown.gisAllowance, undefined);
  const line = result.breakdown.propertyRelief?.lines.find(l => l.program === H);
  assert.ok(line);
  assert.equal(line.status, "modelled");
  assert.equal(line.entitled, 0, "425,001 exceeds today's 425,000 cap without GIS");
  assert.equal(line.eligible.householdIncome, 30000);
  // Prior bill proxy: 425,001 × 0.01135 = 4,823.76135, in the highest tax band.
  // 2025/26 income 30,000 selects 100% x 1,400; the 170 remaining-tax floor does not bind.
  // The assessment cap starts in 2026/27, so it cannot change that preceding 1,400 exemption.
  assert.equal(line.eligible.precedingAward, 1400);
});

test("actual federal GIS, its income definition, and ordinary Allowance feed Atlantic household credits once", () => {
  const h = seniorHousehold();
  const ns = household(year, province("NS"), h);
  assert.ok((ns.breakdown.gisAllowance?.adults[0].gis ?? 0) > 0);
  const rebate = ns.breakdown.propertyRelief?.lines.find(l => l.program === N);
  assert.equal(rebate?.eligible.priorPaidTax, 2105);
  assert.equal(rebate?.entitled, 800);
  const nl = household(year, province("NL"), h);
  assert.equal(nl.breakdown.propertyRelief?.lines[0]?.entitled, 682.5);
  assert.equal(nl.credits.filter(([n, v]) => n === province("NL").propertyRelief?.[0]?.name && v === 682.5).length, 1);
  // Employment earnings exemption means $25,000 gross is not a universal GIS cutoff: positive entitlement remains.
  const earnings = household(year, province("NL"), { ...h, people: [{ ...h.people[0], ord: 25000 }] });
  assert.ok((earnings.breakdown.gisAllowance?.adults[0].gis ?? 0) > 0);
  assert.equal(earnings.breakdown.propertyRelief?.lines[0]?.entitled, 682.5);
  // A checked election with income too high to receive GIS is neither a city award nor a cap exception.
  const high = { ...h, homeValue: 425001, people: [{ ...h.people[0], oth: 100000 }] };
  assert.equal(household(year, province("NL"), high).breakdown.propertyRelief?.lines[0]?.entitled, 0);
  assert.equal(household(year, province("NS"), high).breakdown.propertyRelief?.lines[0]?.entitled, 0);
  // A 60-year-old Allowance recipient can qualify for NS; the same spousal Allowance is not Survivor Allowance in NL.
  const allowance: Household = {
    ...h,
    adults: 2,
    people: [h.people[0], { ...blank(0), age: 60, birthMonth: 1, allowance: true }],
  };
  const nsAllowance = household(year, province("NS"), allowance);
  assert.ok((nsAllowance.breakdown.gisAllowance?.adults[1]?.allowance ?? 0) > 0);
  // OAS + GIS + Allowance place this couple in the prior table's second band: (3,405 - 1,040) / 2 exceeds the 800 cap.
  const allowanceRebate = nsAllowance.breakdown.propertyRelief?.lines.find(l => l.program === N);
  assert.equal(allowanceRebate?.eligible.priorPaidTax, 2365);
  assert.equal(allowanceRebate?.entitled, 800);
  assert.equal(household(year, province("NS"), { ...h, useCredits: false }).breakdown.propertyRelief, undefined);
});

test("NS custom municipal-net bill keeps its actual exemption once; provincial rebate never appears on a tax bill", () => {
  const h = seniorHousehold();
  const r = household(year, province("NS"), {
    ...h,
    propertyTaxBills: { NS: 830 },
    propertyBillBasis: { NS: "net" },
    propertyReliefApplied: { NS: { [H]: 1000, [N]: 0 } },
  }).breakdown.propertyRelief;
  assert.equal(r?.grossLevy, 1830);
  assert.equal(r?.lines[0]?.status, "city-bill-required");
  assert.equal(r?.lines[1]?.entitled, 415);
  assert.ok(r && r.credited !== null);
  assert.equal(r.bill - r.credited, 415);
});

test("Halifax band cliff is independently calculated, while missing adult incomes remain incomplete", () => {
  const h: Household = { ...seniorHousehold(), people: [blank(54000)] };
  const before = household(year, province("NS"), h);
  const after = household(year, province("NS"), { ...h, people: [blank(54001)] });
  assert.equal(before.breakdown.propertyRelief?.lines[0]?.entitled, 520);
  assert.equal(after.breakdown.propertyRelief?.lines[0]?.entitled, 260);
  const beforeRelief = before.breakdown.propertyRelief;
  const afterRelief = after.breakdown.propertyRelief;
  assert.ok(beforeRelief?.credited !== null && beforeRelief?.credited !== undefined);
  assert.ok(afterRelief?.credited !== null && afterRelief?.credited !== undefined);
  assert.equal(beforeRelief.credited - afterRelief.credited, 260);
  const incomplete = household(year, province("NS"), { ...h, adults: 3 }).breakdown.propertyRelief;
  assert.equal(incomplete?.lines[0]?.status, "incomplete");
  assert.match(incomplete?.lines[0]?.reason ?? "", /all adult residents/);
});

test("crossing an income band can resolve a qualified low bill at a smaller award, never a real phase-in", () => {
  const h = { ...seniorHousehold(), homeValue: 93000, people: [blank(49000)] };
  const before = household(year, province("NS"), h).breakdown.propertyRelief?.lines[0];
  const after = household(year, province("NS"), { ...h, people: [blank(49001)] }).breakdown.propertyRelief?.lines[0];
  // 1,055.55 tax: band 3 leaves 390/470, so 665.55/585.55 qualified. Band 4's 480 fits both floors.
  assert.equal(before?.status, "incomplete");
  assert.deepEqual([before?.eligible.tableAward, before?.eligible.orderAward], [665.55, 585.55]);
  assert.equal(after?.entitled, 480);
});

test("a Survivor Allowance attestation is distinct from ordinary Allowance and survives history copying", () => {
  const facts: PropertyReliefFacts = { survivorAllowance: true };
  const h: Household = {
    ...seniorHousehold(),
    people: [{ ...blank(0), age: 60, birthMonth: 6 }],
    propertyReliefFacts: { NL: facts },
  };
  const result = household(year, province("NL"), h);
  assert.equal(result.breakdown.propertyRelief?.lines[0]?.entitled, 682.5);
  assert.deepEqual(scaleHousehold(h, 0.5).propertyReliefFacts, { NL: { survivorAllowance: true } });
  assert.equal(
    household(year, province("NL"), { ...h, propertyReliefFacts: undefined }).breakdown.propertyRelief?.lines[0]
      ?.entitled,
    0,
  );
});

for (const taxYear of [2025, 2026]) {
  const y = loadYear(taxYear);
  const p = y.provinces.find(p => p.code === "NS");
  assert.ok(p);
  for (const age of [59, 60, 62, 64, 65, undefined])
    test(`${taxYear}: NS Survivor Allowance receipt at age ${age ?? "unknown"}`, () => {
      const h: Household = {
        ...seniorHousehold(),
        people: [{ ...blank(0), ...(age === undefined ? {} : { age, birthMonth: 6 }) }],
        propertyTaxBills: { NS: 1600 },
        propertyReliefFacts: { NS: { survivorAllowance: true } },
      };
      const result = household(y, p, h);
      const rebate = result.breakdown.propertyRelief?.lines.find(l => l.program === N);
      // Regulations s.7: max(15, min(800, 50% x 1,600)) = 800; only the 60-64 receipt route qualifies here.
      const expected = age !== undefined && age >= 60 && age <= 64 ? 800 : 0;
      assert.equal(rebate?.entitled, expected);
      assert.equal(
        result.credits.filter(([name, value]) => name === rebate?.name && value === 800).length,
        expected ? 1 : 0,
      );
      assert.equal(result.breakdown.gisAllowance?.total ?? 0, 0, "attestation never elects a federal benefit");
      const without = household(y, p, { ...h, propertyReliefFacts: undefined });
      assert.equal(without.breakdown.propertyRelief?.lines.find(l => l.program === N)?.entitled, 0);
      assert.equal(without.netTotal - result.netTotal, expected, "rebate reaches the household burden exactly once");
      if (age !== undefined) {
        const ordinaryElection = household(y, p, {
          ...h,
          people: h.people.map(person => ({ ...person, allowance: true })),
          propertyReliefFacts: undefined,
        });
        assert.equal(ordinaryElection.breakdown.propertyRelief?.lines.find(l => l.program === N)?.entitled, 0);
      }
    });
}

test("St. John's default bill and actual reduction-net bill give the same final burden, with no water reduction", () => {
  const h = seniorHousehold();
  const defaultBill = compute(year, province("NL"), h);
  const grossCustom = compute(year, province("NL"), { ...h, propertyTaxBills: { NL: 2730 } });
  const netCustom = compute(year, province("NL"), {
    ...h,
    propertyTaxBills: { NL: 2047.5 },
    propertyBillBasis: { NL: "net" },
    propertyReliefApplied: { NL: { [J]: 682.5 } },
  });
  assert.equal(grossCustom.total - defaultBill.total, 682.5);
  assert.equal(netCustom.total, defaultBill.total);
  assert.equal(netCustom.breakdown.propertyRelief?.grossLevy, 2730);
  assert.equal(netCustom.breakdown.propertyRelief?.credited, 0);
  assert.notEqual(defaultBill.breakdown.propertyRelief?.lines[0]?.entitled, (2730 + 700) * 0.25);
});

test("Halifax uses all adults' gross income, never deductions or just the spouses' family net income", () => {
  const h = seniorHousehold();
  const deducted = household(year, province("NS"), { ...h, people: [{ ...blank(40000), ded: 15000 }] });
  assert.ok(deducted.famNet < 39000);
  assert.equal(deducted.breakdown.propertyRelief?.lines[0]?.eligible.householdIncome, 40000);
  assert.equal(deducted.breakdown.propertyRelief?.lines[0]?.entitled, 1040);
  const unrelated = household(year, province("NS"), {
    ...h,
    adults: 2,
    spouse: false,
    people: [blank(40000), blank(20000)],
  });
  assert.equal(unrelated.breakdown.propertyRelief?.lines[0]?.eligible.householdIncome, 60000);
  assert.equal(unrelated.breakdown.propertyRelief?.lines[0]?.entitled, 0);
});
