// Print the same review inputs on either engine revision. See p954-md-filing.md.
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { calculateStateBase } from "../../../src/us/engine/state/base/index.ts";
import { federalLines } from "../../../src/us/engine/state/base/shared.ts";
import { careEndpoint, careOwner, data, filed, filedCare, options, owner, settle } from "./returns.ts";
import golden from "./review.json" with { type: "json" };

function result(input: ReturnType<typeof filed>) {
  const base = calculateStateBase(input, options);
  return base.status === "complete" ? settle(input, base.value[0]).annual : base.gaps.map(g => g.path).join();
}

function household(s: ReturnType<typeof owner>) {
  const { tax, incomeTax } = calculateHousehold(s, data).results[0];
  if (incomeTax.status === "incomplete") return incomeTax.gaps.map(g => g.path).join();
  return tax.status === "complete" ? tax.netYearlyTax.toFixed(2) : tax.gaps.map(g => g.path).join();
}

for (const preliminary of [true, false]) {
  const pass = preliminary ? "preliminary" : "final";
  for (const row of golden.filed) {
    const s = owner([row.wages]);
    s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 2000, nontaxable: 22000 };
    const input = filed(s, preliminary, 19000);
    const omitted = result(input);
    federalLines(input).additionalLines = { federalGrossIncome: row.gross };
    console.log(pass, "Allegany", row.wages, { omitted, supplied: result(input) });
  }
  for (const ira of [0, 1]) {
    const input = filedCare(preliminary, ira);
    const omitted = result(input);
    const federal = federalLines(input);
    federal.additionalLines = { ...federal.additionalLines, federalGrossIncome: golden.joint.agi + ira };
    console.log(pass, "Montgomery IRA", ira, {
      omitted,
      supplied: result(input),
      endpoints: [0, 1200].map(line => careEndpoint(input, ira === 0, line).annual),
    });
  }
}

const original = careOwner();
original.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 6924.5, nontaxable: 17075.5 };
console.log("Montgomery original input", household(original), "Worksheet 1 input", household(careOwner()));

for (const kind of [undefined, "unclassified", "railroad", "ordinary"] as const) {
  const s = owner([golden.pension.wages]);
  const adult = s.filingUnit.adults[0];
  adult.annualQualifyingPension = golden.pension.pension;
  if (kind) adult.mdPension = kind;
  console.log(
    "Allegany pension",
    kind ?? "omitted",
    household(s),
    ...[true, false].map(preliminary => result(filed(s, preliminary, 18150))),
  );
}

// Read-only controls for the separately tracked above-floor payer question.
for (const care of [801, 2000]) {
  const s = careOwner(1);
  s.filingUnit.adults[0].socialSecurityBenefits = { gross: 24000, taxable: 7572.5, nontaxable: 16427.5 };
  s.filingUnit.dependentCare = { persons: [{ personId: "child-5", ageAtCare: 5, netExpenses: care }] };
  const input = filed(s, false, 41422.5, { careExpenseBasis: care, dependentCareCredit: 156 });
  Object.assign(federalLines(input), { earnedIncomeCredit: 2787, taxBeforeCredits: 156, netIncomeTax: -4487 });
  console.log(
    "No IRA, care",
    care,
    household(s),
    [2000 - care, 1200].map(line => careEndpoint(input, false, line).annual),
  );
}
