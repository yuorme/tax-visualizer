// Page logic: reads the inputs, runs the engine for every province and draws the chart and comparison.
// All tax rules and amounts live in data/years/<year>/ and src/engine/; nothing here computes tax.

import cpi from "virtual:cpi";
import years from "virtual:years";
import type { HistoryMode } from "../engine/history.ts";
import {
  type BracketLine,
  blank,
  cashOf,
  childcareOf,
  deductionsOf,
  type Household,
  hasInv,
  householdAtPensionElection,
  type IncomeKey,
  INCOME_KEYS as KEYS,
  type Person,
  type PersonResult,
  type Province,
  propertyRate,
  type Result,
  rrspRoom,
} from "../engine/index.ts";
import type { TerritorialPropertyReliefFacts } from "../engine/property-relief.ts";
import { CalculationClient } from "./calculation-client.ts";
import { calculateProvinces, ledgerAmounts, type ProvinceJob } from "./calculation-jobs.ts";
import { ChildcareEditor, childcareComparison } from "./childcare.ts";
import { DEFAULT_INCOME, spendEst } from "./defaults.ts";
import {
  type DrivingUnits,
  displayDistance,
  displayEfficiency,
  distanceSlider,
  distanceText,
  efficiencyText,
  metricDistance,
  metricEfficiency,
} from "./driving-units.ts";
import { renderHistory } from "./history.ts";
import { cents, footerNotes, portfolioTooltips, retirementTooltips, roundPercent, share, tooltips } from "./notes.ts";
import {
  defaultPortfolio,
  enginePerson,
  type InvestView,
  mixIsWhole,
  mixTotal,
  normalizePortfolios,
  type Portfolio,
  parseAmount,
  parsePercent,
  portfolioAmounts,
  portfolioAssumptions,
} from "./portfolio.ts";
import { provinceFlags, setProvinceFlag } from "./province-flags.ts";
import {
  normalizeRetirement,
  normalizeRetirements,
  type Retirement,
  type RetirementHistory,
  retirementActive,
  retirementGate,
  retirementResult,
  retirementStatus,
  retirementSummary,
  retirementYears,
  withRetirement,
  yearList,
} from "./retirement.ts";
import { retirementEditor } from "./retirement-editor.ts";
import {
  type ChartMetric,
  chartMetricOf,
  chartMetrics,
  normalizeSurvivorAllowance,
  normalizeTerritorialRelief,
  type ResultsView,
  readScenario,
  resultsViewOf,
  scenarioHash,
  TERRITORIAL_RELIEF_OPTIONS,
  territorialReliefDefaults,
} from "./scenario-url.ts";
import {
  childcareEarnings,
  parseSelfEmployment,
  selfEmploymentGate,
  selfEmploymentYears,
  validSelfEmployment,
  withSelfEmployment,
} from "./self-employment.ts";
import {
  hasSeniorBenefits,
  hasSpousalAllowanceControl,
  hiddenAllowanceNote,
  normalizeSeniorBenefits,
  seniorBenefitGate,
  seniorBenefitYears,
  visibleSeniorBenefitPeople,
} from "./senior-benefits.ts";
import { publicPensionEditor, seniorEditor } from "./senior-editor.ts";
import {
  hasPublicPensions,
  needsReceiptAge,
  normalizePublicPensions,
  normalizeReceipts,
  publicPensionGate,
  publicPensionYears,
  seniorGate,
  seniorYears,
  withSeniorIncome,
} from "./senior-income.ts";
import { type AdvancedValues, isTopic, noAdvancedValues, type Topic, TopicEditor, valueKey } from "./topics.ts";

const availableYears = Object.keys(years)
  .map(Number)
  .sort((a, b) => b - a);
// Starting Portfolio values: the newest data's, whichever year is selected. See portfolioDefaults in the schema.
const PORTFOLIO = portfolioAssumptions(Object.values(years));
const scenarioContext = {
  years: availableYears,
  provinces: years[availableYears[0]].provinces.map(p => p.code),
  treatyRate: (year: number) => years[year].federal.investment.foreignWithholding.usTreaty,
  portfolioDefaults: PORTFOLIO,
};
let initialState: Record<string, unknown> = readScenario(location.hash, scenarioContext) ?? {};
if (!readScenario(location.hash, scenarioContext)) {
  try {
    initialState = JSON.parse(localStorage.getItem("taxcmp") || "{}");
  } catch {}
}
let YEAR = availableYears[0];
if (initialState?.v === 3 && typeof initialState.year === "number" && availableYears.includes(initialState.year))
  YEAR = initialState.year;
let Y = years[YEAR],
  F = Y.federal;
/** View model for each province: c = code, n = name, qc = Quebec system, geo = west-to-east position, b = brackets */
interface ProvView {
  c: string;
  n: string;
  qc: boolean;
  geo: number;
  b: Province["brackets"];
  d: Province;
}
/** A province and the engine's full result for it at the current inputs. */
interface Row {
  p: ProvView;
  r: Result;
}
const provinceViews = (): ProvView[] =>
  Y.provinces.map(d => ({
    c: d.code,
    n: d.name,
    qc: d.system === "quebec",
    geo: d.order,
    b: d.brackets,
    d,
  }));
let P = provinceViews();

/** Fails loudly when the page markup lacks something the script expects. */
function must<T>(v: T | null | undefined, what: string): T {
  if (v == null) throw new Error(`Missing ${what}`);
  return v;
}
const $ = <T extends HTMLElement = HTMLElement>(id: string) => must(document.getElementById(id), `#${id}`) as T;
/** The first element under root that matches sel. */
const qs = <T extends Element = HTMLElement>(root: ParentNode, sel: string) => must(root.querySelector<T>(sel), sel);
/** The element at or above an event target that matches sel (none for the document, window or a text node). */
const closest = <T extends Element = HTMLElement>(t: EventTarget | null, sel: string) =>
  t instanceof Element ? t.closest<T>(sel) : null;
const money = (n: number) => (Math.round(n) < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-CA");
const pct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;
const rateFmt = (r: number) => `${+(r * 100).toFixed(2)}%`;
const NAMES = ["You", "Partner"];

type Sort = "rate" | "geo";
type View = "home" | "dest";
/** Own: the home value is used (property tax). Rent: the rent is used (rent-based credits). */
type Tenure = "own" | "rent";
let people: Person[] = [blank(DEFAULT_INCOME)],
  active = 0,
  spouse = true;
// Each person's portfolio, by index; null keeps them in the manual view. people[] always holds the manual amounts,
// so the amounts the engine sees come from enginePeople(), and only what a person typed is edited through me().
let portfolios: (Portfolio | null)[] = [];
// Each person's retirement-age payroll inputs, by index; null leaves their payroll as it always was. Kept beside people[]
// because a birth year gives a different age in each tax year, so enginePeople() works out the Person for a given year.
let retirements: (Retirement | null)[] = [];
let metric: ChartMetric = "pct",
  spendingAdjustment = 0,
  adults = 1,
  kids = 0,
  under6 = 0; // under6: children under 6, out of kids
let resultsView: ResultsView = "nationwide";
let historyMode: HistoryMode = "real";
// homeValue and rent keep what was typed in each; tenure picks which one the engine sees (ownedValue, rentPaid).
let homeValue = 0,
  propOverride: number | null = null,
  propertyTaxBill: number | null = null,
  propertyBillBasis: "gross" | "net" = "gross", // old saves have none: gross, the bill's original meaning (#227)
  propertyReliefApplied: Record<string, number> = {}, // net bills: relief on the bill, by program id (home province)
  historicalRelief: Record<string, string | number> = {},
  schoolTax: number | null = null, // Manitoba: school tax on the bill, or null to estimate it where possible
  bcNorthernRural = false,
  survivorAllowance = false,
  territorialRelief = territorialReliefDefaults(),
  yukonResidenceDays: number | null = null,
  // Toronto (default-city bill only) and Quebec facts a bill alone does not say; null is not stated (#224).
  torontoPriorLevy: number | null = null,
  torontoCarryover: number | null = null,
  qcOwnershipYears: number | null = null,
  qcPotentialGrant: number | null = null,
  qcPrecedingGrant: number | null = null,
  qcOtherClaims: number | null = null,
  rent = 0,
  tenure: Tenure = "own",
  useCredits = true;
let configuredValues = noAdvancedValues();
const topics = new TopicEditor(
  () => configuredValues,
  () => active,
  showPerson,
);
// Driving: a typed distance or efficiency, or null to use the starting value (the home province's average distance,
// the national average efficiency). The Driving topic is available with fuel or carbon pricing data.
let kmOverride: number | null = null,
  effOverride: number | null = null;
let drivingUnits: DrivingUnits = "metric";
let DRIVING = F.driving != null;
let TREATY_WH = F.investment.foreignWithholding.usTreaty;
let sort: Sort = "rate",
  home = "ON",
  dest = "AB",
  view: View = "home",
  useBpa = true,
  whRate = TREATY_WH,
  spend = spendEst(1);
const ownedValue = () => (tenure === "own" ? homeValue : 0);
const rentPaid = () => (tenure === "rent" ? rent : 0);
const hasPropertyBill = (bill = propertyTaxBill) => tenure === "own" && bill !== null;
const byCode = (c: string) => P.find(p => p.c === c);
/** Relief programs the home province's data declares for this year (a "not modelled" declaration is not a program). */
const reliefPrograms = () =>
  (byCode(home)?.d.propertyRelief ?? []).filter(r => r.program !== "property-relief-not-modelled");
const hasProgram = (id: string) => reliefPrograms().some(r => r.program === id);
/** Programs whose relief appears on a tax bill, so a net bill states an amount for them. Every other program is 0. */
const BILL_RELIEF = [
  "bc-home-owner-grant",
  "mb-homeowners-school-tax-credit",
  "mb-education-property-senior-occupancy",
  "mb-education-property-senior-school-tax",
  "mb-school-tax-percentage-rebate",
  "toronto-property-tax-increase-cancellation-pre2020-ownership",
  "toronto-property-tax-increase-cancellation",
  "halifax-low-income-property-exemption",
  "stjohns-senior-property-reduction",
  "yukon-home-owners-grant",
  "nwt-yellowknife-senior-property-relief",
];
/** Municipal bill lines may be blank, meaning 0: a typed bill never gets an automatic city award, and an actual award
 *  the bill reflects only needs to be restored to the levy. */
const BILL_RELIEF_BLANK_IS_ZERO = [
  "nwt-yellowknife-senior-property-relief",
  "toronto-property-tax-increase-cancellation",
  "halifax-low-income-property-exemption",
  "stjohns-senior-property-reduction",
];
const netBill = (bill = propertyTaxBill, basis = propertyBillBasis) =>
  hasPropertyBill(bill) && basis === "net" && reliefPrograms().length > 0;
const reliefCanBeOnBill = (id: string) =>
  BILL_RELIEF.includes(id) &&
  (id !== "mb-school-tax-percentage-rebate" ||
    reliefPrograms().some(r => r.program === "mb-school-tax-percentage-rebate" && r.params.onBill));
/** Amount already on a net bill for each program; a bill line left blank is omitted, so its relief is incomplete,
 *  except one that may be left blank. */
const appliedAmounts = (applied: Record<string, number>) =>
  Object.fromEntries(
    reliefPrograms().flatMap(r =>
      reliefCanBeOnBill(r.program)
        ? r.program in applied
          ? [[r.program, applied[r.program]]]
          : BILL_RELIEF_BLANK_IS_ZERO.includes(r.program)
            ? [[r.program, 0]]
            : []
        : [[r.program, 0]],
    ),
  );
const HISTORY_RELIEF_FIELDS = [
  {
    key: "mbEptcAdvance",
    program: "mb-homeowners-school-tax-assistance-table",
    label: "Manitoba education credit advance",
    numeric: true,
    tip: "Enter the actual education property tax credit advance, including when your bill is gross. Zero means no advance; blank leaves the age-based school credit incomplete. A net bill uses the advance stated as already on that bill.",
  },
  {
    key: "mbEligibleDays",
    program: "mb-education-property-senior-school-tax",
    label: "Manitoba eligible owner days",
    numeric: true,
    tip: "Leave blank for the full-year owner estimate. Otherwise enter qualifying ownership and residence days; the annual education credit ceiling is prorated before comparison with school tax.",
  },
  {
    key: "mbEligibleAtDueDate",
    program: "mb-senior-school-tax-rebate-due-date",
    label: "Manitoba tax due date eligibility",
    numeric: false,
    tip: "The historical senior school rebate assumes the qualifying owner was liable for tax and occupied the principal residence at the local municipal tax due date. Choose No for an exception. The full-year household estimate does not model sale dates or estate claims.",
  },
  {
    key: "nsJanuaryBenefit",
    program: "ns-senior-property-rebate-january",
    label: "NS January benefit eligibility",
    numeric: false,
    tip: "Confirm GIS or Allowance receipt or eligibility in January of the selected benefit year. Annual entitlement alone does not establish this historical condition. The applicant must also meet the preceding-year senior age test.",
  },
  {
    key: "torontoNonResidentOwner",
    program: "toronto-property-tax-increase-cancellation-pre2020-ownership",
    label: "Toronto non-resident co-owner",
    numeric: false,
    tip: "The historical estimate assumes resident owners. A non-resident co-owner disqualifies the property under the older ownership rule. Other ownership duration and alternate income-document elections remain outside this household estimate.",
  },
  {
    key: "torontoCoopEligible",
    program: "toronto-co-operative-housing-property-tax-grant",
    label: "Toronto co-operative grant eligibility",
    numeric: false,
    tip: "Confirm a qualifying non-profit co-operative occupancy agreement, principal residence for at least one year before October 31, one applicant per unit, and the co-operative's prior taxes and utilities paid in full. Income is the gross income of agreement occupants and spouses. Other co-ownership buildings are excluded; custom bills receive no automatic city award.",
  },
  {
    key: "qcPrecedingRollEnd",
    program: "qc-senior-municipal-tax-increase-grant-legacy-carryover",
    label: "Quebec preceding roll final year",
    numeric: true,
    tip: "Enter the actual final calendar year of the preceding assessment roll. The legacy cap applies only to a roll ending in 2016. A missing year leaves a carryover above the cap incomplete; later roll awards are not universally capped.",
  },
] as const;
const historicalBillPrograms = [
  "mb-education-property-senior-occupancy",
  "mb-education-property-senior-school-tax",
  "mb-school-tax-percentage-rebate",
  "toronto-property-tax-increase-cancellation-pre2020-ownership",
];
$("relief-history-fields").innerHTML =
  HISTORY_RELIEF_FIELDS.map(
    f =>
      `<div class="field advanced-fields" id="history-relief-${f.key}-field" hidden><div class="lbl-row"><label class="lbl" for="history-relief-${f.key}">${f.label}</label><button type="button" class="info" data-tip="${f.tip}" aria-label="About ${f.label}">i</button></div>${f.numeric ? `<input id="history-relief-${f.key}" class="wh-select" inputmode="decimal" placeholder="Optional">` : `<select id="history-relief-${f.key}" class="wh-select"><option value="unknown">Not stated</option><option value="yes">Yes</option><option value="no">No</option></select>`}</div>`,
  ).join("") +
  historicalBillPrograms
    .map(
      id =>
        `<div class="field" id="relief-applied-${id}-field" hidden><div class="lbl-row"><label class="lbl" for="relief-applied-${id}">${id.startsWith("mb-education") ? "Education credit advance on your bill" : id.startsWith("mb-school") ? "Percentage school rebate on your bill" : "Toronto cancellation on your bill"}</label><button type="button" class="info" data-tip="Enter the amount already deducted on this net bill, or zero if none. The school portion must also be net of these deductions. Cheques paid separately are not amounts reflected on the bill." aria-label="About relief already on the bill">i</button></div><div class="money md"><span>$</span><input id="relief-applied-${id}" inputmode="decimal" placeholder="Required"><span class="per">a year</span></div></div>`,
    )
    .join("");
$("rent-body").appendChild($("history-relief-torontoCoopEligible-field"));
for (const f of HISTORY_RELIEF_FIELDS)
  $(`history-relief-${f.key}`).addEventListener(f.numeric ? "input" : "change", event => {
    const value = (event.target as HTMLInputElement).value;
    if (f.numeric) {
      const parsed = Number(value.replaceAll(",", ""));
      if (value.trim() && Number.isFinite(parsed) && parsed >= 0) historicalRelief[f.key] = parsed;
      else delete historicalRelief[f.key];
    } else if (value === "yes" || value === "no") historicalRelief[f.key] = value;
    else delete historicalRelief[f.key];
    render();
  });

/** Toronto's cancellation applies to the default reference-city bill only, so its inputs matter only there. */
const torontoInputs = (bill = propertyTaxBill) =>
  (hasProgram("toronto-property-tax-increase-cancellation") ||
    hasProgram("toronto-property-tax-increase-cancellation-pre2020-ownership")) &&
  !hasPropertyBill(bill) &&
  propOverride == null;
const propertyDraft = () => ({
  propertyTaxBill,
  propertyBillBasis,
  propertyReliefApplied,
  historicalRelief,
  territorialRelief,
  survivorAllowance,
  schoolTax,
  bcNorthernRural,
  yukonResidenceDays,
  torontoPriorLevy,
  torontoCarryover,
  qcOwnershipYears,
  qcPotentialGrant,
  qcPrecedingGrant,
  qcOtherClaims,
});
function propertyInputs(
  {
    propertyTaxBill,
    propertyBillBasis,
    propertyReliefApplied,
    historicalRelief,
    territorialRelief,
    survivorAllowance,
    schoolTax,
    bcNorthernRural,
    yukonResidenceDays,
    torontoPriorLevy,
    torontoCarryover,
    qcOwnershipYears,
    qcPotentialGrant,
    qcPrecedingGrant,
    qcOtherClaims,
  } = propertyDraft(),
) {
  const qc =
    hasProgram("qc-senior-municipal-tax-increase-grant") ||
    hasProgram("qc-senior-municipal-tax-increase-grant-legacy-carryover");
  const yt = hasProgram("yukon-home-owners-grant");
  const facts: TerritorialPropertyReliefFacts = {
    ...Object.fromEntries(
      HISTORY_RELIEF_FIELDS.filter(f => hasProgram(f.program)).flatMap<[string, number | boolean]>(f => {
        const value = historicalRelief[f.key];
        return typeof value === "number"
          ? [[f.key, value]]
          : value === "yes" || value === "no"
            ? [[f.key, value === "yes"]]
            : [];
      }),
    ),
    ...(hasProgram("bc-home-owner-grant") ? { bcNorthernRural } : {}),
    ...((hasProgram("mb-homeowners-school-tax-credit") ||
      hasProgram("mb-education-property-senior-occupancy") ||
      hasProgram("mb-education-property-senior-school-tax")) &&
    schoolTax !== null
      ? { schoolTax }
      : {}),
    ...(torontoInputs(propertyTaxBill) && torontoPriorLevy !== null ? { torontoPriorYearLevy: torontoPriorLevy } : {}),
    ...(torontoInputs(propertyTaxBill) && torontoCarryover !== null ? { torontoCarryover } : {}),
    ...(qc && qcOwnershipYears !== null ? { qcOwnershipYears } : {}),
    ...(qc && qcPotentialGrant !== null ? { qcPotentialGrant } : {}),
    ...(qc && qcPrecedingGrant !== null ? { qcPrecedingRollGrant: qcPrecedingGrant } : {}),
    ...(qc && qcOtherClaims !== null ? { qcOtherClaims } : {}),
    survivorAllowance,
    ...(yt
      ? {
          yukonResidence: territorialRelief.yukonResidence as TerritorialPropertyReliefFacts["yukonResidence"],
          yukonTaxStatus: territorialRelief.yukonTaxStatus as TerritorialPropertyReliefFacts["yukonTaxStatus"],
          ...(yukonResidenceDays === null ? {} : { yukonResidenceDays }),
          yukonSurvivor: territorialRelief.yukonSurvivor !== "none",
          ...(territorialRelief.yukonSurvivor === "confirmed"
            ? { yukonDeceasedReceivedSeniorGrant: true, yukonRemarried: false }
            : {}),
        }
      : {}),
    ...(hasProgram("nwt-yellowknife-senior-property-relief")
      ? { nwtOwnership: territorialRelief.nwtOwnership as TerritorialPropertyReliefFacts["nwtOwnership"] }
      : {}),
  };
  // Receipt is a household fact: comparison provinces must see the same attestation as the home province.
  const historical = Object.fromEntries(
    HISTORY_RELIEF_FIELDS.flatMap<[string, number | boolean]>(f => {
      const value = historicalRelief[f.key];
      return typeof value === "number"
        ? [[f.key, value]]
        : value === "yes" || value === "no"
          ? [[f.key, value === "yes"]]
          : [];
    }),
  );
  const net = netBill(propertyTaxBill, propertyBillBasis);
  return {
    propertyTaxBills: tenure === "own" && propertyTaxBill !== null ? { [home]: propertyTaxBill } : undefined,
    propertyBillBasis: net ? { [home]: "net" as const } : undefined,
    propertyReliefApplied: net ? { [home]: appliedAmounts(propertyReliefApplied) } : undefined,
    propertyReliefFacts: {
      MB: historical,
      QC: historical,
      ON: { ...historical, survivorAllowance },
      NS: { ...historical, survivorAllowance },
      NL: { survivorAllowance },
      [home]: { ...historical, ...facts },
    },
  };
}
/** The relief inputs that are one typed number each (Toronto and Quebec, #224), by input id; null is not stated. */
const RELIEF_NUMBERS = {
  "yukon-residence-days": {
    key: "yukonResidenceDays",
    get: () => yukonResidenceDays,
    set: (v: number | null) => (yukonResidenceDays = v),
  },
  "toronto-prior-levy": {
    key: "torontoPriorLevy",
    get: () => torontoPriorLevy,
    set: (v: number | null) => (torontoPriorLevy = v),
  },
  "toronto-carryover": {
    key: "torontoCarryover",
    get: () => torontoCarryover,
    set: (v: number | null) => (torontoCarryover = v),
  },
  "qc-ownership-years": {
    key: "qcOwnershipYears",
    get: () => qcOwnershipYears,
    set: (v: number | null) => (qcOwnershipYears = v),
  },
  "qc-potential-grant": {
    key: "qcPotentialGrant",
    get: () => qcPotentialGrant,
    set: (v: number | null) => (qcPotentialGrant = v),
  },
  "qc-preceding-grant": {
    key: "qcPrecedingGrant",
    get: () => qcPrecedingGrant,
    set: (v: number | null) => (qcPrecedingGrant = v),
  },
  "qc-other-claims": { key: "qcOtherClaims", get: () => qcOtherClaims, set: (v: number | null) => (qcOtherClaims = v) },
};
/** The province with this code; home and dest always hold one. */
const prov = (c: string) => must(byCode(c), `province ${c}`);
const defaultKm = (c: string) => prov(c).d.driving?.distance ?? 0;
const kmNow = () => kmOverride ?? defaultKm(home);
const defaultEff = () => F.driving?.efficiency ?? 0;
const effNow = () => effOverride ?? defaultEff();
const distanceUnit = () => (drivingUnits === "us" ? "mi" : "km");
const effText = (v: number) => efficiencyText(displayEfficiency(v, drivingUnits));
const kmText = (v: number) => `${distanceText(displayDistance(v, drivingUnits))} ${distanceUnit()}`;
const effSpend = () => Math.round((spend * (1 + spendingAdjustment / 100)) / 10) * 10; // nearest $10
const care = new ChildcareEditor(childCount => {
  if (childCount !== undefined) setHousehold(adults, childCount);
  render();
});
let benefitCounts: { kids: number; under6: number } | undefined;
// Engine input built from the current state
const inputs = (withCare = true): Household => ({
  people: enginePeople(),
  active,
  spouse,
  adults,
  kids: benefitCounts?.kids ?? kids,
  under6: benefitCounts?.under6 ?? under6,
  childAges: care.benefitAgeProfile()?.children?.map(child => child.age),
  useBpa,
  whRate,
  useCredits,
  homeValue: ownedValue(),
  rent: rentPaid(),
  monthlySpending: effSpend(),
  propertyRates: propOverride != null ? { [home]: propOverride } : undefined,
  ...propertyInputs(),
  driving: DRIVING ? { km: kmNow(), lPer100km: effNow() } : undefined,
  childcare: withCare ? care.claimInput() : undefined,
});
let lastProvinceCalculation: { key: string; answer: ReturnType<typeof calculateProvinces> } | undefined;
const calculator = new CalculationClient();
const badgeCalculator = new CalculationClient();
let badgeHouseholdKey: string | undefined;
let renderRevision = 0;
const rowFor = (res: Row[], c: string) =>
  must(
    res.find(y => y.p.c === c),
    `result for ${c}`,
  );
const propRate = (c: string) => propertyRate(prov(c).d, inputs());
function propertyPercent(rate: number, places: number, code?: string): number {
  if (code === home && propOverride !== null) {
    // Older overrides used percent / 100. Recover a decimal tie when that division exactly gives the stored rate.
    const scale = 10 ** places;
    const half = (Math.floor(rate * 100 * scale) + 0.5) / scale;
    if (half / 100 === rate) rate = Number(`${half}e-2`);
  }
  return roundPercent(rate, places);
}
const propRateFmt = (r: number, code?: string) => `${propertyPercent(r, 2, code)}%`;
const pct2 = (r: number) => `${(r * 100).toFixed(2)}%`; // payroll rates shown to two decimals, e.g. 4.95%
const me = () => people[active];
const portfolioOf = (i: number) => portfolios[i] ?? null;
const retirementOf = (i: number) => retirements[i] ?? null;
/** Each person's income as the engine sees it, for reading. In the portfolio view it differs from what's in people. */
const retirementPeople = (data: typeof Y = Y) =>
  people.map((x, i) => withRetirement(enginePerson(x, portfolioOf(i)), retirementOf(i), data));
const visibleBenefitDrafts = (data: typeof Y = Y) => visibleSeniorBenefitPeople(retirementPeople(data), spouse);
const yearIncome = (p: Person, data: typeof Y) => withSeniorIncome(withSelfEmployment(p, data), data);
const enginePeople = (data: typeof Y = Y) => retirementPeople(data).map(p => yearIncome(p, data));
const counted = () => enginePerson(me(), portfolioOf(active));
const isNum = (v: unknown): v is number => typeof v === "number";
/** A person read back from saved state, keeping only valid amounts. */
function cleanPerson(o: unknown): Person {
  const x = blank(0);
  if (o && typeof o === "object") {
    const saved = o as Partial<Record<keyof Person, unknown>>;
    if (validSelfEmployment(saved.selfEmployment)) x.selfEmployment = saved.selfEmployment;
    const receipts = normalizeReceipts(saved.retirementIncome);
    if (receipts) x.retirementIncome = receipts;
    Object.assign(x, normalizePublicPensions(saved), normalizeSeniorBenefits(saved));
    for (const k of KEYS) {
      const v = saved[k];
      if (isNum(v) && (k === "cg" || v >= 0)) x[k] = v;
    }
    for (const k of ["ded", "rrsp", "fhsa"] as const) {
      const v = saved[k];
      if (isNum(v) && Number.isFinite(v) && v >= 0) x[k] = v;
    }
  }
  return x;
}
// Saved state from before the defaults changed (v < 3) is ignored so the new defaults show.
// Values are checked for the types save() writes, so a damaged save can't put a string where a number belongs.
try {
  const s = initialState;
  if (s.v === 3) {
    resultsView = resultsViewOf(s);
    if (s.historyMode === "nominal") historyMode = "nominal";
    if (Array.isArray(s.people) && s.people.length) people = s.people.slice(0, 2).map(cleanPerson);
    portfolios = normalizePortfolios(s.portfolios, people.length, PORTFOLIO); // absent in older saves: the manual view
    retirements = normalizeRetirements(s.retirement, people.length); // absent in older saves: ordinary payroll
    if (s.active === 1 && people.length === 2) active = 1;
    if (typeof s.spouse === "boolean") spouse = s.spouse;
    if (s.sort === "rate" || s.sort === "geo") sort = s.sort;
    if (typeof s.home === "string" && byCode(s.home)) home = s.home;
    if (typeof s.dest === "string" && byCode(s.dest)) dest = s.dest;
    if (s.view === "dest") view = "dest";
    if (typeof s.useBpa === "boolean") useBpa = s.useBpa;
    if (isNum(s.whRate) && s.whRate >= 0) whRate = s.whRate;
    adults = isNum(s.adults) && s.adults >= 1 && s.adults <= 4 ? s.adults : people.length;
    if (isNum(s.kids) && s.kids >= 0 && s.kids <= 6) kids = s.kids;
    if (isNum(s.under6)) under6 = Math.max(0, Math.min(kids, s.under6));
    else if (s.under6 === true) under6 = kids; // older saves stored a yes/no
    if (isNum(s.homeValue) && s.homeValue >= 0) homeValue = s.homeValue;
    if (isNum(s.propOverride)) propOverride = s.propOverride;
    if (isNum(s.propertyTaxBill) && Number.isFinite(s.propertyTaxBill) && s.propertyTaxBill >= 0)
      propertyTaxBill = s.propertyTaxBill;
    if (s.propertyBillBasis === "net") propertyBillBasis = "net";
    if (s.propertyReliefApplied && typeof s.propertyReliefApplied === "object")
      for (const [id, v] of Object.entries(s.propertyReliefApplied).slice(0, 8))
        if (BILL_RELIEF.includes(id) && isNum(v) && Number.isFinite(v) && v >= 0) propertyReliefApplied[id] = v;
    if (isNum(s.schoolTax) && Number.isFinite(s.schoolTax) && s.schoolTax >= 0) schoolTax = s.schoolTax;
    if (s.bcNorthernRural === true) bcNorthernRural = true;
    survivorAllowance = normalizeSurvivorAllowance(s);
    territorialRelief = normalizeTerritorialRelief(s.territorialRelief);
    if (s.historicalRelief && typeof s.historicalRelief === "object") {
      for (const f of HISTORY_RELIEF_FIELDS) {
        const value = (s.historicalRelief as Record<string, unknown>)[f.key];
        if (f.numeric ? isNum(value) && Number.isFinite(value) && value >= 0 : value === "yes" || value === "no")
          historicalRelief[f.key] = value as string | number;
      }
    }
    const amount = (v: unknown) => (isNum(v) && Number.isFinite(v) && v >= 0 ? v : null);
    yukonResidenceDays = amount(s.yukonResidenceDays);
    torontoPriorLevy = amount(s.torontoPriorLevy);
    torontoCarryover = amount(s.torontoCarryover);
    qcOwnershipYears = amount(s.qcOwnershipYears);
    qcPotentialGrant = amount(s.qcPotentialGrant);
    qcPrecedingGrant = amount(s.qcPrecedingGrant);
    qcOtherClaims = amount(s.qcOtherClaims);
    if (isNum(s.rent) && s.rent >= 0) rent = s.rent;
    if (isNum(s.km) && Number.isFinite(s.km) && s.km >= 0) kmOverride = s.km;
    if (isNum(s.eff) && Number.isFinite(s.eff) && s.eff >= 0) effOverride = s.eff;
    if (s.drivingUnits === "us") drivingUnits = "us";
    // Saves from before the Own/Rent switch: rent only counted with no home value, so that meant renting
    if (s.tenure === "own" || s.tenure === "rent") tenure = s.tenure;
    else if (rent > 0 && homeValue === 0) tenure = "rent";
    if (typeof s.useCredits === "boolean") useCredits = s.useCredits;
    spend = s.adults && isNum(s.spend) && s.spend >= 0 ? s.spend : spendEst(adults + kids); // older saves predate adults/children
    // Saves from before the topics kept a Credits tab, or each section's open state: credits now sit in Household.
    if (isTopic(s.tab)) topics.topic = s.tab;
    else if (s.tab === "credits" || s.credOpen === true) {
      topics.topic = "family";
      $<HTMLDetailsElement>("credit-settings").open = true;
    } else if (s.propOpen === true) topics.topic = "home";
    metric = chartMetricOf(s.metric);
    const adjustment = s.spendingAdjustment ?? s.frug;
    if (isNum(adjustment) && adjustment >= -100 && adjustment <= 1000000) spendingAdjustment = adjustment;
    care.restore(s.childcare);
  }
} catch {}
if (dest === home) dest = home === "AB" ? "BC" : "AB";
$("tab-driving").hidden = !DRIVING;
if (!DRIVING && topics.topic === "driving") topics.topic = "home";
function scenarioState() {
  return {
    v: 3,
    year: YEAR,
    resultsView,
    historyMode,
    people,
    portfolios: normalizePortfolios(portfolios, people.length, PORTFOLIO),
    retirement: normalizeRetirements(retirements, people.length),
    active,
    spouse,
    sort,
    home,
    dest,
    view,
    useBpa,
    whRate,
    adults,
    kids,
    under6,
    spend,
    spendingAdjustment,
    childcare: care.state,
    metric,
    homeValue,
    propOverride,
    ...propertyDraft(),
    rent,
    tenure,
    useCredits,
    tab: topics.topic === "income" ? null : topics.topic,
    km: kmOverride,
    eff: effOverride,
    drivingUnits,
  };
}
function shareUrl() {
  const url = new URL(location.href);
  url.hash = scenarioHash(scenarioState(), scenarioContext);
  return url.href;
}
function save() {
  try {
    localStorage.setItem("taxcmp", JSON.stringify(scenarioState()));
  } catch {}
  // Replace, rather than append, history on each edit. The fragment is never sent with network requests.
  try {
    history.replaceState(null, "", shareUrl());
  } catch {}
  $("share-status").textContent = "";
  $("share-fallback").hidden = true;
}

$("copy-link").addEventListener("click", async () => {
  const url = shareUrl();
  try {
    await navigator.clipboard.writeText(url);
    $("share-status").textContent = "Link copied";
  } catch {
    $("share-fallback").hidden = false;
    const input = $<HTMLInputElement>("share-url");
    input.value = url;
    input.focus();
    input.select();
    $("share-status").textContent = "Select and copy the link";
  }
});
window.addEventListener("hashchange", () => {
  if (readScenario(location.hash, scenarioContext)) location.reload();
});

// Text that quotes the year's figures: footer notes, info tooltips and the withholding presets (see notes.ts)
const WH_PRESETS = [0, 0.1, 0.25, 0.3]; // withholding choices offered besides the treaty rate
const yearSelect = $<HTMLSelectElement>("tax-year");
let aggregateChildrenTip = "";
yearSelect.innerHTML = availableYears.map(year => `<option value="${year}">${year}</option>`).join("");
function renderYearNotes() {
  yearSelect.value = String(YEAR);
  document.title = `Provincial Tax Compare ${YEAR}`;
  $("year-notes").innerHTML = footerNotes(Y, { defaultIncome: DEFAULT_INCOME, spendEst });
  const tips = {
    ...tooltips(Y),
    ...portfolioTooltips(PORTFOLIO),
    ...retirementTooltips(Object.values(years)),
  };
  aggregateChildrenTip = tips.children;
  for (const b of document.querySelectorAll<HTMLElement>("[data-note]")) b.dataset.tip = tips[b.dataset.note ?? ""];
  const sources = $("year-sources");
  sources.replaceChildren(document.createTextNode(`Sources for ${YEAR}: `));
  const unique = new Map([F, ...Y.provinces].flatMap(d => d.sources ?? []).map(s => [s.url, s]));
  for (const [i, source] of [...unique.values()].entries()) {
    if (i) sources.append(document.createTextNode(" · "));
    const link = document.createElement("a");
    link.href = source.url;
    link.textContent = source.label;
    link.target = "_blank";
    link.rel = "noopener";
    sources.append(link);
  }
  sources.append(document.createTextNode(". Not tax advice."));
  $("wh").innerHTML = [...new Set([...WH_PRESETS, TREATY_WH, whRate])]
    .sort((a, b) => a - b)
    .map(r => `<option value="${r}">${rateFmt(r)}${r === TREATY_WH ? " (U.S. treaty)" : ""}</option>`)
    .join("");
}
renderYearNotes();
yearSelect.addEventListener("change", () => {
  const selected = Number(yearSelect.value);
  if (!availableYears.includes(selected)) return;
  YEAR = selected;
  Y = years[YEAR];
  F = Y.federal;
  P = provinceViews();
  DRIVING = F.driving != null;
  TREATY_WH = F.investment.foreignWithholding.usTreaty;
  $("tab-driving").hidden = !DRIVING;
  if (!DRIVING && topics.topic === "driving") topics.topic = "home";
  $("tip").hidden = true;
  renderYearNotes();
  render();
});

// Province selectors
const provOptions = (skip: string) =>
  [...P]
    .sort((a, b) => a.n.localeCompare(b.n))
    .filter(p => p.c !== skip)
    .map(p => `<option value="${p.c}">${p.n}</option>`)
    .join("");
const homeSel = $<HTMLSelectElement>("home");
const destSel = $<HTMLSelectElement>("dest");
function fillSelects() {
  homeSel.innerHTML = provOptions("");
  homeSel.value = home;
  destSel.innerHTML = provOptions(home);
  destSel.value = dest;
}
// Build columns once
// Safari drops list semantics from a <ul> with list-style: none unless the role is explicit
const colsEl = $("cols");
colsEl.setAttribute("role", "list");
const chartEl = qs(document, ".cc");
P.forEach(p => {
  const c = document.createElement("li");
  c.className = "col";
  c.id = `col-${p.c}`;
  c.innerHTML = `<div class="col-plot"><span class="cv"></span><span class="net-bar"></span><div class="stack"><i class="f"></i><i class="p"></i><i class="y"></i><i class="w"></i><i class="s"></i><i class="h"></i><i class="g"></i><i class="c"></i></div><i class="ben"></i></div>
    <button type="button" class="code" tabindex="${p.c === home ? 0 : -1}" title="${p.n}"><img class="province-flag" src="${provinceFlags[p.c]}" data-province="${p.c}" alt="" aria-hidden="true" width="72" height="52">${p.c}${p.qc ? "<sup>†</sup>" : ""}</button><div class="cm"></div><div class="tag"></div>`;
  colsEl.appendChild(c);
});

// Arrow keys follow the displayed order. Tab enters and leaves the chart once.
colsEl.addEventListener("focusin", event => {
  const selected = closest(event.target, "button.code");
  if (selected)
    for (const button of colsEl.querySelectorAll<HTMLButtonElement>("button.code"))
      button.tabIndex = button === selected ? 0 : -1;
});
colsEl.addEventListener("keydown", event => {
  const buttons = [...colsEl.querySelectorAll<HTMLButtonElement>("button.code")];
  if (!(event.target instanceof HTMLButtonElement)) return;
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  const positions: Record<string, number> = {
    ArrowLeft: (index + buttons.length - 1) % buttons.length,
    ArrowRight: (index + 1) % buttons.length,
    Home: 0,
    End: buttons.length - 1,
  };
  if (Object.hasOwn(positions, event.key)) {
    event.preventDefault();
    buttons[positions[event.key]].focus();
  }
});
$("skip-salary").addEventListener("click", () => $("income").focus());

// Axis starts at 40% and only widens (in 5-point steps) when a column needs more room.
const AXIS_BASE = 0.4;
function axisMax(top: number) {
  return Math.max(AXIS_BASE, (Math.ceil((top * 100 + 1) / 5) * 5) / 100);
}

function creditExceptions() {
  return [!useBpa && "Personal amounts off", !useCredits && "Refundable credits off"].filter(Boolean).join(" · ");
}

/** Inventory the configured fields independently of the open topic. Each supplies the same engine input a user
 *  would get by clearing just that setting or restoring its default. Never edit the live scenario to compare it. */
type AdvancedAlternatives = Record<string, () => Household>;
function advancedValues(hh: Household, alternatives: AdvancedAlternatives): AdvancedValues {
  const values = noAdvancedValues();
  function add(topic: Topic, id: string, without: () => Household, name?: string, owner?: number) {
    const field = $(id);
    const label =
      name ??
      (field instanceof HTMLInputElement || field instanceof HTMLSelectElement
        ? (field.labels?.[0]?.textContent?.trim() ?? id)
        : id);
    const owned = owner !== undefined && people.length > 1;
    const text = owned && !/^(Canadian\b|[A-Z][A-Z.])/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
    const value = { id, owner, label: owned ? `${NAMES[owner]} · ${text}` : text };
    values[topic].push(value);
    alternatives[valueKey(value)] = without;
  }
  for (const [i, person] of people.entries()) {
    const portfolio = portfolioOf(i);
    const retirement = retirementOf(i);
    function withPerson(p = person, pf = portfolio, ret = retirement) {
      const adapted = withRetirement(enginePerson(p, pf), ret, Y);
      const rowPeople = hh.people.map((other, j) => (j === i ? yearIncome(adapted, Y) : other));
      const result = { ...hh, people: rowPeople };
      if (hh.childcare) {
        const base = householdAtPensionElection(Y, prov(home).d, { ...result, childcare: undefined }, { federal: 0 });
        result.childcare = care.claimInput(base.list.map(p => childcareEarnings(p.x)));
      }
      return result;
    }
    if (portfolio) {
      const defaults = defaultPortfolio(PORTFOLIO);
      const without = (change: Partial<Portfolio>) => () => withPerson(person, { ...portfolio, ...change });
      if (portfolio.view === "portfolio")
        add("income", "invest-view-portfolio", without({ view: "manual" }), "Portfolio entry", i);
      if (portfolio.value) add("income", "pf-value", without({ value: 0 }), "Portfolio value", i);
      if (portfolio.other !== null) {
        const id = portfolio.view === "portfolio" ? "oth" : "pf-other";
        add("income", id, without({ other: null }), "Other income, excluding portfolio interest", i);
      }
      for (const [key, id] of PF_PERCENTS)
        if (portfolio[key] !== defaults[key]) add("income", id, without({ [key]: defaults[key] }), undefined, i);
    }
    if (person.nd) add("income", "nd", () => withPerson({ ...person, nd: 0 }), "Non-eligible dividends", i);
    if (person.fd) add("income", "fd", () => withPerson({ ...person, fd: 0 }), "Foreign dividends", i);
    if (!retirement) continue;
    for (const key of ["cppStop", "cppRestart", "qppStop", "qppRestart", "qppPayableFrom"] as const) {
      const date = retirement[key];
      if (date.year !== null || date.month !== null)
        add(
          "retirement",
          `ret-${key}-${date.month === null ? "year" : "month"}`,
          () => withPerson(person, portfolio, { ...retirement, [key]: { year: null, month: null } }),
          $(`ret-${key}-label`).textContent ?? key,
          i,
        );
    }
    if (retirement.weights)
      add(
        "retirement",
        "ret-weight-0",
        () => withPerson(person, portfolio, { ...retirement, weights: null }),
        "Monthly pay timing",
        i,
      );
  }
  if (whRate !== TREATY_WH) add("income", "wh", () => ({ ...hh, whRate: TREATY_WH }));
  const draft = propertyDraft();
  const relief = (id: string, reset: Partial<typeof draft>) =>
    add("home", id, () => ({ ...hh, ...propertyInputs({ ...draft, ...reset }) }));
  if (propertyTaxBill !== null) relief("property-tax-bill", { propertyTaxBill: null });
  if (propertyBillBasis === "net") relief("property-bill-basis", { propertyBillBasis: "gross" });
  if (schoolTax !== null) relief("school-tax", { schoolTax: null });
  if (bcNorthernRural) relief("bc-region", { bcNorthernRural: false });
  if (survivorAllowance) relief("survivor-allowance", { survivorAllowance: false });
  for (const key of Object.keys(propertyReliefApplied)) {
    const { [key]: _cleared, ...rest } = propertyReliefApplied;
    relief(`relief-applied-${key}`, { propertyReliefApplied: rest });
  }
  for (const key of Object.keys(historicalRelief)) {
    const { [key]: _cleared, ...rest } = historicalRelief;
    relief(`history-relief-${key}`, { historicalRelief: rest });
  }
  for (const [id, field] of Object.entries(RELIEF_NUMBERS)) if (field.get() !== null) relief(id, { [field.key]: null });
  for (const [id, value] of Object.entries(territorialReliefDefaults()))
    if (territorialRelief[id] !== value) relief(id, { territorialRelief: { ...territorialRelief, [id]: value } });
  const driving = hh.driving;
  if (driving && effOverride !== null)
    add("driving", "eff", () => ({ ...hh, driving: { ...driving, lPer100km: defaultEff() } }));
  return values;
}
/** Shows another adult's inputs (from a hidden value's Show action). */
function showPerson(person: number) {
  active = person;
  syncAll();
  render();
}
// A saved payable date needs a complete QPP stop. Route its Show action before the topic can inspect the hidden field.
$("advanced-values").addEventListener(
  "click",
  event => {
    const show = closest(event.target, "button[data-show]");
    if (!show || topics.topic !== "retirement") return;
    const label = show.getAttribute("aria-label");
    const owner = configuredValues.retirement.find(
      value => value.id.startsWith("ret-qppPayableFrom-") && label === `Show ${value.label}`,
    )?.owner;
    if (owner === undefined) return;
    const stop = retirementOf(owner)?.qppStop;
    if (!stop || (stop.month !== null && stop.year !== null)) return;

    event.stopImmediatePropagation();
    $("advanced-level").click();
    if (owner !== active) showPerson(owner);
    const field = $(`ret-qppStop-${stop.month === null ? "month" : "year"}`);
    if (!field.checkVisibility()) {
      const group = $("ret-qppStop-field");
      group.classList.add("inspected-field");
      field.addEventListener("blur", () => group.classList.remove("inspected-field"), { once: true });
    }
    field.focus();
  },
  { capture: true },
);
$("tabbar").addEventListener("click", e => {
  const t = closest(e.target, "[data-tab]")?.dataset.tab;
  if (!isTopic(t)) return;
  topics.open(t);
  save();
});

function renderPeople() {
  let html = enginePeople()
    .map((x, i) => {
      const btn = `<button class="person" data-i="${i}" aria-pressed="${i === active}"><b>${NAMES[i]}</b><small>${money(cashOf(x, F))}</small></button>`;
      return i === 0
        ? btn
        : `<span class="person-wrap">${btn}<button type="button" class="person-x" id="remove-partner" aria-label="Remove partner" title="Remove partner">×</button></span>`;
    })
    .join("");
  html +=
    people.length === 1
      ? `<button class="person add" id="add-partner"><b>+ Add partner</b></button>`
      : `<span class="spouse-row"><label class="check"><input type="checkbox" id="spouse-toggle" ${spouse ? "checked" : ""}> Spouse or common-law partner</label><button type="button" class="info" data-tip="Tick for a married or common-law partner. The higher earner can then claim the spouse amount for the lower earner, which shrinks as the lower earner's income rises. Untick for other household members, such as an adult child, to tax them as unrelated individuals." aria-label="About spouse or common-law partner">i</button></span>`;
  $("people").innerHTML = html;
}

const kMoney = (v: number) => (v >= 1000 ? `$${+(v / 1000).toFixed(v >= 100000 ? 0 : 1)}k` : `$${Math.round(v)}`);
const compactAmount = new Intl.NumberFormat("en-CA", { notation: "compact", maximumFractionDigits: 0 });
const compactTick = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  notation: "compact",
  maximumFractionDigits: 1,
});
/** Chart segments: federal, provincial, payroll, withheld, sales, property, fuel and carbon costs,
 *  and the benefits band. Each is also the segment element's class name. */
type Seg = "f" | "p" | "y" | "w" | "s" | "h" | "g" | "c" | "ben";
const SEG_NAMES: Record<Seg, string> = {
  f: "Federal income tax",
  p: "Provincial / territorial income tax",
  y: "CPP/QPP, EI & health premiums",
  w: "Foreign tax withheld",
  s: "Sales tax",
  h: "Property tax",
  g: "Fuel tax",
  c: "Carbon pricing",
  ben: "Benefits and credits",
};
const SEG_KEYS: Exclude<Seg, "ben">[] = ["f", "p", "y", "w", "s", "h", "g", "c"];
const segAmt = (r: Result, c: Seg) =>
  ({
    f: r.fed,
    p: r.prov,
    y: r.payroll,
    w: r.wh,
    s: r.sales,
    h: r.property,
    g: fuelAmt(r),
    c: carbonAmt(r),
    ben: r.benefits,
  })[c];
/** Fuel tax a year (0 for a year without fuel data). */
const fuelAmt = (r: Result) => r.fuel?.total ?? 0;
const carbonAmt = (r: Result) => r.carbon?.total ?? 0;
/** "1,458 litres at 11.99¢ a litre: federal 2.99¢, Ontario 9¢" (year averages), for the chart tip and panel. */
function fuelParts(p: ProvView, r: Result) {
  const f = r.fuel;
  if (!f) return "";
  const parts = [`federal ${cents(f.perLitre.federal)}`, `${p.n} ${cents(f.perLitre.provincial)}`];
  if (f.regionalName) parts.push(`${f.regionalName} ${cents(f.perLitre.regional)}`);
  return `${Math.round(f.litres).toLocaleString("en-CA")} litres at ${cents(f.perLitre.total)} a litre: ${parts.join(", ")}`;
}
/** Tooltip HTML for each chart segment, set on every render. Info buttons use their data-tip text instead. */
const segTips = new WeakMap<Element, string>();
function segTip(p: ProvView, r: Result, c: Seg) {
  const amt = segAmt(r, c);
  const share = r.base > 0 ? amt / r.base : 0;
  const two = people.length === 2;
  const each = (fn: (y: PersonResult) => string) =>
    two ? r.list.map((y, i) => `${NAMES[i]} ${fn(y)}`).join(", ") : fn(r.list[0]);
  let sub = "";
  if (c === "f") {
    sub = `Top federal bracket reached: ${each(y => rateFmt(y.f.marg))}`;
    if (p.qc) sub += `. After the ${rateFmt(F.quebecAbatement)} Quebec abatement`;
  } else if (c === "p") {
    sub = `Top ${p.n} bracket reached: ${each(y => rateFmt(y.pr.marg))}`;
    const { surtax, provReductions } = r.breakdown;
    if (surtax > 0.5) sub += `. Includes ${money(surtax)} ${p.n} surtax`;
    if (p.d.additionalTax)
      sub += `. Includes temporary deficit reduction levy: ${each(y => money(y.breakdown.provincialLevy))}`;
    if (provReductions > 0.5)
      sub += `. After ${money(provReductions)} of ${p.c === "BC" ? "BC tax reduction" : "Ontario tax reduction and LIFT credit"}`;
  } else if (c === "y") {
    const t = r.breakdown.payroll;
    sub = [
      `${p.qc ? "QPP" : "CPP"} ${money(t.cpp)}`,
      `EI ${money(t.ei)}`,
      t.qpip > 0.5 && `QPIP ${money(t.qpip)}`,
      t.ohp > 0.5 && `Ontario Health Premium ${money(t.ohp)}`,
      t.terr > 0.5 && `${p.n} payroll tax ${money(t.terr)}`,
      r.breakdown.healthServicesFund > 0.5 && `Quebec Health Services Fund ${money(r.breakdown.healthServicesFund)}`,
      r.breakdown.householdPremium && `B.C. MSP premiums ${money(r.breakdown.householdPremium.total)}`,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (c === "w") {
    sub = `Withheld abroad on foreign dividends; ${money(r.breakdown.ftc)} of it is credited back against Canadian tax`;
  } else if (c === "s") {
    sub = `${p.d.salesTax.label} on ${money(effSpend())} a month of taxable spending`;
  } else if (c === "h") {
    sub =
      p.c === home && hasPropertyBill()
        ? `${money(r.property)} annual property tax (your bill)`
        : `${propRateFmt(r.propRate, p.c)} on a ${money(ownedValue())} home${p.c === home && propOverride != null ? " (your rate)" : ` (${p.d.propertyTax.city} rate)`}`;
  } else if (c === "g") {
    sub = `${fuelParts(p, r)}, averaged over ${YEAR}`;
  } else if (c === "c") {
    sub = `Gasoline ${money(r.carbon?.gasoline ?? 0)} at ${cents(r.carbon?.perLitre ?? 0)} a litre, averaged over ${YEAR}; estimated household heating ${money(r.carbon?.heating ?? 0)}. Cash rebates are included in benefits and credits`;
  } else if (c === "ben") {
    const parts: string[] = [];
    if (r.ccb > 0.5) parts.push(`Canada Child Benefit ${money(r.ccb)}`);
    if (r.provBen > 0.5) parts.push(`${p.d.childBenefit?.name ?? "Provincial child benefit"} ${money(r.provBen)}`);
    for (const [n, v] of r.credits) parts.push(`${n} ${money(v)}`);
    if (r.breakdown.gisAllowance && r.breakdown.gisAllowance.total > 0.5)
      parts.push(`GIS and Allowance ${money(r.breakdown.gisAllowance.total)}`);
    if (r.breakdown.provincialSupplements && r.breakdown.provincialSupplements.total > 0.5)
      parts.push(`Provincial seniors' supplements ${money(r.breakdown.provincialSupplements.total)}`);
    if (r.breakdown.publicPensionTaxFreePayments)
      parts.push(`Tax-free OAS one-time payment ${money(r.breakdown.publicPensionTaxFreePayments)}`);
    sub = `${parts.join(" · ")}. Netted off the tax above`;
  }
  return `<b>${p.n} · ${SEG_NAMES[c]}</b><span class="t-num">${c === "ben" ? "−" : ""}${money(amt)} a year · ${pct(share)} of income</span>
    <span class="t-sub">${sub}.</span>
    <span class="t-sub t-num">Net total: ${money(r.total)} · ${pct(r.avg)} of income</span>`;
}

// Tax breakdown: the stacked components lead beside the desktop editor; on phones, where the plot is pinned above the
// editor, net bars lead (the CSS stacks the workspace at the same width). A choice made here holds for the visit.
const stacked = matchMedia("(max-width: 859px)");
const composition = $<HTMLInputElement>("show-composition");
let compositionChosen = false;
composition.checked = !stacked.matches;
composition.addEventListener("change", () => {
  compositionChosen = true;
  render();
});
stacked.addEventListener("change", () => {
  if (compositionChosen) return;
  composition.checked = !stacked.matches;
  render();
});
const chartOptions = $<HTMLDetailsElement>("chart-key");
document.addEventListener("click", e => {
  if (e.target instanceof Node && !chartOptions.contains(e.target)) chartOptions.open = false;
});
$("chart-history").addEventListener("click", () => {
  chartOptions.open = false;
  $("view-history").click();
  $("view-history").focus();
});
chartOptions.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    chartOptions.open = false;
    qs(chartOptions, "summary").focus();
  }
});
let narrowPlot = $("results").clientWidth <= 520;
const RELIEF_STATE = {
  modelled: "",
  incomplete: "Incomplete",
  "not-modelled": "Not modelled",
  "city-bill-required": "Default city bill only",
} as const;
/** Shows the property-relief controls the home province's data for this year needs. Any year of data having relief
 *  shows the section, so a year without it says why (the year tooltip) rather than silently dropping the controls. */
function renderRelief(relief: Result["breakdown"]["propertyRelief"]) {
  const anyYear = Object.values(years).some(yr => yr.provinces.find(p => p.code === home)?.propertyRelief?.length);
  const programs = reliefPrograms().length > 0;
  const bill = hasPropertyBill();
  const net = netBill();
  const show = (id: string, on: boolean) => {
    $(id).hidden = !on;
  };
  show("relief", anyYear || home === "NB" || home === "PE");
  show("relief-none-field", home === "NB" || home === "PE");
  show("relief-tips", programs || !!byCode(home)?.d.propertyRelief?.length);
  const yt = hasProgram("yukon-home-owners-grant");
  const nt = hasProgram("nwt-yellowknife-senior-property-relief");
  show("relief-yukon-wrap", yt);
  show("relief-yellowknife-wrap", nt);
  show("relief-nunavut-wrap", home === "NU" && !!byCode(home)?.d.propertyRelief?.length);
  for (const key of Object.keys(TERRITORIAL_RELIEF_OPTIONS)) {
    show(`relief-${key}-field`, key === "nwtOwnership" ? nt && !bill && propOverride == null : yt);
    $<HTMLSelectElement>(key).value = territorialRelief[key];
  }
  show("relief-yukon-days-field", yt && territorialRelief.yukonResidence === "days");
  show("relief-basis-field", programs && bill);
  show("relief-bc-field", hasProgram("bc-home-owner-grant"));
  show(
    "relief-school-field",
    hasProgram("mb-homeowners-school-tax-credit") ||
      hasProgram("mb-education-property-senior-occupancy") ||
      hasProgram("mb-education-property-senior-school-tax"),
  );
  show("relief-ontario-wrap", hasProgram("ontario-senior-homeowners-property-grant"));
  show("relief-ns-wrap", hasProgram("ns-senior-property-rebate") || hasProgram("ns-senior-property-rebate-january"));
  show("relief-halifax-wrap", hasProgram("halifax-low-income-property-exemption"));
  show("relief-stjohns-wrap", hasProgram("stjohns-senior-property-reduction"));
  show(
    "relief-survivor-field",
    hasProgram("ns-senior-property-rebate") ||
      (hasProgram("toronto-co-operative-housing-property-tax-grant") && tenure === "rent") ||
      (hasProgram("stjohns-senior-property-reduction") && !bill && propOverride == null),
  );
  const survivorParent =
    hasProgram("toronto-co-operative-housing-property-tax-grant") && tenure === "rent" ? $("rent-body") : $("relief");
  if ($("relief-survivor-field").parentElement !== survivorParent)
    survivorParent.appendChild($("relief-survivor-field"));
  $<HTMLInputElement>("survivor-allowance").checked = survivorAllowance;
  const halifax = relief?.lines.find(l => l.program === "halifax-low-income-property-exemption");
  const halifaxRule = byCode(home)?.d.propertyRelief?.find(r => r.program === "halifax-low-income-property-exemption");
  const halifaxTip = $("relief-tip-halifax");
  halifaxTip.dataset.baseTip ??= halifaxTip.dataset.tip;
  halifaxTip.dataset.tip = halifaxTip.dataset.baseTip;
  if (halifaxRule?.params.assessmentLimit === null) {
    halifaxTip.dataset.tip = `${halifaxRule.name} applies only to the default reference-city bill. It uses prior-year income of all adult residents, including roommates, with AO10 exclusions, rather than AFNI. Current gross incomes stand in for that income; exclusions are not modelled. Unrepresented adult incomes leave it Incomplete. No assessment cap applies. The published table floors the remaining tax after the exemption, rather than deducting the floor from every scheduled maximum.`;
  }
  if (halifax?.status === "incomplete" && halifax.eligible.tableAward !== undefined) {
    const qualified = (n: number | null | undefined) =>
      `$${(n ?? 0).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    halifaxTip.dataset.tip += ` Your qualified award: guide ${qualified(halifax.eligible.tableAward)}, AO10 ${qualified(halifax.eligible.orderAward)}. Neither is counted pending clarification.`;
  }
  const nsRule = byCode(home)?.d.propertyRelief?.find(r => r.program === "ns-senior-property-rebate");
  if (nsRule) {
    const q = nsRule.params;
    $("relief-tip-ns").dataset.tip =
      `NS's ${YEAR} rebate is ${rateFmt(q.rate)} of eligible ${YEAR - 1} residential tax paid in full, up to ${money(q.maximum)}, after municipal exemptions. It requires GIS receipt at ${q.seniorAge}+ during ${YEAR - q.gisAgeYearOffset}, or ordinary spousal Allowance at ${q.allowanceAge}–${q.seniorAge - 1}, using the federal benefit calculation. Confirmed Allowance for the Survivor at ${q.allowanceAge}–${q.seniorAge - 1} also qualifies through the separate receipt attestation. Registered ownership and principal residence are assumed. A default Halifax estimate uses the ${YEAR - 1}/${String(YEAR).slice(-2)} exemption for that prior bill, separately from the current city award. The rebate is paid separately, never on the tax bill.`;
  }
  show("relief-toronto-prior-field", torontoInputs());
  show("relief-toronto-carryover-field", torontoInputs());
  for (const f of ["years", "potential", "preceding", "others"])
    show(
      `relief-qc-${f}-field`,
      hasProgram("qc-senior-municipal-tax-increase-grant") ||
        hasProgram("qc-senior-municipal-tax-increase-grant-legacy-carryover"),
    );
  const toronto = byCode(home)?.d.propertyRelief?.find(
    r =>
      r.program === "toronto-property-tax-increase-cancellation" ||
      r.program === "toronto-property-tax-increase-cancellation-pre2020-ownership",
  );
  if (toronto) {
    const q = toronto.params;
    $("relief-tip-toronto-prior").dataset.tip =
      `Toronto cancels a low-income senior's property tax increase on the default reference-city bill only. Leave blank to estimate a first-time claimant's increase from the City's ${rateFmt(q.firstTimeIncreaseRate)} rate increase. Enter last year's bill to use the real increase. The City tests combined gross income of ${money(q.incomeLimit)} or less and an assessment of ${money(q.assessmentLimit)} or less; home value stands in for the assessment.`;
  }
  const quebec = byCode(home)?.d.propertyRelief?.find(
    r =>
      r.program === "qc-senior-municipal-tax-increase-grant" ||
      r.program === "qc-senior-municipal-tax-increase-grant-legacy-carryover",
  );
  if (quebec) {
    const q = quebec.params;
    $("relief-tip-qc-years").dataset.tip =
      `Quebec's grant to offset a municipal tax increase needs ${q.ageAtPriorYearEnd} or over and ${q.ownershipYears} consecutive years of ownership at December 31 of the year before the bill (a spouse's earlier ownership counts), and family income of ${money(q.familyIncomeLimit)} or less (line 275, both spouses). This year's income and age stand in for the previous year's, so the grant is an estimate. Without the years it shows as incomplete.`;
  }
  for (const id of BILL_RELIEF) show(`relief-applied-${id}-field`, net && hasProgram(id) && reliefCanBeOnBill(id));
  for (const f of HISTORY_RELIEF_FIELDS) {
    show(`history-relief-${f.key}-field`, hasProgram(f.program));
    const input = $<HTMLInputElement | HTMLSelectElement>(`history-relief-${f.key}`);
    if (document.activeElement !== input) input.value = String(historicalRelief[f.key] ?? (f.numeric ? "" : "unknown"));
  }
  if (hasProgram("ns-senior-property-rebate-january"))
    $("relief-tip-ns").dataset.tip =
      `NS's ${YEAR} rebate uses paid ${YEAR - 1} residential tax after municipal exemptions. The applicant must have been 65 in the preceding year and eligible for GIS or Allowance in January. Confirm January eligibility separately; annual GIS receipt alone cannot establish it. The prior Halifax exemption is used for a default-city bill. It is paid separately, never on the tax bill.`;
  $("relief-tip-years").dataset.tip =
    "Property-tax relief covers 2019–2026 where a program existed. Alberta has no historical program in 2019–2024. Nunavut's separate Iqaluit and general-area awards remain not modelled. Historical Manitoba credits use their statutory formulas; missing advance or January eligibility facts leave the affected relief incomplete. Co-operative housing relief is available for Toronto in 2024 with confirmed eligibility.";
  const set = (id: string, value: string) => {
    const el = $<HTMLInputElement>(id);
    if (document.activeElement !== el) el.value = value;
  };
  $<HTMLSelectElement>("property-bill-basis").value = propertyBillBasis;
  $<HTMLSelectElement>("bc-region").value = bcNorthernRural ? "rural" : "metro";
  set("school-tax", schoolTax === null ? "" : schoolTax.toLocaleString("en-CA", { maximumFractionDigits: 2 }));
  for (const [id, v] of Object.entries(RELIEF_NUMBERS)) set(id, v.get() === null ? "" : String(v.get()));
  for (const id of BILL_RELIEF) {
    const v = propertyReliefApplied[id];
    set(`relief-applied-${id}`, v === undefined ? "" : v.toLocaleString("en-CA", { maximumFractionDigits: 2 }));
  }
  $("school-tax-label").textContent = net ? "School tax after the advance" : "School tax on your bill";
}
function render() {
  const revision = ++renderRevision;
  void renderPage(revision).catch(error => {
    if (revision !== renderRevision) return;
    // Keep using the pending view's visibility rules until a successful render replaces these results.
    hideTip();
    document.body.dataset.calculating = "true";
    $("calculation-status").textContent = "Calculation unavailable";
    $("advanced-values").setAttribute("aria-busy", "false");
    for (const id of ["province-view", "history-view", "detail"]) $(id).setAttribute("aria-busy", "false");
    console.error(error);
  });
}

/** Run comparisons after publishing the chart. Only the current edit may evaluate its input builders or publish badges. */
async function updateBadges(revision: number, alternatives: AdvancedAlternatives, current: string, res: Row[]) {
  if (revision !== renderRevision) return;
  try {
    const withoutValue: Record<string, Household> = {};
    for (const [key, build] of Object.entries(alternatives)) {
      const without = build();
      if (JSON.stringify(without) !== current) withoutValue[key] = without;
    }
    if (Object.keys(withoutValue).length) {
      const answer = await badgeCalculator.calculate({
        kind: "badges",
        year: Y,
        withoutValue,
        baseline: res.map(({ r }) => ledgerAmounts(r)),
      });
      if (revision !== renderRevision || answer?.kind !== "badges") return;
      topics.activeValues = new Set(answer.activeValues);
    } else {
      badgeCalculator.cancel();
      topics.activeValues = new Set();
    }
    topics.render();
  } catch (error) {
    if (revision === renderRevision) console.error("Saved value comparison failed", error);
  } finally {
    if (revision === renderRevision) $("advanced-values").setAttribute("aria-busy", "false");
  }
}

async function renderPage(revision: number) {
  // Editors follow the newest input immediately; only calculated ledgers wait for the worker.
  renderPeople();
  if (DRIVING) renderDrivingInputs();
  $("ded-label").textContent = people.length === 2 ? `${active ? "Partner's" : "Your"} deductions` : "Deductions";
  $("ded-total").textContent = money(deductionsOf(me()));
  renderPortfolio();
  retirement.sync();
  senior.sync();
  publicPensions.sync();
  paintCg();
  setProvinceFlag($<HTMLImageElement>("home-flag"), home);
  setProvinceFlag($<HTMLImageElement>("dest-flag"), dest);
  const historyOpen = resultsView === "history";
  const nationwide = resultsView === "nationwide";
  const homeContainer = $(historyOpen ? "history-home" : "benchmark-home");
  if ($("home-picker").parentElement !== homeContainer) homeContainer.prepend($("home-picker"));
  $("single-year-header").hidden = historyOpen;
  qs($("single-year-header"), ".chart-heading").hidden = !nationwide;
  $("home-score").hidden = $("dest-score").hidden = !nationwide;
  $("cmp-eyebrow").hidden = resultsView !== "detail";
  $("history-view").hidden = !historyOpen;
  $("province-view").hidden = !nationwide;
  $("detail").hidden = resultsView !== "detail";
  $("notes").hidden = historyOpen;
  yearSelect.disabled = historyOpen;
  $("view-provinces").setAttribute("aria-pressed", String(nationwide));
  $("view-history").setAttribute("aria-pressed", String(historyOpen));
  $("view-detail").setAttribute("aria-pressed", String(resultsView === "detail"));
  $("history-real").setAttribute("aria-pressed", String(historyMode === "real"));
  $("history-nominal").setAttribute("aria-pressed", String(historyMode === "nominal"));
  // Ask the engine for effective adults, including a spouse with no separate income entry, and for age counts.
  benefitCounts = undefined;
  // This pass needs only effective adults and their original earnings, never tax optimization/marginals.
  const base = householdAtPensionElection(Y, prov(home).d, inputs(false), { federal: 0 });
  care.configureView(
    base.list.map(p => childcareEarnings(p.x)),
    kids,
    YEAR,
    home === "QC",
  );
  const ageProfile = care.benefitAgeProfile();
  if (ageProfile) {
    const counts = childcareOf(
      F,
      { ...inputs(false), childcare: ageProfile },
      base.list.map(p => p.x),
    ).childCounts;
    if (counts) {
      benefitCounts = counts;
      under6 = counts.under6;
    }
  }
  const hh = inputs();
  const current = JSON.stringify(hh);
  const householdKey = `${YEAR}:${current}`;
  const alternatives: AdvancedAlternatives = {};
  configuredValues = advancedValues(hh, alternatives);
  const hasBadges = Object.keys(alternatives).length > 0;
  if (!hasBadges || householdKey !== badgeHouseholdKey) badgeCalculator.cancel();
  badgeHouseholdKey = householdKey;
  $("advanced-values").setAttribute("aria-busy", String(hasBadges));
  topics.activeValues = undefined;
  topics.render();
  const provinceJob: ProvinceJob = { kind: "provinces", year: Y, household: hh };
  const showGisAllowance = visibleSeniorBenefitPeople(hh.people, spouse).some(p => p.gis || p.allowance);
  const hasVisibleBenefitDraft = visibleSeniorBenefitPeople(people, spouse).some(hasSeniorBenefits);
  const latest = years[availableYears[0]];
  const hiddenAllowanceForHistory =
    historyOpen &&
    !hasVisibleBenefitDraft &&
    !hasSpousalAllowanceControl(people, spouse) &&
    people.some(p => p.allowance) &&
    availableYears.some(year => enginePeople(years[year]).some(p => p.allowance));
  const seniorBenefitsForHistory = hasVisibleBenefitDraft || hiddenAllowanceForHistory;
  const offThread = spouse && adults >= 2 && people.some(x => x.retirementIncome?.some(r => r.amount > 0));
  const inputForHistory = (data: typeof Y): Household => {
    const rowPeople = enginePeople(data);
    return {
      ...inputs(),
      people: rowPeople,
      childcare: care.claimInput(base.list.map((_, i) => (rowPeople[i] ? childcareEarnings(rowPeople[i]) : 0))),
    };
  };
  const busy = (pending: boolean) => {
    if (pending) hideTip();
    document.body.dataset.calculating = String(pending);
    for (const id of ["province-view", "history-view", "detail"]) $(id).setAttribute("aria-busy", String(pending));
    $("calculation-status").textContent = pending ? "Calculating…" : "";
  };
  let res: Row[];
  let historyResult: RetirementHistory | undefined;
  if (offThread) {
    busy(true);
    save();
    const answer = await calculator.calculate(provinceJob);
    if (revision !== renderRevision || !answer || answer.kind !== "provinces") return;
    res = P.map((p, i) => ({ p, r: answer.results[i].r }));
    if (historyOpen) {
      const comparison = await calculator.calculate({
        kind: "history",
        years: Object.values(years),
        cpi,
        retirement: retirements,
        inputs: Object.fromEntries(Object.values(years).map(y => [y.year, inputForHistory(y)])),
        home,
        mode: historyMode,
        selfEmployment: people.some(p => p.selfEmployment !== undefined),
        seniorIncome: people.some(p => p.retirementIncome !== undefined),
        publicPensions: people.some(hasPublicPensions),
        seniorBenefits: seniorBenefitsForHistory,
      });
      if (revision !== renderRevision || !comparison || comparison.kind !== "history") return;
      historyResult = comparison.comparison;
    }
  } else {
    calculator.cancel();
    if (lastProvinceCalculation?.key !== householdKey)
      lastProvinceCalculation = { key: householdKey, answer: calculateProvinces(provinceJob) };
    const { answer } = lastProvinceCalculation;
    res = P.map((p, i) => ({ p, r: answer.results[i].r }));
  }
  if (historyOpen)
    renderHistory(
      inputForHistory,
      retirements,
      home,
      historyMode,
      people.some(p => p.selfEmployment !== undefined),
      selfEmploymentGate(
        retirementPeople(years[availableYears[0]]),
        years[availableYears[0]],
        selfEmploymentYears(Object.values(years)),
      ),
      people.some(p => p.retirementIncome !== undefined),
      seniorGate(
        retirementPeople(years[availableYears[0]]),
        years[availableYears[0]],
        seniorYears(Object.values(years)),
        retirements.some(retirementActive),
      ),
      people.some(hasPublicPensions),
      publicPensionGate(
        retirementPeople(years[availableYears[0]]),
        years[availableYears[0]],
        publicPensionYears(Object.values(years)),
      ),
      seniorBenefitsForHistory,
      [
        seniorBenefitGate(visibleBenefitDrafts(latest), latest, seniorBenefitYears(Object.values(years)), retirements),
        hiddenAllowanceForHistory
          ? `${hiddenAllowanceNote} History limits the comparison to years with GIS and Allowance data so those programs can use the saved value.`
          : "",
      ]
        .filter(Boolean)
        .join(" "),
      historyResult,
    );
  const usd = metric === "usd";
  const afterTax = metric === "after-tax";
  const showStack = composition.checked && !afterTax;
  $("results").classList.toggle("net-view", !showStack);
  $("results").classList.toggle("after-tax-view", afterTax);
  $("province-view").setAttribute("aria-label", afterTax ? "After-tax income by province" : "Blended rate by province");
  $("breakdown-option").hidden = afterTax;
  $("after-tax-breakdown-note").hidden = !afterTax;
  const rankLabel = afterTax ? "Best first" : "Lowest first";
  $("sort-rate").textContent = rankLabel;
  const measure = afterTax ? "Annual after-tax income" : usd ? "Annual net tax" : "Net share of income";
  const display = showStack ? "Tax components" : measure;
  $("plot-caption").textContent = `${display} · ${YEAR} · ${sort === "rate" ? rankLabel : "West to east"}`;
  const val = (r: Result) => (afterTax ? r.breakdown.left : usd ? r.total : r.avg);
  const top = (r: Result) => (usd ? r.gross : r.grossAvg); // height of a tax breakdown column
  // Include both zero and the most negative bar, if any.
  let lo = 0,
    hi: number,
    ticks: number[] = [];
  const minNet = Math.min(0, ...res.map(x => val(x.r)));
  if (usd || afterTax) {
    const maxValue = Math.max(1, ...res.map(x => (afterTax ? val(x.r) : x.r.gross)));
    const step =
      [500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 200000, 250000, 500000].find(
        st => Math.ceil((maxValue * 1.04) / st) + Math.ceil((-minNet * 1.04) / st) <= 6,
      ) || (afterTax ? Math.max(1e6, 10 ** Math.ceil(Math.log10((maxValue - minNet) / 4))) : 1e6);
    hi = Math.ceil((maxValue * 1.04) / step) * step;
    lo = -Math.ceil((-minNet * 1.04) / step) * step;
    for (let t = lo; t <= hi + 1e-6; t += step) ticks.push(t);
  } else {
    hi = axisMax(Math.max(...res.map(x => x.r.grossAvg)));
    lo = minNet < 0 ? -Math.ceil((-minNet + 0.01) * 10) / 10 : 0;
    for (let i = Math.round(lo * 10); i <= Math.round(hi * 10); i++) ticks.push(i / 10);
    if (hi - ticks[ticks.length - 1] > 0.051) ticks.push(hi); // skip an end label that would crowd the last 10% mark
  }
  const span = hi - lo,
    pos = (v: number) => ((v - lo) / span) * 100;
  const yLabel = (t: number) => {
    if (afterTax) return compactTick.format(t).replace("-", "−");
    if (Math.abs(t) < 1e-9) return usd ? "$0" : "0%";
    const sign = t < 0 ? "−" : "";
    return usd ? sign + kMoney(Math.abs(t)) : `${sign}${Math.round(Math.abs(t) * 100)}%`;
  };
  $("cc-y").innerHTML =
    ticks.map(t => `<span style="top:calc(var(--plot-h) * ${1 - (t - lo) / span})">${yLabel(t)}</span>`).join("") +
    `<span class="key" style="top:calc(var(--plot-h) + 24px + var(--flag-row))">marg.</span>`;
  $("cc-grid").innerHTML = ticks
    .map(t => `<i class="${Math.abs(t) < 1e-9 ? "base" : ""}" style="bottom:${pos(t)}%"></i>`)
    .join("");

  // Lower tax or higher after-tax income first, with west-to-east ties.
  const direction = afterTax ? -1 : 1;
  const order = [...res].sort((a, b) => (sort === "rate" ? direction * (val(a.r) - val(b.r)) : 0) || a.p.geo - b.p.geo);
  let longestNegativeLabel = 0;
  order.forEach(({ p, r }) => {
    const el = $(`col-${p.c}`);
    colsEl.appendChild(el);
    const net = val(r);
    const netBar = qs(el, ".net-bar");
    netBar.style.bottom = `${pos(Math.min(0, net))}%`;
    netBar.style.height = `${(Math.abs(net) / span) * 100}%`;
    const description = afterTax
      ? `${p.n} · Total income ${money(r.cash)} · Net tax ${money(r.total)} · After-tax income ${money(net)}`
      : `${p.n} · ${money(r.total)} net tax · ${pct(r.avg)} of income · ${pct(r.marg)} marginal`;
    const inspect = qs(el, ".code");
    inspect.setAttribute("aria-label", `${p.c}${p.qc ? "†" : ""} · ${description}`);
    segTips.set(inspect, description);
    segTips.set(netBar, description);
    if (!afterTax) {
      const stack = qs(el, ".stack");
      stack.style.bottom = `${pos(0)}%`;
      stack.style.height = `${(Math.max(0, top(r)) / span) * 100}%`;
      let last: Seg = "f";
      SEG_KEYS.forEach(c => {
        const seg = qs(el, `.${c}`),
          v = segAmt(r, c);
        seg.style.height = `${r.gross > 0 ? (v / r.gross) * 100 : 0}%`;
        segTips.set(seg, segTip(p, r, c));
        if (v > 0.5) last = c;
      });
      for (const c of SEG_KEYS) qs(el, `.${c}`).classList.toggle("end", c === last);
      // Benefits are a band from the net level up to the top of the column.
      const ben = qs(el, ".ben");
      ben.style.bottom = `${pos(net)}%`;
      ben.style.height = `${((top(r) - net) / span) * 100}%`;
      ben.hidden = r.benefits < 0.5;
      segTips.set(ben, segTip(p, r, "ben"));
    }
    const cv = qs(el, ".cv");
    cv.textContent = afterTax
      ? `${net < 0 ? "−" : ""}${narrowPlot ? "" : "$"}${compactAmount.format(Math.abs(net))}`
      : narrowPlot
        ? usd
          ? `${(r.total < 0 ? "−" : "") + Math.round(Math.abs(r.total) / 1000)}k`
          : (r.avg * 100).toFixed(1)
        : usd
          ? r.total < 0
            ? `−${kMoney(-r.total)}`
            : kMoney(r.total)
          : pct(r.avg);
    // Tax labels go below the benefit band when benefits exceed tax.
    const negative = !afterTax && net < 0;
    cv.classList.toggle("is-negative", negative);
    const labelTop = showStack ? top(r) : net;
    cv.style.setProperty("--value-position", `${pos(negative ? net : Math.max(0, labelTop))}%`);
    if (negative) longestNegativeLabel = Math.max(longestNegativeLabel, cv.textContent.length);
    qs(el, ".cm").textContent = narrowPlot ? (r.marg * 100).toFixed(1) : pct(r.marg);
    el.classList.toggle("is-home", p.c === home);
    el.classList.toggle("is-dest", p.c === dest);
    qs(el, ".tag").textContent = p.c === home ? "home" : p.c === dest ? "dest." : "";
    const roleLabel = p.c === home ? " (home)" : p.c === dest ? " (destination)" : "";
    const summary = afterTax
      ? `after-tax income ${money(net)}`
      : `net ${pct(r.avg)} of income, marginal ${pct(r.marg)}, total ${money(r.total)}${r.benefits > 0.5 ? ` after ${money(r.benefits)} of ${r.breakdown.gisAllowance || r.breakdown.provincialSupplements || r.breakdown.publicPensionTaxFreePayments ? "benefits and credits" : "child benefits"}` : ""}`;
    el.setAttribute("aria-label", `${p.n}${roleLabel}: ${summary}`);
  });
  chartEl.style.setProperty("--negative-label-length", String(longestNegativeLabel));
  if (tipFor && segTips.get(tipFor) && tipFor.closest(".col")) showTip(tipFor); // keep an open segment tip current

  const two = people.length === 2,
    x = counted();
  const H = rowFor(res, home);
  const totalInc = H.r.cash;
  const anyBen = res.some(y => y.r.benefits > 0.5);
  $("chart-title").textContent = afterTax
    ? `After-tax income · ${money(totalInc)} total income`
    : usd
      ? `${two || adults > 1 || kids > 0 ? "Household tax" : "Tax"} on ${money(totalInc)}${anyBen ? ", after benefits" : ""}`
      : `${two || adults > 1 || kids > 0 ? "Household tax" : "Tax"} rate on ${money(totalInc)}${anyBen ? ", after benefits" : ""}`;
  $("income-label").textContent = two ? `${active ? "Partner's" : "Your"} employment income` : "Employment income";
  const rm = H.r.me.breakdown.rrspRoom;
  $("max-rrsp").textContent = `Use estimate ${money(rm)}`;
  $("max-rrsp").setAttribute("aria-pressed", String(rm > 0 && x.rrsp === rm));
  $("other-title").textContent = two ? `${active ? "Partner's" : "Your"} other income` : "Other income";
  const portfolio = portfolioOf(active);
  const bondInterest = portfolio?.view === "portfolio" ? portfolioAmounts(portfolio).interest : 0;
  $("other-sum").textContent =
    (x.oth ?? 0) > 0
      ? `${money(x.oth ?? 0)} a year${bondInterest > 0 ? `, including ${money(bondInterest)} bond interest` : ""}`
      : "none added";
  $("invest-title").textContent = two ? `${active ? "Partner's" : "Your"} investment income` : "Investment income";
  const setAside = portfolio?.view === "portfolio" && [me().ed, me().nd, me().fd].some(v => v > 0);
  const investParts = [
    x.cg > 0 && `${money(x.cg)} net gains`,
    x.cg < 0 && `${money(-x.cg)} net loss`,
    x.ed && `${money(x.ed)} eligible div.`,
    x.nd && `${money(x.nd)} non-eligible div.`,
    x.fd && `${money(x.fd)} foreign div.`,
    bondInterest > 0 && `${money(bondInterest)} bond interest`,
    setAside && "Manual dividends not counted",
  ].filter(Boolean);
  $("invest-sum").textContent = investParts.length ? investParts.join(" · ") : "none added";
  $("legend-wh").hidden = !(enginePeople().some(y => y.fd > 0) && whRate > 0);
  $("legend-sales").hidden = !(effSpend() > 0);
  $("legend-prop").hidden = !(ownedValue() > 0);
  $("legend-fuel").hidden = !res.some(y => fuelAmt(y.r) > 0.5);
  $("legend-carbon").hidden = !res.some(y => carbonAmt(y.r) > 0.5);
  $("legend-ben").hidden = !anyBen;
  // Refundable credits panel: the home province's credits
  $<HTMLInputElement>("cred-toggle").checked = useCredits;
  $("cred-state").textContent = useCredits ? "Netted off tax" : "Not counted";
  const hc = H.r.credits;
  $("cred-sum").textContent = !useCredits
    ? "not counted"
    : H.r.refund > 0.5
      ? `${money(H.r.refund)} a year in ${H.p.n}`
      : `none at this income in ${H.p.n}`;
  // A relief program that cannot be computed shows its status as text, never as $0.
  const reliefStates = (useCredits ? (H.r.breakdown.propertyRelief?.lines ?? []) : [])
    .filter(l => l.status !== "modelled")
    .map(l => [l.name, RELIEF_STATE[l.status]] as const);
  const stateRows = reliefStates
    .map(([n, text]) => `<tr class="muted"><td>${n}</td><td class="r state">${text}</td></tr>`)
    .join("");
  $("cred-list").innerHTML = !useCredits
    ? ""
    : hc.length
      ? hc.map(([n, v]) => `<tr><td>${n}</td><td class="r">${money(v)}</td></tr>`).join("") +
        stateRows +
        `<tr class="sum"><td>${H.p.n} total</td><td class="r">${money(H.r.refund)}</td></tr>`
      : stateRows ||
        `<tr class="muted"><td>No refundable credits in ${H.p.n} at this income${prov(home).d.creditsUseRent && ownedValue() === 0 && rentPaid() === 0 ? " (enter rent for rent-based credits)" : ""}</td><td class="r">$0</td></tr>`;
  $<HTMLInputElement>("adults").value = String(adults);
  $("adults-val").textContent = String(adults);
  $<HTMLInputElement>("kids").value = String(kids);
  $("kids-val").textContent = String(kids);
  $("u6").hidden = kids === 0;
  $<HTMLInputElement>("u6").value = String(under6);
  $("u6-val").hidden = kids === 0;
  $("u6-val").textContent = `${under6} under 6`;
  $<HTMLInputElement>("kids").disabled = false;
  $<HTMLInputElement>("u6").disabled = care.detailedAges;
  $("kids").title = care.detailedAges ? "Number of children or dependants in the childcare details." : "";
  $("u6").title = care.detailedAges
    ? "The under-6 count comes from the ages in Childcare details."
    : "Children under 6";
  const childrenTip = document.querySelector<HTMLElement>('[data-note="children"]');
  if (childrenTip)
    childrenTip.dataset.tip = care.detailedAges
      ? "The Children count matches the detailed child or dependant rows. Benefit eligibility is calculated separately from their year-end ages, including when childcare costs are zero. Edit retained ages in Children's ages. Adjust Children to change the number of rows; zero hides and deactivates childcare while retaining its saved inputs."
      : aggregateChildrenTip;
  // Track fill: slate up to the under-6 count, purple from there to the number of children
  const at = (q: number) => `calc(9px + (100% - 18px) * ${q / 6})`;
  $("kids-track").style.background =
    kids === 0
      ? ""
      : `linear-gradient(to right, var(--fed) 0 ${at(under6)}, var(--sales) ${at(under6)} ${at(kids)}, var(--rule) ${at(kids)} 100%)`;
  $("prop-sum").textContent = hasPropertyBill()
    ? `${money(H.r.property)} a year (your bill)`
    : ownedValue() > 0
      ? `${money(H.r.property)} a year on a ${money(ownedValue())} home`
      : "not included";
  const billInput = $<HTMLInputElement>("property-tax-bill");
  if (document.activeElement !== billInput)
    billInput.value =
      propertyTaxBill === null ? "" : propertyTaxBill.toLocaleString("en-CA", { maximumFractionDigits: 2 });
  $("property-tax-bill-reset").hidden = propertyTaxBill === null;
  $<HTMLInputElement>("pr-rate").disabled = hasPropertyBill();
  $<HTMLButtonElement>("pr-reset").disabled = hasPropertyBill();
  if (document.activeElement !== $("pr-rate"))
    $<HTMLInputElement>("pr-rate").value = String(propertyPercent(propRate(home), 3, home));
  $("pr-note").textContent =
    propOverride != null
      ? `Your rate (${prov(home).d.propertyTax.city} is ${propRateFmt(prov(home).d.propertyTax.rate)})`
      : `${prov(home).d.propertyTax.city} ${YEAR} rate`;
  $("pr-reset").hidden = propOverride == null;
  renderRelief(H.r.breakdown.propertyRelief);
  for (const b of document.querySelectorAll<HTMLElement>("[data-tenure]"))
    b.setAttribute("aria-pressed", String(b.dataset.tenure === tenure));
  $("own-body").hidden = tenure !== "own";
  $("rent-body").hidden = tenure !== "rent";

  const benchmark = (r: Result) => (usd || afterTax ? money(val(r)) : pct(val(r)));
  const homeScore = benchmark(H.r);
  const destScore = benchmark(rowFor(res, dest).r);
  $("home-score").textContent = homeScore;
  $("dest-score").textContent = destScore;
  $("pin-scores").textContent = `${home} ${homeScore} · ${dest} ${destScore}`;
  const exclusions = creditExceptions();
  const noticeAnchor = historyOpen
    ? $("history-home")
    : nationwide
      ? qs($("results"), ".plot-tools")
      : $("single-year-header");
  if (noticeAnchor.nextElementSibling !== $("credit-notice")) noticeAnchor.after($("credit-notice"));
  $("credit-notice").textContent = exclusions;
  $("credit-notice").hidden = !exclusions;
  $("credit-summary").textContent = exclusions || "Included";
  // Topic summaries: what each topic holds, in a few words. Other income and Retirement cover both adults.
  const incomes = H.r.list.map(person => person.breakdown.netIncome);
  const sum = (keys: (keyof (typeof incomes)[number])[]) =>
    incomes.reduce((total, n) => total + keys.reduce((t, k) => t + (n[k] ?? 0), 0), 0);
  const otherAmt = sum(["oth", "selfEmployment"]) + H.r.invAmt;
  $("tab-income-sum").textContent =
    H.r.hasInv || otherAmt > 0 ? (otherAmt < 0 ? `−${kMoney(-otherAmt)}` : kMoney(otherAmt)) : "Business & investments";
  const pensions = sum(["retirementIncome", "oas", "cppQpp", "oasOneTimeTaxable"]);
  const aged = retirements.some(retirementActive);
  // A birth date the retirement inputs need but don't have yet: say which part is missing, and whose.
  const incomplete = people.findIndex((person, i) => {
    const entry = retirementOf(i);
    return (
      (entry || person.oas || person.gis || person.allowance || needsReceiptAge(person)) && !retirementActive(entry)
    );
  });
  const birth = retirementOf(incomplete);
  const missing = birth?.birthYear
    ? "Birth month needed"
    : birth?.birthMonth
      ? "Birth year needed"
      : "Birth date needed";
  $("tab-retirement-sum").textContent =
    incomplete >= 0
      ? `${people.length > 1 ? `${NAMES[incomplete]} · ` : ""}${missing}`
      : pensions > 0
        ? `${kMoney(pensions)}${aged ? " + age" : ""}`
        : aged
          ? "Age set"
          : "Age & pensions";
  const children = kids ? ` + ${kids} ${kids === 1 ? "child" : "children"}` : "";
  $("tab-family-sum").textContent =
    `${adults} adult${adults === 1 ? "" : "s"}${children} · ${kMoney(effSpend())}/mo${exclusions ? ` · ${exclusions}` : ""}`;
  $("tab-home-sum").textContent =
    ownedValue() > 0
      ? `${kMoney(ownedValue())} home`
      : hasPropertyBill()
        ? `${kMoney(H.r.property)} tax`
        : rentPaid() > 0
          ? `${kMoney(rentPaid())}/mo rent`
          : "not set";
  if (DRIVING) renderDriving(H);
  for (const value of chartMetrics) $(`m-${value}`).setAttribute("aria-pressed", String(metric === value));
  care.render(H.r);
  $<HTMLSelectElement>("wh").value = String(whRate);
  renderRetirement(H);
  const benefitNotice = $("senior-benefit-gate");
  benefitNotice.textContent = seniorBenefitGate(
    visibleBenefitDrafts(),
    Y,
    seniorBenefitYears(Object.values(years)),
    retirements,
  );
  benefitNotice.hidden = historyOpen || !benefitNotice.textContent;
  const publicNotice = $("public-pension-gate");
  publicNotice.textContent = publicPensionGate(retirementPeople(), Y, publicPensionYears(Object.values(years)));
  publicNotice.hidden = historyOpen || !publicNotice.textContent;
  const seniorNotice = $("senior-gate");
  seniorNotice.textContent = seniorGate(
    retirementPeople(),
    Y,
    seniorYears(Object.values(years)),
    retirements.some(retirementActive),
  );
  seniorNotice.hidden = historyOpen || !seniorNotice.textContent;
  const businessGate = $("self-employment-gate");
  businessGate.textContent = selfEmploymentGate(retirementPeople(), Y, selfEmploymentYears(Object.values(years)));
  businessGate.hidden = historyOpen || !businessGate.textContent;
  $("sort-rate").setAttribute("aria-pressed", String(sort === "rate"));
  $("sort-geo").setAttribute("aria-pressed", String(sort === "geo"));

  renderDetail(res, afterTax ? res : order, showGisAllowance, hasVisibleBenefitDraft);
  $<HTMLInputElement>("bpa-toggle").checked = useBpa;
  $("bpa-state").textContent = useBpa ? "Credits applied" : "Brackets only";
  save();
  topics.render();
  busy(false);
  if (hasBadges) window.setTimeout(() => void updateBadges(revision, alternatives, current, res), 0);
}

/** The retirement-age section for the selected person, and the notice beside results missing some of what's entered. */
function renderRetirement(H: Row) {
  const entry = retirementOf(active);
  retirement.sync();
  $("retirement-sum").textContent = retirementSummary(entry, Y);
  const status = $("retirement-status");
  status.textContent = retirementStatus(entry, Y, H.r.me.breakdown.retirementPayroll, H.p.qc ? "QPP" : "CPP", money);
  status.hidden = !status.textContent;
  const gate = $("retirement-gate");
  gate.textContent = retirementGate(retirements, Y, retirementYears(Object.values(years)), ["you", "your partner"]);
  gate.hidden = resultsView === "history" || !gate.textContent;
}

function renderDrivingInputs() {
  const { max, step, ticks } = distanceSlider[drivingUnits];
  const scale = $("km-scale");
  const labels = ticks.join(",");
  if (scale.dataset.ticks !== labels) {
    kmRange.max = String(max);
    kmRange.step = String(step);
    scale.dataset.ticks = labels;
    renderScale(scale);
  }
  const distance = displayDistance(kmNow(), drivingUnits);
  if (document.activeElement !== kmIn) kmIn.value = distanceText(distance);
  // The range snaps its thumb to a step. The full distance stays in the text field and scenario.
  kmRange.value = String(Math.min(distance, max));
  kmRange.setAttribute("aria-valuetext", `${distanceText(+kmRange.value)} ${distanceUnit()}`);
  if (document.activeElement !== effIn) effIn.value = effText(effNow());
  $("km-unit").textContent = `${distanceUnit()} a year`;
  $("eff-unit").textContent = drivingUnits === "us" ? "US mpg" : "L/100 km";
  for (const button of document.querySelectorAll<HTMLElement>("[data-driving-units]"))
    button.setAttribute("aria-pressed", String(button.dataset.drivingUnits === drivingUnits));
}

/** Driving defaults and summaries, including the fuel tax in the home province. */
function renderDriving(H: Row) {
  const km = kmNow(),
    drivingTax = fuelAmt(H.r) + (H.r.carbon?.gasoline ?? 0);
  const distance = displayDistance(km, drivingUnits);
  $("km-note").textContent =
    kmOverride != null
      ? `Your distance (${H.p.n} average is ${kmText(defaultKm(home))})`
      : `${H.p.n} average, ${F.driving?.distanceSource ?? ""}`;
  $("km-reset").hidden = kmOverride == null;
  $("eff-note").textContent =
    effOverride != null ? `Your vehicles (Canadian average is ${effText(defaultEff())})` : "Canadian on-road average";
  $("eff-reset").hidden = effOverride == null;
  $("fuel-sum").textContent =
    drivingTax > 0.5
      ? `${money(drivingTax)} a year in ${H.p.n}`
      : km > 0
        ? Y.provinces.some(p => p.carbon)
          ? "no gasoline tax counted"
          : "no fuel bought"
        : "no driving";
  $("driving-tax-title").textContent = Y.provinces.some(p => p.carbon) ? "Gasoline taxes" : "Fuel tax";
  $("tab-driving-sum").textContent = km > 0 ? `${+(distance / 1000).toFixed(1)}k ${distanceUnit()}` : "none";
}

/** An adjustment after bracket tax: [label, amount], negative when it reduces tax. */
type Adj = [label: string, amount: number];
/** The adjustments that apply (false marks one that doesn't). */
const present = (rows: (Adj | false)[]) => rows.filter((a): a is Adj => a !== false);
/** One government's bracket tax: the bracket lines, tax from the brackets, adjustments and the tax after them. */
interface LedgerData {
  lines: BracketLine[];
  gross: number;
  rows: Adj[];
  net: number;
}
// Comparison explanations are plain text; escape quotes before embedding them in a tooltip attribute.
function comparisonInfo(name: string, text: string) {
  const attr = text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<button type="button" class="info" data-comparison-note="${name}" data-tip="${attr}" aria-label="About ${name}">i</button>`;
}

// One government's bracket ledger. w.rows: [label, amount] adjustments after bracket tax (negative = reduces tax).
function ledger(title: string, sw: string, w: LedgerData, ti: number, explanation = "", income = "") {
  const rows = w.lines
    .map(l => {
      const isOn = l.part > 0,
        top = isOn && ti <= l.hi && ti > l.lo;
      const range = l.hi === Infinity ? `${money(l.lo)}+` : `${money(l.lo)} – ${money(l.hi)}`;
      return `<tr class="${isOn ? "" : "idle"} ${top ? "top" : ""}"><td>${range}</td><td class="r">${rateFmt(l.r)}</td><td class="r">${money(l.part)}</td><td class="r">${money(l.t)}</td></tr>`;
    })
    .join("");
  const foot = [`<tr class="sub"><td colspan="3">Bracket tax</td><td class="r">${money(w.gross)}</td></tr>`];
  for (const [label, a] of w.rows.filter(([, a]) => Math.abs(a) > 0.5))
    foot.push(
      `<tr class="sub"><td colspan="3">${label}</td><td class="r">${a < 0 ? "−" : "+"}${money(Math.abs(a))}</td></tr>`,
    );
  foot.push(`<tr><td colspan="3">${title} tax</td><td class="r">${money(w.net)}</td></tr>`);
  return `<div class="ledger"><h4><i class="sw" style="background:${sw}"></i>${title}${explanation}</h4>
    ${income}
    <table class="bracket-ledger"><thead><tr><th>Bracket</th><th class="r">Rate</th><th class="r">Income in it</th><th class="r">Tax</th></tr></thead>
    <tbody>${rows}</tbody><tfoot>${foot.join("")}</tfoot></table></div>`;
}

function claimText(r: Result, p: ProvView) {
  const cl = r.claim;
  if (!cl || cl.saved <= 0.5) return null;
  return `${money(cl.saved)} in ${p.n}`;
}
/** How a comparison row is shown: tax, rate (pp), money left (income) or benefits and credits (credit). */
type Kind = "tax" | "pp" | "income" | "credit";
function renderDetail(res: Row[], order: Row[], showGisAllowance: boolean, hasVisibleBenefitDraft: boolean) {
  const H = rowFor(res, home),
    D = rowFor(res, dest);
  const two = people.length === 2,
    hh = two || adults > 1 || kids > 0;
  const hr = H.r,
    dr = D.r,
    delta = dr.total - hr.total;
  const lowest = [...order].sort((a, b) => a.r.total - b.r.total)[0];
  const who = hh ? "your household" : "you";
  $("cmp-eyebrow").textContent = `Compare · ${hh ? "household " : ""}${money(hr.cash)} total income`;

  const headline =
    Math.abs(delta) < 0.5
      ? `${D.p.n} and ${H.p.n} come out the same.`
      : delta < 0
        ? `Moving to ${D.p.n} would save ${who} <span class="save">${money(-delta)}</span> a year.`
        : `Moving to ${D.p.n} would cost ${who} <span class="cost">${money(delta)}</span> more a year.`;
  const ppDelta = (dr.avg - hr.avg) * 100;
  const sub =
    `Net tax is ${pct(dr.avg)} of income in ${D.p.n} vs ${pct(hr.avg)} in ${H.p.n} (${ppDelta >= 0 ? "+" : "−"}${Math.abs(ppDelta).toFixed(1)} points). ` +
    (lowest.p.c === home
      ? `${H.p.n} is the lowest of all 13 at these inputs.`
      : lowest.p.c === dest
        ? `${D.p.n} is the lowest of all 13 at these inputs.`
        : `Lowest of all 13 at these inputs: ${lowest.p.n}, ${pct(lowest.r.avg)}.`);

  // Difference cell: for tax, lower is better; for benefits and money left over, higher is better
  const dcell = (a: number, b: number, kind: Kind) => {
    const d = b - a;
    if (kind === "pp") {
      const v = d * 100;
      return Math.abs(v) < 0.05
        ? `<td class="r">–</td>`
        : `<td class="r ${v < 0 ? "better" : "worse"}">${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} pts</td>`;
    }
    if (Math.abs(d) < 0.5) return `<td class="r">–</td>`;
    const good = kind === "income" ? d > 0 : d < 0;
    return `<td class="r ${good ? "better" : "worse"}">${d > 0 ? "+" : "−"}${money(Math.abs(d))}</td>`;
  };
  const fmt = (v: number, kind: Kind) =>
    kind === "pp" ? pct(v) : kind === "credit" ? (v > 0.5 ? `−${money(v)}` : money(0)) : money(v);
  const row = (label: string, a: number, b: number, kind: Kind = "tax", cls = "") =>
    `<tr class="${cls}"><td>${label}</td><td class="r">${fmt(a, kind)}</td><td class="r">${fmt(b, kind)}</td>${kind === "credit" ? dcell(-a, -b, "tax") : dcell(a, b, kind)}</tr>`;
  const any = (f: (r: Result) => number) => f(hr) > 0.5 || f(dr) > 0.5;
  // A province without supplement rules (Yukon, PEI) reads "not modelled", never $0.
  const supplementTotal = (r: Result) => r.breakdown.provincialSupplements?.total ?? 0;
  const supplementCell = (x: Row) =>
    `<td class="r${x.p.d.seniorSupplements ? "" : " not-modelled"}">${x.p.d.seniorSupplements ? fmt(supplementTotal(x.r), "credit") : "not modelled"}</td>`;
  const bothModelled = !!H.p.d.seniorSupplements && !!D.p.d.seniorSupplements;
  const supplementRow =
    any(supplementTotal) || (hasVisibleBenefitDraft && !bothModelled)
      ? `<tr><td>Provincial seniors' supplements${comparisonInfo("Provincial seniors' supplements", retirementTooltips(Object.values(years)).seniorSupplements)}</td>${supplementCell(H)}${supplementCell(D)}${bothModelled ? dcell(-supplementTotal(hr), -supplementTotal(dr), "tax") : `<td class="r">–</td>`}</tr>`
      : null;
  let rows =
    row("Federal income tax", hr.fed, dr.fed) +
    row("Provincial / territorial income tax", hr.prov, dr.prov) +
    (any(r => r.wh) ? row("Foreign tax withheld", hr.wh, dr.wh) : "") +
    row(`CPP/QPP, EI &amp; health premiums`, hr.payroll, dr.payroll) +
    (hr.breakdown.householdPremium || dr.breakdown.householdPremium
      ? row(
          "Included B.C. MSP premiums",
          hr.breakdown.householdPremium?.total ?? 0,
          dr.breakdown.householdPremium?.total ?? 0,
        )
      : "") +
    (effSpend() > 0
      ? row(
          `Sales tax <small class="result-annotation">(${prov(home).d.salesTax.label} vs ${prov(dest).d.salesTax.label})</small>`,
          hr.sales,
          dr.sales,
        )
      : "") +
    (ownedValue() > 0 || hasPropertyBill()
      ? row(
          `Property tax <small class="result-annotation">(${hasPropertyBill() ? "your bill" : propRateFmt(hr.propRate, home)} vs ${propRateFmt(dr.propRate, dest)})</small>`,
          hr.property,
          dr.property,
        )
      : "") +
    (any(fuelAmt)
      ? row(
          `Fuel tax <small class="result-annotation">(${cents(hr.fuel?.perLitre.total ?? 0)} vs ${cents(dr.fuel?.perLitre.total ?? 0)} a litre)</small>`,
          fuelAmt(hr),
          fuelAmt(dr),
        )
      : "") +
    (any(carbonAmt)
      ? row("Carbon charge on gasoline", hr.carbon?.gasoline ?? 0, dr.carbon?.gasoline ?? 0) +
        row("Carbon charge on heating (estimate)", hr.carbon?.heating ?? 0, dr.carbon?.heating ?? 0)
      : "") +
    (kids > 0
      ? row(
          `Child benefits <small class="result-annotation">(CCB${any(r => r.provBen) ? " + provincial" : ""})</small>`,
          hr.childBen,
          dr.childBen,
          "credit",
        )
      : "") +
    (any(r => r.refund) ? row(`Refundable credits`, hr.refund, dr.refund, "credit") : "") +
    (showGisAllowance && (hr.breakdown.gisAllowance || dr.breakdown.gisAllowance)
      ? row(
          `GIS and Allowance${comparisonInfo("GIS and Allowance in net tax", retirementTooltips(Object.values(years)).seniorBenefitTax)}`,
          hr.breakdown.gisAllowance?.total ?? 0,
          dr.breakdown.gisAllowance?.total ?? 0,
          "credit",
        )
      : "") +
    (supplementRow ?? "") +
    (any(r => r.breakdown.publicPensionTaxFreePayments)
      ? row(
          "Tax-free OAS one-time payment",
          hr.breakdown.publicPensionTaxFreePayments,
          dr.breakdown.publicPensionTaxFreePayments,
          "credit",
        )
      : "") +
    row(hh ? "Household net tax" : "Net tax", hr.total, dr.total, "tax", "sum") +
    row("Net rate", hr.avg, dr.avg, "pp") +
    row(`Marginal rate${two ? ` · ${NAMES[active]}` : ""}`, hr.marg, dr.marg, "pp") +
    row("Left after all of this", hr.breakdown.left, dr.breakdown.left, "income");
  if (two)
    rows +=
      `<tr class="grp"><th colspan="4">Income tax &amp; payroll by person</th></tr>` +
      hr.list.map((y, i) => row(NAMES[i], y.total, dr.list[i].total)).join("");
  if (hr.hasInv)
    rows +=
      `<tr class="grp"><th colspan="4">Investment income</th></tr>` +
      row("Tax on investment income", hr.invTax, dr.invTax);
  if (care.enabled) rows += childcareComparison(hr, dr);

  let spouseNote = "";
  const kindName = (r: Result) =>
    r.claim && r.claim.kind === "dependant"
      ? "eligible dependant amount"
      : r.claim && r.claim.kind === "alone"
        ? "amount for a person living alone"
        : "spouse amount";
  if (two || adults > 1 || (adults === 1 && (kids > 0 || hr.claim || dr.claim))) {
    if (!useBpa) spouseNote = "Turn on basic personal amounts to apply the spouse and dependant amounts.";
    else if (two && !spouse) spouseNote = "Taxed as two separate individuals, with no spouse amount.";
    else {
      const a = claimText(hr, H.p),
        b = claimText(dr, D.p);
      const nm = kindName(hr.claim ? hr : dr);
      spouseNote =
        a || b
          ? `The ${nm} saves ${who} ${[a, b].filter(Boolean).join(" and ")}${!a ? `, and nothing in ${H.p.n}` : !b ? `, and nothing in ${D.p.n}` : ""}.`
          : two || adults > 1
            ? "No spouse amount at these incomes: the lower earner's income is too high for it to apply."
            : "";
    }
  }

  const V = view === "dest" ? D : H;
  const provinceHeader = (p: ProvView) =>
    `<th scope="col" class="r" aria-label="${p.n}"><span class="province-name">${p.n}</span><span class="province-code">${p.c}</span></th>`;
  $("detail-body").innerHTML = `
    <div style="display:grid;gap:6px">
      <h2 class="headline">${headline}</h2>
      <p class="result-summary">${sub}</p>
    </div>
    <div class="cmp-wrap"><table class="cmp">
      <thead><tr><th scope="col">Tax or benefit</th>${provinceHeader(H.p)}${provinceHeader(D.p)}<th scope="col" class="r">Difference</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="views">
      <h3>Income tax detail${two ? ` for ${active ? "Partner" : "you"}` : ""}${spouseNote ? comparisonInfo("spouse and dependant amounts", spouseNote) : ""}</h3>
      <fieldset class="seg" aria-label="Province for income tax detail">
        <button type="button" data-view="home" aria-pressed="${view !== "dest"}">${H.p.n}</button>
        <button type="button" data-view="dest" aria-pressed="${view === "dest"}">${D.p.n}</button>
      </fieldset>
    </div>
    ${ledgerView(V, showGisAllowance)}`;
}

function ledgerView({ p, r }: Row, showGisAllowance: boolean) {
  const two = people.length === 2,
    x = r.me.x,
    m = r.me,
    n = m.breakdown.netIncome,
    who = two ? NAMES[active] : "";
  const tiParts: string[] = [];
  if (x.ord || !(x.selfEmployment || x.oth || x.retirementIncome?.length || n.oas || n.cppQpp || hasInv(x)))
    tiParts.push(`${money(n.ord)} employment income`);
  if (x.selfEmployment) tiParts.push(`${money(n.selfEmployment ?? 0)} self-employment profit`);
  if (x.oth) tiParts.push(`${money(n.oth ?? 0)} other income`);
  if (x.retirementIncome?.length) tiParts.push(`${money(n.retirementIncome ?? 0)} retirement receipts`);
  if (n.splitPension) tiParts.push(`${money(n.splitPension)} elected pension income`);
  if (n.oas) tiParts.push(`${money(n.oas)} OAS`);
  if (n.oasOneTimeTaxable) tiParts.push(`${money(n.oasOneTimeTaxable)} taxable older-seniors grant`);
  if (n.cppQpp) tiParts.push(`${money(n.cppQpp)} CPP/QPP retirement income`);
  if (m.breakdown.netFederalSupplements) tiParts.push(`${money(m.breakdown.netFederalSupplements)} GIS and Allowance`);
  if (n.provincialAssistance)
    tiParts.push(`${money(n.provincialAssistance)} reportable provincial seniors' supplements`);
  if (x.cg > 0) tiParts.push(`${money(n.cg)} taxable ${share(F.investment.capitalGainsInclusion)} of net gains`);
  if (x.ed) tiParts.push(`${money(n.ed)} grossed-up eligible dividends`);
  if (x.nd) tiParts.push(`${money(n.nd)} grossed-up non-eligible dividends`);
  if (x.fd) tiParts.push(`${money(n.fd)} foreign dividends`);
  const tiText =
    tiParts.join(" + ") +
    (n.ded ? ` − ${money(n.ded)} deductions` : "") +
    (n.enh > 0.5 ? ` − ${money(n.enh)} enhanced ${p.qc ? "QPP" : "CPP"}` : "") +
    (m.breakdown.otherPaymentsDeduction
      ? ` − ${money(m.breakdown.otherPaymentsDeduction)} other-payments deduction`
      : "");
  const extra: string[] = [];
  const business = m.breakdown.selfEmployment;
  const businessInfo = business
    ? `Business contributions include both CPP/QPP shares, sharing annual ceilings with wages. Of the business base contribution, ${money(business.baseCredit)} earns the employee-equivalent credit and ${money(business.employerBaseDeduction)} is the employer-base deduction. Both enhanced shares (${money(business.enhanced)}) are deducted. Business QPIP is ${money(business.qpip)}: ${money(business.qpipDeduction)} deductible and ${money(business.qpipCredit)} eligible for the federal credit. No EI or employment amount applies to profit. QPP employee stop elections do not stop business contributions.`
    : "";
  if (businessInfo) extra.push(businessInfo);
  if (m.workerDed > 0.5)
    extra.push(`Quebec taxable income is ${money(m.tiP)} after the ${money(m.workerDed)} deduction for workers.`);
  if (p.qc && r.childcare.claims[active] > 0)
    extra.push(
      `The federal childcare deduction of ${money(r.childcare.claims[active])} does not reduce Quebec taxable income.`,
    );
  if (x.cg < 0)
    extra.push(
      `The ${money(-x.cg)} net capital loss doesn't reduce this year's tax; it can be carried back three years or forward against future capital gains.`,
    );
  if (m.wh > 0.5) {
    const credited = m.breakdown.ftc,
      lost = m.breakdown.whUncredited;
    extra.push(
      `Tax includes ${money(m.wh)} withheld abroad on foreign dividends; ${money(credited)} of it is credited against Canadian tax${lost > 0.5 ? `, and ${money(lost)} can't be credited at this income` : ""}.`,
    );
  }
  const mrow = (label: string, rate: number) => `<tr><td>${label}</td><td class="r">${pct(rate, 2)}</td></tr>`;
  const cl = r.claim;
  const mine = cl !== null && cl.c === active;
  const spName = cl
    ? cl.kind === "dependant"
      ? "eligible dependant amount"
      : cl.kind === "alone"
        ? "living-alone amount"
        : "spouse amount"
    : "";
  const spLabelF = mine ? `Less ${spName} ${money(cl.fAmt)} × ${rateFmt(F.brackets[0][1])}` : "";
  const provincialMine = cl !== null && !(cl.qc && cl.kind === "spouse") && (cl.provincialClaimant ?? cl.c) === active;
  const spLabelP = provincialMine ? `Less ${spName} ${money(cl.pAmt)} × ${rateFmt(p.b[0][1])}` : "";
  const suffix = two ? ` · ${who}` : "";
  const seniorCredits = m.breakdown.seniorCredits;
  const pension = m.breakdown.publicPensions;
  const benefit = showGisAllowance ? r.breakdown.gisAllowance?.adults[active] : undefined;
  const benefitRows: Adj[] = benefit
    ? [
        ["Gross GIS benefit", benefit.gis],
        ["Gross Allowance benefit", benefit.allowance],
        ...(benefit.oneTimeTaxFree
          ? [["Tax-free GIS / Allowance one-time payment (in benefits)", benefit.oneTimeTaxFree] as Adj]
          : []),
        ["Federal net income (includes benefits)", m.breakdown.netIncomeTotal ?? 0],
        ["Provincial net income (includes benefits)", m.breakdown.provincialNetIncome ?? 0],
        ["Other-payments deduction from taxable income", -(m.breakdown.otherPaymentsDeduction ?? 0)],
        ["Recovery deduction (included in deductions)", -(n.oasRecovery ?? 0)],
        ["Supplement recovery (included in federal recovery)", m.breakdown.supplementRecovery ?? 0],
      ]
    : [];
  const benefitLedger = benefit
    ? `<table class="public-pension-ledger senior-benefit-ledger"><caption>GIS and Allowance${suffix}${comparisonInfo("GIS and Allowance accounting", retirementTooltips(Object.values(years)).seniorBenefitTax)}</caption><tbody>${benefitRows.map(([label, amount]) => `<tr><td>${label}</td><td class="r">${amount < 0 ? "−" : ""}${money(Math.abs(amount))}</td></tr>`).join("")}</tbody></table>`
    : "";
  const supplements = r.breakdown.provincialSupplements;
  const supplementRows: Adj[] = supplements
    ? [
        ...supplements.payments
          .filter(payment => payment.recipients[active] > 0)
          .map((payment): Adj => [payment.name, payment.recipients[active]]),
        ["Reported as income (T5007 line 14500)", supplements.reported[active]],
      ]
    : [];
  const supplementLedger = supplements
    ? `<table class="public-pension-ledger senior-benefit-ledger"><caption>Provincial seniors' supplements${suffix}${comparisonInfo("Provincial seniors' supplements accounting", retirementTooltips(Object.values(years)).seniorSupplements)}</caption><tbody>${supplementRows.map(([label, amount]) => `<tr><td>${label}</td><td class="r">${amount < 0 ? "−" : ""}${money(Math.abs(amount))}</td></tr>`).join("")}</tbody></table>`
    : "";
  const pensionRows: Adj[] = pension
    ? [
        ["Gross OAS income", pension.oas],
        ["CPP/QPP retirement income", pension.cppQpp],
        ...(pension.oneTimeTaxable ? [["Taxable older-seniors grant", pension.oneTimeTaxable] as Adj] : []),
        ...(pension.oneTimeTaxFree
          ? [["Tax-free OAS one-time payment (in benefits)", pension.oneTimeTaxFree] as Adj]
          : []),
        [
          benefit
            ? "OAS / supplement recovery deduction (included in deductions)"
            : "OAS recovery deduction (included in deductions)",
          -pension.recoveryDeduction,
        ],
      ]
    : [];
  const pensionIncome = pension
    ? `<table class="public-pension-ledger"><caption>Public pension income${comparisonInfo("OAS recovery", retirementTooltips(Object.values(years)).oasRecovery)}</caption><tbody>${pensionRows.map(([label, amount]) => `<tr><td>${label}</td><td class="r">${amount < 0 ? "−" : ""}${money(Math.abs(amount))}</td></tr>`).join("")}</tbody></table>`
    : "";
  const split = r.breakdown.pensionSplit;
  const splitLedger = (election: NonNullable<typeof split>["federal"], provincial = false) => {
    const amount = `${money(election.amount)}${election.from === null ? "" : ` · ${NAMES[election.from]} → ${NAMES[1 - election.from]} (${pct(election.share, 1)})`}`;
    const age = F.seniorCredits?.pension.params.minimumRrifAge;
    const qc = Y.provinces.find(province => province.system === "quebec")?.pensionSplitting;
    const coverage = Object.values(years)
      .filter(y => y.federal.pensionSplitting)
      .map(y => y.year)
      .sort((a, b) => a - b);
    const cap = pct(F.pensionSplitting?.params.maximumShare ?? 0, 0);
    const quebec = qc
      ? `Quebec elects separately: its transferor must be ${qc.params.minimumTransferorAge} or older, and its eligible retirement income includes ordinary RRSP withdrawals. `
      : "";
    const text = `Chosen automatically for ${p.n} to minimise the household's total tax after every modelled benefit, clawback, supplement and property relief. Coverage: ${yearList(coverage)}. Federal eligible income is RPP lifetime pension at any age, and RRIF/LIF or RRSP annuity income from age ${age} (or eligible survivor receipts before ${age}). OAS, CPP/QPP and ordinary RRSP withdrawals are excluded federally. The recipient's pension credit has its own age and income rules. ${quebec}At most ${cap} of eligible income can be transferred in either election. The pension cash stays with its original recipient.`;
    return `<table class="public-pension-ledger pension-split-ledger"><caption>${provincial ? "Quebec" : "Federal"} pension split${comparisonInfo(`${provincial ? "Quebec" : "Federal"} automatic pension split`, text)}</caption><tbody><tr><td>Chosen household transfer</td><td class="r">${amount}</td></tr></tbody></table>`;
  };
  const fRows = present([
    useBpa && [
      `Less personal amount ${money(m.fAmt)} × ${rateFmt(F.brackets[0][1])}${m.fCred < m.fBpaFull - 0.5 ? " (capped)" : ""}`,
      -m.fCred,
    ],
    mine && [spLabelF, -m.fSp],
    [`Less employment amount, ${p.qc ? "QPP" : "CPP"} &amp; EI${p.qc ? "/QPIP" : ""} credits`, -m.fEmp],
    ["Less age/pension credits and unused spouse transfers", -seniorCredits.federalApplied],
    [`Less dividend tax credit`, -m.fDtc],
    p.qc && [`Less ${rateFmt(F.quebecAbatement)} Quebec abatement`, -m.breakdown.quebecAbatement],
    [`Less foreign tax credit`, -m.fFtc],
    [benefit ? "OAS / supplement recovery tax" : "OAS recovery tax", n.oasRecovery ?? 0],
  ]);
  const lowIncomeRow: Adj = [`Less low-income tax reduction`, -m.lowRed];
  const foreignRow: Adj = [`Less foreign tax credit`, -m.pFtc];
  const lowIncomeAfterForeign = p.d.claimants?.lowIncomeReduction?.order === "after-foreign-tax-credit";
  const pRows = present([
    useBpa && [
      `Less personal amount ${money(m.pAmt)} × ${rateFmt(p.b[0][1])}${m.pCred < m.pBpaFull - 0.5 ? " (capped)" : ""}`,
      -m.pCred,
    ],
    provincialMine && [spLabelP, -m.pSp],
    [
      p.d.childAmount?.ages === "all"
        ? `Less child amount (${money(p.d.childAmount.perChild)} per child)`
        : "Less credit for children under 6",
      -m.pKid,
    ],
    !p.qc && [`Less CPP &amp; EI credits${p.c === "YT" ? " and employment amount" : ""}`, -m.pEmp],
    [`Less childcare credit`, -m.breakdown.childcareCredit.applied],
    [
      p.qc ? "Less age/living-alone/retirement credits" : "Less age/pension credits and unused spouse transfers",
      -seniorCredits.provincialApplied,
    ],
    [`Less family tax benefit`, -m.breakdown.familyTaxBenefit.applied],
    !p.d.postDividendSurtax && [`${p.n} surtax`, m.surtax],
    // TP-1 applies the foreign tax credit (line 409) before the dividend credit (415) and the line 431 transfer.
    p.qc && foreignRow,
    [`Less dividend tax credit`, -m.pDtc],
    ["Less partner's unused Quebec credit transferred", -seniorCredits.quebecTransferApplied],
    !!p.d.postDividendSurtax && [`${p.n} surtax`, m.surtax],
    !lowIncomeAfterForeign && lowIncomeRow,
    [`Less Ontario tax reduction`, -m.onRed],
    [`Less LIFT credit`, -m.lift],
    [`Less BC tax reduction`, -m.bcRed],
    !p.qc && foreignRow,
    lowIncomeAfterForeign && lowIncomeRow,
    ["Less provincial age tax credit", -seniorCredits.ageTaxApplied],
    [`Temporary deficit reduction levy`, m.breakdown.provincialLevy],
  ]);
  const payRows = (
    [
      [
        `${p.qc ? "QPP" : "CPP"} base ${business ? "(employment + both business shares)" : `(${pct2((p.qc ? F.payroll.qpp : F.payroll.cpp).base)})`}`,
        m.pay.base,
      ],
      [`${p.qc ? "QPP" : "CPP"} enhanced`, m.pay.enh],
      [`EI (${pct2(p.qc ? F.payroll.ei.quebecRate : F.payroll.ei.rate)})`, m.pay.ei],
      [business ? "QPIP (employment + business)" : `QPIP (${pct2(F.payroll.qpip.rate)})`, m.pay.qpip],
      [`Ontario Health Premium`, m.ohp],
      [`Quebec Health Services Fund`, m.breakdown.healthServicesFund.contribution],
      [`${p.n} payroll tax (${rateFmt(p.d.payroll?.employeeTax ?? 0)})`, m.pay.terr],
    ] satisfies Adj[]
  ).filter(([, a]) => a > 0.5);
  const taxableInfo =
    hasInv(x) || x.selfEmployment || x.oth || x.retirementIncome?.length || pension || benefit || n.ded || n.enh > 0.5
      ? comparisonInfo(
          "taxable income",
          `${two ? `${who}: t` : "T"}axable income is ${money(m.ti)}: ${tiText}.${hasInv(x) ? ` "Tax on investment income" is the extra tax the ${two ? "household's " : ""}investment income adds on top of the rest of its income.` : ""} ${extra.join(" ")}`,
        )
      : "";
  return `
    <div class="ledgers">
      ${ledger(`Federal${suffix}`, "var(--fed)", { lines: m.f.lines, gross: m.f.tax, rows: fRows, net: m.fed }, m.ti, taxableInfo, (split ? splitLedger(split.federal) : "") + pensionIncome + benefitLedger + supplementLedger)}
      ${ledger(p.n + suffix, "var(--prov)", { lines: m.pr.lines, gross: m.pr.tax, rows: pRows, net: m.prov }, m.tiP, "", split?.provincial ? splitLedger(split.provincial, true) : "")}
      <div class="ledger">
        <h4><i class="sw" style="background:var(--pay)"></i>Payroll${suffix}${businessInfo ? comparisonInfo("self-employment contributions", businessInfo) : ""}${m.breakdown.retirementPayroll ? comparisonInfo("retirement-age payroll", retirementResult(m.breakdown.retirementPayroll, p.qc ? "QPP" : "CPP", money)) : ""}</h4>
        <table class="margs"><thead><tr><th>Contribution</th><th class="r">Amount</th></tr></thead><tbody>
          ${payRows.map(([l, a]) => `<tr><td>${l}</td><td class="r">${money(a)}</td></tr>`).join("") || `<tr><td>None at this income</td><td class="r">$0</td></tr>`}
        </tbody><tfoot><tr><td>Total</td><td class="r">${money(m.payroll)}</td></tr></tfoot></table>
        <h4 style="margin-top:16px">Marginal rate on ${two ? `${active ? "Partner's" : "your"} ` : "the "}next dollar of…${comparisonInfo("marginal rates", "Includes payroll contributions and any child benefit clawback. A negative dividend rate means the dividend tax credit is worth more than the tax on that dividend.")}</h4>
        <table class="margs"><thead><tr><th>Income type</th><th class="r">${hh() ? "Household rate" : "Combined rate"}</th></tr></thead><tbody>
          ${mrow("Employment income", r.margBy.ord)}
          ${r.breakdown.margSelfEmployment === undefined ? "" : r.breakdown.margSelfEmployment === null ? '<tr><td>Self-employment income</td><td class="r">Not modelled</td></tr>' : mrow("Self-employment income", r.breakdown.margSelfEmployment)}
          ${mrow("Interest, rental &amp; other income", r.breakdown.margOther)}
          ${mrow("Net capital gains", r.margBy.cg)}
          ${mrow("Eligible dividends", r.margBy.ed)}
          ${mrow("Non-eligible dividends", r.margBy.nd)}
          ${mrow("Foreign dividends", r.margBy.fd)}
        </tbody></table>
      </div>
    </div>`;
}
const hh = () => people.length === 2 || adults > 1 || kids > 0;

// Inputs
const inp = $<HTMLInputElement>("income"),
  sl = $<HTMLInputElement>("slider");
function setIncome(v: number, from?: "input" | "slider") {
  me().ord = Math.max(0, Math.min(Math.round(v) || 0, 99999999));
  if (from !== "input") inp.value = me().ord.toLocaleString("en-CA");
  if (from !== "slider") sl.value = String(Math.min(me().ord, +sl.max));
  render();
}
inp.addEventListener("input", () => {
  const raw = inp.value.replace(/[^\d]/g, "");
  setIncome(+raw, "input");
});
inp.addEventListener("blur", () => {
  inp.value = me().ord.toLocaleString("en-CA");
});
inp.addEventListener("keydown", e => {
  if (e.key === "Enter") inp.blur();
});
sl.addEventListener("input", () => setIncome(+sl.value, "slider"));

const businessInput = $<HTMLInputElement>("self-employment");
businessInput.addEventListener("input", () => {
  const value = parseSelfEmployment(businessInput.value);
  businessInput.setCustomValidity(value === null ? "Enter nonnegative net profit, with up to two decimal places." : "");
  businessInput.setAttribute("aria-invalid", String(value === null));
  if (value === null) return;
  if (value === undefined) delete me().selfEmployment;
  else me().selfEmployment = value;
  render();
});
businessInput.addEventListener("blur", () => {
  if (businessInput.validity.valid) businessInput.value = me().selfEmployment?.toLocaleString("en-CA") ?? "";
});
businessInput.addEventListener("keydown", e => {
  if (e.key === "Enter") businessInput.blur();
});

// Annual deductions claimed for the selected adult. The engine supplies their combined total.
const deductionInputs = ["ded", "rrsp", "fhsa"] as const;
for (const key of deductionInputs) {
  const input = $<HTMLInputElement>(key);
  input.addEventListener("input", () => {
    me()[key] = Math.min(+input.value.replace(/[^\d]/g, "") || 0, 9999999);
    render();
  });
  input.addEventListener("blur", () => {
    input.value = (me()[key] || 0).toLocaleString("en-CA");
  });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") input.blur();
  });
}
$("max-rrsp").addEventListener("click", () => {
  const estimate = rrspRoom(F, enginePeople()[active]);
  me().rrsp = estimate;
  $<HTMLInputElement>("rrsp").value = estimate.toLocaleString("en-CA");
  render();
});
const retirement = retirementEditor(
  () => retirementOf(active),
  entry => {
    retirements[active] = normalizeRetirement(entry); // a section emptied by hand is the same as one never used
    render();
  },
);
const publicPensions = publicPensionEditor(me, render, () => hasSpousalAllowanceControl(people, spouse));
const senior = seniorEditor(
  () => me().retirementIncome ?? [],
  receipts => {
    if (receipts.length) me().retirementIncome = receipts;
    else delete me().retirementIncome;
    render();
  },
);
function syncAll() {
  businessInput.value = me().selfEmployment?.toLocaleString("en-CA") ?? "";
  businessInput.setCustomValidity("");
  businessInput.setAttribute("aria-invalid", "false");
  for (const key of deductionInputs) $<HTMLInputElement>(key).value = (me()[key] || 0).toLocaleString("en-CA");
  inp.value = me().ord.toLocaleString("en-CA");
  sl.value = String(Math.min(me().ord, +sl.max));
  syncInv();
}
$("people").addEventListener("click", e => {
  const t = closest(e.target, "button");
  if (!t) return;
  if (t.id === "add-partner") {
    people.push(blank(DEFAULT_INCOME));
    active = 1;
    if (adults < 2) setHousehold(2, kids);
  } else if (t.id === "remove-partner") {
    people = [people[0]];
    portfolios = portfolios.slice(0, 1);
    retirements = retirements.slice(0, 1);
    active = 0;
    if (adults === 2) setHousehold(1, kids);
  } else if (t.dataset.i != null) active = +t.dataset.i;
  else return;
  syncAll();
  render();
  const btn = document.querySelector<HTMLElement>(`#people .person[data-i="${active}"]`);
  if (btn) btn.focus();
});
$("people").addEventListener("change", e => {
  const t = e.target;
  if (t instanceof HTMLInputElement && t.id === "spouse-toggle") {
    spouse = t.checked;
    render();
  }
});

// Fill the gains/losses track from the 0 mark to the thumb: green for a net gain, red for a net loss.
function paintCg() {
  const r = $<HTMLInputElement>("cg-range"),
    min = +r.min,
    max = +r.max,
    v = me().cg;
  const p = (Math.max(min, Math.min(v, max)) - min) / (max - min),
    z = (0 - min) / (max - min);
  const color = v > 0 ? "var(--gain)" : v < 0 ? "var(--loss)" : "var(--muted)";
  const at = (q: number) => `calc(9px + (100% - 18px) * ${q})`;
  const a = at(Math.min(p, z)),
    b = at(Math.max(p, z));
  r.style.setProperty("--cg-color", color);
  r.style.setProperty(
    "--cg-track",
    `linear-gradient(to right, var(--rule) 0 ${a}, ${color} ${a} ${b}, var(--rule) ${b} 100%)`,
  );
  $("cg").classList.toggle("pos", v > 0);
  $("cg").classList.toggle("neg", v < 0);
}
// Double-click (or double-tap) the amount or the slider to reset gains/losses to 0.
function resetCg(e?: Event) {
  if (e) e.preventDefault();
  me().cg = 0;
  syncInv();
  render();
  $("cg").blur();
}
function onDoubleTap(el: HTMLElement, fn: (e?: Event) => void) {
  let last = 0;
  el.addEventListener("dblclick", fn);
  el.addEventListener("touchend", e => {
    const now = Date.now();
    if (now - last < 320) {
      fn(e);
      last = 0;
    } else last = now;
  });
}
/** The Income tab's amounts, other income and investment income: each kind has an amount box (id = key, class inv)
 *  and a slider (id = key-range, data-k = key). */
type InvKey = Exclude<IncomeKey, "ord">;
const INV_KEYS: InvKey[] = ["oth", "cg", "ed", "nd", "fd"];
const isInvKey = (k: string | undefined): k is InvKey => INV_KEYS.some(x => x === k);
/** The selected person's portfolio, while the Portfolio view is the one they're using. */
const activePortfolio = () => {
  const entry = portfolioOf(active);
  return entry?.view === "portfolio" ? entry : null;
};
/** An Income tab amount as shown. The Portfolio view has its own other income; the rest are one amount in both views. */
const invValue = (k: InvKey) => (k === "oth" ? (activePortfolio()?.other ?? me().oth ?? 0) : me()[k]);
function setInv(k: InvKey, v: number) {
  const entry = activePortfolio();
  if (k === "oth" && entry) entry.other = v;
  else me()[k] = v;
}
function syncInv() {
  for (const k of INV_KEYS) {
    $<HTMLInputElement>(k).value = invValue(k).toLocaleString("en-CA");
    syncRange(k);
  }
}
function syncRange(k: InvKey) {
  const r = $<HTMLInputElement>(`${k}-range`);
  r.value = String(Math.max(+r.min, Math.min(invValue(k), +r.max)));
}
document.querySelectorAll<HTMLInputElement>("input.inv").forEach(el => {
  const k = el.id;
  if (!isInvKey(k)) return;
  el.addEventListener("input", () => {
    const neg = k === "cg" && /^\s*[-−]/.test(el.value);
    const v = Math.min(+el.value.replace(/[^\d]/g, "") || 0, 99999999);
    setInv(k, neg ? -v : v);
    syncRange(k);
    render();
  });
  el.addEventListener("blur", () => {
    el.value = invValue(k).toLocaleString("en-CA");
  });
  el.addEventListener("keydown", e => {
    if (e.key === "Enter") el.blur();
  });
});
// The home value slider shares the inv-range styling but has no data-k; its own handler is under Property tax.
document.querySelectorAll<HTMLInputElement>("input.inv-range").forEach(el => {
  const k = el.dataset.k;
  if (!isInvKey(k)) return;
  el.addEventListener("input", () => {
    setInv(k, +el.value);
    $<HTMLInputElement>(k).value = invValue(k).toLocaleString("en-CA");
    render();
  });
});
// The Portfolio view of the selected person's investment income. A box being typed in keeps its draft until blur.
const PF_PERCENTS = [
  ["canadian", "pf-canadian"],
  ["foreign", "pf-foreign"],
  ["bonds", "pf-bonds"],
  ["yieldPct", "pf-yield"],
] as const;
const pfValueIn = $<HTMLInputElement>("pf-value");
const pfOtherIn = $<HTMLInputElement>("pf-other");
function setPortfolio(change: Partial<Portfolio>) {
  portfolios[active] = { ...(portfolioOf(active) ?? defaultPortfolio(PORTFOLIO)), ...change };
  render();
}
function renderPortfolio() {
  const entry = portfolioOf(active) ?? defaultPortfolio(PORTFOLIO);
  const isPortfolio = entry.view === "portfolio";
  for (const b of document.querySelectorAll<HTMLElement>("[data-invest-view]"))
    b.setAttribute("aria-pressed", String(b.dataset.investView === entry.view));
  $("pf-body").hidden = !isPortfolio;
  $("invest-grid").classList.toggle("portfolio-view", isPortfolio);
  if (document.activeElement !== pfValueIn) pfValueIn.value = entry.value.toLocaleString("en-CA");
  if (document.activeElement !== pfOtherIn) pfOtherIn.value = entry.other?.toLocaleString("en-CA") ?? "";
  for (const [key, id] of PF_PERCENTS) {
    const input = $<HTMLInputElement>(id);
    if (document.activeElement !== input) input.value = String(entry[key]);
  }
  const status = $("pf-mix-status");
  status.hidden = mixIsWhole(entry);
  status.textContent =
    mixTotal(entry) > 0 ? `Mix totals ${+mixTotal(entry).toFixed(2)}%: scaled to 100%` : "Mix totals 0%: no income";
  // Bond interest is on top of this box, so say so at the box: it may already hold the same interest.
  $("oth-label").textContent = isPortfolio ? "Other income, excluding portfolio interest" : "Interest, rental & other";
  $("oth-range").setAttribute(
    "aria-label",
    isPortfolio ? "Other income excluding portfolio interest slider" : "Interest, rental and other income slider",
  );
  const interest = isPortfolio ? portfolioAmounts(entry).interest : 0;
  const overlap = $("oth-portfolio-status");
  overlap.hidden = !(interest > 0 && invValue("oth") > 0);
  overlap.textContent = `${money(invValue("oth"))} here is added to ${money(interest)} of bond interest. If this amount includes that interest, take it out: Manual keeps its own amount.`;
}
for (const button of document.querySelectorAll<HTMLElement>("[data-invest-view]"))
  button.addEventListener("click", () => {
    const view: InvestView = button.dataset.investView === "portfolio" ? "portfolio" : "manual";
    setPortfolio({ view });
    syncInv(); // other income has its own amount in each view
  });
// Unreadable text changes nothing, and blur puts the last good value back in the box.
pfValueIn.addEventListener("input", () => {
  const value = parseAmount(pfValueIn.value);
  if (value !== null) setPortfolio({ value });
});
pfOtherIn.addEventListener("input", () => {
  const other = parseAmount(pfOtherIn.value);
  if (other !== null) setPortfolio({ other });
});
for (const [key, id] of PF_PERCENTS) {
  const input = $<HTMLInputElement>(id);
  input.addEventListener("input", () => {
    const value = parsePercent(input.value);
    if (value !== null) setPortfolio({ [key]: value });
  });
}
for (const input of [pfValueIn, pfOtherIn, ...PF_PERCENTS.map(([, id]) => $<HTMLInputElement>(id))]) {
  input.addEventListener("blur", renderPortfolio);
  input.addEventListener("keydown", e => {
    if (e.key === "Enter") input.blur();
  });
}
const whSel = $<HTMLSelectElement>("wh");
whSel.addEventListener("change", () => {
  whRate = +whSel.value;
  render();
});
const spIn = $<HTMLInputElement>("spend"),
  spRange = $<HTMLInputElement>("spend-range");
// Keep the existing proportional household-size adjustment; the separate frugality control has been removed.
function syncSpend() {
  spIn.value = effSpend().toLocaleString("en-CA");
  spRange.value = String(Math.min(effSpend(), +spRange.max));
}
// A typed amount retains its proportion of the household-size estimate when household size changes.
function fromShown(shown: number) {
  const est = spendEst(adults + kids);
  spendingAdjustment = est > 0 ? (shown / est - 1) * 100 : 0;
  spend = est;
}
spIn.addEventListener("input", () => {
  const shown = Math.min(+spIn.value.replace(/[^\d]/g, "") || 0, 9999999);
  fromShown(shown);
  spRange.value = String(Math.min(shown, +spRange.max));
  render();
});
spIn.addEventListener("blur", syncSpend);
spIn.addEventListener("keydown", e => {
  if (e.key === "Enter") spIn.blur();
});
spRange.addEventListener("input", () => {
  fromShown(+spRange.value);
  spIn.value = (+spRange.value).toLocaleString("en-CA");
  render();
});
// Adults and children set the spending estimate; the user's spending adjustment carries over proportionally.
function setHousehold(a: number, k: number) {
  adults = Math.max(people.length, Math.min(4, a));
  kids = Math.max(0, Math.min(6, k));
  under6 = Math.min(under6, kids);
  spend = spendEst(adults + kids);
  syncSpend();
}
const adultsIn = $<HTMLInputElement>("adults"),
  kidsIn = $<HTMLInputElement>("kids"),
  u6In = $<HTMLInputElement>("u6");
adultsIn.addEventListener("input", () => {
  setHousehold(+adultsIn.value, kids);
  render();
});
kidsIn.addEventListener("input", () => {
  setHousehold(adults, +kidsIn.value);
  care.setChildCount(kids);
  render();
});
u6In.addEventListener("input", () => {
  under6 = Math.min(kids, +u6In.value);
  u6In.value = String(under6); // the under-6 handle can't pass the number of children
  render();
});
// Property tax
const propertyBillIn = $<HTMLInputElement>("property-tax-bill");
propertyBillIn.addEventListener("input", () => {
  const raw = propertyBillIn.value.replace(/[,\s]/g, "");
  const value = Number(raw);
  propertyTaxBill = raw !== "" && Number.isFinite(value) && value >= 0 ? value : null;
  render();
});
propertyBillIn.addEventListener("blur", () => render());
propertyBillIn.addEventListener("keydown", e => {
  if (e.key === "Enter") propertyBillIn.blur();
});
$("property-tax-bill-reset").addEventListener("click", () => {
  propertyTaxBill = null;
  render();
});
// Property-tax relief (#227): bill basis, region, Manitoba school tax and the relief a net bill already reflects.
/** A typed amount: blank is null (not stated), a negative or non-numeric entry is ignored. */
const amountOf = (el: HTMLInputElement): number | null | undefined => {
  const raw = el.value.replace(/[,\s]/g, "");
  if (raw === "") return null;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : undefined;
};
$<HTMLSelectElement>("property-bill-basis").addEventListener("change", e => {
  propertyBillBasis = (e.target as HTMLSelectElement).value === "net" ? "net" : "gross";
  render();
});
$<HTMLSelectElement>("bc-region").addEventListener("change", e => {
  bcNorthernRural = (e.target as HTMLSelectElement).value === "rural";
  render();
});
$("survivor-allowance").addEventListener("change", e => {
  survivorAllowance = (e.target as HTMLInputElement).checked;
  render();
});
for (const key of Object.keys(TERRITORIAL_RELIEF_OPTIONS))
  $(key).addEventListener("change", e => {
    territorialRelief[key] = (e.target as HTMLSelectElement).value;
    render();
  });
const schoolTaxIn = $<HTMLInputElement>("school-tax");
schoolTaxIn.addEventListener("input", () => {
  const v = amountOf(schoolTaxIn);
  if (v !== undefined) schoolTax = v;
  render();
});
for (const [id, v] of Object.entries(RELIEF_NUMBERS)) {
  const el = $<HTMLInputElement>(id);
  el.addEventListener("input", () => {
    const n = amountOf(el);
    if (n !== undefined) v.set(n);
    render();
  });
}
for (const id of BILL_RELIEF) {
  const el = $<HTMLInputElement>(`relief-applied-${id}`);
  el.addEventListener("input", () => {
    const v = amountOf(el);
    if (v === null) delete propertyReliefApplied[id];
    else if (v !== undefined) propertyReliefApplied[id] = v;
    render();
  });
}
const hvIn = $<HTMLInputElement>("hv"),
  hvRange = $<HTMLInputElement>("hv-range");
function syncHome() {
  hvIn.value = homeValue.toLocaleString("en-CA");
  hvRange.value = String(Math.min(homeValue, +hvRange.max));
}
hvIn.addEventListener("input", () => {
  homeValue = Math.min(+hvIn.value.replace(/[^\d]/g, "") || 0, 99999999);
  hvRange.value = String(Math.min(homeValue, +hvRange.max));
  render();
});
hvIn.addEventListener("blur", syncHome);
hvIn.addEventListener("keydown", e => {
  if (e.key === "Enter") hvIn.blur();
});
hvRange.addEventListener("input", () => {
  homeValue = +hvRange.value;
  hvIn.value = homeValue.toLocaleString("en-CA");
  render();
});
const prIn = $<HTMLInputElement>("pr-rate");
prIn.addEventListener("input", () => {
  const decimal = prIn.value.replace(/[^\d.]/g, "").match(/^(?:\d+\.?\d*|\.\d+)/)?.[0];
  // Parse the fractional rate in one step so 1.005% becomes 0.01005 exactly at display precision.
  const rate = Number(`${decimal}e-2`);
  propOverride = rate <= 0.1 ? rate : null;
  render();
});
prIn.addEventListener("blur", () => render());
$("pr-reset").addEventListener("click", () => {
  propOverride = null;
  render();
});
for (const b of document.querySelectorAll<HTMLElement>("[data-tenure]"))
  b.addEventListener("click", () => {
    tenure = b.dataset.tenure === "rent" ? "rent" : "own";
    render();
  });
// Driving: typing or sliding sets your own distance or efficiency; Reset goes back to the starting value. 0 is allowed.
const kmIn = $<HTMLInputElement>("km"),
  kmRange = $<HTMLInputElement>("km-range"),
  effIn = $<HTMLInputElement>("eff");
kmIn.addEventListener("input", () => {
  const value = Number(kmIn.value.replace(/[,\s]/g, ""));
  kmOverride = Number.isFinite(value) ? Math.min(Math.max(0, metricDistance(value, drivingUnits)), 999999) : 0;
  render();
});
kmIn.addEventListener("blur", () => render());
kmIn.addEventListener("keydown", e => {
  if (e.key === "Enter") kmIn.blur();
});
kmRange.addEventListener("input", () => {
  kmOverride = metricDistance(+kmRange.value, drivingUnits);
  render();
});
$("km-reset").addEventListener("click", () => {
  kmOverride = null;
  render();
});
effIn.addEventListener("input", () => {
  // A comma is a decimal point here (9,5 is 9.5, as many keyboards and locales write it), never a thousands mark
  const v = Number(effIn.value.replace(/,/g, "."));
  const metric = metricEfficiency(v, drivingUnits);
  effOverride = Number.isFinite(metric) ? Math.min(Math.max(0, metric), 99) : 0;
  render();
});
effIn.addEventListener("blur", () => render());
effIn.addEventListener("keydown", e => {
  if (e.key === "Enter") effIn.blur();
});
$("eff-reset").addEventListener("click", () => {
  effOverride = null;
  render();
});
for (const button of document.querySelectorAll<HTMLElement>("[data-driving-units]"))
  button.addEventListener("click", () => {
    drivingUnits = button.dataset.drivingUnits === "us" ? "us" : "metric";
    render();
  });
const credToggle = $<HTMLInputElement>("cred-toggle");
credToggle.addEventListener("change", () => {
  useCredits = credToggle.checked;
  render();
});
const rentIn = $<HTMLInputElement>("rent");
rentIn.addEventListener("input", () => {
  rent = Math.min(+rentIn.value.replace(/[^\d]/g, "") || 0, 999999);
  render();
});
rentIn.addEventListener("blur", () => {
  rentIn.value = rent.toLocaleString("en-CA");
});
rentIn.addEventListener("keydown", e => {
  if (e.key === "Enter") rentIn.blur();
});
$("sort-rate").addEventListener("click", () => {
  sort = "rate";
  render();
});
for (const value of chartMetrics)
  $(`m-${value}`).addEventListener("click", () => {
    metric = value;
    render();
  });
$("sort-geo").addEventListener("click", () => {
  sort = "geo";
  render();
});
const bpaToggle = $<HTMLInputElement>("bpa-toggle");
bpaToggle.addEventListener("change", () => {
  useBpa = bpaToggle.checked;
  render();
});

// Slider axis labels
// Amounts in dollars, unless the scale is marked data-plain (a distance)
function fmtTick(v: number, signed: boolean, plain: boolean) {
  const cur = plain ? "" : "$";
  if (v === 0) return `${cur}0`;
  const a = Math.abs(v),
    k = a >= 1e6 ? `${+(a / 1e6).toFixed(1)}M` : a >= 1000 ? `${+(a / 1000).toFixed(1)}k` : a;
  return `${v < 0 ? "−" : signed ? "+" : ""}${cur}${k}`;
}
function renderScale(sc: HTMLElement) {
  const r = $<HTMLInputElement>(sc.dataset.for ?? ""),
    min = +r.min,
    max = +r.max,
    signed = sc.hasAttribute("data-signed"),
    plain = sc.hasAttribute("data-plain");
  // "~" marks a minor tick: a mark with no label
  const ticks = (sc.dataset.ticks ?? "").split(",");
  sc.innerHTML = ticks
    .map(t => {
      const minor = t.startsWith("~"),
        v = +t.replace("~", "");
      const q = (v - min) / (max - min);
      if (minor) return `<span class="minor" style="left:calc(9px + (100% - 18px) * ${q})"></span>`;
      const cls = v === min ? "first" : v === max ? "last" : "";
      const left = v === min ? "0" : v === max ? "100%" : `calc(9px + (100% - 18px) * ${q})`;
      return `<span class="${cls}${v === 0 && min < 0 ? " zero" : ""}" style="left:${left}">${fmtTick(v, signed, plain)}</span>`;
    })
    .join("");
}
document.querySelectorAll<HTMLElement>(".scale[data-ticks]").forEach(renderScale);

// Tooltips: hover with a mouse, focus with the keyboard, or tap on touch.
const tip = $("tip");
let tipFor: HTMLElement | null = null;
let tipAnchorBounds: DOMRect;
let tipPageScroll = [0, 0]; // document scroll offsets when the tip opened
function showTip(btn: HTMLElement) {
  if (document.body.dataset.calculating === "true") return;
  if (tipFor && tipFor !== btn) tipFor.removeAttribute("aria-describedby");
  const seg = segTips.get(btn);
  if (seg) tip.innerHTML = seg;
  else tip.textContent = btn.dataset.tip ?? "";
  tip.hidden = false;
  tipFor = btn;
  for (const x of document.querySelectorAll(".stack i.hot, .ben.hot")) x.classList.remove("hot");
  if (seg) btn.classList.add("hot");
  btn.setAttribute("aria-describedby", "tip");
  const b = btn.getBoundingClientRect(),
    w = tip.offsetWidth,
    h = tip.offsetHeight;
  tipAnchorBounds = b;
  tipPageScroll = [scrollX, scrollY];
  const left = Math.max(12, Math.min(b.left + b.width / 2 - w / 2, innerWidth - w - 12));
  // Chart segments: show above the segment so the province labels stay visible; info icons: below
  let top = seg ? b.top - h - 8 : b.bottom + 8;
  if (seg && top < 8) top = b.bottom + 8;
  if (!seg && top + h > innerHeight - 8) top = Math.max(8, b.top - h - 8);
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}
function hideTip() {
  if (tipFor) {
    tipFor.removeAttribute("aria-describedby");
    tipFor.classList.remove("hot");
  }
  tip.hidden = true;
  tipFor = null;
}
const tipTarget = (t: EventTarget | null) =>
  closest(t, ".info") || closest(t, ".stack i, .col .ben, .net-bar, button.code");
document.addEventListener("pointerover", e => {
  const b = tipTarget(e.target);
  if (b && e.pointerType === "mouse") showTip(b);
});
document.addEventListener("pointerout", e => {
  const b = tipTarget(e.target);
  if (b && e.pointerType === "mouse" && !b.contains(e.relatedTarget instanceof Node ? e.relatedTarget : null))
    hideTip();
});
document.addEventListener("focusin", e => {
  const b = closest(e.target, ".info, button.code");
  if (b) showTip(b);
});
document.addEventListener("focusout", e => {
  if (closest(e.target, ".info, button.code")) hideTip();
});
document.addEventListener(
  "click",
  e => {
    const b = closest(e.target, ".info");
    const seg = closest(e.target, ".stack i, .col .ben, .net-bar, button.code");
    if (b) {
      e.preventDefault();
      e.stopPropagation();
      showTip(b);
    } // preventDefault: an info button only shows its tip, even inside another control
    else if (seg) showTip(seg);
    else if (tipFor) hideTip();
  },
  true,
);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && tipFor) hideTip();
});
addEventListener(
  "scroll",
  e => {
    if (!tipFor || closest(e.target, ".cc-scroll")) return;
    // A scroll that happened before the tap can deliver its event after the tooltip opens, so dismiss only when
    // the page or the trigger has moved since then. The page check covers a trigger pinned in place (mobile chart).
    const bounds = tipFor.getBoundingClientRect();
    if (
      scrollX !== tipPageScroll[0] ||
      scrollY !== tipPageScroll[1] ||
      bounds.left !== tipAnchorBounds.left ||
      bounds.top !== tipAnchorBounds.top
    )
      hideTip();
  },
  { passive: true, capture: true },
);
addEventListener("resize", () => {
  if (tipFor) hideTip();
});

onDoubleTap($("cg"), resetCg);
onDoubleTap($("cg-range"), resetCg);
// The pinned portion follows the actual plot height, including zoom and larger text.
new ResizeObserver(([entry]) => {
  const compactLabels = entry.contentRect.width <= 520;
  if (compactLabels !== narrowPlot) {
    narrowPlot = compactLabels;
    render();
  }
  const results = $("results");
  const plot = qs(results, ".cc-scroll");
  const pinned = $("province-view").hidden ? 0 : plot.offsetHeight + 8;
  document.documentElement.style.setProperty("--pin-height", `${pinned + 8}px`);
  results.style.setProperty("--results-height", `${results.offsetHeight}px`);
}).observe($("results"));
fillSelects();
homeSel.addEventListener("change", () => {
  home = homeSel.value;
  propOverride = null;
  propertyTaxBill = null;
  propertyBillBasis = "gross";
  propertyReliefApplied = {};
  historicalRelief = {};
  schoolTax = null;
  bcNorthernRural = false;
  territorialRelief = territorialReliefDefaults();
  for (const v of Object.values(RELIEF_NUMBERS)) v.set(null);
  if (dest === home) dest = home === "AB" ? "BC" : "AB";
  fillSelects();
  render();
});
destSel.addEventListener("change", () => {
  dest = destSel.value;
  render();
});
$("detail-body").addEventListener("click", e => {
  const b = closest(e.target, "[data-view]");
  if (!b) return;
  view = b.dataset.view === "dest" ? "dest" : "home";
  render();
});
syncAll();
syncSpend();
syncHome();
$("view-provinces").addEventListener("click", () => {
  resultsView = "nationwide";
  render();
});
$("view-history").addEventListener("click", () => {
  resultsView = "history";
  render();
});
$("view-detail").addEventListener("click", () => {
  resultsView = "detail";
  render();
});
$("history-real").addEventListener("click", () => {
  historyMode = "real";
  render();
});
$("history-nominal").addEventListener("click", () => {
  historyMode = "nominal";
  render();
});
rentIn.value = rent.toLocaleString("en-CA");
render();
