// Both the oracle exporter and the comparison run publication's actual home scenario.
import { createHash } from "node:crypto";
import { type ResolvedInput, taxYearSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";

function amount(input: ResolvedInput) {
  return input.status === "available" ? input.value : input.status === "inapplicable" ? 0 : null;
}

export function* launchCases() {
  const year = taxYearSchema.value;
  const data = loadYear(year);
  const launch = loadProfiles(year);
  for (const column of data.jurisdictions) {
    const homeData = { ...data, jurisdictions: [column] };
    for (const profile of launch.profiles) {
      for (const tenure of profile.tenures) {
        const scenario = profileScenario(profile, tenure, column.jurisdiction);
        const {
          quantities: q,
          results: [result],
        } = calculateHousehold(scenario, homeData);
        if (q.workers.status !== "complete") throw new Error(JSON.stringify(q.workers.gaps));
        const input = {
          year,
          state: column.jurisdiction.slice(3),
          profile: profile.id,
          tenure,
          filingUnit: scenario.filingUnit,
          workers: q.workers.value.map(w => ({
            id: w.workerId,
            premium: amount(w.healthPremium),
            treatment: w.healthPremiumTreatment,
            traditional: amount(w.traditional401k),
            roth: amount(w.roth401k),
          })),
          property: amount(result.inputs.annualOwnerTax),
          rent: amount(result.inputs.annualQualifyingRent),
          rentBasis: q.rentBasis,
          homeValue: amount(q.homeValue),
          mortgageInterest: amount(q.annualMortgageInterest),
          charity: amount(q.annualCharitableGifts),
          medical: amount(q.annualUnreimbursedMedical),
          salesTax: amount(result.inputs.eligibleGeneralSalesTax),
          // Used only in a second diagnostic simulation to isolate Schedule A payment assumptions.
          // The acceptance simulation derives its own withholding independently.
          incomeTaxPayment:
            result.incomeTax.status === "complete"
              ? result.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value
              : null,
          spending: amount(q.annualTaxableSpending),
          miles: amount(q.annualMiles),
          litresPer100Km: amount(q.litresPer100Km),
        };
        const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
        yield { input, digest, result };
      }
    }
  }
}
