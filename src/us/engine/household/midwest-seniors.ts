import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { attainedAge, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
import type { Covered } from "../../contracts/values.ts";
import type { FederalData, JurisdictionData } from "../../data/schema.ts";
import { covered, number } from "../federal/parameters.ts";
import { benefitStatements } from "../federal/seniors.ts";
import { compareClaims, variation, wisconsinClaims } from "../state/midwest-claims.ts";
import { decimalSum } from "../wage-arithmetic.ts";
import type { ScoredElection } from "./elections.ts";

type Price = (inputs: JurisdictionInputs) => Covered<ScoredElection>;

// Compare whole returns, including the SALT payment in the preliminary pass. SB 16
// cannot be selected just by comparing the two Wisconsin taxable incomes.
export function priceMidwest(
  scenario: UsScenario,
  data: JurisdictionData,
  inputs: JurisdictionInputs,
  federal: FederalData,
  price: Price,
) {
  const unit = scenario.filingUnit;
  const { adults } = unit;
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
  const changes: ReturnType<typeof variation>[] = [];
  let common = inputs;
  if (!inputs.ordinaryPrivatePension) {
    for (const a of adults) {
      if (!a.annualQualifyingPension || (mn ? a.mnPension : a.wiPension)) continue;
      common = { ...common, midwestPensions: { ...common.midwestPensions, [a.id]: "ordinary" } };
      const kinds = mn ? (["military", "railroad", "public"] as const) : (["military"] as const);
      changes.push({
        gap: { path: "annualQualifyingPension", reason: "Classify each pension for this state on Retirement (#696)" },
        apply: kinds.map(kind => facts => ({ ...facts, midwestPensions: { ...facts.midwestPensions, [a.id]: kind } })),
      });
    }
  }
  if (mn && benefitStatements(unit).some(b => b.nontaxable === undefined)) {
    common = { ...common, mnMaximumBox5: false, mnMarriageBound: "minimum" };
    const reason = "Enter nontaxable benefits for the Minnesota retirement and marriage worksheets (#696)";
    changes.push(variation("nontaxable", reason, { mnMaximumBox5: true }));
    if (adults.length === 2 && adults.every(a => a.socialSecurityBenefits?.gross))
      changes.push(variation("nontaxable", reason, { mnMarriageBound: "maximum" }));
  }
  if (!mn) {
    const wi = wisconsinClaims(unit, owner, data, inputs, federal);
    if (wi.status === "incomplete") return wi;
    common = { ...common, wiClaimBound: true };
    changes.push(...wi.value);
  }
  const bill = inputs.annualOwnerTax;
  // The ledger adds the assessment outside the election. Evaluate the deduction
  // and credits on the matching net bill before adding that charge back.
  if (
    owner &&
    scenario.home === data.jurisdiction &&
    scenario.homeOverrides?.propertyReliefAlreadyIncluded === false &&
    inputs.propertyReliefAlreadyIncluded &&
    bill.status === "available" &&
    bill.value > 0 &&
    bill.value <= materiality.annualTaxUsd
  )
    changes.push(
      variation("annualPropertyBill", "Enter the property bill after relief under Home (#794)", {
        annualOwnerTax: { ...bill, value: 0 },
      }),
    );
  return compareClaims(common, changes, select, (value, facts) =>
    decimalSum(value.score, facts.annualOwnerTax.status === "available" ? facts.annualOwnerTax.value : 0),
  );
}
