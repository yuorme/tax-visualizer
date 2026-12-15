import assert from "node:assert/strict";
import type { StateTaxBase } from "../../src/us/contracts/stages.ts";
import type { JurisdictionData } from "../../src/us/data/schema.ts";
import { amount, fields, rate, rows } from "./salt-return-method.ts";

/** Offsets for the dependent-free, full-year wage homeowners in the row-edge probes. */
export function incomeTaxCredits(
  data: JurisdictionData,
  base: StateTaxBase,
  property: number,
  mortgage: number,
): number {
  const { adjustedGrossIncome: agi, filingStatus: status } = base;
  return [data.incomeTax.credits, data.housingCredits].reduce((sum, set) => {
    if (set.status !== "available") return sum;
    return (
      sum +
      set.programs.reduce((credits, { program, params: p, filingStatuses }) => {
        if (!filingStatuses.includes(status)) return credits;
        switch (program) {
          case "ar-personal-tax-credit":
            return credits + amount(p["adult-credit"]);
          case "ca-exemption-credits-v2":
          case "ca-exemption-credits":
            return credits + amount(fields(p.personal)[status]);
          case "de-personal-credit-v1":
          case "id-food-credit":
          case "id-food-credit-v2":
          case "per-person-nonrefundable-credit":
            return credits + amount(p["per-person"]) * base.adultIds.length;
          case "ga-eligible-itemizer-v1":
            return base.election === "itemized" ? credits + amount(p["per-taxpayer"]) * base.adultIds.length : credits;
          case "nonrefundable-personal-dependent-credit":
            return credits + amount(fields(p["personal-credit"])[status]);
          case "property-tax-fraction-nonrefundable":
            return credits + Math.round(property * rate(p.rate));
          case "wi-itemized-deduction-credit": {
            // Form 1 Schedule 1. The wage-owner probe has mortgage interest as its only eligible expense.
            assert.ok(
              agi <= amount(fields(p["pease-agi-threshold"])[status]),
              "WI probe is below the Schedule I limit",
            );
            return credits + Math.round(Math.max(0, mortgage - base.deduction) * rate(p.rate));
          }
          case "wi-school-property-v2":
          case "wi-school-property-credit": {
            // Form 1 line 17b uses the printed owner table for the property tax paid.
            if (property === 0) return credits;
            const table = rows(p["owner-table"]);
            const band = table.find(row => amount(row.from) <= property && property < amount(row["through-exclusive"]));
            if (band) return credits + amount(band.amount);
            assert.ok(property >= amount(table.at(-1)?.["through-exclusive"]), "No WI school credit band");
            return credits + amount(p.maximum);
          }
          case "or-personal-exemption-credit":
            return agi <= amount(fields(p["agi-maximum"])[status]) ? credits + amount(p["per-person"]) : credits;
          case "ct-property-tax-credit": {
            const maximum = Math.min(property, amount(p["maximum-credit"]));
            const excess = Math.max(0, agi - amount(p["phaseout-single-start"]));
            const reduction = Math.ceil(excess / amount(p["phaseout-step"])) * rate(p["phaseout-per-step"]);
            return credits + Math.max(0, maximum - Math.round(maximum * reduction));
          }
          case "ut-taxpayer-credit-v2":
          case "ut-taxpayer-credit": {
            // TC-40 lines 14 and 17 are rounded separately. The preliminary Schedule A has only the
            // property bill and mortgage interest, with no state or local income tax carried to line 12.
            const initial = Math.round((property + mortgage) * rate(p["credit-rate"]));
            const excess = Math.max(0, base.taxableIncome - amount(fields(p["phaseout-start"])[status]));
            const reduction = Math.round(excess * rate(p["phaseout-rate"]));
            return credits + Math.max(0, initial - reduction);
          }
          default:
            return credits;
        }
      }, 0)
    );
  }, 0);
}
