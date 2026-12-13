import { federallyClaimable } from "../../../../../contracts/household.ts";
import {
  applicableCareRate,
  careEarningsBounds,
  creditExpenseBounds,
  section21Expenses,
} from "../../../../federal/care.ts";
import type { Fields } from "../../../../federal/parameters.ts";
import { decimalSum } from "../../../../wage-arithmetic.ts";
import { roundProduct } from "../../../federal-deduction/rounding.ts";
import { hasForm2441Lines, maximumCareEarnings } from "../../form-2441-match.ts";
import { CoverageError, federalLines, group, number } from "../../shared.ts";
import type { CreditComponentDefinition, CreditEnvironment } from "../../types.ts";
import { arrayNumber, datumArray } from "./common.ts";

type Range = readonly [number, number];
const fixed = (n: number): Range => [n, n];
const issue = "https://github.com/yuorme/tax-visualizer/issues/669";

/** Convert a federal earnings interval to Schedule X lines 23–24 when the monthly W-2 split is absent. */
function filedStateEarnings(pay: number[], federal: Range, fedFloor: number, hiFloor: number): Range {
  const [low, high] = federal;
  const wages = Math.min(...pay);
  if (pay.length === 1 || high <= wages) return fixed(Math.min(wages, high));
  const difference = fedFloor - hiFloor;
  // During n months below the federal floor, the federal supplement is S and actual pay is n*f - S.
  // For fixed S the state supplement is smallest when spread evenly and largest when concentrated.
  const months = (annual: number, ceiling: number) =>
    Array.from({ length: 13 }, (_, n) => {
      const minimum = Math.max(0, low - annual, n * fedFloor - annual);
      const maximum = Math.min(ceiling - annual, n * fedFloor - (n === 12 ? annual : 0));
      if (minimum > maximum) return undefined;
      return [
        annual + Math.max(0, minimum - n * difference),
        annual + Math.floor(maximum / fedFloor) * hiFloor + Math.max(0, (maximum % fedFloor) - difference),
      ] as const;
    });
  let least = Infinity;
  let most = -Infinity;
  // At least one spouse must have federal earnings <= high. A month can belong to only one spouse.
  for (const limiting of [0, 1]) {
    const first = months(pay[0], limiting === 0 ? high : Infinity);
    const second = months(pay[1], limiting === 1 ? high : Infinity);
    first.forEach((a, n) => {
      if (!a) return;
      for (const b of second.slice(0, 13 - n)) {
        if (!b) continue;
        least = Math.min(least, a[0], b[0]);
        most = Math.max(most, Math.min(a[1], b[1]));
      }
    });
  }
  return [least, most];
}

function basisRange(
  env: CreditEnvironment,
  p: Fields,
  federal: Fields,
  count: number,
  net: number | undefined,
  excluded: number | undefined,
  declared: boolean,
  filedBasis: Range,
): Range | undefined {
  const { input } = env;
  const unit = input.filingUnit;
  const lines = federalLines(input).additionalLines;
  const category = count === 1 ? "one-person" : "two-or-more-persons";
  const federalCap = number(federal, `expense-limit-${category}`, "USD/year");
  const cap = number(p, count === 1 ? "expense-cap-one" : "expense-cap-two-or-more", "USD/year");
  const worksheet = { ...federal, "deemed-earned-income-monthly-minimum": p["deemed-earned-income-monthly-minimum"] };
  const wages = Math.round(Math.min(...input.workers.map(w => w.federalIncomeWages)));
  const filedEarnings = input.federalCareSource === "household" ? undefined : lines.careEarnedIncomeLimit;
  const earned = filedEarnings ?? (declared ? unit.paScheduleDC?.earnedIncomeLimit : undefined);
  const current = declared && unit.dependentCare;
  const fedEarnings = current ? careEarningsBounds(unit, input.workers, count, federal) : undefined;
  const hiEarnings = current ? careEarningsBounds(unit, input.workers, count, worksheet) : undefined;
  const lowerEarnings = earned ?? fedEarnings?.lower ?? wages;
  // A filed worksheet may describe different recipients and student months than a saved claim.
  const earningsEnv = declared
    ? env
    : { ...env, input: { ...input, filingUnit: { ...unit, dependentCare: undefined } } };
  const hasMonthsClaim = declared && !(earned !== undefined && earned > wages && !current);
  const upperEarnings = earned ?? maximumCareEarnings(earningsEnv, count, federal, hasMonthsClaim);
  const hiUpper = maximumCareEarnings(earningsEnv, count, worksheet, hasMonthsClaim);
  const [basisLow, basisHigh] = filedBasis;
  const lowNet = Math.max(net ?? 0, basisLow);
  const highNet = net ?? Infinity;
  const lowEarn = Math.max(lowerEarnings, basisLow);
  const minExcluded = excluded ?? 0;
  const maxExcluded = Math.min(
    excluded ?? Math.min(upperEarnings, number(p, "maximum-excluded-benefits", "USD/year")),
    basisLow > 0 ? federalCap - basisLow : Infinity,
  );
  if (lowNet > highNet || lowEarn > upperEarnings || maxExcluded < minExcluded) return;

  // A filed lower earner can include federal deemed monthly pay. Hawaii uses a smaller floor.
  const monthly = (params: Fields) =>
    number(group(params["deemed-earned-income-monthly-minimum"], "monthly floor"), category, "USD/month");
  const stateFloor = monthly(worksheet);
  const federalFloor = monthly(federal);
  const pay = input.workers.map(w => Math.round(w.federalIncomeWages));
  const stateEarnings = (high: number): Range => {
    if (lowEarn > high) return [Infinity, -Infinity];
    if (lowEarn === wages && high === wages) return fixed(wages);
    // Monthly facts on a household claim already bound each spouse under Hawaii's own floors.
    if (current && earned === undefined && high === upperEarnings && lowEarn === lowerEarnings)
      return [hiEarnings?.lower ?? wages, hiUpper];
    const [least, most] = filedStateEarnings(pay, [lowEarn, high], federalFloor, stateFloor);
    return [Math.max(least, Math.min(hiEarnings?.lower ?? wages, high)), Math.min(most, hiUpper)];
  };
  const [hiLow, hiHigh] = stateEarnings(upperEarnings);
  if (hiLow > hiHigh) return;
  const low = Math.min(lowNet, hiLow, Math.max(0, cap - maxExcluded));
  // Line 6 is the minimum of three lines. Enumerate which one can bind, preserving its
  // correlation with the state's larger ceiling, net payments and smaller deemed earnings.
  const high = Math.max(
    lowNet <= basisHigh ? Math.min(highNet, basisHigh, hiHigh, cap - minExcluded) : -Infinity,
    lowEarn <= basisHigh
      ? Math.min(highNet, stateEarnings(Math.min(upperEarnings, basisHigh))[1], cap - minExcluded)
      : -Infinity,
    federalCap - maxExcluded <= basisHigh
      ? Math.min(highNet, hiHigh, cap - Math.max(minExcluded, federalCap - basisHigh))
      : -Infinity,
  );
  return high >= 0 ? [low, high] : undefined;
}

export const hawaiiCare: CreditComponentDefinition = {
  order: 90,
  scope: "filing-unit",
  calculate(env, { params }) {
    const { input } = env;
    const unit = input.filingUnit;
    if (unit.adults.some(federallyClaimable)) return { amount: 0 };
    const federal = federalLines(input);
    const lines = federal.additionalLines;
    const filed = input.federalCareSource !== "household" && hasForm2441Lines(lines);
    const claim = unit.dependentCare ?? unit.paScheduleDC;
    if (!hasForm2441Lines(lines) && !unit.dependentCare?.persons.length && !unit.paScheduleDC) return { amount: 0 };
    const worksheet = group(params["federal-worksheet"], "federal-worksheet");
    const payments = claim && section21Expenses(unit, worksheet);
    const savedNet = payments && decimalSum(...payments);
    // A zero line 11 alone does not disqualify state expenses. A differing filed worksheet,
    // including a new net payment or person count, supersedes the old claim.
    const declared =
      !!claim &&
      (!filed ||
        (lines.careExpenseBasis === undefined &&
          lines.careTentativeCredit === undefined &&
          !(lines.dependentCareCredit > 0) &&
          (lines.careNetExpenses === undefined || lines.careNetExpenses === savedNet) &&
          (lines.careQualifyingPersons === undefined || lines.careQualifyingPersons === payments?.length)));
    const net = lines.careNetExpenses ?? (declared ? savedNet : undefined);
    const count = lines.careQualifyingPersons ?? (declared ? payments?.length : undefined);
    if ((!filed && !claim) || count === 0 || net === 0) return { amount: 0 };
    const excluded = lines.careExcludedBenefits ?? (declared ? (claim.excludedDependentCareBenefits ?? 0) : undefined);
    const federalRate = applicableCareRate(Math.round(federal.adjustedGrossIncome), unit.filingStatus, worksheet);
    const basis =
      lines.careExpenseBasis !== undefined ? fixed(lines.careExpenseBasis) : creditExpenseBounds(federal, federalRate);
    const ranges = (count === undefined ? [1, 2] : [count]).flatMap(n => {
      const range = basisRange(
        env,
        params,
        worksheet,
        n,
        net === undefined ? undefined : Math.round(net),
        excluded,
        declared,
        basis,
      );
      return range ? [range] : [];
    });
    if (!ranges.length)
      throw new CoverageError(
        "dependentCare",
        `Reconcile the filed Form 2441 amounts for Hawaii Schedule X. See ${issue}.`,
      );
    const bands = datumArray(params, "agi-band-upper");
    const agi = Math.round(input.base.adjustedGrossIncome);
    const band = bands.findIndex((_, i) => agi <= arrayNumber(params, "agi-band-upper", i, "USD/year"));
    const rate = arrayNumber(params, "expense-rates", band < 0 ? bands.length : band, "fraction", bands.length + 1);
    const low = roundProduct(Math.min(...ranges.map(r => r[0])), rate);
    const high = roundProduct(Math.max(...ranges.map(r => r[1])), rate);
    if (high - low > number(params, "missing-facts-tolerance", "USD/year"))
      throw new CoverageError(
        "dependentCare",
        `Hawaii Schedule X needs qualifying payments, excluded benefits and each spouse's earned income. See ${issue}.`,
      );
    return { amount: low };
  },
};
