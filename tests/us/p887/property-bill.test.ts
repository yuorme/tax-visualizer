import assert from "node:assert/strict";
import test from "node:test";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { createStateCreditCalculator } from "../../../src/us/engine/state/credits/index.ts";
import { calculateStateSchedule } from "../../../src/us/engine/state/schedules/index.ts";
import { checkJurisdiction, editedScenario, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { complete, year } from "../p414-midwest/production.ts";
import golden from "./property-bill.json" with { type: "json" };

const launch = loadProfiles(2026);
const grossEdit = launch.editableInputs.edits.find(e => e.id === "property-bill-before-relief");
assert.ok(grossEdit, "property-bill-before-relief edit must exist in profiles.yaml");

const saved = (s: UsScenario) => parseScenario(JSON.parse(JSON.stringify(s)));
const cents = (n: number | null) => Number(n?.toFixed(2));
const slice = (...codes: UsScenario["home"][]) => ({
  ...year,
  jurisdictions: year.jurisdictions.filter(j => codes.includes(j.jurisdiction)),
});
const profile = (id: string) => {
  const found = launch.profiles.find(p => p.id === id);
  assert.ok(found, id);
  return found;
};
const grossLaunchScenario = (code: "US-CT" | "US-WI", profileId: string) => {
  const base = profileScenario(profile(profileId), "owner", code);
  const edited = editedScenario(base, grossEdit);
  assert.ok(!("invalid" in edited), "gross edit must be valid");
  return edited;
};
const calculateCredits = createStateCreditCalculator({ federalData: year.federal });

test("CT senior Home instructions include the Circuit Breaker exactly once", () => {
  const s = profileScenario(profile("single-senior-retired"), "owner", "US-CT");
  s.filingUnit.ctRenterGrant = 0;
  const data = slice("US-CT");
  const preset = complete(s, data);
  assert.equal(preset.tax("property"), 4250);
  assert.equal(cents(preset.bar.tax.netYearlyTax), 5164.01);

  const home = () => fieldsFor("Home", s, viewSchema.parse({}), topicEstimate({ scenario: s }, data));
  const bill = home().find(f => f.id === "annualPropertyBill");
  assert.ok(bill?.set);
  bill.set("5000");
  const relief = home().find(f => f.id === "relief");
  assert.ok(relief?.set);
  for (const field of [bill, relief]) {
    assert.match(field.hint ?? "", /final bill after all .*relief/i);
    assert.match(field.hint ?? "", /Circuit Breaker/);
  }
  assert.match(bill.hint ?? "", /renter grant separately/i);
  assert.match(bill.hint ?? "", /before .*Schedule 3/i);
  relief.set("false");
  assertGap(s, /annualPropertyBill/);
  // $30,000 qualifying income, unmarried. OPM caps 30% of $5,000 at $750.
  bill.set("4250");
  relief.set("true");
  const entered = complete(saved(s), data);
  assert.equal(entered.tax("property"), 4250);
  assert.equal(entered.credit("ct-property-tax-credit"), 0);
  assert.equal(entered.credit("ct-senior-disabled-renter"), 0);
  assert.equal(cents(entered.bar.tax.netYearlyTax), 5164.01);
});

test("WI gross bill stays editable but leaves the known yearly tax subtotal when the range fails", () => {
  const s = grossLaunchScenario("US-WI", "single");
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 1000;
  for (const scenario of [s, saved(s)]) {
    const estimate = topicEstimate({ scenario, chartMembers: ["US-WI"] }, slice("US-WI"));
    assert.equal(estimate.home.status, "available");
    const { tax, inputs } = estimate.home;
    assert.equal(tax.netYearlyTax, null);
    assert.equal(cents(tax.knownTaxSubtotal), 5432.58);
    assert.equal(cents(estimate.chart[0].subtotal), 5432.58);
    const property = tax.lines.find(l => l.id === "property");
    assert.equal(property?.status, "missing");
    assert.equal(property.amount, undefined);
    assert.match(property.reason, /#794/);
    assert.equal(inputs.annualOwnerTax.status, "available");
    assert.equal(inputs.annualOwnerTax.value, 1000);
    assert.equal(inputs.propertyReliefAlreadyIncluded, false);
    const home = fieldsFor("Home", scenario, viewSchema.parse({}), estimate);
    assert.equal(home.find(f => f.id === "annualPropertyBill")?.entry, "1000");
    assert.equal(home.find(f => f.id === "relief")?.entry, "false");
  }
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  const net = complete(saved(s), slice("US-WI"));
  assert.equal(net.tax("property"), 1000);
  assert.equal(net.credit("wi-school-property-credit"), 122);
  assert.equal(cents(net.bar.tax.netYearlyTax), 13116.58);
});

function assertGap(s: UsScenario, path: RegExp, propertyMissing = false) {
  for (const variant of [s, saved(s)]) {
    const bar = calculateHousehold(variant, slice(variant.home)).results[0];
    assert.equal(bar.tax.eligibleForRanking, false);
    assert.equal(bar.tax.netYearlyTax, null);
    assert.equal(bar.incomeTax.status, "incomplete");
    assert.match(JSON.stringify(bar.incomeTax.gaps), path);
    if (propertyMissing) assert.equal(bar.tax.lines.find(l => l.id === "property")?.status, "missing");
  }
}

{
  const code = "US-CT";
  test(`${code} publication check has zero non-acceptance findings`, () => {
    const result = checkJurisdiction(year, launch, code);
    assert.deepEqual(result.findings, []);
  });

  const neighbour = "US-CO";
  for (const [profileId, expected] of Object.entries(golden.launchGrossBill[code])) {
    test(`${code} ${profileId}/owner gross launch bill matches independent total and tooltip disclosure`, () => {
      const base = profileScenario(profile(profileId), "owner", code);
      const edited = grossLaunchScenario(code, profileId);
      const twoColumns = slice(code, neighbour);
      const beforeNeighbour = calculateHousehold(base, twoColumns).results.find(r => r.jurisdiction === neighbour);
      assert.ok(beforeNeighbour);

      for (const variant of [edited, saved(edited)]) {
        const calc = calculateHousehold(variant, twoColumns);
        const bar = calc.results.find(r => r.jurisdiction === code);
        const other = calc.results.find(r => r.jurisdiction === neighbour);
        assert.ok(bar && other);
        assert.equal(bar.tax.status, "complete");
        assert.equal(cents(bar.tax.netYearlyTax), expected.netYearlyTax);
        assert.equal(bar.inputs.annualOwnerTax.status, "available");
        assert.equal(bar.inputs.annualOwnerTax.origin, "User-entered");
        assert.equal(bar.inputs.annualOwnerTax.value, expected.propertyTax);
        assert.equal(bar.inputs.propertyReliefAlreadyIncluded, false);
        assert.equal(bar.tax.lines.find(l => l.id === "federal-income")?.amount, expected.federalIncomeTax);
        const stateLine = bar.tax.lines.find(l => l.id === "state-income");
        assert.ok(stateLine);
        assert.equal(stateLine.amount, expected.stateIncomeTax);
        assert.equal(stateLine.status, "estimated");
        assert.ok("assumption" in stateLine && stateLine.assumption, "state-income must carry tooltip assumption");
        assert.match(stateLine.assumption, /#794/);
        assert.equal(bar.tax.lines.find(l => l.id === "property")?.amount, expected.propertyTax);
        assert.equal(bar.incomeTax.status, "complete");
        const credit = bar.incomeTax.value.stateTaxes[0].nonrefundableCredits.find(
          c => c.programId === expected.creditId,
        );
        assert.ok(credit);
        assert.equal(credit.amount, expected.creditAmount);
        assert.equal(credit.evidence.estimated, true);
        assert.ok(credit.evidence.sources.length > 0);
        // Home override must not change the neighbour column.
        assert.equal(other.tax.netYearlyTax, beforeNeighbour.tax.netYearlyTax);
      }
    });
  }
}

test("US-CT working-age launch gross bill respects surviving-spouse age 50 cutoff and personal guard", () => {
  const s = grossLaunchScenario("US-CT", "single");
  // Age 50 on Dec 31, 2026 was 49 on Dec 31, 2025 (< 50 surviving-spouse-age).
  s.filingUnit.adults[0].age = 50;
  for (const jan1 of [false, true]) {
    s.filingUnit.adults[0].januaryFirstBirthday = jan1;
    assert.equal(complete(saved(s), slice("US-CT")).bar.tax.status, "complete");
  }
  // Age 51 on Dec 31, 2026 was 50 on Dec 31, 2025 (>= 50): surviving spouse could qualify.
  s.filingUnit.adults[0].age = 51;
  s.filingUnit.adults[0].januaryFirstBirthday = false;
  s.filingUnit.ctRenterGrant = 0;
  assertGap(s, /annualPropertyBill/);

  // Personal (non-launch) scenario at age 35 still requires the net bill.
  const personal = grossLaunchScenario("US-CT", "single");
  delete personal.seniorResidence;
  assertGap(personal, /annualPropertyBill/);

  // Joint return checks both spouses regardless of adult order.
  const joint = grossLaunchScenario("US-CT", "mfj-two-children");
  joint.filingUnit.ctRenterGrant = 0;
  joint.filingUnit.adults[1].age = 51;
  assertGap(joint, /annualPropertyBill/);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/);
});

test("US-CT working-age launch gross bill is superseded by retirement, disability, prior grant or zero wages", () => {
  const cases: ((s: UsScenario) => void)[] = [
    s => {
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].ctPension = "ordinary";
    },
    s => {
      s.filingUnit.ctRenterGrant = 0;
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 1000 };
    },
    s => {
      s.filingUnit.ctRenterGrant = 0;
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].ctPension = "ordinary";
      s.filingUnit.adults[0].disabilityLine1h = 100;
      s.filingUnit.adults[0].disabilityPayrollExempt = true;
    },
    s => {
      s.filingUnit.ctRenterGrant = 0;
      s.filingUnit.adults[0].legallyBlind = true;
    },
    s => {
      s.filingUnit.ctRenterGrant = 100;
    },
    s => {
      s.filingUnit.adults[0].grossAnnualWages = 0;
    },
  ];
  for (const mutate of cases) {
    const s = grossLaunchScenario("US-CT", "single");
    mutate(s);
    assertGap(s, /annualPropertyBill/);
  }

  // Zero wages on second spouse in either order also supersedes the wage preset.
  const joint = grossLaunchScenario("US-CT", "mfj-two-children");
  joint.filingUnit.adults[1].grossAnnualWages = 0;
  assertGap(joint, /annualPropertyBill/);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/);
});

test("US-CT high-income working-age launch owner keeps tooltip assumption even when Schedule 3 phases out", () => {
  const s = grossLaunchScenario("US-CT", "single-high-itemizing");
  const { bar, credit } = complete(saved(s), slice("US-CT"));
  assert.equal(credit("ct-property-tax-credit"), 0);
  const stateLine = bar.tax.lines.find(l => l.id === "state-income");
  assert.ok(stateLine && "assumption" in stateLine && stateLine.assumption);
  assert.match(stateLine.assumption, /Connecticut disability, surviving-spouse or local property tax relief/);
});

test("US-CT data-driven relief parameter controls Schedule 3 base and standalone filed rejects gross bill", () => {
  const s = grossLaunchScenario("US-CT", "single");
  const custom = structuredClone(slice("US-CT"));
  const housing = custom.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const rule = housing.programs.find(p => p.id === "ct-property-tax-credit");
  assert.ok(rule);
  const datum = rule.params["working-age-launch-gross-bill-relief"];
  assert.ok(datum && typeof datum === "object" && "status" in datum && datum.status === "available");
  // $6,000 - $5,900 = $100 eligible; 15% phaseout -> 100 - round(15) = $85.
  datum.value = 5900;
  assert.equal(complete(s, custom).credit("ct-property-tax-credit"), 85);

  // Standalone filed credit path with propertyReliefAlreadyIncluded: false still requires net bill.
  const normal = complete(s, slice("US-CT"));
  const { quantities } = calculateHousehold(s, slice("US-CT"));
  assert.equal(quantities.workers.status, "complete");
  const filedInput = {
    data: slice("US-CT").jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: s.filingUnit,
    jurisdictionInputs: { ...normal.bar.inputs, propertyReliefAlreadyIncluded: false },
    elections: normal.income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: normal.income.federal },
    base: normal.income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(filedInput);
  assert.equal(schedule.status, "complete");
  const filed = calculateCredits({ ...filedInput, schedule: schedule.value });
  assert.equal(filed.status, "incomplete");
  assert.ok(filed.gaps.some(g => g.path === "annualPropertyBill"));
});

test("CT entry and assumption direct owners to use the bill after personal relief", () => {
  const s = grossLaunchScenario("US-CT", "single");
  const fields = fieldsFor("Home", s, viewSchema.parse({}));
  const bill = fields.find(f => f.id === "annualPropertyBill");
  const relief = fields.find(f => f.id === "relief");
  assert.ok(bill?.set && relief?.set);
  assert.match(bill.label, /after all bill relief/i);
  assert.match(bill.hint ?? "", /after .*any personal exemptions or abatements/i);
  assert.match(relief.hint ?? "", /personal exemptions or abatements/i);
  const state = complete(s, slice("US-CT")).bar.tax.lines.find(l => l.id === "state-income");
  assert.ok(state && "assumption" in state);
  assert.match(state.assumption ?? "", /after any personal exemptions or abatements/i);
  bill.set("4000");
  relief.set("true");
  const net = complete(saved(s), slice("US-CT"));
  assert.equal(net.tax("property"), 4000);
  assert.equal(net.credit("ct-property-tax-credit"), 255);
  assert.equal(cents(net.bar.tax.netYearlyTax), 16517.74);
  // Below the cap, $110 paid less the rounded $16.50 phaseout.
  bill.set("110");
  assert.equal(complete(saved(s), slice("US-CT")).credit("ct-property-tax-credit"), 93);
});

test("CT exact $15 bill retains the bounded election, above it the launch assumption applies", () => {
  const s = grossLaunchScenario("US-CT", "single");
  assert.ok(s.homeOverrides);
  for (const bill of [15, 16]) {
    s.homeOverrides.annualPropertyBill = bill;
    const result = complete(saved(s), slice("US-CT"));
    assert.equal(result.bar.inputs.workingLaunchGrossBill, bill === 15 ? undefined : true);
    assert.equal(result.credit("ct-property-tax-credit"), bill - 2);
  }
});

test("WI publication clears only the two gross edits and still checks both net bills", () => {
  const live = checkJurisdiction(year, launch, "US-WI");
  assert.deepEqual(live.findings, []);
  assert.deepEqual(
    live.runs
      .filter(r => r.view === "edit:property-bill")
      .map(r => r.profile)
      .sort(),
    golden.wiGrossBlockers.toSorted(),
  );
  const control = structuredClone(launch);
  const gross = control.editableInputs.edits.find(e => e.id === "property-bill-before-relief");
  assert.deepEqual(gross?.notOfferedIn, ["US-WI"]);
  assert.ok(gross);
  delete gross.notOfferedIn;
  const { findings, runs } = checkJurisdiction(year, control, "US-WI");
  assert.deepEqual(
    live.runs,
    runs.filter(r => r.view !== "edit:property-bill-before-relief"),
  );
  assert.deepEqual(
    findings.map(f => [f.profile, f.view, f.check, f.path]).sort(),
    golden.wiGrossBlockers
      .flatMap(profile =>
        ["annualPropertyBill", "property"].map(path => [profile, "edit:property-bill-before-relief", "complete", path]),
      )
      .sort(),
  );
  for (const finding of findings) assert.match(finding.reason, /net Wisconsin assessment.*#794/);
  for (const id of ["single", "mfj-two-children"]) {
    const s = grossLaunchScenario("US-WI", id);
    assertGap(s, /annualPropertyBill/, true);
    const columns = slice("US-WI", "US-WV");
    const neighbour = (scenario: UsScenario) =>
      calculateHousehold(scenario, columns).results.find(r => r.jurisdiction === "US-WV")?.tax.netYearlyTax;
    assert.equal(neighbour(saved(s)), neighbour(profileScenario(profile(id), "owner", "US-WI")));
  }
});

// DOR's 2026 district reports leave more than $15 open even inside one town (docs/verification/2026/us/p794-wi.md).
// The totals are the hand calculation at $6,000 net less the whole-dollar credits.
for (const id of ["single", "mfj-two-children"] as const) {
  test(`WI ${id} $6,000 gross stays withheld because published district credits move the total past $15`, () => {
    assertGap(grossLaunchScenario("US-WI", id), /annualPropertyBill/, true);
    const total = (net: number) => {
      const s = grossLaunchScenario("US-WI", id);
      assert.ok(s.homeOverrides);
      s.homeOverrides.annualPropertyBill = net;
      s.homeOverrides.propertyReliefAlreadyIncluded = true;
      const result = complete(saved(s), slice("US-WI"));
      assert.equal(result.tax("property"), net);
      assert.equal(result.credit("wi-homestead"), 0);
      assert.equal(result.credit("wi-school-property-credit"), 300);
      return cents(result.bar.tax.netYearlyTax);
    };
    const expected: Record<string, number> = golden.wiDistrictTotals[id];
    for (const { district, firstDollar, lottery, net } of golden.wiDistricts) {
      assert.equal(net, Math.round(6000 - firstDollar - lottery), district);
      assert.equal(total(net), expected[district], district);
      // Knowing the district still leaves the lottery claim open.
      assert.ok(total(Math.round(6000 - firstDollar)) - expected[district] > 15, district);
    }
    const sameTown = golden.wiDistricts.filter(d => d.municipality === "58040").map(d => expected[d.district]);
    assert.equal(cents(sameTown[0] - sameTown[1]), 259);
    assert.equal(cents(expected.Gibraltar - expected.Gresham), 398);
    // A union high school area home pays two school rates, and §79.10(1)(g) adds them. This is the statewide maximum.
    const union = golden.wiUnionHome;
    const home = golden.wiDistricts.find(d => d.district === union.district);
    assert.ok(home);
    const rate = union.rates.reduce((sum, r) => sum + r, 0);
    assert.equal(cents(rate * union.firstDollarCap), home.firstDollar);
    assert.equal(cents(rate * union.lotteryCap), home.lottery);
    assert.equal(cents(expected.Gibraltar - expected[union.district]), 436);
    // Reading the before-relief bill as net would overstate this home's tax.
    assert.equal(cents(total(6000) - expected[union.district]), 519);
  });
}

test("WI DOR sample requires net assessment and uses actual Form 1 payment when given", () => {
  const s = grossLaunchScenario("US-WI", "single");
  const { gross, net, school, netYearlyTax } = golden.wiSample;
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = gross;
  assertGap(s, /annualPropertyBill/, true);
  s.homeOverrides.wiPropertyTaxPaid = net;
  assertGap(s, /annualPropertyBill/, true);
  const field = fieldsFor("Home", s, viewSchema.parse({})).find(f => f.id === "annualPropertyBill");
  assert.match(field?.hint ?? "", /school levy.*first dollar.*lottery and gaming/i);
  s.homeOverrides.annualPropertyBill = net;
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  for (const paid of [undefined, net, 0, 2500]) {
    s.homeOverrides.wiPropertyTaxPaid = paid;
    const result = complete(saved(s), slice("US-WI"));
    assert.equal(result.tax("property"), net);
    assert.equal(result.credit("wi-homestead"), 0);
    assert.equal(result.credit("wi-school-property-credit"), paid === 0 ? 0 : paid === 2500 ? 300 : school);
    if (paid === undefined || paid === net) assert.equal(cents(result.bar.tax.netYearlyTax), netYearlyTax);
  }
});

function wiBill(income: number, bill: number) {
  const s = grossLaunchScenario("US-WI", "single");
  Object.assign(s.filingUnit.adults[0], { grossAnnualWages: income, annualHealthPremium: 0 });
  s.filingUnit.wiAdditionalHomesteadIncome = 0;
  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = bill;
  return s;
}

for (const { income, bill, netYearlyTax } of golden.wiRange) {
  test(`WI combined range at ${income} Schedule H income and ${bill} gross`, () => {
    const s = wiBill(income, bill);
    if (netYearlyTax === null) return assertGap(s, /annualPropertyBill/);
    const result = complete(saved(s), slice("US-WI"));
    assert.equal(cents(result.bar.tax.netYearlyTax), netYearlyTax);
    assert.equal(result.credit("wi-homestead"), 0);
    assert.equal(result.credit("wi-school-property-credit"), 2);
    assert.equal(result.tax("property"), bill);
    assert.equal(result.bar.inputs.propertyReliefAlreadyIncluded, false);
  });
}

test("WI $16 gross includes the interior minimum and the paid override changes the range", () => {
  const s = wiBill(24679, 16);
  assert.ok(s.homeOverrides);
  s.homeOverrides.propertyReliefAlreadyIncluded = true;
  const overrides = s.homeOverrides;
  const totals = Array.from({ length: 17 }, (_, n) => {
    overrides.annualPropertyBill = n;
    return cents(complete(s, slice("US-WI")).bar.tax.netYearlyTax);
  });
  assert.equal(Math.min(...totals), 3902.53);
  assert.equal(totals.indexOf(3902.53), 1);
  assert.equal(Math.max(...totals), 3917.53);
  s.homeOverrides.propertyReliefAlreadyIncluded = false;
  for (const paid of [0, 2500]) {
    s.homeOverrides.wiPropertyTaxPaid = paid;
    s.homeOverrides.annualPropertyBill = 16;
    assertGap(s, /annualPropertyBill/);
    s.homeOverrides.annualPropertyBill = 15;
    assert.equal(complete(saved(s), slice("US-WI")).credit("wi-school-property-credit"), paid ? 300 : 0);
  }
});

test("WI Schedule H stops before Table A at exactly $24,680", () => {
  const data = structuredClone(slice("US-WI"));
  const housing = data.jurisdictions[0].housingCredits;
  assert.equal(housing.status, "available");
  const h = housing.programs.find(p => p.id === "wi-homestead");
  assert.ok(h);
  // A lookup at the excluded income would otherwise also yield zero.
  delete h.params["table-a"];
  const s = wiBill(24680, 16);
  assert.equal(cents(complete(s, data).bar.tax.netYearlyTax), 3917.61);
});

test("US-WI material gross bill requires a net assessment at every age", () => {
  const s = grossLaunchScenario("US-WI", "single");
  // Working-age owners also receive assessor credits.
  s.filingUnit.adults[0].age = 61;
  s.filingUnit.adults[0].januaryFirstBirthday = false;
  assertGap(s, /annualPropertyBill/, true);

  assert.ok(s.homeOverrides);
  s.homeOverrides.annualPropertyBill = 16;
  assert.equal(complete(saved(s), slice("US-WI")).credit("wi-school-property-credit"), 2);

  // Age 61 with Jan 1 birthday has attained age 62 (>= 62): requires net assessment.
  s.filingUnit.adults[0].januaryFirstBirthday = true;
  assertGap(s, /annualPropertyBill/, true);

  // Age 62 without Jan 1 birthday also requires net assessment.
  s.filingUnit.adults[0].age = 62;
  s.filingUnit.adults[0].januaryFirstBirthday = false;
  assertGap(s, /annualPropertyBill/, true);

  // Personal (non-launch) scenario at age 40 still requires net assessment.
  const personal = grossLaunchScenario("US-WI", "single");
  delete personal.seniorResidence;
  assert.ok(personal.homeOverrides);
  personal.homeOverrides.annualPropertyBill = 16;
  personal.filingUnit.adults[0].age = 40;
  assertGap(personal, /annualPropertyBill/, true);

  // Joint return checks both spouses regardless of adult order.
  const joint = grossLaunchScenario("US-WI", "mfj-two-children");
  assert.ok(joint.homeOverrides);
  joint.homeOverrides.annualPropertyBill = 16;
  joint.filingUnit.adults[1].age = 62;
  assertGap(joint, /annualPropertyBill/, true);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/, true);
});

test("US-WI working-age launch gross bill is superseded by retirement, disability, zero wages or Schedule H eligibility", () => {
  const cases: ((s: UsScenario) => void)[] = [
    s => {
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].wiPension = "ordinary";
    },
    s => {
      s.filingUnit.adults[0].socialSecurityBenefits = { gross: 1000, taxable: 0, nontaxable: 1000 };
    },
    s => {
      s.filingUnit.adults[0].annualQualifyingPension = 100;
      s.filingUnit.adults[0].wiPension = "ordinary";
      s.filingUnit.adults[0].disabilityLine1h = 100;
      s.filingUnit.adults[0].disabilityPayrollExempt = true;
    },
    s => {
      s.filingUnit.adults[0].legallyBlind = true;
    },
    s => {
      s.filingUnit.wiHomesteadDisabled = true;
    },
    s => {
      s.filingUnit.adults[0].grossAnnualWages = 0;
    },
  ];
  for (const mutate of cases) {
    const s = wiBill(24679, 16);
    mutate(s);
    assertGap(s, /annualPropertyBill/, true);
  }

  // Zero wages on second spouse in either order also supersedes the wage preset.
  const joint = grossLaunchScenario("US-WI", "mfj-two-children");
  joint.filingUnit.adults[1].grossAnnualWages = 0;
  assertGap(joint, /annualPropertyBill/, true);
  joint.filingUnit.adults.reverse();
  assertGap(joint, /annualPropertyBill/, true);

  // The net assessment can materially affect this low-income claim.
  const lowIncome = grossLaunchScenario("US-WI", "single-eitc");
  lowIncome.filingUnit.wiAdditionalHomesteadIncome = 0;
  assertGap(lowIncome, /annualPropertyBill/);

  // A small gross bill (<= $15 materiality) on the same low-income owner still completes without an unneeded gap.
  assert.ok(lowIncome.homeOverrides);
  lowIncome.homeOverrides.annualPropertyBill = 10;
  assert.equal(complete(saved(lowIncome), slice("US-WI")).bar.tax.status, "complete");
});

test("WI Schedule H interior minimum combines with unknown receipts", () => {
  const s = wiBill(8000, 18);
  assert.ok(s.homeOverrides);
  const result = complete(saved(s), slice("US-WI"));
  assert.equal(result.credit("wi-homestead"), 12);
  assert.equal(result.credit("wi-school-property-credit"), 0);
  s.homeOverrides.annualPropertyBill = 19;
  assertGap(s, /annualPropertyBill/);
  s.homeOverrides.annualPropertyBill = 18;
  delete s.filingUnit.wiAdditionalHomesteadIncome;
  assertGap(s, /annualPropertyBill/);
});

function filedWi(low: UsScenario, workingLaunchGrossBill?: true) {
  const baseline = complete(low, slice("US-WI"));
  const { quantities } = calculateHousehold(low, slice("US-WI"));
  assert.equal(quantities.workers.status, "complete");
  const filedInput = {
    data: slice("US-WI").jurisdictions[0],
    quantities,
    workers: quantities.workers.value,
    filingUnit: low.filingUnit,
    jurisdictionInputs: { ...baseline.bar.inputs, workingLaunchGrossBill, propertyReliefAlreadyIncluded: false },
    elections: baseline.income.elections,
    pass: "final" as const,
    federal: { pass: "final" as const, lines: baseline.income.federal },
    base: baseline.income.stateReturn.bases[0],
    federalTaxSubtraction: 0,
  };
  const schedule = calculateStateSchedule(filedInput);
  assert.equal(schedule.status, "complete");
  return calculateCredits({ ...filedInput, schedule: schedule.value });
}

test("WI filed credits use the Schedule H range even with the launch marker", () => {
  const low = grossLaunchScenario("US-WI", "single-eitc");
  low.filingUnit.wiAdditionalHomesteadIncome = 0;
  assert.ok(low.homeOverrides);
  low.homeOverrides.propertyReliefAlreadyIncluded = true;
  const filed = filedWi(low);
  assert.equal(filed.status, "incomplete");
  assert.ok(filed.gaps.some(g => g.path === "annualPropertyBill"));

  const s = wiBill(24679, 16);
  for (const marker of [true, undefined] as const) {
    const result = filedWi(s, marker);
    assert.equal(result.status, "complete");
    assert.equal(result.value.netIncomeTax, 367);
  }
});

test("WI net assessment for Schedule H stays separate from paid tax at the income ceiling", () => {
  for (const income of [24679, 24680]) {
    const s = wiBill(income, 1460);
    assert.ok(s.homeOverrides);
    s.homeOverrides.propertyReliefAlreadyIncluded = true;
    s.homeOverrides.wiPropertyTaxPaid = 0;
    const result = complete(saved(s), slice("US-WI"));
    assert.equal(result.credit("wi-homestead"), income === 24679 ? 10 : 0);
    assert.equal(result.credit("wi-school-property-credit"), 0);
    assert.equal(result.tax("property"), 1460);
  }
});
