import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { checkJurisdiction, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { calculate as federalReturn } from "../p5/helpers.ts";
import { household, year } from "../p414-south-central/production.ts";
import golden from "./dc-rental.json" with { type: "json" };

type Home = UsScenario["home"];
type Rental = NonNullable<UsScenario["filingUnit"]["dcRental"]>;

const launch = loadProfiles(2026);
const ordinary: Rental = { housing: "taxable-unassisted" };
const exempt: Rental = { housing: "public-or-exempt" };
const homes = ["US-DC", "US-CT"] as const;

function launchRenter(id: string, home: Home, dcRental?: Rental) {
  const profile = launch.profiles.find(p => p.id === id);
  assert.ok(profile, id);
  const s = profileScenario(profile, "renter", home, "US-DC");
  if (dcRental) s.filingUnit.dcRental = dcRental;
  return s;
}

/** The District column, as the home or beside it, after a saved-link round trip. */
function district(s: UsScenario) {
  const saved = parseScenario(JSON.parse(JSON.stringify(s)));
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === "US-DC");
  const bar = calculateHousehold(saved, { ...year, jurisdictions }).results.find(r => r.jurisdiction === "US-DC");
  assert.ok(bar);
  if (bar.incomeTax.status === "incomplete") {
    assert.equal(bar.tax.netYearlyTax, null);
    return { gaps: bar.incomeTax.gaps.map(g => g.path) };
  }
  assert.equal(bar.tax.status, "complete");
  const credit = bar.incomeTax.value.stateTaxes
    .flatMap(t => t.refundableCredits)
    .filter(c => c.programId === "dc-schedule-h")
    .reduce((sum, c) => sum + c.amount, 0);
  return { credit, total: Number(bar.tax.netYearlyTax?.toFixed(4)) };
}

/** Schedule H from a filed federal return, without the household election. */
function filed(s: UsScenario) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-DC");
  const calc = calculateHousehold(s, { ...year, jurisdictions });
  assert.equal(calc.quantities.workers.status, "complete");
  const input = {
    filingUnit: s.filingUnit,
    workers: calc.quantities.workers.value,
    quantities: calc.quantities,
    data: jurisdictions[0],
    jurisdictionInputs: calc.results[0].inputs,
    elections: { federal: "standard" as const, state: "standard" as const },
    pass: "final" as const,
    federal: { pass: "final" as const, lines: federalReturn(s, undefined, year.federal) },
    federalTaxSubtraction: 0,
  };
  const base = calculateStateBase(input);
  assert.equal(base.status, "complete");
  const schedule = calculateStateSchedule({ ...input, base: base.value[0] });
  assert.equal(schedule.status, "complete");
  const out = createStateCreditCalculator({ federalData: year.federal })({
    ...input,
    base: base.value[0],
    schedule: schedule.value,
  });
  return out.status === "complete"
    ? (out.value.refundableCredits.find(c => c.programId === "dc-schedule-h")?.amount ?? 0)
    : out.gaps[0].path;
}

test("DC rental answer prices all six launch renters at home and beside Connecticut", () => {
  for (const [id, expected] of Object.entries(golden.profiles))
    for (const home of homes) {
      const label = `${id} from ${home}`;
      const { credit, total, exemptTotal } = expected[home];
      const couple = id === "mfj-eitc-two-children" && home === "US-CT";
      const answer: Rental = couple ? { ...ordinary, eligibleClaimantIds: ["adult-1"] } : ordinary;
      assert.deepEqual(district(launchRenter(id, home, answer)), { credit, total }, label);
      assert.deepEqual(district(launchRenter(id, home, exempt)), { credit: 0, total: exemptTotal }, label);
      assert.deepEqual(district(launchRenter(id, home)), { gaps: ["quantities.housingSubsidyStatus"] }, label);
    }
});

test("DC rental answer clears every publication finding and leaves other columns alone", () => {
  const answered = structuredClone(launch);
  for (const profile of answered.profiles)
    if (Object.hasOwn(golden.profiles, profile.id)) {
      const payer = profile.id === "mfj-eitc-two-children" && { eligibleClaimantIds: ["adult-1"] };
      profile.caseFacts ??= [];
      profile.caseFacts.push({
        jurisdiction: "US-DC",
        tenure: "renter",
        filingUnit: { dcRental: { ...ordinary, ...payer } },
      });
    }
  assert.deepEqual(checkJurisdiction(year, answered, "US-DC").findings, []);

  const without = calculateHousehold(launchRenter("single", "US-CT"), year);
  const withAnswer = calculateHousehold(launchRenter("single", "US-CT", ordinary), year);
  for (const [i, bar] of withAnswer.results.entries())
    if (bar.jurisdiction !== "US-DC") assert.deepEqual(bar.tax, without.results[i].tax, bar.jurisdiction);
});

test("DC home awards do not depend on whether the rent estimate includes utilities", () => {
  for (const [id, expected] of Object.entries(golden.profiles)) {
    const s = launchRenter(id, "US-DC", ordinary);
    s.household.monthlyQualifyingRent = golden.contractRent["US-DC"];
    const { credit, total } = expected["US-DC"];
    assert.deepEqual(district(s), { credit, total }, id);
  }
  const s = launchRenter("single", "US-CT", ordinary);
  s.household.monthlyQualifyingRent = golden.contractRent["US-CT"];
  assert.equal(district(s).credit, golden.contractRent.singleFromConnecticut);
});

test("DC rental answer controls over the shared subsidy status and older DC home facts", () => {
  const { credit, exemptTotal, total } = golden.profiles.single["US-CT"];
  const voucherAtHome = launchRenter("single", "US-CT", ordinary);
  voucherAtHome.housingSubsidyStatus = "subsidized";
  assert.deepEqual(district(voucherAtHome), { credit, total });
  const privateAtHome = launchRenter("single", "US-CT", exempt);
  privateAtHome.housingSubsidyStatus = "unsubsidized";
  assert.deepEqual(district(privateAtHome), { credit: 0, total: exemptTotal });

  const dc = launchRenter("single", "US-DC", ordinary);
  dc.homeOverrides = {
    home: "US-DC",
    year: 2026,
    dcScheduleH: { taxablePrivateRental: false, annualRentalSupplement: 700 },
  };
  const parsed = parseScenario(dc);
  assert.equal(parsed.homeOverrides, undefined);
  assert.equal(district(dc).credit, 1475);
  // Lease history has no equivalent in the shared answer, so it stays.
  dc.homeOverrides.dcScheduleH = { finalDcRentalMonths: 10, priorDcRentalMonths: 2, taxablePrivateRental: false };
  assert.deepEqual(parseScenario(dc).homeOverrides?.dcScheduleH, { finalDcRentalMonths: 10, priorDcRentalMonths: 2 });
});

test("DC rental answer needs the tenant's own rent and Title III amount when assisted", () => {
  const assisted = (home: Home, annualRentalSupplement?: number, rent?: number) => {
    const s = launchRenter("single", home, {
      housing: "taxable-assisted",
      ...(annualRentalSupplement !== undefined && { annualRentalSupplement }),
    });
    if (rent) s.household.monthlyQualifyingRent = rent;
    return s;
  };
  for (const home of homes) {
    assert.deepEqual(district(assisted(home, undefined, 1700)).gaps, ["quantities.housingSubsidyStatus"]);
    assert.deepEqual(district(assisted(home, 0)).gaps, ["quantities.monthlyQualifyingRent"]);
    assert.equal(district(assisted(home, 0, 1700)).credit, golden.assisted.voucher.credit);
    assert.equal(district(assisted(home, 500, 1700)).credit, golden.assisted.titleIII500.credit);
  }
  assert.deepEqual(district(assisted("US-DC", 0, 1700)), golden.assisted.voucher);
  assert.deepEqual(district(assisted("US-DC", 500, 1700)), golden.assisted.titleIII500);
  assert.equal(filed(assisted("US-DC", 500, 1700)), golden.assisted.titleIII500.credit);
});

test("DC home counts Title III assistance once for sales without changing any other state", () => {
  const s = household("US-DC", { wages: [19900], entries: { monthlyQualifyingRent: 1000 } });
  delete s.household.annualTaxableSpending;
  const price = (annualRentalSupplement: number) => {
    s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement };
    const results = calculateHousehold(parseScenario(s), year).results;
    const home = results.find(r => r.jurisdiction === "US-DC");
    assert.ok(home);
    const others = results.filter(r => r !== home).map(r => r.tax);
    return { sales: Number(home.tax.lines.find(l => l.id === "sales")?.amount?.toFixed(4)), others };
  };
  const expected = golden.assisted.salesAt19900;
  const voucher = price(0);
  assert.equal(voucher.sales, expected.voucher);
  const assisted = price(100);
  assert.equal(assisted.sales, expected.titleIII100);
  assert.deepEqual(assisted.others, voucher.others);
  assert.equal(district(s).credit, expected.credit);
  s.homeOverrides = { home: s.home, year: s.year, dcScheduleH: { annualRentalSupplement: 100 } };
  assert.equal(price(50).sales, expected.voucher, "superseded home supplement does not stack");
  s.household.annualTaxableSpending = 0;
  assert.equal(price(100).sales, 0);
});

test("DC rental answer treats a couple as its own payers and asks who only above $15", () => {
  const { low, high, total, rentAt15, rentAt16 } = golden.split;
  const couple = (monthlyQualifyingRent: number, dcRental: Rental) => {
    const s = household("US-DC", {
      status: "married-filing-jointly",
      wages: [20000, 20000],
      entries: { monthlyQualifyingRent },
    });
    s.filingUnit.dcRental = dcRental;
    return s;
  };
  // Equal shares give the smallest award, a sole payer the largest.
  const both = ["adult-0", "adult-1"];
  const half = (rent: number) => ({ eligibleClaimantIds: both, rentShare: { id: "adult-0", monthly: rent / 2 } });
  assert.deepEqual(district(couple(rentAt15, ordinary)), { credit: low, total });
  assert.equal(filed(couple(rentAt15, ordinary)), low);
  assert.deepEqual(district(couple(rentAt15, { ...ordinary, ...half(rentAt15) })), { credit: low, total });
  const sole = { ...ordinary, eligibleClaimantIds: ["adult-1"] };
  assert.deepEqual(district(couple(rentAt15, sole)), { credit: high, total: total - 15 });
  assert.deepEqual(district(couple(rentAt16, ordinary)).gaps, ["dcScheduleH.rentShare"]);
  assert.equal(filed(couple(rentAt16, ordinary)), "dcScheduleH.rentShare");
  // The shared subsidy status alone does not say either spouse pays.
  const unattested = couple(rentAt15, ordinary);
  delete unattested.filingUnit.dcRental;
  unattested.housingSubsidyStatus = "unsubsidized";
  assert.deepEqual(district(unattested).gaps, ["dcScheduleH.rentShare"]);
  // $76 separates the launch couple's splits beside Connecticut.
  assert.deepEqual(district(launchRenter("mfj-eitc-two-children", "US-CT", ordinary)).gaps, ["dcScheduleH.rentShare"]);
  const equal = launchRenter("mfj-eitc-two-children", "US-CT", {
    ...ordinary,
    eligibleClaimantIds: ["adult-1", "adult-2"],
    rentShare: { id: "adult-1", monthly: 839.5 },
  });
  assert.equal(district(equal).credit, 1399);
});

test("DC column bounds an unanswered rental by the estimated full-year rent", () => {
  const { at15, at16 } = golden.estimate;
  const michigan = (wages: number) => {
    const s = household("US-MI", { wages: [wages] });
    delete s.homeOverrides;
    return s;
  };
  for (const status of [undefined, "unknown", "subsidized"] as const) {
    const s = michigan(at15.wages);
    if (status) s.housingSubsidyStatus = status;
    assert.deepEqual(district(s), { credit: 0, total: at15.total }, `status ${status}`);
    s.household.qualifyingRentMonths = 11;
    assert.deepEqual(district(s).gaps, ["quantities.qualifyingRentMonths"], "partial year");
    const over = michigan(at16.wages);
    if (status) over.housingSubsidyStatus = status;
    assert.deepEqual(district(over).gaps, ["quantities.housingSubsidyStatus"], `status ${status}`);
  }
  const confirmed = michigan(at15.wages);
  confirmed.filingUnit.dcRental = ordinary;
  assert.deepEqual(district(confirmed), { credit: 15, total: Number((at15.total - 15).toFixed(4)) });
  // At $60,000 the estimated award is zero, but eleven months leave the rest of the year unknown.
  const zero = michigan(60000);
  assert.equal(district(zero).credit, 0);
  zero.household.qualifyingRentMonths = 11;
  assert.deepEqual(district(zero).gaps, ["quantities.qualifyingRentMonths"]);
  // The estimate never stands in for a senior's lease, even where it would earn nothing.
  const senior = household("US-WV", { wages: [75000] });
  senior.filingUnit.adults[0].age = 70;
  assert.deepEqual(district(senior).gaps, ["quantities.housingSubsidyStatus"]);
});

test("DC senior example lease survives a matching answer and yields to any other", () => {
  for (const home of homes) {
    const example = district(launchRenter("single-senior-retired", home));
    assert.equal(example.credit, 1475);
    assert.deepEqual(district(launchRenter("single-senior-retired", home, ordinary)), example);
    assert.equal(district(launchRenter("single-senior-retired", home, exempt)).credit, 0);
    for (const answer of [
      { housing: "taxable-assisted", annualRentalSupplement: 0 },
      { ...ordinary, eligibleClaimantIds: ["adult-1"] },
    ] satisfies Rental[])
      assert.deepEqual(district(launchRenter("single-senior-retired", home, answer)).gaps, [
        "quantities.monthlyQualifyingRent",
      ]);
  }
});

test("DC rental answer changes nothing for an owner and rejects a supplement without assistance", () => {
  const single = launch.profiles.find(p => p.id === "single");
  assert.ok(single);
  const owner = profileScenario(single, "owner", "US-DC");
  const before = district(owner);
  for (const answer of [ordinary, exempt, { ...ordinary, eligibleClaimantIds: [] }]) {
    owner.filingUnit.dcRental = answer;
    assert.deepEqual(district(owner), before);
  }
  const s = launchRenter("single", "US-DC");
  const raw = { ...s, filingUnit: { ...s.filingUnit, dcRental: { ...ordinary, annualRentalSupplement: 5 } } };
  assert.throws(() => parseScenario(raw), /annualRentalSupplement/);
  for (const eligibleClaimantIds of [undefined, ["adult-1"]]) {
    s.filingUnit.dcRental = { ...ordinary, eligibleClaimantIds, rentShare: { id: "adult-1", monthly: 500 } };
    assert.throws(() => parseScenario(s), /rentShare/);
  }
  for (const eligibleClaimantIds of [["adult-1", "adult-1"], ["former-tenant"]]) {
    s.filingUnit.dcRental = { ...ordinary, eligibleClaimantIds };
    assert.throws(() => parseScenario(s), /eligibleClaimantIds/);
  }
});
