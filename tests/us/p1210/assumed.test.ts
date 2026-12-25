// Page step 13 (#1210): every usual answer the engine uses for a blank box reaches the page with that box.
import assert from "node:assert/strict";
import test from "node:test";
import { data, price, priced } from "../../../scripts/us/test-fixtures/state-result.ts";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { type Jurisdiction, jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles, withheldJurisdictions } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { topicNames, viewSchema } from "../../../src/us/ui/topics/view.ts";
import { child, household } from "../p414-midwest/production.ts";

// A withheld state has no total for an answer to change. Once it is released, this test asks for its answers.
const states = jurisdictionSchema.options.filter(state => !withheldJurisdictions(2026).includes(state));
const bare = (control: string) => control.replace(/-\d+$/, "");
const codeOf = (state: Jurisdiction) => state.slice(3).toLowerCase();
const codes = new Set(jurisdictionSchema.options.map(codeOf));

/** Boxes every state shares. A usual answer shows in the page's own list of assumptions, or comes from other entries. */
const shared =
  /^(annualTaxableSpending|combinedSalesPercent|(city|county)EffectivePercentOfGross|annualMiles|litresPer100Km|payer|premium|treatment|traditional401kAnnual|roth401kAnnual|annualCharitableGifts|annualUnreimbursedMedical|annualMortgageInterest|homeValue|tenure|annualPropertyBill|..ComparisonPropertyBill|monthlyQualifyingRent|qualifyingRentMonths|subsidy|annualQualifyingPension|socialSecurity\w+)$/;

/**
 * The reviewed state boxes whose blank isn't a usual answer. The engine must send any other default through
 * `src/us/assumed-answers.ts`. Add a box here only for one of these reasons.
 */
const reviewed = new Set([
  // An amount few people have. A blank means none was entered.
  "laExemptPension",
  "laHomeAdaptations",
  "meDeferredTax",
  "miAdditionalPremiums",
  "ndPension-military",
  "ndPension-peaceOfficer",
  "ndPension-railroad",
  "njGrossPension",
  "njTaxablePension",
  "okExemptPension",
  "orMedical",
  // A blank uses the bill, rent or income already entered.
  "householdIncomeLine13",
  "maEligiblePropertyTax",
  "njWorksheetH",
  "qualifyingPropertyTaxPaid",
  "qualifyingRentPaid",
  "wiPropertyTaxPaid",
  // An answer starts a claim that asks for more. A blank makes no claim.
  "azForm201",
  "azLotForm201",
  "azPtcHouseholdIncome",
  "azSharedHome",
  "azTitleXvi",
]);
/** Boxes with a usual answer for some households only. The others have one of the reasons above. */
function reviewedFor(s: UsScenario, control: string) {
  const id = bare(control);
  const owner = s.tenure === "owner";
  if (id === "nePtcQualifiedPaid") return !owner;
  if (id === "mdRtcIncome") return owner || !s.filingUnit.dependents.length;
  // The stated refund history rules an advance out.
  if (id === "ksRefundAdvance") return s.homeOverrides?.ksPriorYearRefundAwarded === false;
  // Disability pay is part of the earner's wages.
  return s.filingUnit.adults.some((a, i) => control === `mnDisabilityIncome-${i + 1}` && !a.grossAnnualWages);
}

/** Fills each blank box of a finished state, one at a time. Returns those that change the total without being sent. */
function silentDefaults(s: UsScenario, state: Jurisdiction) {
  const destination = state === s.home ? undefined : state;
  const view = viewSchema.parse({ advanced: [...topicNames], ...(destination && { destination }) });
  const jurisdictions = data.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === state);
  const estimate = topicEstimate({ scenario: s, destination }, { ...data, jurisdictions });
  const row = estimate.states.find(r => r.jurisdiction === state);
  assert.ok(row);
  if (row.status !== "complete") return undefined;
  const total = row.netTax;
  const sent = new Map(row.assumedAnswers.map(a => [a.control, a.label]));
  const { federalLimits, meCare, nhDp8 } = estimate;
  const seen = new Set<string>();
  const silent: string[] = [];
  for (const topic of topicNames)
    for (const field of fieldsFor(topic, s, view, estimate, false, undefined, meCare, nhDp8)) {
      if (!field.set) continue;
      if (sent.has(field.id)) {
        assert.equal(sent.get(field.id), field.label, `${state} ${field.id}`);
        assert.ok(!field.entered, `${state} ${field.id} is an answer, not an assumption`);
        seen.add(field.id);
        continue;
      }
      const id = bare(field.id);
      // The page shows a region's boxes together. Another state's box can't change this one.
      const [, code = ""] = id.match(/^([a-z]{2})[A-Z]/) ?? [];
      if (field.entered || (codes.has(code) && code !== codeOf(state))) continue;
      if (shared.test(id) || reviewed.has(id) || reviewedFor(s, field.id)) continue;
      const values = field.choices?.map(([value]) => value).filter(value => value !== "") ?? ["0", "3000"];
      const changes = values.some(value => {
        const filled = structuredClone(s);
        try {
          const pending = new Map([[field.id, value]]);
          applyTopicPending(topic, filled, view, pending, false, federalLimits, meCare, nhDp8);
        } catch {
          return false; // The page refuses this value.
        }
        const { netYearlyTax } = price(filled, [state])[0].tax;
        return netYearlyTax === null || Math.abs(netYearlyTax - total) > 1;
      });
      if (changes) silent.push(field.id);
    }
  const lost = [...sent.keys()].filter(control => !seen.has(control));
  assert.deepEqual(lost, [], `${state} sends an answer without a box on the page`);
  return silent;
}

const { profiles } = loadProfiles(2026);
const working = ["single", "hoh-eitc-two-children"];
const seniors = ["single-senior-retired", "single-senior-working-pension"];
/** An owner's bill as entered, with the page's question about relief answered or left blank. */
const bill = (annualPropertyBill: number, propertyReliefAlreadyIncluded?: boolean) => ({
  annualPropertyBill,
  ...(propertyReliefAlreadyIncluded !== undefined && { propertyReliefAlreadyIncluded }),
});
for (const { name, ids, launch, away, entries, finished } of [
  { name: "the launch examples", ids: [...working, ...seniors], launch: true, finished: 300 },
  { name: "a visitor", ids: working, finished: 150 },
  { name: "a compared state", ids: ["single", "single-senior-retired"], launch: true, away: true, finished: 90 },
  { name: "a small net bill", ids: ["hoh-one-child", "hoh-eitc-two-children"], entries: bill(12, true), finished: 60 },
  { name: "a bill that may be net", ids: ["single"], entries: bill(1500), finished: 40 },
])
  test(`every blank answer that changes a total is sent: ${name}`, () => {
    const missing: string[] = [];
    let count = 0;
    for (const state of states) {
      // New Jersey prices each cent that a net bill could hide, which takes seconds. It has its own test below.
      if (state === "US-NJ" && entries?.propertyReliefAlreadyIncluded) continue;
      for (const { caseFacts, seniorResidence, ...base } of profiles.filter(p => ids.includes(p.id)))
        for (const tenure of entries ? (["owner"] as const) : base.tenures) {
          const profile = launch ? { ...base, caseFacts, seniorResidence } : base;
          const home = !away ? state : state === "US-FL" ? "US-WA" : "US-FL";
          const s = profileScenario(profile, tenure, home);
          if (entries) s.homeOverrides = { ...s.homeOverrides, home, year: 2026, ...entries };
          const silent = silentDefaults(s, state);
          if (silent) count++;
          for (const id of silent ?? []) missing.push(`${state} ${id}, ${base.id} ${tenure}`);
        }
    }
    assert.deepEqual(missing, []);
    assert.ok(count >= finished, `only ${count} finished totals`);
  });

const sent = (s: UsScenario, state?: Jurisdiction) =>
  priced(s, state).assumedAnswers.map(({ control, effective }) => [control, effective]);
const owner = (home: UsScenario["home"], options: Parameters<typeof household>[1]) =>
  household(home, { tenure: "owner", ...options });

test("Kansas: a blank advance on a small net bill is $0, and an entered one isn't assumed", () => {
  const s = owner("US-KS", { wages: [60000], overrides: bill(12, true) });
  const blank = priced(s);
  assert.deepEqual(sent(s), [["ksRefundAdvance", "$0"]]);
  assert.ok(s.homeOverrides);
  s.homeOverrides.ksRefundAdvance = 0;
  assert.deepEqual(sent(s), []);
  assert.equal(priced(s).netTax, blank.netTax);
  // The advance was paid toward the bill, and the return pays it back.
  s.homeOverrides.ksRefundAdvance = 12;
  assert.deepEqual(sent(s), []);
  assert.equal(priced(s).netTax, (blank.netTax ?? 0) + 12);
  // The visitor's own history rules an advance out, so nothing is assumed.
  delete s.homeOverrides.ksRefundAdvance;
  s.homeOverrides.ksPriorYearRefundAwarded = false;
  assert.deepEqual(sent(s), []);
  // A bill before relief has no advance in it.
  delete s.homeOverrides.ksPriorYearRefundAwarded;
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  assert.deepEqual(sent(s), []);
  // The refund on such a bill counts this year's EITC receipts as income, and a blank as none.
  const family = owner("US-KS", {
    wages: [20000],
    status: "head-of-household",
    dependents: [child(8), child(6)],
    overrides: bill(12, false),
  });
  assert.deepEqual(sent(family), [["ksFederalEitcReceived", "$0"]]);
  family.filingUnit.ksFederalEitcReceived = 0;
  assert.deepEqual(sent(family), []);
});

test("an entered bill is read as net of relief, with the usual answer for each state's own part", () => {
  const relief = ["relief", "Yes"];
  const single = { wages: [60000] };
  assert.deepEqual(sent(owner("US-TX", { ...single, overrides: bill(4000) })), [relief]);
  assert.deepEqual(sent(owner("US-TX", { ...single, overrides: bill(4000, false) })), []);
  assert.deepEqual(sent(owner("US-TX", single)), []);
  const indiana = owner("US-IN", { ...single, overrides: bill(12) });
  assert.deepEqual(sent(indiana), [relief, ["inLakeResidentialCreditClaimed", "No"]]);
  const jersey = owner("US-NJ", {
    wages: [60000],
    status: "head-of-household",
    dependents: [child(8)],
    overrides: bill(12, true),
  });
  const embedded = () => sent(jersey).filter(([control]) => control === "njEmbeddedRelief");
  assert.deepEqual(embedded(), [["njEmbeddedRelief", "$0"]]);
  jersey.filingUnit.njPropertyPayments = 0;
  assert.deepEqual(embedded(), []);
  const virginia = owner("US-WV", { wages: [15000], overrides: bill(12, true) });
  assert.deepEqual(sent(virginia), [["wvSctcTax", "$0"]]);
});

test("a state's own answers stop being assumed once they are given", () => {
  const maryland = household("US-MD", { wages: [40000], status: "head-of-household", dependents: [child(8)] });
  assert.deepEqual(sent(maryland), [
    ["mdRtcEligible", "No"],
    ["mdRtcIncome", "This year’s income"],
  ]);
  maryland.filingUnit.mdRtcEligible = false;
  maryland.filingUnit.mdRtcIncome = 40000;
  assert.deepEqual(sent(maryland), []);
  const jersey = household("US-NJ", { wages: [60000], entries: { monthlyQualifyingRent: 1000 } });
  // This year's income is below the $150,000 limit, so a renter gets the $450 ANCHOR payment.
  assert.deepEqual(
    sent(jersey).find(([control]) => control === "njPropertyPayments"),
    ["njPropertyPayments", "$450"],
  );
  Object.assign(jersey.filingUnit, { njPropertyPayments: 0 });
  Object.assign(jersey.filingUnit.adults[0], {
    njDisabled: false,
    njPensionDisability: false,
    njPriorDisability: false,
  });
  assert.deepEqual(sent(jersey), []);
});

test("boxes that the list of assumed answers still leaves out change the total by the rule's own amount", () => {
  const view = viewSchema.parse({ advanced: [...topicNames] });
  type Setup = Omit<Parameters<typeof household>[1], "wages">;
  const row = (home: Jurisdiction, wages: number[], rent: number, setup: Setup = {}) => {
    const s = household(home, { ...setup, wages });
    if (!setup.overrides) delete s.homeOverrides;
    Object.assign(s.household, { monthlyQualifyingRent: rent, annualTaxableSpending: 0, annualMiles: 0 });
    return s;
  };
  const change = (s: UsScenario, topic: "Home" | "Household" | "Retirement", control: string, value: string) => {
    const filled = structuredClone(s);
    assert.ok(
      fieldsFor(topic, s, view).some(f => f.id === control),
      `${control} is on the page`,
    );
    applyTopicPending(topic, filled, view, new Map([[control, value]]));
    const [before, after] = [s, filled].map(each => priced(each));
    assert.deepEqual([before.status, after.status], ["complete", "complete"], control);
    return Number(((after.netTax ?? NaN) - (before.netTax ?? NaN)).toFixed(2));
  };
  // Nebraska refunds the credit for school tax paid on a former home.
  assert.equal(change(row("US-NE", [53000], 950), "Home", "nePtcQualifiedPaid", "600"), -600);
  // Wisconsin credits 12% of at most $2,500 of property tax. No payment in the year means no credit.
  const wisconsin = row("US-WI", [76000], 0, {
    tenure: "owner",
    overrides: { annualPropertyBill: 4800, propertyReliefAlreadyIncluded: true },
  });
  assert.equal(change(wisconsin, "Home", "wiPropertyTaxPaid", "0"), 300);
  // Michigan counts 3.2% of resources against the rent, credits 60% of the rest, and premiums lower the resources.
  const michigan = row("US-MI", [32000], 950);
  assert.equal(change(michigan, "Retirement", "miAdditionalPremiums", "3600"), -Math.round(3600 * 0.032 * 0.6));
  // Oregon subtracts up to $1,000 of medical costs above $50,000 of income, taxed at 8.75% in whole dollars.
  const oregon = row("US-OR", [62000], 950, { adultAge: 69 });
  oregon.filingUnit.adults[0].orSevereDisability = false;
  assert.equal(change(oregon, "Household", "orMedical-1", "3800"), -Math.round(1000 * 0.0875));
  // Pennsylvania's rebate on $22,000 of income is $380 for a claimant widowed by the end of the year.
  const pennsylvania = row("US-PA", [13000, 9000], 950, { status: "married-filing-jointly", adultAge: 54 });
  pennsylvania.pa1000 = {
    householdIncomeLine13: 22000,
    qualifyingRentPaid: 11400,
    landlordPaidTaxOrPilt: true,
    permanentlyDisabledUnableToWork: false,
  };
  assert.equal(change(pennsylvania, "Home", "widowedDuringYear", "true"), -380);
});
