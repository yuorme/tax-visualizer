import type { Fields } from "../../../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { amount, CoverageError, number, positive, propertyBillCredit, rows } from "../../shared.ts";
import type { CreditComponentDefinition, PropertyBillReliefInput } from "../../types.ts";

type Claim = NonNullable<PropertyBillReliefInput["jurisdictionInputs"]["mnHomesteadRefundReceived"]>;

function specialRefund(bill: number, history: Claim["specialRefund"], params: Fields): number {
  if (!history) return 0;
  const improvement = Math.round(decimalProduct(bill, (history.improvementsAndExclusionsPercent ?? 0) / 100));
  const prior = history.adjustedPriorPropertyTax;
  const increase = bill - improvement - prior;
  const floor = Math.max(
    number(params, "special-increase-minimum", "USD/year"),
    Math.round(decimalProduct(prior, number(params, "special-increase-rate-exclusive", "fraction"))),
  );
  return Math.min(
    number(params, "special-maximum", "USD/year"),
    Math.round(decimalProduct(Math.max(0, increase - floor), number(params, "special-refund-share", "fraction"))),
  );
}

function tableIncomeMidpoint(params: Fields, income: number): number {
  const bounds = params["table-income-upper-bounds"];
  if (!Array.isArray(bounds)) throw new CoverageError("table-income-upper-bounds", "Missing M1PR income bands");
  let from = 0;
  for (const entry of bounds) {
    const below = number({ entry }, "entry", "USD/year");
    if (income < below) return (from + below) / 2;
    from = below;
  }
  throw new CoverageError("table-income-upper-bounds", "No M1PR income band for this household");
}

function regularRefund(line16: number, income: number, params: Fields): number {
  if (line16 <= 0 || income >= number(params, "income-maximum-exclusive", "USD/year")) return 0;
  const row = rows(params["worksheet-rows"], "worksheet-rows").find(
    row => income >= number(row, "from", "USD/year") && income < number(row, "through-exclusive", "USD/year"),
  );
  if (!row) throw new CoverageError("worksheet-rows", "Missing M1PR worksheet band");
  const threshold = number(row, "threshold", "fraction");
  let bill = line16;
  let contribution: number;
  if (line16 < number(params, "worksheet-property-tax-from", "USD/year")) {
    const width = positive(params, "table-tax-width", "USD/year");
    bill = (Math.floor(line16 / width) + 0.5) * width;
    contribution = decimalProduct(tableIncomeMidpoint(params, income), threshold);
  } else {
    contribution = Math.round(decimalProduct(income, threshold));
  }
  const excess = Math.max(0, decimalSum(bill, -contribution));
  return Math.min(
    number(row, "maximum", "USD/year"),
    Math.round(decimalProduct(excess, number(row, "refund-share", "fraction"))),
  );
}

const currentBillRefund = propertyBillCredit(120, ({ quantities, jurisdictionInputs }, { params }) => {
  const claim = jurisdictionInputs.mnHomesteadRefundReceived;
  if (!claim || quantities.tenure !== "owner" || jurisdictionInputs.propertyReliefAlreadyIncluded) return { amount: 0 };
  const bill = Math.round(amount(jurisdictionInputs.annualOwnerTax, "annualOwnerTax"));
  const special = specialRefund(bill, claim.specialRefund, params);
  if (claim.specialOnly) return { amount: special };
  const lotTax = Math.round(
    decimalProduct(claim.qualifyingLotRent ?? 0, number(params, "qualifying-lot-rent-share", "fraction")),
  );
  const regular = regularRefund(
    bill + lotTax - special,
    Math.max(0, Math.round(claim.priorYearHouseholdIncome)),
    params,
  );
  const increase = Math.round(decimalProduct(regular, number(params, "one-time-regular-increase", "fraction")));
  return { amount: special + regular + increase };
});

export const minnesotaHomesteadRefund: CreditComponentDefinition = {
  ...currentBillRefund,
  calculate(environment, program) {
    const current = currentBillRefund.calculate(environment, program);
    const prior = environment.input.jurisdictionInputs.mnPriorYearPropertyTaxRefund;
    return prior ? { ...current, amount: decimalSum(current.amount, prior.amountReceived) } : current;
  },
};
