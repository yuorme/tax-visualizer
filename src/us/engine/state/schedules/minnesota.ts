import { fields, number, type Program, rate, resolvedAmount, round, ScheduleGap } from "./parameters.ts";
import type { ScheduleInput } from "./worksheets.ts";

/** M1MT lines 1–29 for the ordinary wage return. */
export function minnesotaMinimumTax(
  input: ScheduleInput,
  params: Program["params"],
  federalAgi: number,
  regular: number,
) {
  const { base, quantities } = input;
  const agi = round(federalAgi);
  // Line 18 carries M1M 13–14, 19, 27 and 31 but excludes the M1R subtraction.
  const retirement = base.returnLines.mnRetirement ?? 0;
  const elderly = base.returnLines.mnElderly ?? 0;
  if (base.additions !== 0 || (base.election === "itemized" && base.subtractions !== retirement + elderly))
    throw new ScheduleGap("Unidentified Minnesota AMT adjustments");
  let deductions = round(base.subtractions - elderly);
  if (base.election === "itemized") {
    const premiums = input.workers.reduce(
      (sum, w) =>
        sum + (w.healthPremiumTreatment === "after-tax" ? resolvedAmount(w.healthPremium, "healthPremium") : 0),
      0,
    );
    const medical = round(resolvedAmount(quantities.annualUnreimbursedMedical, "annualUnreimbursedMedical") + premiums);
    const gifts = Math.min(
      round(resolvedAmount(quantities.annualCharitableGifts, "annualCharitableGifts")),
      round(agi * rate(params["charity-ceiling-rate"])),
    );
    deductions =
      retirement +
      Math.max(0, medical - round(agi * rate(params["medical-floor-rate"]))) +
      Math.max(0, gifts - round(agi * rate(params["charity-floor-rate"])));
  } else if (base.election !== "standard") {
    throw new ScheduleGap("Minnesota AMT requires the elected standard or itemized deduction");
  }
  const income = agi - deductions;
  const excess = Math.max(0, income - number(fields(params["phaseout-start"])[base.filingStatus]));
  const exemption = Math.max(
    0,
    number(fields(params.exemption)[base.filingStatus]) - round(excess * rate(params["phaseout-rate"])),
  );
  // The exported tentative liability is normalized to zero when raw M1MT line 27 is negative.
  const tentative = round(Math.max(0, income - exemption) * rate(params.rate));
  return { income, exemption, tentative, additional: Math.max(0, tentative - round(regular)) };
}
