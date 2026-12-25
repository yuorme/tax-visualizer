import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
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
          if (tenure !== "owner" || !profile.id.includes("senior")) continue;
          owners++;
          if (old.tax.status === "incomplete") {
            before++;
            if (bar.jurisdiction !== "US-ND") {
              assert.match(bar.assumption ?? "", /typical home for a senior owner assumed/i, label);
              assert.ok(
                row.assumedAnswers.some(a => a.note.includes("parcel")),
                label,
              );
            }
          }
          if (row.status === "blank") {
            assert.ok(row.questions.every(q => q.reason.length > 0));
            gaps.push(`${profile.id} ${bar.jurisdiction} ${row.questions.map(q => q.path).join(",")}`);
          }
        }
      }
  }
  assert.deepEqual({ count, complete, owners, before }, { count: 1530, complete: 1067, owners: 200, before: 193 });
  assert.deepEqual(
    gaps.sort(),
    [
      ...["single-senior-retired", "mfj-senior-retired", "single-senior-working-pension"].flatMap(id => [
        `${id} US-KS annualQualifyingPension`,
        `${id} US-MI miCityQualifiedPension`,
      ]),
      "single-senior-working-pension US-ND annualQualifyingPension",
      "single-senior-working-pension US-NE annualQualifyingPension",
    ].sort(),
  );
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
    ["US-DC", "US-KS", "US-MI", "US-NM"],
  );
  assert.deepEqual(
    result.states
      .filter(r => r.status === "blank")
      .flatMap(r => r.questions.map(q => q.path))
      .sort(),
    ["annualQualifyingPension", "miCityQualifiedPension", "nmPitRc.pensionBasis"],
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

test("year-end ages, January 1, either spouse blind and personal values select the ordinary bill", () => {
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
  assert.equal(page(wa).home.tax.netYearlyTax?.toFixed(2), "2220.07");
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
  assert.equal(early.inputs.coDisabilityBenefitsRuledOut, undefined);
  assert.equal(early.inputs.annualOwnerTax.status, "available");
  assert.match(early.assumedAnswers[0].note, /without a senior discount/);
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
    assert.deepEqual(edited.tax, main.tax, state);
    assert.deepEqual(edited.inputs, main.inputs, state);
  }
});
