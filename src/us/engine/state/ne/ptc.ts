import { type Datum, datumSchema, derivedEvidence, type ResolvedInput } from "../../../contracts/values.ts";
import type { ProgramSet } from "../../../data/schema.ts";
import { CoverageError, number } from "../../federal/parameters.ts";
import { decimalProduct, decimalSum } from "../../wage-arithmetic.ts";
import type { CreditComponentDefinition } from "../credits/types.ts";
import { roundProduct, roundShare } from "../federal-deduction/rounding.ts";

export const unknownPtcPayment = {
  status: "missing",
  unit: "USD/year",
  reason:
    "Enter Form PTC line 2a for all parcels and property tax years paid during the calendar year. Other parcels can qualify even with a zero current-home bill (https://github.com/yuorme/tax-visualizer/issues/736).",
} as const;

const fraction = datumSchema("fraction");
export function neLaunchPtcPayment(valuation: Datum<"USD">, housing: ProgramSet): ResolvedInput<"USD/year"> {
  const program =
    housing.status === "available" ? housing.programs.find(p => p.program === "ne-form-ptc-v1") : undefined;
  const college = fraction.safeParse(program?.params["launch-college-levy"]).data;
  const total = fraction.safeParse(program?.params["launch-total-levy"]).data;
  const billCredit = fraction.safeParse(program?.params["launch-nonagland-credit-rate"]).data;
  const assumption = program?.params["launch-parcel-assumption"];
  if (
    valuation.status !== "available" ||
    college?.status !== "available" ||
    total?.status !== "available" ||
    billCredit?.status !== "available" ||
    !total.value ||
    typeof assumption !== "string"
  )
    return {
      status: "missing",
      unit: "USD/year",
      reason: "Missing Nebraska Form PTC launch parcel evidence (https://github.com/yuorme/tax-visualizer/issues/736)",
    };
  // Allocate the general real property credit across taxing units. School relief is confined to school levies.
  const gross = decimalProduct(valuation.value, college.value);
  const netRate = Math.max(0, decimalSum(total.value, -billCredit.value));
  return {
    status: "available",
    origin: "Default",
    unit: "USD/year",
    value: roundShare(gross, netRate, total.value),
    evidence: derivedEvidence(
      [valuation, college, total, billCredit],
      `${assumption} Assumed valuation: $${valuation.value.toLocaleString("en-US")}.`,
    ),
  };
}

export const neFormPtc: CreditComponentDefinition = {
  order: 120,
  scope: "filing-unit",
  calculate: ({ input }, { params }) => {
    // A payment from closing escrow can reach the treasurer after the seller starts renting.
    if (input.quantities.tenure !== "owner" && !input.jurisdictionInputs.nePtcQualifiedPaid) return { amount: 0 };
    const paid = input.jurisdictionInputs.nePtcQualifiedPaid ?? unknownPtcPayment;
    if (paid.status !== "available") throw new CoverageError("nePtcQualifiedPaid", paid.reason);
    return {
      amount: roundProduct(paid.value, number(params, "rate", "fraction")),
      evidence: "evidence" in paid ? [paid.evidence] : [],
    };
  },
};
