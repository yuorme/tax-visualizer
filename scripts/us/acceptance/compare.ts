import assert from "node:assert/strict";
import fs from "node:fs";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import type { PublicationProfilesFile } from "../../../src/us/data/schema.ts";
import { launchCases } from "./cases.ts";
import {
  creditCrossChecks,
  creditPrograms,
  deferredWorksheetCredits,
  handStates,
  localIncome,
  oracleLimitations,
  payrollCrossChecks,
  payrollPrograms,
  regionalHandStates,
  separateCredits,
  separatePayrollPrograms,
  statePayroll,
  statewideHandStates,
} from "./scope.ts";

const sources = new URL("../../../docs/verification/2026/sources/", import.meta.url);
const keyFields = ["state", "profile", "tenure"];
// 2025 Census estimates in p4-mw-place-2025.txt and p4-mw-county-2025.txt.
const missouriPopulation = { kansasCity: 521220, stLouis: 278144, state: 6270541 };
export const tolerance = 15;
export const differenceFields = [
  "delta",
  "federal",
  "stateTax",
  "local",
  "localWage",
  "occupational",
  "localRefund",
  "payroll",
  "federalRefund",
  "stateRefund",
  "federalBeforeRefund",
  "stateBeforeRefund",
  "federalEitc",
  "programCredit",
  "socialSecurity",
  "medicare",
  "additionalMedicare",
  "statePayrollTax",
  "worstPayrollProgram",
] as const;
type YieldOf<T> = T extends Iterable<infer R> ? R : never;
type Row = Record<string, string>;
function key(row: Row) {
  return keyFields.map(field => row[field]).join("/");
}

// These generated fixtures have identifier and numeric columns only. Reject malformed or duplicate records.
export function readTable(name: string) {
  const [header, ...lines] = fs
    .readFileSync(new URL(`p736-${name}.csv`, sources), "utf8")
    .trimEnd()
    .split("\n");
  const fields = header.split(",");
  assert.equal(new Set(fields).size, fields.length);
  assert.deepEqual(fields.slice(0, 3), keyFields);
  const rows = new Map<string, Row>();
  for (const line of lines) {
    const cells = line.split(",");
    assert.equal(cells.length, fields.length);
    const row = Object.fromEntries(fields.map((field, i) => [field, cells[i]]));
    const id = key(row);
    assert.ok(!rows.has(id), `duplicate ${id}`);
    rows.set(id, row);
  }
  return rows;
}

function value(row: Row, field: string) {
  const cell = row[field];
  assert.ok(cell?.trim() && Number.isFinite(Number(cell)), `${key(row)} missing ${field}`);
  return Number(cell);
}

export function validateExclusions(exclusions: Record<string, readonly [string, string]>) {
  for (const [component, [reason, source]] of Object.entries(exclusions)) {
    assert.ok(reason.trim(), `missing exclusion reason for ${component}`);
    assert.ok(source.trim() && fs.statSync(new URL(source, sources)).isFile(), `missing source for ${component}`);
  }
}

export function* comparisons(
  oracle = readTable("policyengine"),
  hand = readTable("hand"),
  cases: Iterable<YieldOf<ReturnType<typeof launchCases>>> = launchCases(),
  supplementalOracle = new Map([...readTable("west-policyengine"), ...readTable("midwest-policyengine")]),
) {
  validateExclusions({ ...separatePayrollPrograms, ...separateCredits, ...deferredWorksheetCredits });
  for (const [id, { reason, sources }] of Object.entries(oracleLimitations)) {
    assert.ok(sources.length, `missing PE limitation source for ${id}`);
    for (const source of sources) validateExclusions({ [id]: [reason, source] });
  }
  for (const { input, digest, result, defaultTax } of cases) {
    const { state, profile, tenure } = input;
    const id = [state, profile, tenure].join("/");
    const row = oracle.get(id);
    const sheet = hand.get(id);
    hand.delete(id);
    if (!row) continue; // The jurisdiction coverage check requires this exact profile/tenure key.
    assert.equal(row.digest, digest, `${id}: recapture changed launch inputs`);
    oracle.delete(id);
    const pe = (field: string) => value(row, field);
    if (input.incomeTaxPayment !== null) {
      const localPaid = Math.min(input.localPayment, input.incomeTaxPayment);
      assert.ok(Math.abs(pe("local_income_tax") - localPaid) < 0.01, `${id} local payment`);
      assert.ok(
        Math.abs(pe("state_withheld_income_tax") - (input.incomeTaxPayment - localPaid)) < 0.01,
        `${id} state payment`,
      );
      assert.ok(
        Math.abs(pe("state_and_local_sales_or_income_tax") - Math.max(input.incomeTaxPayment, input.salesTax ?? 0)) <
          0.01,
        `${id} Schedule A payment`,
      );
    }
    const lines = result.tax.lines;
    const sum = (group: typeof lines) =>
      group.reduce((n, l) => n + (l.status === "inapplicable" ? 0 : (l.amount ?? NaN)), 0);
    const line = (id: string) => {
      const found = lines.filter(l => l.id === id);
      assert.equal(found.length, 1, id);
      return sum(found);
    };
    const stateTaxes = result.incomeTax.status === "complete" ? result.incomeTax.value.stateTaxes : undefined;
    const refundableCredits = stateTaxes?.flatMap(t => t.refundableCredits);
    const credits = stateTaxes?.flatMap(t => [...t.refundableCredits, ...t.nonrefundableCredits]);
    const credit = (program: string) =>
      credits?.filter(c => c.programId === program).reduce((n, c) => n + c.amount, 0) ?? NaN;
    const payrollLines = lines.filter(l => l.category === "employee-payroll" && l.jurisdiction !== "US");
    const separatePayroll = payrollLines.filter(
      l => !statePayroll.has(state) || Object.hasOwn(separatePayrollPrograms, l.id),
    );
    const socialSecurity = line("federal-social-security") - pe("employee_social_security_tax");
    const medicare = line("federal-medicare") - pe("employee_medicare_tax");
    const additionalMedicare = line("federal-additional-medicare") - pe("additional_medicare_tax");
    const statePayrollTax =
      sum(payrollLines.filter(l => !separatePayroll.includes(l))) - pe("employee_state_payroll_tax");
    const payroll = socialSecurity + medicare + additionalMedicare + statePayrollTax;
    const programDeltas = Object.entries(payrollPrograms[state] ?? {}).map(([id, name]) => line(id) - pe(name));
    const worstPayrollProgram = Math.max(0, ...programDeltas.map(Math.abs));
    const localCharges = sum(lines.filter(l => l.category === "local-income"));
    const occupationalLocality = state === "CO" || state === "KY";
    const localWage = localIncome.has(state)
      ? (occupationalLocality ? 0 : localCharges) - pe("local_income_tax_before_refundable_credits")
      : 0;
    const occupational = localIncome.has(state)
      ? (occupationalLocality ? localCharges : 0) - pe("local_occupational_tax")
      : 0;
    const localRefund = localIncome.has(state)
      ? -sum(lines.filter(l => l.category === "refundable-credit")) - pe("household_refundable_local_tax_credits")
      : 0;
    const local = localWage + occupational - localRefund;
    const priced = result.incomeTax.status === "complete";
    const federal = priced ? line("federal-income") - pe("income_tax") : NaN;
    // Both income lines already net refundable credits. Separate claim forms paid in cash may be in the
    // engine's state net, and PE reports them in a benefit aggregate. A positive PE refund reduces expected tax.
    const excludedCredits = Object.keys(separateCredits).filter(id => id.startsWith(`${state.toLowerCase()}-`));
    const deferredCredits = Object.keys(deferredWorksheetCredits).filter(id =>
      id.startsWith(`${state.toLowerCase()}-`),
    );
    const worksheetCredits = [...excludedCredits, ...deferredCredits];
    const unmodeledCredit = worksheetCredits.reduce((n, program) => n + credit(program), 0);
    const unmodeledRefund =
      refundableCredits?.filter(c => worksheetCredits.includes(c.programId)).reduce((n, c) => n + c.amount, 0) ?? 0;
    const propertyRelief = state === "ND" && input.property !== null ? line("property") - input.property : 0;
    const stateTax = priced
      ? line("state-income") +
        unmodeledCredit +
        propertyRelief -
        pe("state_income_tax") +
        pe("state_property_tax_refunds") +
        pe("nj_property_tax_relief") +
        pe("tn_elderly_property_tax_relief") +
        pe("wa_senior_disabled_property_tax_exemption")
      : NaN;
    const delta = federal + stateTax + local + payroll;
    const federalRefund =
      result.incomeTax.status === "complete"
        ? result.incomeTax.value.federal.earnedIncomeCredit +
          result.incomeTax.value.federal.additionalChildTaxCredit +
          result.incomeTax.value.federal.otherRefundableCredits -
          pe("income_tax_refundable_credits")
        : NaN;
    const stateRefund =
      result.incomeTax.status === "complete"
        ? result.incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits).reduce((n, c) => n + c.amount, 0) -
          unmodeledRefund -
          // The engine reports the entire Kansas EITC award as refundable; PE splits the same
          // entitlement between the tax offset and excess refund. Compare the full award on both sides.
          pe("state_refundable_credits") -
          pe("ks_nonrefundable_eitc") -
          pe("state_property_tax_refunds") -
          pe("nj_property_tax_relief") -
          pe("tn_elderly_property_tax_relief") -
          pe("wa_senior_disabled_property_tax_exemption")
        : NaN;
    const federalEitc =
      result.incomeTax.status === "complete" ? result.incomeTax.value.federal.earnedIncomeCredit - pe("eitc") : NaN;
    const programDeltasCredit = Object.entries(creditPrograms[state] ?? {}).map(([id, name]) => credit(id) - pe(name));
    // Keep the sign to distinguish an excess credit from a missing one.
    const programCredit = programDeltasCredit.reduce(
      (worst, diff) => (Math.abs(worst) > Math.abs(diff) ? worst : diff),
      0,
    );
    let handDelta: number | undefined;
    const worksheetTotals: number[] = [];
    const defaultComponents: number[] = [];
    let handDifferences: Record<string, number> = {};
    if (sheet && handStates.has(state)) {
      // Sign every component as tax. Match each excluded program to its own independent cell,
      // even when the worksheet expects zero. A missing cell provides no evidence.
      const requiredPayroll = Object.keys(separatePayrollPrograms).filter(id =>
        id.startsWith(`${state.toLowerCase()}-`),
      );
      const worksheetLines: [string, string][] = [
        ["sales", "sales"],
        ["property", "property"],
        ["federal_gasoline", "federal-gasoline"],
        ["state_gasoline", "state-gasoline"],
        ["county-income", "county-income"],
        ["city-income", "city-income"],
        ...requiredPayroll.map((id): [string, string] => [id, id]),
      ];
      const crossCheckedPayroll = payrollCrossChecks[state] ?? [];
      const crossChecks: [string, number][] = [];
      for (const id of crossCheckedPayroll) {
        const found = lines.filter(l => l.id === id);
        crossChecks.push([id, found.length === 1 ? sum(found) : NaN]);
      }
      if (regionalHandStates.has(state)) {
        for (const id of ["county-income", "city-income"]) {
          const statewideLines = statewideHandStates.has(state) ? defaultTax?.lines : lines;
          const found = statewideLines?.filter(l => l.id === id) ?? [];
          crossChecks.push([`default-${id}`, found.length === 1 ? sum(found) : NaN]);
        }
      }
      const crossCheckedCredits = creditCrossChecks[state] ?? [];
      for (const id of crossCheckedCredits) crossChecks.push([id, -credit(id)]);
      if (state === "HI") {
        crossChecks.push([
          "hi-prepaid-health-worker-premium",
          result.healthCost.status === "complete" ? result.healthCost.value.annualEmployeePremium : NaN,
        ]);
      }
      if (state === "MO") {
        // Both city returns levy 1% of the same covered wages in these fixtures.
        crossChecks.push(["mo-st-louis-earnings-tax", line("city-income")]);
      }
      // PIT-RC line 14 is already in the PE state return. Require independent
      // worksheet evidence even when the two models happen to agree on that return.
      const rebate = "nm-low-income-comprehensive-rebate";
      const resolvedRebate =
        state !== "NM" ||
        (sheet[rebate]?.trim() &&
          Number.isFinite(Number(sheet[rebate])) &&
          (!priced || credits?.some(c => c.programId === rebate)));
      const supplemental = supplementalOracle.get(id);
      const needsSupplement = state === "NM" || statewideHandStates.has(state);
      if (supplemental) assert.equal(supplemental.digest, digest, id);
      if (
        resolvedRebate &&
        (!needsSupplement || supplemental) &&
        worksheetLines.every(([field, id]) => sheet[field]?.trim() && lines.filter(l => l.id === id).length === 1) &&
        crossChecks.every(([field]) => sheet[field]?.trim()) &&
        excludedCredits.every(id => sheet[id]?.trim() && (!priced || credits?.some(c => c.programId === id))) &&
        crossCheckedCredits.every(id => !priced || credits?.some(c => c.programId === id)) &&
        deferredCredits.every(id => sheet[id]?.trim()) &&
        separatePayroll.every(l => requiredPayroll.includes(l.id))
      ) {
        const pairs: [string, number, number][] = [
          ...worksheetLines.map(([field, id]): [string, number, number] => [field, line(id), 1]),
          ...worksheetCredits.map((id): [string, number, number] => [id, credit(id), -1]),
        ];
        handDifferences = Object.fromEntries([
          ...pairs.map(([field, actual, sign]) => [field, sign * (actual - value(sheet, field))]),
          ...crossChecks.map(([field, actual]) => [
            field,
            actual - value(sheet, field) * (crossCheckedCredits.includes(field) ? -1 : 1),
          ]),
        ]);
        if (state === "NM") handDifferences[rebate] = value(sheet, rebate) - credit(rebate);
        // Local liabilities compared with PE already contribute to delta. Keep
        // the hand amounts as separate checks and count the local tax only once.
        const handOnly = pairs.filter(([field]) => !localIncome.has(state) || !field.endsWith("-income"));
        handDelta = handOnly.reduce((n, [field]) => n + handDifferences[field], 0);
        if (result.tax.status === "complete") {
          const peLocalCharges = localIncome.has(state)
            ? pe("local_income_tax_before_refundable_credits") + pe("local_occupational_tax")
            : 0;
          const alignedIncome = pe("income_tax") + pe("state_income_tax");
          const localRefund = localIncome.has(state) ? pe("household_refundable_local_tax_credits") : 0;
          const otherTaxes =
            pe("employee_social_security_tax") +
            pe("employee_medicare_tax") +
            pe("additional_medicare_tax") +
            pe("employee_state_payroll_tax") +
            worksheetLines
              .filter(([, id]) => id !== "county-income" && id !== "city-income")
              .reduce((n, [field]) => n + value(sheet, field), 0);
          const alignedLocal = value(sheet, "county-income") + value(sheet, "city-income");
          const defaultCity =
            state === "MO"
              ? (value(sheet, "city-income") * missouriPopulation.kansasCity +
                  value(sheet, "mo-st-louis-earnings-tax") * missouriPopulation.stLouis) /
                missouriPopulation.state
              : undefined;
          const expected =
            alignedIncome -
            pe("state_property_tax_refunds") -
            pe("nj_property_tax_relief") -
            pe("tn_elderly_property_tax_relief") -
            pe("wa_senior_disabled_property_tax_exemption") -
            worksheetCredits.reduce((n, id) => n + value(sheet, id), 0) +
            otherTaxes +
            (localIncome.has(state) ? peLocalCharges : alignedLocal) -
            localRefund;
          assert.ok(Math.abs(result.tax.netYearlyTax - expected - delta - handDelta) < 0.01, id);
          if (regionalHandStates.has(state)) {
            // Replace PE's payroll, local charges and line 14 credit with their signed worksheet amounts.
            const payrollAdjustment = crossCheckedPayroll.length
              ? crossCheckedPayroll.reduce((n, field) => n + value(sheet, field), 0) - pe("employee_state_payroll_tax")
              : 0;
            const rebateAdjustment =
              state === "NM" && supplemental
                ? value(supplemental, "nm_low_income_comprehensive_tax_rebate") - value(sheet, rebate)
                : 0;
            const creditAdjustment = crossCheckedCredits.reduce(
              (adjustment, id) => adjustment + pe(creditPrograms[state][id]) - value(sheet, id),
              0,
            );
            const defaultLocal =
              value(sheet, "default-county-income") + (defaultCity ?? value(sheet, "default-city-income"));
            const otherTaxes =
              expected -
              alignedIncome -
              (localIncome.has(state) ? peLocalCharges : alignedLocal) +
              payrollAdjustment +
              rebateAdjustment +
              creditAdjustment;
            worksheetTotals.push(result.tax.netYearlyTax - (otherTaxes + alignedIncome + alignedLocal));
            // Substituted localities have a second return with the statewide remittance.
            const defaultIncome =
              statewideHandStates.has(state) && supplemental
                ? value(supplemental, "income_tax") + value(supplemental, "state_income_tax")
                : alignedIncome;
            const statewide = statewideHandStates.has(state) ? defaultTax : result.tax;
            const defaultExpected = otherTaxes + defaultIncome + defaultLocal;
            worksheetTotals.push(statewide?.status === "complete" ? statewide.netYearlyTax - defaultExpected : NaN);
          }
          if (localIncome.has(state)) {
            worksheetTotals.push(result.tax.netYearlyTax - (expected - peLocalCharges + alignedLocal));
          }
          if (input.county) {
            // Default income lines include the effects of the statewide remittance, elections and credits.
            // Payroll, property, sales and fuel retain their common independent expectations.
            const defaultLines = ["federal-income", "state-income", "county-income", "city-income"];
            const defaultSheet =
              supplemental && statewideHandStates.has(state)
                ? {
                    ...sheet,
                    "default-federal-income": supplemental.income_tax,
                    "default-state-income": supplemental.state_income_tax,
                  }
                : sheet;
            const fields = [...defaultLines.map(id => `default-${id}`), "default-local-refund"];
            if (defaultTax?.status === "complete" && fields.every(field => defaultSheet[field]?.trim())) {
              for (const id of defaultLines) {
                const found = defaultTax.lines.filter(l => l.id === id);
                defaultComponents.push(found.length === 1 ? sum(found) - value(defaultSheet, `default-${id}`) : NaN);
              }
              const refund = value(defaultSheet, "default-local-refund");
              defaultComponents.push(-sum(defaultTax.lines.filter(l => l.category === "refundable-credit")) - refund);
              const defaultIncome = defaultLines.reduce((n, id) => n + value(defaultSheet, `default-${id}`), -refund);
              worksheetTotals.push(defaultTax.netYearlyTax - (defaultIncome + otherTaxes));
            } else {
              worksheetTotals.push(NaN);
            }
          }
        }
      }
    }
    yield {
      id,
      state,
      profile,
      tenure,
      federal,
      stateTax,
      local,
      localWage,
      occupational,
      localRefund,
      payroll,
      delta,
      socialSecurity,
      medicare,
      additionalMedicare,
      statePayrollTax,
      worstPayrollProgram,
      handComponents: [...Object.values(handDifferences), ...defaultComponents],
      handDifferences,
      federalBeforeRefund: federal + federalRefund,
      stateBeforeRefund: stateTax + stateRefund,
      federalEitc,
      programCredit,
      handDelta,
      worksheetTotals,
      complete: result.tax.status === "complete",
      federalRefund,
      stateRefund,
      gaps: result.tax.status === "incomplete" ? result.tax.gaps.map(g => g.path).join("+") : "",
      digest,
    };
  }
  assert.equal(oracle.size, 0, "unexpected oracle rows");
  assert.equal(hand.size, 0, "unexpected hand rows");
}

type Differences = Record<(typeof differenceFields)[number], number>;
export function modeledAgreement(run: Differences) {
  return differenceFields.every(field => Math.abs(run[field]) <= tolerance);
}

export function outcome(run: Differences & { complete: boolean }) {
  return !run.complete ? "incomplete" : modeledAgreement(run) ? "within" : "mismatch";
}

export function worksheetTotalDifference(totals: number[]) {
  return totals
    .filter(Number.isFinite)
    .reduce<number | undefined>(
      (worst, total) => (worst === undefined || Math.abs(total) > Math.abs(worst) ? total : worst),
      undefined,
    );
}

export function acceptsRun(
  run: Differences & {
    id?: string;
    complete: boolean;
    handDelta?: number;
    worksheetTotals: number[];
    handComponents: number[];
  },
) {
  const limitation = run.id && oracleLimitations[run.id];
  const stateDifference = limitation ? limitation.beforeRefund - limitation.refund : 0;
  const residual = limitation
    ? {
        ...run,
        delta: run.delta - stateDifference,
        stateTax: run.stateTax - stateDifference,
        stateBeforeRefund: run.stateBeforeRefund - limitation.beforeRefund,
        stateRefund: run.stateRefund - limitation.refund,
      }
    : run;
  return (
    run.complete &&
    modeledAgreement(residual) &&
    run.handDelta !== undefined &&
    run.handComponents.every(diff => Math.abs(diff) <= tolerance) &&
    Math.abs(residual.delta + run.handDelta) <= tolerance &&
    run.worksheetTotals.every(total => Math.abs(total) <= tolerance)
  );
}

type Comparison = YieldOf<ReturnType<typeof comparisons>>;

export function evidencedJurisdictions(launch: PublicationProfilesFile, runs: Iterable<Comparison> = comparisons()) {
  const passing = new Set<string>();
  for (const run of runs) if (acceptsRun(run)) passing.add(run.id);
  return new Set(
    jurisdictionSchema.options.filter(
      code =>
        launch.profiles.length &&
        launch.profiles.every(
          p => p.tenures.length && p.tenures.every(t => passing.has([code.slice(3), p.id, t].join("/"))),
        ),
    ),
  );
}
