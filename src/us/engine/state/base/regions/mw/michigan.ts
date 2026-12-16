import { attainedAge } from "../../../../../contracts/household.ts";
import { byStatus, group, program } from "../../../../federal/parameters.ts";
import { seniorProgram, taxableBenefitTotal } from "../../../../federal/seniors.ts";
import { decimalProduct, decimalSum } from "../../../../wage-arithmetic.ts";
import { michiganNet } from "../../../mi-oh-claims.ts";
import { CoverageError, excess, number } from "../../shared.ts";
import type { BaseRuleContext } from "../../types.ts";
import { income } from "./common.ts";

// MCL 206.30(1)(f)(v) references the eligible section 22 amount before the federal rate and liability cap.
function elderlyAmount(context: BaseRuleContext) {
  const { filingUnit: unit } = context.input;
  const federal = context.options.federalData;
  if (!federal) {
    if (unit.adults.some(a => attainedAge(a) >= number(context.program.params, "elderly-age", "years")))
      throw new CoverageError("federalData", "Michigan section 22 requires federal Schedule R parameters (#696)");
    return 0;
  }
  const p = program(federal, "incomeTax", seniorProgram, unit.filingStatus).params;
  const eligible = unit.adults.filter(a => attainedAge(a) >= number(p, "minimum-age", "years")).length;
  if (!eligible) return 0;
  const r = group(p["elderly-credit"], "elderly-credit");
  const initial = number(r, eligible === 1 ? "one-eligible" : "two-eligible", "USD/year");
  const over = excess(income(context).adjustedGrossIncome, byStatus(r, "income-from", unit.filingStatus));
  const available = excess(initial, decimalProduct(over, number(r, "income-reduction", "fraction")));
  if (!available) return 0;
  const net = michiganNet(context.input, federal, income(context).adjustedGrossIncome);
  return Math.round(excess(available, net));
}

export function michiganRetirement(context: BaseRuleContext, personal: number) {
  const { input, program: rule } = context;
  const p = rule.params;
  const { adults, filingStatus } = input.filingUnit;
  const amount = (key: string) =>
    number(p, (filingStatus === "married-filing-jointly" ? "joint-" : "single-") + key, "USD/year");
  const age = Math.max(...adults.map(a => a.age));
  const birth = input.data.year - age;
  const first = birth < number(p, "tier-two-birth-from", "years");
  const third = birth >= number(p, "tier-three-birth-from", "years");
  let ordinary = 0,
    publicPlan = 0,
    exempt = 0;
  let safety = false;
  let uncovered = 0;
  for (const a of adults) {
    const pension = a.annualQualifyingPension;
    if (!pension) continue;
    const kind =
      a.miPension ??
      input.jurisdictionInputs.miPensionBound ??
      (input.jurisdictionInputs.ordinaryPrivatePension ? "ordinary" : undefined);
    if (!kind) throw new CoverageError("miPension", "Classify the Michigan pension for each recipient (#696)");
    if (kind === "exempt") exempt = decimalSum(exempt, pension);
    if (kind === "safety") safety = true;
    if (kind === "uncovered") uncovered++;
    if (kind === "public" || kind === "safety" || kind === "uncovered") publicPlan = decimalSum(publicPlan, pension);
    if (kind === "ordinary") ordinary = decimalSum(ordinary, pension);
  }
  const railroad = Math.round(decimalSum(...adults.map(a => a.railroadEquivalentBenefits?.taxable ?? 0)));
  const special = Math.round(exempt) + railroad;
  const limit = excess(amount("pension"), special);
  // Tier 1 and qualifying public safety plans can remove the entire public payment.
  const phaseIn = Math.min(
    Math.round(decimalSum(publicPlan, ordinary)),
    Math.max(limit, first || safety ? Math.round(publicPlan) : 0),
  );
  // Keep the personal exemption on line 9. Report only the remaining Tier 3 deduction.
  // For this program Social Security is subtracted under either election.
  const allowance = !uncovered
    ? amount("unrestricted")
    : uncovered === 1
      ? amount("uncovered")
      : number(p, "both-uncovered", "USD/year");
  const unrestricted =
    !first && adults.some(a => attainedAge(a) >= number(p, "unrestricted-age", "years"))
      ? excess(allowance, special + (third && !uncovered ? personal : 0))
      : 0;
  return (
    Math.round(taxableBenefitTotal(input.filingUnit)) +
    Math.round(exempt) +
    Math.max(phaseIn, unrestricted) +
    elderlyAmount(context)
  );
}
