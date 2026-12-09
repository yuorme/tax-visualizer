import type { PublicationProfile } from "../data/schema.ts";

/**
 * Scenario fields the launch profiles enter, as paths such as filingUnit.adults.socialSecurityBenefits. Only the
 * fields of the filing unit, each adult, each dependent, each care record and the household entries are listed;
 * the contents of a field (such as a benefit statement's gross amount) belong to that field.
 */
export function launchInputPaths(profiles: readonly PublicationProfile[]): string[] {
  const paths = new Set<string>();
  const fields = (prefix: string, value: object) => {
    for (const key of Object.keys(value)) paths.add(`${prefix}.${key}`);
  };
  for (const profile of profiles) {
    const unit = profile.filingUnit;
    fields("filingUnit", unit);
    for (const adult of unit.adults) fields("filingUnit.adults", adult);
    for (const dependent of unit.dependents) fields("filingUnit.dependents", dependent);
    for (const person of unit.dependentCare?.persons ?? []) fields("filingUnit.dependentCare.persons", person);
    fields("household", { ...profile.household, ...profile.ownerHousehold });
  }
  return [...paths].sort();
}
