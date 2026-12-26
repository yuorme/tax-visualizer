import assert from "node:assert/strict";
import test from "node:test";
import { readUsDraft, restoreUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { parseScenario, pruneDcDisabilityClaimants, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { districtCredits } from "../../../src/us/engine/state/credits/dc.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { checkJurisdiction, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { calculate as federalReturn } from "../p5/helpers.ts";
import households from "../p8b/households.json" with { type: "json" };
import { household, year } from "../p414-south-central/production.ts";
import golden from "./dc-rental.json" with { type: "json" };
import bounds from "./rental-bounds.json" with { type: "json" };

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

/** The District column, as the home or beside it, after an engine-contract round trip. */
function districtBar(s: UsScenario) {
  const saved = parseScenario(JSON.parse(JSON.stringify(s)));
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === s.home || j.jurisdiction === "US-DC");
  const bar = calculateHousehold(saved, { ...year, jurisdictions }).results.find(r => r.jurisdiction === "US-DC");
  assert.ok(bar);
  return bar;
}

function district(s: UsScenario) {
  const bar = districtBar(s);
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
function filedInput(s: UsScenario) {
  const jurisdictions = year.jurisdictions.filter(j => j.jurisdiction === "US-DC" || j.jurisdiction === s.home);
  const dc = jurisdictions.findIndex(j => j.jurisdiction === "US-DC");
  const calc = calculateHousehold(s, { ...year, jurisdictions });
  assert.equal(calc.quantities.workers.status, "complete");
  const input = {
    filingUnit: s.filingUnit,
    workers: calc.quantities.workers.value,
    quantities: calc.quantities,
    data: jurisdictions[dc],
    jurisdictionInputs: calc.results[dc].inputs,
    elections: { federal: "standard" as const, state: "standard" as const },
    pass: "final" as const,
    federal: { pass: "final" as const, lines: federalReturn(s, undefined, year.federal) },
    federalTaxSubtraction: 0,
  };
  const base = calculateStateBase(input);
  assert.equal(base.status, "complete");
  const schedule = calculateStateSchedule({ ...input, base: base.value[0] });
  assert.equal(schedule.status, "complete");
  return { ...input, base: base.value[0], schedule: schedule.value };
}

function filed(s: UsScenario) {
  const out = createStateCreditCalculator({ federalData: year.federal })(filedInput(s));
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
  // A zero award still leaves the earlier owner bill open.
  const zero = michigan(60000);
  assert.equal(district(zero).credit, 0);
  zero.household.qualifyingRentMonths = 11;
  assert.deepEqual(district(zero).gaps, ["quantities.qualifyingRentMonths"]);
  const prior = household("US-DC", {
    wages: [60000],
    entries: { monthlyQualifyingRent: 1220, qualifyingRentMonths: 11 },
    overrides: { dcScheduleH: { finalDcRentalMonths: 11, priorDcOwnerMonths: 0 } },
  });
  assert.deepEqual(district(prior), bounds.partialYear);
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
  for (const eligibleClaimantIds of [["adult-1", "adult-1"], ["former-tenant"], ["adult-1", "unknown"]]) {
    s.filingUnit.dcRental = { ...ordinary, eligibleClaimantIds };
    assert.throws(() => parseScenario(s), /eligibleClaimantIds/);
  }
});

test("The editor refuses hidden DC answers on links and device saves but accepts existing households", () => {
  const linked = (s: UsScenario) => readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
  for (const { scenario } of households) {
    const existing = parseScenario(scenario);
    assert.deepEqual(linked(existing), existing);
    assert.deepEqual(restoreUsScenario(existing), existing);
  }
  for (const home of homes)
    for (const id of Object.keys(golden.profiles)) {
      const s = launchRenter(id, home);
      if (home === "US-DC")
        s.homeOverrides = {
          home,
          year: s.year,
          dcScheduleH: { taxablePrivateRental: true, annualRentalSupplement: 100 },
        };
      assert.deepEqual(linked(s), s);
      const answers: Rental[] = [ordinary, exempt, { housing: "taxable-assisted", annualRentalSupplement: 100 }];
      for (const answer of answers) {
        s.filingUnit.dcRental = answer;
        assert.deepEqual(parseScenario(s).filingUnit.dcRental, answer);
        assert.throws(() => restoreUsScenario(s), /DC rental/);
        assert.equal(linked(s), null);
      }
    }
});

test("A new payer supersedes incompatible claimants, payers and shares, but never owners of record", () => {
  const s = household("US-DC", {
    status: "married-filing-jointly",
    wages: [15000, 5000],
    entries: { monthlyQualifyingRent: 1500 },
  });
  s.filingUnit.adults[1].age = 41;
  s.filingUnit.dcRental = { ...ordinary, eligibleClaimantIds: ["adult-0"] };
  const saved = { eligibleClaimantIds: ["adult-0", "adult-1"], rentShare: { id: "adult-1", monthly: 1200 } };
  for (const claimant of [{ claimantId: "adult-1" }, { claimantAge: 41 }, { claimantId: "adult-1", claimantAge: 41 }]) {
    s.homeOverrides = { home: s.home, year: s.year, dcScheduleH: { ...claimant, ...saved, finalDcRentalMonths: 12 } };
    assert.deepEqual(parseScenario(s).homeOverrides?.dcScheduleH, { finalDcRentalMonths: 12 });
    assert.equal(district(s).credit, bounds.solePayer);
    assert.equal(filed(s), bounds.solePayer);
  }
  const valid = { claimantId: "adult-0", claimantAge: 40 };
  s.homeOverrides = { home: s.home, year: s.year, dcScheduleH: { ...saved, ...valid } };
  assert.deepEqual(parseScenario(s).homeOverrides?.dcScheduleH, valid);
  s.tenure = "owner";
  s.homeOverrides.dcScheduleH = { eligibleClaimantIds: ["adult-1"], claimantId: "adult-1" };
  assert.deepEqual(parseScenario(s).homeOverrides?.dcScheduleH, s.homeOverrides.dcScheduleH);
});

test("DC split validation and adult removal preserve only the remaining payer's facts", () => {
  for (const home of homes) {
    const s = household(home, {
      status: "married-filing-jointly",
      wages: [15000, 5000],
      entries: { monthlyQualifyingRent: 2600 },
    });
    s.filingUnit.dcRental = {
      ...ordinary,
      eligibleClaimantIds: ["adult-0", "adult-1"],
      rentShare: { id: "adult-1", monthly: 3000 },
    };
    assert.throws(() => parseScenario(s), /rentShare/);
    assert.ok(s.filingUnit.dcRental.rentShare);
    s.filingUnit.dcRental.rentShare.monthly = 2600;
    const original = parseScenario(s);
    for (const payers of [["adult-1"], ["adult-0", "adult-1"]]) {
      const edited = structuredClone(original);
      if (payers.length === 1) edited.filingUnit.dcRental = { ...ordinary, eligibleClaimantIds: payers };
      edited.filingUnit.filingStatus = "single";
      edited.filingUnit.adults.pop();
      assert.throws(() => parseScenario(edited), /eligibleClaimantIds/);
      pruneDcDisabilityClaimants(edited);
      assert.deepEqual(parseScenario(edited).filingUnit.dcRental, {
        ...ordinary,
        eligibleClaimantIds: payers.slice(0, -1),
      });
    }
  }
});

test("DC cites the ACS rent on both estimated bound exits and respects a shorter final lease", () => {
  for (const wages of [60000, golden.estimate.at15.wages]) {
    const s = household("US-MI", { wages: [wages] });
    const { incomeTax } = districtBar(s);
    assert.equal(incomeTax.status, "complete");
    const h = incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits).find(c => c.programId === "dc-schedule-h");
    assert.ok(h?.evidence.sources.includes("p4-mw-acs-housing-2025"));
    // Check the worksheet's own provenance before the ledger adds tracked numeric reads.
    const input = filedInput(s);
    const rules = input.data.housingCredits;
    assert.equal(rules.status, "available");
    const program = rules.programs.find(p => p.program === "dc-schedule-h-v2");
    assert.ok(program);
    const rule = districtCredits[program.program];
    assert.ok("calculate" in rule);
    const award = rule.calculate({ input, entitlements: new Map(), applied: new Map() }, program);
    assert.ok(award.evidence?.some(e => e.sources.includes("p4-mw-acs-housing-2025")));
  }
  const s = household("US-DC", {
    wages: [60000],
    overrides: { dcScheduleH: { finalDcRentalMonths: 10, priorDcRentalMonths: 2 } },
  });
  s.filingUnit.filingStatus = "married-filing-jointly";
  s.filingUnit.adults.push({ ...s.filingUnit.adults[0], id: "adult-1", grossAnnualWages: 0 });
  s.filingUnit.dcRental = {
    ...ordinary,
    eligibleClaimantIds: ["adult-0", "adult-1"],
    rentShare: { id: "adult-0", monthly: 1037.5 },
  };
  assert.deepEqual(district(s).gaps, ["quantities.monthlyQualifyingRent"]);
});

function assistedHome(wages: number, monthlyQualifyingRent: number, annualRentalSupplement?: number) {
  const s = household("US-DC", { wages: [wages], entries: { monthlyQualifyingRent } });
  delete s.household.annualTaxableSpending;
  s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement };
  return s;
}

test("A missing DC supplement is priced across sales cells together with H, even at zero credit", () => {
  for (const { wages, rent, blank, zero, hundred } of bounds.missing) {
    const s = assistedHome(wages, rent);
    assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
    assert.equal(filed(s), "quantities.housingSubsidyStatus");
    assert.deepEqual(district(assistedHome(wages, rent, 0)), zero);
    assert.deepEqual(district(assistedHome(wages, rent, 100)), hundred);
    delete s.filingUnit.dcRental;
    for (const status of [undefined, "unknown"] as const) {
      s.housingSubsidyStatus = status;
      assert.deepEqual(district(s), blank);
      assert.equal(filed(s), blank.credit);
    }
    s.housingSubsidyStatus = "subsidized";
    assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
    assert.equal(filed(s), "quantities.housingSubsidyStatus");
    s.homeOverrides = { home: s.home, year: s.year, dcScheduleH: { taxablePrivateRental: true } };
    assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
    s.household.annualTaxableSpending = 0;
    assert.equal(district(s).credit, 0);
  }
  const tie = assistedHome(19900, 255);
  tie.homeOverrides = { home: tie.home, year: tie.year, combinedSalesPercent: 0 };
  assert.deepEqual(district(tie), bounds.noSales);
  tie.homeOverrides.combinedSalesPercent = 0.01;
  assert.deepEqual(district(tie).gaps, ["quantities.housingSubsidyStatus"]);
  assert.equal(district(assistedHome(300000, 1500)).credit, 0);
});

test("A zero award needs the payment only for confirmed assistance, including after a move", () => {
  for (const months of [11, 12]) {
    const s = household("US-DC", {
      status: "married-filing-jointly",
      wages: [25000, 34900],
      entries: { qualifyingRentMonths: months },
      overrides: {
        dcScheduleH: { eligibleClaimantIds: ["adult-0", "adult-1"], rentShare: { id: "adult-0", monthly: 1037 } },
      },
    });
    delete s.household.annualTaxableSpending;
    const facts = s.homeOverrides?.dcScheduleH;
    assert.ok(facts);
    for (const status of [undefined, "unknown"] as const) {
      s.housingSubsidyStatus = status;
      if (months === 11) assert.deepEqual(district(s).gaps, ["quantities.qualifyingRentMonths"]);
      else assert.deepEqual(district(s), bounds.splitLease.zero);
    }
    Object.assign(facts, { finalDcRentalMonths: months, priorDcRentalMonths: 12 - months });
    s.household.monthlyQualifyingRent = 2075;
    assert.deepEqual(district(s), bounds.splitLease.zero);
    s.housingSubsidyStatus = "subsidized";
    assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
    facts.taxablePrivateRental = true;
    facts.annualRentalSupplement = 0;
    assert.deepEqual(district(s), bounds.splitLease.zero);
    facts.annualRentalSupplement = 100;
    assert.deepEqual(district(s), bounds.splitLease.hundred);
  }
});

test("Only confirmed assistance opens a third row beyond the $15 railroad and H range", () => {
  const s = household("US-DC", { wages: [19000], entries: { monthlyQualifyingRent: 238.33 } });
  delete s.household.annualTaxableSpending;
  s.homeOverrides = { home: s.home, year: s.year, combinedSalesPercent: 0.6 };
  s.filingUnit.excessBenefitRepayment = { includedInPriorIncome: 0 };
  const adult = s.filingUnit.adults[0];
  adult.railroadEquivalentBenefits = { gross: 1000, taxable: 0 };
  assert.deepEqual(district(s), bounds.railroad.blank);
  assert.equal(filed(s), 0);
  s.housingSubsidyStatus = "subsidized";
  assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
  assert.equal(filed(s), "quantities.housingSubsidyStatus");
  for (const [nontaxable, annualRentalSupplement, expected] of [
    [0, 0, bounds.railroad.zero],
    [1000, 10000, bounds.railroad.tenThousand],
  ] as const) {
    adult.railroadEquivalentBenefits.nontaxable = nontaxable;
    s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement };
    assert.deepEqual(district(s), expected);
  }
});

test("Schedule H leaves the same federal row for zero, partial and full assistance", () => {
  const s = household("US-DC", {
    wages: [50000],
    entries: { annualCharitableGifts: 21013, monthlyQualifyingRent: 840.83 },
  });
  assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
  for (const { payment, credit, total } of bounds.itemized) {
    s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement: payment };
    assert.deepEqual(district(s), { credit, total });
  }
});

test("DC gift deductions still straddle the federal row with the full Schedule H refund", () => {
  for (const [annualCharitableGifts, taxable, total] of [
    [20994, 27699, 8437],
    [20993, 27700, 8443],
  ]) {
    const s = household("US-DC", { wages: [50000], entries: { annualCharitableGifts, monthlyQualifyingRent: 840.83 } });
    s.filingUnit.dcRental = ordinary;
    assert.deepEqual(district(s), { credit: 18, total });
    const row = districtBar(s);
    assert.equal(row.incomeTax.status, "complete");
    assert.equal(row.incomeTax.value.federal.taxableIncome, taxable);
  }
});

test("A possible $18 H award withholds even the fixed-spending result", () => {
  const s = household("US-DC", {
    wages: [50000],
    entries: { annualCharitableGifts: 21012, monthlyQualifyingRent: 840.83 },
  });
  const { fixed, three, tenThousand } = bounds.itemizedSales;
  assert.equal(districtBar(s).tax.netYearlyTax, fixed);
  assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
  s.filingUnit.dcRental = exempt;
  assert.deepEqual(district(s), { credit: 0, total: 8452 });
  s.filingUnit.dcRental = ordinary;
  assert.deepEqual(district(s), { credit: 18, total: 8434 });
  delete s.filingUnit.dcRental;
  delete s.household.annualTaxableSpending;
  for (const status of [undefined, "unknown"] as const) {
    s.housingSubsidyStatus = status;
    assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"]);
  }
  s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement: 3 };
  assert.deepEqual(district(s), three);
  s.filingUnit.dcRental.annualRentalSupplement = 10000;
  assert.deepEqual(district(s), tenThousand);
});

test("A switch to the federal sales deduction keeps the signed range below $15", () => {
  const s = household("US-DC", {
    wages: [20000],
    entries: { annualUnreimbursedMedical: 21441, monthlyQualifyingRent: 1 },
    overrides: { combinedSalesPercent: 0.1 },
  });
  delete s.household.annualTaxableSpending;
  const { first, second, last } = bounds.salesDeduction;
  assert.equal(district(s).total, first);
  s.filingUnit.dcRental = { housing: "taxable-assisted" };
  assert.equal(district(s).total, first);
  for (const [annualRentalSupplement, total] of [
    [0, first],
    [10000, second],
    [280000, last],
  ]) {
    s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement };
    assert.equal(district(s).total, total);
  }
});

test("DC discloses the rental assistance default with the taxable spending estimate", () => {
  const scenario = launchRenter("mfj-no-children", "US-DC");
  const { home } = topicEstimate({ scenario }, year);
  assert.equal(home.status, "available");
  const spending = home.assumptions.find(a => a.label === "Taxable spending")?.input;
  assert.ok(spending?.status === "available" && spending.origin === "Default");
  assert.match(spending.evidence.derivation ?? "", /assumes no rental assistance/);
});

test("Above the H limit the sales estimate defaults to no assistance until the renter reports it", () => {
  for (const [id, change] of Object.entries(bounds.salesOnly)) {
    const s = launchRenter(id, "US-DC");
    const blank = district(s);
    s.filingUnit.dcRental = { housing: "taxable-assisted" };
    assert.deepEqual(district(s).gaps, ["quantities.housingSubsidyStatus"], id);
    const totals = [0, 20000].map(annualRentalSupplement => {
      s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement };
      const { total, credit } = district(s);
      assert.equal(credit, 0);
      assert.ok(total);
      return total;
    });
    assert.deepEqual(blank, { credit: 0, total: totals[0] }, id);
    assert.equal(Number((totals[1] - totals[0]).toFixed(4)), change, id);
  }
});

test("Unanswered returns cover concrete completions at every lease duration, at home and in a column", () => {
  let seed = 928;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  };
  const edges = [8680, 10860, 19540, 20000, 23839, 25000, 52000, 60000, 67600, 70000, 92100];
  for (const home of homes)
    for (let months = 0; months <= 12; months++) {
      const income = edges[pick(edges.length)] + pick(3) - 1;
      const joint = pick(2);
      const first = pick(income);
      const rent = pick(3000);
      const s = household(home, {
        status: joint ? "married-filing-jointly" : "single",
        wages: joint ? [first, income - first] : [income],
        entries: { monthlyQualifyingRent: rent, qualifyingRentMonths: months },
      });
      if (pick(2)) s.filingUnit.adults[0].age = 70;
      if (pick(2)) delete s.household.annualTaxableSpending;
      if (home === "US-DC")
        s.homeOverrides = { home, year: s.year, dcScheduleH: { finalDcRentalMonths: months, priorDcOwnerMonths: 0 } };
      const actual = districtBar(s).tax.netYearlyTax;
      const completed: (number | undefined)[] = [
        district({ ...s, filingUnit: { ...s.filingUnit, dcRental: exempt } }).total,
      ];
      const assisted: (number | undefined)[] = [];
      let maximum = 0;
      for (const monthly of joint ? [0, Math.floor(rent / 2), rent] : [rent]) {
        const payers = joint
          ? { eligibleClaimantIds: ["adult-0", "adult-1"], rentShare: { id: "adult-0", monthly } }
          : { eligibleClaimantIds: ["adult-0"] };
        const known = structuredClone(s);
        if (home === "US-DC" && known.homeOverrides?.dcScheduleH)
          known.homeOverrides.dcScheduleH.priorDcRentalMonths = 12 - months;
        else if (months) known.household.qualifyingRentMonths = 12;
        for (const annualRentalSupplement of [0, 100, 20000]) {
          known.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement, ...payers };
          const result = district(known);
          assert.ok(result.credit !== undefined && result.total !== undefined);
          maximum = Math.max(maximum, result.credit);
          (annualRentalSupplement ? assisted : completed).push(result.total);
        }
      }
      // Without a material claim the unanswered sales estimate uses zero assistance.
      if (maximum > 15) completed.push(...assisted);
      const values = completed.map(value => {
        assert.ok(value !== undefined);
        return value;
      });
      if (actual !== null) {
        const dollars = [...values, Number(actual.toFixed(4))];
        assert.ok(Number((Math.max(...dollars) - Math.min(...dollars)).toFixed(4)) <= 15, JSON.stringify(s));
      }
    }
});

test("Re-entering identical assistance preserves every comparison after serialization", () => {
  const s = assistedHome(19900, 1000);
  delete s.filingUnit.dcRental;
  s.housingSubsidyStatus = "subsidized";
  s.homeOverrides = {
    home: s.home,
    year: s.year,
    dcScheduleH: { taxablePrivateRental: true, annualRentalSupplement: 100 },
  };
  const totals = () =>
    calculateHousehold(parseScenario(JSON.parse(JSON.stringify(s))), year).results.map(r => [
      r.jurisdiction,
      r.tax.netYearlyTax,
    ]);
  const before = totals();
  s.filingUnit.dcRental = { housing: "taxable-assisted", annualRentalSupplement: 100 };
  assert.deepEqual(totals(), before);
  assert.deepEqual(district(s), bounds.sameAssistance);
  const other = launchRenter("single", "US-CT", { housing: "taxable-assisted", annualRentalSupplement: 2000 });
  other.household.monthlyQualifyingRent = 1700;
  assert.deepEqual(district(other), { credit: 0, total: golden.profiles.single["US-CT"].exemptTotal });
});

test("DC prices the local benefit range when assistance removes or introduces a sales boundary", () => {
  const s = assistedHome(28900, 1000, 1200);
  const adult = s.filingUnit.adults[0];
  adult.age = 70;
  for (const nontaxable of [undefined, 499, 700]) {
    adult.socialSecurityBenefits = { gross: 1200, taxable: 500, nontaxable };
    assert.deepEqual(district(s), bounds.senior);
  }
  adult.grossAnnualWages = 27700;
  delete adult.socialSecurityBenefits?.nontaxable;
  assert.equal(districtBar(s).tax.netYearlyTax, null);
});
