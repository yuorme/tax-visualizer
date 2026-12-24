// Both the oracle exporter and comparison use the launch household with the same locality and claim facts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { jurisdictionSchema, type ResolvedInput, taxYearSchema } from "../../../src/us/contracts/values.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { JurisdictionData } from "../../../src/us/data/schema.ts";
import { assumedSeniorResidence } from "../../../src/us/data/senior-residences.ts";
import { rows } from "../../../src/us/engine/federal/parameters.ts";
import { calculateWageBases } from "../../../src/us/engine/federal/wages.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";

function amount(input: ResolvedInput) {
  return input.status === "available" ? input.value : input.status === "inapplicable" ? 0 : null;
}

// Pick a shared residence/worksite for PE's local tax registry. The engine's defaults are
// population-weighted statewide proxies. The hand comparison still has to cover those defaults.
type Locality = { county: string; overrides: Omit<NonNullable<UsScenario["homeOverrides"]>, "year" | "home"> };
const noWageTax = { countyEffectivePercentOfGross: 0, cityEffectivePercentOfGross: 0 };
const geography: Partial<Record<string, Locality>> = {
  CO: { county: "ADAMS_COUNTY_CO", overrides: noWageTax }, // Outside the taxing cities.
  DE: { county: "KENT_COUNTY_DE", overrides: noWageTax },
  IN: { county: "ADAMS_COUNTY_IN", overrides: { inCountyFips: "001", cityEffectivePercentOfGross: 0 } },
  KY: { county: "ANDERSON_COUNTY_KY", overrides: noWageTax }, // Lawrenceburg.
  MD: { county: "ALLEGANY_COUNTY_MD", overrides: { marylandLocality: "allegany" } },
  MO: { county: "JACKSON_COUNTY_MO", overrides: noWageTax }, // Kansas City.
  NY: { county: "ALBANY_COUNTY_NY", overrides: noWageTax },
  OR: { county: "BAKER_COUNTY_OR", overrides: noWageTax },
  PA: { county: "SUSQUEHANNA_COUNTY_PA", overrides: noWageTax }, // Apolacon Township, PSD 580401.
  VT: { county: "ADDISON_COUNTY_VT", overrides: {} },
};

// The public Vermont model averages county awards. Run its same formula with the residence distribution
// concentrated in Addison, retaining the published rents, limits, claim year and county population.
function comparisonColumn(column: JurisdictionData) {
  if (column.jurisdiction !== "US-VT") return column;
  const copy = structuredClone(column);
  const housing = copy.housingCredits;
  assert.equal(housing.status, "available");
  const program = housing.programs.find(p => p.id === "vt-renter-credit");
  assert.ok(program);
  const county = rows(program.params["county-schedule"], "county-schedule").find(c => c.county === "Addison");
  assert.ok(county);
  program.params["county-schedule"] = [{ fields: county }];
  program.params["population-total"] = county.residents;
  return copy;
}

export function selectStates(names: string[]) {
  const states = new Set(names);
  assert.equal(states.size, names.length, "duplicate state");
  for (const state of states) jurisdictionSchema.parse(`US-${state}`);
  return states;
}

// Retain the original unsupported household as a regression control after a reviewed claim is activated.
export function controlProfiles() {
  const launch = loadProfiles(taxYearSchema.value);
  const okZeros = ["single-eitc", "hoh-one-child", "hoh-eitc-two-children", "hoh-child-care", "mfj-eitc-two-children"];
  for (const p of launch.profiles) {
    delete p.caseFacts;
    // #1023 and #913 pinned these ten controls with zero receipts. Preserve that history
    // independently of any later Oklahoma claims staged for publication.
    if (okZeros.includes(p.id))
      p.caseFacts = p.tenures.map(tenure => ({
        jurisdiction: "US-OK",
        tenure,
        filingUnit: { okEitcReceived: { federal: 0, oklahoma: 0 } },
      }));
  }
  launch.acceptance.verifiedJurisdictions = [];
  return launch;
}

export function* launchCases(
  states?: ReadonlySet<string>,
  launch = loadProfiles(taxYearSchema.value),
  data = loadYear(taxYearSchema.value),
  staged = false,
) {
  const year = taxYearSchema.value;
  assert.equal(launch.year, year);
  assert.equal(data.year, year);
  for (const column of data.jurisdictions) {
    const state = column.jurisdiction.slice(3);
    if (states && !states.has(state)) continue;
    const homeData = { ...data, jurisdictions: [comparisonColumn(column)] };
    const locality = geography[state];
    for (const profile of launch.profiles) {
      for (const tenure of profile.tenures) {
        const scenario = profileScenario(profile, tenure, column.jurisdiction, column.jurisdiction, data.nhDp8Towns);
        // Publication uses the original column and profile, including Vermont's full county distribution.
        const defaultResult = locality
          ? calculateHousehold(scenario, { ...data, jurisdictions: [column] }).results[0]
          : undefined;
        if (locality)
          scenario.homeOverrides = { ...scenario.homeOverrides, home: scenario.home, year, ...locality.overrides };
        if (state === "MO" && scenario.homeOverrides) {
          // Kansas City's 1% applies to Box 1 wages. The engine accepts an effective rate on gross.
          const wages = calculateWageBases(scenario, data.federal);
          assert.equal(wages.status, "complete");
          const gross = wages.value.reduce((n, w) => n + w.grossAnnualWages, 0);
          const taxable = wages.value.reduce((n, w) => n + w.federalIncomeWages, 0);
          scenario.homeOverrides.cityEffectivePercentOfGross = gross ? taxable / gross : 0;
        }
        const {
          quantities: q,
          results: [result],
        } = calculateHousehold(scenario, homeData, {
          // The original Form 7203 controls recorded no income-tax payment.
          // Staged and live comparisons always use today's household resolution.
          requireExplicitAnswers:
            state === "NE" && !staged && !launch.acceptance.verifiedJurisdictions.includes("US-NE"),
        });
        if (q.workers.status !== "complete") throw new Error(JSON.stringify(q.workers.gaps));
        const residence = assumedSeniorResidence(scenario, column.jurisdiction);
        const caseFacts = profile.caseFacts?.find(
          f => !f.edit && f.tenure === tenure && f.jurisdiction === column.jurisdiction,
        );
        // The original control capture included the WV service fee in local withholding.
        // Bind its separate payment to the input digest for staged and activated returns.
        const splitFee = state === "WV" && (staged || launch.acceptance.verifiedJurisdictions.includes("US-WV"));
        const fee = splitFee ? result.tax.lines.find(l => l.id === "city-income")?.amount : undefined;
        const input = {
          ...(caseFacts && { caseFacts }),
          ...(residence && { seniorResidence: residence }),
          year,
          state,
          county: locality?.county ?? null,
          // The launch profiles have no separate MI heating claim or MN/ND prior-period receipt.
          heatingClaim: !!scenario.homeOverrides?.miHomeHeating,
          homesteadReceipt: !!scenario.homeOverrides?.mnHomesteadRefundReceived,
          renterRefundClaim: scenario.homeOverrides?.ndPropertyRelief?.tenure === "renter",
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
          // Payment inputs are distinct from the liabilities calculated by PE. Itemized returns can
          // also include state-plan payments on line 5a. Keep local remittances separate for state addbacks.
          localPayment: result.tax.lines
            .filter(l => l.category === "local-income" && !(splitFee && l.id === "city-income"))
            .reduce((n, l) => n + (l.amount ?? 0), 0),
          ...(fee && { municipalServiceFee: fee }),
          incomeTaxPayment:
            result.incomeTax.status === "complete"
              ? result.incomeTax.value.estimatedStateLocalIncomeTaxPaid.value
              : null,
          spending: amount(q.annualTaxableSpending),
          miles: amount(q.annualMiles),
          litresPer100Km: amount(q.litresPer100Km),
        };
        const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
        yield { input, digest, result, defaultTax: defaultResult?.tax, defaultResult };
      }
    }
  }
}
