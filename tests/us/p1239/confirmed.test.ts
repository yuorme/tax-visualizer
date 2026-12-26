import assert from "node:assert/strict";
import test from "node:test";
import policy from "../../../data/us/2026/publication/property-bills.json" with { type: "json" };
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import golden from "./golden.json" with { type: "json" };
import review from "./review.json" with { type: "json" };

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
  const bill = result.inputs.annualOwnerTax;
  assert.equal(bill.status, "available", destination);
  assert.equal(result.tax.status, "complete", destination);
  return { total: result.tax.netYearlyTax, bill: bill.value, result };
}

function enterBill(s: UsScenario, annualPropertyBill: number) {
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill };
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
        assert.ok(Math.abs(price(s).total - base.total) <= 5, `${label} both`);
        delete s.household.homeValue;
        assert.ok(Math.abs(price(s).total - base.total) <= 5, `${label} bill`);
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
  const ptc = ne.result.inputs.nePtcQualifiedPaid;
  assert.ok(ptc && ptc.status === "available");
  assert.equal(ptc.value, 57);
  assert.equal(price(s, "US-MA").result.inputs.maExampleAssessment, 550000);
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
    assert.equal(price(s).total, separate.total);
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
  assert.ok(!price(nh).result.inputs.seniorLaunchParcel);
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

for (const row of review) {
  const [state, age, wages, bill, total, value] = row as [string, number, number, number, number, number?];
  test(`review ${state} age ${age} on ${wages}`, () => {
    const s = household(state, age, wages);
    if (value) s.household.homeValue = value;
    const estimate = price(s);
    assert.equal(Math.round(estimate.bill), bill);
    if (state === "IN") {
      const county = estimate.result.inputs.inCountyTax?.tax;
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
      assert.equal(entered.result.inputs.propertyReliefAlreadyIncluded, flag);
      assert.equal(entered.bill, bill);
      if (flag || ["MN", "KS", "NJ", "WV"].includes(state)) assert.equal(entered.total.toFixed(2), total.toFixed(2));
    }
    if (state === "WV") {
      s.homeOverrides.wvSctcTax = 0;
      assert.equal(price(s).total.toFixed(2), "2973.54");
    }
    if (state === "KS") {
      s.household.homeValue = 252600;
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
          for (const choice of [true, false]) {
            if (s.home === "US-WI" && !choice) continue;
            s.homeOverrides.propertyReliefAlreadyIncluded = choice;
            const chosen = price(s);
            assert.equal(chosen.result.inputs.propertyReliefAlreadyIncluded, choice);
            if (choice === paid.result.inputs.propertyReliefAlreadyIncluded)
              confirm(scaled.total, chosen.total, `bill x${ratio} relief ${choice}`);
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
  assert.equal(price(s).total.toFixed(2), "9994.13");
  s.homeOverrides.annualPropertyBill = 2900;
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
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
    s.homeOverrides.annualPropertyBill = gross;
    s.homeOverrides.propertyReliefAlreadyIncluded = false;
    const result = price(s);
    assert.equal(result.total, expected, code);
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
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  assert.equal(price(s).total.toFixed(2), "8689.12");
  s.homeOverrides.mnHomesteadRefundReceived = { priorYearHouseholdIncome: 200000 };
  assert.equal(price(s).total.toFixed(2), "11111.12");
  const nh = household("NH", 70, 30000);
  nh.nhHomesteadRelief = { qualifyingHomesteadPercent: 50 };
  const amount = price(nh);
  assert.equal(amount.bill, 2297.6);
  assert.equal(amount.result.inputs.nhHomesteadRelief?.assessedValueAfterExemptions, 160000);
  assert.ok(!amount.result.assumedAnswers?.some(a => a.control === "nhDp8Share"));
  enterBill(nh, 2298);
  assert.equal(price(nh).total.toFixed(2), "5041.31");
});
