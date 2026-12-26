import type { UsScenario } from "../../contracts/household.ts";
import type { FederalData } from "../../data/schema.ts";
import { calculateWageBases } from "../federal/index.ts";
import { covered, group, program } from "../federal/parameters.ts";
import { benefitStatements, benefitWorksheet, seniorProgram, taxableBenefitTotal } from "../federal/seniors.ts";
import { decimalProduct, decimalSum, totalIncomeWages } from "../wage-arithmetic.ts";
import { type AssumedAnswer, disclosure } from "./senior-answers.ts";

// Called on the parsed calculation copy, before the IRS spending table. Compute
// one joint line 6b, then allocate only its unreported balance, in cents.
export function visitorBenefits(s: UsScenario, data: FederalData, visitor: boolean) {
  const unit = s.filingUnit;
  const answers: AssumedAnswer[] = [];
  // A reported nontaxable amount reserves the rest of that statement first.
  // Allocate ties in a stable order so even a rounding cent stays with the same person.
  const pending = unit.adults
    .flatMap(a => (a.unfiledSocialSecurity ? [{ id: a.id, ...a.unfiledSocialSecurity }] : []))
    .sort(
      (a, b) => Number(a.nontaxable === undefined) - Number(b.nontaxable === undefined) || a.id.localeCompare(b.id),
    );
  const shares = new Map<string, number>();
  let remaining = 0;
  const gross = decimalSum(...pending.map(b => b.gross));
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
      const filed = taxableBenefitTotal(unit);
      const net = Math.max(0, decimalSum(...known, gross));
      const taxable = Math.round(rule.value.taxableAtNet(net, other));
      const room = decimalSum(...pending.map(b => decimalSum(b.gross, -(b.nontaxable ?? 0))));
      // If entered exempt amounts imply repayments, the combined Box 5
      // can support only T <= rate * (T + exempt). Respect whole-dollar
      // worksheet rounding before applying this bound.
      const exempt = decimalSum(...known, -filed, ...pending.map(b => b.nontaxable ?? b.gross));
      const rate = rule.value.upperRate;
      const supported = Math.round(decimalProduct(rate, decimalSum(taxable, exempt)));
      const joint = taxable <= supported ? taxable : Math.round(decimalProduct(rate, exempt) / decimalSum(1, -rate));
      // If available room clips a rounded line to fractional dollars,
      // the filed validation uses the exact cap, without whole-dollar rounding.
      const capacity = decimalSum(filed, room);
      const target =
        joint > capacity && !Number.isInteger(capacity)
          ? Math.min(capacity, Math.floor(decimalProduct(rate, net, 100)) / 100)
          : Math.min(joint, capacity);
      remaining = Math.max(0, Math.round(decimalSum(target, -filed) * 100));
    }
    let weight = gross;
    for (const b of pending) {
      const cents =
        b.nontaxable === undefined
          ? weight
            ? Math.round((remaining * b.gross) / weight)
            : 0
          : Math.round(decimalSum(b.gross, -b.nontaxable) * 100);
      const share = Math.min(remaining, cents, Math.round(b.gross * 100));
      shares.set(b.id, share / 100);
      remaining -= share;
      weight = decimalSum(weight, -b.gross);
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
      const taxable = shares.get(a.id) ?? 0;
      a.socialSecurityBenefits = { ...annual, taxable };
      delete a.unfiledSocialSecurity;
      answer(
        "Taxable",
        taxable,
        worksheet ? "federal worksheet, entered portions first, balance by gross" : "no taxable benefits",
      );
    }
    const b = a.socialSecurityBenefits;
    if (b && b.nontaxable === undefined && (annual || visitor) && !unit.excessBenefitRepayment) {
      b.nontaxable = decimalSum(b.gross, -b.taxable);
      answer("Nontaxable", b.nontaxable, "gross minus taxable, no repayments");
    }
  }
  return answers;
}
