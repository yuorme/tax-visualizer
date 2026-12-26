import assert from "node:assert/strict";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import type { TopicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, examples } from "./households.ts";

type Edit = (s: UsScenario) => void;
type Home = UsScenario["home"];
export interface Probe {
  name: string;
  scenario: UsScenario;
  controls: string[];
  exception?: [Home | "federal", string];
}
const view = viewSchema.parse({});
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
    if (!full) continue;
    yield edit("joint", changes.spouse);
    yield edit("no children", x => {
      x.filingUnit.dependents = [];
    });
    for (const i of s.filingUnit.adults.keys()) {
      for (const eligibleSsn of [false, true])
        yield edit(`ssn ${i} ${eligibleSsn}`, x => {
          x.filingUnit.adults[i].eligibleSsn = eligibleSsn;
        });
      for (const age of [35, 65])
        yield edit(`age ${i} ${age}`, x => {
          x.filingUnit.adults[i].age = age;
        });
      for (const pay of [0, 65000])
        yield edit(`wages ${i} ${pay}`, x => {
          x.filingUnit.adults[i].grossAnnualWages = pay;
        });
    }
    for (const i of s.filingUnit.dependents.keys()) {
      for (const [field, values] of Object.entries({
        age: [0, 10, 17],
        monthsInHome: [6, 9],
        relationship: ["child", "stepchild", "foster-child", "sibling", "descendant", "other"],
        eligibleSsn: [false, true],
        fullTimeStudent: [true, false],
        permanentlyDisabled: [true, false],
        childTaxCreditQualifyingChild: [true, false],
        eitcQualifyingChild: [true, false],
        otherDependentCreditEligible: [true, false],
      }))
        for (const value of values)
          yield edit(`${field} ${i} ${value}`, x => {
            const d = x.filingUnit.dependents[i];
            Object.assign(d, { [field]: value });
            // Untouched boxes follow the page's own-child rule. Keep a manually chosen credit.
            if (d.relationship !== "child" || !d.eligibleSsn || d.permanentlyDisabled || d.monthsInHome <= 6)
              d.childTaxCreditQualifyingChild = d.eitcQualifyingChild = false;
            if (d.age === 17) d.otherDependentCreditEligible = true;
            if (d.otherDependentCreditEligible) d.childTaxCreditQualifyingChild = false;
          });
      for (const incapable of [false, true])
        yield edit(`care ${i} ${incapable}`, x => {
          care(x, i);
          const claim = x.filingUnit.dependentCare;
          assert.ok(claim);
          claim.persons[0].incapableOfSelfCare = incapable;
          claim.persons[0].ageAtCare--;
          claim.excludedDependentCareBenefits = 1000;
        });
    }
  }
}

function amount(id: string) {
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
  if (v === "parts") return ["US-IN", "adult-1.inPension"];
  if (v === "unclassified") {
    const mixed: Record<string, Probe["exception"]> = {
      paPension: ["US-PA", "paPension"],
      nyPension: ["US-NY", "nyPension"],
      ncPension: ["US-NC", "annualQualifyingPension"],
      dePension: ["US-DE", "annualQualifyingPension"],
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
          for (const [key, entered] of pending) assert.equal(after.find(f => f.id === key)?.entry, entered, label);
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
}
