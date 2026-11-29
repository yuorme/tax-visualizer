// Refundable credits for lower- and modest-income households.
import type { Federal, Province } from "../data/schema.ts";
import { carbonRebatesOf } from "./carbon.ts";
import { netOf } from "./payroll.ts";
import { reliefRule, usesSeniorOeptc } from "./property-relief.ts";
import { type Credit, type Person, workingIncomeOf } from "./types.ts";

export interface CreditInput {
  famNet: number;
  provincialFamNet?: number; // Quebec line 275 sum; omit only when famNet already represents both bases
  famEmp: number;
  couple: boolean;
  kids: number;
  ppl: Person[];
  federalNets?: number[]; // per-person federal net income after allocated childcare deductions, in ppl order
  propTax: number;
  rent: number; // rent is annual
}

type QcType = "single" | "couple" | "parent" | "coupleKids";
export const minimumRefundableCredit = 0.5;
const qcType = (couple: boolean, kids: number): QcType =>
  couple ? (kids ? "coupleKids" : "couple") : kids ? "parent" : "single";

export function creditsOf(fed: Federal, p: Province, f: CreditInput): Credit[] {
  const { famNet, couple, kids, ppl, propTax, rent } = f;
  const parent = !couple && kids > 0; // single parent
  const fam = couple || parent;
  const over = (t: number, inc = famNet) => Math.max(0, inc - t);
  const out: Credit[] = [];
  // Canada Groceries and Essentials Benefit (the GST/HST credit until July 2026; the year's data can name it)
  const gb = fed.groceriesBenefit;
  let g =
    gb.adult +
    (couple ? gb.spouseOrFirstChild : parent ? gb.spouseOrFirstChild : 0) +
    gb.child * (parent ? kids - 1 : kids);
  if (!couple)
    g += parent
      ? gb.singleSupplement.max
      : Math.min(gb.singleSupplement.max, gb.singleSupplement.rate * over(gb.singleSupplement.from));
  out.push([
    gb.name ?? "Canada Groceries and Essentials Benefit",
    Math.max(0, g - gb.phaseOut.rate * over(gb.phaseOut.from)),
  ]);
  // Canada Workers Benefit (basic amount; no disability supplement). Working income is wages plus net business
  // profit for phase-in, secondary earner exemption and Quebec's work premium; other income isn't working income,
  // though it counts in family net income, which the phase-outs use.
  const wb = fed.workersBenefit;
  const earnings = ppl.map(workingIncomeOf);
  const work = couple ? earnings[0] + earnings[1] : earnings[0];
  let exemption = 0;
  if (couple) {
    // Schedule 6, lines 12–14: select by WORKING income, then cap by that person's adjusted net income.
    // Modelled income needs no UCCB/RDSP/exempt-income adjustments, so line 12 is federal net income.
    const capped = (i: number) =>
      Math.min(wb.secondaryEarnerExemption, earnings[i], f.federalNets?.[i] ?? netOf(fed, p, ppl[i]));
    // Either spouse can claim the basic CWB. At equal earnings, elect the claimant whose spouse gives the
    // larger exemption (Schedule 6 line 14's equal-earnings branch); input order must not change the benefit.
    exemption =
      earnings[0] === earnings[1] ? Math.max(capped(0), capped(1)) : capped(earnings[0] < earnings[1] ? 0 : 1);
  }
  const adjNet = famNet - exemption;
  let cwb: number;
  if (p.system === "quebec") {
    const [rate, excl, top, base] = wb.quebec[qcType(couple, kids)];
    cwb = rate * Math.max(0, Math.min(work, top) - excl) - wb.quebec.phaseOutRate * over(base, adjNet);
  } else {
    const c = wb.regional[p.code] || wb.standard,
      i = fam ? 1 : 0;
    const phaseIn = typeof c.rate === "number" ? c.rate : c.rate[i];
    cwb = Math.min(c.max[i], phaseIn * Math.max(0, work - c.floor[i])) - c.phaseOut[i] * over(c.threshold[i], adjNet);
  }
  out.push(["Canada Workers Benefit", Math.max(0, cwb)]);
  const adultsN = couple ? 2 : 1;
  for (const cr of p.credits ?? []) {
    const name = cr.name ?? cr.program;
    switch (cr.program) {
      case "ontario-sales-tax-credit": {
        const q = cr.params,
          thr = fam ? q.thresholdFamily : q.thresholdSingle;
        out.push([name, Math.max(0, q.perPerson * (adultsN + kids) - q.rate * over(thr))]);
        break;
      }
      case "ontario-energy-property-tax-credit": {
        // A household on the senior schedule has that schedule (net of the OSHPTG overlap) from property-relief.ts
        // instead, so the ordinary and senior credits never both apply.
        const senior = reliefRule(p, "ontario-energy-property-tax-credit-senior-overlap");
        if (senior && usesSeniorOeptc(senior.params, ppl, couple, kids)) break;
        const q = cr.params,
          thr = fam ? q.thresholdFamily : q.thresholdSingle;
        const occ = propTax > 0 ? propTax : rent * q.rentShare;
        if (occ > 0) {
          const energy = Math.min(occ, q.energyMax),
            prop = Math.min(occ, Math.min(q.propertyRate * occ, q.propertyMax) + q.propertyBase);
          out.push([name, Math.max(0, energy + prop - q.rate * over(thr))]);
        }
        break;
      }
      case "quebec-solidarity-tax-credit": {
        // Revenu Québec solidarity calculation: family income is the spouses' line 275 sum.
        const q = cr.params;
        const qst = q.qstAdult + (couple ? q.qstSpouse : q.qstAlone),
          housing = (couple ? q.housingCouple : q.housingSingle) + q.child * kids;
        out.push([name, Math.max(0, qst + housing - q.rate * over(q.threshold, f.provincialFamNet ?? famNet))]);
        break;
      }
      case "quebec-work-premium": {
        // Schedule P Part C, lines 52–54: line 275 sum for reduction. Part A work income stays gross of the
        // worker deduction; do not use provincial net income for the phase-in or the federal CWB above.
        const q = cr.params;
        const [rate, excl, thr] = q[qcType(couple, kids)];
        out.push([
          name,
          Math.max(
            0,
            rate * Math.max(0, Math.min(work, thr) - excl) - q.phaseOutRate * over(thr, f.provincialFamNet ?? famNet),
          ),
        ]);
        break;
      }
      case "bc-renters-tax-credit": {
        const q = cr.params;
        if (rent > 0 && propTax === 0) out.push([name, Math.max(0, q.max - q.rate * over(q.threshold))]);
        break;
      }
      case "mb-affordability-credits": {
        // A year whose data declares the school-tax programs replaces this whole credit with them (property-relief.ts),
        // so the two never both apply (2026 data no longer carries this entry; the guard protects a stray one).
        if (p.propertyRelief?.some(r => r.program === "mb-homeowners-school-tax-credit")) break;
        const q = cr.params;
        if (propTax > 0) out.push([name, Math.min(q.homeownerMax, propTax)]);
        else if (rent > 0) out.push([cr.nameRenter, q.renter]);
        break;
      }
      case "mb-school-tax-credits-rent-share":
      case "mb-school-tax-credits": {
        // Historical relief replaces the whole EPTC/renter amount and retains the percentage rebate as its own line.
        if (
          p.propertyRelief?.some(
            r =>
              r.program === "mb-education-property-senior-occupancy" ||
              r.program === "mb-education-property-senior-school-tax",
          )
        )
          break;
        const q = cr.params;
        if (propTax > 0) {
          const schoolTax = propTax * q.schoolTaxShare;
          const rebate = schoolTax * q.schoolRebateRate;
          out.push([name, rebate + Math.min(q.educationCreditMax, schoolTax - rebate)]);
        } else if (rent > 0) {
          const rentShare = "renterShare" in q ? q.renterShare : 1;
          out.push([cr.nameRenter, Math.min(rent * rentShare, q.renterMax)]);
        }
        break;
      }
      case "sk-low-income-tax-credit": {
        const q = cr.params,
          n = Math.min(q.maxChildren, parent ? kids - 1 : kids);
        out.push([name, Math.max(0, q.adult + (fam ? q.spouse : 0) + q.child * n - q.rate * over(q.threshold))]);
        break;
      }
      case "nb-hst-credit": {
        const q = cr.params;
        out.push([
          name,
          Math.max(
            0,
            q.adult + (fam ? q.spouse : 0) + q.child * (parent ? kids - 1 : kids) - q.rate * over(q.threshold),
          ),
        ]);
        break;
      }
      case "ns-affordable-living-tax-credit": {
        const q = cr.params;
        out.push([name, Math.max(0, q.base + q.child * kids - q.rate * over(q.threshold))]);
        break;
      }
      case "pei-essentials-benefit": {
        const q = cr.params,
          top = fam ? q.family : q.single;
        out.push([name, Math.max(q.minimum, top - q.rate * over(q.threshold))]);
        break;
      }
      case "pei-sales-tax-credit": {
        // The spouse amount also goes to a single parent (for an eligible dependant)
        const q = cr.params;
        const top =
          q.individual +
          (fam ? q.spouseOrDependant : 0) +
          Math.min(q.supplementMax, q.supplementRate * over(q.supplementFrom));
        out.push([name, Math.max(0, top - q.rate * over(q.threshold))]);
        break;
      }
      case "nl-income-supplement": {
        const q = cr.params;
        const base =
          q.base + Math.min(q.extraMax, q.extraRate * over(q.extraFrom)) + (couple ? q.couple : 0) + q.child * kids;
        out.push([name, Math.max(0, base - q.rate * over(q.threshold))]);
        break;
      }
    }
  }
  out.push(...carbonRebatesOf(p, famNet, couple, kids));
  return out.filter(([, a]) => a >= minimumRefundableCredit);
}
