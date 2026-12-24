import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { defaultUsScenario } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { wageEstimate } from "../../../src/us/ui/wages/estimate.ts";
import { child, year } from "../p414-midwest/production.ts";
import golden from "./golden.json" with { type: "json" };

interface Input {
  status: string;
  wages: number[];
  premium: number;
  kids?: number[];
  home?: string;
}

/** A renter as the page builds it, entering only answers the page asks for. */
function scenario({ status, wages, premium, kids = [], home = "US-NY" }: Input): UsScenario {
  const s = structuredClone(changeHome(defaultUsScenario(), home as UsScenario["home"]));
  const [adult] = s.filingUnit.adults;
  s.tenure = "renter";
  s.filingUnit.filingStatus = status as UsScenario["filingUnit"]["filingStatus"];
  s.filingUnit.adults = wages.map((grossAnnualWages, i) => ({
    ...adult,
    id: `adult-${i + 1}`,
    grossAnnualWages,
    annualHealthPremium: i ? 0 : premium,
  }));
  s.filingUnit.dependents = kids.map(age => child(age));
  return parseScenario(s);
}

function price(s: UsScenario) {
  const columns = year.jurisdictions.filter(j => j.jurisdiction === "US-NY" || j.jurisdiction === s.home);
  const bar = calculateHousehold(s, { ...year, jurisdictions: columns }).results.find(r => r.jurisdiction === "US-NY");
  assert.ok(bar);
  assert.equal(bar.tax.status, "complete", JSON.stringify(bar.tax));
  assert.ok(bar.incomeTax.status === "complete");
  const line = (id: string) => bar.tax.lines.find(l => l.id === id);
  return { bar, income: bar.incomeTax.value, line, amount: (id: string) => line(id)?.amount ?? 0 };
}
function near(actual: number | null | undefined, expected: number, label: string) {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 0.0001, `${label}: ${actual} != ${expected}`);
}

test("The hand worksheet reproduces every golden case without the engine", () => {
  assert.match(
    execFileSync("python3", ["-B", "tests/us/p1180/worksheet.py"], { encoding: "utf8" }),
    new RegExp(`^${golden.households.length} rows match`),
  );
});

for (const { id, input, expected } of golden.households)
  test(id, () => {
    const { bar, income, amount } = price(scenario(input));
    assert.equal(income.stateReturn.bases[0].taxableIncome, expected.taxable);
    near(amount("city-income"), expected.city, "city");
    near(-amount("nyc-refundable-credits"), expected.refund, "refund");
    assert.equal(amount("state-income"), expected.state);
    near(amount("federal-income"), expected.federal, "federal");
    near(bar.tax.netYearlyTax, expected.total, "total");
    // The page total and the household pipeline agree, at home and as a column.
    if (!("home" in input)) near(wageEstimate(scenario(input), year).tax?.netYearlyTax, expected.total, "page");
  });

const row = (id: string) => {
  const found = golden.households.find(r => r.id.startsWith(id));
  assert.ok(found, id);
  return found;
};

test("A refund is its own line and never a smaller deductible payment", () => {
  const { income, line, amount } = price(scenario(row("Joint, $28,000").input));
  assert.equal(line("nyc-refundable-credits")?.category, "refundable-credit");
  assert.equal(amount("city-income"), 0);
  // NY $97 less $90 plus NYC line 54 of $36 × 8,584,629 / 20,002,427.
  assert.equal(income.estimatedStateLocalIncomeTaxPaid.value, 22.450457287008224);
  assert.equal(price(scenario(row("Single, $60,000").input)).line("nyc-refundable-credits"), undefined);
});

test("Federal itemizers deduct this household's local tax", () => {
  const { income, amount } = price(scenario(row("Single, $225,000").input));
  assert.equal(income.elections.federal, "itemized-income-tax");
  near(
    income.estimatedStateLocalIncomeTaxPaid.value,
    amount("state-income") + (8286 * 8584629 + 2213 * 212603) / 20002427 + 411.91 + 31.2,
    "Schedule A",
  );
});

test("An entered percentage, including zero, still replaces the estimate at home only", () => {
  for (const input of [row("Joint, $28,000").input, row("Single, $1,000,000").input])
    for (const percent of [0, 2]) {
      const s = scenario(input);
      s.homeOverrides = { home: "US-NY", year: 2026, cityEffectivePercentOfGross: percent };
      const { line, amount } = price(s);
      near(amount("city-income"), (input.wages.reduce((a, b) => a + b) * percent) / 100, "entered");
      assert.equal(line("nyc-refundable-credits"), undefined);
      assert.ok(line("city-income")?.status !== "missing");
      assert.equal(line("city-income")?.householdLocal, undefined);
    }
});

test("Each earner's share of the wages does not change the city tax", () => {
  assert.equal(row("Joint, one earner").expected.city, row("Joint, two earners").expected.city);
});

test("The household city bill explains the weights, refund and IT-216 even at zero", () => {
  const retired = scenario({ status: "single", wages: [0], premium: 0 });
  Object.assign(retired.filingUnit.adults[0], { age: 70, annualQualifyingPension: 15000, nyPension: "ordinary" });
  // A positive charge, and two returns with no charge and a refund.
  for (const [s, positive] of [
    [scenario(row("Single, $60,000").input), true],
    [scenario(row("Joint, $28,000").input), false],
    [retired, false],
  ] as const) {
    const { line, amount } = price(s);
    assert.equal(amount("city-income") > 0, positive);
    assert.equal(amount("nyc-refundable-credits") < 0, !positive);
    const local = line("city-income");
    assert.ok(local?.status === "estimated");
    assert.equal(local.householdLocal, true);
    assert.match(
      local.assumption ?? "",
      /weight New York City tax after credits.*Yonkers.*residents.*NYC refund reduces your total separately.*full NYC child care credit .*IT-216.*state credits/,
    );
  }
  const entered = scenario(row("Single, $60,000").input);
  entered.homeOverrides = { home: "US-NY", year: 2026, cityEffectivePercentOfGross: 1 };
  assert.ok(!("assumption" in (price(entered).line("city-income") ?? {})));
});

// NY exempts the first $20,000 of an ordinary pension from age 59½. City brackets and credits move too.
test("Blank pension answers count the local tax in the $15 range", () => {
  const couple = (pension: number, first?: "exempt" | "ineligible", second = first) => {
    const s = scenario({ status: "married-filing-jointly", wages: [50000, 0], premium: 0 });
    s.filingUnit.adults.forEach((a, i) => {
      const nyPension = i ? second : first;
      Object.assign(a, { age: 70, annualQualifyingPension: pension, ...(nyPension && { nyPension }) });
    });
    const columns = year.jurisdictions.filter(j => j.jurisdiction === "US-NY");
    return calculateHousehold(s, { ...year, jurisdictions: columns }).results[0].tax.netYearlyTax;
  };
  const range = (pension: number) => {
    const totals = (["exempt", "ineligible"] as const).flatMap(a =>
      (["exempt", "ineligible"] as const).map(b => couple(pension, a, b) ?? Number.NaN),
    );
    return Math.max(...totals) - Math.min(...totals);
  };
  assert.ok(range(90) <= 15 && couple(90) !== null);
  assert.ok(range(150) > 15 && couple(150) === null);
});
