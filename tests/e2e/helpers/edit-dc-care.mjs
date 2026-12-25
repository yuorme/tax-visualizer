import assert from "node:assert/strict";
import { loadYear } from "../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";

const file = new URL("../../../dist/index.html", import.meta.url).href;
const year = loadYear(2026);
const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-DC") };
const profiles = loadProfiles(2026).profiles;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

function link({ country, year, ...draft }, advanced = []) {
  return `${file}#${new URLSearchParams({
    s: "1",
    country,
    year: String(year),
    draft: JSON.stringify(draft),
    topics: JSON.stringify({ topic: "Dependent care", advanced }),
  })}`;
}

export async function exerciseDcCare(page) {
  const params = () => new URLSearchParams(new URL(page.url()).hash.slice(1));
  const draft = () => ({ country: "US", year: 2026, ...JSON.parse(params().get("draft")) });
  const result = page.locator("#us-estimate");
  const group = n => page.getByRole("group", { name: `Schedule ELC · Dependent ${n}` });
  const settled = () => result.locator(".us-total").waitFor();
  async function open(url) {
    await page.goto("about:blank");
    await page.goto(url);
    await settled();
  }
  async function matchesEngine() {
    await result.getByRole("heading", { name: "Estimated yearly tax" }).waitFor();
    const [{ tax }] = calculateHousehold(draft(), data).results;
    assert.equal(tax.status, "complete");
    assert.equal(await result.locator(".us-total").textContent(), dollars.format(tax.netYearlyTax));
    return tax.netYearlyTax;
  }
  async function selectFacts(child, { month = "10", subsidy = "false", claimant = "false" } = {}) {
    await child.getByLabel("Birth month", { exact: true }).selectOption(month);
    await child.getByLabel("District child care subsidy", { exact: true }).selectOption(subsidy);
    await child.getByLabel("Schedule ELC claim by another taxpayer", { exact: true }).selectOption(claimant);
  }
  const apply = child => child.getByRole("button", { name: "Apply Schedule ELC" }).click();
  const fits = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        Array.from(document.querySelectorAll("#us-dc-care-forms :is(select,input,button)")).every(el => {
          const { width, left, right } = el.getBoundingClientRect();
          return width === 0 || (left >= 0 && right <= innerWidth);
        }),
    );

  const scenario = profileScenario(
    profiles.find(p => p.id === "hoh-child-care"),
    "renter",
    "US-DC",
  );
  delete scenario.filingUnit.dependents[0].dcChildCare;
  scenario.housingSubsidyStatus = "unsubsidized";
  scenario.household.monthlyQualifyingRent = 1800;
  scenario.household.qualifyingRentMonths = 12;
  await open(link(scenario));
  assert.equal(await result.getByRole("heading", { name: "Known yearly tax subtotal" }).count(), 1);
  assert.match(await result.textContent(), /birth month, subsidy and claimant facts/);
  await page.getByRole("button", { name: "Show Schedule ELC · Dependent 1" }).click();
  const first = group(1);
  assert.equal(
    await first.getByLabel("Birth month", { exact: true }).evaluate(el => el === document.activeElement),
    true,
  );
  assert.equal(await first.locator(".us-origin").textContent(), "Default");
  await first.getByRole("button", { name: "About child facts" }).focus();
  assert.match(await page.locator("#tip").textContent(), /at most \$15/);
  await page.keyboard.press("Escape");
  await selectFacts(first);
  await apply(first);
  await settled();
  assert.match(await result.textContent(), /Itemize the child's care payments/);
  await first.getByLabel("Schedule ELC payments", { exact: true }).selectOption("itemize");
  await first.getByLabel("Service month", { exact: true }).selectOption("8");
  await first.getByLabel("Qualified DC facility", { exact: true }).selectOption("true");
  await first.getByLabel("Amount paid (USD)", { exact: true }).fill("2000");
  assert.equal(await fits(), true, "Schedule ELC inputs fit in the viewport");
  await apply(first);
  const eligible = await matchesEngine();
  assert.equal(await first.locator(".us-origin").textContent(), "User-entered");
  const saved = page.url();
  const declaration = {
    birthMonth: 10,
    receivedDistrictSubsidy: false,
    claimedByAnotherTaxpayer: false,
    payments: [{ qualifiedDcFacility: true, serviceMonth: 8, amountPaid: 2000 }],
  };
  assert.deepEqual(draft().filingUnit.dependents[0].dcChildCare, declaration);
  await open(saved);
  assert.equal(await matchesEngine(), eligible);
  assert.equal(await first.getByLabel("Birth month", { exact: true }).inputValue(), "10");
  assert.equal(await first.getByLabel("Amount paid (USD)", { exact: true }).inputValue(), "2000");
  await page.selectOption("#us-home", "US-TX");
  await settled();
  assert.equal(await first.count(), 0);
  await page.selectOption("#us-home", "US-DC");
  assert.equal(await matchesEngine(), eligible);
  await first.getByLabel("District child care subsidy", { exact: true }).selectOption("true");
  await apply(first);
  assert.equal((await matchesEngine()) - eligible, 1225);
  await first.getByRole("button", { name: "Clear Schedule ELC" }).click();
  await settled();
  assert.equal(await first.locator(".us-origin").textContent(), "Default");
  assert.match(await result.textContent(), /birth month, subsidy and claimant facts/);

  // Start from a saved default and remove the federal claim while Schedule ELC still needs payments.
  await selectFacts(first);
  await apply(first);
  await page.getByRole("button", { name: "Clear dependent care", exact: true }).click();
  await settled();
  assert.equal(draft().filingUnit.dependentCare, undefined);
  assert.match(await result.textContent(), /Itemize the child's care payments/);
  await first.getByLabel("Schedule ELC payments", { exact: true }).selectOption("itemize");
  await first.getByLabel("Service month", { exact: true }).selectOption("7");
  await first.getByLabel("Qualified DC facility", { exact: true }).selectOption("true");
  await first.getByLabel("Amount paid (USD)", { exact: true }).fill("1700");
  assert.equal(await fits(), true);
  await first.getByRole("button", { name: "Clear Schedule ELC" }).click();
  await settled();
  assert.equal(draft().filingUnit.dependents[0].dcChildCare, undefined);
  await page.click("#us-topic-care-add");
  await page.fill("#us-topic-care-expenses-1", "0");
  await page.locator("#us-topic-care-expenses-1").blur();
  await selectFacts(first);
  await first.getByLabel("Schedule ELC payments", { exact: true }).selectOption("itemize");
  await first.getByLabel("Service month", { exact: true }).selectOption("7");
  await first.getByLabel("Qualified DC facility", { exact: true }).selectOption("true");
  await first.getByLabel("Amount paid (USD)", { exact: true }).fill("1700");
  await apply(first);
  await matchesEngine();
  assert.equal(draft().filingUnit.dependentCare.persons[0].netExpenses, 0);
  assert.equal(draft().filingUnit.dependents[0].dcChildCare.payments[0].amountPaid, 1700);

  // Saved itemization stays in the federal entry. A second child can declare their own claimant facts.
  const joint = profileScenario(
    profiles.find(p => p.id === "mfj-child-care"),
    "renter",
    "US-DC",
  );
  delete joint.filingUnit.dependents[0].dcChildCare;
  joint.filingUnit.dependentCare.persons[0].netExpenses = [
    { serviceMonth: 7, qualifiedDcFacility: true, amountPaid: 7000 },
  ];
  await open(link(joint, ["Dependent care"]));
  assert.equal(await group(2).count(), 0, "the five-year-old's care does not use Schedule ELC");
  assert.equal(await first.getByLabel("Schedule ELC payments", { exact: true }).count(), 0);
  await page.fill("#us-dependent-age-2", "3");
  await page.locator("#us-dependent-age-2").blur();
  // Care at 5 doesn't fit a year-end age of 3, so the page asks for that age instead of changing it.
  assert.match(await page.locator("#us-unfinished").textContent(), /isn’t finished/);
  await page.fill("#us-topic-care-age-2", "3");
  await page.locator("#us-topic-care-age-2").blur();
  await group(2).waitFor();
  await selectFacts(first, { month: "5" });
  await apply(first);
  await settled();
  assert.match(await result.textContent(), /birth month, subsidy and claimant facts/);
  await selectFacts(group(2), { claimant: "true" });
  await apply(group(2));
  await matchesEngine();
  assert.equal(await fits(), true, "the two-dependents editor fits in the viewport");
  assert.deepEqual(
    draft().filingUnit.dependentCare.persons[0].netExpenses,
    joint.filingUnit.dependentCare.persons[0].netExpenses,
  );
}
