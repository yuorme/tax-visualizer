import { attainedAge, type FilingUnit } from "../../../../../contracts/household.ts";
import type { JurisdictionInputs } from "../../../../../contracts/stages.ts";
import { benefitStatements, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { byStatus, CoverageError, excess, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";

type Adult = FilingUnit["adults"][number];

export function pensionClass(a: Adult, mn: boolean, facts: JurisdictionInputs) {
  const type = mn ? a.mnPension : a.wiPension;
  if (type || !a.annualQualifyingPension) return type ?? "ordinary";
  if (mn && facts.mnRailroadPension) return "railroad";
  if (facts.pensionFullyExempt) return "military";
  if (facts.ordinaryPrivatePension) return "ordinary";
  throw new CoverageError("annualQualifyingPension", "Classify each pension on Retirement (#696)");
}

export function minnesotaRetirement({ input, program }: BaseRuleContext, agi: number) {
  const p = program.params;
  const unit = input.filingUnit;
  const { adults, filingStatus } = unit;
  const amount = (key: string) => byStatus(p, key, filingStatus);
  const age = number(p, "senior-age", "years");
  const senior = (a: Adult) => attainedAge(a) >= age;
  const boxes = adults.filter(senior).length + adults.filter(a => a.legallyBlind).length;
  const pension = (kind: string) =>
    Math.round(
      decimalSum(
        ...adults.map(a =>
          pensionClass(a, true, input.jurisdictionInputs) === kind ? (a.annualQualifyingPension ?? 0) : 0,
        ),
      ),
    );
  const railroad = pension("railroad");
  const tier = Math.round(decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0)));
  const benefits = Math.round(taxableBenefitTotal(unit));
  const over = excess(agi, amount("phaseout-start"));
  function phased(value: number, step: number) {
    const reduction = decimalProduct(Math.ceil(over / step), number(p, "step-rate", "fraction"));
    return excess(value, Math.round(decimalProduct(value, reduction)));
  }
  const qualified = phased(Math.min(pension("public"), amount("public-cap")), number(p, "public-step", "USD/year"));
  const statements = benefitStatements(unit);
  const missing = statements.some(b => b.nontaxable === undefined);
  const net = Math.round(statements.reduce((sum, b) => sum + b.taxable + (b.nontaxable ?? 0), 0));
  // M1M 14 and 19 together preserve taxable Tier 1 exactly once.
  let social = phased(benefits, amount("phaseout-step"));
  if (social < benefits) {
    const provisional = agi - benefits + Math.round(decimalProduct(net, number(p, "benefit-share", "fraction")));
    const alternative = excess(
      amount("alternative-cap"),
      Math.round(
        decimalProduct(excess(provisional, amount("alternative-start")), number(p, "alternative-rate", "fraction")),
      ),
    );
    if (missing && alternative > excess(social, tier) && benefits > tier)
      throw new CoverageError("nontaxable", "M1M alternative method needs net benefits (#696)");
    social = Math.max(social, tier + Math.min(alternative, excess(benefits, tier)));
  }
  // M1R lines 1–13. Disability payments are a subset of already entered taxable compensation.
  const eligible = adults.filter(a => senior(a) || a.mnDisabilityIncome);
  let elderly = 0;
  if (eligible.length) {
    for (const a of adults) {
      const wages = input.workers.find(w => w.workerId === a.id)?.federalIncomeWages ?? 0;
      if ((a.mnDisabilityIncome ?? 0) > wages)
        throw new CoverageError(
          "mnDisabilityIncome",
          "Disability pay must already be included in that filer's taxable wages (#696)",
        );
    }
    const disability = adults.reduce((sum, a) => sum + (a.mnDisabilityIncome ?? 0), 0);
    const cap = Math.min(amount("elderly-cap"), adults.some(senior) ? Infinity : Math.round(disability));
    const start = eligible.length > 1 ? number(p, "both-start", "USD/year") : amount("elderly-start");
    const reduction = Math.round(decimalProduct(excess(agi - tier, start), number(p, "elderly-rate", "fraction")));
    const line7 = railroad + Math.max(0, net - benefits + tier);
    elderly = excess(cap, line7 + reduction);
    if (missing && elderly) throw new CoverageError("nontaxable", "M1R needs nontaxable benefits (#696)");
  }
  const amt = social + railroad + pension("military") + qualified;
  return { extra: boxes * amount("additional-standard"), amt, elderly };
}

export function wisconsinRetirement({ input, program }: BaseRuleContext, line3: number) {
  const p = program.params;
  const { adults, filingStatus } = input.filingUnit;
  const age = number(p, "senior-age", "years");
  const restrictedAge = number(p, "restricted-age", "years");
  const ordinary = (a: Adult) => pensionClass(a, false, input.jurisdictionInputs) === "ordinary";
  const pension = (a: Adult) => a.annualQualifyingPension ?? 0;
  const special = adults.reduce((sum, a) => sum + (ordinary(a) ? 0 : pension(a)), 0);
  // SB 16 pools the cap only when both qualify. SB 17 applies by recipient.
  const eligible = adults.filter(a => attainedAge(a) >= restrictedAge);
  const restricted = input.jurisdictionInputs.wiRestrictedRetirement
    ? Math.min(
        eligible.length * number(p, "restricted-cap", "USD/year"),
        eligible.reduce((sum, a) => sum + (ordinary(a) ? pension(a) : 0), 0),
      )
    : 0;
  let remaining = restricted;
  let limited = 0;
  if (line3 < byStatus(p, "retirement-limit", filingStatus)) {
    for (const a of adults) {
      if (!ordinary(a) || attainedAge(a) < age) continue;
      const used = attainedAge(a) >= restrictedAge ? Math.min(remaining, pension(a)) : 0;
      remaining -= used;
      limited += Math.min(pension(a) - used, number(p, "retirement-cap", "USD/year"));
    }
  }
  const exemptions = adults.filter(a => attainedAge(a) >= age).length * number(p, "age-exemption", "USD/year");
  return {
    subtraction: Math.round(special + taxableBenefitTotal(input.filingUnit) + restricted + limited),
    restricted,
    exemptions,
  };
}
