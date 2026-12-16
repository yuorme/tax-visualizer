import { attainedAge, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs, WorkerWageBases } from "../../contracts/stages.ts";
import type { Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered, number } from "../federal/parameters.ts";
import {
  compareClaims,
  minnesotaClaims,
  neHomesteadAge,
  retirementBounds,
  smallBill,
  wisconsinClaims,
} from "../state/midwest-claims.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import type { ScoredElection } from "./elections.ts";

// A retiree reports the full cost for the household ledger. Only the portion
// left after the federal exclusion can enter either itemized medical expenses
// or Schedule I. Preserve the actual wages and payroll calculations.
export function neMedicalWorkers(scenario: UsScenario, workers: readonly WorkerWageBases[], facts: JurisdictionInputs) {
  return workers.map(worker => {
    const adult = scenario.filingUnit.adults.find(a => a.id === worker.workerId);
    const paid = worker.healthPremium;
    if (!adult?.neRetiredPublicSafety || worker.healthPremiumTreatment !== "after-tax" || paid.status !== "available")
      return worker;
    const eligible = adult.neEligibleHealthPremium ?? (facts.neAssumeQualifiedService ? paid.value : 0);
    return { ...worker, healthPremium: { ...paid, value: Math.min(paid.value, eligible) } };
  });
}

type Price = (inputs: JurisdictionInputs) => Covered<ScoredElection>;

// Compare whole returns, including the SALT payment in the preliminary pass. SB 16
// cannot be selected just by comparing the two Wisconsin taxable incomes.
export function priceMidwest(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  federal: FederalData,
  price: Price,
): Covered<ScoredElection> {
  const unit = scenario.filingUnit;
  const { adults } = unit;
  const { common, changes } = retirementBounds(unit, inputs, data.jurisdiction);
  if (data.jurisdiction === "US-KS") return compareClaims(common, changes, price, value => value.score);
  if (data.jurisdiction === "US-NE") {
    const bills = scenario.tenure === "owner" && neHomesteadAge(unit, data) ? smallBill(inputs, true) : [];
    changes.push(...bills);
    // A missing PTC payment would mask a second, independent Form 458 gap.
    // Test the no-payment case for that gap, without ever returning an assumed PTC.
    const missing =
      bills.length && inputs.nePtcQualifiedPaid?.status === "missing" ? inputs.nePtcQualifiedPaid : undefined;
    if (missing)
      common.nePtcQualifiedPaid = {
        status: "available",
        origin: "User-entered",
        estimated: false,
        value: 0,
        unit: "USD/year",
      };
    const comparison = compareClaims(common, changes, price, (value, facts) =>
      decimalSum(value.score, facts.annualOwnerTax.status === "available" ? facts.annualOwnerTax.value : 0),
    );
    if (missing && comparison.status === "complete")
      return { status: "incomplete", gaps: [{ path: "nePtcQualifiedPaid", reason: missing.reason }] };
    return comparison;
  }
  const mn = data.jurisdiction === "US-MN";
  const set = data.incomeTax.base;
  const rule =
    set.status === "available" &&
    set.programs.find(p => p.program === (mn ? "mn-resident-income-v2" : "wi-resident-income-v3"));
  if (!rule) return price(inputs);
  const ages = covered(() => ({
    restricted: mn ? Infinity : number(rule.params, "restricted-age", "years"),
  }));
  if (ages.status === "incomplete") return ages;
  const restricted = adults.some(a => attainedAge(a) >= ages.value.restricted && a.annualQualifyingPension);
  const select = (facts: JurisdictionInputs) => {
    const regular = price(facts);
    if (!restricted || regular.status === "incomplete") return regular;
    const elected = price({ ...facts, wiRestrictedRetirement: true });
    if (elected.status === "incomplete") return elected;
    return elected.value.score < regular.value.score ? elected : regular;
  };
  const owner = scenario.tenure === "owner";

  if (mn) changes.push(...minnesotaClaims(unit, owner, inputs));
  else {
    const wi = wisconsinClaims(unit, owner, data, inputs, federal);
    if (wi.status === "incomplete") return wi;
    changes.push(...wi.value);
  }
  if (owner) changes.push(...smallBill(inputs));
  return compareClaims(common, changes, select, (value, facts) =>
    decimalSum(value.score, facts.annualOwnerTax.status === "available" ? facts.annualOwnerTax.value : 0),
  );
}
