import assert from "node:assert/strict";
import test from "node:test";
import { amount, assembledYear, column, fields, params, programs } from "./data-helpers.ts";

test("all13 jurisdictions retain sourced dependent-care and narrow-population entries disabled at launch", () => {
  const year = assembledYear();
  for (const j of year.jurisdictions) {
    const inventory = [
      ...programs(j.incomeTax.base),
      ...programs(j.incomeTax.credits),
      ...programs(j.housingCredits),
    ].filter(p => p.params["inventory-category"]);
    for (const category of ["dependent-care", "narrow-population"]) {
      assert.ok(
        inventory.some(p => p.params["inventory-category"] === category),
        `${j.jurisdiction}/${category}`,
      );
    }
    for (const p of inventory) {
      assert.equal(p.params["model-enabled"], false, p.id);
      assert.equal(p.params["model-status"], "not-yet-modelled", p.id);
      assert.ok(p.evidence.sources.length, p.id);
      for (const id of p.evidence.sources) assert.ok(year.sources[id], `${p.id}/${id}`);
    }
  }
});

test("care inventory preserves2026 changes and complete retained schedules without enabling calculations", () => {
  const co = params(column("CO").incomeTax.credits, "co-dependent-care-credit-unmodelled");
  assert.equal(amount(co["fraction-of-federal-eligible-credit"]), 0.7);
  assert.equal(co["federal-liability-limit-applies"], false);
  assert.equal(amount(co["agi-maximum"]), 60000);
  const az = params(column("AZ").incomeTax.base, "az-dependent-care-subtraction-unmodelled");
  assert.equal(amount(az["expense-rate"]), 1);
  assert.equal(az["subtract-federal-credit"], true);
  const id = params(column("ID").incomeTax.base, "id-dependent-care-deduction-unmodelled");
  assert.equal(amount(id["expense-cap"]), 12000);
  const hi = params(column("HI").incomeTax.credits, "hi-dependent-care-credit-unmodelled");
  assert.equal(amount(hi["expense-cap-one"]), 10000);
  assert.equal(amount(hi["expense-cap-two-or-more"]), 20000);
  assert.ok(Array.isArray(hi["expense-rates"]));
  assert.deepEqual(hi["expense-rates"].map(amount), [0.25, 0.24, 0.23, 0.22, 0.21, 0.2, 0.15]);
  const or = params(column("OR").incomeTax.credits, "or-working-family-dependent-care-credit-unmodelled");
  assert.ok(Array.isArray(or["percentage-matrix-a-through-y"]));
  assert.equal(or["percentage-matrix-a-through-y"].length, 25);
  const rowJ = fields(or["percentage-matrix-a-through-y"][9]);
  assert.equal(rowJ.row, "J");
  assert.ok(Array.isArray(rowJ.rates));
  assert.deepEqual(rowJ.rates.map(amount), [0.75, 0.73, 0.7, 0.7, 0.55]);
  assert.ok(Array.isArray(or["poverty-guidelines-household-two-through-eight"]));
  assert.deepEqual(
    or["poverty-guidelines-household-two-through-eight"].map(amount),
    [21640, 27320, 33000, 38680, 44360, 50040, 55720],
  );
  const ca = params(column("CA").incomeTax.credits, "ca-dependent-care-credit-unmodelled");
  assert.ok(Array.isArray(ca["federal-style-rates"]));
  assert.equal(ca["federal-style-rates"].length, 16);
  assert.equal(amount(ca["federal-style-rates"][0]), 0.35);
  const mt = params(column("MT").incomeTax.credits, "mt-dependent-care-credit-unmodelled");
  assert.equal(amount(mt["new-credit"]), 0);
  assert.equal(amount(mt["legacy-carryforward-years"]), 5);
});

test("targeted credit inventory keeps official caps and indexed estimates separate", () => {
  const ca = params(column("CA").incomeTax.credits, "ca-joint-custody-credit-unmodelled");
  assert.equal(amount(ca.maximum), 631);
  assert.ok(ca.maximum && typeof ca.maximum === "object" && "evidence" in ca.maximum);
  assert.equal(ca.maximum.evidence.estimated, false);
  assert.equal(ca.maximum.evidence.basis, "published");
  assert.ok(ca.maximum.evidence.sources.includes("p4-w-ca-2026-manual"));
  const senior = params(column("CA").incomeTax.credits, "ca-senior-head-household-credit-unmodelled");
  assert.equal(amount(senior.maximum), 1923);
  assert.equal(amount(senior["agi-maximum"]), 102006);
  for (const key of ["maximum", "agi-maximum"]) {
    const datum = senior[key];
    assert.ok(datum && typeof datum === "object" && "evidence" in datum);
    assert.equal(datum.evidence.estimated, false);
    assert.equal(datum.evidence.basis, "published");
    assert.ok(datum.evidence.sources.includes("p4-w-ca-2026-manual"));
  }
  const foster = params(column("MT").incomeTax.credits, "mt-adoption-credit-unmodelled");
  assert.equal(amount(foster["foster-care-adoption"]), 7500);
  assert.equal(amount(foster["other-adoption"]), 5000);
  const choice = params(column("ID").incomeTax.credits, "id-parental-choice-credit-unmodelled");
  assert.equal(amount(choice["per-eligible-child"]), 5000);
  assert.equal(amount(choice["per-child-with-disability"]), 7500);
  const qco = params(column("AZ").incomeTax.credits, "az-qco-credit-unmodelled");
  assert.equal(amount(fields(qco.maximum).single), 506);
  assert.equal(amount(fields(qco.maximum)["married-filing-jointly"]), 1009);
  const careWorker = params(column("CO").incomeTax.credits, "co-qualified-care-worker-credit-unmodelled");
  assert.equal(amount(careWorker["per-qualified-worker"]), 1200);
  assert.equal(amount(careWorker["minimum-hours"]), 720);
  const disability = params(column("CO").incomeTax.credits, "co-disability-assistance-credit-unmodelled");
  assert.ok(Array.isArray(disability.amounts));
  assert.deepEqual(disability.amounts.map(amount), [1230, 1020, 820, 610, 410]);
  assert.equal(amount(disability["inflation-factor"]), 1.023);
  const preceptor = params(column("CO").incomeTax.credits, "co-health-care-preceptor-credit-unmodelled");
  assert.equal(amount(preceptor.maximum), 6000);
  assert.equal(amount(preceptor["carryforward-years"]), 5);
  const retirement = params(column("OR").incomeTax.credits, "or-retirement-income-credit-unmodelled");
  assert.equal(amount(retirement["minimum-age"]), 62);
  assert.equal(
    amount(fields(retirement["pension-cap-before-reductions"]).single) * amount(retirement["credit-rate"]),
    675,
  );
});

test("OR rural volunteer EMS inventory retains enacted2026 maximum1000 and stays disabled", () => {
  const program = programs(column("OR").incomeTax.credits).find(p => p.id === "or-rural-ems-credit-unmodelled");
  assert.ok(program);
  assert.equal(program.params["model-enabled"], false);
  assert.equal(amount(program.params.maximum), 1000);
  const maximum = program.params.maximum;
  assert.ok(maximum && typeof maximum === "object" && "evidence" in maximum);
  assert.equal(maximum.evidence.basis, "published");
  assert.equal(maximum.evidence.estimated, false);
  assert.ok(maximum.evidence.sources.includes("p4-w-or-ems-2026"));
  assert.match(String(program.params.rule), /1000/);
  assert.equal(program.params.refundable, false);
});

test("AZ four donation credit inventories retain five succeeding years of unused-credit carryforward", () => {
  for (const id of [
    "az-qco-credit-unmodelled",
    "az-foster-charity-credit-unmodelled",
    "az-original-school-tuition-credit-unmodelled",
    "az-switcher-school-tuition-credit-unmodelled",
  ]) {
    const p = params(column("AZ").incomeTax.credits, id);
    assert.equal(p["model-enabled"], false);
    assert.equal(amount(p["carryforward-years"]), 5, id);
    const carry = p["carryforward-years"];
    assert.ok(carry && typeof carry === "object" && "evidence" in carry);
    assert.ok(carry.evidence.sources.includes("p4-w-az-credit-carryforwards"));
    assert.equal(carry.evidence.estimated, true); // Final2025 procedure continued into2026.
  }
});

test("NM disabled care inventory requires both joint filers employed except for a disabled spouse", () => {
  const p = params(column("NM").incomeTax.credits, "nm-child-day-care-credit-unmodelled");
  assert.equal(p["model-enabled"], false);
  assert.equal(p["joint-filers-both-gainfully-employed"], true);
  assert.equal(p["joint-filer-disabled-spouse-exception"], true);
  assert.match(String(p["employment-period"]), /Part of the tax year/);
  const employmentEligible = (employed: boolean[], disabled: boolean[]) =>
    employed.every((works, i) => works || (p["joint-filer-disabled-spouse-exception"] && disabled[i]));
  assert.equal(employmentEligible([true, true], [false, false]), true);
  assert.equal(employmentEligible([true, false], [false, false]), false);
  assert.equal(employmentEligible([true, false], [false, true]), true);
  assert.equal(employmentEligible([false, true], [true, false]), true);
});
