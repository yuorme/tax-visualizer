import { number } from "../base/shared.ts";
import type { BaseRuleContext } from "../base/types.ts";

export function montanaSubtractions(context: BaseRuleContext) {
  const { input } = context;
  if (context.program.program !== "mt-federal-taxable-base-v2") return { seniorSubtraction: 0, railroad: 0 };
  const params = context.program.params;
  const seniorSubtraction =
    input.filingUnit.adults.filter(a => a.age >= number(params, "senior-age", "years")).length *
    number(params, "senior-subtraction", "USD/year");
  const railroad = Math.round(
    input.filingUnit.adults.reduce((sum, a) => sum + (a.railroadEquivalentBenefits?.taxable ?? 0), 0),
  );
  return { seniorSubtraction, railroad };
}
