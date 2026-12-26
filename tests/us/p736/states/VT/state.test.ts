import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { context } from "../../../../../scripts/us/acceptance/batch.ts";
import {
  acceptsRun,
  evaluateState,
  modeledAgreement,
  type Row,
  scoreCase,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import type { AppliedCredit, TaxLine } from "../../../../../src/us/contracts/stages.ts";
import { number, rows } from "../../../../../src/us/engine/federal/parameters.ts";
import { calculateHousehold, type HouseholdJurisdictionResult } from "../../../../../src/us/engine/household.ts";
import { profileScenario } from "../../../../../src/us/publication/check.ts";

const assert: StateAssertions = stateAssertions("VT");

const ctx = context();
const evidence = readEvidence("VT");
const {
  result: { runs, tables, checks, launch },
  cases,
} = assert.preview(ctx);

function near(actual: number, expected: number, label: string) {
  assert.ok(assert.within(actual, expected, 0.0001), `${label}: ${actual} vs ${expected}`);
}

function amount(row: Row, field: string) {
  assert.match(row[field] ?? "", /^-?\d+\.\d{4}$/, field);
  return Number(row[field]);
}

test("VT prices the signed return, every charge and each credit in Addison and statewide", () => {
  assert.equal(cases.length, 30);
  assert.equal(checks.runs.length, 118);
  assert.deepEqual(checks.findings, []);
  for (const { input, result, defaultResult } of cases) {
    const id = `VT/${input.profile}/${input.tenure}`;
    assert.check(id);
    const row = tables.hand.get(id);
    assert.ok(row && defaultResult, id);
    assert.equal(input.county, "ADDISON_COUNTY_VT", id);
    for (const field of [
      "default-local-payment",
      "default-local-refund",
      "vt-other-employee-payroll",
      "vt-education-savings",
      "vt-farm-income-averaging",
    ])
      assert.equal(amount(row, field), 0, id);
    for (const [prefix, { tax, incomeTax }] of [
      ["", result],
      ["default-", defaultResult],
    ] as const) {
      assert.equal(tax.status, "complete", id);
      assert.equal(incomeTax.status, "complete", id);
      const { stateTaxes, estimatedStateLocalIncomeTaxPaid } = incomeTax.value;
      const state = stateTaxes[0];
      near(state.taxBeforeCredits, amount(row, "vt-tax-before-credits"), id);
      const payment = amount(row, "vt-tax-before-credits") - amount(row, "vt-general-charitable-credit");
      near(estimatedStateLocalIncomeTaxPaid.value, payment, id);
      if (prefix) near(payment, amount(row, "default-state-payment"), id);
      const credits = [...state.refundableCredits, ...state.nonrefundableCredits];
      for (const name of [
        "vt-elderly-disabled",
        "vt-general-charitable-credit",
        "vt-earned-income",
        "vt-child-credit",
        "vt-dependent-care",
        "vt-veteran",
        "vt-owner-property-credit",
        "vt-renter-credit",
      ]) {
        const credit = credits.find(c => c.programId === name);
        // The care line is absent when there are no expenses.
        if (!input.filingUnit.dependentCare && name === "vt-dependent-care") {
          assert.equal(amount(row, name), 0, id);
          assert.equal(credit?.amount ?? 0, 0, id);
          continue;
        }
        assert.ok(credit, `${id} ${name}`);
        near(credit.amount, amount(row, name === "vt-renter-credit" ? prefix + name : name), `${id} ${name}`);
      }
      let total = 0;
      for (const line of [
        "property",
        "sales",
        "county-income",
        "city-income",
        "federal-gasoline",
        "state-gasoline",
        "federal-social-security",
        "federal-medicare",
        "federal-additional-medicare",
        "vt-child-care-contribution",
        "federal-income",
        "state-income",
      ]) {
        const charge: TaxLine | undefined = tax.lines.find(l => l.id === line);
        assert.ok(charge && charge.status !== "missing", `${id} ${line}`);
        const field = line.endsWith("-gasoline")
          ? line.replace("-", "_")
          : ["state-income", "county-income", "city-income"].includes(line)
            ? prefix + line
            : line;
        const expected = amount(row, field);
        near(charge.amount ?? 0, expected, `${id} ${field}`);
        total += expected;
      }
      // Renter relief is already in state-income. Allow for adding four-decimal cells.
      assert.ok(assert.within(tax.netYearlyTax, total, 0.001), id);
    }
  }
});

test("VT retains 11 + 12 raw mismatches and reconciles only the 25 specified PE lines", () => {
  assert.throws(
    () => evaluateState({ ...evidence, findings: [] }, launch, ctx.base, undefined, ctx.data, false),
    /missing attribution VT\/single-eitc\/renter aligned/,
  );
  assert.equal(runs.filter(r => !modeledAgreement(r)).length, 11);
  assert.equal(runs.filter(r => r.rawStatewide && !modeledAgreement(r.rawStatewide)).length, 12);
  assert.equal(evidence.findings.length, 25);
  for (const run of runs) {
    assert.ok(acceptsRun(run), run.id);
    assert.ok(run.comparable && modeledAgreement(run.comparable), run.id);
    assert.ok(run.statewide && modeledAgreement(run.statewide), run.id);
    assert.ok(
      Object.values(run.handDifferences).every(x => assert.within(x, 0, 0.01)),
      run.id,
    );
    for (const view of ["aligned", "statewide"] as const) {
      const filed = run.filedWorksheets?.[view];
      assert.ok(filed && !filed.failures.length && assert.atMost(filed.delta, 0, 15), run.id);
      const pin = (view === "aligned" ? tables.oracle : tables.supplement).get(run.id);
      const row = tables.hand.get(run.id);
      assert.ok(pin && row);
      const rent = amount(row, view === "aligned" ? "vt-renter-credit" : "default-vt-renter-credit");
      const expected: Record<string, number> = {};
      if (assert.differs(rent, amount(pin, "vt_renter_credit"))) expected.vt_renter_credit = rent;
      if (run.id.includes("/single-high-itemizing/")) expected.state_income_tax = 19119 - 925;
      if (run.id.includes("/hoh-child-care/")) expected.state_refundable_credits = 2783.2174;
      if (run.id.includes("/mfj-child-care/")) expected.state_refundable_credits = 3512;
      const findings = evidence.findings.filter(f => f.id === run.id && f.view === view);
      assert.deepEqual(Object.fromEntries(findings.map(f => [f.line, amount(row, f.replacement)])), expected, run.id);
    }
  }
});

test("VT care and rent both affect the same return once, with separate component and combined gates", () => {
  const id = "VT/hoh-child-care/renter";
  const sample = cases.find(c => c.input.profile === "hoh-child-care" && c.input.tenure === "renter");
  const row = tables.hand.get(id);
  const pe = tables.oracle.get(id);
  assert.ok(sample && row && pe);
  const mutate = (patch: Row) =>
    scoreCase(sample, { ...tables, hand: new Map(tables.hand).set(id, { ...row, ...patch }) }, evidence);
  const run = mutate({});
  assert.ok(run.comparable && run.statewide && run.rawStatewide);
  near(run.comparable.delta - run.delta, 207.0001 + 1697.3345 - 1347, id);
  near(run.statewide.delta - run.rawStatewide.delta, 207.0001 + 1805.1418 - 1347, id);
  assert.ok(!acceptsRun(mutate({ "county-income": "" })));
  assert.ok(!acceptsRun(mutate({ "review-rent": row["review-weighted"] })));
  assert.throws(() => mutate({ "review-refund": pe.state_refundable_credits }), /empty PE replacement/);
  assert.ok(!acceptsRun(mutate({ "review-refund": "2763.2174" })));
  const combined = mutate({
    "state-income": String(+row["state-income"] + 9),
    "vt-child-care-contribution": String(+row["vt-child-care-contribution"] + 9),
  });
  const filed = combined.filedWorksheets?.aligned;
  assert.ok(filed);
  assert.deepEqual(filed.failures, []);
  assert.ok(assert.below(filed.delta, -15) && !acceptsRun(combined));
});

test("VT eligible renter controls distinguish six months, zero rent and actual subsidized rent", () => {
  const data = { ...ctx.data, jurisdictions: ctx.data.jurisdictions.filter(j => j.jurisdiction === "US-VT") };
  function check(id: string, months: number, monthly: number, subsidy: boolean, award: number, beforeRent: number) {
    const profile = launch.profiles.find(p => p.id === id);
    assert.ok(profile);
    const scenario = profileScenario(profile, "renter", "US-VT");
    scenario.household = { ...scenario.household, qualifyingRentMonths: months, monthlyQualifyingRent: monthly };
    scenario.housingSubsidyStatus = subsidy ? "subsidized" : "unsubsidized";
    const { tax, incomeTax } = calculateHousehold(scenario, data).results[0];
    assert.equal(tax.status, "complete");
    assert.equal(incomeTax.status, "complete");
    const credit: AppliedCredit | undefined = incomeTax.value.stateTaxes[0].refundableCredits.find(
      c => c.programId === "vt-renter-credit",
    );
    assert.ok(credit);
    near(credit.amount, award, id);
    near(tax.netYearlyTax, beforeRent - award, id);
    return { credit: credit.amount, net: tax.netYearlyTax };
  }
  // 32 V.S.A. §6066(b), Act 169 §§8-9, 16, RCC-146: statewide hoh-child-care/renter ($34,529 RCC income).
  // Before rent: -4428 fed - 2384 VT (400 - 1000 child - 1037 EITC - 747 care) + 2140.798 SS + 500.6705 Medicare
  // + 37.9819 CCC + 486.705 sales + 96.803598 fed fuel + 165.113123 VT fuel = -3383.927879.
  // Full 12-month population-weighted 14-county award = 1805.14175722.
  // 5 months < 6-month minimum -> 0; 6 months -> 1805.14175722 * 6 / 12 = 902.57087861; $0 rent -> 0.
  const careBeforeRent = -4428 - 2384 + 2140.798 + 500.6705 + 37.9819 + 486.705 + 96.803598 + 165.113123;
  const fullCareAward = 1805.14175722;
  for (const [months, monthly, award] of [
    [5, 1338, 0],
    [6, 1338, (fullCareAward * 6) / 12],
    [12, 1338, fullCareAward],
    [12, 0, 0],
  ]) {
    check("hoh-child-care", months, monthly, false, award, careBeforeRent);
  }
  // Subsidized hoh-one-child/renter ($47,529 RCC income): 12.5% of actual annual tenant-paid rent, capped at $3,250,
  // with no second month proration. Before rent: -399 fed + 589 VT (836 - 247 EITC) + 2946.798 SS
  // + 689.1705 Medicare + 52.2819 CCC + 535.695 sales + 96.803598 fed fuel + 165.113123 VT fuel = 4675.862121.
  // 12 * 1338 = 16056 -> 0.125 * 16056 = 2007 (vs 847.2098 unsubsidized, -1159.7902);
  // 6 * 1338 = 8028 -> 0.125 * 8028 = 1003.5; 5 months -> 0; $0 rent -> 0.
  const hohBeforeRent = -399 + 589 + 2946.798 + 689.1705 + 52.2819 + 535.695 + 96.803598 + 165.113123;
  const sub12 = check("hoh-one-child", 12, 1338, true, 0.125 * 12 * 1338, hohBeforeRent);
  const unsub12 = check("hoh-one-child", 12, 1338, false, 847.2098, hohBeforeRent);
  near(sub12.net - unsub12.net, 847.2098 - 2007, "subsidy alternative");
  check("hoh-one-child", 6, 1338, true, 0.125 * 6 * 1338, hohBeforeRent);
  check("hoh-one-child", 5, 1338, true, 0, hohBeforeRent);
  check("hoh-one-child", 12, 0, true, 0, hohBeforeRent);
});

test("VT prorates Addison's four-person rent and halves it for an unclaimed co-resident", () => {
  const column = structuredClone(ctx.data.jurisdictions.find(j => j.jurisdiction === "US-VT"));
  assert.ok(column && column.housingCredits.status === "available");
  const params = column.housingCredits.programs.find(p => p.id === "vt-renter-credit")?.params;
  assert.ok(params);
  assert.equal(number(params, "claim-year", "count"), 2027);
  assert.equal(number(params, "credit-fmr-percent", "percent"), 12.5);
  assert.equal(number(params, "credit-cap", "USD/year"), 3250);
  const county = rows(params["county-schedule"], "county-schedule").find(c => c.county === "Addison");
  assert.ok(county);
  params["county-schedule"] = [{ fields: county }];
  params["population-total"] = county.residents;
  const addisonColumn = column;
  const profile = launch.profiles.find(p => p.id === "mfj-eitc-two-children");
  assert.ok(profile);
  const eitcProfile = profile;
  // 32 V.S.A. §6066(b), RCC-146: Addison 4-person FMR = $2,117/mo; RCC income $28,000 - $7,471 = $20,529 <= $34,550
  // ELI -> full 12-month award = 2117 * 12 * 0.125 = 3175.50 (below $3,250 cap).
  // Before rent (at 4-person IRS sales cell 436 * 6.39 / 6 = 464.34):
  // -10020.35 fed - 3780 VT (-1000 child - 2780 EITC) + 1272.798 SS + 297.6705 Medicare
  // + 22.5819 CCC + 464.34 sales + 193.607196 fed fuel + 330.226246 VT fuel = -11219.126158.
  // 10-month proration: 3175.50 * 10 / 12 = 2646.25 (3175.50 - 2646.25 = +529.25 vs unprorated).
  // 12-month shared (1 unclaimed co-resident -> 50% share): 3175.50 / 2 = 1587.75 (+529.25 vs 3175.50 / 3 = 1058.50).
  const fullAward = 2117 * 12 * 0.125;
  const beforeRent = -10020.35 - 3780 + 1272.798 + 297.6705 + 22.5819 + 464.34 + 193.607196 + 330.226246;
  function run(months: number, shared: boolean) {
    const scenario = profileScenario(eitcProfile, "renter", "US-VT");
    // Hold spending at the four-person IRS cell. An extra resident otherwise changes the sales proxy too.
    scenario.household = {
      ...scenario.household,
      annualTaxableSpending: 436 / 0.06,
      monthlyQualifyingRent: 1800,
      qualifyingRentMonths: months,
    };
    scenario.housingSubsidyStatus = "unsubsidized";
    if (shared)
      scenario.filingUnit.dependents.push({
        ...scenario.filingUnit.dependents[0],
        id: "roommate",
        age: 25,
        relationship: "other",
        eitcQualifyingChild: false,
        childTaxCreditQualifyingChild: false,
        otherDependentCreditEligible: false,
      });
    const { tax, incomeTax }: HouseholdJurisdictionResult = calculateHousehold(scenario, {
      ...ctx.data,
      jurisdictions: [addisonColumn],
    }).results[0];
    assert.equal(tax.status, "complete");
    assert.equal(incomeTax.status, "complete");
    const credit: AppliedCredit | undefined = incomeTax.value.stateTaxes[0].refundableCredits.find(
      c => c.programId === "vt-renter-credit",
    );
    assert.ok(credit);
    return { credit: credit.amount, net: tax.netYearlyTax };
  }
  const full = run(12, false);
  const partial = run(10, false);
  const shared = run(12, true);
  near(full.credit, fullAward, "Addison 12 months");
  near(full.net, beforeRent - fullAward, "Addison 12-month return");
  near(partial.credit, (fullAward * 10) / 12, "Addison 10 months");
  near(partial.net, beforeRent - (fullAward * 10) / 12, "Addison 10-month return");
  near(partial.net - full.net, 529.25, "Addison 10-month proration delta");
  near(shared.credit, fullAward / 2, "Addison half share");
  near(shared.net, beforeRent - fullAward / 2, "Addison shared return");
  near(shared.credit - fullAward / 3, 529.25, "Addison half vs third share delta");
});

test("VT payroll withholding alternative removes the $486.78 employee CCC charge", () => {
  // 32 V.S.A. §10553, GB-1326 pp. 2-3: employer may withhold up to 25% of 0.44% (= 0.11%) of §3401 wages,
  // or pay the full 0.44% itself (0% employee withholding).
  // mfj-high-itemizing/owner: ($280,000 - $7,471 KFF family §125) + $170,000 = $442,529 withholding wages.
  // Max employee CCC: 442529 * 0.0011 = 486.7819; zero withholding: 0.
  // Before CCC: sales 1378.11 + property 4980.7405 + fed fuel 193.607196 + VT fuel 330.226246
  // + fed income 66392.0571 + SS 21979 + Medicare 6416.6705 + addl Medicare 1732.761 + VT income 26069
  // = 129472.172542 (max withholding: 129958.954442).
  const expectedCcc = (280_000 - 7_471 + 170_000) * 0.0011;
  const beforeCcc = 1378.11 + 4980.7405 + 193.607196 + 330.226246 + 66392.0571 + 21979 + 6416.6705 + 1732.761 + 26069;
  const profile = launch.profiles.find(p => p.id === "mfj-high-itemizing");
  assert.ok(profile);
  const scenario = profileScenario(profile, "owner", "US-VT");
  const baseColumn = ctx.data.jurisdictions.find(j => j.jurisdiction === "US-VT");
  assert.ok(baseColumn);
  const zeroColumn = structuredClone(baseColumn);
  assert.ok(zeroColumn.employeePayroll.status === "available");
  const cccProgram = zeroColumn.employeePayroll.programs.find(p => p.id === "vt-child-care-contribution");
  assert.ok(cccProgram && typeof cccProgram.params.rate === "object" && "value" in cccProgram.params.rate);
  cccProgram.params.rate = { ...cccProgram.params.rate, value: 0 };
  const maxResult = calculateHousehold(scenario, { ...ctx.data, jurisdictions: [baseColumn] }).results[0];
  const zeroResult = calculateHousehold(scenario, { ...ctx.data, jurisdictions: [zeroColumn] }).results[0];
  assert.equal(maxResult.tax.status, "complete");
  assert.equal(zeroResult.tax.status, "complete");
  const maxLine = maxResult.tax.lines.find(l => l.id === "vt-child-care-contribution");
  const zeroLine = zeroResult.tax.lines.find(l => l.id === "vt-child-care-contribution");
  assert.ok(maxLine && zeroLine);
  near(maxLine.amount ?? NaN, expectedCcc, "VT max CCC line");
  near(zeroLine.amount ?? NaN, 0, "VT zero CCC line");
  near(maxResult.tax.netYearlyTax, beforeCcc + expectedCcc, "VT max CCC signed total");
  near(zeroResult.tax.netYearlyTax, beforeCcc, "VT zero CCC signed total");
  near(maxResult.tax.netYearlyTax - zeroResult.tax.netYearlyTax, expectedCcc, "VT CCC withholding delta");
});

test("VT/worksheet.py enforces renter proration, zero rent, sharing, subsidy, CCC and gift floor (#967)", () => {
  const worksheetPath = fileURLToPath(new URL("./worksheet.py", import.meta.url));
  const acceptancePath = fileURLToPath(new URL("../../../../../scripts/us/acceptance", import.meta.url));
  const byKey = Object.fromEntries(
    cases.map(({ input }) => [`${input.profile}/${input.tenure}`, input]),
  );
  const py = [
    "import json, runpy, sys",
    `sys.path.insert(0, ${JSON.stringify(acceptancePath)})`,
    `compute = runpy.run_path(${JSON.stringify(worksheetPath)})["compute"]`,
    "rows = json.load(sys.stdin)",
    "def probe(key, view, hh=None, **opts):",
    "  s = {**rows[key], **({'household': hh} if hh is not None else {})}",
    "  r = compute(s, view, **opts)",
    "  return {'rent': r['credits']['vt-renter-credit'], 'gift': r['credits']['vt-general-charitable-credit'], 'total': r['total']}",
    "out = {",
    "  'care5': probe('hoh-child-care/renter', 'home', {'monthlyQualifyingRent': 1338, 'qualifyingRentMonths': 5}),",
    "  'care6': probe('hoh-child-care/renter', 'home', {'monthlyQualifyingRent': 1338, 'qualifyingRentMonths': 6}),",
    "  'care12': probe('hoh-child-care/renter', 'home', {'monthlyQualifyingRent': 1338, 'qualifyingRentMonths': 12}),",
    "  'careZero': probe('hoh-child-care/renter', 'home', {'monthlyQualifyingRent': 0, 'qualifyingRentMonths': 12}),",
    "  'addison10': probe('mfj-eitc-two-children/renter', 'aligned', {'monthlyQualifyingRent': 1800, 'qualifyingRentMonths': 10}),",
    "  'addisonShared': probe('mfj-eitc-two-children/renter', 'aligned', {'monthlyQualifyingRent': 1800, 'qualifyingRentMonths': 12}, shared=True),",
    "  'sub12': probe('hoh-one-child/renter', 'home', {'monthlyQualifyingRent': 1338, 'qualifyingRentMonths': 12}, subsidy=16056),",
    "  'sub6': probe('hoh-one-child/renter', 'home', {'monthlyQualifyingRent': 1338, 'qualifyingRentMonths': 6}, subsidy=8028),",
    "  'subZero': probe('hoh-one-child/renter', 'home', {'monthlyQualifyingRent': 0, 'qualifyingRentMonths': 12}, subsidy=0),",
    "  'cccBase': probe('mfj-high-itemizing/owner', 'home'),",
    "  'cccZero': probe('mfj-high-itemizing/owner', 'home', withhold=False),",
    "  'giftOwner': probe('single-high-itemizing/owner', 'home'),",
    "  'giftOwnerNoFloor': probe('single-high-itemizing/owner', 'home', vt_floor=False),",
    "  'giftRenter': probe('single-high-itemizing/renter', 'home'),",
    "  'giftRenterNoFloor': probe('single-high-itemizing/renter', 'home', vt_floor=False),",
    "}",
    "print(json.dumps(out))",
  ].join("\n");
  const raw = execFileSync("python3", ["-B", "-c", py], {
    encoding: "utf8",
    input: JSON.stringify(byKey),
  });
  const got = JSON.parse(raw) as Record<string, { rent: number; gift: number; total: number }>;
  // 32 V.S.A. §6066(b), Act 169 §§8-9, 16: 6-month minimum, month proration, positive rent, half-share, subsidy.
  const careBeforeRent = -3383.92787905;
  const fullCare = 1805.14175722;
  near(got.care5.rent, 0, "worksheet care 5m credit");
  near(got.care5.total, careBeforeRent, "worksheet care 5m total");
  near(got.care6.rent, fullCare / 2, "worksheet care 6m credit");
  near(got.care6.total, careBeforeRent - fullCare / 2, "worksheet care 6m total");
  near(got.care12.rent, fullCare, "worksheet care 12m credit");
  near(got.care12.total, careBeforeRent - fullCare, "worksheet care 12m total");
  near(got.careZero.rent, 0, "worksheet care $0 rent credit");
  near(got.careZero.total, careBeforeRent, "worksheet care $0 rent total");
  near(got.addison10.rent, 2646.25, "worksheet Addison 10m credit");
  near(got.addison10.total, -13865.3761581, "worksheet Addison 10m total");
  near(got.addisonShared.rent, 1587.75, "worksheet Addison shared credit");
  near(got.addisonShared.total, -12806.8761581, "worksheet Addison shared total");
  near(got.sub12.rent, 2007, "worksheet subsidized 12m credit");
  near(got.sub12.total, 2668.86212095, "worksheet subsidized 12m total");
  near(got.sub6.rent, 1003.5, "worksheet subsidized 6m credit");
  near(got.sub6.total, 3672.36212095, "worksheet subsidized 6m total");
  near(got.subZero.rent, 0, "worksheet subsidized $0 credit");
  near(got.subZero.total, 4675.86212095, "worksheet subsidized $0 total");
  // 32 V.S.A. §10553: 0.11% max employee CCC vs 0% employer-paid alternative.
  near(got.cccZero.total, 129472.17248747, "worksheet zero CCC total");
  near(got.cccBase.total - got.cccZero.total, 486.7819, "worksheet CCC delta");
  // 32 V.S.A. §5822(d)(3), Act 164: 0.5% federal floor gives $925 vs $1,000 (-$51 owner, -$48.75 renter).
  assert.equal(got.giftOwner.gift, 925, "worksheet gift owner credit");
  assert.equal(got.giftOwnerNoFloor.gift, 1000, "worksheet gift owner no-floor credit");
  near(got.giftOwner.total - got.giftOwnerNoFloor.total, 51, "worksheet gift owner delta");
  assert.equal(got.giftRenter.gift, 925, "worksheet gift renter credit");
  assert.equal(got.giftRenterNoFloor.gift, 1000, "worksheet gift renter no-floor credit");
  near(got.giftRenter.total - got.giftRenterNoFloor.total, 48.75, "worksheet gift renter delta");
});
