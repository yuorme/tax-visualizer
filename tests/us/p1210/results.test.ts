// Page step 13 (#1210): every state's result by type of tax, with its credits, assumed answers and status.
import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { countryModules, loadUsBuild } from "../../../scripts/build.ts";
import { amounts, check, data, price, priced } from "../../../scripts/us/test-fixtures/state-result.ts";
import type { AssumedAnswer } from "../../../src/us/assumed-answers.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import type { HouseholdJurisdictionResult } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { type StateResult, stateResult } from "../../../src/us/results.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, household } from "../p414-midwest/production.ts";

const launch = loadProfiles(2026);
const states = jurisdictionSchema.options;

/** Florida is the home of every column but its own, as in the page plan's count. */
function* launchColumns(profiles: typeof launch.profiles) {
  for (const profile of profiles)
    for (const tenure of profile.tenures)
      for (const home of ["US-FL", "US-WA"] as const) {
        const columns = states.filter(code => (code === "US-FL") === (home === "US-WA"));
        const scenario = profileScenario(profile, tenure, home);
        for (const result of price(scenario, columns))
          yield { scenario, result, label: `${profile.id}/${tenure} ${result.jurisdiction}` };
      }
}

test("the parts add to the total in all 1,530 launch columns, with and without the launch answers", () => {
  const withheld = withheldJurisdictions(2026);
  const visitor = structuredClone(launch.profiles);
  for (const profile of visitor) {
    delete profile.caseFacts;
    delete profile.seniorResidence;
  }
  for (const [name, profiles] of [
    ["launch", launch.profiles],
    ["visitor", visitor],
  ] as const) {
    const count = { all: 0, complete: 0, blank: 0, withheld: 0 };
    for (const { scenario, result, label } of launchColumns(profiles)) {
      count.all++;
      count[check(scenario, result, `${name} ${label}`, withheld.includes(result.jurisdiction)).status]++;
    }
    assert.equal(count.all, 1530, name);
    assert.equal(count.withheld, 30 * withheld.length, name);
    assert.ok(count.complete > 700 && count.blank > 0, `${name} ${JSON.stringify(count)}`);
  }
});

/** A repeatable random source, so a failure names a household that can be replayed. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const pick = <T>(options: readonly T[]) => options[Math.floor(next() * options.length)];
  const cents = (max: number) => Math.round(next() * max * 100) / 100;
  return { pick, cents, chance: (p: number) => next() < p };
}

function randomHousehold(seed: number): UsScenario {
  const { pick, cents, chance } = random(seed);
  const home = pick(states);
  const filingStatus = pick(["single", "head-of-household", "married-filing-jointly"] as const);
  const kids = filingStatus === "head-of-household" ? pick([1, 2, 3]) : pick([0, 0, 1, 2]);
  const tenure = pick(["owner", "renter"] as const);
  const wages = () => (chance(0.15) ? 0 : cents(pick([20000, 60000, 150000, 900000])));
  const dependents = Array.from({ length: kids }, (_, i) => child(pick([1, 4, 9, 14, 17]), { id: `child-${i}` }));
  return parseScenario({
    country: "US",
    year: 2026,
    home,
    residenceAndWork: "full-year-same-jurisdiction",
    employment: "ordinary-covered-private-sector",
    tenure,
    filingUnit: {
      filingStatus,
      eligibleForFilingStatus: true,
      adults: Array.from({ length: filingStatus === "married-filing-jointly" ? 2 : 1 }, (_, i) => {
        const benefits = Math.round(cents(30000));
        return {
          id: `adult-${i}`,
          age: pick([22, 35, 50, 63, 70, 80]),
          eligibleSsn: chance(0.95),
          grossAnnualWages: wages(),
          ...(chance(0.2) && { annualQualifyingPension: Math.round(cents(50000)) }),
          ...(chance(0.2) && { socialSecurityBenefits: { gross: benefits, taxable: Math.round(benefits / 2) } }),
          ...(chance(0.3) && { traditional401kAnnual: Math.round(cents(3000)) }),
        };
      }),
      dependents,
      ...(kids > 0 &&
        chance(0.4) && {
          dependentCare: {
            persons: dependents.slice(0, 1).map(d => ({ personId: d.id, ageAtCare: d.age, netExpenses: cents(6000) })),
          },
        }),
      ...(chance(0.15) && { refundableAmericanOpportunityCredit: 1000, nonrefundableEducationCredit: 1500 }),
    },
    household: {
      ...(chance(0.5) && { annualTaxableSpending: cents(60000) }),
      ...(chance(0.3) && { annualMiles: pick([0, 5000, 30000]) }),
      ...(tenure === "owner" && chance(0.4) && { annualMortgageInterest: cents(30000) }),
      ...(chance(0.3) && { annualCharitableGifts: cents(9000) }),
    },
    ...(tenure === "owner" &&
      chance(0.4) && {
        homeOverrides: { home, year: 2026, annualPropertyBill: cents(15000), propertyReliefAlreadyIncluded: true },
      }),
  });
}

test("the parts add to the total for 300 random households", () => {
  const count = { complete: 0, blank: 0, withheld: 0 };
  const negative = new Set<string>();
  for (let seed = 1; seed <= 300; seed++) {
    const scenario = randomHousehold(seed * 7919);
    // Every household is priced at home and in four other states. Together they cover each state many times.
    const others = [0, 1, 2, 3].map(i => states[(seed * 5 + i * 13) % states.length]);
    for (const result of price(scenario, [scenario.home, ...others])) {
      const row = check(scenario, result, `seed ${seed} ${scenario.home} in ${result.jurisdiction}`);
      count[row.status]++;
      if (row.subtotal < 0) negative.add(result.jurisdiction);
    }
  }
  assert.ok(count.complete > 500 && count.blank > 100, JSON.stringify(count));
  assert.ok(negative.size > 5, "net refunds are covered");
});

test("Texas: a parent on $20,000 owes payroll tax and gets $6,127 back", () => {
  // docs/verification/2026/us/p5.md: tax of $393 is met by the child credit. EITC is $4,427 and ACTC $1,700.
  const s = household("US-TX", { wages: [20000], dependents: [child(8)] });
  const row = priced(s);
  assert.deepEqual(amounts(row), {
    fed: 0,
    state: 0,
    local: 0,
    payroll: 1530, // 7.65% of wages
    sales: 0,
    property: 0,
    fuel: 0,
    benefits: -6127,
  });
  assert.ok(row.status === "complete" && row.canOrder);
  assert.equal(row.netTax, -4597);
  assert.equal(row.grossTax, 1530);
  assert.deepEqual(row.credits, [
    { id: "federal-child-tax-credit", amount: 393, line: "fed" },
    { id: "federal-earned-income-credit", amount: 4427, line: "benefits" },
    { id: "federal-additional-child-tax-credit", amount: 1700, line: "benefits" },
  ]);
});

test("Illinois shows the $410 credit for an $8,200 bill", () => {
  const s = household("US-IL", {
    wages: [75000],
    tenure: "owner",
    overrides: { annualPropertyBill: 8200, propertyReliefAlreadyIncluded: true },
  });
  const row = priced(s);
  // 5% of the bill. State tax is 4.95% of ($75,000 − $2,925), or $3,568 to the dollar, less the credit.
  assert.deepEqual(
    row.credits.filter(c => c.line === "state"),
    [{ id: "il-property-credit", amount: 410, line: "state" }],
  );
  assert.equal(row.ledger.state.amount, 3158);
  assert.equal(row.ledger.property.amount, 8200);
});

test("North Dakota property relief lowers the bill, and a lot or rent refund is a benefit", () => {
  const applicant = { applicantAge: 65, permanentlyTotallyDisabled: false, adjustedHouseholdIncome: 35000 };
  const id = "nd-income-return-housing-credit";
  const property = (s: UsScenario) => {
    const row = priced(s);
    return [row.ledger.property.amount, row.ledger.benefits.amount, row.credits.filter(c => c.id === id)];
  };
  // 20% of the $9,600 rent less 4% of the $35,000 income is $520.
  const renter = household("US-ND", {
    wages: [35000],
    overrides: { ndPropertyRelief: { ...applicant, tenure: "renter", annualEligibleRent: 9600 } },
  });
  assert.deepEqual(property(renter), [0, -520, [{ id, amount: 520, line: "benefits" }]]);
  const owner = (bill: number) =>
    household("US-ND", {
      wages: [35000],
      tenure: "owner",
      overrides: {
        annualPropertyBill: bill,
        propertyReliefAlreadyIncluded: false,
        ndPropertyRelief: {
          tenure: "owner",
          primaryResidenceApproved: true,
          mobileHomeLotRefund: { ...applicant, annualEligibleRent: 9600 },
        },
      },
    });
  // $1,600 comes off the $5,000 bill. The $520 lot refund is paid apart from it.
  assert.deepEqual(property(owner(5000)), [
    3400,
    -520,
    [
      { id, amount: 1600, line: "property" },
      { id, amount: 520, line: "benefits" },
    ],
  ]);
  // Relief stops at the $900 bill, so the lot refund is money back.
  assert.deepEqual(property(owner(900)), [
    0,
    -520,
    [
      { id, amount: 900, line: "property" },
      { id, amount: 520, line: "benefits" },
    ],
  ]);
});

test("a repayment credit is a benefit", () => {
  // Publication 915, method 2: a repayment above this year's benefits, with $2,000 of prior tax.
  const repaid = household("US-TX", { wages: [90000], adultAge: 68 });
  repaid.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: -9000 };
  repaid.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 8000, priorTaxDecrease: 2000 };
  const row = priced(repaid);
  assert.deepEqual(row.credits, [{ id: "federal-claim-of-right-credit", amount: 2000, line: "benefits" }]);
});

test("the federal credit for the elderly is listed", () => {
  // The standard deduction covers every income this credit allows, so no priced household has one. Add $75 by hand.
  const scenario = household("US-TX", { wages: [40000] });
  const result = structuredClone(price(scenario)[0]);
  assert.ok(result.incomeTax.status === "complete");
  const { federal } = result.incomeTax.value;
  const line = result.tax.lines.find(l => l.id === "federal-income");
  assert.ok(line?.amount !== undefined);
  line.amount -= 75;
  result.tax.knownTaxSubtotal -= 75;
  Object.assign(result.tax, { netYearlyTax: result.tax.knownTaxSubtotal });
  federal.nonrefundableCredits += 75;
  Object.assign(federal.additionalLines, { elderlyCredit: 75 });
  assert.deepEqual(check(scenario, result, "Schedule R").credits, [
    { id: "federal-elderly-credit", amount: 75, line: "fed" },
  ]);
});

test("a withheld state never has a total or an order, and still lists its questions", () => {
  assert.deepEqual(withheldJurisdictions(2026), ["US-DC"]);
  const s = household("US-DC", { wages: [150000] });
  const [result] = price(s);
  assert.equal(result.tax.status, "complete");
  const row = check(s, result, "DC", true);
  assert.ok(row.status === "withheld" && row.netTax === null && !row.canOrder);
  assert.deepEqual(row.questions, []);
  s.filingUnit.adults[0].grossAnnualWages = 15000;
  const [open] = price(s);
  assert.equal(open.tax.status, "incomplete");
  const asked = check(s, open, "DC", true);
  assert.ok(asked.status === "withheld" && asked.questions.length > 0);
});

test("a blank state asks one question for each missing answer", () => {
  const s = household("US-FL", { wages: [60000], adultAge: 70, tenure: "owner" });
  delete s.homeOverrides;
  s.household = {};
  for (const state of ["US-FL", "US-IA", "US-KY"] as const) {
    const row = priced(s, state);
    assert.ok(row.status === "blank", state);
    // The bill is missing from both the property line and the return, and the local lines wait for the return.
    assert.equal(row.questions.filter(q => /property bill/i.test(q.reason)).length, 1, state);
    assert.ok(!row.questions.some(q => /county-income|city-income|income-election/.test(q.path)), state);
    // Known parts stay, without an order.
    assert.ok((row.ledger.payroll.amount ?? 0) > 0);
    assert.equal(row.ledger.property.amount, null);
  }
});

const everyTopic = viewSchema.parse({ advanced: [...topicNames] });

test("each assumed answer names a box, and filling that box removes it", () => {
  // The Oregon return also asks about disability, so answer that first.
  const oregon = household("US-FL", { wages: [30000, 40000], status: "married-filing-jointly" });
  for (const adult of oregon.filingUnit.adults) adult.orSevereDisability = false;
  const cases: [Jurisdiction, UsScenario, string, string[]][] = [
    ["US-OH", household("US-FL", { wages: [60000] }), "false", ["ohPriorLumpSumRetirementCredit"]],
    ["US-OR", oregon, "1000", ["orWbfHours-1", "orWbfHours-2"]],
    ["US-NM", household("US-FL", { wages: [60000] }), "4", ["nmCoveredQuarters-1"]],
    [
      "US-NM",
      household("US-FL", { wages: [0, 60000], status: "married-filing-jointly" }),
      "2",
      ["nmCoveredQuarters-2"],
    ],
  ];
  for (const [destination, s, value, controls] of cases) {
    const view = { ...everyTopic, destination };
    const assumed = () => priced(s, destination).assumedAnswers;
    const answers = assumed();
    assert.deepEqual(
      answers.map(a => a.control),
      controls,
    );
    const left = [...controls];
    for (const { control, label, effective, note } of answers) {
      assert.ok(effective && note, control);
      const topic = topicNames.find(name => fieldsFor(name, s, view).some(f => f.id === control));
      assert.ok(topic, `${control} is on the page`);
      assert.equal(fieldsFor(topic, s, view).find(f => f.id === control)?.label, label);
      applyTopicPending(topic, s, view, new Map([[control, value]]));
      left.shift();
      assert.deepEqual(
        assumed().map(a => a.control),
        left,
      );
    }
  }
  assert.equal(priced(household("US-FL", { wages: [60000] }), "US-NM").assumedAnswers[0].effective, "4 quarter-ends");
});

test("answers that #1164 adds to a household result reach the page unchanged", () => {
  const scenario = household("US-FL", { wages: [60000] });
  const [result] = price(scenario, ["US-OH"]);
  const usual: AssumedAnswer = {
    control: "ohPriorLumpSumDistributionCredit",
    label: "Prior Ohio lump sum distribution credit",
    effective: "No past claim",
    note: "No past claim assumed. Change “Prior Ohio lump sum distribution credit” under Retirement.",
  };
  const row = stateResult(scenario, { ...result, assumedAnswers: [usual] } as HouseholdJurisdictionResult, false);
  assert.deepEqual(row.assumedAnswers[0], usual);
  assert.equal(row.assumedAnswers[1].control, "ohPriorLumpSumRetirementCredit");
});

test("the request's home, comparison and chart states each get the result behind the visible total", () => {
  const s = household("US-FL", { wages: [60000] });
  const chartMembers = ["US-OH", "US-DC", "US-MI"] as const;
  const estimate = topicEstimate({ scenario: s, destination: "US-OR", chartMembers }, data, ["US-DC"]);
  assert.deepEqual(estimate.states.map(r => r.jurisdiction).sort(), ["US-DC", "US-FL", "US-MI", "US-OH", "US-OR"]);
  for (const { jurisdiction, total, subtotal } of estimate.chart) {
    const row = estimate.states.find(r => r.jurisdiction === jurisdiction);
    assert.ok(row);
    assert.equal(row.subtotal, subtotal);
    assert.equal(row.netTax, jurisdiction === "US-DC" ? null : total);
  }
});

test("a Maine total recovered from an old link's care split is the one sent", () => {
  // The one-year-old lived in the home for four months, so the $7,000 no longer matches a qualifying bill.
  const s = household("US-ME", {
    wages: [50000, 40000],
    status: "married-filing-jointly",
    dependents: [child(1, { monthsInHome: 4 }), child(4)],
  });
  s.filingUnit.dependentCare = {
    persons: [
      { personId: "child-1", ageAtCare: 0, netExpenses: 7000 },
      { personId: "child-4", ageAtCare: 4, netExpenses: 100 },
    ],
  };
  s.filingUnit.meCareProviderExpenses = { regular: 4100, star5: 3000 };
  assert.equal(price(s)[0].tax.status, "incomplete");
  const { home, states, clearStaleMeCare } = topicEstimate({ scenario: s }, data);
  assert.ok(clearStaleMeCare && home.status === "available" && home.tax.netYearlyTax !== null);
  assert.equal(states[0].netTax, home.tax.netYearlyTax);
});

test("the built worker withholds DC and sends plain data", async () => {
  const us = loadUsBuild(data);
  const { outputFiles } = await build({
    stdin: { contents: 'import worker from "virtual:us/worker"; inspect(worker);' },
    plugins: [await countryModules(us)],
    bundle: true,
    write: false,
  });
  let source = "";
  runInNewContext(outputFiles[0].text, { inspect: (text: string) => (source = text) });
  type Reply = { answer?: { states: StateResult[] }; error?: string };
  const reply = await new Promise<Reply>(resolve => {
    const self = { postMessage: (message: Reply) => resolve(structuredClone(message)), onmessage: undefined };
    const run = new Function("self", source) as (scope: { onmessage?: (event: { data: unknown }) => void }) => void;
    const scope: { onmessage?: (event: { data: unknown }) => void } = self;
    run(scope);
    const job = { scenario: household("US-FL", { wages: [60000] }), destination: "US-DC", chartMembers: ["US-FL"] };
    scope.onmessage?.({ data: { job, workerCount: 1 } });
  });
  assert.equal(reply.error, undefined);
  assert.deepEqual(
    reply.answer?.states.map(r => [r.jurisdiction, r.status, r.canOrder]),
    [
      ["US-DC", "withheld", false],
      ["US-FL", "complete", true],
    ],
  );
});
