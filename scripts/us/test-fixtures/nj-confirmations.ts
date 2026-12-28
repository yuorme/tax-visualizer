import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import type { UsYearData } from "../../../src/us/data/schema.ts";
import { fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import { productionYear } from "./production-year.ts";
import { confirmationTopic, owner, propertyPrices } from "./property.ts";

const view = viewSchema.parse({});

// Re-enter every editable NJ answer, including prerequisites. Visit every
// reachable prefix through length three and a complete confirmation. Orders
// that produce the exact same draft can reuse its deterministic price.
function confirmNj(s: UsScenario, year: UsYearData) {
  // Orders converge within one starting household. Release its returns before the next.
  const price = propertyPrices(() => year);
  const initial = price(s);
  const levy = initial.display?.annualOwnerTax;
  assert.ok(levy?.status === "available");
  const bill = String(Math.round(levy.value));
  const entries = new Map([["annualPropertyBill", bill]]);
  for (const a of initial.answers) {
    if (!a.control) continue;
    const value =
      a.control === "annualPropertyBill" || a.effective === "Home bill"
        ? bill
        : a.reliefChoice
          ? String(a.reliefChoice === "Yes")
          : a.effective === "No"
            ? "false"
            : /^\$([\d,.]+)/.exec(a.effective)?.[1].replaceAll(",", "");
    assert.ok(value, JSON.stringify(a));
    entries.set(a.control, value);
  }
  const seen = new Set<string>();
  function visit(before: UsScenario, left: string[], order: string[]) {
    let reachable = false;
    for (const key of left) {
      if (key === "njTaxableRecovery" && !before.filingUnit.njPropertyPayments) continue;
      const draft = structuredClone(before);
      const topic = confirmationTopic(key);
      const field = fieldsFor(topic, draft, view).find(f => f.id === key);
      assert.ok(field?.set, key);
      const value = entries.get(key);
      assert.ok(value);
      field.set(value);
      const next = [...order, key];
      reachable = true;
      const id = JSON.stringify(draft);
      if (!seen.has(id)) {
        seen.add(id);
        const result = price(draft);
        const tolerance = next.includes("annualPropertyBill") && !initial.display?.seniorLaunchParcel ? 500 : 0;
        const delta = Math.round(Number(result.total) * 100) - Math.round(Number(initial.total) * 100);
        assert.ok(Math.abs(delta) <= tolerance, `${id} ${next} ${initial.total} -> ${result.total}`);
        assert.equal(result.recovery, initial.recovery, id);
        assert.equal(result.sales, initial.sales, id);
      }
      if (left.length > 1 && (next.length < 3 || next.every((k, i) => k === [...entries.keys()][i])))
        visit(
          draft,
          left.filter(k => k !== key),
          next,
        );
    }
    assert.ok(reachable, JSON.stringify(left));
  }
  visit(s, [...entries.keys()], []);
}

// Keep the expensive PAS example independent of the other joint returns.
const jointAges = [[25, 62], [35, 65, 75], [70]];
const ages = jointAges.flat().sort((a, b) => a - b);

export function confirmOwnerHistory(
  status: "single" | "married-filing-jointly" | "head-of-household",
  group?: 0 | 1 | 2,
) {
  test(`NJ ${status} confirms the displayed owner history in every order`, () => {
    const year = productionYear(2026);
    // Rotate through both sides of the ANCHOR cap, Worksheet H ceiling,
    // standard deduction, SALT cap and $50,000 sales band. Include the
    // PAS example's different relation between home value and levy.
    const wages = [30000, 48500, 49000, 49500, 50000, 100000, 150000, 150001, 168268, 172475, 200000];
    const standard = status === "single" ? 16100 : status === "head-of-household" ? 24150 : 32200;
    for (const age of group === undefined ? ages : jointAges[group]) {
      const rate = age === 70 ? 9000 / 530800 : 23015962900 / 1436187203700;
      const centers = [1000, 1500, 4500, 15000, standard - 885.16, standard, 40400 - 885.16, 40015, 40400];
      for (const [i, cash] of [undefined, 0, 500, 1500].entries()) {
        for (const [j, center] of centers.entries()) {
          for (const side of [-1, 0, 1]) {
            const pay = wages[(age + i + 3 * j + side) % wages.length];
            const s = owner("NJ", 0, pay, age);
            delete s.homeOverrides;
            s.household.homeValue = Math.round((center + side) / rate);
            const u = s.filingUnit;
            u.filingStatus = status;
            u.adults[0].annualHealthPremium = 0;
            if (cash !== undefined) u.njPropertyPayments = cash;
            if (status === "married-filing-jointly") {
              const second = Math.floor(pay / 3);
              u.adults[0].grossAnnualWages -= second;
              u.adults.push({ ...u.adults[0], id: "adult-2", grossAnnualWages: second });
            } else if (status === "head-of-household") {
              u.dependents.push({
                id: "child-1",
                age: 4,
                eligibleSsn: true,
                monthsInHome: 12,
                relationship: "child",
                fullTimeStudent: false,
                permanentlyDisabled: false,
                eitcQualifyingChild: true,
                childTaxCreditQualifyingChild: true,
                otherDependentCreditEligible: false,
              });
            }
            confirmNj(s, year);
          }
        }
      }
    }
  });
}
