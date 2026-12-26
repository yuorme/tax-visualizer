import type { UsScenario } from "../../contracts/household.ts";
import type { FederalData } from "../../data/schema.ts";
import { calculateWageBases } from "../federal/index.ts";
import { covered, group, program } from "../federal/parameters.ts";
import { benefitStatements, benefitWorksheet, seniorProgram, taxableBenefitTotal } from "../federal/seniors.ts";
import { decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import { type AssumedAnswer, disclosure } from "./senior-answers.ts";

// Called on the parsed calculation copy, before the IRS spending table. Compute
// one joint line 6b, then allocate only its unreported balance, in cents.
export function visitorBenefits(s: UsScenario, data: FederalData, visitor: boolean) {
  const unit = s.filingUnit;
  const answers: AssumedAnswer[] = [];
  const pending = unit.adults.flatMap(a => a.unfiledSocialSecurity ?? []);
  let remaining = 0;
  let gross = decimalSum(...pending.map(b => b.gross));
  let worksheet = false;
  if (gross) {
    const workers = calculateWageBases(s, data);
    const rule = covered(() => {
      const p = program(data, "incomeTax", seniorProgram, unit.filingStatus).params;
      return benefitWorksheet(group(p["social-security-taxability"], "social-security-taxability"), unit);
    });
    if (rule.status === "complete" && workers.status === "complete") {
      worksheet = true;
      const known = benefitStatements(unit).map(b =>
        b.nontaxable === undefined ? b.gross : decimalSum(b.taxable, b.nontaxable),
      );
      const other = decimalSum(
        totalIncomeWages(workers.value),
        ...unit.adults.map(a => a.annualQualifyingPension ?? 0),
      );
      const filed = Math.round(taxableBenefitTotal(unit) * 100);
      // With a reported nontaxable share, Box 5 includes only that share
      // plus its inferred taxable portion. Start at zero and stop when the
      // rounded worksheet agrees. With just gross, one pass suffices.
      let estimate = 0;
      for (;;) {
        const net = decimalSum(
          ...known,
          ...pending.map(b =>
            b.nontaxable === undefined
              ? b.gross
              : Math.min(b.gross, decimalSum(b.nontaxable, Math.round((estimate * b.gross) / gross) / 100)),
          ),
        );
        const taxable = rule.value.taxableAtNet(Math.max(0, net), other);
        remaining = Math.max(0, Math.min(Math.round(gross * 100), Math.round(taxable) * 100 - filed));
        if (remaining === estimate || pending.every(b => b.nontaxable === undefined)) break;
        estimate = remaining;
      }
    }
  }
  for (const [i, a] of unit.adults.entries()) {
    const annual = a.unfiledSocialSecurity;
    const answer = (part: "Taxable" | "Nontaxable", amount: number, basis: string) =>
      answers.push(
        disclosure(
          `socialSecurity${part}-${i + 1}`,
          `Earner ${i + 1} ${part.toLowerCase()} Social Security benefits (USD)`,
          `$${amount.toLocaleString("en-US")} (${basis})`,
          "Retirement",
        ),
      );
    if (annual) {
      const available = decimalSum(annual.gross, -(annual.nontaxable ?? 0));
      const cents = gross ? Math.min(Math.round(available * 100), Math.round((remaining * annual.gross) / gross)) : 0;
      remaining -= cents;
      gross = decimalSum(gross, -annual.gross);
      a.socialSecurityBenefits = { ...annual, taxable: cents / 100 };
      delete a.unfiledSocialSecurity;
      answer("Taxable", cents / 100, worksheet ? "federal worksheet, split by gross benefits" : "no taxable benefits");
    }
    const b = a.socialSecurityBenefits;
    if (b && b.nontaxable === undefined && (annual || visitor) && !unit.excessBenefitRepayment) {
      b.nontaxable = decimalSum(b.gross, -b.taxable);
      answer("Nontaxable", b.nontaxable, "gross minus taxable, no repayments");
    }
  }
  return answers;
}
