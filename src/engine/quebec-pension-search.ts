import { childcareOf } from "./childcare.ts";
import { minimumRefundableCredit } from "./credits.ts";
import { ElectionBound as Bound, electionChoice, electionRange, electionSum } from "./election-bounds.ts";
import { coupleGisPayments, gisIncomeOf } from "./gis-allowance.ts";
import { healthServicesDeduction, healthServicesIncome } from "./health-services-fund.ts";
import type { householdAtPensionElection } from "./household.ts";
import { type HouseholdTaxTerms, householdNetTax, type RefundableCreditTerms } from "./household-tax-terms.ts";
import { netIncomeParts, netIncomeTotal } from "./payroll.ts";
import { pensionBenefitBands, pensionElectionPeople } from "./pension-splitting.ts";
import { publicPensionReceipts } from "./public-pensions.ts";
import { seniorBases } from "./senior-credits.ts";
import {
  type Household,
  type Person,
  type Province,
  retirementCashOf,
  workingIncomeOf,
  type YearData,
} from "./types.ts";

const zero = new Bound(0);
const excess = (income: Bound, threshold: number) => income.minus(threshold).max(0);
const maximumLess = (max: number, rate: number, income: Bound, threshold: number) =>
  excess(income, threshold).times(-rate).plus(max).max(0);

// The bounds regroup operations from the return, including the order of the two spouses' amounts.
// Enclose that separate evaluation as well as rounding in the affine operations themselves.
export function electionLedgerRoundoff(bas: Return, grant: number, childcare: number) {
  const scale = bas.list.reduce(
    (sum, { breakdown }) => Object.values(breakdown.netIncome).reduce((total, n) => total + Math.abs(n), sum),
    Math.max(1, Math.abs(bas.total), bas.benefits, grant, childcare),
  );
  // Allow 2,048 full ulps at the measured monetary scale per regrouping stage. Ratio operands
  // are widened before division, so the absolute budget need not bound a reciprocal's slope.
  return scale * Number.EPSILON * 2048;
}

function bracketTax(brackets: Province["brackets"], income: Bound) {
  let tax = income.times(brackets[0][1]);
  for (let i = 1; i < brackets.length; i++)
    tax = tax.plus(excess(income, brackets[i - 1][0]).times(brackets[i][1] - brackets[i - 1][1]));
  return tax;
}

function lastBand(bands: number[], income: number) {
  let lo = 0;
  let hi = bands.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if (income < bands[mid]) hi = mid;
    else lo = mid;
  }
  return lo;
}

type Return = ReturnType<typeof householdAtPensionElection>;

/**
 * Bounds for the configured 2019–2026 Quebec rule shapes. The ledger scores the actual cent elections.
 * The verification suite compares this arithmetic with that ledger for each of these rule shapes.
 */
export function quebecElectionCostBound(
  y: YearData,
  p: Province,
  hh: Household,
  people: Person[],
  bas: Return,
  federalBounds: number[],
  grantAmount: number,
) {
  const fed = y.federal;
  const fr = fed.brackets[0][1];
  const k = 1 - fed.quebecAbatement;
  const oasRule = fed.publicPensions?.params;
  const gis = people.some(x => x.gis || x.allowance);
  const gisBands = gis ? pensionBenefitBands(fed, p).gis : [];
  const gisAmounts = new Map<string, ReturnType<typeof coupleGisPayments>>();
  const wage = people.map(workingIncomeOf);
  const work = wage[0] + wage[1];
  const pension = people.map(retirementCashOf);
  const oas = people.map(x => publicPensionReceipts(fed, x).oas);
  const publicPensionTaxFreePayments = new Bound(
    people.reduce((sum, x) => sum + publicPensionReceipts(fed, x).oneTimeTaxFree, 0),
  );
  const raw = people.map(x => netIncomeTotal(netIncomeParts(fed, p, x, 0, 0)));
  const qualify = people.map((_, i) => {
    const cap = federalBounds[1 - i] / 100;
    return cap
      ? (pensionElectionPeople(fed, p, people, { federal: i === 1 ? cap : -cap })[i].pensionElection?.federalCredit ??
          0)
      : 0;
  });
  const senior = people.map(x => seniorBases(fed, p, x, 0, 0, false));
  const reports = bas.list;
  const incomeBeforeF = people.map(
    (x, i) =>
      healthServicesIncome(fed, x) -
      healthServicesDeduction(p, reports[i].pay.enh, reports[i].breakdown.selfEmployment),
  );
  const payroll = bas.payroll - bas.breakdown.healthServicesFund;
  const incomeMonths =
    fed.gisAllowance?.program === "gis-allowance-historical-income-bands"
      ? fed.gisAllowance.params.incomeRules.map(rule => rule.fromMonth)
      : [1];
  const gisPeriods = gis
    ? incomeMonths.map((fromMonth, i) => ({
        fromMonth,
        throughMonth: (incomeMonths[i + 1] ?? 13) - 1,
        income: people.reduce((sum, x) => sum + gisIncomeOf(fed, p, x, 0, 0, fromMonth).income, 0),
      }))
    : [];
  const proxyCare = childcareOf(fed, hh, people, p);
  const careRule = fed.childcare?.params;
  const careEarned = hh.childcare?.earnedIncome;
  const careCaps =
    proxyCare.mode === "automatic" && proxyCare.claimant !== null && careRule && careEarned
      ? people.map((_, i) =>
          Math.min(
            proxyCare.eligibleExpenses,
            proxyCare.annualLimit,
            ((careEarned[i] ?? 0) / careRule.earnedDenominator) * careRule.earnedNumerator,
          ),
        )
      : undefined;
  const { kids, under6 } = proxyCare.childCounts ?? hh;
  const federalAge = fed.seniorCredits?.age.params;
  const pensionMaximum = fed.seniorCredits?.pension.params.maximum ?? 0;
  const qcSenior = p.seniorCredits && "program" in p.seniorCredits ? p.seniorCredits.params : undefined;
  const qcCare = p.childcareCredit?.program === "quebec-childcare" ? p.childcareCredit.params : undefined;
  const qcCareCosts = bas.breakdown.childcareCredit?.allowedExpenses ?? 0;
  const error = electionLedgerRoundoff(bas, grantAmount, Math.max(proxyCare.eligibleExpenses, qcCareCosts));
  const grantRule = p.propertyRelief?.find(
    r =>
      r.program === "qc-senior-municipal-tax-increase-grant" ||
      r.program === "qc-senior-municipal-tax-increase-grant-legacy-carryover",
  );
  const scheduleF = p.healthServicesFund?.params;

  const careDeduction = (pre: Bound[], supplements: Bound[]) => {
    if (!careCaps) return proxyCare.claims.map(v => new Bound(v));
    const difference = pre[0].plus(supplements[0]).max(0).minus(pre[1].plus(supplements[1]).max(0)).widen(error);
    return [
      electionChoice(difference, new Bound(careCaps[0]), zero),
      electionChoice(difference, zero, new Bound(careCaps[1])),
    ];
  };

  const bpa = (net: Bound) => {
    const rule = fed.basicPersonalAmount;
    return typeof rule === "number"
      ? new Bound(rule)
      : excess(net, rule.from)
          .min(rule.to - rule.from)
          .times((rule.min - rule.max) / (rule.to - rule.from))
          .plus(rule.max);
  };

  function federal(pre: Bound[], split: Bound[], claims: Bound[], supplements: Bound[], personal: boolean) {
    const gross = pre.map((v, i) => v.minus(claims[i]).plus(supplements[i]));
    const recovery = gross.map((v, i) =>
      oasRule
        ? excess(v, oasRule.recoveryThreshold).times(oasRule.recoveryRate).min(supplements[i].plus(oas[i]))
        : zero,
    );
    const net = gross.map((v, i) => v.minus(recovery[i]).max(0));
    const benefitDeduction = supplements.map((v, i) => v.minus(excess(recovery[i], oas[i])).max(0));
    const taxable = gross.map((v, i) => v.minus(recovery[i]).minus(benefitDeduction[i]).max(0));
    const tax = taxable.map(n => bracketTax(fed.brackets, n));
    const bp = net.map(n => (personal ? bpa(n) : zero));
    const seniorTax = people.map((x, i) => {
      if (!personal) return zero;
      const age =
        federalAge && (x.age ?? -1) >= federalAge.minimumAge
          ? maximumLess(federalAge.maximum, federalAge.reductionRate, net[i], federalAge.threshold)
          : zero;
      const pensionCredit = split[i].min(qualify[i]).plus(senior[i].eligibleFederal).max(0).min(pensionMaximum);
      return age.plus(pensionCredit).times(fr);
    });
    const capacity = tax.map((t, i) => t.minus(bp[i].times(fr)).minus(reports[i].fEmpFull).max(0));
    const transfer = seniorTax.map((v, i) => v.minus(capacity[i]).max(0));
    const proxy = net[1].minus(net[0]).widen(error);
    const sp = net.map((_, i) => {
      if (!personal) return zero;
      const amount = bp[i]
        .minus(net[1 - i])
        .max(0)
        .times(fr);
      return i === 0 ? electionChoice(proxy, amount, zero) : electionChoice(proxy, zero, amount);
    });
    const beforeDividends = capacity.map((v, i) =>
      v
        .minus(sp[i])
        .minus(seniorTax[i])
        .minus(transfer[1 - i])
        .max(0),
    );
    const basic = beforeDividends.map((v, i) => v.minus(Math.max(0, reports[i].fDtcFull)).max(0));
    return { net, taxable, recovery, benefitDeduction, beforeDividends, basic };
  }

  function coupleSupplements(pre: Bound[], split: Bound[]) {
    const supplements = [zero, zero];
    const oneTimeTaxFree = [zero, zero];
    if (!gis || !fed.gisAllowance) return { supplements, oneTimeTaxFree };
    const claims = careDeduction(pre, [zero, zero]);
    let adjustment = electionSum(claims).times(-1);
    if (people.some(x => x.ed > 0 || x.nd > 0)) {
      const proxy = federal(pre, split, claims, [zero, zero], true);
      const extra = proxy.beforeDividends.map((v, i) => v.times(-1).plus(reports[i].fDtcFull).max(0));
      adjustment = adjustment.minus(electionSum(extra).times(fed.gisAllowance.params.excessDividendCreditMultiplier));
    }
    for (const period of gisPeriods) {
      const possible = adjustment.plus(period.income).widen(error);
      const first = lastBand(gisBands, possible.low);
      const last = lastBand(gisBands, possible.high);
      const lows = people.map(() => ({ supplements: Infinity, oneTimeTaxFree: Infinity }));
      const highs = people.map(() => ({ supplements: 0, oneTimeTaxFree: 0 }));
      for (let i = first; i <= last; i++) {
        const key = `${period.fromMonth}:${i}`;
        let amounts = gisAmounts.get(key);
        if (!amounts) {
          amounts = coupleGisPayments(fed, people, gisBands[i], period.fromMonth, period.throughMonth);
          gisAmounts.set(key, amounts);
        }
        amounts.forEach((amount, j) => {
          for (const term of ["supplements", "oneTimeTaxFree"] as const) {
            lows[j][term] = Math.min(lows[j][term], amount[term]);
            highs[j][term] = Math.max(highs[j][term], amount[term]);
          }
        });
      }
      lows.forEach((low, i) => {
        supplements[i] = supplements[i].plus(electionRange(low.supplements, highs[i].supplements));
        oneTimeTaxFree[i] = oneTimeTaxFree[i].plus(electionRange(low.oneTimeTaxFree, highs[i].oneTimeTaxFree));
      });
    }
    return { supplements, oneTimeTaxFree };
  }

  function childBenefits(families: Bound, qcNet: Bound) {
    let ccb = zero;
    let allowance = zero;
    if (kids) {
      const c = fed.childBenefit;
      const n = Math.min(kids, c.rate1.length - 1);
      const full = under6 * c.perChildUnder6 + (kids - under6) * c.perChild6to17;
      const first = excess(families, c.threshold1).times(c.rate1[n]);
      const second = excess(families, c.threshold2).times(c.rate2[n]).plus(c.fixed2[n]);
      ccb = electionChoice(families.minus(c.threshold2), first, second).times(-1).plus(full).max(0);
      const rule = p.childBenefit;
      if (rule?.program === "quebec-family-allowance" || rule?.program === "quebec-family-allowance-by-child") {
        const q = rule.params;
        const byChild = (a: number | number[]) =>
          typeof a === "number"
            ? a * kids
            : Array.from({ length: kids }, (_, i) => a[Math.min(i, a.length - 1)]).reduce((v, w) => v + w, 0);
        const max = byChild(q.max);
        allowance = excess(qcNet, q.thresholdCouple)
          .times(-q.rate)
          .plus(max)
          .max(byChild(q.min))
          .plus(q.schoolSupplies * (kids - under6));
      }
    }
    return { ccb, allowance };
  }

  function refunds(f: ReturnType<typeof federal>, families: Bound, qcNet: Bound) {
    const terms: RefundableCreditTerms<Bound> = { incomeTested: zero, childcare: zero, seniors: zero, property: zero };
    if (!hh.useCredits) return terms;
    const posted = (credit: Bound) =>
      electionChoice(credit.times(-1).plus(minimumRefundableCredit).widen(error), credit, zero);
    const gb = fed.groceriesBenefit;
    terms.incomeTested = posted(
      maximumLess(gb.adult + gb.spouseOrFirstChild + gb.child * kids, gb.phaseOut.rate, families, gb.phaseOut.from),
    );
    const wb = fed.workersBenefit;
    const exemptions = wage.map((w, i) => f.net[i].min(Math.min(wb.secondaryEarnerExemption, w)));
    const exempt = wage[0] === wage[1] ? exemptions[0].max(exemptions[1]) : exemptions[wage[0] < wage[1] ? 0 : 1];
    const type = kids ? "coupleKids" : "couple";
    const [wbRate, wbExclude, wbTop, wbBase] = wb.quebec[type];
    terms.incomeTested = terms.incomeTested.plus(
      posted(
        maximumLess(
          wbRate * Math.max(0, Math.min(work, wbTop) - wbExclude),
          wb.quebec.phaseOutRate,
          families.minus(exempt),
          wbBase,
        ),
      ),
    );
    for (const rule of p.credits ?? []) {
      if (rule.program === "quebec-solidarity-tax-credit") {
        const q = rule.params;
        terms.incomeTested = terms.incomeTested.plus(
          posted(maximumLess(q.qstAdult + q.qstSpouse + q.housingCouple + q.child * kids, q.rate, qcNet, q.threshold)),
        );
      }
      if (rule.program === "quebec-work-premium") {
        const q = rule.params;
        const [rate, exclude, cap] = q[type];
        terms.incomeTested = terms.incomeTested.plus(
          posted(maximumLess(rate * Math.max(0, Math.min(work, cap) - exclude), q.phaseOutRate, qcNet, cap)),
        );
      }
    }
    for (const rule of p.seniorSupplements ?? []) {
      if (rule.program !== "qc-senior-assistance") continue;
      const q = rule.params;
      const eligible = people.filter(x => (x.age ?? -1) >= q.minimumAge).length;
      if (eligible)
        terms.seniors = terms.seniors.plus(
          maximumLess(eligible * q.maximum, q.rate, qcNet, q.coupleThreshold)
            .widen(error)
            .roundCents(),
        );
    }
    if (qcCare && qcCareCosts) {
      let credit = zero;
      for (const [through, rate] of [...qcCare.rates].reverse())
        credit = electionChoice(qcNet.minus(through), new Bound(qcCareCosts * rate), credit);
      terms.childcare = credit;
    }
    if (grantRule && grantAmount)
      terms.property = electionChoice(qcNet.minus(grantRule.params.familyIncomeLimit), new Bound(grantAmount), zero);
    return terms;
  }

  return (federalElection: Bound, provincialElection: Bound) => {
    const fsplit = [federalElection.times(-1), federalElection];
    const qsplit = [provincialElection.times(-1), provincialElection];
    const pre = raw.map((v, i) => fsplit[i].plus(v));
    const { supplements, oneTimeTaxFree } = coupleSupplements(pre, fsplit);
    const f = federal(pre, fsplit, careDeduction(pre, supplements), supplements, hh.useBpa);
    const qRaw = qsplit.map((v, i) =>
      v
        .plus(raw[i] - reports[i].workerDed)
        .plus(supplements[i])
        .minus(f.recovery[i]),
    );
    const qNet = electionSum(qRaw.map(v => v.max(0)));
    const qTax = qRaw.map((v, i) => bracketTax(p.brackets, v.minus(f.benefitDeduction[i]).max(0)));
    const qBase = qTax.map((v, i) => v.minus(reports[i].pBpaFull));
    const qPrior = qBase.map((v, i) => v.minus(Math.max(0, reports[i].pDtcFull)));
    const pool =
      hh.useBpa && qcSenior
        ? electionSum(
            qsplit.map((v, i) =>
              v
                .plus(pension[i])
                .times(qcSenior.retirementMultiplier)
                .min(qcSenior.retirementMaximum)
                .plus((people[i].age ?? -1) >= qcSenior.minimumAge ? qcSenior.ageAmount : 0),
            ),
          )
            .minus(excess(qNet, qcSenior.familyThreshold).times(qcSenior.reductionRate))
            .max(0)
            .times(qcSenior.creditRate)
        : zero;
    // The ledger gives spouse 1 the Schedule B credit that spouse 0's tax after dividends leaves, up to its own.
    const poolShare1 = hh.useBpa ? pool.minus(qPrior[0].max(0)).max(0).min(qPrior[1].max(0)) : zero;
    const poolShare = [pool.minus(poolShare1), poolShare1];
    const fedOwed = electionSum(f.basic).times(k);
    // The federal claim consumes withholding first. Quebec can claim the balance up to its own limit.
    // TP-772 line 18 is tax less line 399 (BPA and Schedule B), before the dividend credit and line 431.
    const credits = people.map((x, i) => {
      const wh = reports[i].wh;
      if (!wh) return { federal: zero, provincial: zero };
      const fCutoff = x.fd / k;
      const fCap = f.basic[i].widen(error).times(x.fd).divide(f.taxable[i].widen(error).max(fCutoff), fCutoff);
      const payable = qBase[i].minus(poolShare[i]).max(0);
      const qcFtcIncome = qRaw[i].plus(reports[i].workerDed).minus(f.benefitDeduction[i]);
      // The ratio is at most 1, so regrouping in the payable tax moves the credit by no more than the final widening.
      // Widening the payable tax itself would straddle zero for a spouse who owes none and blur the tax term below.
      const qCap = payable.times(x.fd).divide(qcFtcIncome.widen(error).max(x.fd), x.fd);
      const federal = fCap.min(wh);
      return { federal, provincial: qCap.min(federal.times(-1).plus(wh)) };
    });
    const qcFtc = credits.map(c => c.provincial);
    // Schedule E line 409 reduces line 413, so an unused part transfers through line 431 like the other credits.
    const tax = hh.useBpa
      ? electionSum(qPrior).minus(pool).minus(electionSum(qcFtc)).max(0)
      : electionSum(qPrior.map((v, i) => v.minus(qcFtc[i]).max(0)));
    const withholdingAfterFederal = credits.map((c, i) => c.federal.times(-1).plus(reports[i].wh));
    const health = !scheduleF
      ? zero
      : electionSum(
          qsplit.map((v, i) => {
            const q = scheduleF;
            const income = v.plus(incomeBeforeF[i]);
            const first = excess(income, q.threshold).times(q.rate).min(q.firstCap);
            const second = income.minus(q.upperThreshold).times(q.rate).plus(q.firstCap).min(q.max);
            return electionChoice(income.minus(q.upperThreshold).widen(error), first, second);
          }),
        );
    const taxesAndPayroll = fedOwed
      .plus(tax)
      .plus(electionSum(f.recovery))
      .plus(health)
      .plus(payroll)
      .plus(electionSum(withholdingAfterFederal));
    const families = electionSum(f.net).widen(error);
    const qcFamily = qNet.widen(error);
    const { ccb, allowance } = childBenefits(families, qcFamily);
    const creditTerms = refunds(f, families, qcFamily);
    const taxTerms: HouseholdTaxTerms<Bound> = {
      taxesAndPayroll,
      federalChildBenefit: ccb,
      provincialChildBenefit: allowance,
      refundableCredits: electionSum(Object.values(creditTerms)),
      gisAllowance: electionSum([...supplements, ...oneTimeTaxFree]),
      provincialCashSupplements: zero, // Quebec assistance is a refundable credit in the supported years.
      publicPensionTaxFreePayments,
    };
    return householdNetTax(
      taxTerms,
      (a, b) => a.plus(b),
      (a, b) => a.minus(b),
    ).widen(error);
  };
}
