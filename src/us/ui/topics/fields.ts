import materiality from "../../../../data/us/materiality.json" with { type: "json" };
import { displayDistance, displayEfficiency, metricDistance, metricEfficiency } from "../../../ui/driving-units.ts";
import {
  careDaysProblem,
  clearSouthAtlanticPension,
  comparisonBills,
  nmCounties,
  outsideWorkingAgeCoverage,
  propertyBill,
  qualifyingPayments,
  retainKansasReceipt,
  savedComparisonBills,
  type UsScenario,
} from "../../contracts/household.ts";
import { clearPropertyAmounts } from "../../contracts/property-amounts.ts";
import type { ResolvedInput } from "../../contracts/values.ts";
import { regions } from "../../data/load.ts";
import { assumedSeniorResidence, ownerDescription, seniorResidenceExample } from "../../data/senior-residences.ts";
import { resolveNhHomesteadRelief, usesNortheastLaunchClaims } from "../../engine/defaults/resolve.ts";
import { section24Dependent } from "../../engine/state/credits/shared.ts";
import { decimalSum } from "../../engine/wage-arithmetic.ts";
import { paymentBill } from "./cards.ts";
import type { FederalTopicLimits, TopicEstimate } from "./estimate.ts";
import { evidenceText } from "./evidence.ts";
import { qualifyingPayment } from "./qualifying-payment.ts";
import type { Topic, TopicView } from "./view.ts";

// A relief switch and its corresponding bill can arrive in two successive edits. Keep the one
// expected amount with this edit only. A saved Yes or No is never evidence of a switch.
type Home = NonNullable<UsScenario["homeOverrides"]>;
const convertedBill = new WeakMap<Home, number>();

/** Repair obsolete records in older links after the calculator has checked them. */
export function clearStaleAnswers(s: UsScenario, estimate: TopicEstimate) {
  let repaired = false;
  if (estimate.clearStaleMeCare && s.filingUnit.meCareProviderExpenses) {
    delete s.filingUnit.meCareProviderExpenses;
    repaired = true;
  }
  // The estimate already ignores an over-income owner's parcel. Keep it for the next pay edit.
  if (
    estimate.clearStaleNhDp8 &&
    s.tenure === "renter" &&
    (s.nhHomesteadRelief || s.homeOverrides?.nhHomesteadRelief)
  ) {
    delete s.nhHomesteadRelief;
    delete s.homeOverrides?.nhHomesteadRelief;
    if (s.homeOverrides && Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
    repaired = true;
  }
  return repaired;
}

/** Carry the pending conversion across the editor's trial and acceptance copies, never into a save. */
export function continueBillSwitch(from: UsScenario, to: UsScenario) {
  const expected = from.homeOverrides && convertedBill.get(from.homeOverrides);
  if (expected !== undefined && to.homeOverrides) convertedBill.set(to.homeOverrides, expected);
}

/** Apply the same retirement rule before writing any home or comparison bill. */
function retireOldBill(s: UsScenario, state: UsScenario["home"], value?: number) {
  const old = propertyBill(s, state);
  const home = state === s.home ? s.homeOverrides : undefined;
  const conversion = home && value !== undefined && convertedBill.get(home) === value;
  if (home) convertedBill.delete(home);
  if (old === undefined || old === value || conversion) return;
  clearPropertyAmounts(s, state);
  if (home && value === undefined) {
    delete home.propertyReliefAlreadyIncluded;
    delete home.ksPriorYearRefundReceived;
    delete home.ksPriorYearRefundAwarded;
    retainKansasReceipt(s);
    if (home.ksHomestead) delete home.ksHomestead.federalEitcReceived;
  }
}

export function setComparisonBill(s: UsScenario, bill: (typeof savedComparisonBills)[number], value?: number) {
  retireOldBill(s, bill.state, value);
  setOptional(s, bill.key, value);
}

// These payments can reduce the year's cost without appearing on the assessor's bill.
const separateRelief: Partial<Record<UsScenario["home"], string>> = {
  "US-AZ": "Form 140PTC refund",
  "US-CT": "Schedule 3 property tax credit",
  "US-IL": "Schedule ICR property tax credit",
  "US-KS": "Homestead, SAFESR or property tax freeze refund",
  "US-MA": "Senior Circuit Breaker credit",
  "US-ME": "Property Tax Fairness Credit",
  "US-MI": "Homestead Property Tax Credit",
  "US-MN": "M1PR homestead refund",
  "US-MO": "Missouri Property Tax Credit",
  "US-MT": "Form 2EC elderly homeowner credit",
  "US-NE": "Form PTC community college credit",
  "US-NH": "DP-8 property tax relief",
  "US-NJ": "ANCHOR, Senior Freeze or Stay NJ payment",
  "US-NM": "PIT-RC county or senior rebate",
  "US-NY": "IT-214 real property tax credit",
  "US-OK": "Form 538-H refund",
  "US-PA": "PA-1000 rebate",
  "US-RI": "RI-1040H property tax relief",
  "US-WI": "school property tax or homestead credit",
  "US-WV": "senior citizens or homestead excess property tax credit",
  "US-WY": "Wyoming property tax refund",
};

// Only these refunds can be included in the entered amount instead of calculated
// on the return. The Home tests compare gross and net bills for every program.
function reliefHint(home: UsScenario["home"], payment: string, choice?: string) {
  const assessor =
    "On the bill only means the assessor’s reductions are included. " +
    (choice ? `Select ${choice} for that bill before separate payments. ` : "");
  if (home === "US-NJ")
    return `${assessor}We calculate the separately paid ${payment}. Choose Yes if you already took that off too and enter the amount included. Choose No for a bill before payments. The senior estimate keeps earlier claims with either answer. With Yes, enter zero if none of those payments reduced your bill.`;
  if (["US-MN", "US-NM", "US-WY"].includes(home))
    return `${assessor}We calculate the separately paid ${payment}. Choose Yes if you already took that off too. Choose No for a bill before that refund.`;
  const before = `Enter the bill before the ${payment}. We calculate it separately. If you subtracted it, add it back.`;
  if (home === "US-WI") return `${assessor}${before}`;
  return `${assessor}${before} Yes keeps separate refunds. Choose No for a bill before assessor reductions.`;
}

export class FieldError extends Error {
  readonly fieldId: string;
  constructor(fieldId: string, message: string) {
    super(message);
    this.fieldId = fieldId;
  }
}

export interface TopicField {
  id: string;
  label: string;
  entered: boolean;
  // Explicit input and effective engine value can differ, e.g. a payroll reduction capped at wages.
  entry: string;
  effective: string;
  beside?: string;
  /** Formatted amount used in the total. Null means no amount is available to name. */
  resolved?: string | null;
  hint?: string;
  choices?: [string, string][];
  emptyChoice?: string;
  emptyOrigin?: string;
  alwaysEditable?: boolean;
  clearGroup?: readonly string[];
  clearLabel?: string;
  hideClear?: boolean;
  set?: (text: string) => void;
}

const round = (n: number, digits: number) => Number(n.toFixed(digits)).toString();
const formatCents = (n: number) => round(n, 2);
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const validNumber = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
type NumericKind = "amount" | "cents" | "age" | "days" | "money" | "percent" | "months" | "distance" | "efficiency";

function markMixed(adult: UsScenario["filingUnit"]["adults"][number], state: UsScenario["home"], mixed: boolean) {
  const states = new Set(adult.mixedPensions);
  if (mixed) states.add(state);
  else states.delete(state);
  if (states.size) adult.mixedPensions = [...states];
  else delete adult.mixedPensions;
}

function parseCents(raw: string, label: string, fieldId: string): number {
  const n = Number(raw);
  if (!validNumber.test(raw) || !Number.isFinite(n) || !Number.isSafeInteger(Math.round(n * 100))) {
    throw new FieldError(fieldId, `Enter ${label.toLowerCase()} as a nonnegative dollar amount, or clear the field.`);
  }
  return Math.round(n * 100) / 100;
}

const socialSecurityIds = (n: number) =>
  [`socialSecurityGross-${n}`, `socialSecurityTaxable-${n}`, `socialSecurityNontaxable-${n}`] as const;

export function applySocialSecurity(
  adult: UsScenario["filingUnit"]["adults"][number],
  n: number,
  pending: ReadonlyMap<string, string>,
) {
  const [grossId, taxableId, nontaxableId] = socialSecurityIds(n);
  if (!pending.has(grossId) && !pending.has(taxableId) && !pending.has(nontaxableId)) return;
  const existing = adult.socialSecurityBenefits ?? adult.unfiledSocialSecurity;
  const rawGross = pending.get(grossId) ?? (existing === undefined ? "" : formatCents(existing.gross));
  const rawTaxable =
    pending.get(taxableId) ?? (adult.socialSecurityBenefits ? formatCents(adult.socialSecurityBenefits.taxable) : "");
  const rawNontaxable =
    pending.get(nontaxableId) ?? (existing?.nontaxable === undefined ? "" : formatCents(existing.nontaxable));

  if (rawGross === "" && rawTaxable === "" && rawNontaxable === "") {
    delete adult.socialSecurityBenefits;
    delete adult.unfiledSocialSecurity;
    return;
  }
  if (rawGross === "") {
    throw new FieldError(
      grossId,
      `Enter earner ${n} gross Social Security benefits (SSA-1099), or clear taxable and nontaxable benefits.`,
    );
  }
  const gross = parseCents(rawGross, `earner ${n} gross Social Security benefits`, grossId);
  const taxable =
    rawTaxable === "" ? 0 : parseCents(rawTaxable, `earner ${n} taxable Social Security benefits`, taxableId);
  const nontaxable =
    rawNontaxable === ""
      ? undefined
      : rawNontaxable.startsWith("-")
        ? -parseCents(rawNontaxable.slice(1), `earner ${n} excess repayment`, nontaxableId)
        : parseCents(rawNontaxable, `earner ${n} nontaxable Social Security benefits`, nontaxableId);
  if (nontaxable !== undefined && nontaxable < 0 && taxable !== 0)
    throw new FieldError(nontaxableId, "Enter zero taxable benefits for a statement with a negative Box 5.");
  if (Math.round(taxable * 100) + Math.round((nontaxable ?? 0) * 100) > Math.round(gross * 100)) {
    const targetId =
      pending.has(nontaxableId) && nontaxable !== undefined
        ? nontaxableId
        : pending.has(taxableId)
          ? taxableId
          : pending.has(grossId)
            ? grossId
            : nontaxable !== undefined
              ? nontaxableId
              : taxableId;
    throw new FieldError(
      targetId,
      `Earner ${n} taxable and nontaxable Social Security benefits cannot exceed gross benefits.`,
    );
  }
  if (rawTaxable === "") {
    if (nontaxable !== undefined && nontaxable < 0)
      throw new FieldError(taxableId, "Enter zero taxable benefits for a statement with a negative Box 5.");
    delete adult.socialSecurityBenefits;
    adult.unfiledSocialSecurity = nontaxable === undefined ? { gross } : { gross, nontaxable };
    return;
  }
  delete adult.unfiledSocialSecurity;
  adult.socialSecurityBenefits = nontaxable === undefined ? { gross, taxable } : { gross, taxable, nontaxable };
}

export function validateCombinedSocialSecurity(
  adults: UsScenario["filingUnit"]["adults"],
  pending: ReadonlyMap<string, string>,
  maxTaxableRate?: number,
) {
  if (maxTaxableRate === undefined) return;
  let totalGrossCents = 0;
  let totalTaxableCents = 0;
  for (const adult of adults) {
    totalGrossCents += Math.round((adult.unfiledSocialSecurity?.gross ?? 0) * 100);
    for (const statement of [adult.socialSecurityBenefits, adult.railroadEquivalentBenefits]) {
      if (!statement) continue;
      totalGrossCents += Math.round(statement.gross * 100);
      totalTaxableCents += Math.round(statement.taxable * 100);
    }
  }
  const maxTaxableCents = Math.round(totalGrossCents * maxTaxableRate);
  if (totalTaxableCents <= maxTaxableCents) return;
  let targetId = "socialSecurityTaxable-1";
  for (let i = adults.length - 1; i >= 0; i--) {
    const ss = adults[i].socialSecurityBenefits;
    if (!ss) continue;
    const n = i + 1;
    if (pending.has(`socialSecurityTaxable-${n}`)) {
      targetId = `socialSecurityTaxable-${n}`;
      break;
    }
    if (pending.has(`socialSecurityGross-${n}`)) {
      targetId = `socialSecurityGross-${n}`;
      break;
    }
    if (ss.taxable > 0) {
      targetId = `socialSecurityTaxable-${n}`;
    }
  }
  const pct = round(maxTaxableRate * 100, 2);
  const capText = usd(maxTaxableCents / 100);
  const message =
    adults.length > 1
      ? `Combined taxable Social Security benefits cannot exceed ${pct}% of combined gross benefits (${capText}) on Form 1040 line 6b. Split the joint line 6b total between spouses instead of entering it twice.`
      : `Taxable Social Security benefits cannot exceed ${pct}% of gross benefits (${capText}) on Form 1040 line 6b.`;
  throw new FieldError(targetId, message);
}

function setOptional<T, K extends keyof T>(object: T, key: K, value: T[K] | undefined) {
  if (value === undefined) delete object[key];
  else object[key] = value;
}

type Adult = UsScenario["filingUnit"]["adults"][number];

function orWbfFields(s: UsScenario, adult: Adult, n: number): TopicField[] {
  const hours = s.orWbfHours && Object.hasOwn(s.orWbfHours, adult.id) ? s.orWbfHours[adult.id] : undefined;
  const periods = Array.isArray(hours);
  const flat = hours === "untracked-flat";
  const label = `Earner ${n} Oregon WBF`;
  function write(value?: number | "untracked-flat") {
    if (value !== undefined) s.orWbfHours = { ...s.orWbfHours, [adult.id]: value };
    else if (s.orWbfHours) {
      delete s.orWbfHours[adult.id];
      if (!Object.keys(s.orWbfHours).length) delete s.orWbfHours;
    }
  }
  const method: TopicField = {
    id: `orWbfMethod-${n}`,
    label: `${label} reporting`,
    alwaysEditable: true,
    entered: hours !== undefined,
    entry: flat ? "untracked-flat" : periods ? "periods" : "",
    effective: "",
    emptyChoice: "Enter annual hours",
    emptyOrigin: "Unknown",
    hideClear: true,
    choices: [["untracked-flat", "Full-year untracked weekly flat"]],
    hint: "Workers’ Benefit Fund (WBF). If hours are tracked, use actual hours. Only choose weekly flat for a full year of untracked work paid weekly or biweekly under a documented flat method. Add no extra hours. For other untracked work, enter the annual total from the employer’s documented contract, flat or other reasonable method. Oregon DCBS form 4999, pp. 4–5.",
    set(value) {
      if (value === "untracked-flat") write(value);
      else if (flat || periods) write();
    },
  };
  // Preserve pay-period rounding on incoming links until the user changes methods.
  if (periods) method.choices?.push(["periods", "Saved pay periods"]);
  if (flat || periods) return [method];
  const id = `orWbfHours-${n}`;
  return [
    method,
    {
      id,
      label: `${label} annual assessable hours`,
      alwaysEditable: true,
      entered: hours !== undefined,
      entry: hours === undefined ? "" : String(hours),
      effective: "Full-time assumed",
      emptyOrigin: "Assumed",
      hint: "Blank assumes full-time work for the year. For tracked hours, include overtime, orientation, required training and paid travel. Exclude leave, on-call and standby time. For flat reporting, enter your employer’s annual total without adding hours. Keep fractions. Enter zero for none. Annual totals estimate the assessment with one rounding per worker instead of per paycheck. Oregon DCBS form 4999, pp. 4–5.",
      set(raw) {
        if (!raw) return write();
        const value = Number(raw);
        if (!validNumber.test(raw) || !Number.isFinite(value))
          throw new FieldError(id, `Enter nonnegative annual hours for earner ${n}, or leave blank if unknown.`);
        write(value);
      },
    },
  ];
}

function ndPensionFields(adult: Adult, n: number): TopicField[] {
  const excluded = adult.ndPensionExclusions;
  const hasAmounts = Object.values(excluded ?? {}).some(amount => amount > 0);
  const amountsLabel = "Eligible amounts entered";
  const noneLabel = "No qualifying exclusions";
  const fields: TopicField[] = [
    {
      id: `ndPensionExclusions-${n}`,
      label: `Earner ${n} ND pension exclusions`,
      entered: excluded !== undefined,
      entry: excluded === undefined ? "" : hasAmounts ? "amounts" : "none",
      effective: excluded === undefined ? "Unclassified" : hasAmounts ? amountsLabel : noneLabel,
      choices: hasAmounts
        ? [
            ["none", noneLabel],
            ["amounts", amountsLabel],
          ]
        : [["none", noneLabel]],
      hint: "Choose No qualifying exclusions for an ordinary private pension, or enter each eligible amount below. The remainder stays taxable in North Dakota. The working-senior launch example assumes an ordinary private pension. Clear the classification to leave the pension source unknown.",
      set(value) {
        if (value === "none") adult.ndPensionExclusions = {};
        if (value === "") delete adult.ndPensionExclusions;
      },
    },
  ];
  for (const [key, label, hint] of [
    [
      "railroad",
      "railroad pension",
      "ND-1 line 8 takes the federally taxable Railroad Retirement Board pension portion. Exclude Tier 1 Social Security equivalent benefits from this entry.",
    ],
    [
      "peaceOfficer",
      "peace-officer pension",
      "ND-1 line 9 takes the taxable former employer-plan benefit for a licensed peace officer who meets the service or disability retirement test in the ND-1 instructions. Survivor and rollover-plan payments are ineligible.",
    ],
    [
      "military",
      "military pension",
      "ND-1 line 14 takes taxable military retirement, including eligible surviving-spouse benefits and qualifying dual-status military technician retirement.",
    ],
  ] as const) {
    const id = `ndPension-${key}-${n}`;
    const value = excluded?.[key];
    fields.push({
      id,
      label: `Earner ${n} ND ${label} (USD)`,
      hint,
      entered: value !== undefined,
      entry: value?.toString() ?? "",
      effective: value?.toString() ?? (excluded ? "0" : "Unclassified"),
      set(raw) {
        if (!adult.annualQualifyingPension || (raw === "" && adult.ndPensionExclusions?.[key] === undefined)) return;
        const next = { ...adult.ndPensionExclusions };
        if (raw === "") delete next[key];
        else next[key] = parseCents(raw, label, id);
        if (Object.keys(next).length) adult.ndPensionExclusions = next;
        else delete adult.ndPensionExclusions;
      },
    });
  }
  return fields;
}

const pitCgTip =
  "Enter distinct days from signed PIT-CG statements at each net daily fee. Count only care in New Mexico for less than a full day by eligible providers. Individual providers must be adults who are neither your dependents nor your spouse’s. You must pay over half the cost of keeping up the home, work during care (both spouses on a joint return, unless one qualifies as disabled), and receive no disqualifying public assistance. Enter federal expenses separately if eligible.";

function pitCgRecipients(unit: UsScenario["filingUnit"]) {
  const ids = new Set([
    ...unit.dependents.map(child => child.id),
    ...(unit.dependentCare?.persons.map(p => p.personId) ?? []),
    ...Object.keys(unit.nmPitRc?.custodialYearEndAges ?? {}),
    ...Object.keys(unit.nmPitRc?.qualifyingCare ?? {}),
  ]);
  return [...ids]
    .filter(id => !unit.adults.some(a => a.id === id))
    .map((id, i) => ({
      id,
      n: i + 1,
      label: i < unit.dependents.length ? `Dependent ${i + 1}` : `Other child ${id}`,
      rows: unit.nmPitRc?.qualifyingCare?.[id] ?? [],
    }));
}

/** The id of the person whose New Mexico care a field holds. */
export function pitCgPerson(id: string, unit: UsScenario["filingUnit"]) {
  const n = /^nm(?:Days|Fee|Age)-(\d+)/.exec(id)?.[1];
  return n && pitCgRecipients(unit).find(person => person.n === Number(n))?.id;
}

/** The same person's field after the roster changes. Undefined once that person has left. */
export function pitCgFieldId(id: string, from: UsScenario["filingUnit"], to: UsScenario["filingUnit"]) {
  const [, kind, n, row] = /^(orWfhdcHouseholdMember-|nm(?:Days|Fee|Age)-)(\d+)(.*)$/.exec(id) ?? [];
  if (!kind) return id;
  const person = pitCgRecipients(from).find(p => p.n === Number(n));
  const now = person && pitCgRecipients(to).find(p => p.id === person.id);
  return now && `${kind}${now.n}${row}`;
}

/** The same care statement's field once the accepted edits have closed up the blank rows above it. */
export function pitCgMovedId(
  id: string,
  from: UsScenario["filingUnit"],
  to: UsScenario["filingUnit"],
  pending: ReadonlyMap<string, string>,
) {
  const [, kind, n, row] = /^(nm(?:Days|Fee)-)(\d+)-(\d+)$/.exec(id) ?? [];
  const moved = pitCgFieldId(id, from, to);
  if (!kind || !moved) return moved;
  const saved = pitCgRecipients(from).find(p => p.n === Number(n))?.rows ?? [];
  const answered = Array.from({ length: saved.length + 1 }, (_, i) =>
    [
      pending.get(`nmDays-${n}-${i + 1}`) ?? saved[i]?.days ?? "",
      pending.get(`nmFee-${n}-${i + 1}`) ?? saved[i]?.dailyFee ?? "",
    ].some(text => text !== ""),
  );
  const index = Number(row) - 1;
  // A blank row becomes the one blank row at the end.
  const above = (answered[index] ? answered.slice(0, index) : answered).filter(Boolean).length;
  return moved.replace(/\d+$/, String(above + 1));
}

/** Unaccepted text is filed by the number shown on the page. Keep it with its person when someone above leaves. */
export function pitCgEdits(
  pending: ReadonlyMap<string, string>,
  from: UsScenario["filingUnit"],
  to: UsScenario["filingUnit"],
) {
  const edits = new Map<string, string>();
  for (const [id, text] of pending) {
    const now = pitCgFieldId(id, from, to);
    if (now) edits.set(now, text);
  }
  return edits;
}

// Validate the pair together so the first edit never commits a made-up daily fee or day count.
function applyPitCg(s: UsScenario, pending: ReadonlyMap<string, string>) {
  const unit = s.filingUnit;
  for (const { id, n, rows } of pitCgRecipients(unit)) {
    const next = [];
    let changed = false;
    for (let i = 0; i <= rows.length; i++) {
      const daysId = `nmDays-${n}-${i + 1}`,
        feeId = `nmFee-${n}-${i + 1}`;
      if (!pending.has(daysId) && !pending.has(feeId)) {
        if (rows[i]) next.push(rows[i]);
        continue;
      }
      changed = true;
      const days = pending.get(daysId) ?? String(rows[i]?.days ?? "");
      const fee = pending.get(feeId) ?? String(rows[i]?.dailyFee ?? "");
      if (!days && !fee) continue;
      if (!/^\d+$/.test(days) || !Number.isSafeInteger(Number(days)) || !Number(days))
        throw new FieldError(daysId, "Enter a positive whole number of qualifying days or clear both fields.");
      if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(fee))
        throw new FieldError(feeId, "Enter the net daily fee in dollars and cents or clear both fields.");
      next.push({ days: Number(days), dailyFee: parseCents(fee, "daily fee", feeId) });
    }
    // Text typed into a blank row and erased again answers nothing.
    if (!changed || JSON.stringify(next) === JSON.stringify(rows)) continue;
    const problem = careDaysProblem(next, s.year);
    const edited = [...pending.keys()].findLast(key => key.startsWith(`nmDays-${n}-`));
    if (problem) throw new FieldError(edited ?? `nmDays-${n}-1`, problem);
    unit.nmPitRc ??= {};
    unit.nmPitRc.qualifyingCare ??= {};
    const claim = unit.nmPitRc.qualifyingCare;
    if (next.length) claim[id] = next;
    else delete claim[id];
    // An empty record means "No qualifying days", which only that choice may say.
    if (!Object.keys(claim).length) delete unit.nmPitRc.qualifyingCare;
  }
}

export function showsState(home: UsScenario["home"], view: TopicView, state: UsScenario["home"]) {
  if (home === state || view.destination === state) return true;
  if (!comparisonBills.some(bill => bill.state === state)) return false;
  // The chart follows the home region until the user selects a region.
  const chart = view.region
    ? regions[view.region]
    : Object.values(regions).find(codes => codes.some(code => code === home));
  return chart?.some(code => code === state) ?? false;
}

function showsComparisonBill(s: UsScenario, view: TopicView, state: UsScenario["home"]) {
  return s.tenure === "owner" && s.home !== state && showsState(s.home, view, state);
}

export type OregonMembership = ReadonlySet<string>;

export function fieldsFor(
  topic: Topic,
  s: UsScenario,
  view: TopicView,
  estimate?: TopicEstimate,
  defaultTenure = false,
  okRelief = estimate?.okRelief,
  meCare = estimate?.meCare,
  nhDp8 = estimate?.nhDp8,
  membership: OregonMembership | undefined = estimate?.orCareMembers,
) {
  const fields: TopicField[] = [];
  const q = estimate?.quantities;
  const home = estimate?.home.status === "available" ? estimate.home : undefined;
  const inputs = home?.inputs;
  const away = estimate?.destination.status === "available" ? estimate.destination : undefined;
  const assumed = [...(home?.assumedAnswers ?? []), ...(away?.assumedAnswers ?? [])];
  function disclosedFields() {
    for (const answer of assumed) {
      const field = fields.find(f => f.id === answer.control);
      if (!field || answer.control === "relief") continue;
      // A county entry replaces the Montgomery grant. Keep the levy estimate and its own help here.
      if (answer.control === "countyEffectivePercentOfGross") continue;
      if (field.entered) {
        // Entering gross rent still leaves Maine's utility deduction estimated.
        if (answer.control === "monthlyQualifyingRent" && answer.label === "Monthly gross rent (USD)")
          field.hint = `${answer.note} ${field.hint}`;
        continue;
      }
      if (typeof answer.blank?.value === "number" && qualifyingPayments.some(p => p.key === field.id)) {
        field.effective = answer.blank.value.toLocaleString("en-US");
        field.resolved = String(answer.blank.value);
      } else field.effective = `${answer.effective} assumed`;
      field.hint = [answer.note, field.hint].filter(Boolean).join(" ");
    }
    return fields;
  }
  const nmBeforeRebate = s.home === "US-NM" && !s.filingUnit.adults.some(outsideWorkingAgeCoverage);
  const metric = view.units === "metric";
  function numeric(
    id: string,
    label: string,
    kind: NumericKind,
    entry: number | undefined,
    resolved: ResolvedInput | undefined,
    write: (value?: number) => void,
    help = "",
  ) {
    function display(n: number) {
      if (kind === "efficiency") return n === 0 && !metric ? "∞" : round(displayEfficiency(n, view.units), 6);
      if (kind === "distance") return round(metric ? metricDistance(n, "us") : n, 0);
      if (kind === "money") return String(Math.round(n));
      return String(n);
    }
    const evidence = resolved && "evidence" in resolved ? resolved.evidence : undefined;
    const source = evidence && evidenceText(evidence, estimate?.sources ?? {});
    const prefill = resolved?.status === "available" ? display(resolved.value) : "";
    const field: TopicField = {
      id,
      label,
      entered: entry !== undefined,
      entry: entry === undefined ? prefill : display(entry),
      effective: resolved && resolved.status !== "available" ? resolved.reason : prefill,
      resolved: resolved && (prefill || null),
      hint: [help, source].filter(Boolean).join(" "),
      set(raw) {
        if (raw === "") return write(undefined);
        if (kind === "cents") return write(parseCents(raw, label, id));
        if (raw === "∞" && kind === "efficiency" && !metric) return write(0);
        const n = Number(raw);
        if (
          !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ||
          !Number.isFinite(n) ||
          (kind === "percent" && n > 100) ||
          (kind === "age" && !Number.isSafeInteger(n)) ||
          (kind === "months" && (!Number.isInteger(n) || n > 12)) ||
          ((kind === "money" || kind === "amount") && !Number.isSafeInteger(Math.round(n)))
        )
          throw new Error(
            `Enter ${label.toLowerCase()} ${kind === "percent" ? "from 0 to 100" : kind === "months" ? "as whole months from 0 to 12" : "as a nonnegative number"}, or clear the field for its default.`,
          );
        let value = n;
        if (kind === "money") value = Math.round(n);
        if (kind === "distance" && metric) value = displayDistance(n, "us");
        if (kind === "efficiency") value = metricEfficiency(n, view.units);
        if (!Number.isFinite(value)) throw new Error(`Enter a finite value for ${label.toLowerCase()}.`);
        write(value);
      },
    };
    fields.push(field);
    return field;
  }
  function choice(
    id: string,
    label: string,
    entry: string | undefined,
    effective: string,
    choices: [string, string][],
    set: (text: string) => void,
    hint?: string,
    alwaysEditable = false,
  ) {
    fields.push({
      id,
      label,
      entered: entry !== undefined,
      entry: entry ?? "",
      effective,
      choices,
      set,
      hint,
      alwaysEditable,
    });
  }
  function shared(key: keyof UsScenario["household"], label: string, kind: NumericKind = "money", hint = "") {
    numeric(key, label, kind, s.household[key], q?.[key], n => setOptional(s.household, key, n), hint);
  }
  function scoped(
    key:
      | "combinedSalesPercent"
      | "countyEffectivePercentOfGross"
      | "cityEffectivePercentOfGross"
      | "paCityIncomeTaxPercentOfGross"
      | "dcIncomeTaxPaid"
      | "wiPropertyTaxPaid"
      | "dcPropertyTaxPaid"
      | "annualPropertyBill"
      | "ksRefundAdvance"
      | "nePtcQualifiedPaid",
    label: string,
    resolved?: ResolvedInput,
    hint = "",
  ) {
    return numeric(
      key,
      label,
      key === "annualPropertyBill"
        ? "amount"
        : key === "ksRefundAdvance" ||
            key === "dcIncomeTaxPaid" ||
            key === "wiPropertyTaxPaid" ||
            key === "dcPropertyTaxPaid" ||
            key === "nePtcQualifiedPaid"
          ? "money"
          : "percent",
      s.homeOverrides?.[key],
      resolved,
      n => {
        if (key === "annualPropertyBill") retireOldBill(s, s.home, n);
        if (n !== undefined) {
          s.homeOverrides ??= { home: s.home, year: s.year };
          s.homeOverrides[key] = n;
        } else if (s.homeOverrides) delete s.homeOverrides[key];
        // Retyping a city rate can pass through zero. An explicit zero EIT remains valid.
        if (
          key === "cityEffectivePercentOfGross" &&
          s.homeOverrides &&
          (n === undefined || (n === 0 && s.homeOverrides.paCityIncomeTaxPercentOfGross !== 0))
        ) {
          delete s.homeOverrides.paCityIncomeTaxPercentOfGross;
        }
      },
      hint,
    );
  }
  const workers = q?.workers.status === "complete" ? q.workers.value : [];
  const adults = s.filingUnit.adults;
  if (topic === "Dependent care") {
    const unit = s.filingUnit;
    if (s.home === "US-OR" || view.destination === "US-OR") {
      for (const [i, child] of unit.dependents.entries()) {
        const entry = child.orWfhdcHouseholdMember?.toString();
        if (entry === undefined && !membership?.has(child.id)) continue;
        fields.push({
          id: `orWfhdcHouseholdMember-${i + 1}`,
          label: `Dependent ${i + 1} · Does this child count in your household for Oregon’s care credit?`,
          entered: entry !== undefined,
          entry: entry ?? "",
          effective: "",
          choices: [
            ["true", "Yes"],
            ["false", "No"],
          ],
          hint: "Usually count a child who lived with you for more than half the year and whom you can claim as a dependent. If both parents live together, only the parent claiming the child counts them. If divorced, legally separated or permanently living apart, count a child in your primary custody even if you let the other parent claim them. Choose No if the other parent had primary custody and let you claim them. Usually the child spent more nights with the custodial parent. Equal nights go to the parent with higher adjusted gross income.",
          set: raw => setOptional(child, "orWfhdcHouseholdMember", raw === "" ? undefined : raw === "true"),
        });
      }
    }
    if (meCare && (s.home === "US-ME" || view.destination === "US-ME")) {
      const { total, possibleQuality } = meCare;
      const statement = unit.meCareProviderExpenses;
      fields.push({
        id: "meStar5",
        label: "Maine Star 5 care (USD)",
        entered: !!statement,
        entry: statement ? String(statement.star5) : "",
        effective: "",
        alwaysEditable: true,
        emptyOrigin: "Required",
        hint: `Of the ${usd(total)} on federal Form 2441 line 2(d), enter the amount paid to providers with a Maine Star 5 Quality Certificate. Enter zero if all care was regular. The remaining expenses count as regular care.`,
        set(raw) {
          if (!raw) {
            delete unit.meCareProviderExpenses;
            return;
          }
          const star5 = Math.round(Number(raw));
          if (!validNumber.test(raw) || !Number.isSafeInteger(star5) || star5 > possibleQuality)
            throw new FieldError("meStar5", `Enter Maine Star 5 expenses from $0 to ${usd(possibleQuality)}.`);
          unit.meCareProviderExpenses = { regular: total - star5, star5 };
        },
      });
      if (statement)
        fields.push({
          id: "meRegular",
          label: "Maine regular care (USD)",
          entered: false,
          emptyOrigin: "Calculated",
          entry: "",
          effective: usd(statement.regular),
          alwaysEditable: true,
          hint: "Federal Form 2441 line 2(d) expenses minus the amount paid to Maine Star 5 providers.",
        });
    }
    if (s.home === "US-NE" || view.destination === "US-NE") {
      numeric(
        "neReservation",
        "Nebraska Form 7203 reservation (USD)",
        "money",
        unit.neForm7203ReservedAmount,
        undefined,
        v => setOptional(unit, "neForm7203ReservedAmount", v),
        "Enter the amount reserved by Nebraska DOR after any proration. Enter zero for a denied application or no claim. Clear if unknown.",
      );
      for (const [i, child] of unit.dependents.entries()) {
        const n = i + 1;
        const yesNo = (
          key: string,
          label: string,
          value: boolean | undefined,
          set: (v?: boolean) => void,
          hint: string,
        ) =>
          choice(
            `${key}-${n}`,
            `Dependent ${n} · ${label}`,
            value === undefined ? undefined : value ? "yes" : "no",
            value === undefined ? "" : value ? "Yes" : "No",
            [
              ["yes", "Yes"],
              ["no", "No"],
            ],
            raw => set(raw === "" ? undefined : raw === "yes"),
            hint,
          );
        yesNo(
          "neCertified",
          "On DOR certificate",
          unit.neForm7203CertifiedChildIds?.includes(child.id),
          v => {
            if (v === undefined) {
              delete unit.neForm7203CertifiedChildIds;
              return;
            }
            const ids = new Set(unit.neForm7203CertifiedChildIds);
            if (v) ids.add(child.id);
            else ids.delete(child.id);
            unit.neForm7203CertifiedChildIds = [...ids];
          },
          "Select Yes for every child listed on the approved Form 7203 Part B. Clearing this answer resets the certificate list for the household.",
        );
        yesNo(
          "neParent",
          "Parent or legal guardian",
          child.neParentOrLegalGuardian,
          v => setOptional(child, "neParentOrLegalGuardian", v),
          "Confirm that you or your spouse are this child’s parent, foster parent or legal guardian.",
        );
        yesNo(
          "neEnrolled",
          "Qualifying enrollment",
          child.neQualifyingCareProgram,
          v => setOptional(child, "neQualifyingCareProgram", v),
          "Was the child enrolled with a qualifying Nebraska child care provider? Enrollment is optional for households qualifying under the poverty exception.",
        );
      }
    }
    if (showsState(s.home, view, "US-NM")) {
      const rows = unit.nmPitRc?.qualifyingCare;
      const signed = rows && Object.values(rows).some(r => r.length);
      choice(
        "nmCareClaim",
        "New Mexico PIT-CG statements",
        rows ? (signed ? "signed" : "none") : undefined,
        signed ? "Signed days" : rows ? "No qualifying days" : "",
        signed
          ? [
              ["signed", "Signed days"],
              ["none", "No qualifying days"],
            ]
          : [["none", "No qualifying days"]],
        raw => {
          if (raw === "none") {
            unit.nmPitRc ??= {};
            unit.nmPitRc.qualifyingCare = {};
          } else if (!raw && unit.nmPitRc) delete unit.nmPitRc.qualifyingCare;
        },
        "Choose No qualifying days to record a nonclaim and remove all statements. To claim, enter days and fees below. " +
          pitCgTip,
      );
      numeric(
        "nmPitRcIncome",
        "Other New Mexico PIT-RC household income (USD)",
        "money",
        unit.nmPitRc?.additionalHouseholdIncome,
        undefined,
        v => {
          if (v !== undefined) unit.nmPitRc ??= {};
          if (unit.nmPitRc) setOptional(unit.nmPitRc, "additionalHouseholdIncome", v);
        },
        "Enter remaining modified gross income for everyone in the household, or zero to confirm none. Exclude wages, pensions, gross Social Security, railroad benefits and excluded care benefits already entered.",
      );
      for (const { id, n, label, rows } of pitCgRecipients(unit)) {
        if (n > unit.dependents.length)
          numeric(
            `nmAge-${n}`,
            `${label} · December age`,
            "age",
            unit.nmPitRc?.custodialYearEndAges?.[id],
            undefined,
            v => {
              if (v !== undefined) {
                unit.nmPitRc ??= {};
                unit.nmPitRc.custodialYearEndAges ??= {};
                unit.nmPitRc.custodialYearEndAges[id] = v;
              } else if (unit.nmPitRc?.custodialYearEndAges) delete unit.nmPitRc.custodialYearEndAges[id];
            },
            "Enter the custodial child’s age on December 31 for PIT-CG column B.",
          );
        for (let i = 0; i <= rows.length; i++) {
          const pair = [`nmDays-${n}-${i + 1}`, `nmFee-${n}-${i + 1}`];
          for (const [index, name] of ["Qualifying days", "Net daily fee (USD)"].entries()) {
            const entry = String((index ? rows[i]?.dailyFee : rows[i]?.days) ?? "");
            fields.push({
              id: pair[index],
              label: `${label} · ${name} ${i + 1}`,
              entry,
              effective: entry,
              entered: !!entry,
              hint: pitCgTip,
              clearGroup: pair,
              set: () => {
                /* applyPitCg writes both fields together. */
              },
            });
          }
        }
      }
    }
    return disclosedFields();
  }
  // Without an estimate, applyTopicPending needs all bindings to write the
  // edited values. In the editor, keep saved answers available for correction.
  if ((topic === "Household" || topic === "Retirement") && showsState(s.home, view, "US-OK")) {
    const unit = s.filingUnit;
    const needed = (path: string) => !okRelief || okRelief.gaps.includes(path);
    // The engine stops at the first gap. A claim exclusion or any one receipt
    // can settle the return before that particular question is answered.
    const missingReceipts = needed("okOtherReceipts") || needed("okEitcReceived");
    const sales =
      okRelief?.sales ||
      needed("okSalesClaim") ||
      needed("okSalesResident") ||
      (missingReceipts && unit.okSalesClaim !== "excluded");
    const property = s.tenure === "owner" && (needed("okPropertyClaim") || okRelief?.property);
    const receipts = sales || property || missingReceipts;
    const example = assumedSeniorResidence(s, "US-OK");
    if (sales || unit.okSalesClaim)
      choice(
        "okSalesClaim",
        "Oklahoma 538-S eligibility",
        unit.okSalesClaim,
        example && okRelief?.sales ? "Ordinary claim" : "Unconfirmed",
        [
          ["ordinary", "Ordinary claim"],
          ["disability", "Disability limiting employment"],
          ["excluded", "No claim"],
        ],
        v => setOptional(unit, "okSalesClaim", (v as typeof unit.okSalesClaim) || undefined),
        "For 538-S Step 3, choose disability only if you or your spouse have a physical disability that substantially limits employment. Proof is required, such as a physician’s certification. Blindness alone does not qualify. Claim on time as a full-year resident. Choose No claim if DHS paid the relief, you received TANF or another disqualification applies.",
        true,
      );
    for (const [i, dependent] of unit.dependents.entries())
      if (dependent.eligibleSsn && section24Dependent(dependent) && (sales || dependent.okSalesResident !== undefined))
        choice(
          `okSalesResident-${i + 1}`,
          `Dependent ${i + 1} Oklahoma full-year residence`,
          dependent.okSalesResident?.toString(),
          "Unconfirmed",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(dependent, "okSalesResident", v === "" ? undefined : v === "true"),
          "For 538-S only, confirm Oklahoma domicile all year or since birth. Confirm domicile separately for part-year or absent household members. A full year in the home or a newborn living there counts unless overridden. A federal claim and eligible SSN are also required.",
          true,
        );
    if (property || (s.tenure === "owner" && unit.okPropertyClaim))
      choice(
        "okPropertyClaim",
        "Oklahoma 538-H eligibility",
        unit.okPropertyClaim,
        example && okRelief?.property ? "Qualifying owner" : "Unconfirmed",
        [
          ["eligible", "Qualifying owner"],
          ["excluded", "Does not qualify"],
        ],
        v => setOptional(unit, "okPropertyClaim", (v as typeof unit.okPropertyClaim) || undefined),
        "Form 538-H requires an owner who maintained the home and met the age or full-year total disability test. Use your paid homestead bill before this refund.",
        true,
      );
    function receipt(
      id: string,
      label: string,
      value: number | undefined,
      write: (amount?: number) => void,
      hint: string,
    ) {
      fields.push({
        id,
        label,
        hint,
        alwaysEditable: true,
        entered: value !== undefined,
        entry: value === undefined ? "" : formatCents(value),
        effective: "",
        emptyOrigin: example && (okRelief?.sales || okRelief?.property) ? "Default" : "Unknown",
        set: raw => write(raw ? parseCents(raw, label, id) : undefined),
      });
    }
    if (receipts || unit.okOtherReceipts !== undefined)
      receipt(
        "okOtherReceipts",
        "Oklahoma other receipts (USD)",
        unit.okOtherReceipts,
        v => setOptional(unit, "okOtherReceipts", v),
        "Enter zero if none. Include untaxed pension payments, other residents’ income and other receipts on Forms 538-S and 538-H. Wages, benefits, taxable pensions and earned income credits are included separately.",
      );
    for (const key of ["federal", "oklahoma"] as const)
      if (receipts || unit.okEitcReceived?.[key] !== undefined)
        receipt(
          `okReceived-${key}`,
          `${key === "federal" ? "Federal" : "Oklahoma"} EITC received (USD)`,
          unit.okEitcReceived?.[key],
          v => {
            unit.okEitcReceived ??= {};
            setOptional(unit.okEitcReceived, key, v);
            if (!Object.keys(unit.okEitcReceived).length) delete unit.okEitcReceived;
          },
          "For Oklahoma Forms 538-S and 538-H, enter the earned income credit actually received during the year, including cents. Enter zero if none. This year’s tax return may show a different credit.",
        );
  }
  const michigan = s.home === "US-MI" || view.destination === "US-MI";
  if (topic === "Household") {
    if (michigan) {
      choice(
        "miCityOtherIncome",
        "Other taxable Michigan city income",
        s.filingUnit.miCityOtherIncome,
        "None",
        [
          ["investment", "Interest, dividends or gains"],
          ["business", "Business, partnership or rent"],
          ["other", "Other taxable income"],
        ],
        v => {
          if (v === "investment" || v === "business" || v === "other") s.filingUnit.miCityOtherIncome = v;
          else delete s.filingUnit.miCityOtherIncome;
        },
        "Select a source outside wages and retirement to flag an incomplete Michigan city estimate. Exclude interest on US, state and municipal obligations. If several sources apply, any one flags the return.",
        true,
      );
    }
    shared(
      "annualTaxableSpending",
      "Annual taxable spending (USD)",
      "money",
      "Enter household spending before sales tax to override the table estimate, including when railroad benefit repayments affect the income row.",
    );
    const salesExample = s.filingUnit.adults.some(outsideWorkingAgeCoverage) && seniorResidenceExample(s.home)?.sales;
    scoped(
      "combinedSalesPercent",
      "Home combined sales tax (%)",
      inputs?.combinedSalesPercent,
      salesExample ? `2026 senior launch example (#794). ${salesExample}` : "",
    );
    if (s.home !== "US-DC") {
      const benchmark = estimate?.benchmark;
      function localHelp(rate?: ResolvedInput) {
        const instructions =
          "Divide annual local tax by household gross wages and multiply by 100. For a levy on state tax or taxable income, first calculate its dollar amount.";
        if (rate?.status === "inapplicable") return instructions;
        return [
          instructions,
          estimate?.basicLocalRate?.status === "available" &&
            `Basic county and city rates total ${estimate.basicLocalRate.value}% of gross wages.`,
          benchmark?.status === "available" &&
            `The Basic benchmark uses a single worker earning ${usd(benchmark.value)} with no dependents, living and working in the same locality.`,
          estimate?.aboveBenchmark.length &&
            `The following levies apply only above that benchmark — ${estimate.aboveBenchmark.join(", ")}.`,
        ]
          .filter(Boolean)
          .join(" ");
      }
      const wv = s.home === "US-WV";
      scoped(
        "countyEffectivePercentOfGross",
        "County effective % of gross wages",
        inputs?.countyEffectivePercentOfGross,
        wv
          ? "Enter only county income tax as a percentage of household gross wages. The city charges a separate municipal service fee per worker for each covered week. It does not depend on wages."
          : localHelp(inputs?.countyEffectivePercentOfGross),
      );
      const useFee = wv && s.homeOverrides?.cityEffectivePercentOfGross === undefined;
      const city = scoped(
        "cityEffectivePercentOfGross",
        "City effective % of gross wages",
        useFee ? undefined : inputs?.cityEffectivePercentOfGross,
        wv
          ? "Leave blank to use the municipal service fee based on covered worker-weeks. Enter a percentage of household gross wages to replace the fee."
          : localHelp(inputs?.cityEffectivePercentOfGross),
      );
      if (s.home === "US-MI" && !city.entered && inputs?.miCityTax?.tax.status === "available")
        city.beside = city.effective;
      for (const kind of ["county", "city"]) {
        const bill = home?.tax.lines.find(line => line.id === `${kind}-income` && line.householdLocal);
        if (!bill) continue;
        const field = fields.find(f => f.id === `${kind}EffectivePercentOfGross`);
        if (!field) continue;
        field.entry = "";
        field.resolved = bill.amount === undefined ? null : usd(bill.amount);
        field.effective = bill.amount === undefined ? "Unavailable" : `Estimated tax ${usd(bill.amount)}`;
        const explanation = bill.amount === undefined ? bill.reason : bill.assumption;
        field.hint = `${explanation} Enter a percentage of household gross wages to replace this estimate.`;
      }
      if (useFee) {
        // Show the actual fee in Basic and as the Advanced placeholder. The
        // benchmark percentage would change the charge if entered as an override.
        const fee = home?.tax.lines.find(line => line.id === "city-income");
        if (fee?.amount !== undefined) {
          city.resolved = usd(fee.amount);
          city.effective = `Municipal service fee ${usd(fee.amount)}`;
          for (const source of fee.evidence) city.hint += ` ${evidenceText(source, estimate?.sources ?? {})}`;
        } else if (fee) {
          city.resolved = null;
          city.effective = fee.reason;
        }
      }
      if (s.home === "US-PA" && s.homeOverrides?.cityEffectivePercentOfGross !== undefined) {
        scoped(
          "paCityIncomeTaxPercentOfGross",
          "City income tax only (% of gross wages)",
          inputs?.cityEffectivePercentOfGross,
          "Enter the income-tax portion if the city override includes Local Services Tax. Leave this blank if the entire override is income tax.",
        );
      }
    }
    const tier = workers[0]?.healthPremiumTier;
    fields.push({
      id: "premium-tier",
      label: "Health premium tier",
      entered: false,
      entry: "",
      hint: "One person uses single coverage. Adding a spouse or dependent selects family coverage.",
      effective: tier ? { single: "Single", family: "Family" }[tier] : "",
    });
    const earners: [string, string][] = adults.map((a, i) => [a.id, `Earner ${i + 1}`]);
    choice(
      "payer",
      "Default premium payer",
      s.filingUnit.defaultPremiumPayerId,
      earners.find(([id]) => id === q?.premiumPayer.workerId)?.[1] ?? (q ? "No covered wages" : ""),
      earners,
      value => {
        if (value) s.filingUnit.defaultPremiumPayerId = value;
        else delete s.filingUnit.defaultPremiumPayerId;
      },
      "The higher-paid earner pays the default household premium. Select a payer to assign that premium to another earner.",
    );
    for (const [i, adult] of adults.entries()) {
      const worker = workers[i];
      const premium = numeric(
        `premium-${i + 1}`,
        `Earner ${i + 1} annual health premium (USD)`,
        // Hawaii's wage cap can leave a fraction of a cent.
        s.home === "US-HI" || !Number.isInteger(adult.annualHealthPremium ?? 0) ? "amount" : "money",
        adult.annualHealthPremium,
        worker?.healthPremium,
        n => {
          if (n !== adult.annualHealthPremium) delete adult.neEligibleHealthPremium;
          setOptional(adult, "annualHealthPremium", n);
        },
      );
      if (s.home === "US-HI" && !premium.entered && premium.entry.includes(".")) {
        premium.beside = `Assumed $${premium.entry}`;
        premium.entry = "";
        premium.effective = premium.beside;
      }
      choice(
        `treatment-${i + 1}`,
        `Earner ${i + 1} premium treatment`,
        adult.healthPremiumTreatment,
        worker?.healthPremiumTreatment === "after-tax" ? "After tax" : worker ? "Pre-tax (Section 125)" : "",
        [
          ["section125", "Pre-tax (Section 125)"],
          ["after-tax", "After tax"],
        ],
        v => {
          if (v !== adult.healthPremiumTreatment) delete adult.neEligibleHealthPremium;
          if (v === "section125" || v === "after-tax") adult.healthPremiumTreatment = v;
          else delete adult.healthPremiumTreatment;
        },
        "Section 125 premiums reduce federal income and payroll wages. After-tax premiums are paid from take-home pay.",
      );
    }
    shared("annualCharitableGifts", "Annual charitable gifts (USD)");
    shared("annualUnreimbursedMedical", "Annual unreimbursed medical expenses (USD)");
    if (showsState(s.home, view, "US-CA"))
      choice(
        "caRenterEligible",
        "California renter’s credit housing requirements met",
        s.filingUnit.caRenterEligible?.toString(),
        s.seniorResidence && s.tenure === "renter" ? "Yes" : "Unknown",
        [
          ["true", "Yes"],
          ["false", "No"],
          ...(s.filingUnit.filingStatus === "married-filing-jointly"
            ? [["one-spouse", "One qualifying spouse living apart"] as [string, string]]
            : []),
        ],
        v =>
          setOptional(s.filingUnit, "caRenterEligible", v === "" ? undefined : v === "one-spouse" ? v : v === "true"),
        "Include rent for land under a mobile home you own. Answer Yes if neither filer claimed a homeowners’ exemption during the year and you occupied tax-exempt rental housing for at most half the year. For longer stays, you can still qualify if you or the landlord paid possessory-interest tax or the owner made payments in lieu substantially equivalent to property taxes on comparable homes. If you lived apart all year and only one spouse claimed a homeowners’ exemption, select the one-spouse option for the qualifying renter. An immaterial unknown gets no credit.",
        true,
      );
    for (const [i, adult] of adults.entries()) {
      const n = i + 1;
      if (s.home === "US-HI" || view.destination === "US-HI") {
        numeric(
          `hiAdultPresenceMonths-${n}`,
          `Earner ${n} months in Hawaii`,
          "months",
          adult.hiPresenceMonths,
          undefined,
          v => setOptional(adult, "hiPresenceMonths", v),
          "Count physical presence for Schedule X and N-311, even if Hawaii remained your legal home while away. Add up all stays and round the total up to whole months. Launch examples assume full-year presence.",
        );
        choice(
          `hiDisability-${n}`,
          `Earner ${n} Hawaii disability certification`,
          adult.hiDisability?.toString(),
          s.seniorResidence && !adult.legallyBlind ? "No" : "Unknown",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "hiDisability", v === "" ? undefined : v === "true"),
          "Has Hawaii certified blindness, deafness or total disability on Form N-172? The return uses the larger eligible exemption. An unknown certification uses ordinary exemptions when the difference is immaterial.",
          true,
        );
      }
      if (showsState(s.home, view, "US-CA") && outsideWorkingAgeCoverage(adult))
        choice(
          `caSeniorHead-${n}`,
          `Earner ${n} California senior head credit history`,
          adult.caSeniorHead?.toString(),
          s.seniorResidence ? "No" : "Unknown",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "caSeniorHead", v === "" ? undefined : v === "true"),
          "Did this earner qualify as head of household in either prior year for someone who died in either of those years? Current filing status can differ. An immaterial unknown uses no credit.",
          true,
        );
      if (adult.grossAnnualWages > 0 && showsState(s.home, view, "US-NM")) {
        const id = `nmCoveredQuarters-${n}`;
        const counts = s.nmCoveredQuarters;
        const entry = counts && Object.hasOwn(counts, adult.id) ? counts[adult.id] : undefined;
        fields.push({
          id,
          label: `Earner ${n} NM covered quarter-ends`,
          alwaysEditable: true,
          entered: entry !== undefined,
          entry: entry?.toString() ?? "",
          effective: "",
          emptyChoice: "Unknown",
          emptyOrigin: "Unknown",
          choices: ["0", "1", "2", "3", "4"].map(value => [value, value]),
          hint: "Count quarters when this earner had a job covered by NM workers’ compensation on the last working day of the quarter. Choose 0 if none. An unknown count assumes all four only when the combined uncertainty is within the yearly tax limit. Otherwise enter the count to get a total.",
          set(value) {
            if (value === "") {
              if (!s.nmCoveredQuarters) return;
              delete s.nmCoveredQuarters[adult.id];
              if (!Object.keys(s.nmCoveredQuarters).length) delete s.nmCoveredQuarters;
            } else {
              if (!/^[0-4]$/.test(value)) throw new FieldError(id, "Choose 0 to 4 covered quarter-ends or Unknown.");
              s.nmCoveredQuarters = { ...s.nmCoveredQuarters, [adult.id]: Number(value) };
            }
          },
        });
      }
      if (s.home === "US-OR" || view.destination === "US-OR") {
        if (adult.grossAnnualWages > 0) fields.push(...orWbfFields(s, adult, n));
        choice(
          `orSevereDisability-${n}`,
          `Earner ${n} Oregon severe disability`,
          adult.orSevereDisability?.toString(),
          s.seniorResidence ? "No" : "Unknown",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "orSevereDisability", v === "" ? undefined : v === "true"),
          "Confirm permanent blindness or another severe disability with the required medical documentation. Temporary legal blindness qualifies only for the standard deduction box.",
          true,
        );
        if (outsideWorkingAgeCoverage(adult))
          numeric(
            `orMedical-${n}`,
            `Earner ${n} Oregon medical expenses (USD)`,
            "money",
            adult.orMedical,
            undefined,
            v => setOptional(adult, "orMedical", v),
            "Enter this person's share of qualifying household expenses including after-tax premiums. When the household medical field is blank, the entered shares establish total expenses, counting after-tax premiums once. Split shared premiums reasonably. Exclude dependent expenses. Enter zero for none.",
          );
      }
    }
    if (showsState(s.home, view, "US-NM") && adults.some(outsideWorkingAgeCoverage))
      numeric(
        "nmMedical",
        "New Mexico qualifying medical expenses (USD)",
        "money",
        s.filingUnit.nmMedical,
        undefined,
        v => setOptional(s.filingUnit, "nmMedical", v),
        "Include full qualifying long-term care premiums even if federally capped. Exclude guide dogs and separately entered premiums. After-tax premiums are added automatically. Keep the federal amount above.",
      );
    if (s.home === "US-HI" || view.destination === "US-HI") {
      for (const [i, dependent] of s.filingUnit.dependents.entries()) {
        numeric(
          `hiPresenceMonths-${i + 1}`,
          `Dependent ${i + 1} months in Hawaii`,
          "months",
          dependent.hiPresenceMonths,
          undefined,
          v => setOptional(dependent, "hiPresenceMonths", v),
          "Add up physical presence at all Hawaii addresses for Schedule X and N-311 and round the total up to whole months. For newborns count only time after birth here.",
        );
        if (!dependent.age)
          choice(
            `hiGestationPresence-${i + 1}`,
            `Dependent ${i + 1} Hawaii pregnancy and newborn presence`,
            dependent.hiGestationPresence?.toString(),
            s.seniorResidence ? "Yes" : "Unknown",
            [
              ["true", "Yes"],
              ["false", "No"],
            ],
            v => setOptional(dependent, "hiGestationPresence", v === "" ? undefined : v === "true"),
            "For N-311, did the mother's time in Hawaii during pregnancy plus the child's time here after birth exceed nine months this year?",
            true,
          );
      }
    }
    if (showsState(s.home, view, "US-ID")) {
      for (const [i, person] of [...adults, ...s.filingUnit.dependents].entries()) {
        const label = i < adults.length ? `Earner ${i + 1}` : `Dependent ${i + 1 - adults.length}`;
        numeric(
          `idFoodMonths-${i + 1}`,
          `${label} Idaho food credit months`,
          "months",
          person.idFoodMonths,
          undefined,
          v => setOptional(person, "idFoodMonths", v),
          "Count each eligible month. Exclude any month with SNAP benefits, incarceration or unlawful presence. Enter zero if none qualify.",
        );
      }
    }
  } else if (topic === "Home") {
    choice(
      "tenure",
      "Housing tenure",
      defaultTenure ? undefined : s.tenure,
      s.tenure === "owner" ? "Owner" : "Renter",
      [
        ["owner", "Owner"],
        ["renter", "Renter"],
      ],
      v => {
        const next = v === "renter" ? "renter" : "owner";
        if (next !== s.tenure) {
          clearPropertyAmounts(s);
          delete s.homeOverrides?.ndPropertyRelief;
          if (s.homeOverrides?.miHomeHeating?.billing === "included-in-rent") delete s.homeOverrides.miHomeHeating;
          delete s.filingUnit.nyTaxableRental;
          delete s.filingUnit.nyResidenceMonths;
          delete s.filingUnit.nyRealPropertyValue;
          for (const { key } of savedComparisonBills) delete s[key];
          for (const pa of [s.pa1000, s.homeOverrides?.pa1000]) {
            if (!pa) continue;
            delete pa.qualifyingRentPaid;
            delete pa.landlordPaidTaxOrPilt;
            delete pa.supplementalCityResident;
          }
          if (s.pa1000 && Object.values(s.pa1000).every(x => x === undefined)) delete s.pa1000;
          if (s.homeOverrides?.pa1000 && Object.values(s.homeOverrides.pa1000).every(x => x === undefined)) {
            delete s.homeOverrides.pa1000;
            if (Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
          }
        }
        if (s.home === "US-DC" && next !== s.tenure) {
          const saved = s.homeOverrides?.dcScheduleH;
          if (saved && s.homeOverrides) {
            // The payment changes. A conflicting saved age still requires an explicit correction.
            s.homeOverrides.dcScheduleH = { claimantId: saved.claimantId, claimantAge: saved.claimantAge };
          }
          delete s.homeOverrides?.dcDisabledOwner;
          delete s.homeOverrides?.annualPropertyBill;
          delete s.homeOverrides?.propertyReliefAlreadyIncluded;
        }
        s.tenure = next;
        if (s.tenure === "renter") {
          delete s.household.annualMortgageInterest;
          delete s.homeOverrides?.annualPropertyBill;
          delete s.filingUnit.okPropertyClaim;
          retainKansasReceipt(s);
          delete s.homeOverrides?.ksHomestead;
          delete s.homeOverrides?.ksPriorYearRefundReceived;
          delete s.homeOverrides?.ksPriorYearRefundAwarded;
          delete s.homeOverrides?.propertyReliefAlreadyIncluded;
        }
      },
      "Owners can enter an actual bill for their home jurisdiction. Renters can enter qualifying rent for housing credits.",
      true,
    );
    if (nhDp8 && (s.home === "US-NH" || view.destination === "US-NH")) {
      const rawParcel: UsScenario["nhHomesteadRelief"] =
        s.nhHomesteadRelief ?? (s.home === "US-NH" ? s.homeOverrides?.nhHomesteadRelief : undefined);
      const parcel = resolveNhHomesteadRelief(rawParcel, nhDp8.towns);
      const editParcel = () => {
        if (!s.nhHomesteadRelief && s.home === "US-NH" && s.homeOverrides?.nhHomesteadRelief) {
          s.nhHomesteadRelief = { ...s.homeOverrides.nhHomesteadRelief };
        }
        if (s.homeOverrides?.nhHomesteadRelief) {
          delete s.homeOverrides.nhHomesteadRelief;
          if (Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
        }
        s.nhHomesteadRelief ??= {};
        return s.nhHomesteadRelief;
      };
      const clearEmptyParcel = () => {
        if (s.nhHomesteadRelief && Object.values(s.nhHomesteadRelief).every(v => v === undefined))
          delete s.nhHomesteadRelief;
      };
      const emptyOrigin = nhDp8.incomplete ? "Required" : "Optional";
      const matchedTown =
        parcel?.equalizationRatio !== undefined && parcel?.stateEducationTaxPerThousand !== undefined
          ? nhDp8.towns.find(
              t =>
                t.equalizationRatio === parcel.equalizationRatio &&
                t.stateEducationTaxPerThousand === parcel.stateEducationTaxPerThousand &&
                (!parcel.town || parcel.town === t.id),
            )
          : undefined;
      const hasCustomRates =
        !matchedTown && (parcel?.equalizationRatio !== undefined || parcel?.stateEducationTaxPerThousand !== undefined);
      const townChoices: [string, string][] = nhDp8.towns.map(t => [t.id, t.label]);
      if (hasCustomRates) townChoices.push(["custom", "Saved town rates"]);
      fields.push({
        id: "nhDp8Town",
        label: "New Hampshire DP-8 town",
        entered: !!matchedTown || hasCustomRates,
        entry: matchedTown ? matchedTown.id : hasCustomRates ? "custom" : "",
        effective: "",
        alwaysEditable: true,
        emptyChoice: "Select town",
        emptyOrigin,
        choices: townChoices,
        hint: "Select your New Hampshire town for Form DP-8 to supply its municipal equalization ratio and state education tax rate (DRA Table 3). Clearing the town removes its saved ratio and rate.",
        set(raw) {
          if (!raw) {
            if (!s.nhHomesteadRelief && !(s.home === "US-NH" && s.homeOverrides?.nhHomesteadRelief)) return;
            const target = editParcel();
            delete target.town;
            delete target.equalizationRatio;
            delete target.stateEducationTaxPerThousand;
            clearEmptyParcel();
            return;
          }
          if (raw === "custom") return;
          const town = nhDp8.towns.find(t => t.id === raw);
          if (!town) throw new FieldError("nhDp8Town", "Choose a listed New Hampshire town or clear the selection.");
          const target = editParcel();
          target.town = town.id;
          target.equalizationRatio = town.equalizationRatio;
          target.stateEducationTaxPerThousand = town.stateEducationTaxPerThousand;
        },
      });
      if (parcel?.equalizationRatio !== undefined && parcel?.stateEducationTaxPerThousand !== undefined) {
        fields.push({
          id: "nhDp8Rates",
          label: "NH DP-8 town rates",
          entered: false,
          emptyOrigin: "Calculated",
          entry: "",
          effective: `Ratio ${parcel.equalizationRatio} · $${formatCents(parcel.stateEducationTaxPerThousand)}/$1,000`,
          alwaysEditable: true,
          hint: matchedTown?.estimated
            ? "Municipal equalization ratio (provisional estimate pending DRA Table 3) and state education tax rate per $1,000 of assessed value for the selected town."
            : "Municipal equalization ratio and state education tax rate per $1,000 of assessed value applied to Form DP-8.",
        });
      }
      fields.push({
        id: "nhDp8Assessment",
        label: "NH DP-8 net assessed value (USD)",
        entered: parcel?.assessedValueAfterExemptions !== undefined,
        entry:
          parcel?.assessedValueAfterExemptions === undefined ? "" : formatCents(parcel.assessedValueAfterExemptions),
        effective: "",
        alwaysEditable: true,
        emptyOrigin,
        hint: "Final local net assessed value of the homestead after all local exemptions, before applying your ownership share (Form DP-8 line 12b). Enter zero if none.",
        set(raw) {
          if (!raw) {
            if (s.nhHomesteadRelief || (s.home === "US-NH" && s.homeOverrides?.nhHomesteadRelief))
              delete editParcel().assessedValueAfterExemptions;
            clearEmptyParcel();
            return;
          }
          const value = parseCents(raw, "NH DP-8 net assessed value", "nhDp8Assessment");
          editParcel().assessedValueAfterExemptions = value;
        },
      });
      fields.push({
        id: "nhDp8Share",
        label: "NH DP-8 qualifying ownership share (%)",
        entered: parcel?.qualifyingHomesteadPercent !== undefined,
        entry: parcel?.qualifyingHomesteadPercent === undefined ? "" : String(parcel.qualifyingHomesteadPercent),
        effective: "",
        alwaysEditable: true,
        emptyOrigin,
        hint: `Ownership percentage times qualifying residential-use percentage from 0 to 100 (Form DP-8 line 12a). Exclude rented, business and current-use portions. Enter zero if none qualifies. A blank share is treated as zero when the maximum possible rebate is at most $${materiality.annualTaxUsd}.`,
        set(raw) {
          if (!raw) {
            if (s.nhHomesteadRelief || (s.home === "US-NH" && s.homeOverrides?.nhHomesteadRelief))
              delete editParcel().qualifyingHomesteadPercent;
            clearEmptyParcel();
            return;
          }
          const value = Number(raw);
          if (!validNumber.test(raw) || !Number.isFinite(value) || value < 0 || value > 100)
            throw new FieldError(
              "nhDp8Share",
              "Enter the NH DP-8 qualifying ownership share from 0 to 100, or clear the field.",
            );
          editParcel().qualifyingHomesteadPercent = value;
        },
      });
    }
    const claimExample = assumedSeniorResidence(s, s.home);
    const workingAgeHint =
      claimExample && !claimExample.levies.length
        ? ` Launch example. ${s.tenure === "owner" ? claimExample.owner : claimExample.renter}`
        : "";
    const mtReceiptHint =
      s.home === "US-MT"
        ? ` When the possible yearly totals are within $${materiality.annualTaxUsd}, assume zero refundable credit receipts on Schedule 2EC.`
        : "";
    function askPayment(state: UsScenario["home"]) {
      const payment = qualifyingPayment(state);
      if (!payment) return;
      const { key, label, hint } = payment;
      numeric(
        key,
        label,
        "money",
        s.filingUnit[key],
        undefined,
        value => {
          if (value !== undefined && propertyBill(s, state) === undefined)
            throw new FieldError(key, "Enter the property tax bill for this state or clear the qualifying amount.");
          setOptional(s.filingUnit, key, value);
        },
        hint,
      );
    }
    for (const bill of comparisonBills) {
      const { state, key: id, hint } = bill;
      if (!showsComparisonBill(s, view, state)) continue;
      const label = "label" in bill ? bill.label : `${state.slice(3)} final annual property tax bill (USD)`;
      const field = numeric(
        id,
        label,
        "amount",
        s[id],
        view.destination === state ? away?.inputs.annualOwnerTax : undefined,
        value => setComparisonBill(s, bill, value),
        hint,
      );
      field.alwaysEditable = true;
      askPayment(state);
    }
    if (showsState(s.home, view, "US-PA")) {
      const raw = s.pa1000 ?? (s.home === "US-PA" ? s.homeOverrides?.pa1000 : undefined);
      const editPa1000 = () => {
        if (!s.pa1000 && s.home === "US-PA" && s.homeOverrides?.pa1000) {
          s.pa1000 = { ...s.homeOverrides.pa1000 };
        }
        if (s.homeOverrides?.pa1000) {
          delete s.homeOverrides.pa1000;
          if (Object.keys(s.homeOverrides).length === 2) delete s.homeOverrides;
        }
        s.pa1000 ??= {};
        return s.pa1000;
      };
      const writePa1000 = <K extends keyof NonNullable<UsScenario["pa1000"]>>(
        key: K,
        value: NonNullable<UsScenario["pa1000"]>[K] | undefined,
      ) => {
        if (value === undefined) {
          if (!s.pa1000 && !(s.home === "US-PA" && s.homeOverrides?.pa1000)) return;
          const target = editPa1000();
          delete target[key];
          if (Object.values(target).every(x => x === undefined)) delete s.pa1000;
          return;
        }
        editPa1000()[key] = value;
      };
      const renter = s.tenure === "renter";
      const yesNo = (
        key:
          | "widowedDuringYear"
          | "permanentlyDisabledUnableToWork"
          | "landlordPaidTaxOrPilt"
          | "supplementalCityResident",
        label: string,
        hint: string,
      ) => {
        choice(
          key,
          label,
          raw?.[key]?.toString(),
          "Unconfirmed",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => writePa1000(key, v ? v === "true" : undefined),
          hint,
          true,
        );
      };
      yesNo(
        "widowedDuringYear",
        "PA-1000 widow or widower",
        "Was the claimant widowed for all or part of the year? The age test uses December 31.",
      );
      yesNo(
        "permanentlyDisabledUnableToWork",
        "PA-1000 qualifying disability",
        "Confirm permanent disability preventing work or qualifying SSI. Blindness alone does not establish this.",
      );
      for (const key of [
        "householdIncomeLine13",
        renter ? "qualifyingRentPaid" : "qualifyingPropertyTaxPaid",
      ] as const) {
        const income = key === "householdIncomeLine13";
        const label = income
          ? "household income, line 13"
          : renter
            ? "eligible rent, line 16"
            : "eligible tax, line 14";
        fields.push({
          id: key,
          label: `PA-1000 ${label} (USD)`,
          alwaysEditable: true,
          entered: raw?.[key] !== undefined,
          entry: raw?.[key]?.toString() ?? "",
          effective: "",
          hint: income
            ? "Include the co-resident spouse, gross pensions and half of net Social Security and Tier 1 benefits. Enter the filed amount including other receipts."
            : renter
              ? "Enter eligible rent after any PA-1000 schedules. Otherwise uses the actual qualifying rent entered for this household."
              : "Enter eligible property tax after any PA-1000 schedules. Leave blank to use the actual Pennsylvania bill if entered.",
          set: v => writePa1000(key, v ? parseCents(v, label, key) : undefined),
        });
      }
      if (renter)
        yesNo(
          "landlordPaidTaxOrPilt",
          "PA landlord paid property tax or PILT",
          "Confirm tax or a payment in lieu for this residence.",
        );
      else
        yesNo(
          "supplementalCityResident",
          "PA supplemental rebate city",
          "Select Yes for Philadelphia, Pittsburgh or Scranton.",
        );
    }
    if (s.home === "US-DC") {
      const claim = s.homeOverrides?.dcScheduleH;
      const overrides = () => (s.homeOverrides ??= { home: s.home, year: s.year });
      const facts = () => (overrides().dcScheduleH ??= {});
      const adults = s.filingUnit.adults;
      const people: [string, string][] = adults.map((adult, i) => [adult.id, `Earner ${i + 1}, age ${adult.age}`]);
      const saved =
        claim?.claimantAge !== undefined || (claim?.claimantId && !adults.some(a => a.id === claim.claimantId));
      const choices: [string, string][] = people.map(([id, label]) => [`adult:${id}`, label]);
      if (saved)
        choices.unshift([
          "saved",
          `Saved claim${claim?.claimantAge !== undefined ? `, age ${claim.claimantAge}` : " (removed)"}`,
        ]);
      choice(
        "dcClaimant",
        "Schedule H claimant",
        saved ? "saved" : claim?.claimantId ? `adult:${claim.claimantId}` : undefined,
        "Eligible filer",
        choices,
        v => {
          if (v === "saved") return;
          const h = facts();
          setOptional(h, "claimantId", v ? v.slice("adult:".length) : undefined);
          delete h.claimantAge;
        },
        `Choose a current filer to replace a saved claim. If possible totals differ by at most $${materiality.annualTaxUsd}, use December 31 age and the ordinary rate for uncertain senior eligibility. Clearing the claim lets confirmed payers take the larger award.`,
        true,
      );
      const ids = claim?.eligibleClaimantIds;
      const eligibleChoices: [string, string][] = [
        ["none", "No eligible filer"],
        ...people.map(([id, label]): [string, string] => [`adult:${id}`, label]),
      ];
      if (adults.length > 1) eligibleChoices.push(["all", "Both filers"]);
      const stale = ids?.some(id => !adults.some(a => a.id === id));
      if (stale) eligibleChoices.unshift(["saved", "Update saved filers"]);
      choice(
        "dcEligible",
        s.tenure === "owner" ? "Owners of record" : "Qualifying rent payers",
        !ids ? undefined : stale ? "saved" : ids.length === 0 ? "none" : ids.length > 1 ? "all" : `adult:${ids[0]}`,
        "Unconfirmed",
        eligibleChoices,
        v => {
          if (v === "saved") return;
          if (v !== "all") delete facts().rentShare;
          setOptional(
            facts(),
            "eligibleClaimantIds",
            !v ? undefined : v === "none" ? [] : v === "all" ? adults.map(a => a.id) : [v.slice("adult:".length)],
          );
        },
        s.tenure === "renter"
          ? "For one payer, enter that person’s rent. For two payers, enter their combined rent and the first payer’s share. If all possible splits give similar awards, use the lowest of those awards."
          : "Identify everyone on this return who can claim the entered housing payment for the full year.",
        true,
      );
      if (s.tenure === "renter") {
        if (ids?.length === 2 && adults.length === 2) {
          const share = claim?.rentShare;
          const payer = adults.findIndex(a => a.id === share?.id) === 1 ? 1 : 0;
          numeric(
            "dcRentShare",
            `Earner ${payer + 1} monthly share of DC rent (USD)`,
            "money",
            share?.monthly,
            undefined,
            n => {
              if (n === undefined) delete facts().rentShare;
              else if (facts().eligibleClaimantIds?.length === 2)
                facts().rentShare = { id: adults[payer].id, monthly: n };
            },
            "Enter the full lease in monthly qualifying rent. The other payer pays the remainder. Schedule H compares the two individual claims unless you select one.",
          );
        }
        for (const [key, label] of [
          ["finalDcRentalMonths", "Months on final DC lease"],
          ["priorDcRentalMonths", "Earlier DC rental months"],
          ["priorDcOwnerMonths", "Earlier DC owner months"],
          ["annualRentalSupplement", "Annual Title III supplement (USD)"],
        ] as const) {
          numeric(
            key,
            label,
            key === "annualRentalSupplement" ? "money" : "months",
            claim?.[key],
            undefined,
            n => {
              setOptional(facts(), key, n);
              if (key === "priorDcOwnerMonths" && !n) {
                retireOldBill(s, s.home);
                delete overrides().annualPropertyBill;
                delete overrides().propertyReliefAlreadyIncluded;
                delete overrides().dcDisabledOwner;
              }
            },
            key === "annualRentalSupplement"
              ? "Enter annual rental supplements under Title III of the DC Rental Housing Act, subtracted after the credit cap. Enter zero for Housing Choice Vouchers or other non-Title-III assistance, and enter only your out-of-pocket rent in monthly qualifying rent."
              : "Schedule H requires full-year qualifying DC renting or owning. Enter full DC months in each home, including zero for no earlier months. A final DC lease after earlier DC renting or ownership is annualized from monthly qualifying rent.",
          );
        }
        choice(
          "dcTaxableRental",
          "Taxable private rental",
          claim?.taxablePrivateRental?.toString(),
          "Unknown",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(facts(), "taxablePrivateRental", v ? v === "true" : undefined),
          "Public housing and rentals exempt from DC real property tax (such as government, religious or nonprofit housing) do not qualify for Schedule H. Choose Yes only for a taxable private rental.",
        );
      }
      if (s.tenure === "owner" || claim?.priorDcOwnerMonths) {
        choice(
          "dcDisabledOwner",
          "Owner with a qualifying disability",
          s.homeOverrides?.dcDisabledOwner ? "true" : undefined,
          "No",
          [["true", "Yes"]],
          v => {
            setOptional(overrides(), "dcDisabledOwner", v === "true" ? true : undefined);
          },
          "Include qualifying disability determinations and benefits. Enter the final property bill after relief.",
        );
      }
      const recipients = s.homeOverrides?.dcDisabilityClaimants;
      const options: [string, string][] = [
        ["none", "No qualifying filer"],
        ["unconfirmed", "Check eligibility"],
        ...people.map(([id, label]): [string, string] => [`adult:${id}`, label]),
      ];
      if (adults.length > 1) options.push(["all", "Both filers"]);
      choice(
        "dcDisabilityClaimants",
        "Schedule I line 7a eligible filers",
        recipients === "unconfirmed"
          ? "unconfirmed"
          : !recipients
            ? undefined
            : !recipients.length
              ? "none"
              : recipients.length > 1
                ? "all"
                : `adult:${recipients[0]}`,
        s.homeOverrides?.dcDisabledOwner ? "Unconfirmed" : "No exclusion",
        options,
        v => {
          setOptional(
            overrides(),
            "dcDisabilityClaimants",
            !v
              ? undefined
              : v === "unconfirmed"
                ? "unconfirmed"
                : v === "none"
                  ? []
                  : v === "all"
                    ? adults.map(a => a.id)
                    : [v.slice("adult:".length)],
          );
        },
        "Confirm the SSA determination of permanent and total disability and qualifying SSI, Social Security, railroad or government disability benefits. " +
          (estimate?.dcDisabilityLimit
            ? `Annual household income must be below $${estimate.dcDisabilityLimit.toLocaleString("en-US")}. `
            : "Check the Schedule I household income limit. ") +
          `Count federally excluded income and other residents except tenants with fair-market written leases. Choose Check eligibility if unsure. Differences through $${materiality.annualTaxUsd} assume no exclusion.`,
      );
      scoped(
        "dcPropertyTaxPaid",
        "DC real estate tax paid during the year (USD)",
        undefined,
        "Schedule A line 5b. Include eligible prior assessments paid this year even if you now rent. Enter zero for an unpaid bill. If blank, assume the net bill was paid. Schedule H uses the bill owed.",
      );
      scoped(
        "dcIncomeTaxPaid",
        "DC income tax paid during the year (USD)",
        undefined,
        "Schedule A line 5a. We count income tax paid before refundable credits, as with ordinary withholding. Enter your actual DC payment, including zero, to change it.",
      );
    }
    if (s.tenure === "owner") {
      const ksValue = inputs?.ksExampleValue ?? away?.inputs.ksExampleValue;
      const sharedValue = q?.homeValue;
      if (ksValue !== undefined && sharedValue?.status === "available")
        numeric(
          "homeValue",
          "Home value (USD)",
          "money",
          s.household.homeValue,
          { ...sharedValue, value: ksValue },
          n => setOptional(s.household, "homeValue", n),
          `The Kansas example uses the bill to estimate this value. Other states use the shared value of $${Math.round(sharedValue.value).toLocaleString("en-US")} unless they have their own example. Entering a value changes the comparison too.`,
        );
      else shared("homeValue", "Home value (USD)");
      if (s.home === "US-HI" || view.destination === "US-HI") {
        numeric(
          "monthlyQualifyingRent",
          "Monthly qualifying rent before purchase (USD)",
          "money",
          s.household.monthlyQualifyingRent,
          undefined,
          n => setOptional(s.household, "monthlyQualifyingRent", n),
          "Hawaii Schedule X counts your rent on fully taxable homes earlier this year. Exclude services, land rent, utilities, deductions and subsidies. Enter zero if none qualifies.",
        );
        shared("qualifyingRentMonths", "Qualifying rental months", "months");
      } else if (s.home === "US-CA" || view.destination === "US-CA") {
        numeric(
          "monthlyQualifyingRent",
          "California mobile-home pad rent per month (USD)",
          "money",
          s.household.monthlyQualifyingRent,
          undefined,
          n => setOptional(s.household, "monthlyQualifyingRent", n),
          "Enter rent for land under your principal residence. Leave blank for no pad rent. Confirm renter eligibility in Household.",
        );
        shared("qualifyingRentMonths", "Qualifying pad rental months", "months");
      }
      shared("annualMortgageInterest", "Annual deductible mortgage interest (USD)");
      const parcel = s.filingUnit.adults.some(outsideWorkingAgeCoverage) && seniorResidenceExample(s.home);
      const bill = inputs?.annualOwnerTax;
      scoped(
        "annualPropertyBill",
        s.home === "US-CT"
          ? "Final annual property tax after all bill relief (USD)"
          : s.home === "US-WI"
            ? "Annual property tax after assessor credits (USD)"
            : "Actual annual property tax bill (USD)",
        bill,
        (parcel &&
        !inputs?.seniorLaunchParcel &&
        (s.homeOverrides?.annualPropertyBill === undefined || !["US-KS", "US-MN", "US-NJ"].includes(s.home))
          ? `2026 senior launch example (#794). ${ownerDescription(parcel)}`
          : "") +
          (s.home === "US-CT"
            ? " Enter the final bill after all property tax relief, including the Connecticut Circuit Breaker credit, local freezes and any personal exemptions or abatements. Use the amount before the Schedule 3 income tax credit. Enter any prior renter grant separately."
            : s.home === "US-WI"
              ? " Enter the “Net Property Tax” on your December bill, after the school levy, First Dollar and Lottery and Gaming credits. Exclude special assessments and charges. Subtract any Lottery and Gaming credit received separately once."
              : "") +
          (nmBeforeRebate
            ? " Enter the tax billed before the PIT-RC county rebate. If you already subtracted it, choose Yes for property relief included in the bill."
            : "") +
          workingAgeHint +
          mtReceiptHint,
      );
      askPayment(s.home);
      if (s.home === "US-MI")
        numeric(
          "miHomesteadTaxableValueExcludingFarmland",
          "Michigan homestead taxable value (USD)",
          "money",
          s.homeOverrides?.miHomesteadTaxableValueExcludingFarmland,
          undefined,
          v => {
            s.homeOverrides ??= { home: s.home, year: s.year };
            setOptional(s.homeOverrides, "miHomesteadTaxableValueExcludingFarmland", v);
          },
          "Use the taxable value on the bill, excluding eligible unoccupied farmland. Enter the actual bill as well. This value determines credit eligibility and the alternate blind owner credit.",
        );
      if (s.home === "US-WI")
        scoped(
          "wiPropertyTaxPaid",
          "Wisconsin property tax paid during the year (USD)",
          undefined,
          "Enter qualifying tax actually paid on your home during the tax year after refunds, including zero. Form 1 and Schedule A use this payment. Schedule H uses the net assessment above.",
        );
    }
    if (s.home === "US-NE") {
      scoped(
        "nePtcQualifiedPaid",
        "Qualifying community college property tax paid (USD)",
        inputs?.nePtcQualifiedPaid,
        "Enter Form PTC line 2a, or zero if none. Include payments from a former home even if you now rent. Sum the rounded eligible payments received by the county treasurer during the calendar year. Exclude school-district tax, bond and voter-override levies, credits on the bill, and taxes at least five years delinquent when paid. On Schedule A line 5a we count state income tax paid before refundable credits, as with ordinary withholding.",
      );
    }
    const formerOwner = s.home === "US-DC" && s.tenure === "renter" && s.homeOverrides?.dcScheduleH?.priorDcOwnerMonths;
    if (formerOwner)
      scoped(
        "annualPropertyBill",
        "Former DC home property tax (USD)",
        inputs?.annualOwnerTax,
        "Enter the bill owed after relief on the former home. The final lease determines Schedule H.",
      );
    if (s.tenure === "owner" || formerOwner) {
      const parcel = s.filingUnit.adults.some(outsideWorkingAgeCoverage) && seniorResidenceExample(s.home);
      if (s.homeOverrides?.annualPropertyBill !== undefined) {
        const o = s.homeOverrides;
        if (s.home === "US-IN")
          choice(
            "inLakeResidentialCreditClaimed",
            "Indiana tax paid on a Lake County home",
            o.inLakeResidentialCreditClaimed?.toString(),
            "Unconfirmed",
            [
              ["true", "Yes"],
              ["false", "No"],
            ],
            v => {
              if (s.tenure === "owner" && o.annualPropertyBill !== undefined)
                setOptional(o, "inLakeResidentialCreditClaimed", v ? v === "true" : undefined);
            },
            "Confirm that you owned or were buying your principal residence and paid this bill to Lake County. We compare the Schedule 5 credit with the homeowner deduction. The January residence county can differ.",
          );
        if (s.home === "US-WV")
          numeric(
            "wvSctcTax",
            "West Virginia SCTC-A tax (USD)",
            "money",
            o.wvSctcTax,
            undefined,
            v => setOptional(o, "wvSctcTax", v),
            "Enter the tax paid on the first taxable assessment shown on SCTC-A after the homestead exemption, before the income test. Enter zero if unenrolled. Eligibility requires age 65 by June 30 of the tax year or qualifying disability on the prior assessment.",
          );
        // A saved Wisconsin gross bill stays gross until the owner corrects or clears it.
        const reliefChoices: [string, string][] = [["true", "Yes"]];
        const included = o.propertyReliefAlreadyIncluded ?? inputs?.propertyReliefAlreadyIncluded ?? true;
        const separate = separateRelief[s.home];
        if (s.home !== "US-WI") reliefChoices.push(["false", "No"]);
        else if (o.propertyReliefAlreadyIncluded === false) reliefChoices.push(["false", "No (saved)"]);
        choice(
          "relief",
          "Property relief included in bill",
          o.propertyReliefAlreadyIncluded?.toString(),
          separate ? "On the bill only" : "Yes",
          reliefChoices,
          v => {
            const advance = o.ksRefundAdvance ?? o.ksHomestead?.refundAdvance;
            convertedBill.delete(o);
            if (
              advance &&
              o.annualPropertyBill !== undefined &&
              v &&
              (v === "true") !== (o.propertyReliefAlreadyIncluded ?? true)
            )
              convertedBill.set(o, o.annualPropertyBill + (v === "true" ? -advance : advance));
            if (v === "") {
              if (s.home === "US-WI" && o.propertyReliefAlreadyIncluded === false) {
                retireOldBill(s, s.home);
                delete o.annualPropertyBill;
              }
              delete o.propertyReliefAlreadyIncluded;
            } else o.propertyReliefAlreadyIncluded = v === "true";
            if (v === "false") delete o.njEmbeddedRelief;
          },
          (s.home === "US-WI" && o.propertyReliefAlreadyIncluded === false
            ? "Your saved bill is before assessor credits. We assume $0 in additional credits. Enter the Net Property Tax from your December bill. "
            : "") +
            (separate
              ? reliefHint(s.home, separate, home?.assumedAnswers.find(a => a.control === "relief")?.reliefChoice)
              : "Choose Yes if your bill already includes the assessor’s exemptions and credits. Choose No for a bill before those reductions.") +
            (s.home === "US-CT"
              ? " Use the final bill after all local relief, including the Circuit Breaker, freezes and personal exemptions or abatements."
              : "") +
            (s.home === "US-NJ" ? " Enter any ANCHOR or Stay NJ amount included." : "") +
            (s.home === "US-MT" && parcel
              ? ` PTAP can reduce even a gross bill of $${materiality.annualTaxUsd} or less.`
              : "") +
            (s.home === "US-NE"
              ? " Enter the net bill after Form 458. For a gross bill we estimate the credits before counting the amount paid."
              : "") +
            (s.home === "US-KS"
              ? " Enter any refund advance separately. We assume timely payment of general tax, excluding special assessments."
              : "") +
            (s.home === "US-DC"
              ? ` A gross bill of $${materiality.annualTaxUsd} or less is used as the net bill if the combined uncertainty stays within that limit.`
              : "") +
            (s.home === "US-MN" ? " A deferral loan does not reduce tax." : "") +
            (s.home === "US-CA" || s.home === "US-OR"
              ? " Use the final bill after all exemptions and assessment limits."
              : "") +
            (parcel && ["US-TX", "US-CO", "US-UT", "US-AZ", "US-ID", "US-NM"].includes(s.home)
              ? ` For a gross ${s.home === "US-TX" ? "Texas " : ""}bill of $${materiality.annualTaxUsd} or less, the estimate uses the entered bill with no additional relief.`
              : ""),
        );
        if (s.home === "US-NJ" && included)
          numeric(
            "njEmbeddedRelief",
            "ANCHOR and Stay NJ included in bill (USD)",
            "money",
            o.njEmbeddedRelief,
            undefined,
            value => {
              if (
                s.tenure === "owner" &&
                o.annualPropertyBill !== undefined &&
                o.propertyReliefAlreadyIncluded !== false
              )
                setOptional(o, "njEmbeddedRelief", value);
            },
            "Enter only the ANCHOR and Stay NJ benefits already subtracted from your bill, or zero for none. Include them in any total prior payments you enter. We restore the levy for deductions and count the payment once. Itemizing does not change estimated spending. Leave blank for an estimated $0 included.",
          );
        if (s.home === "US-KS") {
          const claim = () => {
            o.ksHomestead ??= {};
            return o.ksHomestead;
          };
          numeric(
            "eligibleGeneralPropertyTax",
            "Kansas general property tax (USD)",
            "money",
            o.ksHomestead?.eligibleGeneralPropertyTax,
            undefined,
            value => setOptional(claim(), "eligibleGeneralPropertyTax", value),
            "General tax on the homestead before any refund advance. Exclude special assessments.",
          );
          numeric(
            "deductiblePropertyTaxPaid",
            "Deductible real estate tax paid (USD)",
            "money",
            o.ksHomestead?.deductiblePropertyTaxPaid,
            undefined,
            value => setOptional(claim(), "deductiblePropertyTaxPaid", value),
            "Both Schedule A deductions use the general tax after any advance, or the paid bill if general tax is blank. Enter a different deductible payment here. Exclude street construction and other improvements. Qualifying maintenance, repairs and interest can count.",
          );
          if (o.ksHomestead?.disabilityVeteranOrSurvivorQualification || o.ksHomestead?.svrQualification)
            choice(
              "svrQualification",
              "Kansas K-40SVR qualification apart from age",
              o.ksHomestead.svrQualification,
              "Unknown",
              [
                ["veteran", "Qualifying veteran"],
                ["survivor", "Qualifying surviving spouse"],
                ["none", "Neither"],
              ],
              value =>
                setOptional(
                  claim(),
                  "svrQualification",
                  value === "veteran" || value === "survivor" || value === "none" ? value : undefined,
                ),
              "A K-40H disability answer alone does not establish either K-40SVR certification.",
            );
          const awarded = o.ksPriorYearRefundAwarded;
          choice(
            "ksPriorYearRefundAwarded",
            "Was a 2025 Kansas property tax refund awarded?",
            awarded?.toString(),
            awarded === undefined ? "Unknown" : awarded ? "Yes" : "No",
            [
              ["true", "Yes"],
              ["false", "No"],
            ],
            v => {
              delete o.ksPriorYearRefundReceived;
              setOptional(o, "ksPriorYearRefundAwarded", v === "" ? undefined : v === "true");
            },
            "Include any K-40H, K-40PT or K-40SVR award for this bill, even if the household changed. Answer Yes for an award applied to an earlier advance, even if you got no check.",
          );
          scoped(
            "ksRefundAdvance",
            "Kansas refund advance (USD)",
            undefined,
            "Enter the advance from your letter, including zero. Keep it here whether you enter the bill before or after relief. This amount takes precedence over refund history.",
          );
        }
      }
    }
    const unit = s.filingUnit;
    const includes = (state: UsScenario["home"]) => s.home === state || view.destination === state;
    if (s.tenure === "owner" && includes("US-KS"))
      numeric(
        "ksFederalEitcReceived",
        "Federal EITC received for Kansas K-40H (USD)",
        "money",
        s.homeOverrides?.ksHomestead?.federalEitcReceived ?? unit.ksFederalEitcReceived,
        undefined,
        value => {
          delete s.homeOverrides?.ksHomestead?.federalEitcReceived;
          setOptional(unit, "ksFederalEitcReceived", value);
        },
        `Enter the total federal earned income tax credit your household received during ${s.year} from all returns, including earlier years. Enter zero if none. Leave blank if unknown.`,
      );
    const mdPriorLease =
      s.tenure === "owner" && includes("US-MD") && (unit.mdRtcEligible !== undefined || unit.mdRtcIncome !== undefined);
    if (s.tenure === "renter") {
      const example = s.filingUnit.adults.some(outsideWorkingAgeCoverage) && seniorResidenceExample(s.home)?.renter;
      numeric(
        "monthlyQualifyingRent",
        s.home === "US-ME" || view.destination === "US-ME"
          ? "Monthly gross rent (USD)"
          : "Monthly qualifying rent (USD)",
        "money",
        s.household.monthlyQualifyingRent,
        inputs?.dcLaunchLease ?? q?.monthlyQualifyingRent,
        n => setOptional(s.household, "monthlyQualifyingRent", n),
        (example ? `2026 senior launch example (#794). ${example}` : "") +
          workingAgeHint +
          mtReceiptHint +
          (s.home === "US-DC"
            ? " For DC Schedule H, enter only your out-of-pocket rent paid under the final DC lease, excluding housing vouchers or agency payments. Leave blank for the ACS benchmark on an unsubsidized working-age rental."
            : "") +
          (s.home === "US-HI" || view.destination === "US-HI"
            ? " Hawaii Schedule X uses only your share of rent on fully taxable homes. Exclude utilities, parking, services, land rent, deductions and subsidies. Enter zero if none qualifies."
            : ""),
      );
      shared("qualifyingRentMonths", "Qualifying rental months", "months");
    }
    if (s.tenure === "renter" || mdPriorLease) {
      const subsidies: [NonNullable<UsScenario["housingSubsidyStatus"]>, string][] = [
        ["unknown", "Unknown"],
        ["subsidized", "Subsidized"],
        ["unsubsidized", "Unsubsidized"],
      ];
      choice(
        "subsidy",
        mdPriorLease ? "Maryland prior rental subsidy" : "Housing subsidy",
        s.housingSubsidyStatus,
        inputs?.dcLaunchLease
          ? "Unsubsidized"
          : (subsidies.find(([value]) => value === q?.housingSubsidyStatus)?.[1] ?? ""),
        subsidies,
        v => {
          if (v === "unsubsidized") delete s.homeOverrides?.dcScheduleH?.annualRentalSupplement;
          if (v === "subsidized" || v === "unsubsidized" || v === "unknown") s.housingSubsidyStatus = v;
          else delete s.housingSubsidyStatus;
        },
        s.home === "US-DC" && !mdPriorLease
          ? `For DC Schedule H, choose Unsubsidized for a taxable private rental with no housing assistance, or Subsidized and confirm taxable private rental, your out-of-pocket rent paid and any Title III supplement (enter zero for vouchers). If possible totals differ by at most $${materiality.annualTaxUsd}, assume no Schedule H credit.`
          : undefined,
      );
    }
    const yesNo: [string, string][] = [
      ["true", "Yes"],
      ["false", "No"],
    ];
    if (includes("US-MD")) {
      choice(
        "mdRtcEligible",
        "Maryland RTC-1 senior or disability eligibility",
        unit.mdRtcEligible?.toString(),
        s.tenure === "owner"
          ? mdPriorLease
            ? "Unknown"
            : "No prior rental"
          : assumedSeniorResidence(s, "US-MD")
            ? "Qualifying lease"
            : "Unknown",
        yesNo,
        v => setOptional(unit, "mdRtcEligible", v ? v === "true" : undefined),
        "Choose Yes for a qualifying prior-year senior or disability claim meeting the asset, residency, lease and taxable-property tests. No still checks younger families with children using prior income and subsidy status. Use prior-year rent and months excluding subsidies and utilities, even if you now own. Enter zero rent for no claim.",
        true,
      );
      if (unit.mdRtcEligible !== false || unit.dependents.length)
        numeric(
          "mdRtcIncome",
          "Maryland RTC-1 prior household income (USD)",
          "money",
          unit.mdRtcIncome,
          undefined,
          v => setOptional(unit, "mdRtcIncome", v),
          "Enter total prior gross household income, including pensions, Social Security and railroad benefits. Enter zero for none.",
        );
      if (mdPriorLease && !includes("US-CA") && !includes("US-HI")) {
        numeric(
          "monthlyQualifyingRent",
          "Maryland prior monthly qualifying rent (USD)",
          "money",
          s.household.monthlyQualifyingRent,
          undefined,
          v => setOptional(s.household, "monthlyQualifyingRent", v),
          "Enter prior-year occupancy rent excluding utilities and subsidies. Enter zero for no claim.",
        );
        shared("qualifyingRentMonths", "Maryland prior qualifying rental months", "months");
      }
    }
    if (includes("US-VT")) {
      adults.forEach((adult, i) => {
        const previous = unit.vtVeteran === false || adults.length === 1 ? unit.vtVeteran : undefined;
        choice(
          `vtVeteran-${i + 1}`,
          `Earner ${i + 1} Vermont veteran with proof of service`,
          (adult.vtVeteran ?? previous)?.toString(),
          s.seniorResidence ? "No" : "Unknown",
          yesNo,
          v => {
            if (unit.vtVeteran === false) for (const a of adults) a.vtVeteran ??= false;
            delete unit.vtVeteran;
            setOptional(adult, "vtVeteran", v === "" ? undefined : v === "true");
          },
          "Confirm this earner’s qualifying uniformed service with a discharge or separation record. Each spouse can qualify independently, with or without a pension. A survivor pension alone does not qualify.",
        );
      });
    }
    if (includes("US-NJ")) {
      numeric(
        "njPropertyPayments",
        "New Jersey prior property payments (USD)",
        "cents",
        unit.njPropertyPayments,
        undefined,
        v => {
          if (unit.njPropertyPayments !== v) delete unit.njTaxableRecovery;
          setOptional(unit, "njPropertyPayments", v);
        },
        "Enter the full ANCHOR payment including any prior property credit, Senior Freeze and Stay NJ received this year, or zero. Leave out this year's NJ-1040 property credit." +
          (s.homeOverrides?.annualPropertyBill === undefined && s.tenure === "owner"
            ? " Enter the current bill after municipal deductions."
            : ""),
      );
      const payments = unit.njPropertyPayments;
      if (payments)
        numeric(
          "njTaxableRecovery",
          "Federally taxable NJ property recovery (USD)",
          "cents",
          unit.njTaxableRecovery,
          undefined,
          v => {
            if (unit.njPropertyPayments === payments) setOptional(unit, "njTaxableRecovery", v);
          },
          "Enter the part taxable on Schedule 1 line 8z under IRS Publication 525, even if you moved. A blank means $0. Change it if you itemized last year and deducting the property tax reduced your federal tax.",
        );
      if (s.tenure === "renter")
        choice(
          "njTaxableRental",
          "New Jersey rental subject to property tax",
          unit.njTaxableRental?.toString(),
          "Use qualifying rent or example",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(unit, "njTaxableRental", v ? v === "true" : undefined),
          "Check with the municipality. Exempt buildings and payments in lieu of tax do not qualify. For a taxable subsidized rental, enter only the qualifying rent you paid.",
        );
      if (s.tenure === "owner")
        numeric(
          "njWorksheetH",
          "New Jersey Worksheet H line 1 (USD)",
          "money",
          unit.njWorksheetH,
          undefined,
          v => setOptional(unit, "njWorksheetH", v),
          "Enter your eligible tax, generally the base-year tax for Senior Freeze recipients. Without a freeze, use the qualifying levy before ANCHOR and Stay NJ.",
        );
    }
    if (includes("US-CT")) {
      numeric(
        "ctRenterGrant",
        "Connecticut renter grant received (USD)",
        "money",
        unit.ctRenterGrant,
        undefined,
        v => setOptional(unit, "ctRenterGrant", v),
        "Enter the final payment for prior-year rent and utilities, including disability or survivor relief, even if you now own. Enter zero for no grant. Launch rentals assume an age claim only. Launch owners and younger workers without reported benefits assume no prior grant.",
      );
      if (
        adults.some(a => a.railroadEquivalentBenefits?.taxable) &&
        adults.some(a => a.socialSecurityBenefits?.taxable)
      )
        numeric(
          "ctRailroadRemainder",
          "Connecticut railroad benefits after line 41 (USD)",
          "money",
          unit.ctRailroadRemainder,
          undefined,
          v => setOptional(unit, "ctRailroadRemainder", v),
          "Enter the taxable railroad equivalent benefits left for line 43 after the Social Security adjustment. Exclude line 5b pensions.",
        );
    }
    if (showsState(s.home, view, "US-RI")) {
      choice(
        "riPropertyClaim",
        "Rhode Island property relief",
        unit.riPropertyClaim,
        "Unknown",
        [
          ["eligible", "Eligible home, use age test"],
          ["disabled", "Eligible home and Social Security disability"],
          ["ineligible", "No eligible claim"],
        ],
        v =>
          setOptional(
            unit,
            "riPropertyClaim",
            v === "eligible" || v === "disabled" || v === "ineligible" ? v : undefined,
          ),
        "Confirm full-year domicile, taxable housing, current payments and a single timely household claim. Either spouse can qualify. Blindness alone does not establish disability.",
      );
      numeric(
        "riAdditionalIncome",
        "Other RI-1040H household income (USD)",
        "money",
        unit.riAdditionalIncome,
        undefined,
        v => setOptional(unit, "riAdditionalIncome", v),
        "Include other residents’ income, untaxed pension amounts, assistance and other unreported line 32 receipts. Enter zero if none.",
      );
      const owner = s.tenure === "owner";
      choice(
        "riAdditionalMember",
        "Other RI-1040H household members",
        unit.riAdditionalMember?.toString(),
        usesNortheastLaunchClaims(s, "US-RI") ? "No" : "Unknown",
        yesNo,
        v => setOptional(unit, "riAdditionalMember", v === "" ? undefined : v === "true"),
        "Did anyone outside this return share your household during the year, even with no income? Exclude contracted tenants and boarders. We count both spouses and listed dependents with at least one whole month at home.",
      );
      if (adults.length === 1 && unit.dependents.length && unit.dependents.every(d => d.monthsInHome === 0))
        choice(
          "riPartialMonthMember",
          "RI-1040H dependent at home for less than a month",
          unit.riPartialMonthMember?.toString(),
          "Unknown",
          yesNo,
          v => setOptional(unit, "riPartialMonthMember", v === "" ? undefined : v === "true"),
          "Did any listed dependent with zero whole months at home share your household for part of a month? Choose Yes even for a few weeks with no income. Include their income while a member in other household income.",
        );
      if (owner)
        numeric(
          "riLandRent",
          "RI-1040H annual rent for land under your home (USD)",
          "money",
          unit.riLandRent,
          undefined,
          v => setOptional(unit, "riLandRent", v),
          "Enter qualifying land rent after assistance if you own a taxable home or trailer on leased land. Leave blank for no land rent. This affects line 2 only.",
        );
      const key = owner ? "riEligibleTax" : "riEligibleRent";
      numeric(
        key,
        owner ? "RI-1040H line 2 including land rent equivalent (USD)" : "RI-1040H eligible annual rent (USD)",
        "money",
        unit[key],
        undefined,
        v => setOptional(unit, key, v),
        owner
          ? "Enter line 2 for your home and up to one acre after ownership and aid adjustments, including the land rent equivalent. Leave blank to use the full property bill plus the qualifying land rent equivalent."
          : "Enter only your household’s share after public assistance. Exclude furnishings and utilities. Blank with an eligible claim confirms the full entered payment.",
      );
    }
    if (showsState(s.home, view, "US-ME")) {
      if (s.tenure === "owner")
        numeric(
          "meDeferredTax",
          "Maine property tax paid by the state (USD)",
          "money",
          unit.meDeferredTax,
          undefined,
          v => setOptional(unit, "meDeferredTax", v),
          "Enter the deferred amount Maine paid to the municipality. Exclude it from your cash bill. Blank assumes no deferral.",
        );
      choice(
        "meDisabledVeteran",
        "Maine permanent and total VA disability rating",
        unit.meDisabledVeteran?.toString(),
        s.seniorResidence ? "No" : "Unknown",
        yesNo,
        v => setOptional(unit, "meDisabledVeteran", v === "" ? undefined : v === "true"),
        "Either spouse must have a 100% permanent and total VA disability rating. This can double the fairness credit up to property tax or qualifying rent equivalent.",
      );
    }
    const massachusetts = showsState(s.home, view, "US-MA");
    const senior = adults.some(a => outsideWorkingAgeCoverage({ age: a.age }));
    // A saved amount can still be reset after an age change hides the rest of Schedule CB.
    if (massachusetts && s.tenure === "owner" && (senior || unit.maEligiblePropertyTax !== undefined))
      numeric(
        "maEligiblePropertyTax",
        "Massachusetts Schedule CB eligible tax (USD)",
        "money",
        unit.maEligiblePropertyTax,
        undefined,
        v => setOptional(unit, "maEligiblePropertyTax", v),
        "Enter line 12 after the one-acre, mixed-use, occupancy and other adjustments. Blank uses the full net bill for a single-family primary home on up to one acre.",
      );
    if (massachusetts && senior) {
      numeric(
        "maAdditionalIncome",
        "Other Massachusetts Schedule CB income (USD)",
        "money",
        unit.maAdditionalIncome,
        undefined,
        v => setOptional(unit, "maAdditionalIncome", v),
        "Include untaxed pension receipts beyond entered pensions and other Schedule CB income, including cash assistance. Enter zero if none.",
      );
      if (s.tenure === "owner") {
        numeric(
          "maAssessedValue",
          "Massachusetts qualifying assessed value (USD)",
          "money",
          unit.maAssessedValue,
          undefined,
          v => setOptional(unit, "maAssessedValue", v),
          "Enter the January 1 assessed value of the qualifying principal residence share after abatements and before residential exemptions. Use the Schedule CB worksheet to exclude excess acreage and nonresidential or rented portions. Enter the full annual bill separately.",
        );
        numeric(
          "maWaterSewer",
          "Massachusetts water and sewer charges (USD)",
          "money",
          unit.maWaterSewer,
          undefined,
          v => setOptional(unit, "maWaterSewer", v),
          "Include eligible annual use charges for the principal home, or zero. Exclude connection and betterment charges.",
        );
      } else
        choice(
          "maTaxableRental",
          "Massachusetts private taxable rental without subsidies",
          unit.maTaxableRental?.toString(),
          s.seniorResidence ? "Yes" : "Unknown",
          yesNo,
          v => setOptional(unit, "maTaxableRental", v === "" ? undefined : v === "true"),
          "Select No for a tax-exempt landlord or any federal or state rent subsidy.",
        );
    }
    if (includes("US-NY")) {
      numeric(
        "nyResidenceMonths",
        "NY months in one residence",
        "months",
        unit.nyResidenceMonths,
        undefined,
        v => setOptional(unit, "nyResidenceMonths", v),
        "For IT-214, count the longest time you lived in the same New York residence during the year.",
      );
      numeric(
        "nyRealPropertyValue",
        "NY claim, total real property value (USD)",
        "money",
        unit.nyRealPropertyValue,
        undefined,
        v => setOptional(unit, "nyRealPropertyValue", v),
        "For IT-214, enter the current market value of all real property owned, including your home, other buildings and land. Renters with no property enter zero.",
      );
    }
    if (includes("US-NY") && s.tenure === "renter")
      choice(
        "nyTaxableRental",
        "NY taxable private rental",
        unit.nyTaxableRental?.toString(),
        "Unconfirmed",
        yesNo,
        v => setOptional(unit, "nyTaxableRental", v === "" ? undefined : v === "true"),
        "IT-214 line 5. Select No for public housing or a residence completely exempt from real property taxes. A rent subsidy alone does not decide this.",
        true,
      );
    if (includes("US-MN") && s.tenure === "renter")
      choice(
        "mnRenterDisabled",
        "Minnesota renter disability qualification",
        unit.mnRenterDisabled?.toString(),
        "No disability claim",
        yesNo,
        v => setOptional(unit, "mnRenterDisabled", v === "" ? undefined : v === "true"),
        "Either spouse may qualify with proof of disability. Age, legal blindness and qualifying Minnesota disability pay establish the same one-time subtraction automatically.",
      );
    if (includes("US-WI")) {
      if (s.tenure === "renter")
        choice(
          "wiRentIncludesHeat",
          "Wisconsin rent includes heat",
          unit.wiRentIncludesHeat?.toString(),
          "Heat included",
          yesNo,
          v => setOptional(unit, "wiRentIncludesHeat", v === "" ? undefined : v === "true"),
          "Use the rent certificate for the school and homestead credits. Assume the same heating arrangement all year.",
        );
      choice(
        "wiHomesteadDisabled",
        "Wisconsin Schedule H disability",
        unit.wiHomesteadDisabled?.toString(),
        "No disability claim",
        yesNo,
        v => setOptional(unit, "wiHomesteadDisabled", v === "" ? undefined : v === "true"),
        "Either spouse can qualify with a certified disability that prevents substantial gainful employment.",
      );
      numeric(
        "wiAdditionalHomesteadIncome",
        "Additional Wisconsin Schedule H receipts (USD)",
        "money",
        unit.wiAdditionalHomesteadIncome,
        undefined,
        v => setOptional(unit, "wiAdditionalHomesteadIncome", v),
        "Enter pension basis, SSI and other household income missing from wages, taxable pensions and gross Social Security and railroad statements. Enter zero for none.",
      );
    }
    if (includes("US-AZ")) {
      choice(
        "azTitleXvi",
        "Arizona household received Title XVI SSI",
        unit.azTitleXvi?.toString(),
        "Unknown",
        yesNo,
        v => setOptional(unit, "azTitleXvi", v === "" ? undefined : v === "true"),
        `Include either spouse. Social Security disability insurance alone does not qualify. For unknown eligibility, assume no SSI if the possible credit is $${materiality.annualTaxUsd} or less.`,
      );
      if (adults.length + unit.dependents.length === 1)
        choice(
          "azSharedHome",
          "Arizona home shared with another resident",
          unit.azSharedHome?.toString(),
          "Unknown",
          yesNo,
          v => setOptional(unit, "azSharedHome", v === "" ? undefined : v === "true"),
          "Count anyone who lived with you during the year, including unrelated residents.",
        );
      numeric(
        "azPtcHouseholdIncome",
        "Arizona 140PTC household income (USD)",
        "money",
        unit.azPtcHouseholdIncome,
        undefined,
        v => setOptional(unit, "azPtcHouseholdIncome", v),
        "Enter line 10 including other residents and ordinary pensions. Exclude Social Security and railroad payments. The estimate assumes the filing household lives together.",
      );
      if (s.tenure === "owner")
        numeric(
          "azLotForm201",
          "Arizona Form 201 lot tax (USD)",
          "money",
          unit.azLotForm201,
          undefined,
          v => setOptional(unit, "azLotForm201", v),
          "For an owned mobile home on a rented lot, enter Part 3 line 15 in addition to the home tax. Blank assumes no lot rent.",
        );
      else
        numeric(
          "azForm201",
          "Arizona Form 201 property tax (USD)",
          "money",
          unit.azForm201,
          undefined,
          v => setOptional(unit, "azForm201", v),
          "Enter the full-year rental certificate amount from Part 3 line 15, or zero if ineligible.",
        );
    }
    if (showsState(s.home, view, "US-NM")) {
      const seniorOrPension = adults.some(a => outsideWorkingAgeCoverage(a) || a.annualQualifyingPension);
      if (seniorOrPension)
        numeric(
          "nmPensionBasis",
          "New Mexico untaxed pension receipts (USD)",
          "money",
          unit.nmPitRc?.pensionBasis,
          undefined,
          v => {
            if (v !== undefined) {
              unit.nmPitRc ??= {};
              unit.nmPitRc.pensionBasis = v;
            } else if (unit.nmPitRc) delete unit.nmPitRc.pensionBasis;
          },
          "For PIT-RC line 5 enter both spouses’ gross pension and annuity receipts less the taxable pensions entered under Retirement. Include wholly untaxed pensions. Enter zero if there are no untaxed receipts. Exclude separately reported Social Security and railroad equivalent benefits.",
        );
      if (seniorOrPension || s.tenure === "owner")
        numeric(
          "nmPitRcIncome",
          "Other New Mexico PIT-RC household income (USD)",
          "money",
          unit.nmPitRc?.additionalHouseholdIncome,
          undefined,
          v => {
            if (v !== undefined) {
              unit.nmPitRc ??= {};
              unit.nmPitRc.additionalHouseholdIncome = v;
            } else if (unit.nmPitRc) delete unit.nmPitRc.additionalHouseholdIncome;
          },
          "Enter zero to confirm no other income. Exclude wages, pension amounts entered separately, gross Social Security, railroad benefits and dependent care benefits.",
        );
      if (seniorOrPension && s.tenure === "renter")
        numeric(
          "nmPitRcRent",
          "New Mexico PIT-RC annual rent (USD)",
          "money",
          unit.nmPitRcRent,
          undefined,
          v => setOptional(unit, "nmPitRcRent", v),
          "Enter qualifying annual rent including government subsidies. Enter zero for ineligible housing.",
        );
      if (seniorOrPension && s.tenure === "owner")
        numeric(
          "nmLotRent",
          "New Mexico qualifying annual lot rent (USD)",
          "money",
          unit.nmLotRent,
          undefined,
          v => setOptional(unit, "nmLotRent", v),
          "For an owned manufactured home include qualifying lot rent and government subsidies. Blank assumes no lot rent.",
        );
      // Pending edits rebuild the bindings before the next estimate is available.
      if (s.tenure === "owner" && (!estimate || estimate.showNmRebateCounty)) {
        const county = unit.nmRebateCounty;
        const options: [string, string][] = nmCounties.map(name => [name, name]);
        if (typeof county === "boolean")
          options.unshift([String(county), county ? "Rebate county (saved)" : "Other county (saved)"]);
        choice(
          "nmRebateCounty",
          "New Mexico county of residence",
          county?.toString(),
          "Statewide average",
          options,
          v => setOptional(unit, "nmRebateCounty", v === "true" || v === "false" ? v === "true" : v || undefined),
          "Choose the county of your principal residence for PIT-RC line 18c. Blank uses the population-weighted statewide rebate." +
            (nmBeforeRebate
              ? " For a bill before the PIT-RC rebate, leave property relief set to On the bill only."
              : s.home === "US-NM"
                ? " Enter the tax after valuation relief and before PIT-RC rebates."
                : ""),
          true,
        );
      }
    }
  } else if (topic === "Driving") {
    shared("annualMiles", metric ? "Annual distance (km)" : "Annual distance (miles)", "distance");
    shared(
      "litresPer100Km",
      metric ? "Fuel consumption (L/100 km)" : "Fuel economy (US mpg)",
      "efficiency",
      "Enter zero for no gasoline consumption. Zero consumption displays as infinite US mpg.",
    );
    const gallons = q?.annualGasolineUsGallons;
    fields.push({
      id: "gallons",
      label: "Annual gasoline (US gallons)",
      entry: "",
      entered: false,
      effective:
        gallons?.status === "complete" ? round(gallons.value, 2) : (gallons?.gaps.map(g => g.reason).join(" ") ?? ""),
    });
  } else if (topic === "Retirement") {
    const unit = s.filingUnit;
    if (s.home === "US-NJ" || view.destination === "US-NJ")
      choice(
        "njSpecialExclusion",
        "New Jersey special exclusion",
        unit.njSpecialExclusion?.toString(),
        "Unknown",
        [
          ["true", "Yes"],
          ["false", "No"],
        ],
        v => setOptional(unit, "njSpecialExclusion", v === "" ? undefined : v === "true"),
        "Choose Yes only if neither spouse can receive Social Security or railroad retirement because an employer did not participate, and participation would have qualified you.",
      );
    if (s.home === "US-LA" || view.destination === "US-LA") {
      for (const [i, a] of adults.entries()) {
        numeric(
          `laHomeAdaptations-${i + 1}`,
          `Earner ${i + 1} Louisiana home adaptations (USD)`,
          "money",
          a.laHomeAdaptations,
          undefined,
          v => setOptional(a, "laHomeAdaptations", v),
          "Schedule E 49E. Enter only primary residence adaptations necessary for this claimant’s permanent disability, with physician certification and a notarized statement. Count each expense once. Blank assumes none.",
        );
      }
      numeric(
        "laOtherFamilyIncome",
        "Louisiana other gross family income (USD)",
        "money",
        unit.laOtherFamilyIncome,
        undefined,
        v => setOptional(unit, "laOtherFamilyIncome", v),
        "For adapted homes, add family income beyond taxable wages, taxable pensions and gross benefits, including receipts of other family members. Enter zero if none.",
      );
    }
    const ohio = s.home === "US-OH" || view.destination === "US-OH";
    if (ohio) {
      for (const key of ["ohPriorLumpSumRetirementCredit", "ohPriorLumpSumDistributionCredit"] as const) {
        const retirement = key === "ohPriorLumpSumRetirementCredit";
        const recipient = retirement ? "ohPriorRetirementRecipient" : "ohPriorDistributionRecipient";
        choice(
          key,
          retirement ? "Prior Ohio lump sum retirement credit" : "Prior Ohio lump sum distribution credit",
          s.filingUnit[key]?.toString(),
          assumedSeniorResidence(s, "US-OH") ? "No" : retirement ? "No past claim assumed" : "Unknown",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => {
            if (v !== "true") {
              if (retirement) delete s.filingUnit.ohAnnualLumpSumCarryforward;
              for (const a of adults) delete a[recipient];
            }
            setOptional(s.filingUnit, key, v ? v === "true" : undefined);
          },
          retirement
            ? "Blank assumes no past claim. A prior line 3 election replaces the annual retirement credit. Enter any remaining annual award separately."
            : "A prior line 5 election prevents the annual state senior credit. It does not affect school district relief.",
          true,
        );
        if (s.filingUnit[key] && adults.length === 2) {
          const marked = adults.filter(a => a[recipient]);
          choice(
            recipient,
            retirement ? "Prior Ohio retirement credit recipient" : "Prior Ohio distribution credit recipient",
            marked.length === 2 ? "both" : marked.length ? `adult:${marked[0].id}` : undefined,
            "Unknown",
            [
              [`adult:${adults[0].id}`, "Earner 1"],
              [`adult:${adults[1].id}`, "Earner 2"],
              ["both", "Both"],
            ],
            v => {
              for (const a of adults)
                setOptional(a, recipient, v === "both" || v === `adult:${a.id}` ? true : undefined);
            },
            "Choose who made the prior election. A first lump sum for the other spouse uses that spouse’s own worksheet.",
            true,
          );
        }
      }
      if (s.filingUnit.ohPriorLumpSumRetirementCredit)
        numeric(
          "ohAnnualLumpSumCarryforward",
          "Ohio annual retirement carryforward (USD)",
          "money",
          s.filingUnit.ohAnnualLumpSumCarryforward,
          undefined,
          v => setOptional(s.filingUnit, "ohAnnualLumpSumCarryforward", v),
          "Enter the amount from the original retirement worksheet, including zero.",
        );
    }
    if (michigan) {
      if (s.tenure === "renter") {
        choice(
          "miNoMove",
          "Michigan rental history",
          s.filingUnit.miNoMove?.toString() ?? (s.filingUnit.miPreviousMonthlyRent !== undefined ? "false" : undefined),
          assumedSeniorResidence(s, "US-MI") ? "No move" : "Unconfirmed",
          [
            ["true", "No move"],
            ["false", "Moved between rentals"],
          ],
          v => {
            setOptional(s.filingUnit, "miNoMove", v ? v === "true" : undefined);
            if (v !== "false") delete s.filingUnit.miPreviousMonthlyRent;
          },
          "Count moves between rental homes in the last two years. Confirm no move or enter the previous rent when the alternate credit depends on it.",
          true,
        );
        if (!s.filingUnit.miNoMove)
          numeric(
            "miPreviousMonthlyRent",
            "Michigan former monthly rent (USD)",
            "money",
            s.filingUnit.miPreviousMonthlyRent,
            undefined,
            v => setOptional(s.filingUnit, "miPreviousMonthlyRent", v),
            "Enter the final monthly payment at the previous rental home. A lower payment can reduce the alternate credit.",
          );
      }
      for (const key of ["miOtherReceipts", "miAdditionalPremiums"] as const)
        numeric(
          key,
          key === "miOtherReceipts"
            ? "Other Michigan household resources (USD)"
            : "Additional Michigan medical premiums (USD)",
          "money",
          s.filingUnit[key],
          undefined,
          v => {
            if (key === "miOtherReceipts" && (v ?? 0) < (s.filingUnit.miPublicAssistance ?? 0))
              throw new FieldError(key, "Reduce the included public assistance first.");
            setOptional(s.filingUnit, key, v);
          },
          "Include other MI-1040CR receipts and deductible premiums such as Medicare only once. The estimate already counts entered net benefits and subtracts after-tax payroll premiums. Blank assumes zero.",
        );
      if (s.filingUnit.miOtherReceipts)
        numeric(
          "miPublicAssistance",
          "Michigan public assistance included in receipts (USD)",
          "money",
          s.filingUnit.miPublicAssistance,
          undefined,
          v => {
            if ((v ?? 0) > (s.filingUnit.miOtherReceipts ?? 0))
              throw new FieldError("miPublicAssistance", "Include assistance in other Michigan receipts first.");
            setOptional(s.filingUnit, "miPublicAssistance", v);
          },
          "Enter MI-1040CR line 27 FIP and other reportable public assistance, or zero. Worksheet 4 reduces the regular credit by this share of resources.",
        );
    }
    if ((s.home === "US-WV" || view.destination === "US-WV") && s.tenure === "owner")
      numeric(
        "wvHeptcOtherIncome",
        "West Virginia other household receipts (USD)",
        "money",
        s.filingUnit.wvHeptcOtherIncome,
        undefined,
        v => setOptional(s.filingUnit, "wvHeptcOtherIncome", v),
        "Enter the HEPTC-1 total for tax-exempt interest, workers’ compensation, earnings replacement insurance, SSI, other untaxed benefits absent from your Social Security entries and income of separate filers living with you. Enter zero if none. Launch examples assume zero.",
      );
    if ((s.home === "US-MD" || view.destination === "US-MD") && adults.some(a => a.annualQualifyingPension))
      choice(
        "mdPensionDisability",
        "Maryland pension disability",
        s.filingUnit.mdPensionDisability?.toString(),
        assumedSeniorResidence(s, "US-MD") ? "No" : "Unconfirmed",
        [
          ["true", "Yes"],
          ["false", "No"],
        ],
        v => setOptional(s.filingUnit, "mdPensionDisability", v ? v === "true" : undefined),
        "Select Yes if either spouse meets the total disability and certification requirements of Maryland Worksheet 13A.",
        true,
      );
    if ((s.home === "US-OR" || view.destination === "US-OR") && adults.some(a => a.annualQualifyingPension))
      numeric(
        "orRetirementHouseholdIncome",
        "Oregon retirement credit household income (USD)",
        "money",
        s.filingUnit.orRetirementHouseholdIncome,
        undefined,
        v => setOptional(s.filingUnit, "orRetirementHouseholdIncome", v),
        "OR-17 code 811 line 7 for both spouses. Include taxable and nontaxable receipts under the household checklist, including Tier 2. Exclude Social Security, Tier 1, rollovers and returned contributions.",
      );

    for (const [i, adult] of adults.entries()) {
      const n = i + 1;
      for (const key of ["traditional401kAnnual", "roth401kAnnual"] as const) {
        const traditional = key === "traditional401kAnnual";
        numeric(
          `${key}-${n}`,
          `Earner ${n} annual ${traditional ? "traditional" : "Roth"} 401(k) (USD)`,
          "money",
          adult[key],
          traditional ? workers[i]?.traditional401k : workers[i]?.roth401k,
          value => setOptional(adult, key, value),
        );
      }
      if (s.home === "US-MN" || view.destination === "US-MN")
        numeric(
          `mnDisabilityIncome-${n}`,
          `Earner ${n} Minnesota M1R disability income (USD)`,
          "money",
          adult.mnDisabilityIncome,
          undefined,
          v => setOptional(adult, "mnDisabilityIncome", v),
          "Enter qualifying disability pay already in taxable wages for a permanently and totally disabled filer. Leave blank if none.",
        );
      if (adult.legallyBlind && (s.home === "US-MD" || view.destination === "US-MD"))
        numeric(
          `mdReaderExpenses-${n}`,
          `Earner ${n} Maryland reader expenses (USD)`,
          "money",
          adult.mdReaderExpenses,
          undefined,
          v => setOptional(adult, "mdReaderExpenses", v),
          "Enter qualifying personal human or mechanical reader costs for home or work under Form 502SU code h. Exclude employer costs and expenses allowed as federal medical deductions. Blank means zero.",
        );
      if (adult.legallyBlind && (s.home === "US-WI" || view.destination === "US-WI"))
        numeric(
          `wiBlindTransport-${n}`,
          `Earner ${n} Wisconsin blind worker transportation (USD)`,
          "money",
          adult.wiBlindTransport,
          undefined,
          v => setOptional(adult, "wiBlindTransport", v),
          "Enter qualifying paid commuting services net of reimbursements and excluded ABLE payments. Enter zero for none.",
        );
      if (s.home === "US-NE" || view.destination === "US-NE" || adult.neRetiredPublicSafety !== undefined)
        choice(
          `neRetiredPublicSafety-${n}`,
          `Earner ${n} retired Nebraska public safety eligibility`,
          adult.neRetiredPublicSafety?.toString(),
          "Unknown",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => {
            if (v !== "true") delete adult.neEligibleHealthPremium;
            setOptional(adult, "neRetiredPublicSafety", v === "" ? undefined : v === "true");
          },
          "Confirm retirement after at least 20 years of full-time firefighter or certified law enforcement service. Schedule I line 39 uses this earner’s after-tax health premiums not already deducted from federal AGI. The age test applies separately.",
        );
      if (adult.neRetiredPublicSafety)
        numeric(
          `neEligibleHealthPremium-${n}`,
          `Earner ${n} Nebraska Schedule I line 39 premiums (USD)`,
          "money",
          adult.neEligibleHealthPremium,
          undefined,
          v => setOptional(adult, "neEligibleHealthPremium", v),
          `Enter this retiree's after-tax health premiums remaining after federal exclusions, including zero. Keep the full premium under Household. Exclude amounts already paid from tax-free pension benefits. A missing amount is treated as zero only if total annual uncertainty is at most $${materiality.annualTaxUsd}.`,
        );
      const pension = adult.annualQualifyingPension;
      const indiana = s.home === "US-IN" || view.destination === "US-IN";
      if (indiana && adults.some(a => outsideWorkingAgeCoverage(a))) {
        for (const [key, label, kind] of [
          ["residentMonths", "months resident", "months"],
          ["prisonDays", "days in prison", "days"],
        ] as const) {
          numeric(
            "inElderly-" + key + "-" + n,
            "Earner " + n + " Indiana " + label,
            kind,
            adult.inElderlyClaim?.[key],
            undefined,
            v => {
              if (kind === "days" && v !== undefined && (!Number.isInteger(v) || v > 366))
                throw new Error("Enter whole days in the year.");
              const claim = adult.inElderlyClaim ?? {};
              setOptional(claim, key, v);
              setOptional(adult, "inElderlyClaim", Object.keys(claim).length ? claim : undefined);
            },
            "For the unified elderly credit enter each spouse’s Indiana residence and incarceration during the tax year. Enter zero for none.",
          );
        }
      }
      if (s.home === "US-NJ" || view.destination === "US-NJ")
        for (const [key, label, hint] of [
          [
            "njDisabled",
            "permanent disability",
            "Claim the line 8 exemption and nonfiler property credit for documented total and permanent disability at year end. Blindness already qualifies.",
          ],
          [
            "njPensionDisability",
            "pension disability",
            "Select Yes if disabled under Social Security rules at year end for NJ line 28a. This does not confer age eligibility for Worksheet D.",
          ],
          [
            "njPriorDisability",
            "prior Senior Freeze disability",
            "Select Yes if receiving SSDI or Railroad Retirement disability benefits by the end of the prior year. Enter the actual prior payment under Home, even if zero.",
          ],
        ] as const)
          choice(
            `${key}-${n}`,
            `Earner ${n} New Jersey ${label}`,
            adult[key]?.toString(),
            key === "njPriorDisability" ? "Unconfirmed" : "No claim",
            [
              ["true", "Yes"],
              ["false", "No"],
            ],
            v => setOptional(adult, key, v ? v === "true" : undefined),
            hint,
          );
      const pensionId = `annualQualifyingPension-${n}`;
      const pensionHint =
        "Federally taxable periodic qualified retirement payments, including individual retirement annuities, with no early-distribution penalty. Leave blank for the default of $0." +
        (["US-DE", "US-MD", "US-GA", "US-NC", "US-SC"].some(state => s.home === state || view.destination === state)
          ? " Changing the amount clears this earner’s Delaware, Maryland, Georgia, North Carolina and South Carolina pension types and any South Carolina military portion."
          : "") +
        (s.home === "US-DC" || view.destination === "US-DC"
          ? ` DC launch examples assume ordinary pensions. For personal estimates, enter the government survivor portion if it can affect annual tax by more than $${materiality.annualTaxUsd}. Otherwise an unclassified pension is treated as ordinary.`
          : seniorResidenceExample(s.home)?.ordinaryPrivatePension
            ? ` The 2026 senior launch profiles assume ordinary private pensions, with no military, railroad or inherited pension. Personal estimates use an ordinary pension when the possible yearly totals are within $${materiality.annualTaxUsd}.`
            : "") +
        (adult.ohRetirementIncome !== undefined
          ? " Clearing this field also clears the saved Ohio retirement credit income."
          : "") +
        (adult.ndPensionExclusions !== undefined
          ? " Clearing this field also clears this earner's North Dakota pension exclusions."
          : "");
      fields.push({
        id: pensionId,
        label: `Earner ${n} annual qualifying pension (USD)`,
        entered: pension !== undefined,
        entry: pension?.toString() ?? "",
        effective: pension?.toString() ?? "0",
        hint: pensionHint,
        set(raw) {
          if (raw === "") {
            if (adult.annualQualifyingPension) {
              delete adult.njTaxablePension;
              delete adult.njGrossPension;
            }
            delete adult.annualQualifyingPension;
            delete adult.mixedPensions;
            delete adult.inPension;
            delete adult.hiExemptPension;
            delete adult.dcGovernmentSurvivorBenefits;
            delete adult.miCityQualifiedPension;
            delete adult.miPension;
            delete adult.ohLumpSum;
            delete adult.ohRetirementIncome;
            delete adult.ndPensionExclusions;
            delete adult.nyExemptPension;
            delete adult.nyIneligiblePension;
            delete adult.nyDisabilityPay;
            delete adult.nyDisabilityLine5;
            delete adult.nyDisabilityOverlap;
            delete adult.paTaxablePension;
            delete adult.paLocalTaxablePension;
            delete adult.disabilityLine1h;
            delete adult.disabilityPayrollExempt;
            delete adult.ctPension;
            delete adult.riPension;
            delete adult.nyPension;
            delete adult.nyAfterBirthday;
            delete adult.paPension;
            delete adult.mePension;
            delete adult.maPension;
            delete adult.vtPension;
            clearSouthAtlanticPension(adult);
            delete adult.caPension;
            delete adult.orPension;
            delete adult.orPriorService;
            delete adult.orTotalService;
            delete s.filingUnit.orRetirementHouseholdIncome;
            delete adult.alPension;
            delete adult.arPension;
            delete adult.msPension;
            delete adult.kyExemptPension;
            delete adult.laExemptPension;
            delete adult.okExemptPension;
            delete adult.azPension;
            delete adult.idPension;
            delete adult.idRailroadNet;
            delete adult.idRailroadDisabilityWages;
            delete adult.nmPension;
            delete adult.ksExemptPension;
            delete adult.neExemptPension;
            delete adult.ksPension;
            delete adult.nePension;
            delete adult.mnPension;
            delete adult.wiPension;
            return;
          }
          const parsed = Number(raw);
          if (!validNumber.test(raw) || !Number.isFinite(parsed) || !Number.isSafeInteger(Math.round(parsed))) {
            throw new FieldError(
              pensionId,
              `Enter earner ${n} annual qualifying pension (usd) as a nonnegative number, or clear the field for its default.`,
            );
          }
          const rounded = Math.round(parsed);
          if (adult.ohRetirementIncome !== undefined && rounded < adult.ohRetirementIncome) {
            throw new FieldError(
              pensionId,
              `Earner ${n} annual qualifying pension must be at least Ohio retirement credit income (${adult.ohRetirementIncome}). Clear the field to reset both.`,
            );
          }
          if (rounded < Math.max(adult.kyExemptPension ?? 0, adult.laExemptPension ?? 0, adult.okExemptPension ?? 0))
            throw new FieldError(
              pensionId,
              "Include all state-exempt payments in the taxable pension or clear the pension to reset them.",
            );
          if (rounded < (adult.idRailroadDisabilityWages ?? 0))
            throw new FieldError(
              pensionId,
              "Include the railroad disability amount in the taxable pension or clear both.",
            );
          if (rounded < (adult.hiExemptPension ?? 0))
            throw new FieldError(pensionId, "Reduce the Hawaii exemption first or clear the pension to reset both.");
          if (rounded < (adult.dcGovernmentSurvivorBenefits ?? 0))
            throw new FieldError(
              pensionId,
              "The pension must cover DC survivor benefits. Reduce the survivor amount first or clear the pension to reset both.",
            );
          // A class describes the whole payment, including any SC military portion.
          // Read the live amount because a field can be reused across successive edits.
          if (rounded !== (adult.annualQualifyingPension ?? 0)) {
            delete adult.njTaxablePension;
            delete adult.njGrossPension;
          }
          if (!rounded || rounded !== adult.annualQualifyingPension) {
            if (rounded && s.seniorResidence) adult.inPension = "unclassified";
            else delete adult.inPension;
            delete adult.mixedPensions;
            delete adult.miPension;
            delete adult.ohLumpSum;
            delete adult.ksPension;
            delete adult.nePension;
            delete adult.ksExemptPension;
            delete adult.neExemptPension;
            clearSouthAtlanticPension(adult);
            delete adult.nyExemptPension;
            delete adult.nyIneligiblePension;
            delete adult.nyDisabilityPay;
            delete adult.nyDisabilityLine5;
            delete adult.nyDisabilityOverlap;
            delete adult.paTaxablePension;
            delete adult.paLocalTaxablePension;
            delete adult.disabilityLine1h;
            delete adult.disabilityPayrollExempt;
            delete adult.ctPension;
            delete adult.riPension;
            delete adult.nyPension;
            delete adult.paPension;
            delete adult.nyAfterBirthday;
            if (s.seniorResidence && rounded) {
              adult.vaPension = "unclassified";
              adult.wvPension = "unclassified";
              adult.dePension = "unclassified";
              adult.mdPension = "unclassified";
              adult.njTaxablePension = "unclassified";
              adult.ctPension = "unclassified";
              adult.riPension = "unclassified";
              adult.nyPension = "unclassified";
              adult.paPension = "unclassified";
              adult.gaPension = "unclassified";
              adult.ncPension = "unclassified";
              adult.scPension = "unclassified";
            }
          }
          adult.annualQualifyingPension = rounded;
        },
      });
      if (pension && indiana) {
        const parts =
          s.seniorResidence && adult.inPension === "unclassified" && !adult.mixedPensions?.includes("US-IN")
            ? undefined
            : adult.inPension;
        choice(
          "inPension-" + n,
          "Earner " + n + " Indiana pension",
          parts === undefined
            ? undefined
            : parts === "unclassified" || Object.keys(parts).length
              ? "parts"
              : "ordinary",
          parts === undefined && assumedSeniorResidence(s, "US-IN") ? "Ordinary private pension" : "Unconfirmed",
          [
            ["ordinary", "Ordinary taxable pension"],
            ["parts", "Enter special portions"],
          ],
          v => {
            if (adult.annualQualifyingPension !== pension) return;
            markMixed(adult, "US-IN", v === "parts");
            if (v === "ordinary") adult.inPension = {};
            else if (v === "parts" || s.seniorResidence) adult.inPension = "unclassified";
            else delete adult.inPension;
          },
          "Select ordinary for a private or state pension with no eligible deductions. For mixed income, enter each special portion once. The remainder stays taxable.",
          true,
        );
        if (parts && (parts === "unclassified" || Object.keys(parts).length))
          for (const [key, label, hint] of [
            ["military", "military retirement", "Include taxable military retirement and survivor benefits."],
            [
              "railroad",
              "taxable railroad pension",
              "Enter Railroad Retirement Board payments on federal line 5b. Report equivalent benefits separately.",
            ],
            [
              "railroadExtra",
              "other railroad receipts",
              "For the civil service offset enter additional untaxed railroad pension receipts, excluding separately reported equivalent benefits.",
            ],
            [
              "civil",
              "federal civil service",
              "Enter your own taxable federal annuity before age, benefit and dollar limits.",
            ],
            [
              "survivor",
              "surviving spouse annuity",
              "Enter the taxable federal civil service survivor annuity separately, at any age.",
            ],
            [
              "disability",
              "disability retirement",
              "For certified permanent and total disability enter IT-2440 line 1 less line 3 after the weekly limit. Include the full payment in the pension total and report federal line 1h separately.",
            ],
          ] as const)
            numeric(
              "inPension-" + key + "-" + n,
              "Earner " + n + " Indiana " + label + " (USD)",
              "money",
              parts === "unclassified" ? undefined : parts[key],
              undefined,
              v => {
                if (adult.annualQualifyingPension !== pension || !adult.inPension) return;
                if (adult.inPension !== "unclassified" && !Object.keys(adult.inPension).length) return;
                const next = adult.inPension === "unclassified" ? {} : { ...adult.inPension };
                setOptional(next, key, v);
                adult.inPension = Object.keys(next).length ? next : "unclassified";
              },
              hint,
            );
      }
      if (pension && (s.home === "US-HI" || view.destination === "US-HI" || adult.hiExemptPension !== undefined))
        numeric(
          `hiExemptPension-${n}`,
          `Earner ${n} Hawaii exempt pension (USD)`,
          "money",
          adult.hiExemptPension,
          undefined,
          value => {
            if (!adult.annualQualifyingPension) return;
            if ((value ?? 0) > adult.annualQualifyingPension)
              throw new Error("The exemption cannot exceed this earner’s pension.");
            setOptional(adult, "hiExemptPension", value);
          },
          "Enter the exempt part of the federally taxable pension on Hawaii N-11 line 13. Include qualifying public, military, railroad and employer-funded payments. Use Schedule J for mixed plans and rollovers. Enter zero for employee-funded IRA or 401(k) payments. Launch examples assume full employer funding. Immaterial unknowns stay taxable.",
        );
      if (
        pension &&
        (s.home === "US-DC" || view.destination === "US-DC" || adult.dcGovernmentSurvivorBenefits !== undefined)
      ) {
        numeric(
          `dcSurvivor-${n}`,
          `Earner ${n} DC or federal government survivor benefits (USD)`,
          "money",
          adult.dcGovernmentSurvivorBenefits,
          undefined,
          value => {
            if (!adult.annualQualifyingPension) return;
            if ((value ?? 0) > adult.annualQualifyingPension)
              throw new Error("Survivor benefits cannot exceed this earner’s pension.");
            setOptional(adult, "dcGovernmentSurvivorBenefits", value);
          },
          "Enter the portion of this pension paid to an annuitant’s survivor by DC or the federal government. Exclude Social Security. Enter zero for a fully taxable ordinary pension. Leave unclassified for other special pensions.",
        );
      }
      if (showsState(s.home, view, "US-ID") && (!pension || adult.idPension === "railroad"))
        numeric(
          `idRailroadNet-${n}`,
          `Earner ${n} Idaho railroad distribution (USD)`,
          "money",
          adult.idRailroadNet,
          undefined,
          v => setOptional(adult, "idRailroadNet", v),
          "Form 39R line 8b uses RRB-1099-R Box 7 minus repayments in Box 8. Enter the taxable portion as a railroad pension. Exclude RRB-1099 Box 5.",
        );
      if (showsState(s.home, view, "US-ID") && adult.idPension === "railroad" && pension)
        numeric(
          `idRailroadDisabilityWages-${n}`,
          `Earner ${n} Idaho railroad disability on Form 1040 line 1h (USD)`,
          "money",
          adult.idRailroadDisabilityWages,
          undefined,
          v => {
            if (v !== undefined && v > pension)
              throw new FieldError(
                `idRailroadDisabilityWages-${n}`,
                "Include this amount in the taxable railroad pension first.",
              );
            setOptional(adult, "idRailroadDisabilityWages", v);
          },
          "Enter the part of the taxable railroad pension reported as disability wages, or zero if none. Include it in annual qualifying pension only once. Leave it out of employment wages and the separate Box 7 minus Box 8 amount.",
        );
      if (showsState(s.home, view, "US-VA")) {
        numeric(
          `vaDisabilityIncome-${n}`,
          `Earner ${n} Virginia disability pay (USD)`,
          "money",
          adult.vaDisabilityIncome,
          undefined,
          v => setOptional(adult, "vaDisabilityIncome", v),
          "Enter qualifying permanent and total disability pay before mandatory retirement already included in taxable wages or ordinary payments in lieu of wages. Exclude Social Security and other exempt benefits. Enter zero if none. Launch examples assume zero.",
        );
        numeric(
          `vaFuneralPremium-${n}`,
          `Earner ${n} Virginia prepaid funeral insurance (USD)`,
          "money",
          adult.vaFuneralPremium,
          undefined,
          v => setOptional(adult, "vaFuneralPremium", v),
          "Enter annual premiums paid for a prepaid funeral insurance policy covering this earner. Exclude reimbursements and amounts already deducted or credited elsewhere. Leave blank for none. Enter health premiums separately.",
        );
      }
      if (s.home === "US-WV" || view.destination === "US-WV") {
        choice(
          `wvDisabled-${n}`,
          `Earner ${n} West Virginia disability`,
          adult.wvDisabled?.toString(),
          s.seniorResidence ? "No" : "Unconfirmed",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "wvDisabled", v ? v === "true" : undefined),
          "Select Yes for certified permanent and total disability on Schedule M. The illustrative home assumes certification by the prior assessment. Legal blindness alone does not qualify.",
          true,
        );
        if (s.filingUnit.adults.length === 1)
          choice(
            `wvSurvivor-${n}`,
            "West Virginia surviving spouse",
            adult.wvSurvivor,
            s.seniorResidence ? "None" : "Unconfirmed",
            [
              ["none", "None"],
              ["first-qualified", "First year, eligible decedent"],
              ["first", "First year, other decedent"],
              ["second", "Second year"],
            ],
            v => setOptional(adult, "wvSurvivor", (v as typeof adult.wvSurvivor) || undefined),
            "Count tax years after death while unmarried. For the first year, the decedent must have met the Schedule M senior age or permanent and total disability test before death.",
            true,
          );
      }
      if (s.home === "US-DE" || view.destination === "US-DE")
        choice(
          `deDisabled-${n}`,
          `Earner ${n} Delaware disability`,
          adult.deDisabled?.toString(),
          "Unconfirmed",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "deDisabled", v ? v === "true" : undefined),
          "Select Yes for total and permanent disability on PIT-RES line 11. Legal blindness alone does not establish eligibility.",
          true,
        );
      if (
        (s.home === "US-GA" || view.destination === "US-GA") &&
        (pension || adult.grossAnnualWages || adult.legallyBlind || adult.gaRetirementDisability !== undefined)
      )
        choice(
          `gaRetirementDisability-${n}`,
          `Earner ${n} Georgia retirement disability`,
          adult.gaRetirementDisability?.toString(),
          "Unconfirmed",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "gaRetirementDisability", v ? v === "true" : undefined),
          "Select Yes for a medically established permanent and total disability preventing gainful employment. Legal blindness alone does not establish eligibility.",
          true,
        );
      if (s.home === "US-NJ" || view.destination === "US-NJ" || adult.njTaxablePension !== undefined) {
        numeric(
          `njGrossPension-${n}`,
          `Earner ${n} NJ gross distribution (USD)`,
          "money",
          adult.njGrossPension,
          undefined,
          v => {
            if (adult.annualQualifyingPension !== pension) return;
            setOptional(adult, "njGrossPension", v);
          },
          "Enter the gross distribution if NJ line 20a is unknown. Federal taxable pay alone does not bound NJ income.",
        );
        numeric(
          `njTaxablePension-${n}`,
          `Earner ${n} NJ taxable pension (USD)`,
          "money",
          adult.njTaxablePension === "unclassified" ? undefined : adult.njTaxablePension,
          undefined,
          v => {
            if (adult.annualQualifyingPension !== pension) return;
            if (v === undefined && s.seniorResidence && (pension || adult.njGrossPension))
              adult.njTaxablePension = "unclassified";
            else setOptional(adult, "njTaxablePension", v);
          },
          "Enter NJ-1040 line 20a before retirement exclusions, after recovering NJ basis. Exclude military and railroad pensions. Enter zero for fully exempt payments. Launch examples assume an ordinary private pension.",
        );
      }
      if (pension) {
        for (const [state, key, description] of [
          [
            "US-KY",
            "kyExemptPension",
            "Schedule P line 1(c), Tier 2 railroad and federal or Kentucky government benefits for pre-1998 service.",
          ],
          [
            "US-LA",
            "laExemptPension",
            "Schedule E exempt federal, military, railroad and eligible Louisiana public retirement.",
          ],
          [
            "US-OK",
            "okExemptPension",
            "Schedule 511-A military, railroad and CSRS in lieu of Social Security. Include the qualifying FERS Annuity Supplement and any qualifying CSRS component on A3. Leave the regular FERS annuity and Oklahoma government benefits in the ordinary portion.",
          ],
        ] as const) {
          if (!showsState(s.home, view, state) && adult[key] === undefined) continue;
          const id = `${key}-${n}`;
          numeric(
            id,
            `Earner ${n} ${state.slice(3)} fully exempt pension (USD)`,
            "money",
            adult[key],
            undefined,
            v => {
              if (v !== undefined && v > (adult.annualQualifyingPension ?? 0))
                throw new FieldError(id, "Include this amount in the taxable pension first.");
              setOptional(adult, key, v);
            },
            description +
              " Enter the fully exempt portion, or zero for an ordinary pension. The state limit applies separately to the remainder. Launch examples assume zero.",
          );
        }
        for (const [state, key] of [
          ["US-CT", "ctPension"],
          ["US-RI", "riPension"],
          ["US-NY", "nyPension"],
          ["US-PA", "paPension"],
          ["US-ME", "mePension"],
          ["US-MA", "maPension"],
          ["US-VT", "vtPension"],
          ["US-VA", "vaPension"],
          ["US-WV", "wvPension"],
          ["US-DE", "dePension"],
          ["US-MD", "mdPension"],
          ["US-GA", "gaPension"],
          ["US-NC", "ncPension"],
          ["US-SC", "scPension"],
          ["US-CA", "caPension"],
          ["US-OR", "orPension"],
          ["US-AL", "alPension"],
          ["US-AR", "arPension"],
          ["US-MS", "msPension"],
          ["US-AZ", "azPension"],
          ["US-ID", "idPension"],
          ["US-NM", "nmPension"],
          ["US-KS", "ksPension"],
          ["US-NE", "nePension"],
          ["US-MN", "mnPension"],
          ["US-WI", "wiPension"],
        ] as const) {
          if (!showsState(s.home, view, state) && !adult[key]) continue;
          const portion = key === "ksPension" ? "ksExemptPension" : key === "nePension" ? "neExemptPension" : undefined;
          const regional =
            key === "vaPension" ||
            key === "wvPension" ||
            key === "dePension" ||
            key === "mdPension" ||
            key === "ctPension" ||
            key === "riPension" ||
            key === "nyPension" ||
            key === "paPension" ||
            key === "gaPension" ||
            key === "ncPension" ||
            key === "scPension";
          const ordinary =
            state === "US-NY"
              ? "Private, disability or mixed pensions"
              : state === "US-PA"
                ? "Eligible plan or mixed pensions"
                : state === "US-DE"
                  ? "Eligible ordinary retirement income"
                  : state === "US-MD"
                    ? "Qualified employee plan"
                    : state === "US-MS"
                      ? "Exempt retirement payment"
                      : state === "US-AR"
                        ? "Eligible pension or IRA"
                        : state === "US-ME"
                          ? "Eligible ordinary pension"
                          : state === "US-SC"
                            ? "Own ordinary or mixed military and ordinary plans"
                            : "Ordinary taxable pension";
          const options: [string, string][] = [["ordinary", ordinary]];
          if (state !== "US-MS") {
            options.push(["railroad", regional ? "Railroad Retirement Act pension" : "Railroad pension"]);
            if (state === "US-OR") options.push(["federal", "Eligible federal or military pension"]);
            else
              options.push([
                "military",
                state === "US-ID" ? "Military, ordinary age test" : "Eligible military retirement",
              ]);
          }
          if (state === "US-NY")
            options.push(
              ["exempt", "Exempt NY or federal government pension"],
              ["ineligible", "Ineligible for exclusion"],
            );
          if (state === "US-CT")
            options.push(
              ["ira", "Taxable non-Roth IRA"],
              ["teacher", "Connecticut Teachers’ Retirement System"],
              ["taxable", "Ineligible or Roth distribution"],
            );
          if (state === "US-RI") options.push(["ira", "IRA or other ineligible payment"]);
          if (state === "US-PA") options.push(["taxable", "Fully taxable after PA cost recovery"]);
          if (state === "US-CA") options.push(["survivor", "Defense Survivor Benefit Plan"]);
          if (state === "US-AR") options.push(["taxable", "Taxable early distribution"]);
          if (state === "US-MS") options.push(["taxable", "Taxable distribution or deferred compensation"]);
          if (state === "US-AL") options.push(["defined-benefit", "Exempt defined benefit plan"]);
          if (state === "US-ME") options.push(["ineligible", "Ineligible pension or early distribution"]);
          if (state === "US-MA")
            options.push(
              ["exempt", "Exempt US or Massachusetts government pension"],
              ["reciprocal", "Reciprocal out-of-state public pension"],
            );
          if (state === "US-VT")
            options.push(
              ["csrs", "Civil Service Retirement System"],
              ["other", "Other qualifying public plan outside Social Security"],
            );
          if (state === "US-DE") options.push(["ineligible", "Ineligible distribution or domicile"]);
          if (state === "US-MD")
            options.push(
              ["ineligible", "IRA or ineligible plan"],
              ["public-safety", "Eligible public safety employee"],
              ["ranger", "Eligible retired ranger"],
            );
          if (state === "US-VA") options.push(["exempt", "Fully exempt retirement payment"]);
          if (state === "US-WV")
            options.push(
              ["public", "Eligible federal, WV teacher or PERS plan"],
              ["public-safety", "Exempt police or fire plan"],
            );
          if (regional)
            options.push([
              "unclassified",
              state === "US-NY" || state === "US-PA" ? "Unclassified" : "Unclassified or mixed",
            ]);
          if (state === "US-GA") options.push(["veteran-survivor", "Deceased veteran’s survivor benefit"]);
          if (state === "US-NC") options.push(["bailey", "Bailey settlement benefit"]);
          if (state === "US-SC")
            options.push(
              ["exempt", "Exempt disability, inactive Guard or Reserve, or military survivor"],
              ["survivor", "Surviving spouse, deceased would be under 65"],
              ["survivor-senior", "Surviving spouse, deceased would be 65 or older"],
            );
          if (state === "US-MN")
            options.push(["public", "M1QPEN eligible public plan without Social Security coverage"]);
          if (state === "US-KS") options.push(["public", "Exempt Kansas or federal plan (Schedule S A14)"]);
          if (state === "US-NE") options.push(["public", "Federal Civil Service Retirement System (CSRS)"]);
          if (state === "US-WI") options.push(["public", "Exempt pre-1964 Wisconsin or federal plan"]);
          if (state === "US-AZ") options.push(["public", "Eligible federal or Arizona public pension"]);
          if (state === "US-ID")
            options.push(
              ["public", "Eligible public plan"],
              ["public-disabled", "Eligible public plan, disabled"],
              ["military-qualified", "Military, disabled or meets employment test"],
            );
          choice(
            `${key}-${n}`,
            `Earner ${n} ${state.slice(3)} pension type`,
            s.seniorResidence && adult[key] === "unclassified" && !adult.mixedPensions?.includes(state)
              ? undefined
              : adult[key],
            assumedSeniorResidence(s, state)?.ordinaryPrivatePension ? ordinary : "Unclassified",
            options,
            v => {
              // Pending fields were bound before applying this batch's amount edit.
              if ((regional || portion) && adult.annualQualifyingPension !== pension) return;
              if (v && portion) delete adult[portion];
              if (key === "paPension" && v !== adult.paPension) {
                delete adult.paTaxablePension;
                delete adult.paLocalTaxablePension;
              }
              if (key === "nyPension" && v !== adult.nyPension) {
                delete adult.nyAfterBirthday;
                delete adult.nyExemptPension;
                delete adult.nyIneligiblePension;
                delete adult.nyDisabilityPay;
                delete adult.nyDisabilityLine5;
                delete adult.nyDisabilityOverlap;
              }
              if (key === "scPension" && v !== "ordinary") delete adult.scMilitaryPortion;
              if (key === "orPension" && v !== "federal") {
                delete adult.orPriorService;
                delete adult.orTotalService;
              }
              if (key === "idPension" && v !== "railroad") {
                delete adult.idRailroadNet;
                delete adult.idRailroadDisabilityWages;
              }
              if (regional) markMixed(adult, state, v === "unclassified");
              if (!v && regional && s.seniorResidence) adult[key] = "unclassified";
              else if (!v) delete adult[key];
              else if (options.some(([id]) => id === v)) Object.assign(adult, { [key]: v });
            },
            (state === "US-NY" || state === "US-PA"
              ? "For a mix, choose the mixed option and enter the portions below. Changing the total clears those amounts."
              : portion
                ? "For mixed payments leave the type blank and enter the exempt portion. Changing the pension amount clears this classification."
                : state === "US-SC"
                  ? "For mixed ordinary and military plans, also enter the military portion. Leave other combinations unclassified."
                  : "Classify the entire pension for this state. Leave mixed payments unclassified.") +
              (state === "US-DE"
                ? " Ordinary covers employer pensions and age-eligible qualified distributions. For age 60 or older, confirm three years of Delaware domicile for an eligible choice, including military. Otherwise choose ineligible."
                : state === "US-MD"
                  ? " Use an eligible employee plan for Worksheet 13A, excluding IRAs. Military includes qualifying survivor benefits. Public safety and ranger choices require qualifying service."
                  : "") +
              (state === "US-VA"
                ? " Military includes qualifying survivor benefits. Use exempt only for a fully exempt payment such as Medal of Honor military retirement."
                : "") +
              (state === "US-NC"
                ? " Bailey covers qualifying vested government plans as of August 12, 1989. Military requires 20 years of service or Chapter 61 medical retirement, including eligible survivor plans. Select only one exclusion."
                : state === "US-SC"
                  ? " Ordinary and military are your own qualified plans. Use exempt for a fully excluded payment. A survivor choice covers one deceased spouse."
                  : "") +
              (state === "US-MA"
                ? " Choose reciprocal for a qualifying out-of-state public pension deducted on Schedule Y. Exempt covers contributory US and Massachusetts plans."
                : state === "US-ME"
                  ? " Ordinary pensions require a primary recipient or surviving spouse. Eligible military includes uniformed services."
                  : state === "US-VT"
                    ? " Other public plans require contributions on government earnings outside Social Security."
                    : "") +
              (state === "US-AL"
                ? " Ordinary includes defined contribution payments. Choose exempt for a qualifying defined benefit plan."
                : "") +
              (state === "US-AR"
                ? " Ordinary means eligible employment pensions or qualifying IRA distributions."
                : "") +
              (state === "US-AR" || state === "US-MS"
                ? " Select taxable for early IRA payments that do not qualify for the state exemption, even if the federal penalty was waived."
                : "") +
              (state === "US-MS"
                ? " Select taxable for deferred compensation if you did not qualify for other retirement income when paid."
                : "") +
              (state === "US-ID"
                ? " Eligible plans include qualifying CSRS, FSRDS, Idaho firefighter and city police benefits. FERS is ordinary. Military employment must itself require a federal return."
                : ""),
            true,
          );
          if (portion && !adult[key])
            numeric(
              `${portion}-${n}`,
              `Earner ${n} ${state.slice(3)} exempt pension portion (USD)`,
              "money",
              adult[portion],
              undefined,
              v => {
                if (adult[key] || adult.annualQualifyingPension !== pension) return;
                if (v !== undefined && v > pension) throw new Error("The exempt portion cannot exceed the pension.");
                setOptional(adult, portion, v);
              },
              "Enter the total of eligible military, railroad and exempt public pension payments included in the taxable pension above. Leave blank if unknown.",
            );
        }
      }
      if (pension) {
        for (const [key, label, hint] of [
          [
            "nyExemptPension",
            "NY fully exempt portion",
            "Include exempt NY and federal government, military and railroad pensions. The remaining eligible private payments share this earner’s cap.",
          ],
          [
            "nyIneligiblePension",
            "NY portion ineligible for line 29",
            "Enter payments outside the private pension exclusion, excluding the fully exempt portion.",
          ],
          [
            "nyDisabilityPay",
            "NY disability pay, IT-221 line 1",
            "Include taxable employer disability pay in your total pension. Enter each spouse’s line 1 for proration. Blank uses the entire nonexempt pension.",
          ],
          [
            "nyDisabilityLine5",
            "NY excludable disability pay, IT-221 line 5",
            "Enter the sum of IT-221 lines 2 through 4 before the income limit. Enter zero if ineligible. Permanent total disability at retirement and the employer retirement age test apply.",
          ],
          [
            "disabilityLine1h",
            "Federal disability pay on Form 1040 line 1h",
            "Enter taxable employer disability retirement through minimum retirement age, or zero after that age. Include it in the pension total only once, outside payroll wages.",
          ],
          [
            "nyDisabilityOverlap",
            "NY disability exclusion also eligible for line 29",
            "Enter the part of this earner’s IT-221 line 11 already in qualifying line 29 payments before the cap. Enter zero for separate payments.",
          ],
          [
            "paLocalTaxablePension",
            "PA locally taxable retirement pay",
            "Enter the part of PA taxable compensation subject to local income tax. Act 32 generally uses PA compensation. Exclude qualifying periodic retirement payments in Philadelphia. Enter zero if fully excluded.",
          ],
          [
            "paTaxablePension",
            "PA taxable portion",
            "Enter taxable compensation after cost recovery, including taxable deferred compensation. The balance is exempt. Enter the local amount separately.",
          ],
        ] as const) {
          const active = () => {
            if (key === "paLocalTaxablePension") return adult.paPension === "taxable" || !!adult.paTaxablePension;
            if (key === "paTaxablePension") return adult.paPension === "ordinary";
            if (key === "disabilityLine1h")
              return (
                (adult.inPension && adult.inPension !== "unclassified" && !!adult.inPension.disability) ||
                adult.nyPension === "ordinary" ||
                adult.nyPension === "ineligible" ||
                adult.disabilityLine1h !== undefined
              );
            if (key === "nyDisabilityOverlap") return adult.nyPension === "ordinary" && !!adult.nyDisabilityLine5;
            return (
              adult.nyPension === "ordinary" || (key.startsWith("nyDisability") && adult.nyPension === "ineligible")
            );
          };
          if (!active()) continue;
          numeric(
            key + "-" + n,
            "Earner " + n + " " + label + " (USD)",
            "money",
            adult[key],
            undefined,
            v => {
              if (!active() || adult.annualQualifyingPension !== pension) return;
              if (v !== undefined && v > pension) throw new Error("The portion cannot exceed the pension.");
              if (key === "paTaxablePension" && v !== adult[key]) delete adult.paLocalTaxablePension;
              if (key === "disabilityLine1h" && v !== adult[key]) delete adult.disabilityPayrollExempt;
              if ((key === "nyDisabilityPay" || key === "nyDisabilityLine5") && v !== adult[key])
                delete adult.nyDisabilityOverlap;
              setOptional(adult, key, v);
            },
            hint,
          );
        }
        if (adult.disabilityLine1h)
          choice(
            `disabilityPayrollExempt-${n}`,
            `Earner ${n} disability pay exempt from payroll taxes`,
            adult.disabilityPayrollExempt?.toString(),
            "Unconfirmed",
            [
              ["true", "Yes"],
              ["false", "No"],
            ],
            v => {
              if (adult.disabilityLine1h)
                setOptional(adult, "disabilityPayrollExempt", v === "" ? undefined : v === "true");
            },
            "Confirm the payroll exclusion, for example when all payments were after six full calendar months following the last month worked.",
            true,
          );
      }
      if (pension && adult.nyPension === "ordinary")
        numeric(
          `nyAfterBirthday-${n}`,
          `Earner ${n} NY payments after qualifying age (USD)`,
          "money",
          adult.nyAfterBirthday,
          undefined,
          v => {
            if (adult.annualQualifyingPension !== pension || adult.nyPension !== "ordinary") return;
            if (v !== undefined && v > pension) throw new Error("Include these payments in the annual pension.");
            setOptional(adult, "nyAfterBirthday", v);
          },
          "If you reached age 59½ during the year, enter only qualifying private payments after that birthday. Include overlap with IT-221 and identify it separately. Enter zero if you reached it later. Leave blank for a full year above the qualifying age.",
        );
      if (pension && adult.scPension === "ordinary")
        numeric(
          `scMilitaryPortion-${n}`,
          `Earner ${n} South Carolina military portion (USD)`,
          "money",
          adult.scMilitaryPortion,
          undefined,
          v => {
            if (adult.annualQualifyingPension !== pension || adult.scPension !== "ordinary") return;
            if (v !== undefined && v > pension) throw new Error("Include the military portion in the pension total.");
            setOptional(adult, "scMilitaryPortion", v);
          },
          "Enter your own qualified military retirement included in the total. Leave blank for an entirely ordinary pension.",
        );
      if (pension && adult.orPension === "federal" && (s.home === "US-OR" || view.destination === "US-OR")) {
        for (const key of ["orPriorService", "orTotalService"] as const)
          numeric(
            `${key}-${n}`,
            `Earner ${n} Oregon ${key === "orPriorService" ? "service before October 1991" : "total federal service"}`,
            "money",
            adult[key],
            undefined,
            v => {
              if (key === "orTotalService" && v === 0)
                throw new FieldError(`${key}-${n}`, "Total service must be positive.");
              setOptional(adult, key, v);
            },
            "Use whole months or retirement points on both OR-17 lines. Include full months as counted on the federal pension worksheet. Enter zero for no prior service.",
          );
      }
      if (michigan && !adult.legallyBlind)
        choice(
          `miSpecialExemption-${n}`,
          `Earner ${n} Michigan disability exemption`,
          adult.miSpecialExemption?.toString(),
          "No",
          [
            ["true", "Yes"],
            ["false", "No"],
          ],
          v => setOptional(adult, "miSpecialExemption", v ? v === "true" : undefined),
          "Confirm line 9b eligibility for deafness, paralysis or total permanent disability including its age cutoff. Legal blindness already qualifies.",
          true,
        );
      if (ohio && pension) {
        numeric(
          `ohRetirementIncome-${n}`,
          `Earner ${n} Ohio retirement credit income (USD)`,
          "money",
          adult.ohRetirementIncome,
          undefined,
          v => {
            if (v !== undefined && v > pension)
              throw new FieldError(`ohRetirementIncome-${n}`, "Include the retirement amount in the pension total.");
            setOptional(adult, "ohRetirementIncome", v);
          },
          "Enter the amount received on retirement, including zero, for a fully taxable private pension. Senior examples assume the whole amount qualifies. On personal senior returns a blank uses that assumption only within the annual tax tolerance.",
        );
        choice(
          `ohLumpSum-${n}`,
          `Earner ${n} Ohio total distribution election`,
          adult.ohLumpSum,
          "Annual credits",
          [
            ["retirement", "Line 3 retirement"],
            ["distribution", "Line 5 distribution"],
            ["both", "Both"],
          ],
          v => setOptional(adult, "ohLumpSum", v ? (v as typeof adult.ohLumpSum) : undefined),
          "Only for a qualified total distribution included in taxable pension income. Line 3 requires retirement and line 5 requires age 65. Each replaces its annual award. After a prior retirement election select line 3 only for a qualifying second election under R.C. 5747.055(E).",
          true,
        );
      }
      if (michigan && pension) {
        choice(
          `miPension-${n}`,
          `Earner ${n} Michigan state pension`,
          adult.miPension,
          assumedSeniorResidence(s, "US-MI") ? "Ordinary" : "Unclassified",
          [
            ["ordinary", "Qualified private plan"],
            ["public", "Michigan or federal public plan"],
            ["safety", "Eligible public safety plan"],
            ["uncovered", "Qualifying government pension outside Social Security"],
            ["exempt", "Military, Michigan Guard or railroad"],
            ["taxable", "Ineligible distribution"],
          ],
          v => setOptional(adult, "miPension", v ? (v as typeof adult.miPension) : undefined),
          "Select the classification of the whole payment. City treatment is separate. Select the uncovered government tier only for a qualifying plan under MCL 206.30(9)(c), including the retirement date test for the youngest tier.",
          true,
        );
        choice(
          `miCityQualifiedPension-${n}`,
          `Earner ${n} Michigan city pension classification`,
          adult.miCityQualifiedPension ? "qualified" : undefined,
          "Unclassified",
          [["qualified", "Ordinary employer retirement benefit"]],
          v => setOptional(adult, "miCityQualifiedPension", v === "qualified" ? true : undefined),
          "Choose this if the pension is paid on retirement under the employer's plan. Separately entered survivor payments keep their own classification. Leave an IRA or other uncertain distribution unclassified.",
          true,
        );
      }
      if (
        (pension || adult.ndPensionExclusions) &&
        (s.home === "US-ND" || view.destination === "US-ND" || adult.ndPensionExclusions)
      )
        fields.push(...ndPensionFields(adult, n));
      const ss = adult.socialSecurityBenefits ?? adult.unfiledSocialSecurity;
      const filed = adult.socialSecurityBenefits;
      const [grossId, taxableId, nontaxableId] = socialSecurityIds(n);
      fields.push(
        {
          id: grossId,
          label: `Earner ${n} gross Social Security benefits (USD)`,
          entered: ss !== undefined,
          entry: ss === undefined ? "" : formatCents(ss.gross),
          effective: ss === undefined ? "0" : formatCents(ss.gross),
          hint: "This recipient's own annual gross Social Security benefits from SSA-1099 before Medicare premiums and repayments, including workers' compensation offsets. Leave the split blank to use the federal worksheet.",
          clearGroup: socialSecurityIds(n),
          clearLabel: `Clear earner ${n} social security benefits`,
          set(raw) {
            applySocialSecurity(adult, n, new Map([[grossId, raw]]));
          },
        },
        {
          id: taxableId,
          label: `Earner ${n} taxable Social Security benefits (USD)`,
          entered: filed !== undefined,
          entry: filed ? formatCents(filed.taxable) : "",
          effective: filed ? formatCents(filed.taxable) : ss ? "Federal worksheet" : "0",
          hint: "This recipient's share of federally taxable Social Security benefits from Form 1040 line 6b (IRS Social Security Benefits Worksheet). On a joint return, split the joint line 6b total between spouses so both shares add up to line 6b—do not enter the joint total twice. Leave blank for the federal worksheet.",
          clearGroup: socialSecurityIds(n),
          hideClear: true,
          set(raw) {
            applySocialSecurity(adult, n, new Map([[taxableId, raw]]));
          },
        },
        {
          id: nontaxableId,
          label: `Earner ${n} nontaxable Social Security benefits (USD)`,
          entered: ss?.nontaxable !== undefined,
          entry: ss?.nontaxable === undefined ? "" : formatCents(ss.nontaxable),
          effective: ss?.nontaxable !== undefined ? formatCents(ss.nontaxable) : ss ? "Not entered" : "0",
          hint: "Enter SSA-1099 Box 5 minus this recipient's taxable share. If Box 5 is negative, enter the signed amount here and zero taxable benefits. Joint returns combine both statements for Schedule R line 13a and the IRS sales tax table. For railroad repayments, you can override Annual taxable spending under Household. A blank assumes no repayments, so nontaxable benefits equal gross minus taxable benefits.",
          set(raw) {
            applySocialSecurity(adult, n, new Map([[nontaxableId, raw]]));
          },
        },
      );
    }
  }
  return disclosedFields();
}

export function applyTopicPending(
  topic: Topic,
  s: UsScenario,
  view: TopicView,
  pending: ReadonlyMap<string, string>,
  defaultTenure = false,
  limits?: FederalTopicLimits,
  meCare?: TopicEstimate["meCare"],
  nhDp8?: TopicEstimate["nhDp8"],
  membership?: OregonMembership,
) {
  if (s.homeOverrides && !pending.has("annualPropertyBill")) convertedBill.delete(s.homeOverrides);
  const questions = () => fieldsFor(topic, s, view, undefined, defaultTenure, undefined, meCare, nhDp8, membership);
  let fields = questions();
  // Finish the bill before applying fresh adjustments in the same edit, regardless of their display order.
  if (topic === "Home" && pending.size > 1) {
    // Removing an existing bill also discards earlier unfinished text for that bill, even if invalid.
    const ids = [...pending.keys()];
    for (const { state, key } of qualifyingPayments) {
      if (!pending.has(key) || propertyBill(s, state) === undefined) continue;
      const bill = paymentBill(key, s.home);
      if (bill && pending.get(bill) === "" && ids.indexOf(bill) > ids.indexOf(key))
        fields = fields.filter(f => f.id !== key);
    }
    const order = ({ id }: TopicField) => {
      if (id === "tenure") return 0;
      // A Kansas net/gross correction may include both the presentation and the corresponding bill.
      if (id === "relief" && s.home === "US-KS") return 1;
      return id.endsWith("PropertyBill") ? 2 : 3;
    };
    fields.sort((a, b) => order(a) - order(b));
  }
  const previousTenure = s.tenure;
  let remaining: Set<string> | undefined;
  if (topic === "Dependent care" && showsState(s.home, view, "US-NM")) applyPitCg(s, pending);
  const ssFieldIds = new Set<string>();
  if (topic === "Retirement") {
    let ssTouched = false;
    for (const [i, adult] of s.filingUnit.adults.entries()) {
      const n = i + 1;
      const ids = socialSecurityIds(n);
      for (const id of ids) {
        ssFieldIds.add(id);
        if (pending.has(id)) ssTouched = true;
      }
      applySocialSecurity(adult, n, pending);
    }
    if (ssTouched) validateCombinedSocialSecurity(s.filingUnit.adults, pending, limits?.socialSecurityMaxTaxableRate);
  }
  const apply = ({ id, set }: TopicField, text: string) => {
    try {
      set?.(text);
    } catch (error) {
      if (error instanceof FieldError) throw error;
      throw new FieldError(id, error instanceof Error ? error.message : "Check the household entries.");
    }
  };
  /** Linked boxes can limit each other, so a refused one is tried again once the others are in. */
  const again: [TopicField, string][] = [];
  for (const field of fields) {
    if (ssFieldIds.has(field.id)) continue;
    if (field.id.startsWith("annualQualifyingPension-") && pending.has(field.id)) {
      const n = Number(field.id.split("-")[1]);
      const adult = s.filingUnit.adults[n - 1];
      for (const key of ["kyExemptPension", "laExemptPension", "okExemptPension"] as const) {
        const updated = pending.get(`${key}-${n}`);
        if (updated !== undefined && Number(updated) <= Number(pending.get(field.id))) delete adult[key];
      }
      const next = pending.get(`dcSurvivor-${n}`);
      if (next !== undefined && Number(next) <= Number(pending.get(field.id)))
        delete s.filingUnit.adults[n - 1].dcGovernmentSurvivorBenefits;
    }
    const text = pending.get(field.id);
    if (text === undefined) continue;
    // Switching tenure can hide an owner field while its invalid entry is still pending.
    if (s.tenure !== previousTenure) {
      remaining ??= new Set(questions().map(f => f.id));
      if (!remaining.has(field.id)) continue;
    }
    if (
      s.tenure === "renter" &&
      (comparisonBills.some(({ key }) => key === field.id) ||
        ["qualifyingPropertyTaxPaid", "supplementalCityResident"].includes(field.id))
    )
      continue;
    if (
      s.tenure === "renter" &&
      !s.homeOverrides?.dcScheduleH?.priorDcOwnerMonths &&
      [
        "annualPropertyBill",
        "relief",
        "annualMortgageInterest",
        "dcDisabledOwner",
        "nhDp8Town",
        "nhDp8Assessment",
        "nhDp8Share",
      ].includes(field.id)
    )
      continue;
    if (s.tenure === "owner" && ["qualifyingRentPaid", "landlordPaidTaxOrPilt"].includes(field.id)) continue;
    if (
      [
        "relief",
        "njEmbeddedRelief",
        "ksPriorYearRefundAwarded",
        "ksRefundAdvance",
        "eligibleGeneralPropertyTax",
        "deductiblePropertyTaxPaid",
        "svrQualification",
      ].includes(field.id) &&
      s.homeOverrides?.annualPropertyBill === undefined
    )
      continue;
    try {
      apply(field, text);
    } catch {
      again.push([field, text]);
    }
  }
  for (const [field, text] of again) apply(field, text);
  if (
    topic === "Home" &&
    s.homeOverrides?.dcScheduleH &&
    Object.values(s.homeOverrides.dcScheduleH).every(v => v === undefined)
  )
    delete s.homeOverrides.dcScheduleH;
  if (
    topic === "Home" &&
    s.homeOverrides?.ksHomestead &&
    Object.values(s.homeOverrides.ksHomestead).every(v => v === undefined)
  )
    delete s.homeOverrides.ksHomestead;
  if (topic === "Home" && s.nhHomesteadRelief && Object.values(s.nhHomesteadRelief).every(v => v === undefined))
    delete s.nhHomesteadRelief;
  if (topic === "Home" && s.pa1000 && Object.values(s.pa1000).every(v => v === undefined)) delete s.pa1000;
  if (topic === "Retirement") {
    for (const [i, adult] of s.filingUnit.adults.entries()) {
      const excluded = adult.ndPensionExclusions;
      if (!excluded || decimalSum(...Object.values(excluded)) <= (adult.annualQualifyingPension ?? 0)) continue;
      const n = i + 1;
      const edited = [...pending.keys()].findLast(id => id.startsWith("ndPension-") && id.endsWith(`-${n}`));
      throw new FieldError(
        edited ?? `annualQualifyingPension-${n}`,
        `Earner ${n} ND exclusions cannot exceed this earner's taxable pension. Reduce the exclusions or increase the pension.`,
      );
    }
  }
}
