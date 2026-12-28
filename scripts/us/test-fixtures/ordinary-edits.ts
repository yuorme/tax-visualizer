import assert from "node:assert/strict";
import { filingUnitSchema, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { removePeople, resizeRoster, rosterOf } from "../../../src/us/ui/people.ts";
import {
  applyCareDraft,
  careDraftFromScenario,
  carePersonOptions,
  nextCarePerson,
  reassignCareDraftRow,
} from "../../../src/us/ui/topics/care.ts";
import type { TopicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import {
  type Entry,
  newEntry,
  readFilingUnit,
  savedEntries,
  withCreditDefaults,
} from "../../../src/us/ui/wages/fields.ts";
import { paySlider } from "../../../src/us/ui/wages/pay-slider.ts";
import { child, examples } from "./ordinary-households.ts";

type Edit = (s: UsScenario) => void;
type Home = UsScenario["home"];
export interface Probe {
  name: string;
  scenario: UsScenario;
  controls: string[];
  exception?: [Home | "federal", string];
}
const view = viewSchema.parse({});
export const careBenefitAmounts = [4999, 5000, 5001, 5500, 5999, 6000, 6001, 7500];

export function enterCareBenefits(s: UsScenario, excluded: number) {
  const draft = {
    rows: s.filingUnit.dependents.map(({ id, age }, i) => ({
      personId: id,
      ageAtCare: String(age),
      netExpenses: ["4600", "1800", "900"][i],
      incapableOfSelfCare: false,
    })),
    excludedBenefits: String(excluded),
  };
  applyCareDraft(s.filingUnit, draft);
  assert.deepEqual(careDraftFromScenario(s.filingUnit), draft);
}

function care(s: UsScenario, index = 0) {
  const d = s.filingUnit.dependents[index];
  s.filingUnit.dependentCare ??= { persons: [] };
  s.filingUnit.dependentCare.persons.push({ personId: d.id, ageAtCare: d.age, netExpenses: 3000 });
}

// No usage telemetry. Prioritize the combinations in the launch examples and
// related boxes people edit together, including amounts and their treatment.
const changes: Record<string, Edit> = {
  wages: s => {
    s.filingUnit.adults[0].grossAnnualWages = 55000;
  },
  age: s => {
    s.filingUnit.adults[0].age = 67;
  },
  pension: s => {
    s.filingUnit.adults[0].annualQualifyingPension = 24000;
  },
  benefits: s => {
    s.filingUnit.adults[0].unfiledSocialSecurity = { gross: 18000 };
  },
  premium: s => {
    s.filingUnit.adults[0].annualHealthPremium = 3000;
  },
  after: s => {
    s.filingUnit.adults[0].healthPremiumTreatment = "after-tax";
  },
  medical: s => {
    s.household.annualUnreimbursedMedical = 2000;
  },
  traditional: s => {
    s.filingUnit.adults[0].traditional401kAnnual = 3000;
  },
  roth: s => {
    s.filingUnit.adults[0].roth401kAnnual = 1500;
  },
  gifts: s => {
    s.household.annualCharitableGifts = 1200;
  },
  spending: s => {
    s.household.annualTaxableSpending = 12000;
  },
  miles: s => {
    s.household.annualMiles = 12000;
  },
  fuel: s => {
    s.household.litresPer100Km = 8;
  },
  rent: s => {
    s.tenure = "renter";
    s.household.monthlyQualifyingRent = 1450;
  },
  months: s => {
    s.household.qualifyingRentMonths = 10;
  },
  subsidy: s => {
    s.housingSubsidyStatus = "subsidized";
  },
  value: s => {
    s.tenure = "owner";
    s.household.homeValue = 320000;
  },
  mortgage: s => {
    s.tenure = "owner";
    s.household.annualMortgageInterest = 9500;
  },
  bill: s => {
    s.tenure = "owner";
    s.homeOverrides = { home: s.home, year: s.year, annualPropertyBill: 3600 };
  },
  child: s => {
    s.filingUnit.dependents.push(child(4, s.filingUnit.dependents.length));
  },
  care: s => care(s, s.filingUnit.dependents.length - 1),
  spouse: s => {
    s.filingUnit.filingStatus = "married-filing-jointly";
    s.filingUnit.adults[1] ??= { id: "adult-2", age: 38, grossAnnualWages: 0, eligibleSsn: true };
  },
  pay2: s => {
    s.filingUnit.adults[1].grossAnnualWages = 42000;
  },
  pension2: s => {
    s.filingUnit.adults[1].annualQualifyingPension = 12000;
  },
  benefits2: s => {
    s.filingUnit.adults[1].unfiledSocialSecurity = { gross: 16000 };
  },
};
const common = [
  "wages age",
  "wages pension",
  "wages benefits",
  "wages premium",
  "wages after",
  "wages medical",
  "wages traditional",
  "wages roth",
  "wages gifts",
  "wages spending",
  "wages miles",
  "wages rent",
  "wages bill",
  "wages value",
  "wages mortgage",
  "wages child",
  "age pension",
  "age benefits",
  "age medical",
  "pension benefits",
  "pension medical",
  "benefits medical",
  "premium after",
  "premium medical",
  "after medical",
  "traditional roth",
  "gifts medical",
  "gifts mortgage",
  "spending miles",
  "miles fuel",
  "rent months",
  "rent subsidy",
  "value mortgage",
  "value bill",
  "bill mortgage",
  "bill medical",
  "child care",
  "spouse pay2",
  "spouse pension2",
  "spouse benefits2",
];

export function* ordinary(full: boolean): Generator<Probe> {
  assert.equal(new Set(common).size, 40);
  for (const [name, s] of Object.entries(examples())) {
    function edit(id: string, apply: Edit): Probe {
      const scenario = structuredClone(s);
      apply(scenario);
      const controls = topicNames.flatMap(topic =>
        fieldsFor(topic, scenario, view)
          .filter(f => f.set && f.entered && f.entry !== "unknown")
          .map(f => f.id),
      );
      return { name: `${name} ${id}`, scenario: parseScenario(scenario), controls };
    }
    yield edit("base", () => {});
    if (name === "family") {
      for (const amount of careBenefitAmounts) {
        const probe = edit(`care benefits ${amount}`, x => enterCareBenefits(x, amount));
        probe.controls.push("care-excluded", "care-expenses-1", "care-expenses-2");
        yield probe;
      }
    }
    for (const pair of common) {
      const [a, b] = pair.split(" ");
      yield edit(pair, x => {
        changes[a](x);
        changes[b](x);
      });
    }
    for (const key of ["after", "medical", "child"]) yield edit(key, changes[key]);
    yield edit("Single", x => {
      x.filingUnit.adults.length = 1;
      x.filingUnit.filingStatus = "single";
    });
    if (s.filingUnit.dependents.length) {
      yield edit("head", x => {
        x.filingUnit.adults.length = 1;
        x.filingUnit.filingStatus = "head-of-household";
      });
      yield edit("unclaimed", x => {
        x.filingUnit.dependents[0].childTaxCreditQualifyingChild = false;
      });
      yield edit("care", x => {
        for (const i of x.filingUnit.dependents.keys()) care(x, i);
      });
    }
    if (s.filingUnit.adults.length === 2) {
      for (const order of [false, true]) {
        yield edit(`mixed SSNs ${order}`, x => {
          x.filingUnit.adults[Number(order)].eligibleSsn = false;
        });
        yield edit(`partial benefits ${order}`, x => {
          const [first, second] = x.filingUnit.adults;
          first.unfiledSocialSecurity = { gross: 20000 };
          second.unfiledSocialSecurity = { gross: 12000, nontaxable: 6000 };
          if (order) x.filingUnit.adults.reverse();
        });
      }
    }
    if (name === "parent") {
      // Exercise the untouched credit answers even in the shorter #1241 sweep.
      for (const relationship of ["stepchild", "foster-child", "sibling", "descendant", "other", "child"]) {
        const scenario = wageEdit(s, {
          "relationship-1": relationship,
          "dependent-age-1": relationship === "other" ? 70 : 5,
          "eligibleSsn-1": relationship !== "child",
          "wages-1": 25000,
        });
        const d = scenario.filingUnit.dependents[0];
        assert.equal(d.childTaxCreditQualifyingChild, !["other", "child"].includes(relationship));
        assert.equal(d.otherDependentCreditEligible, ["other", "child"].includes(relationship));
        assert.equal(d.eitcQualifyingChild, relationship !== "other");
        yield {
          name: `parent ${relationship} SSN=${d.eligibleSsn}`,
          scenario,
          controls: ["relationship-1", "eligibleSsn-1"],
        };
      }
      for (const wages of [25000, 49500]) {
        for (let months = 1; months <= 12; months++) {
          const scenario = wageEdit(s, { "wages-1": wages, "months-1": months });
          yield { name: `parent ${wages} months ${months}`, scenario, controls: ["wages-1", "months-1"] };
        }
      }
    }
    if (!full) continue;
    yield* rosterEdits(name, s);
    yield* careEdits(name, s);
  }
}

const credits = ["childTaxCreditQualifyingChild", "otherDependentCreditEligible", "eitcQualifyingChild"];
export function wageEdit(s: UsScenario, changes: Record<string, Entry>, children = s.filingUnit.dependents.length) {
  const scenario = structuredClone(s);
  const u = scenario.filingUnit,
    roster = rosterOf(u);
  const entries = { ...savedEntries(s), ...changes };
  const read = (k: string) => entries[k] ?? newEntry(k);
  resizeRoster(roster, { adults: read("filing") === "married-filing-jointly" ? 2 : 1, dependents: children }, scenario);
  const ids = [...roster.adults, ...roster.dependents];
  removePeople(
    scenario,
    [...u.adults, ...u.dependents].map(p => p.id).filter(id => !ids.includes(id)),
  );
  const defaults = new Set(
    roster.dependents.flatMap((_, i) => credits.map(key => `${key}-${i + 1}`)).filter(key => !(key in changes)),
  );
  scenario.filingUnit = readFilingUnit(u, withCreditDefaults(read, defaults, roster, u), roster);
  return parseScenario(scenario);
}

function* rosterEdits(name: string, s: UsScenario): Generator<Probe> {
  const options: Record<string, Entry[]> = {
    filing: ["single", "head-of-household", "married-filing-jointly"],
    age: [35, 65],
    wages: [0, 65000],
    ssn: [false, true],
    "dependent-age": [0, 10, 17, 18],
    months: [0, 6, 9],
    relationship: filingUnitSchema.shape.dependents.element.shape.relationship.options,
    eligibleSsn: [false, true],
    fullTimeStudent: [false, true],
    permanentlyDisabled: [false, true],
    ...Object.fromEntries(credits.map(k => [k, [false, true]])),
  };
  // Both pay sliders submit the wage box. Exercise an arrow step on each,
  // as well as typing pay directly below. The browser checks the link and save.
  for (const [i, adult] of s.filingUnit.adults.entries()) {
    const id = `slider-${i + 1}`;
    const slider = paySlider(i + 1);
    assert.ok(slider.includes(`id="us-${id}"`));
    assert.match(slider, /step="1000"/);
    const wages = adult.grossAnnualWages + 1000;
    const scenario = wageEdit(s, { [`wages-${i + 1}`]: wages });
    assert.equal(scenario.filingUnit.adults[i].grossAnnualWages, wages);
    yield { name: `${name} ${id}`, scenario, controls: [id, `wages-${i + 1}`] };
  }
  const n = s.filingUnit.dependents.length;
  const added = wageEdit(s, { [`dependent-age-${n + 1}`]: 4 }, n + 1);
  assert.equal(added.filingUnit.dependents[n].age, 4);
  yield { name: `${name} add child`, scenario: added, controls: [`dependent-age-${n + 1}`] };
  if (n) {
    const removed = wageEdit(s, {}, n - 1);
    assert.equal(removed.filingUnit.dependents.length, n - 1);
    yield { name: `${name} remove child`, scenario: removed, controls: [] };
  }
  // The old count box could also go straight to zero or two children.
  for (const size of [0, 2]) {
    const entries: Record<string, Entry> = {};
    for (let i = n + 1; i <= size; i++) entries[`dependent-age-${i}`] = 4;
    const scenario = wageEdit(s, entries, size);
    assert.equal(scenario.filingUnit.dependents.length, size);
    yield { name: `${name} ${size} children`, scenario, controls: Object.keys(entries) };
  }
  for (const id of Object.keys(savedEntries(s))) {
    if (id === "home") continue; // Each published home is exercised below.
    const key = id.replace(/-\d+$/, "");
    assert.ok(options[key], `Missing wage edit for ${id}`);
    for (const v of options[key]) {
      const changes: Record<string, Entry> = { [id]: v };
      if (key === "filing" && v === "married-filing-jointly" && s.filingUnit.adults.length === 1)
        Object.assign(changes, { "age-2": 38, "wages-2": 42000 });
      if (key === "otherDependentCreditEligible" && v) changes[`childTaxCreditQualifyingChild-${id.at(-1)}`] = false;
      const scenario = wageEdit(s, changes);
      assert.equal(savedEntries(scenario)[id], v, id);
      yield { name: `${name} ${id}=${v}`, scenario, controls: [id] };
    }
  }
}
function* careEdits(name: string, s: UsScenario): Generator<Probe> {
  const u = s.filingUnit;
  const initial = nextCarePerson(u, []);
  assert.deepEqual(Object.keys(initial).sort(), ["ageAtCare", "netExpenses", "personId"]);
  for (const [id, label] of carePersonOptions(u, initial.personId)) {
    const rows = reassignCareDraftRow(u, [initial], 0, id);
    const row = rows[0];
    const adult = u.adults.some(a => a.id === row.personId);
    if (!row.ageAtCare) row.ageAtCare = "6";
    for (const incapable of adult ? [true] : [false, true]) {
      const scenario = structuredClone(s);
      const draft = {
        rows: [
          {
            ...row,
            ageAtCare: String(Number(row.ageAtCare) - Number(incapable)),
            netExpenses: "1100",
            incapableOfSelfCare: incapable,
          },
        ],
        excludedBenefits: "1000",
      };
      applyCareDraft(scenario.filingUnit, draft);
      const parsed = parseScenario(scenario);
      const after = careDraftFromScenario(parsed.filingUnit);
      assert.deepEqual(after, draft);
      yield {
        name: `${name} care ${label} ${incapable}`,
        scenario: parsed,
        controls: ["care-person-1", "care-age-1", "care-incapable-1", "care-expenses-1", "care-excluded"],
      };
    }
  }
}

function amount(id: string) {
  if (id.startsWith("nmAge-")) return "6";
  if (id.startsWith("nyDisabilityOverlap")) return "0"; // no qualifying IT-221 exclusion at 70
  if (id === "nhDp8Assessment") return "210000";
  if (id === "nhDp8Share") return "100";
  if (id.startsWith("orPriorService")) return "60";
  if (id.startsWith("orTotalService")) return "360";
  if (id === "ohAnnualLumpSumCarryforward") return "100";
  if (/Months|months|Days|days/.test(id)) return "10";
  if (/Percent/.test(id)) return "1";
  if (id === "homeValue") return "300000";
  if (id === "litresPer100Km") return "30";
  if (id.startsWith("njGrossPension")) return "35000";
  if (id.startsWith("socialSecurityGross") || id.startsWith("annualQualifyingPension")) return "18000";
  if (id.startsWith("socialSecurity")) return "6000";
  if (id.startsWith("orWbfHours")) return "1800";
  return "2000";
}

// These affirmative choices require facts outside launch scope. Still run all
// 50 states and check the exact question if the affected state cannot price it.
function exception(id: string, v: string): Probe["exception"] {
  if (id === "wvSctcTax") return ["US-WV", "wvDisabled"];
  if (id.startsWith("disabilityPayrollExempt") && v === "false") return ["federal", "disabilityPayrollExempt"];
  if (id === "miCityOtherIncome") return ["US-MI", id];
  if (id === "ohPriorLumpSumRetirementCredit" && v === "true") return ["US-OH", "ohAnnualLumpSumCarryforward"];
  if (id === "neReservation" || (id.startsWith("neCertified-") && v === "yes")) return ["US-NE", "ne-childcare-parent"];
  if (v === "parts") return ["US-IN", `adult-${id.at(-1)}.inPension`];
  if (v === "unclassified") {
    const mixed: Record<string, Probe["exception"]> = {
      paPension: ["US-PA", "paPension"],
      nyPension: ["US-NY", "nyPension"],
      ncPension: ["US-NC", "annualQualifyingPension"],
      dePension: ["US-DE", "annualQualifyingPension"],
      vaPension: ["US-VA", "annualQualifyingPension"],
      mdPension: ["US-MD", "annualQualifyingPension"],
      wvPension: ["US-WV", "annualQualifyingPension"],
    };
    return mixed[id.split("-")[0]];
  }
}

// Enumerate actual page options, once per distinct control and household.
// Use the home that exposes each regional control and price every destination.
export function* topicEdits(states: Home[], estimate: (s: UsScenario) => TopicEstimate): Generator<Probe> {
  const followups: UsScenario[] = [];
  const covered = new Set<string>();
  const exercised = new Set<string>();
  function* fields(name: string, start: UsScenario, seen: Set<string>, info?: TopicEstimate): Generator<Probe> {
    for (const topic of topicNames)
      for (const field of fieldsFor(topic, start, view, info)) {
        const id = field.id;
        if (!field.set || seen.has(id)) continue;
        seen.add(id);
        covered.add(id);
        if (id.startsWith("nmFee-")) continue; // days and fee are one provider statement
        for (const value of field.choices?.map(([v]) => v) ?? [amount(id)]) {
          const scenario = structuredClone(start);
          const pending = new Map([[id, value]]);
          if (id === "meEligiblePropertyTax" || id === "ilEligiblePropertyTax") {
            const state = id.slice(0, 2);
            const bill =
              start.home === `US-${state.toUpperCase()}` ? "annualPropertyBill" : `${state}ComparisonPropertyBill`;
            pending.set(bill, "3300");
          }
          const a = scenario.filingUnit.adults[Number(id.at(-1)) - 1];
          if (/^socialSecurity(Taxable|Nontaxable)/.test(id)) a.unfiledSocialSecurity = { gross: 24000 };
          if (/^(mn|va)DisabilityIncome/.test(id) && !a.grossAnnualWages) a.grossAnnualWages = 20000;
          if (id.startsWith("nmDays-")) pending.set(id.replace("Days", "Fee"), "25");
          if (id.startsWith("orPriorService")) pending.set(id.replace("Prior", "Total"), "360");
          if (id === "ohPriorRetirementRecipient") scenario.filingUnit.ohAnnualLumpSumCarryforward = 0;
          // At age 70 the retirement payment is past minimum retirement age.
          if (/^(inPension-disability|nyDisability)/.test(id)) a.disabilityLine1h = 0;
          if (id.startsWith("nyDisabilityOverlap")) a.nyDisabilityPay = 2000;
          applyTopicPending(topic, scenario, view, pending, false, undefined, info?.meCare, info?.nhDp8);
          if (id.startsWith("disabilityLine1h")) a.disabilityPayrollExempt = true;
          const parsed = parseScenario(scenario);
          // One additional row exercises repeatable provider fields.
          if (!/^nmDays-\d+-2$/.test(id)) followups.push(parsed);
          const label = `${name} ${start.home} ${id}=${value}`;
          const after = fieldsFor(topic, parsed, view, info);
          for (const [key, entered] of pending) {
            assert.equal(after.find(f => f.id === key)?.entry, entered, label);
            exercised.add(key);
          }
          yield {
            name: label,
            scenario: parsed,
            controls: value === "unknown" ? [] : [...pending.keys()],
            exception: exception(id, value),
          };
        }
      }
  }
  for (const [name, base] of Object.entries(examples())) {
    const seen = new Set<string>();
    for (const home of states) {
      const start = { ...base, home };
      yield { name: `${name} home ${home}`, scenario: start, controls: [] };
      yield* fields(name, start, seen);
      if (name === "family") {
        followups.push(wageEdit(start, { "dependent-age-1": 0, "months-1": 3, "dependent-age-2": 0, "months-2": 3 }));
      }
      if (name === "parent") followups.push(wageEdit(start, { "months-1": 0 }));
      if (name === "retired") {
        const both = structuredClone(start);
        both.filingUnit.adults[1].annualQualifyingPension = 24000;
        followups.push(both, { ...both, tenure: "renter" });
        const blind = structuredClone(both);
        for (const a of blind.filingUnit.adults) Object.assign(a, { legallyBlind: true, grossAnnualWages: 20000 });
        followups.push(blind);
        const unlisted = structuredClone(start);
        applyCareDraft(unlisted.filingUnit, {
          rows: [{ ...nextCarePerson(unlisted.filingUnit, []), ageAtCare: "6", netExpenses: "1100" }],
          excludedBenefits: "",
        });
        followups.push(unlisted);
      }
      if (base.tenure === "owner") {
        const billed = structuredClone(start);
        changes.bill(billed);
        followups.push(billed);
      }
    }
  }
  // Some fields appear only after another edit. Visit each newly exposed
  // control once across the four households, including estimate-driven fields.
  const { family, retired } = examples();
  family.home = "US-ME";
  care(family);
  retired.home = "US-NH";
  for (const s of [family, retired]) yield* fields("conditional", s, covered, estimate(s));
  for (const start of followups) yield* fields("follow-up", start, covered);
  assert.deepEqual(exercised, covered);
  for (const id of [
    "maTaxableRental",
    "paPension-2",
    "paTaxablePension-2",
    "hiGestationPresence-1",
    "riPartialMonthMember",
    "nmAge-1",
    "meStar5",
    "nhDp8Town",
  ])
    assert.ok(covered.has(id), id);
  assert.equal(covered.size, 347, "Check new form controls and their test values before updating the inventory");
}
