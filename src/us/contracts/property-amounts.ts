import type { UsScenario } from "./household.ts";

type State = UsScenario["home"];

/** The amounts attached to a particular owner's bill or parcel, including old saves and hidden questions.
 * The same inventory supplies the names for Undo. Never infer ownership from which controls are on screen. */
export function propertyAmounts(s: UsScenario) {
  const entries: { state: State; key: string; name: string; remove: () => void }[] = [];
  function amount<T extends object>(state: State, holder: T | undefined, key: keyof T, label: string) {
    if (!holder || holder[key] === undefined) return;
    entries.push({ state, key: String(key), name: `${state.slice(3)} ${label}`, remove: () => delete holder[key] });
  }
  const { filingUnit: unit, homeOverrides: home } = s;
  amount("US-IN", home, "inLakeResidentialCreditClaimed", "Lake County residential credit");
  amount("US-AZ", unit, "azLotForm201", "Form 201 lot tax");
  amount("US-IL", unit, "ilEligiblePropertyTax", "eligible tax");
  amount("US-MA", unit, "maEligiblePropertyTax", "eligible tax");
  amount("US-MA", unit, "maAssessedValue", "assessed value");
  amount("US-MA", unit, "maWaterSewer", "water and sewer charges");
  amount("US-ME", unit, "meEligiblePropertyTax", "eligible tax");
  amount("US-ME", unit, "meDeferredTax", "deferred tax");
  amount("US-NH", s, "nhHomesteadRelief", "DP-8 town, assessment and share");
  amount("US-NH", home, "nhHomesteadRelief", "DP-8 assessment, rates and share");
  amount("US-NJ", unit, "njWorksheetH", "Worksheet H eligible tax");
  amount("US-NM", unit, "nmLotRent", "lot rent");
  for (const claim of [s.pa1000, home?.pa1000])
    amount("US-PA", claim, "qualifyingPropertyTaxPaid", "PA-1000 eligible tax (line 14)");
  amount("US-RI", unit, "riEligibleTax", "eligible tax (line 2)");
  amount("US-RI", unit, "riLandRent", "land rent");

  amount("US-KS", home, "ksRefundAdvance", "refund advance");
  const ks = home?.ksHomestead;
  amount("US-KS", ks, "refundAdvance", "refund advance");
  amount("US-KS", ks, "eligibleGeneralPropertyTax", "general property tax");
  amount("US-KS", ks, "deductiblePropertyTaxPaid", "deductible tax paid");
  amount("US-KS", ks, "timelyPaidTax", "tax paid on time");
  amount("US-KS", ks, "svrBaseYear", "base year value and tax");
  amount("US-MI", home, "miFarmland", "farmland agreement and other eligible tax");
  amount("US-MI", home, "miHomesteadTaxableValueExcludingFarmland", "homestead taxable value");
  if (home?.miHomeHeating?.billing === "separate")
    amount("US-MI", home, "miHomeHeating", "heating costs and exemptions");
  amount("US-MN", home, "mnHomesteadRefundReceived", "homestead refund details");
  if (home?.ndPropertyRelief?.tenure === "owner")
    amount("US-ND", home, "ndPropertyRelief", "owner relief, assessment and lot refund");
  amount("US-NJ", home, "njEmbeddedRelief", "relief included in the bill");
  const vt = home?.vtHomestead;
  amount("US-VT", vt, "listedHousesiteValue", "housesite value");
  amount("US-VT", vt, "educationRatePercent", "education rate");
  amount("US-VT", vt, "municipalRatePercent", "municipal rate");
  amount("US-VT", vt, "commonLevelOfAppraisal", "appraisal ratio");
  amount("US-VT", vt, "incomeSpendingAdjustment", "spending adjustment");
  amount("US-WI", home, "wiPropertyTaxPaid", "property tax paid");
  amount("US-WV", home, "wvSctcTax", "SCTC-A tax");
  return entries;
}

/** Omit the state when the household stops owning in every column. */
export function clearPropertyAmounts(s: UsScenario, state?: State) {
  for (const entry of propertyAmounts(s)) if (!state || entry.state === state) entry.remove();
  const home = s.homeOverrides;
  if (s.pa1000 && !Object.keys(s.pa1000).length) delete s.pa1000;
  if (home?.pa1000 && !Object.keys(home.pa1000).length) delete home.pa1000;
  if (home?.vtHomestead && !Object.keys(home.vtHomestead).length) delete home.vtHomestead;
  if (home?.ksHomestead && !Object.keys(home.ksHomestead).length) delete home.ksHomestead;
}
