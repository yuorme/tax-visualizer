// Income tax and payroll for one person in one province.
import type { Federal, LowIncomeProgram, Province } from "../data/schema.ts";
import { phased, walk } from "./brackets.ts";
import { healthServicesDeduction, healthServicesFund, healthServicesIncome } from "./health-services-fund.ts";
import {
  employeeRetirementPayrollOf,
  healthPremium,
  netIncomeParts,
  netIncomeTotal,
  payrollDetailsOf,
  rrspRoom,
  workerDeductionOf,
} from "./payroll.ts";
import { publicPensionReceipts } from "./public-pensions.ts";
import { seniorBases } from "./senior-credits.ts";
import { type Ctx, cashOf, type Extra, type Person } from "./types.ts";

export interface Settings {
  useBpa: boolean;
  whRate: number;
}

/** Provincial low-income tax reductions. ni = own net income, fn = family net income, fam = has a spouse or
 *  eligible dependant, k = children counted. */
function lowIncomeReduction(li: LowIncomeProgram, ni: number, fn: number, fam: boolean, k: number, senior = 0): number {
  switch (li.program) {
    case "nl-low-income-reduction": {
      const q = li.params;
      return fam
        ? Math.max(0, q.individual + q.family - q.rate * Math.max(0, fn - q.thresholdFamily))
        : Math.max(0, q.individual - q.rate * Math.max(0, ni - q.thresholdIndividual));
    }
    case "nb-low-income-reduction": {
      const q = li.params;
      return Math.max(0, q.amount * (fam ? 2 : 1) - q.rate * Math.max(0, fn - q.threshold));
    }
    case "family-low-income-reduction": {
      const q = li.params;
      return Math.max(
        0,
        q.individual + (fam ? q.spouse : 0) + q.child * k + senior - q.rate * Math.max(0, fn - q.threshold),
      );
    }
  }
}

/** Basic personal amount for a province at a given net income. */
export function provincialBpa(fed: Federal, p: Province, ti: number): number {
  return p.basicPersonalAmount === "federal" ? phased(fed.basicPersonalAmount, ti) : phased(p.basicPersonalAmount, ti);
}

export type PersonResult = ReturnType<typeof personTax>;

/** sp = extra credits in tax dollars (spouse / eligible dependant / Quebec living-alone amounts).
 *  ctx = {kids: children this person claims, famNet: family net income, ...} */
export function personTax(fed: Federal, p: Province, x: Person, sp: Extra, ctx: Ctx, s: Settings) {
  const qc = p.system === "quebec";
  const { pay, selfEmployment: self } = payrollDetailsOf(fed, p, x);
  const retirement = employeeRetirementPayrollOf(fed, p, x)?.retirement;
  const supplements = ctx.netFederalSupplements ?? 0;
  const incomeParts = netIncomeParts(
    fed,
    p,
    x,
    ctx.childcareDeduction,
    undefined,
    ctx.netFederalSupplements,
    ctx.provincialAssistance,
  );
  const net = Math.max(0, netIncomeTotal(incomeParts));
  const recovery = incomeParts.oasRecovery ?? 0;
  const federalSupplementsDeduction = Math.max(0, supplements - Math.max(0, recovery - (incomeParts.oas ?? 0)));
  const otherPaymentsDeduction = federalSupplementsDeduction + (ctx.provincialAssistance ?? 0);
  const ti = Math.max(0, netIncomeTotal(incomeParts) - otherPaymentsDeduction);
  const workerDed = workerDeductionOf(p, x);
  // TP-1 line 250 imports federal line 23500, including when federal childcare changes recovery.
  const provincialUnfloored = qc
    ? netIncomeTotal(
        netIncomeParts(
          fed,
          p,
          x,
          0,
          incomeParts.oasRecovery,
          ctx.netFederalSupplements,
          ctx.provincialAssistance,
          "provincial",
        ),
      )
    : netIncomeTotal(incomeParts);
  const provincialNet = Math.max(0, provincialUnfloored);
  const tiP = Math.max(
    0,
    provincialUnfloored - (qc ? federalSupplementsDeduction : otherPaymentsDeduction) - workerDed,
  );
  const senior = seniorBases(fed, p, x, net, tiP, s.useBpa);
  const seniorRule = p.seniorCredits;
  const craSenior = seniorRule && !("program" in seniorRule) ? seniorRule : undefined;
  const cash = cashOf(x, fed);
  const f = walk(fed.brackets, ti),
    pr = walk(p.brackets, tiP);
  const k = qc ? 1 - fed.quebecAbatement : 1;
  const fr = fed.brackets[0][1],
    prr = p.brackets[0][1];
  const fAmt = s.useBpa ? phased(fed.basicPersonalAmount, net) : 0,
    pAmt = s.useBpa ? provincialBpa(fed, p, provincialNet) : 0;
  const fBpaFull = fAmt * fr,
    pBpaFull = pAmt * prr;
  // Non-refundable credits, applied in order; together they can bring tax to zero, never below.
  let fLeft = f.tax,
    pLeft = pr.tax;
  const tf = (a: number) => {
    const v = Math.min(fLeft, Math.max(0, a));
    fLeft -= v;
    return v;
  };
  const tp = (a: number, reserved = 0) => {
    const v = Math.min(Math.max(0, pLeft - reserved), Math.max(0, a));
    pLeft -= v;
    return v;
  };
  const empAmt = Math.min(Math.max(0, x.ord), fed.employmentAmount);
  const pensionCredit = pay.base - (self?.employerBaseDeduction ?? 0);
  const qpipCredit = pay.qpip - (self?.qpipDeduction ?? 0);
  const fEmpFull = (empAmt + pensionCredit + pay.ei + qpipCredit) * fr;
  const pEmpFull = qc ? 0 : (pensionCredit + pay.ei + (p.employmentAmountCredit ? empAmt : 0)) * prr;
  const fCred = tf(fBpaFull),
    fSp = tf(sp.f),
    fEmp = tf(fEmpFull);
  const pCred = tp(pBpaFull),
    pSp = tp(sp.p),
    pEmp = tp(pEmpFull);
  // Provincial child amounts, with the program's claimant supplied by the household allocation.
  const ca = p.childAmount;
  const kidAmt = ctx.childAmountBase ?? (ca ? ca.perChild * ((ca.ages === "all" ? ctx.kids : ctx.u6) || 0) : 0);
  const ownChild = tp(kidAmt * prr);
  const childTransfer = tp((ctx.childTransferBase ?? 0) * prr);
  // Keep the existing display subtotal complete; the nested breakdown identifies the transferred share.
  const pKid = ownChild + childTransfer;
  // NL428 line 58320 joins the ordinary non-refundable credit base, before dividends and low-income reduction.
  const childcareCreditFull = p.childcareCredit?.program === "nl-childcare" ? (ctx.childcareDeduction ?? 0) * prr : 0;
  const childcareCredit = tp(childcareCreditFull);
  const fSenior = tf((senior.federalAge + senior.federalPension + (ctx.senior?.federalTransfer ?? 0)) * fr);
  const pSenior = tp(
    (senior.provincialAge + senior.provincialPension + senior.supplementary + (ctx.senior?.provincialTransfer ?? 0)) *
      prr +
      (ctx.senior?.quebecPoolBase ?? 0) * (seniorRule && "program" in seniorRule ? seniorRule.params.creditRate : 0),
  );
  // MB428-A lines 1–3 and 9–12; MB428 line 41 joins the ordinary credit base (lines 51–57), before the
  // dividend credit (62) and FTC (73). A claimed spouse/dependant base qualifies even if its usable tax is zero.
  // Spouse age alone cannot qualify: the guide requires a claimed age transfer AND MB(S2) line 1 > line 11.
  // Disability claims cannot be inferred from childcare disability flags.
  const family = p.familyTaxBenefit?.params;
  const familySenior = craSenior?.familyBenefit?.params;
  const familyAgeBase =
    familySenior && s.useBpa
      ? (x.age !== undefined && x.age >= familySenior.minimumAge ? familySenior.own : 0) +
        (ctx.senior?.spouseAgeTransfer ? familySenior.spouse : 0)
      : 0;
  const familyBase =
    family && s.useBpa
      ? Math.max(
          0,
          family.basic +
            familyAgeBase +
            (sp.p > 0 ? family.dependant : 0) +
            family.child * (ctx.familyBenefitChildren ?? 0) -
            family.reductionRate * provincialNet,
        )
      : 0;
  const familyFull = familyBase * prr;
  const familyApplied = tp(familyFull);
  const inv = fed.investment;
  const fDtcFull =
    x.ed * inv.grossUp.eligible * inv.dividendTaxCredit.eligible +
    x.nd * inv.grossUp.nonEligible * inv.dividendTaxCredit.nonEligible;
  const pDtcFull =
    x.ed * inv.grossUp.eligible * p.dividendTaxCredit.eligible +
    x.nd * inv.grossUp.nonEligible * p.dividendTaxCredit.nonEligible;
  const fDtc = tf(fDtcFull);
  // Foreign tax credit: federal first, limited to basic federal tax × the foreign share of net income (the Quebec
  // abatement is a separate 16.5% of basic federal tax and doesn't reduce that limit), then provincial.
  const wh = x.fd * s.whRate,
    share = ti > 0 ? x.fd / ti : 0; // T2209 note 3 deducts line 25000 from net income
  const fedBasic = fLeft;
  const fFtc = Math.min(wh, fedBasic * share, fedBasic * k);
  const provincialFtcIncome = Math.max(0, provincialUnfloored - otherPaymentsDeduction);
  const provincialShare = provincialFtcIncome > 0 ? x.fd / provincialFtcIncome : 0;
  // T2036 line 5 (and TP-772 line 59) also caps the credit at tax otherwise payable when foreign income exceeds
  // net income.
  const ftcOn = (payable: number) => {
    const capacity = Math.min(payable * provincialShare, payable);
    return { capacity, credit: Math.min(wh - fFtc, capacity) };
  };
  // Quebec: Schedule E line 409 comes before line 413. TP-772 lines 10–18 limit it by line 401 less line 399, before
  // the dividend credit (line 415) and line 431, so any credit the dividend credit then leaves unused transfers.
  const quebecFtc = qc ? ftcOn(pLeft) : undefined;
  // Reserve line 409 when allocating later credits. Subtract the allowed FTC once in the common tax subtotal below.
  const line409 = quebecFtc?.credit ?? 0;
  // Surtax (Ontario) is charged on provincial tax after non-refundable credits but BEFORE the dividend tax
  // credit (form ON428), which is why it raises Ontario's top dividend rates.
  let surtax = 0,
    onRed = 0,
    lift = 0,
    bcRed = 0;
  if (p.surtax) {
    const base = pLeft;
    surtax = p.surtax.reduce((a, [thr, r]) => a + r * Math.max(0, base - thr), 0);
    pLeft += surtax;
  }
  const pDtc = tp(pDtcFull, line409);
  // Quebec TP-1 line 431 is a dollar transfer after line 430, not another Schedule 2 base.
  const qcTransfer = tp(ctx.senior?.quebecTransfer ?? 0, line409);
  // Historical PE428 adds surtax after the dividend credit, before the low-income reduction.
  if (p.postDividendSurtax) {
    const q = p.postDividendSurtax.params;
    const extra = q.rate * Math.max(0, pLeft - q.threshold);
    surtax += extra;
    pLeft += extra;
  }
  // Low-income tax reductions (claimed once per family, by the claimant). "fam" = spouse or eligible dependant.
  const lowRule = p.claimants?.lowIncomeReduction;
  const seniorReduction = s.useBpa ? (craSenior?.lowIncomeSenior?.params.amount ?? 0) * (ctx.seniorCount ?? 0) : 0;
  const lowFull =
    lowRule && p.lowIncomeReduction
      ? (ctx.lowIncomeReduction ??
        (ctx.claims
          ? lowIncomeReduction(
              p.lowIncomeReduction,
              net,
              ctx.famNet ?? net,
              !!ctx.fam,
              ctx.kidsAll || 0,
              seniorReduction,
            )
          : 0))
      : 0;
  let lowRed = 0;
  if (ctx.claims && p.lowIncomeReduction && !lowRule)
    lowRed = tp(
      lowIncomeReduction(p.lowIncomeReduction, net, ctx.famNet ?? net, !!ctx.fam, ctx.kidsAll || 0, seniorReduction),
    );
  // PE428 lines 66/87 reduce tax before FTC; unused reduction is measured against line 65.
  if (lowRule?.order === "before-foreign-tax-credit") lowRed = tp(lowFull);
  let provPre = pLeft;
  // Ontario: the Ontario tax reduction, then the LIFT credit
  if (p.ontarioTaxReduction) {
    const q = p.ontarioTaxReduction;
    onRed = Math.min(provPre, Math.max(0, 2 * (q.base + q.perChild * (ctx.kids || 0)) - provPre));
    provPre -= onRed;
  }
  if (p.lift) {
    const q = p.lift;
    const liftFull = Math.min(q.max, q.rate * Math.max(0, x.ord)); // earned on employment income, reduced on net
    const liftCut = q.phaseOut * Math.max(0, net - q.threshold, (ctx.famNet ?? net) - q.familyThreshold);
    lift = Math.min(provPre, Math.max(0, liftFull - liftCut));
    provPre -= lift;
  }
  if (p.bcTaxReduction) {
    const q = p.bcTaxReduction;
    bcRed = Math.min(provPre, Math.max(0, q.max - q.rate * Math.max(0, net - q.threshold)));
    provPre -= bcRed;
  }
  // Other provinces: T2036 limits the provincial credit by tax after the dividend credit and reductions above.
  const { capacity: provincialFtcCapacity, credit: pFtc } = quebecFtc ?? ftcOn(provPre);
  const taxAfterForeign = Math.max(0, provPre - pFtc);
  // NB/NL/NS apply reductions after FTC. Allocation changes the amount, never the form's order.
  const afterForeign = lowRule?.order === "after-foreign-tax-credit";
  if (afterForeign) lowRed = Math.min(taxAfterForeign, lowFull);
  // NL428 adds the temporary deficit levy after all credits, including the provincial foreign tax credit.
  const levyBand = p.additionalTax?.params.bands.findLast(([from]) => tiP > from);
  const provincialLevy = levyBand ? Math.min(levyBand[3], levyBand[1] + levyBand[2] * (tiP - levyBand[0])) : 0;
  const ageTax = craSenior?.ageTaxCredit?.params;
  const ageTaxFull =
    s.useBpa && ageTax && x.age !== undefined && x.age >= ageTax.minimumAge && tiP < ageTax.threshold
      ? ageTax.amount
      : 0;
  const ageTaxApplied = Math.min(taxAfterForeign - (afterForeign ? lowRed : 0), ageTaxFull);
  const fedTax = fedBasic * k - fFtc + recovery,
    prov = taxAfterForeign - (afterForeign ? lowRed : 0) + provincialLevy - ageTaxApplied;
  const ohp = healthPremium(p, ti);
  const healthFund = healthServicesFund(p, healthServicesIncome(fed, x), healthServicesDeduction(p, pay.enh, self));
  // TP-1 line 446 joins contributions after income tax/credits (432), once, in the page's payroll subtotal.
  const employmentAndHealthPremiums = pay.base + pay.enh + pay.ei + pay.qpip + pay.terr + ohp;
  const payroll = employmentAndHealthPremiums + healthFund.contribution;
  const totalBeforeHealthServicesFund = fedTax + prov + wh + employmentAndHealthPremiums;
  const ftc = fFtc + pFtc;
  return {
    x,
    ti,
    tiP,
    workerDed,
    cash,
    f,
    pr,
    k,
    fAmt,
    pAmt,
    fBpaFull,
    pBpaFull,
    fCred,
    pCred,
    fSp,
    pSp,
    fSpFull: sp.f,
    pSpFull: sp.p,
    fEmp,
    pEmp,
    fEmpFull,
    pEmpFull,
    empAmt,
    fDtc,
    pDtc,
    fDtcFull,
    pDtcFull,
    pKid,
    kidAmt,
    lowRed,
    surtax,
    onRed,
    lift,
    bcRed,
    wh,
    fFtc,
    pFtc,
    fedBasic,
    fed: fedTax,
    prov,
    pay,
    ohp,
    payroll,
    total: fedTax + prov + wh + payroll,
    // Figures the page shows that aren't steps of the calculation above. They sit in a nested object because the
    // golden snapshot (tests/golden/snapshot.mjs) locks every top-level number of this result.
    breakdown: {
      ...(ctx.netFederalSupplements !== undefined || ctx.provincialAssistance !== undefined
        ? {
            netFederalSupplements: supplements,
            netIncomeTotal: net,
            provincialNetIncome: Math.max(0, provincialUnfloored - workerDed),
            otherPaymentsDeduction,
            supplementRecovery: supplements - federalSupplementsDeduction,
          }
        : {}),
      ...(x.oas !== undefined || x.cppQpp !== undefined
        ? {
            publicPensions: {
              ...publicPensionReceipts(fed, x),
              recoveryIncome: net + recovery,
              recoveryTax: recovery,
              recoveryDeduction: recovery,
              withholding: null, // unknown; not inferred from this year's liability
            },
          }
        : {}),
      ...(self ? { selfEmployment: self } : {}),
      ...(retirement ? { retirementPayroll: retirement } : {}),
      seniorCredits: {
        ...senior,
        federalApplied: fSenior,
        provincialApplied: pSenior,
        federalTransfer: ctx.senior?.federalTransfer ?? 0,
        provincialTransfer: ctx.senior?.provincialTransfer ?? 0,
        familyAgeBase,
        ageTaxFull,
        ageTaxApplied,
        quebecPoolBase: ctx.senior?.quebecPoolBase ?? 0,
        quebecTransfer: ctx.senior?.quebecTransfer ?? 0,
        quebecTransferApplied: qcTransfer,
        // A negative line 430: line 413 (after the line 409 foreign tax credit) less the dividend credit.
        quebecUnused: qc
          ? Math.max(0, pBpaFull + (ctx.senior?.quebecPoolBase ?? 0) * prr + pFtc + pDtcFull - pr.tax)
          : 0,
      },
      healthServicesFund: healthFund,
      totalBeforeHealthServicesFund,
      familyTaxBenefit: { base: familyBase, calculated: familyFull, applied: familyApplied },
      childTransfer: { base: ctx.childTransferBase ?? 0, applied: childTransfer },
      lowIncomeReduction: {
        calculated: p.claimants?.lowIncomeReduction ? lowFull : lowRed,
        unused: p.claimants?.lowIncomeReduction ? lowFull - lowRed : 0,
      },
      provincialLevy,
      childcareCredit: { calculated: childcareCreditFull, applied: childcareCredit },
      netIncome: incomeParts, // what net income is made of
      rrspRoom: rrspRoom(fed, x),
      quebecAbatement: fedBasic * (1 - k), // the share of basic federal tax that Quebec residents don't pay federally
      ftc, // foreign tax credit, federal and provincial
      provincialFtcCapacity,
      whUncredited: wh - ftc, // foreign tax withheld that no credit gives back
    },
  };
}
