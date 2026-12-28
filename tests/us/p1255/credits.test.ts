import assert from "node:assert/strict";
import test from "node:test";
import { wageEdit } from "../../../scripts/us/test-fixtures/ordinary-edits.ts";
import { household } from "../../../scripts/us/test-fixtures/ordinary-households.ts";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { creditAssumption, manualCredit } from "../../../src/us/ui/wages/credits.ts";
import { wageComparison } from "../../../src/us/ui/wages/estimate.ts";

const other = "otherDependentCreditEligible";
const child = "childTaxCreditQualifyingChild";
const earned = "eitcQualifyingChild";

test("the note uses the accepted credit links for this person and disappears after an explicit No", async t => {
  const unit = household([47000], [40], [6, 70]).filingUnit;
  Object.assign(unit.dependents[1], { relationship: "other", monthsInHome: 0, [child]: false, [earned]: false });
  const selected: string[] = [];
  const answers = new Map(
    [child, other, earned].map(key => [`button[data-control="us-${key}-2"]`, { click: () => selected.push(key) }]),
  );
  class Element {
    children: Element[] = [];
    dataset: Record<string, string> = {};
    hidden = false;
    textContent = "";
    onclick?: () => void;
    append(...nodes: (Element | string)[]) {
      this.children.push(...nodes.filter(node => typeof node !== "string"));
    }
    setAttribute() {}
    remove() {
      list.children = list.children.filter(node => node !== this);
    }
    querySelectorAll() {
      return this.children;
    }
    querySelector(id: string) {
      return answers.get(id);
    }
  }
  const list = new Element();
  const needs = new Element();
  const roots = new Map([
    ["us-assumed-list", list],
    ["us-needs", needs],
  ]);
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { getElementById: (id: string) => roots.get(id), createElement: () => new Element() },
  });
  async function draw() {
    needs.children = [];
    const explanation = new Element();
    explanation.textContent = creditAssumption(unit, 1)?.description ?? "";
    list.children = [explanation];
    await Promise.resolve();
    assert.ok(list.children.every(row => row.hidden));
  }
  await draw();
  assert.equal(needs.children.length, 1);
  const [link, info] = needs.children[0].children;
  assert.equal(link.textContent, "Dependent 2 · Credits left off");
  assert.match(info.dataset.tip, /separate home.*short stay.*disability/);
  link.onclick?.();
  assert.deepEqual(selected, [other]);
  answers.delete(`button[data-control="us-${earned}-2"]`);
  await draw();
  assert.equal(needs.children.length, 0);
});

test("only untouched claims with a possible manual credit need a note", () => {
  const unit = household([600000], [38], [70, 16, 40, 22, 7, 0]).filingUnit;
  for (const d of unit.dependents) {
    d[child] = false;
    d[earned] = false;
  }
  const [parent, teen, sibling, student, answered, baby] = unit.dependents;
  Object.assign(parent, { relationship: "other", monthsInHome: 0, grossIncome: 5299 });
  assert.equal(manualCredit(unit, 0), other);
  assert.equal(creditAssumption(unit, 0, false), undefined);
  parent.grossIncome = 5300;
  assert.equal(manualCredit(unit, 0), undefined);
  parent.grossIncome = 0;
  parent.providedOverHalfOwnSupport = true;
  assert.equal(manualCredit(unit, 0), undefined);
  Object.assign(teen, { monthsInHome: 6, grossIncome: 9000 });
  assert.equal(manualCredit(unit, 1), child);
  teen.eligibleSsn = false;
  assert.equal(manualCredit(unit, 1), other);
  Object.assign(sibling, { relationship: "sibling", permanentlyDisabled: true, grossIncome: 20000 });
  assert.equal(manualCredit(unit, 2), other);
  sibling.providedOverHalfOwnSupport = true;
  assert.equal(manualCredit(unit, 2), earned);
  Object.assign(student, { monthsInHome: 4, grossIncome: 7500, fullTimeStudent: true });
  assert.equal(manualCredit(unit, 3), other);
  student.fullTimeStudent = false;
  assert.equal(manualCredit(unit, 3), undefined);
  answered.monthsInHome = 2;
  for (const key of [child, other, earned] as const) {
    answered[key] = true;
    assert.equal(manualCredit(unit, 4), undefined);
    answered[key] = false;
  }
  baby.monthsInHome = 0;
  assert.equal(manualCredit(unit, 5), undefined);
});

test("Mississippi head supporting a parent elsewhere can claim the credit without changing residence", () => {
  const s = household([47000], [40], [70]);
  s.home = "US-MS";
  s.tenure = "renter";
  s.household = { annualTaxableSpending: 0, annualMiles: 0, monthlyQualifyingRent: 0 };
  s.filingUnit.filingStatus = "head-of-household";
  s.filingUnit.adults[0].annualHealthPremium = 0;
  const facts = { "relationship-1": "other", "months-1": 0, "dependent-income-1": 0 };
  const data = productionYear(2026);
  // #1255. Payroll $3,595.50, federal $2,391, MS $1,148. Claiming the
  // parent saves $500 federal and 4% of the $1,500 state exemption.
  for (const [claim, total] of [
    [undefined, 7134.5],
    [true, 6574.5],
  ] as const) {
    const scenario = wageEdit(s, claim ? { ...facts, "otherDependentCreditEligible-1": true } : facts);
    const before = structuredClone(scenario);
    assert.equal(manualCredit(scenario.filingUnit, 0), claim ? undefined : other);
    const { home } = wageComparison({ scenario }, data, ["US-DC"]);
    assert.equal(home.status, "available");
    assert.equal(home.tax.netYearlyTax, total);
    assert.deepEqual(scenario, before);
  }
});
