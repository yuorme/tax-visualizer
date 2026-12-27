import assert from "node:assert/strict";
import test from "node:test";
import policy from "../../../data/us/2026/publication/property-bills.json" with { type: "json" };
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };
import review from "./review.json" with { type: "json" };
import saved from "./saved.json" with { type: "json" };

const year = productionYear(2026);
function household(code: string, age = 70, grossAnnualWages = 75000) {
  const s = defaultUsScenario();
  s.home = jurisdictionSchema.parse(`US-${code}`);
  Object.assign(s.filingUnit.adults[0], { age, grossAnnualWages });
  return s;
}

function price(s: UsScenario, destination = s.home) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === destination);
  const result = calculateHousehold(
    s,
    { ...year, jurisdictions },
    { typicalSeniorHomes: [s.home, destination] },
  ).results.find(r => r.jurisdiction === destination);
  assert.ok(result);
  assert.ok(result.display);
  // The editor retains a gross bill and No even when the filed ledger has
  // already applied relief. Verify the replay separately from that choice.
  if (destination === s.home && s.homeOverrides?.propertyReliefAlreadyIncluded !== undefined) {
    const filed = calculateHousehold(s, { ...year, jurisdictions }, { requireExplicitAnswers: true });
    assert.deepEqual(result.inputs, filed.results[0].inputs, destination);
  }
  const bill = result.display.annualOwnerTax;
  assert.equal(bill.status, "available", destination);
  assert.equal(result.tax.status, "complete", destination);
  return { total: result.tax.netYearlyTax, bill: bill.value, result };
}

function enterBill(s: UsScenario, annualPropertyBill: number) {
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill };
}

function restored(s: UsScenario, expected: number) {
  const draft = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.deepEqual(draft, s);
  assert.ok(draft);
  const { result, total } = price(draft);
  assert.equal(total.toFixed(2), expected.toFixed(2));
  const page = topicEstimate({ scenario: draft }, year, []);
  assert.equal(page.home.status, "available");
  assert.equal(page.home.tax.netYearlyTax, total);
  assert.deepEqual(page.home.tax.lines, result.tax.lines);
  assert.deepEqual(draft, s);
  return result;
}

for (const row of golden) {
  const [state, age, wages, field, value, expected] = row as [string, number, number, string, number, number];
  test(`${state} ${age} ${field} on ${wages} wages`, () => {
    const s = household(state, age, wages);
    if (field === "bill") enterBill(s, value);
    if (field === "value") s.household.homeValue = value;
    if (field === "rent") {
      s.tenure = "renter";
      s.household.monthlyQualifyingRent = value;
    }
    const { total, result } = price(s);
    assert.equal(total.toFixed(2), expected.toFixed(2));
    const notes = result.assumedAnswers?.map(a => a.note).join(" ") ?? "";
    if (field === "value") assert.match(notes, /typical senior owner’s bill for a home of this value/);
    if (field === "rent") assert.match(notes, /gross rent of \$1,329.*\$2,392.*15%.*\$13,556/);
    if (field === "bill") assert.ok(!result.assumedAnswers?.some(a => a.control === "annualPropertyBill"));
  });
}

test("all states, working and senior, round the displayed amounts as Home does", () => {
  for (const j of year.jurisdictions) {
    if (j.jurisdiction === "US-DC") continue;
    const { medianOwnerValue: value, monthlyGrossRent: rent } = j.housing;
    assert.equal(value.status, "available");
    assert.equal(rent.status, "available");
    for (const age of [35, 70])
      for (const income of [30000, 75000, 150000]) {
        const s = household(j.jurisdiction.slice(3), age, income);
        const base = price(s);
        const label: string = `${j.jurisdiction} age ${age} on ${income}`;
        s.household.homeValue = value.value;
        assert.equal(price(s).total.toFixed(2), base.total.toFixed(2), label);
        enterBill(s, Math.round(base.bill));
        // Home accepts whole dollars. Rounding the displayed levy by up to
        // 50 cents must leave less than a dollar of annual tax difference.
        assert.ok(Math.abs(price(s).total - base.total) < 1, `${label} both`);
        delete s.household.homeValue;
        assert.ok(Math.abs(price(s).total - base.total) < 1, `${label} bill`);
        delete s.homeOverrides;
        s.tenure = "renter";
        const tenant = price(s);
        s.household.monthlyQualifyingRent = rent.value;
        assert.equal(price(s).total, tenant.total, `${label} rent`);
        // Each published bill is below $10k. Bound gross changes by that
        // levy and annual rent credits by one third of changed annual rent.
        const sample = (age === 35 ? -1 : 1) * (income === 30000 ? 0.01 : 0.1);
        for (const change of process.env.FULL_HOME_SWEEP ? [-0.1, -0.01, 0.01, 0.1] : [sample]) {
          delete s.homeOverrides;
          s.tenure = "renter";
          s.household = { monthlyQualifyingRent: Math.round(rent.value * (1 + change)) };
          const changed = price(s);
          assert.ok(
            Math.abs(changed.total - tenant.total) <= 4 * rent.value * Math.abs(change) + 5,
            `${label} changed rent`,
          );
          s.household.qualifyingRentMonths = 12;
          assert.equal(price(s).total, changed.total, `${label} rent and months`);
          s.tenure = "owner";
          s.household = { homeValue: Math.round(value.value * (1 + change)) };
          const limit = 10000 * Math.abs(change) + 5;
          assert.ok(Math.abs(price(s).total - base.total) <= limit, `${label} changed value`);
          enterBill(s, Math.round(Math.round(base.bill) * (1 + change)));
          assert.ok(Math.abs(price(s).total - base.total) <= limit, `${label} changed both`);
          delete s.household.homeValue;
          assert.ok(Math.abs(price(s).total - base.total) <= limit, `${label} changed bill`);
        }
      }
  }
});

test("fixed exemptions, a school ceiling, a growth cap and the displayed home denominator", () => {
  const s = household("CA");
  s.household.homeValue = 770700 * 1.1;
  assert.equal(price(s).bill.toFixed(2), "2130.00");
  assert.equal(price(s, "US-TX").bill.toFixed(2), "2880.00");
  assert.equal(price(s, "US-IL").bill.toFixed(2), "3408.00");
  assert.equal(price(s, "US-MD").bill.toFixed(2), "2880.00");
  const ne = price(s, "US-NE");
  assert.equal(ne.bill.toFixed(2), "3872.02");
  const ptc = ne.result.display?.nePtcQualifiedPaid;
  assert.ok(ptc && ptc.status === "available");
  assert.equal(ptc.value, 57);
  assert.equal(price(s, "US-MA").result.display?.maExampleAssessment, 550000);
  assert.equal(price(s, "US-VA").bill.toFixed(2), "1650.00");
  const mn = price(s, "US-MN");
  assert.equal(mn.bill.toFixed(2), "4400.00");
  assert.equal(mn.result.incomeTax.status, "complete");
  assert.equal(mn.result.incomeTax.value.stateTaxes[0].returnLines["credit:mn-homeowner-refund:applied"], 2734);
  s.household.homeValue = 770700 * 0.9;
  assert.equal(price(s, "US-TX").bill.toFixed(2), "2320.00");
  s.household.homeValue = 770700 * 2;
  assert.equal(price(s, "US-IN").bill.toFixed(2), "2134.33");
  s.household.homeValue = 77070;
  assert.equal(price(s, "US-WA").bill, 0);
  assert.equal(price(s, "US-CO").bill.toFixed(2), "100.15");
  assert.equal(price(s, "US-NC").bill, 50);
  assert.equal(price(s, "US-NY").bill, 150);
});

test("Maine removes utilities once from the visitor's gross rent and preserves filed qualifying rent", () => {
  const s = household("ME", 35, 35000);
  s.tenure = "renter";
  s.household.monthlyQualifyingRent = 1329;
  s.household.qualifyingRentMonths = 12;
  s.filingUnit.meDisabledVeteran = false;
  assert.equal(price(s).total.toFixed(2), "5249.12");
  const filed = calculateHousehold(
    s,
    { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { requireExplicitAnswers: true },
  );
  assert.equal(filed.results[0].tax.netYearlyTax?.toFixed(2), "4890.12");
  s.household.monthlyQualifyingRent = 0;
  assert.equal(price(s).total.toFixed(2), "5949.12");
});

test("Home shows the Montana levy after PTAP and Minnesota before M1PR", () => {
  const mt = household("MT", 35, 30000);
  assert.equal(price(mt).bill.toFixed(2), "1843.56");
  const mn = household("MN");
  assert.equal(price(mn).bill, 4000);
  enterBill(mn, 4000);
  assert.equal(price(mn).total.toFixed(2), "17685.37");
  assert.ok(mn.homeOverrides);
  mn.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(price(mn).total.toFixed(2), "20107.37");
  mn.homeOverrides.annualPropertyBill = 1578;
  assert.equal(price(mn).total.toFixed(2), "17685.37");
});

test("personal answers beat the parcel, even a zero or an explicit relief choice", () => {
  for (const state of ["WY", "NJ"]) {
    const s = household(state, 35);
    enterBill(s, 2000);
    const original = structuredClone(s);
    const separate = price(s);
    assert.deepEqual(s, original);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    assert.equal(price(s).total, separate.total);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    assert.equal(price(s).total.toFixed(2), state === "WY" ? "15906.27" : "19007.81");
  }
  const nj = household("NJ", 70, 30000);
  enterBill(nj, 9000);
  nj.filingUnit.njPropertyPayments = 0;
  nj.filingUnit.njWorksheetH = 9000;
  assert.equal(price(nj).total.toFixed(2), "12918.63");
  const ks = household("KS", 70, 30000);
  ks.homeOverrides = { home: ks.home, year: ks.year, annualPropertyBill: 3000, ksHomestead: { svrBaseYear: false } };
  assert.equal(price(ks).total.toFixed(2), "7343.64");
  const nh = household("NH", 70, 30000);
  nh.household.homeValue = 200000;
  nh.nhHomesteadRelief = { assessedValueAfterExemptions: 0 };
  const zero = price(nh);
  assert.equal(zero.result.display?.seniorLaunchParcel, true);
  assert.equal(zero.result.display?.nhHomesteadRelief?.assessedValueAfterExemptions, 0);
  assert.equal(zero.bill, 0);
  enterBill(nh, 0);
  assert.equal(price(nh).bill, 0);
  const ne = household("NE", 70, 30000);
  ne.homeOverrides = { year: 2026, home: ne.home, annualPropertyBill: 3520, nePtcQualifiedPaid: 0 };
  assert.equal(price(ne).total.toFixed(2), "7355.22");
});

test("year data ties each payment convention to a loaded program and source", () => {
  for (const rule of [...Object.values(policy.exemptions), policy.montana])
    for (const source of rule.sources) assert.ok(year.sources[source], source);
  const programs = year.jurisdictions.flatMap(j =>
    j.housingCredits.status === "available" ? j.housingCredits.programs : [],
  );
  for (const [id, rule] of Object.entries(policy.programs)) {
    assert.ok(
      programs.some(p => p.program === id),
      id,
    );
    for (const source of rule.sources) assert.ok(year.sources[source], source);
  }
});

const separatePrograms = new Set(
  Object.entries(policy.programs)
    .filter(([, rule]) => rule.payment === "separate")
    .map(([id]) => id),
);
const separateStates = year.jurisdictions
  .filter(
    j =>
      j.housingCredits.status === "available" && j.housingCredits.programs.some(p => separatePrograms.has(p.program)),
  )
  .map(j => j.jurisdiction);

test("Home names separate payments and reselecting the displayed assumption leaves the relief choice unanswered", () => {
  for (const j of year.jurisdictions) {
    if (j.jurisdiction === "US-DC") continue;
    const s = household(j.jurisdiction.slice(3), 35);
    const fields = () => fieldsFor("Home", s, viewSchema.parse({}), topicEstimate({ scenario: s }, year, []));
    fields()
      .find(f => f.id === "annualPropertyBill")
      ?.set?.("3000");
    const relief = fields().find(f => f.id === "relief");
    assert.ok(relief?.set, s.home);
    assert.equal(relief.entry, "");
    const separate = separateStates.includes(s.home);
    assert.equal(relief.effective, separate ? "On the bill only" : "Yes");
    const before = price(s);
    if (separate) {
      assert.match(relief.hint ?? "", /On the bill only means the assessor’s reductions are included/, s.home);
      assert.ok(before.result.assumedAnswers?.some(a => a.control === "relief" && a.effective === relief.effective));
    }
    relief.set("");
    assert.equal(s.homeOverrides?.propertyReliefAlreadyIncluded, undefined);
    assert.equal(price(s).total, before.total);
    if (s.home === "US-NJ") {
      assert.ok(!before.result.assumedAnswers?.some(a => a.control === "njEmbeddedRelief"));
      assert.ok(!fields().some(f => f.id === "njEmbeddedRelief"));
    }
  }
});

function lines(result: ReturnType<typeof price>["result"]) {
  return ["property", "state-income"].map(id => result.tax.lines.find(l => l.id === id)?.amount);
}

test("following the Home tooltip counts each nonzero separate credit exactly once", () => {
  // Same owner and same levy either way. Start with the property line after
  // assessor reductions (notably MT PTAP and NY STAR), then take off only
  // the named payment. MA needs a large enough levy to leave a second credit.
  const cases = [
    ["AZ", "az-property-refund", 70, 3000, 4000],
    ["CT", "ct-property-tax-credit", 35, 40000, 4000],
    ["IL", "il-property-credit", 35, 40000, 4000],
    ["KS", "ks-svr-deferred", 70, 30000, 3000],
    ["MA", "ma-senior-circuit-breaker", 70, 20000, 6500],
    ["ME", "me-property-fairness", 70, 20000, 4000],
    ["MI", "mi-homestead-credit", 70, 20000, 4000],
    ["MN", "mn-homeowner-refund", 70, 42000, 4000],
    ["MO", "mo-property-relief-deferred", 70, 20000, 4000],
    ["MT", "mt-elderly-homeowner-renter-credit", 70, 28000, 20267],
    ["NE", "ne-community-college-credit", 35, 40000, 4000],
    ["NH", "nh-low-moderate-property-relief", 70, 20000, 4000],
    ["NJ", "nj-anchor-prior-year-proxy", 35, 40000, 4000],
    ["NM", "nm-county-low-income-property-rebate", 35, 16000, 1550],
    ["NY", "ny-real-property-credit", 70, 12000, 4000],
    ["OK", "ok-property-refund", 70, 10000, 4000],
    ["PA", "pa-property-tax-rent-rebate", 70, 20000, 4000],
    ["RI", "ri-elderly-disabled-property", 70, 20000, 4000],
    ["WI", "wi-school-property-credit", 35, 40000, 4000],
    ["WV", "wv-homestead-excess-property-tax-credit", 70, 20000, 4000],
    ["WY", "wy-property-tax-refund", 35, 40000, 304],
  ] as const;
  assert.deepEqual(
    cases.map(([code]) => `US-${code}`),
    separateStates.toSorted(),
  );
  for (const [code, program, age, wages, gross] of cases) {
    const s = household(code, age, wages);
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.filingUnit.adults[0].annualHealthPremium = 0;
    if (code === "NM") s.filingUnit.nmRebateCounty = "Bernalillo";
    if (code === "NY") s.household.homeValue = 65000;
    // Keep the DP-8 claim fixed even when Yes no longer supplies the example parcel.
    if (code === "NH")
      s.nhHomesteadRelief = {
        town: "manchester",
        assessedValueAfterExemptions: 160000,
        qualifyingHomesteadPercent: 100,
        equalizationRatio: 0.648,
        stateEducationTaxPerThousand: 0.99,
      };
    // Wisconsin only offers No on a saved gross bill.
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: gross, propertyReliefAlreadyIncluded: false };
    if (code === "NE") s.homeOverrides.nePtcQualifiedPaid = 200;
    const hint = fieldsFor("Home", s, viewSchema.parse({}), topicEstimate({ scenario: s }, year, [])).find(
      f => f.id === "relief",
    )?.hint;
    assert.ok(hint, code);
    const before = price(s);
    const [assessed] = lines(before.result);
    const income = before.result.incomeTax;
    assert.equal(income.status, "complete", code);
    const credit = income.value.stateTaxes[0].returnLines[`credit:${program}:applied`];
    assert.ok(assessed !== undefined && credit > 0 && assessed > credit, code);
    const net = Math.round(assessed - credit);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    s.homeOverrides.annualPropertyBill = net;
    if (code === "NJ") s.homeOverrides.njEmbeddedRelief = credit;
    const netTotal = price(s).total;
    const matches = Math.abs(netTotal - before.total) <= 1;
    assert.equal(hint.includes("Choose Yes"), matches, `${code}: gross/No ${before.total}, net/Yes ${netTotal}`);
    if (matches) {
      assert.match(hint, /separately paid .+Choose Yes if you already took that off too.*Choose No/, code);
    } else {
      assert.match(
        hint,
        /Enter the bill before the .+\. We calculate it separately\. If you subtracted it, add it back\./,
        code,
      );
      if (code !== "WI") assert.match(hint, /Choose No for a bill before assessor reductions/, code);
      s.homeOverrides.annualPropertyBill = Math.round(net + credit);
      assert.ok(Math.abs(price(s).total - before.total) <= 1, `${code} after adding the credit back`);
    }
  }
});

test("saved gross and net bills count each separate refund once on the tax lines and total", () => {
  for (const [state, age, wages, gross, net, stateTax, total] of [
    ["NM", 35, 16000, 1550, 1200, -191, 1973],
    ["WY", 35, 40000, 304, 76, 0, 5759],
    ["MN", 70, 42000, 4000, 1578, 1233, 8789.12],
    ["NJ", 35, 40000, 4000, 2500, 543, 9064],
  ] as const) {
    const s = household(state, age, wages);
    if (state !== "MN") {
      s.household = { annualTaxableSpending: 0, annualMiles: 0 };
      s.filingUnit.adults[0].annualHealthPremium = 0;
    }
    if (state === "NM") s.filingUnit.nmRebateCounty = "Bernalillo";
    for (const included of [false, true]) {
      const bill = included ? net : gross;
      s.homeOverrides = { home: s.home, year: 2026, annualPropertyBill: bill, propertyReliefAlreadyIncluded: included };
      if (state === "NJ" && included) s.homeOverrides.njEmbeddedRelief = gross - net;
      const expected = [bill, stateTax - (bill - net)];
      assert.deepEqual(lines(price(s).result), expected, state);
      const saved = restored(s, total);
      assert.deepEqual(lines(saved), expected, state);
      assert.equal(saved.display?.propertyReliefAlreadyIncluded, included);
    }
  }
});

test("return credits keep the same assessed bill and tax lines through both saved choices", () => {
  assert.equal(separateStates.length, 21);
  for (const home of separateStates) {
    if (["US-NM", "US-WY", "US-MN", "US-NJ", "US-KS"].includes(home)) continue;
    const s = household(home.slice(3), 35, 40000);
    s.household = { annualTaxableSpending: 0, annualMiles: 0 };
    s.filingUnit.adults[0].annualHealthPremium = 0;
    // No further local reductions at this income and age. The income tax
    // return, including any credit on it, is independent of the flag.
    enterBill(s, 3000);
    const before = price(s);
    const [payment, tax] = lines(before.result);
    assert.equal(payment, 3000);
    assert.ok(tax !== undefined && s.homeOverrides);
    for (const included of [false, true]) {
      s.homeOverrides.propertyReliefAlreadyIncluded = included;
      const result = restored(s, before.total);
      assert.deepEqual(lines(result), [3000, tax], home);
      assert.equal(result.tax.netYearlyTax, before.total, home);
      assert.equal(result.display?.propertyReliefAlreadyIncluded, included, home);
    }
  }
});

for (const row of review) {
  const [state, age, wages, bill, total, value] = row as [string, number, number, number, number, number?];
  test(`review ${state} age ${age} on ${wages}`, () => {
    const s = household(state, age, wages);
    if (value) s.household.homeValue = value;
    const estimate = price(s);
    assert.equal(Math.round(estimate.bill), bill);
    if (state === "IN") {
      const county = estimate.result.display?.inCountyTax?.tax;
      assert.ok(county && county.status === "available");
      assert.equal(county.value.toFixed(2), "231.48");
      assert.equal(estimate.bill.toFixed(2), "630.77");
    }
    if (state === "NE") assert.equal(estimate.total.toFixed(2), "15808.96");
    enterBill(s, bill);
    assert.ok(s.homeOverrides);
    assert.equal(price(s).total.toFixed(2), total.toFixed(2));
    for (const flag of [true, false]) {
      s.homeOverrides.propertyReliefAlreadyIncluded = flag;
      const entered = price(s);
      assert.equal(entered.result.display?.propertyReliefAlreadyIncluded, flag);
      assert.equal(entered.bill, bill);
      // Confirming the assessor's treatment keeps separate claims (#1259).
      const explicit: Record<string, number> = {
        MN: flag ? 11211.12 : total,
        KS: total,
        NJ: total,
        WV: total,
      };
      if (flag) explicit.NE = total;
      if (flag || state in explicit) assert.equal(entered.total.toFixed(2), (explicit[state] ?? total).toFixed(2));
    }
    if (state === "WV") {
      s.homeOverrides.wvSctcTax = 0;
      assert.equal(price(s).total.toFixed(2), "2973.54");
    }
    if (state === "KS") {
      s.household.homeValue = 252600;
      assert.equal(price(s).total.toFixed(2), age === 70 ? "6978.64" : "10359.13");
      delete s.homeOverrides.propertyReliefAlreadyIncluded;
      assert.equal(price(s).total.toFixed(2), total.toFixed(2));
    }
  });
}

// Set REVIEW_HOME_SWEEP=1 to run every combination. Sample each state in CI.
test("confirm values, follow-on bills, both relief choices and rent across the 50 states", t => {
  const full = process.env.REVIEW_HOME_SWEEP;
  let largest = 0;
  let example = "";
  let count = 0;
  let i = 0;
  for (const j of year.jurisdictions) {
    if (j.jurisdiction === "US-DC") continue;
    const { medianOwnerValue, monthlyGrossRent } = j.housing;
    assert.equal(medianOwnerValue.status, "available");
    assert.equal(monthlyGrossRent.status, "available");
    const ages = [[35], [66], [70], [80], [35, 66], [66, 35]];
    const wages = [18000, 42000, 85000, 210000];
    for (const householdAges of full ? ages : [ages[i % ages.length]])
      for (const income of full ? wages : [wages[i % wages.length]]) {
        const s = household(j.jurisdiction.slice(3), householdAges[0], income);
        if (householdAges.length === 2) {
          const first = s.filingUnit.adults[0];
          first.grossAnnualWages = income * 0.6;
          s.filingUnit.filingStatus = "married-filing-jointly";
          s.filingUnit.adults.push({ ...first, id: "adult-2", age: householdAges[1], grossAnnualWages: income * 0.4 });
        }
        const confirm = (before: number, after: number, action: string) => {
          const difference = Math.abs(before - after);
          const label = `${s.home} ages ${householdAges} wages ${income} ${action}`;
          assert.ok(difference <= 5, `${label} changed from ${before} to ${after}`);
          count++;
          if (difference > largest) {
            largest = difference;
            example = label;
          }
        };
        const blank = price(s);
        for (const ratio of [1, 0.5, 2, 4]) {
          s.household.homeValue = Math.round(medianOwnerValue.value * ratio);
          const scaled = price(s);
          if (ratio === 1) confirm(blank.total, scaled.total, "value");
          enterBill(s, Math.round(scaled.bill));
          assert.ok(s.homeOverrides);
          const paid = price(s);
          confirm(scaled.total, paid.total, `bill x${ratio}`);
          const relief = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "relief");
          assert.ok(relief?.set);
          relief.set("");
          assert.equal(price(s).total, paid.total, s.home);
          for (const choice of [true, false]) {
            if (s.home === "US-WI" && !choice) continue;
            s.homeOverrides.propertyReliefAlreadyIncluded = choice;
            const chosen = price(s);
            assert.equal(chosen.result.display?.propertyReliefAlreadyIncluded, choice);
            if (choice && !separateStates.includes(s.home)) assert.equal(chosen.total, paid.total, s.home);
          }
          delete s.homeOverrides;
        }
        s.household = {};
        s.tenure = "renter";
        const rent = price(s);
        s.household.monthlyQualifyingRent = monthlyGrossRent.value;
        confirm(rent.total, price(s).total, "rent");
      }
    i++;
  }
  assert.equal(i, 50);
  t.diagnostic(`${count} confirmations, largest difference $${largest.toFixed(2)} for ${example}`);
});

test("a partial NJ payment included on the bill only reduces the remaining cash", () => {
  const s = household("NJ", 70, 42000);
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    annualPropertyBill: 8000,
    propertyReliefAlreadyIncluded: true,
    njEmbeddedRelief: 1000,
  };
  assert.equal(price(s).total.toFixed(2), "11838.42");
  s.homeOverrides.annualPropertyBill = 9000;
  delete s.homeOverrides.njEmbeddedRelief;
  delete s.homeOverrides.propertyReliefAlreadyIncluded;
  assert.equal(price(s).total.toFixed(2), "11838.42");
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  assert.equal(price(s).total.toFixed(2), "11838.42");
});

test("the Kansas advance changes the payment once and a personal certification wins", () => {
  const s = household("KS", 66, 42000);
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    annualPropertyBill: 3000,
    ksHomestead: { svrQualification: "veteran" },
  };
  assert.equal(price(s).total.toFixed(2), "9994.13");
  s.homeOverrides.ksRefundAdvance = 100;
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  assert.deepEqual(lines(restored(s, 9994.13)), [2900, 1104]);
  s.homeOverrides.annualPropertyBill = 2900;
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.deepEqual(lines(restored(s, 9994.13)), [2900, 1104]);
  s.homeOverrides.ksHomestead = { svrQualification: "veteran", svrBaseYear: { value: 200000, tax: 2600 } };
  assert.equal(price(s).total.toFixed(2), "9994.13");
});

test("gross bills take only the printed credit, using the entered amount", () => {
  for (const [code, gross, net] of [
    ["VA", 2800, 1400],
    ["DE", 1000, 700],
    ["NY", 1000, 400],
    ["MD", 3100, 2580],
    ["IN", 2000, 1665],
    ["MT", 1368, 270],
  ] as const) {
    const s = household(code, 70, 85000);
    enterBill(s, net);
    const expected = price(s).total;
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    const paid = restored(s, expected);
    s.homeOverrides.annualPropertyBill = gross;
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    const result = price(s);
    assert.equal(result.total, expected, code);
    assert.deepEqual(lines(restored(s, expected)), lines(paid), code);
    assert.ok(
      result.result.assumedAnswers?.some(a => a.note.includes("additional bill credits")),
      code,
    );
  }
});

test("Montana applies the PTAP cap, higher tier and separate effective rate rounding", () => {
  const s = household("MT", 70, 85000);
  for (const [homeValue, bill] of [
    [213750, 135],
    [595650, 376.2],
    [880650, 1456.2],
    [1710000, 5115],
  ]) {
    s.household.homeValue = homeValue;
    assert.equal(price(s).bill, bill, String(homeValue));
  }
});

test("separate receipts and partial assessments keep the rest of the parcel", () => {
  const s = household("MN", 70, 42000);
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    mnPriorYearPropertyTaxRefund: { amountReceived: 100, federallyTaxableAmount: 0 },
  };
  assert.equal(price(s).total.toFixed(2), "8689.12");
  s.homeOverrides.annualPropertyBill = 4000;
  assert.equal(price(s).total.toFixed(2), "8689.12");
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(price(s).total.toFixed(2), "11111.12");
  s.homeOverrides.mnHomesteadRefundReceived = { priorYearHouseholdIncome: 45000 };
  assert.equal(price(s).total.toFixed(2), "11111.12");
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  assert.equal(price(s).total.toFixed(2), "8689.12");
  delete s.homeOverrides.propertyReliefAlreadyIncluded;
  s.homeOverrides.mnHomesteadRefundReceived = { priorYearHouseholdIncome: 200000 };
  assert.equal(price(s).total.toFixed(2), "11111.12");
  const nh = household("NH", 70, 30000);
  nh.nhHomesteadRelief = { qualifyingHomesteadPercent: 50 };
  const amount = price(nh);
  assert.equal(amount.bill, 2297.6);
  assert.equal(amount.result.display?.nhHomesteadRelief?.assessedValueAfterExemptions, 160000);
  assert.ok(!amount.result.assumedAnswers?.some(a => a.control === "nhDp8Share"));
  enterBill(nh, 2298);
  assert.equal(price(nh).total.toFixed(2), "5041.31");
});

test("NH DP-8 assessment and ownership each replace only their own answer", () => {
  const s = household("NH", 70, 30000);
  for (const bill of [undefined, 2298]) {
    if (bill) enterBill(s, bill);
    for (const field of ["assessedValueAfterExemptions", "qualifyingHomesteadPercent"] as const) {
      for (const value of [field === "assessedValueAfterExemptions" ? 160000 : 100, 0]) {
        s.nhHomesteadRelief = { [field]: value };
        const { total, result } = price(s);
        assert.deepEqual(result.display?.nhHomesteadRelief, {
          assessedValueAfterExemptions: bill ? 2298 / 0.01436 : 160000,
          qualifyingHomesteadPercent: 100,
          equalizationRatio: 0.648,
          stateEducationTaxPerThousand: 0.99,
          [field]: value,
        });
        assert.equal(total.toFixed(2), value ? (bill ? "5016.54" : "5016.14") : bill ? "5072.99" : "5072.59");
      }
    }
  }
});

test("NH Manchester lookup uses the disclosed senior ratio on a doubled home", () => {
  const s = household("NH", 70, 19750);
  s.household.homeValue = 974200;
  const town = topicEstimate({ scenario: s }, year, []).nhDp8?.towns.find(t => t.id === "manchester");
  assert.equal(town?.equalizationRatio, 0.648);
  assert.ok(price(s).result.assumedAnswers?.some(a => a.note.includes("Manchester (estimated ratio 0.648)")));
  for (const parcel of [
    { town: "manchester" },
    { town: "manchester", equalizationRatio: town.equalizationRatio, stateEducationTaxPerThousand: 0.99 },
  ]) {
    s.nhHomesteadRelief = parcel;
    assert.equal(price(s).total.toFixed(2), "9473.33");
  }
  for (const parcel of [
    { equalizationRatio: 0.99 },
    { town: "manchester", equalizationRatio: 0.99, stateEducationTaxPerThousand: 0.99 },
  ]) {
    s.nhHomesteadRelief = parcel;
    assert.equal(price(s).total.toFixed(2), "9398.84");
  }
});

test("NH saved rates survive moving from 65 to the senior parcel at 66", () => {
  const s = household("NH", 65, 19750);
  s.household.homeValue = 974200;
  enterBill(s, 8042);
  s.nhHomesteadRelief = { assessedValueAfterExemptions: 560000, qualifyingHomesteadPercent: 100 };
  const fields = () => fieldsFor("Home", s, viewSchema.parse({}), topicEstimate({ scenario: s }, year, []));
  const select = () => {
    const town = fields().find(f => f.id === "nhDp8Town");
    assert.ok(town?.set);
    town.set("manchester");
  };
  select();
  s.filingUnit.adults[0].age = 66;
  assert.equal(fields().find(f => f.id === "nhDp8Rates")?.effective, "Ratio 0.99 · $0.99/$1,000");
  assert.deepEqual(restored(s, saved.NH.saved).display?.nhHomesteadRelief, s.nhHomesteadRelief);
  s.nhHomesteadRelief.stateEducationTaxPerThousand = 0;
  assert.deepEqual(restored(s, saved.NH.zeroRate).display?.nhHomesteadRelief, s.nhHomesteadRelief);
  select();
  assert.equal(restored(s, saved.NH.fresh).display?.nhHomesteadRelief?.equalizationRatio, 0.648);
});

test("KS saved tax or advance with gross benefits keeps a total and honors line 6", () => {
  const s = household("KS", 70, 0);
  s.filingUnit.adults[0].unfiledSocialSecurity = { gross: 36000 };
  for (const ksHomestead of [{ eligibleGeneralPropertyTax: 3000 }, { refundAdvance: 0 }]) {
    for (const classification of [undefined, 36000, 0]) {
      s.homeOverrides = { home: s.home, year: s.year, ksHomestead: { ...ksHomestead } };
      if (classification !== undefined)
        s.homeOverrides.ksHomestead = { ...ksHomestead, eligibleSocialSecurityAndSsi: classification };
      const result = restored(s, classification === 0 ? saved.KS.zero : saved.KS.full);
      assert.equal(result.display?.ksHomestead?.eligibleSocialSecurityAndSsi, classification ?? 36000);
      assert.equal(
        result.assumedAnswers?.some(a => a.effective === "Full Social Security benefits"),
        classification === undefined,
      );
    }
  }
});

test("WV saved SCTC-A still applies beyond the senior example age range", () => {
  const s = household("WV", 75, 20000);
  s.filingUnit.adults[0].annualHealthPremium = 0;
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  for (const wvSctcTax of [200, 0]) {
    s.homeOverrides = {
      home: s.home,
      year: s.year,
      wvSctcTax,
      cityEffectivePercentOfGross: 0,
      countyEffectivePercentOfGross: 0,
    };
    const result = restored(s, wvSctcTax ? saved.WV.paid : saved.WV.zero);
    assert.equal(result.display?.wvSctcTax, wvSctcTax);
    assert.ok(!result.assumedAnswers?.some(a => a.control === "wvSctcTax"));
  }
});

test("NE omits the bill assumption beside the total when both payments are explicitly zero", () => {
  const s = household("NE", 70, 30000);
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 0, nePtcQualifiedPaid: 0 };
  const estimate = () => topicEstimate({ scenario: s, chartMembers: [s.home] }, year, []);
  const { home, chart } = estimate();
  assert.equal(home.status, "available");
  assert.equal(home.tax.netYearlyTax?.toFixed(2), "3835.22");
  assert.ok(!home.assumedAnswers.some(a => a.control === "relief"));
  assert.doesNotMatch(chart[0].assumption ?? "", /Property relief included in bill/);
  const line = home.tax.lines.find(l => l.id === "state-income");
  assert.ok(line?.amount !== undefined);
  assert.doesNotMatch(line.assumption ?? "", /Property relief included in bill/);
  for (const choice of [true, false]) {
    s.homeOverrides.propertyReliefAlreadyIncluded = choice;
    assert.equal(price(s).total, home.tax.netYearlyTax);
  }
  delete s.homeOverrides.propertyReliefAlreadyIncluded;
  s.homeOverrides.annualPropertyBill = 3520;
  const paid = estimate().home;
  assert.equal(paid.status, "available");
  assert.ok(paid.assumedAnswers.some(a => a.control === "relief"));
});

test("NE scales assumed line 2a before rounding and preserves other payments", () => {
  const s = household("NE", 70, 30000);
  for (const included of [true, false]) {
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 0, propertyReliefAlreadyIncluded: included };
    assert.equal(price(s).total.toFixed(2), "3835.22");
    s.homeOverrides.nePtcQualifiedPaid = 52;
    assert.equal(price(s).total.toFixed(2), "3783.22");
    delete s.homeOverrides.nePtcQualifiedPaid;
    s.homeOverrides.annualPropertyBill = included ? 25 : 1157.25;
    assert.equal(price(s).total.toFixed(2), included ? "3860.22" : "4697.82");
    if (included) {
      delete s.homeOverrides.propertyReliefAlreadyIncluded;
      assert.equal(price(s).total.toFixed(2), "3860.22");
    }
  }
});

test("NJ prior payments use the disclosed recovery before shared spending, only for visitors", () => {
  const s = household("NJ", 70, 30000);
  for (const bill of [undefined, 9000]) {
    if (bill) enterBill(s, bill);
    s.filingUnit.njPropertyPayments = 3738;
    const { total, result } = price(s);
    assert.equal(total.toFixed(2), "9194.63");
    assert.equal(result.assumedAnswers?.find(a => a.control === "njTaxableRecovery")?.effective, "$0");
    assert.equal(s.filingUnit.njTaxableRecovery, undefined);
    const filed = calculateHousehold(
      s,
      { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === s.home) },
      { typicalSeniorHomes: [s.home], requireExplicitAnswers: true },
    );
    assert.equal(filed.quantities.annualTaxableSpending.status, "missing");
    s.filingUnit.njTaxableRecovery = 0;
    assert.equal(price(s).total, total);
    delete s.filingUnit.njTaxableRecovery;
    s.filingUnit.njPropertyPayments = 0;
    assert.equal(price(s).total.toFixed(2), "12932.63");
  }
});

test("KS retains the base year, classification and general tax independently", () => {
  const s = household("KS", 70, 30000);
  for (const [ksHomestead, expected] of [
    [{ svrBaseYear: { value: 200000, tax: 2600 } }, "6978.64"],
    [{ svrQualification: "none" }, "6978.64"],
    [{ eligibleGeneralPropertyTax: 3000 }, "6978.64"],
    [{ refundAdvance: 0 }, "6978.64"],
    [{ svrBaseYear: false }, "7343.64"],
    [{ eligibleGeneralPropertyTax: 0 }, "7378.64"],
  ] as const) {
    s.homeOverrides = { home: s.home, year: s.year, ksHomestead };
    assert.equal(price(s).total.toFixed(2), expected);
    s.homeOverrides.annualPropertyBill = 3000;
    assert.equal(price(s).total.toFixed(2), expected);
  }
});

test("WV SCTC-A can be confirmed or zeroed before the bill", () => {
  const s = household("WV", 66, 18000);
  for (const wvSctcTax of [200, 0]) {
    s.homeOverrides = { home: s.home, year: s.year, wvSctcTax };
    const { total, result } = price(s);
    assert.equal(total.toFixed(2), wvSctcTax ? "2773.54" : "2973.54");
    assert.equal(result.display?.wvSctcTax, wvSctcTax);
    assert.ok(!result.assumedAnswers?.some(a => a.control === "wvSctcTax"));
  }
});

test("RI line 2 accepts the displayed whole-dollar estimate and zero", () => {
  const s = household("RI", 70, 0);
  s.household = { annualTaxableSpending: 0, annualMiles: 0 };
  s.filingUnit.riEligibleTax = 3771;
  assert.equal(price(s).total.toFixed(2), "3055.80");
  s.filingUnit.riEligibleTax = 0;
  assert.equal(price(s).total.toFixed(2), "3770.80");
});

test("VT each housesite field preserves the remaining values with and without a bill", () => {
  const s = household("VT", 70, 30000);
  const parcel = {
    listedHousesiteValue: 250000,
    educationRatePercent: 1.2,
    municipalRatePercent: 0.4,
    commonLevelOfAppraisal: 1,
    incomeSpendingAdjustment: 1,
  };
  const base = price(s);
  for (const [field, shown] of Object.entries(parcel)) {
    for (const value of shown === 1 ? [shown] : [shown, 0]) {
      s.homeOverrides = { home: s.home, year: s.year, vtHomestead: { [field]: value } };
      for (const bill of [undefined, 4000]) {
        if (bill) s.homeOverrides.annualPropertyBill = bill;
        const { result, total } = price(s);
        assert.deepEqual(result.display?.vtHomestead, { ...parcel, [field]: value });
        if (value === shown) assert.equal(total, base.total);
      }
    }
  }
});
