import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  acceptsRun,
  type Captures,
  captures,
  parseTable,
  type Row,
  readTable,
  scoreCase,
  selected,
  tolerance,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence, withFacts } from "../../../../../scripts/us/acceptance/scope.ts";
import { productionYear } from "../../../../../scripts/us/test-fixtures/production-year.ts";
import { editorBlockers, editorSource } from "../../../../../scripts/us/verify-publication/editor.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import {
  checkJurisdiction,
  editedScenario,
  offered,
  profileScenario,
} from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";
import { jurisdictionStatus } from "../../../../../src/us/publication/status.ts";

const assert: StateAssertions = stateAssertions("OR");

const states = new Set(["OR"]);
const ctx = {
  data: productionYear(2026),
  launch: loadProfiles(2026),
  base: captures(),
  previous: readTable("triage", "live"),
};
const {
  result: {
    tables: { hand },
  },
  cases,
} = assert.preview(ctx);
const base = selected(ctx.base, states);

function withTableRow<T extends Captures>(tables: T, table: keyof Captures, id: string, replacement: Row): T {
  return { ...tables, [table]: new Map(tables[table]).set(id, replacement) };
}
const full = readEvidence("OR");
const supplement = parseTable(readFileSync(new URL("supplement.csv", import.meta.url), "utf8"));
// Keep the regional net-only replay as a separate control. It shares Baker payroll.
const evidence = {
  ...full,
  supplement: "p736-west-policyengine" as const,
  findings: full.findings.filter(f => f.view === "aligned"),
};
const leave = "or-paid-family-medical-leave";
const transit = "or-statewide-transit";
const wbf = "or-workers-benefit-fund";

test("OR publishes only with acceptance and all per-worker entries verified", () => {
  const launch = withFacts(structuredClone(ctx.launch), full);
  const check = checkJurisdiction(ctx.data, launch, "US-OR");
  const shared = editorBlockers(launch, editorSource());
  assert.deepEqual(shared, []);
  assert.deepEqual(check.findings, []);
  const status = jurisdictionStatus(check, launch, shared, new Set(["US-OR"]));
  assert.equal(status.status, "published");
  assert.equal(status.blockers.length, 0);
  assert.deepEqual(status.blockers, []);
  assert.equal(jurisdictionStatus(check, launch, shared, new Set()).status, "withheld");
  const paid = cases.filter(({ input }) => input.filingUnit.adults.some(a => a.grossAnnualWages > 0));
  assert.equal(paid.length, 26);
  const broken = structuredClone(launch);
  delete broken.editableInputs.orWbfHours;
  const failed = checkJurisdiction(ctx.data, broken, "US-OR");
  assert.equal(failed.findings.length, paid.length * 2);
  const blocked = jurisdictionStatus(failed, broken, shared, new Set(["US-OR"]));
  assert.equal(blocked.status, "withheld");
  assert.equal(blocked.blockers[0].path, "orWbfHours");
  assert.deepEqual(blocked.blockers[0].profiles, paid.map(({ input }) => `${input.profile}/${input.tenure}`).sort());
});

test("OR checks the signed total after each offered home edit in both tenures", () => {
  const home = "US-OR";
  const data = ctx.data;
  const columns = { ...data, jurisdictions: data.jurisdictions.filter(j => [home, "US-CA"].includes(j.jurisdiction)) };
  const { editableInputs, profiles } = ctx.launch;
  const differences: Record<string, number> = {};
  for (const profile of profiles.filter(p => editableInputs.profiles.includes(p.id))) {
    for (const tenure of profile.tenures) {
      const id = `OR/${profile.id}/${tenure}`;
      const row = hand.get(id);
      assert.ok(row);
      for (const edit of editableInputs.edits.filter(e => offered(e, profile.id, tenure, home))) {
        const key = `${id}/${edit.id}`;
        const scenario = editedScenario(profileScenario(profile, tenure, home), edit);
        assert.ok(!("invalid" in scenario), key);
        const result = calculateHousehold(scenario, columns).results.find(r => r.jurisdiction === home);
        assert.equal(result?.tax.status, "complete", key);
        differences[key] = result.tax.netYearlyTax - amount(row, `edit-${edit.id}`);
      }
    }
  }
  assert.equal(Object.keys(differences).length, 58);
  assert.deepEqual(
    Object.entries(differences).filter(([, diff]) => !assert.within(diff, 0, 0.01)),
    [],
  );
});

function amount(row: Row, key: string) {
  assert.ok(row[key]?.trim() && Number.isFinite(Number(row[key])), `${row.profile}/${row.tenure} missing ${key}`);
  return Number(row[key]);
}

function checkPayroll(input: (typeof cases)[number]["input"], sheet: Row, pe: Row) {
  const { filingUnit, workers } = input;
  const gross = filingUnit.adults.map(a => a.grossAnnualWages);
  const subject = filingUnit.adults.map(({ id, grossAnnualWages }) => {
    const worker = workers.find(w => w.id === id);
    assert.ok(worker && worker.traditional === 0 && worker.premium !== null);
    return grossAnnualWages - (worker.treatment === "section125" ? worker.premium : 0);
  });
  const contribution = (wages: number[]) => wages.reduce((n, w) => n + Math.min(w, 184500), 0) * 0.006;
  const withholding = subject.reduce((n, w) => n + w, 0) * 0.001;
  assert.equal(amount(sheet, leave).toFixed(4), contribution(subject).toFixed(4));
  assert.equal(amount(sheet, transit).toFixed(4), withholding.toFixed(4));
  assert.equal(amount(pe, "or_employee_paid_leave_contribution"), contribution(gross));
  assert.equal(amount(pe, "or_employee_statewide_transit_tax"), amount(sheet, transit));
  assert.ok(assert.within(amount(pe, "employee_state_payroll_tax") - contribution(gross), withholding, 0.01));
}

test("OR preserves the West cells and corrects only the reviewed employee line in both totals", () => {
  assert.equal(cases.length, 30);
  assert.equal(hand.size, 30);
  assert.equal(evidence.findings.length, 14);
  assert.equal(full.findings.length, 28);
  assert.equal(supplement.size, 30);
  let conditional = 0;
  let halfTimeFailures = 0;
  let shortYearFailures = 0;
  for (const sample of cases) {
    const { profile, tenure, filingUnit, workers } = sample.input;
    const id = `OR/${profile}/${tenure}`;
    assert.check(id);
    const row = hand.get(id);
    const pe = base.oracle.get(id);
    const west = base.hand.get(id);
    const statewide = base.supplement.get(id);
    const matched = supplement.get(id);
    assert.ok(row && pe && west && statewide && matched, id);
    for (const [k, v] of Object.entries(west)) if (v !== "") assert.equal(row[k], v, `${id} ${k}`);
    const cell = (key: string) => amount(row, key);
    const run = scoreCase(sample, { ...base, hand }, evidence);
    assert.ok(run.comparable && run.rawRegional && run.regionalReturn && acceptsRun(run), id);
    const gross = filingUnit.adults.map(a => a.grossAnnualWages);
    const active = gross.filter(w => w > 0).length;
    checkPayroll(sample.input, row, pe);
    checkPayroll(sample.input, row, matched);
    const raw = amount(pe, "or_employee_paid_leave_contribution");
    const gap = raw - cell(leave);
    const replay = scoreCase(sample, { ...base, hand, supplement }, full);
    assert.ok(replay.rawStatewide && replay.statewide && acceptsRun(replay), id);
    assert.deepEqual(replay.comparable, run.comparable, id);
    assert.equal(replay.statewideAttribution, run.attribution, id);
    assert.equal(replay.rawStatewide.worstPayrollProgram.toFixed(3), gap.toFixed(3), id);
    assert.equal(replay.statewide.worstPayrollProgram, run.comparable.worstPayrollProgram, id);
    assert.equal(
      (replay.statewide.delta - replay.rawStatewide.delta).toFixed(3),
      run.attribution ? "44.826" : "0.000",
      id,
    );
    assert.equal(matched.state_income_tax, statewide.state_income_tax, id);
    // West re-prices state withholding. A $1 difference at 32% affects only uncapped singles.
    const saving = profile === "single-high-itemizing" ? "0.3203" : "0.0000";
    assert.equal((amount(statewide, "income_tax") - amount(matched, "income_tax")).toFixed(4), saving, id);
    assert.equal(run.worstPayrollProgram.toFixed(3), gap.toFixed(3), id);
    assert.equal(run.attribution, gap > tolerance ? "or-leave" : "", id);
    if (run.attribution) {
      assert.equal(gap.toFixed(3), "44.826", id);
      assert.equal(workers[0].treatment, "section125", id);
      assert.equal(workers[0].premium, 7471, id);
      assert.equal(cell("review-or-leave"), cell(leave), id);
      assert.equal(acceptsRun(scoreCase(sample, base, { ...evidence, findings: [] })), false, id);
      assert.ok(assert.within(run.comparable.worstPayrollProgram, 0, 0.01), id);
      assert.ok(assert.within(run.comparable.delta - run.delta, gap, 0.0001), id);
      assert.ok(assert.within(run.regionalReturn.delta - run.rawRegional.delta, gap, 0.0001), id);
      assert.equal(
        acceptsRun(scoreCase(sample, { ...base, hand, supplement }, { ...full, findings: evidence.findings })),
        false,
        id,
      );
    } else {
      assert.ok(!row["review-or-leave"], id);
      assert.equal(run.comparable.delta, run.delta, id);
    }

    // Gross charges and net returns, counting PE-covered leave, transit and credits once.
    const other =
      ["sales", "property", "federal_gasoline", "state_gasoline", leave, transit, wbf].reduce(
        (sum, k) => sum + cell(k),
        0,
      ) +
      Number(pe.employee_social_security_tax) +
      Number(pe.employee_medicare_tax) +
      Number(pe.additional_medicare_tax);
    assert.equal(cell(wbf), active * 18.72, id);
    if (active) conditional++;
    const residuals = [];
    for (const [prefix, result, oracle] of [
      ["", sample.result, pe],
      ["default-", sample.defaultResult, matched],
    ] as const) {
      assert.ok(result && result.incomeTax.status === "complete" && result.tax.status === "complete", id);
      const { estimatedStateLocalIncomeTaxPaid, preliminaryLocalPayment, stateReturn, stateTaxes } =
        result.incomeTax.value;
      const local = cell(`${prefix}county-income`) + cell(`${prefix}city-income`);
      const localPaid: number = prefix && row["default-local-payment"] ? cell("default-local-payment") : local;
      assert.ok(assert.within(amount(oracle, "state_withheld_income_tax"), cell(`${prefix}state-payment`), 0.01), id);
      assert.ok(assert.within(amount(oracle, "local_income_tax"), localPaid, 0.01), id);
      assert.equal(amount(oracle, "household_refundable_local_tax_credits"), 0, id);
      if (prefix) {
        const federal = result.incomeTax.value.federal;
        const senior = federal.additionalLines.enhancedSeniorDeduction ?? 0;
        assert.equal(amount(oracle, "additional_senior_deduction"), senior, id);
        assert.ok(assert.within(amount(oracle, "taxable_income_deductions") - senior, federal.deduction, 0.01), id);
        // At the SALT cap PE stores 338341.6250 / 374341.6250 (float32 steps of 1/32).
        // Both joint returns end in .6450 before that rounding. Lock the sign and size.
        const taxable = amount(oracle, "taxable_income");
        const capped = profile === "mfj-high-itemizing";
        if (capped) assert.equal((taxable - federal.taxableIncome).toFixed(4), "-0.0200", id);
        assert.ok(assert.within(taxable, federal.taxableIncome - (capped ? 0.02 : 0), 0.02), id);
      }
      assert.ok(preliminaryLocalPayment !== undefined && assert.within(preliminaryLocalPayment, localPaid, 0.0001), id);
      assert.ok(
        assert.within(
          estimatedStateLocalIncomeTaxPaid.value - preliminaryLocalPayment,
          cell(`${prefix}state-payment`),
          0.01,
        ),
        id,
      );
      assert.equal(stateReturn.bases[0].federalTaxSubtraction, cell("or-federal-subtraction"), id);
      const { nonrefundableCredits, refundableCredits, netIncomeTax } = stateTaxes[0];
      assert.equal(netIncomeTax, cell(`${prefix}or-net`), id);
      assert.equal(
        nonrefundableCredits.find(c => c.programId === "or-personal-exemption-credit")?.amount,
        cell(`${prefix}or-exemption`),
        id,
      );
      assert.equal(
        nonrefundableCredits.reduce((n, c) => n + c.amount, 0),
        cell(`${prefix}or-exemption`),
        id,
      );
      for (const [program, field] of [
        ["or-earned-income-credit", "or-eic"],
        ["or-kids-credit", "or-kids"],
        ["or-working-family-dependent-care", "or-wfhdc"],
      ]) {
        assert.equal(refundableCredits.find(c => c.programId === program)?.amount ?? 0, cell(field), id);
      }
      assert.equal(cell("default-local-refund"), 0, id);
      const expected = other + local + Number(oracle.income_tax) + Number(oracle.state_income_tax);
      const difference = result.tax.netYearlyTax - expected;
      if (profile === "mfj-two-children" && tenure === "owner") {
        // #1013: the same two workers with 40 tracked weeks of 30 hours.
        const tracked = active * 40 * 30 * 0.009;
        assert.equal((cell(wbf) - tracked).toFixed(2), "15.84");
        assert.equal((difference + cell(wbf) - tracked).toFixed(4), "15.3767");
      }
      if (prefix) {
        const legacy: number =
          result.tax.netYearlyTax -
          (other + local + amount(statewide, "income_tax") + amount(statewide, "state_income_tax"));
        assert.ok(assert.atMost(legacy, 0, tolerance), id);
        assert.ok(assert.atMost(legacy + Number(statewide.state_income_tax), cell("default-or-net"), tolerance), id);
      }
      assert.ok(assert.atMost(difference, 0, tolerance), id);
      assert.ok(assert.atMost(difference + Number(oracle.state_income_tax), cell(`${prefix}or-net`), tolerance), id);
      if (profile.endsWith("-high-itemizing")) {
        const federal = cell(`${prefix}federal-itemized-net`);
        assert.ok(assert.within(amount(oracle, "income_tax"), federal, 0.01), id);
        assert.ok(assert.within(result.incomeTax.value.federal.netIncomeTax, federal, 0.01), id);
        const matched = other + local + federal + cell(`${prefix}or-net`);
        assert.ok(assert.within(result.tax.netYearlyTax, matched, 0.01), id);
      }
      residuals.push(difference);
    }
    // 52 tracked 20-hour weeks instead of 40. Same gross and benefit elections.
    if (residuals.some(d => !assert.atMost(d + active * 9.36, 0, tolerance))) halfTimeFailures++;
    // Ten 20-hour pay periods instead, $1.80 per worker for the year.
    if (residuals.some(d => !assert.atMost(d + active * (18.72 - 1.8), 0, tolerance))) shortYearFailures++;
  }
  assert.equal(conditional, 26);
  assert.equal(halfTimeFailures, 8);
  assert.equal(shortYearFailures, 22);
});

test("OR rejects a missing worker zero, a stale leave replacement and an independent transit error", () => {
  function mutate(profile: string, field: string, value: string) {
    const id = `OR/${profile}/owner`;
    const sample = cases.find(s => s.input.profile === profile && s.input.tenure === "owner");
    const original = hand.get(id);
    assert.ok(sample && original);
    return scoreCase(sample, withTableRow({ ...base, hand }, "hand", id, { ...original, [field]: value }), evidence);
  }
  assert.equal(acceptsRun(mutate("single-senior-retired", wbf, "")), false);
  assert.throws(() => mutate("mfj-no-children", "review-or-leave", "720.0000"), /empty PE replacement/);
  assert.equal(acceptsRun(mutate("mfj-no-children", "review-or-leave", "112.5290")), false);
  assert.equal(acceptsRun(mutate("mfj-no-children", transit, "112.5490")), false);

  // The hand payroll still agrees and the aggregate stays fixed. A wrong PE
  // transit program must survive the leave replacement and fail on its own.
  const id = "OR/mfj-no-children/owner";
  const sample = cases.find(s => s.input.profile === "mfj-no-children" && s.input.tenure === "owner");
  const raw = base.oracle.get(id);
  assert.ok(sample && raw);
  const changed = scoreCase(
    sample,
    withTableRow({ ...base, hand }, "oracle", id, { ...raw, or_employee_statewide_transit_tax: "132.5290" }),
    evidence,
  );
  assert.ok(changed.comparable && assert.within(changed.comparable.statePayrollTax, 0, 0.01));
  assert.equal(changed.comparable.worstPayrollProgram, 20);
  assert.equal(acceptsRun(changed), false);
});

test("OR rejects offsetting $14 entries and missing zeros even when the signed sum is unchanged", () => {
  const sample = cases.find(s => s.input.profile === "hoh-eitc-two-children" && s.input.tenure === "renter");
  assert.ok(sample);
  const id = "OR/hoh-eitc-two-children/renter";
  const row = hand.get(id);
  assert.ok(row);
  const offset = (original: Row, plus: string, minus: string) => ({
    ...original,
    [plus]: (amount(original, plus) + 14).toFixed(4),
    [minus]: (amount(original, minus) - 14).toFixed(4),
  });
  const reject = (replacement: Row) => {
    const run = scoreCase(sample, withTableRow({ ...base, hand, supplement }, "hand", id, replacement), full);
    assert.equal(acceptsRun(run), false);
  };
  for (const [plus, minus] of [
    [leave, transit],
    ["federal_gasoline", "state_gasoline"],
    ["or-eic", "or-kids"],
    ["sales", "or-net"],
  ])
    reject(offset(row, plus, minus));
  for (const field of [
    "sales",
    "property",
    "county-income",
    "city-income",
    "default-county-income",
    "default-local-refund",
    "or-wfhdc",
    "or-federal-subtraction",
    "state-payment",
    "default-state-payment",
  ]) {
    assert.equal(amount(row, field), 0, field);
    // Some missing inputs abort the replay before the component checks run.
    try {
      reject({ ...row, [field]: "" });
    } catch (error) {
      assert.ok(error instanceof assert.AssertionError);
      assert.ok(error.message === `missing default ${id}` || error.message === `${id} missing ${field}`, error.message);
    }
  }

  // A correct worksheet and an unchanged PE aggregate cannot certify either raw program.
  for (const table of [base.oracle, supplement]) {
    const raw = table.get(id);
    assert.ok(raw);
    checkPayroll(sample.input, row, raw);
    const changed = offset(raw, "or_employee_paid_leave_contribution", "or_employee_statewide_transit_tax");
    assert.throws(() => checkPayroll(sample.input, row, changed), assert.AssertionError);
  }
});

test("OR rejects a rehashed $100 transfer from state withholding to local payment in each high return", () => {
  const tested = [];
  for (const sample of cases) {
    const { profile, tenure } = sample.input;
    if (!profile.endsWith("-high-itemizing")) continue;
    const id = `OR/${profile}/${tenure}`;
    const row = hand.get(id);
    const raw = supplement.get(id);
    assert.ok(row && raw);
    const sheet = {
      ...row,
      "default-state-payment": (amount(row, "default-state-payment") - 100).toFixed(4),
      "default-local-payment": (amount(row, "default-local-payment") + 100).toFixed(4),
    };
    const payload = [
      sample.digest,
      row["default-county-income"],
      row["default-city-income"],
      sheet["default-local-payment"],
      sheet["default-state-payment"],
    ].join("|");
    const pe = {
      ...raw,
      state_withheld_income_tax: sheet["default-state-payment"],
      local_income_tax: sheet["default-local-payment"],
      statewideDigest: createHash("sha256").update(payload).digest("hex"),
    };
    const changed = withTableRow({ ...base, hand, supplement }, "hand", id, sheet);
    assert.throws(() => scoreCase(sample, withTableRow(changed, "supplement", id, pe), full), /OR local payment/);
    tested.push(id);
  }
  assert.equal(tested.length, 4);
});

test("OR worksheet mutation sweep catches Social Security and Kids Credit formula faults", () => {
  const targetProfiles = new Set([
    "single-senior-retired",
    "mfj-senior-retired",
    "single-senior-working-pension",
    "mfj-senior-working",
    "hoh-eitc-two-children",
    "mfj-eitc-two-children",
    "hoh-child-care",
  ]);
  const sampleRows = cases.filter(c => c.input.tenure === "owner" && targetProfiles.has(c.input.profile));
  assert.equal(sampleRows.length, 7);

  type ExpectedError = {
    id: string;
    type: string;
    message: string;
    func: string;
    line: string;
    agi?: number;
  };
  type Mutation = {
    name: string;
    target: string;
    replacement: string;
    expectedError?: ExpectedError;
    expectedDiffs?: {
      field: "or-net" | "or-kids";
      profiles: string[];
    };
  };
  const mutations: Mutation[] = [
    {
      name: "ss-single-thresholds-for-joint",
      target: "base, upper = (32_000, 44_000) if joint else (25_000, 34_000)",
      replacement: "base, upper = (25_000, 34_000)",
      expectedError: {
        id: "OR/mfj-senior-retired/owner",
        type: "KeyError",
        message: "600",
        func: "subtraction",
        line: "tax = TAX[status][taxable // 50 * 50]",
      },
    },
    {
      name: "ss-full-benefits-in-provisional",
      target: "provisional = income + benefits / 2",
      replacement: "provisional = income + benefits",
      expectedError: {
        id: "OR/single-senior-retired/owner",
        type: "KeyError",
        message: "8850",
        func: "subtraction",
        line: "tax = TAX[status][taxable // 50 * 50]",
      },
    },
    {
      name: "ss-50-percent-cap-only",
      target: "return whole(min(.85 * benefits, .5 * lower + .85 * max(0, provisional - upper)))",
      replacement: "return whole(min(.5 * benefits, .5 * lower))",
      expectedError: {
        id: "OR/single-senior-working-pension/owner",
        type: "AssertionError",
        message: "",
        func: "subtraction",
        line: "assert agi < 125_000 and (not seniors or joint or agi <= 75_000)",
        agi: 124_500,
      },
    },
    {
      name: "ss-omitted-from-agi",
      target: "agi = income + social_security(income, benefits, joint)",
      replacement: "agi = income",
      expectedError: {
        id: "OR/single-senior-working-pension/owner",
        type: "AssertionError",
        message: "",
        func: "subtraction",
        line: "assert agi < 125_000 and (not seniors or joint or agi <= 75_000)",
        agi: 120_000,
      },
    },
    {
      name: "ss-taxed-by-oregon",
      target: "base = income - max(standard, itemized + whole(local_paid))",
      replacement: "base = agi - max(standard, itemized + whole(local_paid))",
      expectedDiffs: {
        field: "or-net",
        profiles: [
          "single-senior-retired",
          "mfj-senior-retired",
          "single-senior-working-pension",
          "mfj-senior-working",
        ],
      },
    },
    {
      name: "kids-unindexed-1000-amount",
      target: 'result["or-kids"] = 1050 * sum(c["age"] < 6 for c in children) if income <= 27_250 else 0',
      replacement: 'result["or-kids"] = 1000 * sum(c["age"] < 6 for c in children) if income <= 27_250 else 0',
      expectedDiffs: {
        field: "or-kids",
        profiles: ["hoh-eitc-two-children", "mfj-eitc-two-children"],
      },
    },
    {
      name: "kids-all-children-not-under-6",
      target: 'result["or-kids"] = 1050 * sum(c["age"] < 6 for c in children) if income <= 27_250 else 0',
      replacement: 'result["or-kids"] = 1050 * len(children) if income <= 27_250 else 0',
      expectedDiffs: {
        field: "or-kids",
        profiles: ["hoh-eitc-two-children", "mfj-eitc-two-children"],
      },
    },
    {
      name: "kids-wrong-income-cutoff",
      target: 'result["or-kids"] = 1050 * sum(c["age"] < 6 for c in children) if income <= 27_250 else 0',
      replacement: 'result["or-kids"] = 1050 * sum(c["age"] < 6 for c in children) if income <= 40_000 else 0',
      expectedDiffs: {
        field: "or-kids",
        profiles: ["hoh-child-care"],
      },
    },
  ];

  const worksheetPath = fileURLToPath(new URL("./worksheet.py", import.meta.url));
  const acceptanceDir = fileURLToPath(new URL("../../../../../scripts/us/acceptance", import.meta.url));
  const runner = [
    "import builtins, json, sys, traceback",
    "from pathlib import Path",
    "if sys.version_info < (3, 10):",
    "    _zip = builtins.zip",
    "    builtins.zip = lambda *args, strict=False: _zip(*args)",
    "payload = json.load(sys.stdin)",
    "sys.path.insert(0, payload['acceptanceDir'])",
    "import worksheet as ws",
    "path = Path(payload['worksheetPath'])",
    "src = path.read_text()",
    "keys = (*ws.KEY, 'year', 'filingUnit', 'county', 'seniorResidence', 'caseFacts', 'charity', 'medical', 'mortgageInterest')",
    "def eval_source(code):",
    "    ns = {'__file__': str(path)}",
    "    exec(compile(code, str(path), 'exec'), ns)",
    "    out = {}",
    "    for row in payload['rows']:",
    "        rid = f\"{row['state']}/{row['profile']}/{row['tenure']}\"",
    "        facts = {k: row[k] for k in keys if k in row}",
    "        cells, quantities = ws.common(facts)",
    "        if facts.get('seniorResidence', {}).get('levies') and facts['tenure'] == 'owner':",
    "            cells['property'] = None",
    "        try:",
    "            cells.update(ns['calculate'](facts, quantities, cells.copy()))",
    "        except Exception as exc:",
    "            tb = exc.__traceback__",
    "            last_frame = None",
    "            while tb is not None:",
    "                if tb.tb_frame.f_code.co_filename == str(path):",
    "                    last_frame = tb.tb_frame",
    "                tb = tb.tb_next",
    "            frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == str(path)]",
    "            last = frames[-1] if frames else None",
    "            err = {",
    "                'id': rid,",
    "                'type': type(exc).__name__,",
    "                'message': str(exc),",
    "                'func': last.name if last else '',",
    "                'line': last.line if last else '',",
    "            }",
    "            if last_frame is not None and type(exc).__name__ == 'AssertionError' and 'agi' in last_frame.f_locals:",
    "                err['agi'] = last_frame.f_locals['agi']",
    "            return {'error': err}",
    "        out[rid] = ws.numeric_row(facts, cells)",
    "    return {'rows': out}",
    "base_result = eval_source(src)",
    "assert 'rows' in base_result, base_result",
    "report = {'baseline': base_result['rows'], 'mutations': {}}",
    "for m in payload['mutations']:",
    "    assert src.count(m['target']) == 1, m['name']",
    "    mutated = src.replace(m['target'], m['replacement'], 1)",
    "    report['mutations'][m['name']] = eval_source(mutated)",
    "json.dump(report, sys.stdout)",
  ].join("\n");

  const payload = JSON.stringify({
    acceptanceDir,
    worksheetPath,
    rows: sampleRows.map(({ input, digest }) => ({ ...input, digest })),
    mutations,
  });
  let replay = spawnSync("python3", ["-B", "-c", runner], { encoding: "utf8", input: payload });
  if (replay.error && "code" in replay.error && replay.error.code === "EPERM") {
    replay = spawnSync("/usr/bin/python3", ["-B", "-c", runner], { encoding: "utf8", input: payload });
  }
  assert.equal(replay.status, 0, replay.stderr || String(replay.error ?? "python3 failed"));
  assert.equal(replay.stderr, "");
  const report = JSON.parse(replay.stdout) as {
    baseline: Record<string, Row>;
    mutations: Record<string, { rows?: Record<string, Row>; error?: ExpectedError }>;
  };

  const checkedFields = [
    "or-federal-subtraction",
    "or-exemption",
    "or-kids",
    "or-net",
    "default-or-net",
    "state-payment",
  ];
  for (const sample of sampleRows) {
    const id = `OR/${sample.input.profile}/${sample.input.tenure}`;
    const expected = hand.get(id);
    const actual = report.baseline[id];
    assert.ok(expected && actual, id);
    for (const field of checkedFields) assert.equal(actual[field], expected[field], `${id} ${field}`);
  }

  for (const { name, expectedError, expectedDiffs } of mutations) {
    const outcome = report.mutations[name];
    assert.ok(outcome, name);
    if (expectedError) {
      assert.equal(outcome.rows, undefined, name);
      assert.deepEqual(outcome.error, expectedError, name);
      continue;
    }
    assert.ok(expectedDiffs && !outcome.error && outcome.rows, name);
    const mutatedRows = outcome.rows;
    const affected = new Set(expectedDiffs.profiles);
    for (const sample of sampleRows) {
      const id = `OR/${sample.input.profile}/${sample.input.tenure}`;
      const row: Row | undefined = mutatedRows[id];
      const result = sample.result;
      assert.ok(row && result.incomeTax.status === "complete", `${name} ${id}`);
      const { stateTaxes } = result.incomeTax.value;
      const kids = stateTaxes[0].refundableCredits.find(c => c.programId === "or-kids-credit")?.amount ?? 0;
      const engineValue = expectedDiffs.field === "or-kids" ? kids : stateTaxes[0].netIncomeTax;
      const compareTarget = () =>
        assert.equal(engineValue, amount(row, expectedDiffs.field), `${name} ${id} ${expectedDiffs.field}`);
      const compareNet = () => assert.equal(stateTaxes[0].netIncomeTax, amount(row, "or-net"), `${name} ${id} or-net`);
      if (affected.has(sample.input.profile)) {
        assert.throws(compareTarget, assert.AssertionError);
        if (expectedDiffs.field === "or-kids") assert.throws(compareNet, assert.AssertionError);
      } else {
        compareTarget();
        if (expectedDiffs.field === "or-kids") compareNet();
      }
    }
  }
});
