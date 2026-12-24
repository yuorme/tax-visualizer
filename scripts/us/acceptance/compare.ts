import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { jurisdictionSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { PublicationProfilesFile, UsYearData } from "../../../src/us/data/schema.ts";
import { launchCases, selectStates } from "./cases.ts";
import { filedWorksheet, worksheetLineFailures } from "./filed-worksheet.ts";
import { strictlyWithin } from "./precision.ts";
import {
  creditCrossChecks,
  creditPrograms,
  deferredWorksheetCredits,
  type Evidence,
  type Finding,
  handStates,
  localIncome,
  midwestHandStates,
  oracleLimitations,
  originalHandDigest,
  payrollCrossChecks,
  payrollPrograms,
  readEvidence,
  regionalHandStates,
  reviewedCaptures,
  separateCredits,
  separatePayrollPrograms,
  statePayroll,
  statesDir,
  statewideHandStates,
  withFacts,
} from "./scope.ts";
import { homeFields, worksheetLines } from "./worksheet-credits.ts";

const sources = new URL("../../../docs/verification/2026/sources/", import.meta.url);
const keyFields = ["state", "profile", "tenure"];
const occupationalLocalities = new Set(["CO", "KY"]);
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
export type Row = Record<string, string>;
function key(row: Row) {
  return keyFields.map(field => row[field]).join("/");
}

// These generated fixtures have identifier and numeric columns only. Reject malformed or duplicate records.
// Pinned fixtures describe the original controls. A promoted triage row stores those
// alongside the live decision, so both comparisons remain independently reproducible.
export function readTable(name: string, view: "control" | "live" = "control") {
  return parseTable(fs.readFileSync(new URL(`p736-${name}.csv`, sources), "utf8"), view);
}

export function parseTable(csv: string, view: "control" | "live" = "live") {
  const [header, ...lines] = csv.replace(/\n$/, "").split("\n");
  const fields = header.split(",");
  assert.equal(new Set(fields).size, fields.length);
  assert.deepEqual(fields.slice(0, 3), keyFields);
  assert.ok(
    fields.every(f => /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(f)),
    "invalid header",
  );
  const rows = new Map<string, Row>();
  for (const line of lines) {
    const cells = line.split(",");
    assert.equal(cells.length, fields.length);
    const row = Object.fromEntries(fields.map((field, i) => [field, cells[i]]));
    if (view === "control" && row.control_outcome) {
      // A promoted row can have extra statewide diagnostics. The compact control never
      // recorded them, so comparing those live values to a legacy run loses its attribution.
      for (const field of fields.slice(keyFields.length))
        if (!field.startsWith("control_")) row[field] = row[`control_${field}`] ?? "";
    }
    const id = key(row);
    assert.match(id, /^[A-Z]{2}\/[a-z0-9-]+\/(owner|renter)$/);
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

// These launch worksheet examples have individual assertions in p736 and p882
// tighter than the regional component limits. Read their independent amounts
// from the pinned worksheet, never from the table being overlaid.
const pinnedCells: Record<string, string[]> = {
  "AK/mfj-senior-retired/renter": ["sales"],
  "TX/single/renter": ["sales"],
  "AZ/mfj-senior-retired/renter": ["sales"],
  "CA/mfj-senior-retired/owner": ["sales"],
  "HI/single/owner": ["hi-temporary-disability"],
  "IA/single-senior-working-pension/renter": ["county-income", "city-income"],
  "IN/single/owner": ["county-income", "default-county-income", "sales", "state_gasoline"],
  "IN/mfj-senior-working/owner": [
    "in-acs-property-before-relief",
    "property",
    "county-income",
    "default-county-income",
  ],
  "IN/mfj-senior-working/renter": ["county-income", "default-county-income"],
  "KS/hoh-child-care/owner": ["ks-homestead-no-prior-eitc", "ks-homestead-eitc-over-cutoff"],
  "KS/hoh-eitc-two-children/owner": ["ks-homestead-no-prior-eitc", "ks-homestead-max-prior-eitc"],
  "MO/mfj-high-itemizing/owner": ["city-income", "mo-st-louis-earnings-tax", "default-city-income"],
  "MO/mfj-high-itemizing/renter": ["mo-st-louis-earnings-tax"],
  "NE/single/owner": ["ne-community-college-credit"],
  "NM/mfj-eitc-two-children/owner": ["nm-county-rebate-gross-wages", "nm-county-rebate-after-section125"],
};

function originalHandBytes() {
  const bytes = fs.readFileSync(new URL("p736-hand.csv", sources));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), originalHandDigest, "changed original worksheet");
  return bytes;
}

let originalWorksheets: Map<string, Row> | undefined;
function originalWorksheet(id: string) {
  originalWorksheets ??= parseTable(originalHandBytes().toString());
  const row = originalWorksheets.get(id);
  assert.ok(row, `missing original worksheet ${id}`);
  return row;
}

function matchesPinnedCells(id: string, sheet: Row) {
  const [state, profile, tenure] = id.split("/");
  if (id === "WA/single/owner") {
    const field = "wa-workers-compensation-employee";
    return Number(sheet[field]).toFixed(2) === value(originalWorksheet(id), field).toFixed(2);
  }
  const fields = [...(pinnedCells[id] ?? [])];
  if (state === "MI") fields.push("city-income", "default-city-income");
  // Keep the competing calculations, while permitting a resolved claim in the originally blank cell.
  if (
    state === "NM" &&
    ["single-eitc", "hoh-eitc-two-children", "hoh-child-care", "mfj-eitc-two-children"].includes(profile)
  ) {
    fields.push("nm-line14-gross-wages", "nm-line14-after-section125");
    if (tenure === "renter") fields.push("nm-county-low-income-property-rebate");
  }
  return fields.every(field => sheet[field] === originalWorksheet(id)[field]);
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
  staged = false,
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
    if (staged && state === "WV") {
      const fee = result.tax.lines.find(l => l.id === "city-income")?.amount;
      assert.equal(input.municipalServiceFee ?? 0, fee, `${id} municipal fee`);
      assert.ok(
        Math.abs(pe("local_occupational_tax") - (input.municipalServiceFee ?? 0)) < 0.01,
        `${id} occupational payment`,
      );
    }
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
    // The statewide PA entry carries the app's own local remittance. The rest of its bill is LST.
    const incomeCharge = occupationalLocalities.has(state)
      ? 0
      : state === "PA" && staged && !input.county
        ? input.localPayment
        : localCharges;
    const localWage = localIncome.has(state) ? incomeCharge - pe("local_income_tax_before_refundable_credits") : 0;
    const occupational = localIncome.has(state) ? localCharges - incomeCharge - pe("local_occupational_tax") : 0;
    const localRefund = localIncome.has(state)
      ? -sum(lines.filter(l => l.category === "refundable-credit")) - pe("household_refundable_local_tax_credits")
      : 0;
    // Check each charge before netting, on every raw and corrected PA return.
    // Only the statewide view needs a later Philadelphia refund correction.
    if (state === "PA") {
      assert.ok(Math.abs(localWage) < 0.01, `${id} PA income charge`);
      assert.ok(Math.abs(occupational) < 0.01, `${id} PA occupational charge`);
      if (input.county) assert.ok(Math.abs(localRefund) < 0.0001, `${id} PA local refund`);
    }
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
    let regionalReturn: RegionalReturn | undefined;
    let handDifferences: Record<string, number> = {};
    if (sheet && (staged || handStates.has(state))) {
      // Sign every component as tax. Match each excluded program to its own independent cell,
      // even when the worksheet expects zero. A missing cell provides no evidence.
      const requiredPayroll = Object.keys(separatePayrollPrograms).filter(id =>
        id.startsWith(`${state.toLowerCase()}-`),
      );
      // Unrepresented state payroll is still a line-by-line worksheet obligation, including zeros.
      if (staged && !statePayroll.has(state))
        for (const l of separatePayroll) if (!requiredPayroll.includes(l.id)) requiredPayroll.push(l.id);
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
      const regional = regionalHandStates.has(state) && !(staged && !input.county && statewideHandStates.has(state));
      if (regional) {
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
      const fullReturn = staged && supplemental && "tax_unit_itemizes" in supplemental;
      const needsSupplement = state === "NM" || (statewideHandStates.has(state) && !!input.county);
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
          if (regional) {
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
            if (!fullReturn)
              worksheetTotals.push(statewide?.status === "complete" ? statewide.netYearlyTax - defaultExpected : NaN);
          }
          if (localIncome.has(state)) {
            worksheetTotals.push(result.tax.netYearlyTax - (expected - peLocalCharges + alignedLocal));
          }
          if (input.county && !fullReturn) {
            // Default income lines include the effects of the statewide remittance, elections and credits.
            // Payroll, property, sales and fuel retain their common independent expectations.
            const defaultLines = ["federal-income", "state-income", "county-income", "city-income"];
            const defaultSheet =
              supplemental && (staged || statewideHandStates.has(state))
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
              const signed = defaultTax.netYearlyTax - (defaultIncome + otherTaxes);
              worksheetTotals.push(signed);
              if (supplemental) {
                const [federal, stateTax, county, city, localRefund] = defaultComponents;
                regionalReturn = { federal, stateTax, county, city, localRefund, delta: signed };
              }
            } else {
              worksheetTotals.push(NaN);
            }
          }
        }
      }
    }
    // A missing Kansas refundable award must not collapse to a summed zero.
    const exactAward =
      state !== "KS" ||
      refundableCredits?.find(c => c.programId === "ks-homestead-deferred")?.amount ===
        Number(sheet?.["ks-homestead-deferred"]);
    yield {
      staged,
      worksheetControls: !staged || (exactAward && !!sheet && matchesPinnedCells(id, sheet)),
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
      regionalReturn,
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

function withinRegionalLimit(state: string, field: string, difference: number) {
  const amount = Math.abs(difference);
  if (!midwestHandStates.has(state)) return amount < 0.01;
  if (state === "MO" && field === "default-city-income") return amount <= 9.53;
  // Midwest also checks these lines directly against the tax result with a strict bound.
  const direct = [
    "sales",
    "property",
    "federal_gasoline",
    "state_gasoline",
    "county-income",
    "city-income",
    state === "MN" ? "mn-other-payroll" : `${state.toLowerCase()}-other-worker-payroll`,
  ];
  return direct.includes(field) ? amount < 0.01 : amount <= 0.01;
}

export function acceptsRun(
  run: Differences & {
    id?: string;
    staged?: boolean;
    worksheetControls?: boolean;
    lineFailures?: string[];
    state?: string;
    handDifferences?: Record<string, number>;
    comparable?: Differences;
    statewide?: Differences;
    complete: boolean;
    handDelta?: number;
    worksheetTotals: number[];
    handComponents: number[];
    filedWorksheets?: FiledWorksheets;
  },
) {
  const limitation = !run.staged && run.id && oracleLimitations[run.id];
  const stateDifference = limitation ? limitation.beforeRefund - limitation.refund : 0;
  const residual = limitation
    ? {
        ...run,
        delta: run.delta - stateDifference,
        stateTax: run.stateTax - stateDifference,
        stateBeforeRefund: run.stateBeforeRefund - limitation.beforeRefund,
        stateRefund: run.stateRefund - limitation.refund,
      }
    : (run.comparable ?? run);
  // Repeat the original first-wave, West and Midwest controls on the actual staged cells.
  // The Midwest permits the documented Missouri city approximation. PE income components
  // on a second return are checked separately from these hand components.
  if (run.staged && run.state && handStates.has(run.state)) {
    if (!run.worksheetControls) return false;
    const state = run.state;
    if (!regionalHandStates.has(state)) {
      if (!run.handComponents.every(d => Math.abs(d) < 0.01) || !(Math.abs(run.handDelta ?? NaN) < 0.01)) return false;
    } else if (
      !run.handDifferences ||
      !Object.entries(run.handDifferences).every(([field, d]) => withinRegionalLimit(state, field, d))
    )
      return false;
  }
  return (
    run.complete &&
    !run.lineFailures?.length &&
    (!run.statewide || modeledAgreement(run.statewide)) &&
    modeledAgreement(residual) &&
    run.handDelta !== undefined &&
    run.handComponents.every(diff => Math.abs(diff) <= tolerance) &&
    Math.abs(residual.delta + run.handDelta) <= tolerance &&
    run.worksheetTotals.every(total => Math.abs(total) <= tolerance) &&
    Object.values(run.filedWorksheets ?? {}).every(
      sheet => !sheet.failures.length && Math.abs(sheet.delta) <= tolerance,
    )
  );
}

// Legacy supplements captured only net federal and state income. Never invent a
// refund split or other PE components that the original capture did not measure.
type RegionalReturn = Record<"federal" | "stateTax" | "county" | "city" | "localRefund" | "delta", number>;
type FiledWorksheets = Partial<Record<Finding["view"], NonNullable<ReturnType<typeof filedWorksheet>>>>;
export type Comparison = YieldOf<ReturnType<typeof comparisons>> & {
  lineFailures?: string[];
  comparable?: Differences;
  attribution?: string;
  statewideAttribution?: string;
  rawRegional?: RegionalReturn;
  rawStatewide?: Differences;
  statewide?: Differences;
  filedWorksheets?: FiledWorksheets;
};

export function evidencedJurisdictions(
  launch: PublicationProfilesFile,
  runs: Iterable<Comparison> = activeComparisons(launch),
) {
  const passing = new Set<string>();
  const seen = new Set<string>();
  for (const run of runs) {
    assert.ok(!seen.has(run.id), `duplicate ${run.id}`);
    seen.add(run.id);
    if (acceptsRun(run)) passing.add(run.id);
  }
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

type Table = Map<string, Row>;
function regionalCaptures() {
  const supplements = readTable("west-policyengine");
  for (const [id, row] of readTable("midwest-policyengine")) {
    assert.ok(!supplements.has(id), `duplicate supplement ${id}`);
    supplements.set(id, row);
  }
  return supplements;
}
export function captures() {
  return { oracle: readTable("policyengine"), hand: readTable("hand"), supplement: regionalCaptures() };
}
export type Captures = ReturnType<typeof captures>;

export function selected(tables: Captures, states: ReadonlySet<string>) {
  const filter = (table: Table) => new Map([...table].filter(([, r]) => states.has(r.state)));
  return { oracle: filter(tables.oracle), hand: filter(tables.hand), supplement: filter(tables.supplement) };
}

function checkKeys(rows: Table, keys: Set<string>, label: string) {
  assert.deepEqual(new Set(rows.keys()), keys, `missing or extra ${label} keys`);
}

// Replace a single absolute line in the pinned return. Rebuild every aggregate containing it
// before running the original comparisons (including all worksheet substitutions) again.
export function replaceLine(row: Row, sheet: Row, finding: Finding) {
  const field = finding.line;
  assert.equal(key(row), finding.id, "wrong finding case");
  const original = value(row, field);
  assert.equal(original, finding.modeled, `stale PE formula ${finding.id} ${field}`);
  const replacement = value(sheet, finding.replacement);
  const change = replacement - original;
  assert.ok(change !== 0, "empty PE replacement");
  const adjust = (name: string, sign = 1) => {
    row[name] = String(value(row, name) + change * sign);
  };
  const program = Object.values(creditPrograms[row.state] ?? {}).includes(field);
  if (Object.values(payrollPrograms[row.state] ?? {}).includes(field)) adjust("employee_state_payroll_tax");
  else if (field === "eitc") {
    adjust("income_tax_refundable_credits");
    adjust("income_tax", -1);
  } else if (field === "income_tax_refundable_credits") adjust("income_tax", -1);
  else if (field === "state_refundable_credits") adjust("state_income_tax", -1);
  else if (field === "vt_renter_credit") adjust("state_property_tax_refunds");
  else if (field === "nj_anchor") adjust("nj_property_tax_relief");
  else if (program && field !== "wa_senior_disabled_property_tax_exemption") {
    adjust("state_refundable_credits");
    adjust("state_income_tax", -1);
  } else
    assert.ok(
      [
        "income_tax",
        "state_income_tax",
        "employee_state_payroll_tax",
        "local_income_tax_before_refundable_credits",
        "local_occupational_tax",
        "household_refundable_local_tax_credits",
        "state_property_tax_refunds",
        "nj_property_tax_relief",
        "tn_elderly_property_tax_relief",
        "wa_senior_disabled_property_tax_exemption",
      ].includes(field),
      `unmapped PE line ${field}`,
    );
  row[field] = String(replacement);
}

function differences(run: Comparison): Differences {
  return Object.fromEntries(differenceFields.map(k => [k, run[k]])) as Differences;
}

type Case = YieldOf<ReturnType<typeof launchCases>>;

// PE uses continuous scales and an interpolated EIC. Compare before refunds
// so the credit difference cannot mask a change in the income line (e.g. HI).
// See the table and itemizer comparisons in the NY and DE/KY worksheets.
function federalMatches(result: Case["result"], differences: Differences) {
  if (result.incomeTax.status !== "complete") return false;
  const standard = result.incomeTax.value.elections.federal === "standard";
  return Math.abs(differences.federalBeforeRefund) < (standard ? 3.01 : 0.02);
}

function deductionDifferences(result: Case["result"], total: number, senior: number, taxable: number) {
  assert.equal(result.incomeTax.status, "complete");
  const { federal } = result.incomeTax.value;
  const appSenior = federal.additionalLines.enhancedSeniorDeduction ?? 0;
  return [
    federal.deduction - (total - senior),
    appSenior - senior,
    federal.deduction + appSenior - total,
    federal.taxableIncome - taxable,
  ];
}

let originalIncome: Table | undefined;
let regionalIncome: Table | undefined;
export function scoreCase(sample: Case, tables: Captures, evidence: Evidence) {
  return score(sample, tables, evidence, false);
}

// The guard reconstructs raw differences without applying any reviewed replacements.
export function scoreControl(sample: Case, tables: Captures, evidence: Evidence) {
  return score(sample, tables, evidence, true);
}

function score(sample: Case, tables: Captures, evidence: Evidence, control: boolean) {
  const { state, profile, tenure } = sample.input;
  const id = [state, profile, tenure].join("/");
  const sheet = tables.hand.get(id);
  const oracle = tables.oracle.get(id);
  const supplement = tables.supplement.get(id);
  assert.ok(oracle && sheet, id);
  const one = (row?: Row) => new Map<string, Row>(row ? [[id, row]] : []);
  const compare = (row: Row, hand: Row, entry: Case, extra?: Row): Comparison => {
    const [result] = comparisons(one(row), one(hand), [entry], one(extra), true);
    return result;
  };
  const raw = compare(oracle, sheet, sample, supplement);
  const aligned = { ...oracle };
  const statewide = supplement && { ...supplement };
  const findings = control ? [] : evidence.findings.filter(f => f.id === id);
  for (const finding of findings) {
    const row = finding.view === "aligned" ? aligned : statewide;
    assert.ok(row && (finding.view === "aligned" || sample.input.county), `orphan finding ${id}`);
    replaceLine(row, sheet, finding);
  }
  const result = findings.length ? compare(aligned, sheet, sample, statewide) : raw;
  const names = (view: Finding["view"]) =>
    [...new Set(findings.filter(f => f.view === view).map(f => f.finding))].join("+");
  const run: Comparison = {
    ...result,
    ...differences(raw),
    comparable: differences(result),
    rawRegional: raw.regionalReturn,
    attribution: names("aligned"),
    statewideAttribution: names("statewide"),
  };
  const coverage = new Set(evidence.coverage.flatMap(locator => locator.fields));
  const plan = worksheetLines[state];
  const columns = homeFields(id);
  // Original regional controls can be scored without a later hand.csv overlay.
  // A submitted worksheet must retain its own columns even in the raw replay
  // (which deliberately strips findings), and even if its coverage is edited.
  // A standalone charge comparison (#1027) has one return and no manifest.
  // A submission always has 30 returns and requires both coverage and probes.
  const standalone = tables.hand.size === 1 && !evidence.coverage.length && !evidence.probes.length;
  const submitted = plan && plan.hand === evidence.hand && !standalone;
  const declaredFields = new Set([...coverage].filter(field => !plan?.sparse[field] || columns.has(field)));
  if (submitted) for (const field of columns) declaredFields.add(field);
  run.lineFailures = worksheetLineFailures(sample, sheet, aligned, declaredFields);
  if (submitted) {
    for (const field of columns)
      if (!sheet[field]?.trim() || !Number.isFinite(Number(sheet[field]))) run.lineFailures.push(field);
    if (evidence.hand === "hand.csv") {
      const expected = new Set([...plan.required, ...Object.keys(plan.sparse), ...plan.references]);
      for (const field of expected) if (!coverage.has(field)) run.lineFailures.push(field);
      for (const field of coverage) if (!expected.has(field)) run.lineFailures.push(field);
    }
  }
  for (const [field, delta] of Object.entries(run.handDifferences))
    if (!withinRegionalLimit(state, field, delta)) run.lineFailures.push(field);
  // Every submitted manifest must declare coverage. Standalone total
  // calculations without a declaration exercise the signed limit alone.
  if (coverage.size && !federalMatches(sample.result, result)) run.lineFailures.push("income_tax");
  // The aligned claim overlays change inputs but retain the original raw PE
  // income lines. Compare each before applying any reviewed replacement.
  if (evidence.oracle === "supplement.csv") {
    originalIncome ??= readTable("policyengine");
    const control = originalIncome.get(id);
    assert.ok(control, id);
    for (const field of ["income_tax", "state_income_tax"])
      if (oracle[field] !== control[field]) run.lineFailures.push(field);
  }
  const alignedWorksheet = filedWorksheet(sample, sheet, aligned, declaredFields, tolerance);
  if (alignedWorksheet) run.filedWorksheets = { aligned: alignedWorksheet };
  if (sample.defaultResult && statewide) {
    // Legacy statewide captures supply net income only. The same workers carry over the aligned FICA.
    // Their evidence can cite default-state-income as a PE value without a matching hand column.
    const home = { ...sample, result: sample.defaultResult };
    // Standalone regional comparisons can pass the tables without a
    // supplement locator. Use the same full-return marker as comparisons().
    const legacy = evidence.supplement?.endsWith("-policyengine") ?? !("tax_unit_itemizes" in statewide);
    const defaultOracle = legacy ? { ...aligned, ...statewide } : statewide;
    if (legacy) {
      declaredFields.delete("default-state-income");
      declaredFields.delete("default-federal-income");
      // Legacy captures only priced the two nets. Check each independently
      // against the regional control, including the CO itemizers whose PE
      // remittances differ from the live calculation.
      regionalIncome ??= regionalCaptures();
      const control = regionalIncome.get(id);
      assert.ok(control, id);
      for (const [field, line] of [
        ["state_income_tax", "state-income"],
        ["income_tax", "federal-income"],
      ]) {
        const expected = value(control, field);
        const live = home.result.tax.lines.find(l => l.id === line)?.amount;
        // The West and Midwest captures use continuous scales rather than filed
        // tables. CO high itemizers also differ in the remittance used for SALT.
        const coItemizer = state === "CO" && profile.endsWith("-high-itemizing") && field === "income_tax";
        const matches =
          live !== undefined &&
          (coItemizer ? live > expected + 10 && live < expected + 13 : strictlyWithin(live, expected, 3.01));
        if (value(statewide, field) !== expected || !matches) run.lineFailures.push(`default-${field}`);
      }
    }
    run.lineFailures.push(...worksheetLineFailures(home, sheet, defaultOracle, declaredFields, "default-"));
    const statewideWorksheet = filedWorksheet(home, sheet, defaultOracle, declaredFields, tolerance, "default-");
    if (statewideWorksheet) run.filedWorksheets = { ...run.filedWorksheets, statewide: statewideWorksheet };
  }
  if (state === "MI") {
    // The Midwest test also pins the signed residual to cents. Replay the original
    // sheet against the same raw return so a reviewed PE correction stays separate.
    const control = compare(oracle, originalWorksheet(id), sample);
    run.worksheetControls &&=
      worksheetTotalDifference(raw.worksheetTotals)?.toFixed(2) ===
      worksheetTotalDifference(control.worksheetTotals)?.toFixed(2);
  }
  if (evidence.supplement === "supplement.csv" && sample.input.county) {
    const home = sample.defaultResult;
    assert.ok(home && supplement && statewide && sample.input.county, id);
    const county = value(sheet, "default-county-income");
    const city = value(sheet, "default-city-income");
    const local = county + city;
    const split = state === "PA";
    const paid = split || sheet["default-local-payment"] ? value(sheet, "default-local-payment") : local;
    const statePaid = value(sheet, "default-state-payment");
    const payment = paid + statePaid;
    // Mirror oracle.py statewide_inputs. Reconstructing the split from the total
    // alone loses transfers between remittances, even with a fresh digest.
    const amounts = [county, city, paid, statePaid];
    const fee = split ? value(sheet, "default-lst") : occupationalLocalities.has(state) ? local : 0;
    if (split) amounts.push(fee);
    const units = (n: number) => Math.round(n * 10000);
    // A NY itemizer deducts the city tax of the preliminary return, which can differ from the final
    // charge (#1180). Nothing may move between it and the state payment, which the aligned view fixes.
    const alignedPayment = sample.input.incomeTaxPayment;
    const orPreliminary = state === "OR" && Boolean(sheet["default-local-payment"]);
    const validPreliminary =
      home.incomeTax.status === "complete" &&
      sample.input.localPayment === 0 &&
      alignedPayment !== null &&
      Math.abs(alignedPayment - statePaid) < 0.0001 &&
      Math.abs(home.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value - payment) < 0.0001;
    const validSplit = split
      ? Math.abs(units(local) - units(paid) - units(fee)) <= 1
      : state === "NY"
        ? validPreliminary
        : orPreliminary
          ? paid >= local
          : paid === Math.min(local, payment);
    assert.ok(amounts.every(n => n >= 0) && validSplit, `invalid payment split ${id}`);
    if (split || supplement.statewideDigest) {
      const payload = [sample.digest, ...amounts.map(n => n.toFixed(4))].join("|");
      assert.equal(
        supplement.statewideDigest,
        createHash("sha256").update(payload).digest("hex"),
        `stale statewide inputs ${id}`,
      );
    }
    // The oracle supplies both remittances and both gross charges as inputs.
    // Check the raw columns even where payments are capped or PE omits local tax.
    const matches = (row: Row, field: string, amount: number) => Math.abs(value(row, field) - amount) < 0.01;
    assert.ok(matches(supplement, "local_income_tax", paid), `${id} local payment`);
    assert.ok(matches(supplement, "state_withheld_income_tax", statePaid), `${id} state payment`);
    const checkCharges = (row: Row) => {
      assert.ok(
        matches(row, "local_income_tax_before_refundable_credits", split ? paid : local - fee) &&
          matches(row, "local_occupational_tax", fee),
        `${id} local charge`,
      );
    };
    checkCharges(supplement);
    const refund = value(sheet, "default-local-refund");
    let localPayment = state === "NY" ? paid : local;
    if (split) {
      // The aligned PA locality has no local tax. Its state payment (including any
      // deductible employee contribution) is unchanged on the statewide return.
      const statePayment = sample.input.incomeTaxPayment;
      assert.ok(
        sample.input.localPayment === 0 && statePayment !== null && Math.abs(statePayment - statePaid) < 0.0001,
        `${id} PA state payment`,
      );
      assert.ok(home.incomeTax.status === "complete", `missing default ${id}`);
      localPayment = home.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value - statePayment;
      assert.ok(Math.abs(localPayment - paid) < 0.0001, `${id} PA local payment`);
    } else if (state === "OR") {
      assert.ok(home.incomeTax.status === "complete", `missing default ${id}`);
      localPayment = home.incomeTax.value.preliminaryLocalPayment ?? NaN;
      assert.ok(Math.abs(localPayment - paid) < 0.0001, `${id} OR local payment`);
    }
    const input = { ...sample.input, county: null, localPayment, incomeTaxPayment: payment };
    const entry = { ...sample, input, result: home };
    const defaultSheet = {
      ...sheet,
      "county-income": sheet["default-county-income"],
      "city-income": sheet["default-city-income"],
    };
    const homeRaw = compare(supplement, defaultSheet, entry);
    const corrected = findings.some(f => f.view === "statewide");
    const homeRun = corrected ? compare(statewide, defaultSheet, entry) : homeRaw;
    // A full statewide capture binds both payments. Non-itemizers have
    // unchanged federal inputs even when local remittances differ.
    if (declaredFields.has("default-state-payment")) {
      // Changing remittances leaves worker taxes and the raw property
      // refunds intact. Reviewed replacements can differ by locality.
      for (const field of [
        "employee_social_security_tax",
        "employee_medicare_tax",
        "additional_medicare_tax",
        "employee_state_payroll_tax",
        "state_property_tax_refunds",
      ])
        if (value(supplement, field) !== value(oracle, field)) run.lineFailures.push(field);
      if (
        !federalMatches(home, homeRun) ||
        (supplement.taxable_income === oracle.taxable_income && supplement.income_tax !== oracle.income_tax)
      )
        run.lineFailures.push("default-income_tax");
      if (
        supplement.state_withheld_income_tax === oracle.state_withheld_income_tax &&
        supplement.state_income_tax !== oracle.state_income_tax
      )
        run.lineFailures.push("default-state_income_tax");
    }
    if (split) {
      if (corrected) checkCharges(statewide);
      // PE reports zero for Philadelphia. The raw difference must equal the
      // worksheet petition. The scored difference must always be below $0.0001.
      assert.equal(value(supplement, "household_refundable_local_tax_credits"), 0, `${id} PA raw refund`);
      assert.ok(Math.abs(homeRun.localRefund - (control ? refund : 0)) < 0.0001, `${id} PA local refund`);
    }
    run.rawStatewide = differences(homeRaw);
    run.statewide = differences(homeRun);
    assert.ok(
      home.incomeTax.status === "complete" && homeRun.complete && homeRun.handDelta !== undefined,
      `missing default ${id}`,
    );
    const { federal, elections, estimatedStateLocalIncomeTaxPaid } = home.incomeTax.value;
    assert.ok(Math.abs(estimatedStateLocalIncomeTaxPaid.value - payment) < 0.01, `statewide remittance ${id}`);
    assert.equal(
      value(supplement, "tax_unit_itemizes"),
      Number(elections.federal !== "standard"),
      `statewide election ${id}`,
    );
    // PE includes Schedule 1-A in either election. Check the split even when taxable income
    // floors at zero, and the combined deduction even when each error alone is within tolerance.
    const peDeductions = value(supplement, "taxable_income_deductions");
    const peSenior = value(supplement, "additional_senior_deduction");
    // Aligned captures predate the deduction columns. Standard deductions
    // and Schedule 1-A are independent of the local payment. An itemizer's
    // aligned deduction instead comes from that view's positive taxable base.
    const income = sample.result.incomeTax;
    assert.equal(income.status, "complete", id);
    const taxable = value(oracle, "taxable_income");
    const bothStandard = elections.federal === "standard" && income.value.elections.federal === "standard";
    assert.ok(bothStandard || taxable > 0, `${id} cannot infer aligned deduction at zero taxable income`);
    const alignedTotal = bothStandard ? peDeductions : value(oracle, "adjusted_gross_income") - taxable;
    if (declaredFields.has("default-state-payment")) {
      for (const [prefix, view, total] of [
        ["", income.value, alignedTotal],
        ["default-", home.incomeTax.value, peDeductions],
      ] as const) {
        const ordinary = total - peSenior;
        // Schedule 1-A and ordinary standard deductions are whole dollars.
        // PE reports float32 itemized amounts. For the aligned return two
        // rounded amounts enter the subtraction (see the DE/KY taxable check).
        const matches =
          view.elections.federal === "standard"
            ? view.federal.deduction === ordinary
            : strictlyWithin(view.federal.deduction, ordinary, prefix ? 0.01 : 0.04);
        if (!matches) run.lineFailures.push(`${prefix}ordinary-deduction`);
        if ((view.federal.additionalLines.enhancedSeniorDeduction ?? 0) !== peSenior)
          run.lineFailures.push(`${prefix}additional_senior_deduction`);
      }
    }
    // Both aligned and default signed totals must stand independently. A passing substitution
    // cannot cancel a material error in a raw statewide component.
    run.handComponents.push(
      ...homeRun.handComponents,
      ...deductionDifferences(sample.result, alignedTotal, peSenior, taxable),
      ...deductionDifferences(home, peDeductions, peSenior, value(supplement, "taxable_income")),
      value(statewide, "household_refundable_local_tax_credits") - refund,
    );
    if (elections.federal !== "standard")
      run.handComponents.push(federal.allowedSalt - value(supplement, "salt_deduction"));
    // The PE net and the substituted worksheet net must both pass. Positive refunds
    // lower expected tax, so replacing a PE refund adds (hand - PE) to app-minus-PE.
    let refundChange = refund - value(statewide, "household_refundable_local_tax_credits");
    if (state === "VT") {
      const creditChange = value(sheet, "default-vt-renter-credit") - value(statewide, "vt_renter_credit");
      run.handComponents.push(creditChange);
      refundChange += creditChange;
    }
    const net = homeRun.delta + homeRun.handDelta;
    const substituted = homeRun.worksheetTotals.length ? homeRun.worksheetTotals : [net];
    run.worksheetTotals.push(net, ...homeRun.worksheetTotals, ...substituted.map(delta => delta + refundChange));
  }
  return run;
}

function originalCapture(e: Evidence) {
  return (
    handStates.has(e.state) &&
    e.hand === "p736-hand" &&
    e.oracle === "p736-policyengine" &&
    e.supplement !== "supplement.csv" &&
    !e.facts.length &&
    !e.findings.length
  );
}

function requireReview(e: Evidence, digest: string) {
  if (originalCapture(e)) {
    originalHandBytes();
    return;
  }
  const pin = reviewedCaptures[e.state];
  assert.ok(pin && pin.digest === digest, `missing or stale independent capture review ${e.state}`);
  assert.match(
    pin.review,
    /^https:\/\/github\.com\/yuorme\/tax-visualizer\/(?:pull\/\d+#(?:issuecomment-|pullrequestreview-)|issues\/\d+#issuecomment-)\d+$/,
  );
}

export function evaluateState(
  evidence: Evidence,
  launch: PublicationProfilesFile,
  base: Captures,
  root = statesDir,
  data?: UsYearData,
  checkDigest = true,
  sourceRoot = sources,
) {
  const { state } = evidence;
  const states = selectStates([state]);
  const directory = path.join(root, state);
  const staged = withFacts(launch, evidence);
  const cases = [...launchCases(states, staged, data, true)];
  const keys = new Set(cases.map(({ input: r }) => [r.state, r.profile, r.tenure].join("/")));
  assert.equal(cases.length, 30, `${state} launch cases`);
  assert.equal(keys.size, 30, "duplicate launch key");
  const tables = selected(base, states);
  const required = new Set(
    cases.filter(c => c.input.county || state === "NM").map(({ input: r }) => [state, r.profile, r.tenure].join("/")),
  );
  assert.equal(!!evidence.supplement, !!required.size, `missing or orphan supplement ${state}`);
  if (evidence.supplement === "p736-west-policyengine") assert.ok(["CO", "NM", "OR"].includes(state));
  if (evidence.supplement === "p736-midwest-policyengine") assert.ok(["IN", "MO"].includes(state));
  const covered = new Set(evidence.coverage.flatMap(c => c.fields));
  const hash = createHash("sha256");
  const { digest, ...manifest } = evidence;
  hash.update(JSON.stringify(manifest));
  const extracts = new Map<string, Buffer>();
  for (const source of [
    ...evidence.coverage,
    ...evidence.probes.map(p => p.source),
    ...evidence.facts.map(f => f.source),
    ...evidence.findings.map(f => f.publisher),
  ]) {
    let bytes = extracts.get(source.file);
    if (!bytes) {
      const file = new URL(source.file, sourceRoot);
      const stat = fs.lstatSync(file);
      assert.ok(stat.isFile() && stat.size > 0, `expected nonempty regular file ${source.file}`);
      bytes = fs.readFileSync(file);
      extracts.set(source.file, bytes);
      hash.update(JSON.stringify([source.file, createHash("sha256").update(bytes).digest("hex")]));
    }
    // Legacy citations are descriptive. New worksheets must point to actual cached text.
    if (evidence.hand === "hand.csv")
      assert.ok(bytes.includes(source.line), `unknown locator in ${source.file}: ${source.line}`);
  }
  const worksheet = path.join(directory, "worksheet.py");
  if (fs.existsSync(worksheet)) {
    assert.equal(evidence.hand, "hand.csv", "orphan worksheet");
    hash.update(createHash("sha256").update(fs.readFileSync(worksheet)).digest("hex"));
  }
  for (const name of ["oracle", "hand", "supplement"] as const) {
    const ref = evidence[name];
    const rows = tables[name];
    if (ref?.endsWith(".csv")) {
      const changes = parseTable(fs.readFileSync(path.join(directory, ref), "utf8"));
      assert.ok(changes.size, `empty ${ref}`);
      // Existing hand/PE rows may be referenced unchanged. A new default return has its own schema.
      if (name === "supplement") rows.clear();
      for (const [id, row] of changes) {
        if (evidence.oracle === evidence.supplement && name !== "hand") {
          // One supplement may carry changed aligned lines as well as the full default return.
          const prefix = "aligned-";
          const subset = Object.entries(row).filter(
            ([field]) => keyFields.includes(field) || field.startsWith(prefix) === (name === "oracle"),
          );
          if (name === "oracle" && !row["aligned-digest"]) continue;
          rows.set(id, Object.fromEntries(subset.map(([k, v]) => [k.replace(/^aligned-/, ""), v])));
        } else rows.set(id, row);
        // A new oracle capture is for changed inputs only. Keep the original modeled result on an
        // unchanged digest, including any mismatch that still needs a reviewed line replacement.
        if (name === "oracle" && rows.get(id)?.digest === base.oracle.get(id)?.digest)
          assert.deepEqual(rows.get(id), base.oracle.get(id), `rewritten pinned result ${id}`);
      }
    }
    checkKeys(rows, name === "supplement" ? required : keys, name);
    for (const [id, row] of [...rows].sort()) {
      assert.equal(key(row), id);
      if (name !== "hand") {
        assert.match(row.digest, /^[a-f0-9]{64}$/);
        if (name === "supplement" && ref === "supplement.csv" && state !== "NM")
          assert.match(row.statewideDigest, /^[a-f0-9]{64}$/, `missing statewide input digest ${id}`);
        if (name === "oracle" || (ref === "supplement.csv" && state !== "NM")) {
          const template = base.oracle.values().next().value;
          assert.ok(template, "missing pinned schema");
          for (const field of Object.keys(template)) assert.ok(row[field], `${id} missing ${field}`);
        }
      }
      for (const [field, cell] of Object.entries(row)) {
        if (
          keyFields.includes(field) ||
          (name !== "hand" && field === "digest") ||
          (name === "supplement" && field === "statewideDigest")
        )
          continue;
        if (name === "hand" && cell === "") continue;
        assert.match(cell, /^-?\d+\.\d{4}$/, `${id} malformed ${field}`);
        if (name === "hand") assert.ok(covered.has(field), `${id} unsourced ${field}`);
      }
      hash.update(
        JSON.stringify(
          Object.entries(row)
            .filter(([, v]) => v !== "")
            .sort(),
        ),
      );
    }
  }
  const lines = new Set<string>();
  const replacements = new Set<string>();
  for (const f of evidence.findings) {
    const key = [f.id, f.view, f.line].join("/");
    assert.ok(keys.has(f.id) && !lines.has(key), `duplicate or unknown finding ${key}`);
    const cell = [f.id, f.view, f.replacement].join("/");
    assert.ok(!replacements.has(cell), `duplicate replacement ${cell}`);
    replacements.add(cell);
    lines.add(key);
  }
  const runs = cases.map(sample => scoreCase(sample, tables, evidence));
  for (const run of runs) {
    // Pin attribution to the exact raw observation as well as the captured inputs, regardless of cause.
    hash.update(
      JSON.stringify([
        run.id,
        differences(run),
        run.rawStatewide,
        run.rawRegional,
        run.gaps,
        run.handDifferences,
        run.worksheetTotals,
      ]),
    );
    if (
      run.rawRegional &&
      (Math.abs(run.rawRegional.stateTax) > tolerance || Math.abs(run.rawRegional.federal) > tolerance)
    )
      assert.ok(run.statewideAttribution, `missing attribution ${run.id} statewide`);
    for (const [view, raw] of [
      ["aligned", run],
      ["statewide", run.rawStatewide],
    ] as const)
      if (raw && !modeledAgreement(raw) && run.complete)
        assert.ok(
          evidence.findings.some(f => f.id === run.id && f.view === view),
          `missing attribution ${run.id} ${view}`,
        );
  }
  for (const probe of evidence.probes) {
    const i = runs.findIndex(r => r.id === probe.id);
    assert.ok(i >= 0, `unknown probe ${probe.id}`);
    const run = runs[i];
    const tax = cases[i].result.tax;
    assert.ok(
      tax.status === "complete" && run.handDelta !== undefined && run.comparable,
      `incomplete probe ${probe.id}`,
    );
    const expected = tax.netYearlyTax - run.comparable.delta - run.handDelta;
    assert.ok(Math.abs(probe.signedUSD - expected) < 0.01, `wrong signed probe ${probe.id}`);
  }
  const computed = hash.digest("hex");
  if (checkDigest) assert.equal(digest, computed, `stale evidence ${state}`);
  if (launch.acceptance.verifiedJurisdictions.some(code => code === `US-${state}`)) requireReview(evidence, computed);
  return { launch: staged, runs, tables, digest: computed };
}

// Unsubmitted states keep the original ledger. Declaration alone cannot create comparison evidence.
export function* activeComparisons(
  launch: PublicationProfilesFile,
  states?: ReadonlySet<string>,
  base = captures(),
  root = statesDir,
  data = loadYear(launch.year),
) {
  const remaining = new Set(
    jurisdictionSchema.options.map(code => code.slice(3)).filter(s => !states || states.has(s)),
  );
  for (const code of launch.acceptance.verifiedJurisdictions) {
    const state = code.slice(3);
    if (!remaining.delete(state)) continue;
    const result = evaluateState(readEvidence(state, root), launch, base, root, data);
    assert.deepEqual(result.launch.profiles, launch.profiles, `stale publication claims ${state}`);
    yield* result.runs;
  }
  if (remaining.size) {
    const tables = selected(base, remaining);
    yield* comparisons(tables.oracle, tables.hand, launchCases(remaining, launch, data), tables.supplement);
  }
}
