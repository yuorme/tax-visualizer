import materiality from "../../../../../data/us/materiality.json" with { type: "json" };
import { datumSchema, type ResolvedInput } from "../../../contracts/values.ts";
import type { ProgramSet } from "../../../data/schema.ts";
import { CoverageError, number } from "../../federal/parameters.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";
import { roundProduct, roundShare } from "../federal-deduction/rounding.ts";

const paymentGap =
  "Enter the qualifying community college property tax paid in the calendar year (Form PTC line 2a, https://github.com/yuorme/tax-visualizer/issues/736)";
const dollars = datumSchema("USD/year");

export function unknownPtcPayment(bill: ResolvedInput<"USD/year">, year: number): ResolvedInput<"USD/year"> {
  if (
    bill.status === "available" &&
    bill.origin === "User-entered" &&
    Math.round(bill.value) <= materiality.annualTaxUsd
  )
    return {
      status: "available",
      unit: "USD/year",
      origin: "Default",
      value: 0,
      evidence: {
        sources: ["p4-mw-ne-ptc"],
        vintage: String(year),
        basis: "derived",
        estimated: true,
        derivation:
          "Assume zero qualifying payment when even the entire entered property bill rounds within the annual materiality limit.",
      },
    };
  return { status: "missing", unit: "USD/year", reason: paymentGap };
}

export function neLaunchPtcPayment(bill: ResolvedInput<"USD/year">, housing: ProgramSet): ResolvedInput<"USD/year"> {
  if (bill.status !== "available") return bill;
  const program =
    housing.status === "available" ? housing.programs.find(p => p.program === "ne-form-ptc-v1") : undefined;
  const eligible = dollars.safeParse(program?.params["example-qualifying-payment"]).data;
  const total = dollars.safeParse(program?.params["example-total-payment"]).data;
  if (eligible?.status !== "available" || total?.status !== "available" || !total.value)
    return { status: "missing", unit: "USD/year", reason: "Missing Nebraska Form PTC launch parcel evidence (#736)" };
  return {
    status: "available",
    origin: "Default",
    unit: "USD/year",
    value: roundShare(bill.value, eligible.value, total.value),
    evidence: eligible.evidence,
  };
}

export const neFormPtc: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    if (input.quantities.tenure !== "owner") return { amount: 0 };
    const paid =
      input.jurisdictionInputs.nePtcQualifiedPaid ??
      unknownPtcPayment(input.jurisdictionInputs.annualOwnerTax, input.data.year);
    if (paid.status !== "available") throw new CoverageError("nePtcQualifiedPaid", paid.reason);
    return {
      amount: roundProduct(paid.value, number(params, "rate", "fraction")),
      evidence: "evidence" in paid ? [paid.evidence] : [],
    };
  },
};
