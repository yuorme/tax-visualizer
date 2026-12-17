import type { TaxLine } from "../../../src/us/contracts/stages.ts";
import type { launchCases } from "./cases.ts";
import type { Row } from "./compare.ts";
import { localIncome } from "./scope.ts";

type Case = ReturnType<typeof launchCases> extends Iterable<infer T> ? T : never;
const chargeFields = {
  sales: "sales",
  property: "property",
  federal_gasoline: "federal-gasoline",
  state_gasoline: "state-gasoline",
  "county-income": "county-income",
  "city-income": "city-income",
};
const ficaFields = ["employee_social_security_tax", "employee_medicare_tax", "additional_medicare_tax"];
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
  RI: ["ri-elderly-disabled-property", "ri-residential-lead-credit"],
  SC: ["sc-capped-eitc", "sc-dependent-care", "sc-two-wage-earner"],
};
const requiredReturns = new Set(["MA", "RI", "NC", "SC", "VA"]);
const exactCharges = new Set(["MA", "RI", "OR"]);
const requiredPayroll: Record<string, string[]> = {
  MA: ["ma-pfml-family", "ma-pfml-medical"],
  RI: ["ri-tdi-tci", "ri-ui-worker-zero"],
};

function numeric(cell: string | undefined) {
  return cell?.trim() ? Number(cell) : NaN;
}

function taxAmount(line: TaxLine | undefined) {
  return !line || line.status === "missing" ? NaN : line.status === "inapplicable" ? 0 : line.amount;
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
  const { state, seniorResidence, tenure } = input;
  const stateField = `${prefix}${state === "OR" ? "or-net" : "state-income"}`;
  if (!Object.hasOwn(sheet, stateField) && !declaredFields.has(stateField) && (prefix || !requiredReturns.has(state)))
    return;
  const { tax, incomeTax } = result;
  if (tax.status !== "complete" || incomeTax.status !== "complete") return;

  const cell = (field: string) => numeric(sheet[field]);
  const pe = (field: string) => numeric(oracle[field]);
  const actual = (id: string) => taxAmount(tax.lines.find(line => line.id === id));
  const failures: string[] = [];
  const check = (field: string, amount: number, limit = 0, inclusive = false) => {
    const expected = cell(field);
    const diff = Math.abs(amount - expected);
    const within = limit === 0 || inclusive ? diff <= limit : diff < limit;
    if (!within) failures.push(field);
    return expected;
  };
  const stateLimit = { MA: 0.01, RI: 2, NC: 0, SC: 0, VA: 2, OR: 0 }[state] ?? tolerance;
  const netState = check(stateField, actual("state-income"), stateLimit, state !== "MA" && state !== "RI");
  const chargeLimit = exactCharges.has(state) ? 0.01 : tolerance;
  const charges = Object.entries(chargeFields).map(([field, id]) => {
    const column = prefix && id.endsWith("-income") ? `${prefix}${field}` : field;
    return check(column, actual(id), chargeLimit, !exactCharges.has(state));
  });
  const payroll = tax.lines.filter(line => line.category === "employee-payroll" && line.jurisdiction !== "US");
  const payrollIds = new Set([...(requiredPayroll[state] ?? []), ...payroll.map(line => line.id)]);
  const premiums = [...payrollIds].map(id => check(id, actual(id), chargeLimit, !exactCharges.has(state)));
  const { stateTaxes, federal } = incomeTax.value;
  const refunds = stateTaxes.flatMap(tax => tax.refundableCredits);
  const credits = [...refunds, ...stateTaxes.flatMap(tax => tax.nonrefundableCredits)];
  const award = (id: string) => credits.filter(c => c.programId === id).reduce((sum, c) => sum + c.amount, 0);
  const refundField = `${prefix}state-refund`;
  if (
    Object.hasOwn(sheet, refundField) ||
    declaredFields.has(refundField) ||
    (!prefix && ["MA", "RI", "NC", "SC"].includes(state))
  )
    check(
      refundField,
      refunds.reduce((sum, c) => sum + c.amount, 0),
      state === "RI" ? 1 : 0,
    );
  for (const id of exactCredits[state] ?? []) check(id, award(id));
  if (state === "MA") check("ma-ui-worker-zero", 0);
  if (state === "RI") {
    for (const id of ["ri-child-dependent-care", "ri-earned-income"]) check(id, award(id), 1);
    check("ri-municipal-credit", (tenure === "owner" && seniorResidence?.billCredit) || 0);
  }
  if (state === "NC") check("nc-circuit-breaker-deferred", 0);
  if (state === "SC")
    check("sc-homestead-supplement", (tenure === "owner" && seniorResidence?.priorEligibilityCredit) || 0);

  const localRefundField = `${prefix}local-refund`;
  const localRefund =
    Object.hasOwn(sheet, localRefundField) || declaredFields.has(localRefundField)
      ? check(
          localRefundField,
          -tax.lines
            .filter(line => line.category === "refundable-credit")
            .reduce((sum, line) => sum + taxAmount(line), 0),
          tolerance,
          true,
        )
      : localIncome.has(state)
        ? pe("household_refundable_local_tax_credits")
        : 0;
  const federalField = `${prefix}federal-itemized-net`;
  const federalIncome = sheet[federalField]?.trim()
    ? check(federalField, federal.netIncomeTax, 0.01)
    : pe("income_tax");
  const expected = [federalIncome, ...ficaFields.map(pe), netState, ...charges, ...premiums].reduce(
    (sum, amount) => sum + amount,
    -localRefund,
  );
  // State credits and parcel relief are already reflected in the net worksheet charges above.
  return { failures, delta: tax.netYearlyTax - expected };
}
