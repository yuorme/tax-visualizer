import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import michigan from "../../../tests/us/p812/mi-city-golden.json" with { type: "json" };
import type { launchCases } from "./cases.ts";
import type { Row } from "./compare.ts";
import homesteadParcels from "./homestead-parcels.json" with { type: "json" };
import { cellComparison, strictlyWithin, worksheetPrecision } from "./precision.ts";
import { localIncome } from "./scope.ts";
import { worksheetAwards } from "./worksheet-credits.ts";

type Case = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;
const chargeFields = {
  sales: "sales",
  property: "property",
  federal_gasoline: "federal-gasoline",
  state_gasoline: "state-gasoline",
  "county-income": "county-income",
  "city-income": "city-income",
};
const fica = {
  employee_social_security_tax: "federal-social-security",
  employee_medicare_tax: "federal-medicare",
  additional_medicare_tax: "federal-additional-medicare",
};
const exactCredits: Record<string, string[]> = {
  MA: [
    "ma-low-income",
    "ma-earned-income",
    "ma-child-family",
    "ma-conservation-land-donation",
    "ma-community-investment",
    "ma-residential-improvement-credits",
    "ma-senior-circuit-breaker",
  ],
  NC: ["nc-dependent-care-repealed", "nc-historic-home-rehabilitation-credit", "nc-ordinary-wage-credit-default"],
  RI: ["ri-elderly-disabled-property", "ri-residential-lead-credit"],
  SC: ["sc-capped-eitc", "sc-dependent-care", "sc-two-wage-earner"],
  WV: [
    "wv-family-tax-credit",
    "wv-dependent-care",
    "wv-nonfamily-adoption-credit",
    "wv-motor-vehicle-property-tax-credit",
    "wv-disabled-veteran-property-tax-credit",
    "wv-senior-citizens-property-tax-credit",
    "wv-homestead-excess-property-tax-credit",
  ],
};
const requiredReturns = new Set(["MA", "RI", "NC", "NJ", "SC", "VA", "WV"]);
const exactCharges = new Set(["MA", "RI", "OR", "VA", "WV"]);
const requiredPayroll: Record<string, string[]> = {
  MA: ["ma-pfml-family", "ma-pfml-medical"],
  RI: ["ri-tdi-tci", "ri-ui-worker-zero"],
  WV: ["wv-employee-program-default"],
};

function numeric(cell: string | undefined) {
  return cell?.trim() ? Number(cell) : NaN;
}

function taxAmount(line: TaxLine | undefined) {
  return !line || line.status === "missing" ? NaN : line.status === "inapplicable" ? 0 : line.amount;
}

// Apply these checks even when the worksheet has no separately filed state net.
// Keep the filed total and its existing method-specific bounds independent.
export function worksheetLineFailures(
  { input, result, defaultResult }: Case,
  sheet: Row,
  oracle: Row,
  declared: ReadonlySet<string>,
  prefix = "",
) {
  const { tax, incomeTax } = result;
  if (tax.status !== "complete" || incomeTax.status !== "complete") return ["incomplete"];
  const failures: string[] = [];
  const actual = (id: string) => {
    const lines = tax.lines.filter(l => l.id === id);
    return lines.length === 1 ? taxAmount(lines[0]) : NaN;
  };
  const id = [input.state, input.profile, input.tenure].join("/");
  const check = (field: string, amount: number, source = field) => {
    let expected = numeric(sheet[field]);
    const rule = worksheetPrecision(id, source, true);
    if (rule === "city-bound") {
      const city = michigan.launch[input.profile as keyof typeof michigan.launch].city;
      if (expected.toFixed(4) !== city.toFixed(4)) failures.push(field);
      expected = city;
    }
    if (!Number.isFinite(expected) || !cellComparison(rule, expected).matches(amount)) failures.push(field);
  };
  const supplied = (field: string) => declared.has(field) || !!sheet[field]?.trim();
  for (const [field, id] of Object.entries(chargeFields)) {
    const column = id.endsWith("-income") ? prefix + field : field;
    check(column, actual(id));
    // Regional worksheets without a second return price the same local charges twice.
    if (!defaultResult && id.endsWith("-income") && declared.has(`default-${field}`))
      check(`default-${field}`, actual(id), field);
  }
  for (const line of tax.lines)
    if (line.category === "employee-payroll" && line.jurisdiction !== "US" && supplied(line.id))
      check(line.id, actual(line.id));
  for (const [field, id] of Object.entries(fica)) {
    // PE reports float32 worker amounts. Its direct FICA bound is a strict cent.
    if (!strictlyWithin(actual(id), numeric(oracle[field]), 0.01)) failures.push(field);
    if (supplied(id)) check(id, actual(id));
  }
  if (supplied("fica"))
    check(
      "fica",
      Object.values(fica).reduce((n, id) => n + actual(id), 0),
    );
  if (supplied("federal-net")) check("federal-net", actual("federal-income"));
  const federal = supplied(`${prefix}federal-income`) ? `${prefix}federal-income` : "federal-income";
  // NJ cites the federal recovery rules but only PE prices its federal net.
  if ((input.state !== "NJ" && declared.has(federal)) || Object.hasOwn(sheet, federal))
    check(federal, actual("federal-income"));
  if (actual("federal-income") !== incomeTax.value.federal.netIncomeTax) failures.push("federal-income");
  if (prefix && actual("state-income") !== incomeTax.value.stateTaxes.reduce((n, t) => n + t.netIncomeTax, 0))
    failures.push("default-state-income");
  // NY prices the carried threshold separately. RI and VA compare distinct
  // return methods with their own bounds in filedWorksheet.
  const state = prefix + (declared.has(`${prefix}carried-income`) ? "carried-income" : "state-income");
  if (declared.has(state) && input.state !== "RI" && input.state !== "VA") check(state, actual("state-income"));
  const refund = `${prefix}local-refund`;
  if (supplied(refund))
    check(refund, -tax.lines.filter(l => l.category === "refundable-credit").reduce((n, l) => n + taxAmount(l), 0));
  const credits = incomeTax.value.stateTaxes.flatMap(t => [...t.nonrefundableCredits, ...t.refundableCredits]);
  const award = worksheetAwards(input, credits);
  for (const field of declared) {
    if (field.startsWith("default-")) continue;
    const amount = award(field);
    if (amount === undefined) continue;
    const column = prefix && declared.has(prefix + field) ? prefix + field : field;
    if (field === "ri-child-dependent-care" || field === "ri-earned-income") {
      // RI's draft credit estimates and filed return round differently.
      if (!strictlyWithin(amount, numeric(sheet[column]), 1)) failures.push(column);
    } else check(column, amount);
  }
  return failures;
}

// These worksheets price the net state return and individual worker charges. Retain the PE-backed
// ledger separately. Only federal tax/FICA and any local refund without a hand value come from PE here.
export function filedWorksheet(
  { input, result }: Case,
  sheet: Row,
  oracle: Row,
  declaredFields: ReadonlySet<string>,
  tolerance: number,
  prefix = "",
) {
  const { state, profile, seniorResidence, tenure } = input;
  const stateField = `${prefix}${state === "OR" ? "or-net" : "state-income"}`;
  if (
    state !== "OR" &&
    !Object.hasOwn(sheet, stateField) &&
    !declaredFields.has(stateField) &&
    (prefix || !requiredReturns.has(state))
  )
    return;
  const { tax, incomeTax } = result;
  if (tax.status !== "complete" || incomeTax.status !== "complete") return;

  const cell = (field: string) => numeric(sheet[field]);
  const pe = (field: string) => numeric(oracle[field]);
  const actual = (id: string) => taxAmount(tax.lines.find(line => line.id === id));
  const failures = new Set<string>();
  const check = (field: string, amount: number, limit = 0, inclusive = false) => {
    const expected = cell(field);
    const diff = Math.abs(amount - expected);
    const within = limit === 0 || inclusive ? diff <= limit : diff < limit;
    if (!within) failures.add(field);
    return expected;
  };
  const stateLimit = { MA: 0.01, RI: 2, NC: 0, SC: 0, VA: 2, OR: 0, WV: 0 }[state] ?? tolerance;
  const netState = check(stateField, actual("state-income"), stateLimit, state !== "MA" && state !== "RI");
  const chargeLimit = exactCharges.has(state) ? 0.01 : tolerance;
  const charges = Object.entries(chargeFields).map(([field, id]) => {
    const column = prefix && id.endsWith("-income") ? `${prefix}${field}` : field;
    return check(column, actual(id), chargeLimit, !exactCharges.has(state));
  });
  const payroll = tax.lines.filter(line => line.category === "employee-payroll" && line.jurisdiction !== "US");
  const payrollIds = new Set([...(requiredPayroll[state] ?? []), ...payroll.map(line => line.id)]);
  const premiums = [...payrollIds].map(id => check(id, actual(id), chargeLimit, !exactCharges.has(state)));
  const { stateTaxes, federal, estimatedStateLocalIncomeTaxPaid, stateReturn } = incomeTax.value;
  const refunds = stateTaxes.flatMap(tax => tax.refundableCredits);
  const offsets = stateTaxes.flatMap(tax => tax.nonrefundableCredits);
  const credits = [...refunds, ...offsets];
  const total = (awards: typeof credits) => awards.reduce((sum, c) => sum + c.amount, 0);
  const award = (id: string, awards = credits) => total(awards.filter(c => c.programId === id));
  const refundField = `${prefix}state-refund`;
  if (
    Object.hasOwn(sheet, refundField) ||
    declaredFields.has(refundField) ||
    (!prefix && ["MA", "RI", "NC", "SC", "WV"].includes(state))
  )
    check(refundField, total(refunds), state === "RI" ? 1 : 0);
  for (const id of exactCredits[state] ?? []) check(id, award(id));
  if (state === "WV") {
    check("review-sctc", award("wv-senior-citizens-property-tax-credit", refunds));
    check("review-heptc", award("wv-homestead-excess-property-tax-credit", refunds));
  }
  if (state === "MA") check("ma-ui-worker-zero", 0);
  if (state === "RI") {
    for (const id of ["ri-child-dependent-care", "ri-earned-income"]) check(id, award(id), 1);
    check("ri-municipal-credit", (tenure === "owner" && seniorResidence?.billCredit) || 0);
  }
  if (state === "NC") check("nc-circuit-breaker-deferred", 0);
  if (state === "SC") check("sc-other-credits", total(offsets.filter(c => !exactCredits.SC.includes(c.programId))));

  if (state === "NJ") {
    // The return combines Freeze and Stay. Check Freeze against the eligible launch
    // parcel's levy increase so offsetting errors cannot pass the aggregate check.
    const claims = seniorResidence?.njClaims;
    const freeze = tenure === "owner" && claims ? claims.tax2025 - claims.baseTax : 0;
    const payments = award("nj-senior-property-programs", refunds);
    check("nj-freeze", freeze);
    check("nj-stay", payments - freeze);
    check("nj-senior-property-programs", payments);
    check("nj-anchor-prior-year-proxy", award("nj-anchor-prior-year-proxy", refunds));
  }

  if (state === "NC" || state === "SC") {
    const levy = tenure === "owner" ? seniorResidence?.levies[0] : undefined;
    const gross = levy ? (homesteadParcels[state].grossAssessedValue * levy.mills) / 1000 : 0;
    const afterBaseExemption = levy ? (levy.taxableValue * levy.mills) / 1000 : 0;
    const exclusion = check(`${state.toLowerCase()}-homestead-tax-excluded`, gross - afterBaseExemption);
    const supplement =
      state === "SC" ? check("sc-homestead-supplement", (levy && seniorResidence?.priorEligibilityCredit) || 0) : 0;
    // The parcel charge in the signed total is already net of both worksheet amounts.
    if (levy) check("property", gross - exclusion - supplement, 0.01);
  }
  if (state === "OR") {
    const exemptionField = `${prefix}or-exemption`;
    const exemption = check(exemptionField, award("or-personal-exemption-credit", offsets));
    if (exemption !== total(offsets)) failures.add(exemptionField);
    check("or-eic", award("or-earned-income-credit", refunds));
    check("or-kids", award("or-kids-credit", refunds));
    check("or-wfhdc", award("or-working-family-dependent-care", refunds));
    check("or-federal-subtraction", stateReturn.bases[0]?.federalTaxSubtraction ?? NaN);
    const local = cell(`${prefix}county-income`) + cell(`${prefix}city-income`);
    check(`${prefix}state-payment`, estimatedStateLocalIncomeTaxPaid.value - local, 0.01);
  }
  if (state === "VA") {
    check("va-refundable-eitc", award("va-low-income-credit-election:refundable", refunds));
    check("va-low-income-credit", award("va-low-income-credit-election:nonrefundable", offsets));
    check("va-local-housing-refund", award("va-ordinary-housing-relief-default", offsets));
  }

  const localRefundField = `${prefix}local-refund`;
  const localRefund =
    Object.hasOwn(sheet, localRefundField) || declaredFields.has(localRefundField) || (state === "OR" && prefix)
      ? check(
          localRefundField,
          -tax.lines
            .filter(line => line.category === "refundable-credit")
            .reduce((sum, line) => sum + taxAmount(line), 0),
          state === "OR" ? 0 : tolerance,
          true,
        )
      : localIncome.has(state)
        ? pe("household_refundable_local_tax_credits")
        : 0;
  const federalField = `${prefix}federal-itemized-net`;
  const requiresFederal = state === "OR" && profile.endsWith("-high-itemizing");
  const federalIncome =
    requiresFederal || sheet[federalField]?.trim() ? check(federalField, federal.netIncomeTax, 0.01) : pe("income_tax");
  const expected = [federalIncome, ...Object.keys(fica).map(pe), netState, ...charges, ...premiums].reduce(
    (sum, amount) => sum + amount,
    -localRefund,
  );
  // State credits and parcel relief are already reflected in the net worksheet charges above.
  return { failures: [...failures], delta: tax.netYearlyTax - expected };
}
