import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import {
  defaultUsScenario,
  readUsDraft,
  restoreUsScenario,
  usScenarioHash,
} from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";
import claims from "./claims.json" with { type: "json" };
import golden from "./golden.json" with { type: "json" };

const data = productionYear(2026);
const withheld = withheldJurisdictions(2026);
const states = jurisdictionSchema.options;

function owner(home: Jurisdiction, ...ages: number[]) {
  const s = defaultUsScenario();
  s.home = home;
  s.household = { annualMiles: 0, annualTaxableSpending: 0 };
  s.filingUnit.filingStatus = ages.length === 2 ? "married-filing-jointly" : "single";
  s.filingUnit.adults = ages.map((age, i) => ({ ...s.filingUnit.adults[0], age, id: `adult-${i + 1}` }));
  return s;
}

function page(scenario: UsScenario, destination?: Jurisdiction) {
  const estimate = topicEstimate(
    { scenario, destination, chartMembers: destination ? [scenario.home, destination] : [scenario.home] },
    data,
    withheld,
  );
  const { home, destination: away } = estimate;
  assert.equal(home.status, "available");
  const view = viewSchema.parse({ destination });
  const fields = fieldsFor("Home", scenario, view, estimate);
  return { home, away, fields, chart: estimate.chart };
}

test("all 1,530 visitor totals against the original explicit-bill path, with every senior gap named", () => {
  let count = 0,
    complete = 0,
    owners = 0,
    before = 0;
  const gaps: string[] = [];
  for (const profile of loadProfiles(2026).profiles) {
    delete profile.seniorResidence;
    delete profile.caseFacts;
    for (const tenure of profile.tenures)
      for (const home of ["US-FL", "US-WA"] as const) {
        const chartMembers = states.filter(state => (state === "US-FL") === (home === "US-WA"));
        const scenario = profileScenario(profile, tenure, home);
        const jurisdictions = data.jurisdictions.filter(
          j => j.jurisdiction === home || chartMembers.includes(j.jurisdiction),
        );
        const original = calculateHousehold(scenario, { ...data, jurisdictions }).results;
        const estimate = topicEstimate({ scenario, chartMembers }, data, withheld);
        for (const bar of estimate.chart) {
          const label = `${profile.id}/${tenure} ${bar.jurisdiction}`;
          const old = original.find(r => r.jurisdiction === bar.jurisdiction);
          const row = estimate.states.find(r => r.jurisdiction === bar.jurisdiction);
          assert.ok(old && row, label);
          count++;
          if (old.tax.status === "complete") {
            complete++;
            assert.equal(bar.total, old.tax.netYearlyTax, label);
          }
          if (bar.jurisdiction === "US-DC") {
            assert.equal(row.status, "withheld");
            assert.equal(row.netTax, null);
            continue;
          }
          assert.equal(bar.total, row.netTax, label);
          if (row.status === "blank") gaps.push(`${label} ${row.questions.map(q => q.path)}`);
          assert.equal(row.status, "complete", label);
          if (tenure !== "owner" || !profile.id.includes("senior")) continue;
          owners++;
          if (old.tax.status === "incomplete") {
            before++;
            if (label === "single-senior-working-pension/owner US-KS") {
              // #1259. Wages alone exceed every claim limit. Use the FL
              // median at the KS rate with either pension classification.
              assert.match(bar.assumption ?? "", /typical bill without a senior discount assumed/i);
              assert.ok(row.assumedAnswers.some(a => a.control === "ksPension-1"));
              const entered = structuredClone(scenario);
              entered.filingUnit.adults[0].ksPension = "ordinary";
              const result = calculateHousehold(
                entered,
                {
                  ...data,
                  jurisdictions: jurisdictions.filter(j => j.jurisdiction === home || j.jurisdiction === "US-KS"),
                },
                { typicalSeniorHomes: ["US-KS"] },
              ).results.find(r => r.jurisdiction === "US-KS");
              assert.equal(result?.tax.lines.find(l => l.id === "property")?.amount?.toFixed(2), "4888.38");
              assert.equal(result?.tax.netYearlyTax, bar.total);
            } else if (bar.jurisdiction !== "US-ND") {
              assert.match(bar.assumption ?? "", /typical home for a senior owner assumed/i, label);
              assert.ok(
                row.assumedAnswers.some(a => a.note.includes("parcel")),
                label,
              );
            }
          }
        }
      }
  }
  assert.deepEqual({ count, complete, owners, before }, { count: 1530, complete: 1067, owners: 200, before: 193 });
  assert.deepEqual(gaps, []);
});

test("California retirees aged 70 and 68 with a $30,000 pension, all other entries blank", () => {
  const s = owner("US-CA", 70, 68);
  s.household = {};
  s.filingUnit.adults[0].annualQualifyingPension = 30000;
  const result = topicEstimate({ scenario: s, chartMembers: states }, data, withheld);
  assert.equal(result.home.status, "available");
  assert.equal(result.home.tax.netYearlyTax?.toFixed(2), "3483.72");
  assert.deepEqual(
    result.states
      .filter(r => r.netTax === null)
      .map(r => r.jurisdiction)
      .sort(),
    ["US-DC"],
  );
  assert.deepEqual(
    result.states
      .filter(r => r.status === "blank")
      .flatMap(r => r.questions.map(q => q.path))
      .sort(),
    [],
  );
});

test("one typical bill per home, including separate relief, limits and ceilings", () => {
  for (const [code, expected] of Object.entries(golden)) {
    const state = jurisdictionSchema.parse(code);
    const { home } = page(owner(state, 70));
    const bill = home.inputs.annualOwnerTax;
    assert.equal(bill.status, "available", code);
    assert.equal(bill.origin, "Default");
    assert.equal(bill.value, expected, code);
    assert.equal(home.inputs.seniorLaunchParcel, true);
    assert.equal(home.tax.lines.find(l => l.id === "property")?.amount, expected);
  }
});

test("year-end ages, January 1 and blindness select the parcel before scaling the assessment", () => {
  const rate = 0.00704061742948125;
  for (let age = 60; age <= 95; age++) {
    const s = owner("US-CA", age);
    const { home } = page(s);
    const eligible = age >= 66 && age <= 74;
    assert.equal(!!home.inputs.seniorLaunchParcel, eligible, String(age));
    assert.equal(home.tax.netYearlyTax?.toFixed(2), eligible ? "1930.00" : (770700 * rate).toFixed(2), String(age));
  }
  const couple = owner("US-CA", 62, 70);
  assert.equal(page(couple).home.tax.netYearlyTax, 1930);
  couple.filingUnit.adults[0].legallyBlind = true;
  assert.equal(page(couple).home.tax.netYearlyTax?.toFixed(2), "5426.20");
  const jan = owner("US-CA", 65);
  jan.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(page(jan).home.tax.netYearlyTax?.toFixed(2), "5426.20");
  const wa = owner("US-WA", 70);
  wa.household.homeValue = 300000;
  // Frozen value $300,000 × (300,000 / 605,600), 40% taxable at six mills (#1239).
  assert.equal(page(wa).home.tax.netYearlyTax?.toFixed(2), "356.67");
  wa.household.homeValue = 0;
  assert.equal(page(wa).home.tax.netYearlyTax, 0);
});

test("home and comparison controls replace only their own assumption, including zero and clearing", () => {
  const s = owner("US-CA", 70);
  const hash = usScenarioHash(s);
  const { home, away, fields, chart } = page(s, "US-TX");
  assert.equal(usScenarioHash(s), hash);
  assert.deepEqual(readUsDraft(new URLSearchParams(hash.slice(1))), s);
  assert.equal(away.status, "available");
  for (const [i, id, column] of [
    [0, "annualPropertyBill", home],
    [1, "txComparisonPropertyBill", away],
  ] as const) {
    const field = fields.find(f => f.id === id);
    assert.ok(field?.set);
    assert.equal(field.entered, false);
    const note = column.assumedAnswers.find(a => a.control === id);
    assert.equal(note?.label, field.label);
    assert.ok(note && chart[i].assumption?.includes(note.note));
    assert.match(field.hint ?? "", /typical home for a senior owner assumed/i);
    for (const bill of [0, 4321]) {
      field.set(String(bill));
      const { chart: edited } = page(s, "US-TX");
      assert.equal(edited[i].total, bill);
      assert.equal(edited[1 - i].total, chart[1 - i].total);
      assert.doesNotMatch(edited[i].assumption ?? "", /typical/i);
    }
    field.set("");
    assert.deepEqual(page(s, "US-TX").chart, chart);
  }
  // Clearing can leave the empty home/year scope behind. Neither bill is an answer.
  const restored = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  assert.ok(restored);
  assert.equal(restored.homeOverrides?.annualPropertyBill, undefined);
  assert.equal(restored.txComparisonPropertyBill, undefined);
  assert.equal(restored.seniorResidence, undefined);
  assert.deepEqual(page(restored, "US-TX").chart, chart);
  const compared = page(s, "US-AK");
  assert.match(compared.chart[1].assumption ?? "", /comparison bill is not covered/);
});

test("an incompatible assessment or a withheld state cannot borrow the example's other claims", () => {
  const s = owner("US-CO", 66);
  const early = page(s).home;
  assert.equal(early.inputs.seniorLaunchParcel, undefined);
  assert.equal(early.inputs.coDisabilityBenefitsRuledOut, true);
  assert.ok(early.assumedAnswers.some(a => a.note.includes("Not covered: Colorado disability assistance")));
  assert.equal(early.inputs.annualOwnerTax.status, "available");
  assert.match(
    early.assumedAnswers.find(a => a.control === "annualPropertyBill")?.note ?? "",
    /without a senior discount/,
  );
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assert.equal(page(s).home.inputs.seniorLaunchParcel, true);
  const held = topicEstimate({ scenario: s }, data, ["US-CO"]);
  assert.equal(held.states[0].status, "withheld");
  assert.deepEqual(held.states[0].assumedAnswers, []);
  const explicit = calculateHousehold(
    s,
    { ...data, jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === s.home) },
    { requireExplicitAnswers: true, typicalSeniorHomes: [s.home] },
  );
  assert.equal(explicit.results[0].inputs.seniorLaunchParcel, undefined);
});

test("a personal pension classification still controls the return with a typical parcel", () => {
  const s = owner("US-CA", 70);
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = 70000;
  const ordinary = page(s).home;
  assert.match(ordinary.assumedAnswers[0].note, /ordinary private pensions/);
  adult.caPension = "railroad";
  const railroad = page(s).home;
  assert.equal(railroad.inputs.seniorLaunchParcel, true);
  assert.ok(railroad.tax.netYearlyTax !== null && ordinary.tax.netYearlyTax !== null);
  assert.ok(railroad.tax.netYearlyTax < ordinary.tax.netYearlyTax);
  assert.equal(railroad.tax.lines.find(l => l.id === "state-income")?.amount, 0);
});

test("100 seeded owners keep explicit bills identical to main and never save guesses", () => {
  let seed = 1227;
  const next = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return Math.floor((seed / 2147483647) * n);
  };
  const published = states.filter(code => code !== "US-DC");
  for (let i = 0; i < 100; i++) {
    const state = published[i % published.length];
    const ages = [65 + next(31)];
    if (next(2)) ages.unshift(60 + next(36));
    const s = owner(state, ...ages);
    const adult = s.filingUnit.adults[0];
    adult.annualQualifyingPension = next(70001);
    adult.grossAnnualWages = next(50001);
    if (next(5) === 0) adult.legallyBlind = true;
    if (next(4) === 0) s.household.homeValue = next(900001);
    const original = structuredClone(s);
    const result = page(s).home;
    assert.deepEqual(s, original);
    assert.equal(result.inputs.annualOwnerTax.status, "available", state);
    assert.equal(result.inputs.annualOwnerTax.origin, "Default", state);
    assert.ok(
      result.tax.netYearlyTax !== null || result.tax.gaps.every(g => !g.reason.includes("annualPropertyBill")),
      state,
    );
    s.homeOverrides = { year: s.year, home: state, annualPropertyBill: i < 50 ? 0 : 1 + next(10000) };
    const main = calculateHousehold(s, {
      ...data,
      jurisdictions: data.jurisdictions.filter(j => j.jurisdiction === state),
    }).results[0];
    const edited = page(s).home;
    if (main.tax.status === "complete") {
      assert.equal(edited.tax.netYearlyTax, main.tax.netYearlyTax, state);
      assert.deepEqual(
        edited.tax.lines.map(l => l.amount),
        main.tax.lines.map(l => l.amount),
        state,
      );
    } else {
      assert.equal(edited.tax.status, "complete", state);
      assert.ok(edited.assumedAnswers.length, state);
    }
    assert.deepEqual(edited.inputs.annualOwnerTax, main.inputs.annualOwnerTax, state);
    assert.ok(!edited.assumedAnswers.some(a => a.control === "annualPropertyBill"), state);
  }
});

test("a zero home or comparison bill stays personal when another answer is missing", () => {
  const s = owner("US-NM", 70);
  s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 0 };
  s.filingUnit.adults[0].annualQualifyingPension = 30000;
  s.paComparisonPropertyBill = 0;
  const { home, away } = page(s, "US-PA");
  assert.equal(away.status, "available");
  for (const column of [home, away]) {
    assert.equal(column.tax.status, "complete");
    assert.equal(column.inputs.annualOwnerTax.status, "available");
    assert.equal(column.inputs.annualOwnerTax.value, 0);
    assert.ok(!column.assumedAnswers.some(a => /PropertyBill/.test(a.control)));
  }
});

test("PA-1000 line 14 uses the resolved bill at home and away unless entered, including zero", () => {
  for (const home of ["US-PA", "US-FL"] as const) {
    const s = owner(home, 70);
    s.filingUnit.adults[0].grossAnnualWages = 30000;
    const pa = () => {
      const r = home === "US-PA" ? page(s).home : page(s, "US-PA").away;
      assert.equal(r.status, "available");
      return r;
    };
    assert.ok(pa().assumedAnswers.some(a => a.control === "householdIncomeLine13"));
    for (const { paid, expected } of claims.pa1000) {
      s.pa1000 = { householdIncomeLine13: 30000, supplementalCityResident: false, qualifyingPropertyTaxPaid: paid };
      const r = pa();
      assert.equal(r.tax.netYearlyTax?.toFixed(2), expected);
      assert.equal(r.tax.lines.find(l => l.id === "property")?.amount, 3000);
      assert.equal(
        r.assumedAnswers.some(a => a.control === "qualifyingPropertyTaxPaid"),
        paid === undefined,
      );
      assert.ok(
        !r.assumedAnswers.some(a => a.control === "householdIncomeLine13" || a.control === "supplementalCityResident"),
      );
    }
    s.filingUnit.adults[0].age = 75;
    delete s.pa1000?.qualifyingPropertyTaxPaid;
    const ordinary = pa();
    const bill = ordinary.inputs.annualOwnerTax;
    assert.equal(bill.status, "available");
    assert.ok(ordinary.tax.netYearlyTax !== null);
    assert.equal((ordinary.tax.netYearlyTax - bill.value).toFixed(2), "3578.33");
  }
});

test("saved examples retry incompatible parcels and keep complete bills", () => {
  for (const age of [70, 75]) {
    const s = owner("US-CA", age);
    s.seniorResidence = "launch-2026";
    const hash = usScenarioHash(s);
    const restored = readUsDraft(new URLSearchParams(hash.slice(1)));
    assert.ok(restored?.seniorResidence);
    assert.deepEqual(restored, s);
    const restoredHash = usScenarioHash(restored);
    const r = page(restored).home;
    assert.equal(r.tax.netYearlyTax?.toFixed(2), age === 70 ? "1930.00" : "5426.20");
    assert.equal(!!r.inputs.seniorLaunchParcel, age === 70);
    assert.equal(usScenarioHash(restored), restoredHash);
    delete s.seniorResidence;
    assert.equal(r.tax.netYearlyTax, page(s).home.tax.netYearlyTax);
  }
});

test("ID and HI mark each blank credit control on both routes and respect entered months", () => {
  for (const [state, id, delta] of [
    ["US-ID", "idFoodMonths-1", claims.idFoodCredit],
    ["US-HI", "hiAdultPresenceMonths-1", claims.hiFoodCredit],
  ] as const) {
    for (const local of [true, false]) {
      const s = owner(local ? state : "US-FL", 70);
      s.filingUnit.adults[0].grossAnnualWages = 20000;
      const destination = local ? undefined : state;
      const read = () => topicEstimate({ scenario: s, destination, chartMembers: [state] }, data, withheld);
      const before = read();
      const note = before.states.find(r => r.jurisdiction === state)?.assumedAnswers.find(a => a.control === id);
      assert.ok(note && before.chart[0].assumption?.includes(note.note));
      const field = fieldsFor("Household", s, viewSchema.parse({ destination }), before).find(f => f.id === id);
      assert.ok(field?.set && field.hint?.includes(note.note));
      assert.equal(field.label, note.label);
      const total = before.chart[0].total;
      assert.ok(total !== null);
      for (const months of [12, 0]) {
        field.set(String(months));
        const after = read();
        assert.equal(after.chart[0].total, total + (months ? 0 : delta));
        assert.ok(!after.states.find(r => r.jurisdiction === state)?.assumedAnswers.some(a => a.control === id));
      }
    }
  }
});

test("Hawaii discloses dependent months even when nobody clears nine months", () => {
  const child = loadProfiles(2026).profiles.find(p => p.id === "mfj-two-children")?.filingUnit.dependents[0];
  assert.ok(child);
  for (const home of ["US-HI", "US-FL"] as const) {
    const s = owner(home, 70);
    Object.assign(s.filingUnit.adults[0], { grossAnnualWages: 20000, hiPresenceMonths: 9 });
    const d = { ...child, monthsInHome: 8 };
    s.filingUnit.dependents = [d];
    const read = () =>
      topicEstimate(
        { scenario: s, destination: home === "US-FL" ? "US-HI" : undefined, chartMembers: ["US-HI"] },
        data,
        withheld,
      ).chart[0];
    const before = read();
    assert.match(before.assumption ?? "", /8 months assumed.*Dependent 1 months in Hawaii/);
    assert.ok(before.total !== null);
    for (const months of [8, 9, 10]) {
      d.hiPresenceMonths = months;
      const entered = read();
      assert.doesNotMatch(entered.assumption ?? "", /Dependent 1 months in Hawaii/);
      // N-311 line 7, under $15,000 AGI. Only the child can earn the $220.
      assert.equal(entered.total?.toFixed(2), (before.total - (months === 10 ? 220 : 0)).toFixed(2));
      delete d.hiPresenceMonths;
      d.monthsInHome = months;
      const blank = read();
      assert.equal(blank.total, entered.total);
      assert.match(blank.assumption ?? "", new RegExp(`${months} months assumed.*Dependent 1 months in Hawaii`));
    }
    s.seniorResidence = "launch-2026";
    s.filingUnit.adults[0].age = 40;
    d.monthsInHome = 9;
    assert.match(read().assumption ?? "", /9 months assumed.*Dependent 1 months in Hawaii/);
    s.filingUnit.adults[0].grossAnnualWages = 90000;
    assert.doesNotMatch(read().assumption ?? "", /Dependent 1 months in Hawaii/);
  }
});

test("saved senior claims survive typed, restored and shared bills without a bill assumption", () => {
  for (const [home, destination, bill, id, delta] of [
    ["US-ID", undefined, "annualPropertyBill", "idFoodMonths-1", claims.idFoodCredit],
    ["US-FL", "US-ID", "idComparisonPropertyBill", "idFoodMonths-1", claims.idFoodCredit],
    ["US-HI", undefined, "annualPropertyBill", "hiAdultPresenceMonths-1", claims.hiFoodCredit],
  ] as const) {
    const s = owner(home, 70);
    s.seniorResidence = "launch-2026";
    s.filingUnit.adults[0].grossAnnualWages = 20000;
    for (const amount of [4000, 0]) {
      const field = page(s, destination).fields.find(f => f.id === bill);
      assert.ok(field?.set);
      field.set(String(amount));
      const linked = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
      assert.ok(linked);
      for (const scenario of [s, restoreUsScenario(JSON.parse(JSON.stringify(s))), linked]) {
        const result = page(scenario, destination);
        const column = destination ? result.away : result.home;
        assert.equal(column.status, "available");
        assert.equal(column.inputs.annualOwnerTax.status, "available");
        assert.equal(column.inputs.annualOwnerTax.value, amount);
        assert.ok(!column.assumedAnswers.some(a => a.control === bill));
        const note = column.assumedAnswers.find(a => a.control === id);
        const bar = result.chart.at(-1);
        assert.ok(bar && note && bar.assumption?.includes(note.note));
        assert.ok(bar.total !== null);
        const explicit = structuredClone(scenario);
        const adult = explicit.filingUnit.adults[0];
        const key = home === "US-HI" ? "hiPresenceMonths" : "idFoodMonths";
        for (const months of [12, 0]) {
          adult[key] = months;
          const after = page(explicit, destination).chart.at(-1);
          assert.equal(after?.total, bar.total + (months ? 0 : delta));
          assert.ok(!after?.assumption?.includes(note.note));
        }
      }
    }
  }
});

test("mixed spouses keep a Hawaii zero and Oregon No separate from a blank", () => {
  const s = owner("US-HI", 70, 68);
  Object.assign(s.filingUnit.adults[0], { hiPresenceMonths: 0, orSevereDisability: false });
  const { home, away } = page(s, "US-OR");
  assert.equal(away.status, "available");
  for (const [column, key] of [
    [home, "hiAdultPresenceMonths"],
    [away, "orSevereDisability"],
  ] as const)
    assert.deepEqual(
      column.assumedAnswers.filter(a => a.control.startsWith(key)).map(a => a.control),
      [`${key}-2`],
    );
});

test("NJ discloses the blank taxable recovery on example payments but not on zero payments", () => {
  const s = owner("US-NJ", 70);
  const recovery = () => page(s).home.assumedAnswers.find(a => a.control === "njTaxableRecovery");
  assert.equal(recovery()?.effective, "$0");
  s.filingUnit.njPropertyPayments = 0;
  assert.equal(recovery(), undefined);
});

test("claim notes stop at the income and pension tests", () => {
  for (const [state, pattern] of [
    ["US-NY", /^ny(Residence|RealProperty)/],
    ["US-RI", /^ri(AdditionalMember|LandRent|EligibleTax)/],
  ] as const) {
    const s = owner(state, 70);
    s.filingUnit.adults[0].grossAnnualWages = 90000;
    assert.ok(!page(s).home.assumedAnswers.some(a => pattern.test(a.control)));
  }
  const s = owner("US-OR", 60, 71);
  s.filingUnit.adults[0].annualQualifyingPension = 18000;
  s.filingUnit.adults[1].grossAnnualWages = 15000;
  const assumed = () => page(s).home.assumedAnswers.some(a => a.control === "orRetirementHouseholdIncome");
  assert.equal(assumed(), false);
  s.filingUnit.adults[0].age = 70;
  assert.equal(assumed(), true);
});

test("the shared CA and HI rent note names the rendered box both ways", () => {
  for (const home of ["US-CA", "US-HI"] as const) {
    const result = page(owner(home, 70), home === "US-HI" ? "US-CA" : "US-HI");
    const rent = result.fields.find(f => f.id === "monthlyQualifyingRent");
    assert.ok(rent?.set);
    assert.equal(result.away.status, "available");
    for (const column of [result.home, result.away]) {
      const answer = column.assumedAnswers.find(a => a.control === "monthlyQualifyingRent");
      assert.equal(answer?.label, rent.label);
      assert.ok(answer && rent.hint?.includes(answer.note));
    }
    assert.match(rent.hint ?? "", /California uses this same entry/);
  }
});

test("NM chart retains both the owner bill and payroll quarters", () => {
  for (const home of ["US-NM", "US-FL"] as const) {
    const s = owner(home, 70);
    s.filingUnit.adults[0].grossAnnualWages = 55000;
    const estimate = wageComparison(
      { scenario: s, destination: home === "US-FL" ? "US-NM" : undefined, chartMembers: ["US-NM"] },
      data,
      withheld,
    );
    assert.match(estimate.chart[0].assumption ?? "", /Typical home for a senior owner assumed/);
    assert.match(estimate.chart[0].assumption ?? "", /NM covered quarter-ends assumed/);
  }
});

test("senior claim assumptions name the editable box or explain what is not covered", () => {
  const controls: Partial<Record<Jurisdiction, string>> = {
    "US-AZ": "azPtcHouseholdIncome azSharedHome azLotForm201",
    "US-CA": "caSeniorHead-1",
    "US-CT": "ctRenterGrant",
    "US-HI": "hiAdultPresenceMonths-1 hiDisability-1 monthlyQualifyingRent",
    "US-ID": "idFoodMonths-1",
    "US-IL": "ilEligiblePropertyTax",
    "US-MA": "maAdditionalIncome maEligiblePropertyTax maAssessedValue maWaterSewer",
    "US-MD": "mdRtcEligible",
    "US-ME": "meDisabledVeteran meDeferredTax meEligiblePropertyTax",
    "US-MI": "miHomesteadTaxableValueExcludingFarmland miOtherReceipts miAdditionalPremiums miSpecialExemption-1",
    "US-NE": "nePtcQualifiedPaid",
    "US-NH": "nhDp8Town nhDp8Assessment nhDp8Share",
    "US-NJ": "njPropertyPayments njWorksheetH",
    "US-NY": "nyResidenceMonths nyRealPropertyValue",
    "US-OH": "ohPriorLumpSumDistributionCredit",
    "US-OK": "okSalesClaim okPropertyClaim okOtherReceipts okReceived-federal okReceived-oklahoma",
    "US-OR": "orSevereDisability-1",
    "US-PA": "householdIncomeLine13 qualifyingPropertyTaxPaid supplementalCityResident",
    "US-RI": "riPropertyClaim riAdditionalIncome riAdditionalMember riEligibleTax riLandRent",
    "US-VT": "vtVeteran-1",
    "US-WI": "wiAdditionalHomesteadIncome wiPropertyTaxPaid",
    "US-WV": "wvSctcTax wvHeptcOtherIncome wvSurvivor-1",
  };
  for (const home of states) {
    const s = owner(home, 70);
    const estimate = topicEstimate({ scenario: s, chartMembers: [home] }, data, withheld);
    const row = estimate.states[0];
    const ids = row.assumedAnswers.map(a => a.control).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, home);
    for (const id of controls[home]?.split(" ") ?? []) assert.ok(ids.includes(id), `${home} ${id}`);
    if (["US-AK", "US-CO", "US-KS", "US-MI", "US-MO", "US-MT", "US-SD", "US-UT"].includes(home))
      assert.match(estimate.chart[0].assumption ?? "", /not covered:/i, home);
    const view = viewSchema.parse({});
    const fields = (["Home", "Household", "Retirement", "Dependent care"] as const).flatMap(topic =>
      fieldsFor(topic, s, view, estimate),
    );
    for (const a of row.assumedAnswers) {
      assert.ok(estimate.chart[0].assumption?.includes(a.note), home);
      if (!a.control) {
        assert.match(a.note, /not covered:/i);
        continue;
      }
      if (a.note.includes("Enter your annual bill first") || a.control === "njTaxableRecovery") continue;
      const field = fields.find(f => f.id === a.control);
      assert.ok(field?.set, `${home} ${a.control}`);
      assert.equal(field.label, a.label, home);
      assert.ok(field.hint?.includes(a.note), `${home} ${a.control}`);
    }
  }
});

test("credit months keep person indexes, including a newborn and an explicit zero", () => {
  const s = owner("US-HI", 70, 68);
  const family = loadProfiles(2026).profiles.find(p => p.id === "mfj-two-children");
  assert.ok(family);
  s.filingUnit.dependents = structuredClone(family.filingUnit.dependents);
  Object.assign(s.filingUnit.dependents[0], { age: 0, monthsInHome: 3 });
  Object.assign(s.filingUnit.dependents[1], { idFoodMonths: 0, hiPresenceMonths: 0 });
  s.filingUnit.adults[0].idFoodMonths = 0;
  const { home, away } = page(s, "US-ID");
  assert.equal(away.status, "available");
  assert.deepEqual(
    away.assumedAnswers.map(a => a.control).filter(id => id.startsWith("idFoodMonths")),
    ["idFoodMonths-2", "idFoodMonths-3"],
  );
  assert.deepEqual(
    home.assumedAnswers.map(a => a.control).filter(id => id.startsWith("hiPresence") || id.startsWith("hiGestation")),
    ["hiPresenceMonths-1", "hiGestationPresence-1"],
  );
  s.filingUnit.dependents[0].hiGestationPresence = false;
  assert.ok(!page(s).home.assumedAnswers.some(a => a.control === "hiGestationPresence-1"));
  s.home = "US-OK";
  s.filingUnit.dependents[1].okSalesResident = false;
  assert.deepEqual(
    page(s)
      .home.assumedAnswers.filter(a => a.control.startsWith("okSalesResident"))
      .map(a => a.control),
    ["okSalesResident-1"],
  );
});

test("a statewide county rebate is disclosed only until a New Mexico county is selected", () => {
  const s = owner("US-NM", 70);
  s.filingUnit.nmPitRc = { pensionBasis: 0, additionalHouseholdIncome: 0 };
  const { home, fields } = page(s);
  const county = home.assumedAnswers.find(a => a.control === "nmRebateCounty");
  assert.ok(county && fields.find(f => f.id === county.control)?.hint?.includes(county.note));
  s.filingUnit.nmRebateCounty = "Santa Fe";
  const edited = page(s).home;
  assert.ok(!edited.assumedAnswers.some(a => a.control === "nmRebateCounty"));
  assert.ok(
    home.tax.netYearlyTax !== null &&
      edited.tax.netYearlyTax !== null &&
      edited.tax.netYearlyTax < home.tax.netYearlyTax,
  );
});
