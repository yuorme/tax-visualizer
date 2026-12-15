import { attainedAge, type UsScenario } from "../../contracts/household.ts";
import type { JurisdictionInputs } from "../../contracts/stages.ts";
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
  const { common, changes } = retirementBounds(unit, inputs, data.jurisdiction);
  if (data.jurisdiction === "US-KS") return compareClaims(common, changes, price, value => value.score);
  if (data.jurisdiction === "US-NE") {
    if (scenario.tenure === "owner" && neHomesteadAge(unit, data)) changes.push(...smallBill(inputs));
    return compareClaims(common, changes, price, (value, facts) =>
      decimalSum(value.score, facts.annualOwnerTax.status === "available" ? facts.annualOwnerTax.value : 0),
    );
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
