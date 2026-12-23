// Oregon Workers' Benefit Fund entries behind the publication check (#906). Expected totals are worked out by hand in
// docs/verification/2026/us/p736-or.md#worker-hours-check.
import assert from "node:assert/strict";
import test from "node:test";
import type { UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import type { PublicationProfilesFile } from "../../../src/us/data/schema.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { checkJurisdiction, profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { oregonHoursFindings, unansweredHoursReason } from "../../../src/us/publication/oregon-hours.ts";
import { applyTopicPending, FieldError } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";
import golden from "./golden.json" with { type: "json" };

const data = loadYear(2026);
const launch = loadProfiles(2026);
const index = data.jurisdictions.findIndex(j => j.jurisdiction === "US-OR");
const [oklahoma, oregon] = data.jurisdictions.slice(index - 1, index + 1);
const columns = { ...data, jurisdictions: [oklahoma, oregon] };
const line = "or-workers-benefit-fund";
// The hand lines carry four decimals, so eight of them can differ from the engine by 0.0004 together.
const rounding = 0.0005;

function enter(s: UsScenario, hours: readonly string[]) {
  const view = viewSchema.parse(s.home === "US-OR" ? {} : { destination: "US-OR" });
  hours.forEach((entry, i) => {
    const pending = entry === "flat" ? [`orWbfMethod-${i + 1}`, "untracked-flat"] : [`orWbfHours-${i + 1}`, entry];
    applyTopicPending("Household", s, view, new Map([pending as [string, string]]));
  });
}

for (const name of ["single", "mfj-two-children"] as const)
  for (const place of ["home", "column"] as const)
    for (const tenure of ["owner", "renter"] as const)
      test(`Oregon ${place} totals follow each worker's hours: ${name}/${tenure}`, () => {
        const profile = launch.profiles.find(p => p.id === name);
        assert.ok(profile);
        const without = golden.withoutFund[name][place][tenure];
        for (const { hours, fund } of golden.answers[name]) {
          const id = JSON.stringify(hours);
          const s = profileScenario(profile, tenure, place === "home" ? "US-OR" : "US-OK", "US-OR");
          delete s.orWbfHours;
          enter(s, hours);
          const { tax } = calculateHousehold(s, columns).results[1];
          const paid = tax.lines.find(l => l.id === line);
          assert.ok(paid, id);
          if (fund === null) {
            assert.equal(paid.status, "missing", id);
            assert.equal(tax.netYearlyTax, null, id);
            assert.equal(tax.eligibleForRanking, false, id);
            assert.ok(Math.abs(tax.knownTaxSubtotal - without) < rounding, `${id} ${tax.knownTaxSubtotal}`);
            continue;
          }
          assert.equal(paid.amount, fund, id);
          assert.ok(
            Math.abs((tax.netYearlyTax ?? Number.NaN) - without - fund) < rounding,
            `${id} ${tax.netYearlyTax}`,
          );
          // The flat method hides the hours field, so only typed hours can be refused.
          if (hours[0] === "flat") continue;
          const answered = structuredClone(s.orWbfHours);
          assert.throws(() => enter(s, ["-1"]), FieldError);
          assert.deepEqual(s.orWbfHours, answered, id);
        }
      });

/** Findings for one profile, after changing the launch file or the Oregon data. */
function findings(id: string, change: (launch: PublicationProfilesFile, oregonData: typeof oregon) => void = () => {}) {
  const file = structuredClone(launch);
  file.profiles = file.profiles.filter(p => p.id === id);
  const column = structuredClone(oregon);
  change(file, column);
  const year = { ...data, jurisdictions: data.jurisdictions.map(j => (j === oregon ? column : j)) };
  return oregonHoursFindings(year, file, column, oklahoma, profileScenario);
}
const entries = (file: PublicationProfilesFile) => {
  assert.ok(file.editableInputs.orWbfHours);
  return file.editableInputs.orWbfHours;
};

test("the hours check passes every entry and still reports the unanswered household", () => {
  for (const id of ["single", "mfj-two-children"])
    assert.deepEqual(
      findings(id),
      ["owner", "renter"].map(tenure => ({
        profile: `${id}/${tenure}`,
        view: "home",
        path: "orWbfHours",
        check: "complete",
        reason: unansweredHoursReason,
      })),
    );
  assert.deepEqual(findings("single-senior-retired"), [], "no wages, no question");
});

test("the hours check fails on a wrong charge, a wrong rate, a lost entry and a missing expectation", () => {
  const broken = (change: Parameters<typeof findings>[1], id = "mfj-two-children") =>
    findings(id, change).filter(f => f.check === "editable-inputs");
  // One cent on one entry is caught for each worker, tenure and view.
  const cent = broken(file => {
    entries(file).annual[1].usd = 10.81;
  });
  assert.equal(cent.length, 8);
  assert.ok(cent.every(f => /adult-[12] at 1200 hours must add \$29\.53/.test(f.reason)));
  assert.deepEqual(new Set(cent.map(f => f.view)), new Set(["home", "column:US-OK"]));
  // The full 1.8 cents instead of the employee's half.
  const rate = broken((_, column) => {
    assert.equal(column.employeePayroll.status, "available");
    const program = column.employeePayroll.programs.find(p => p.id === line);
    const hourly = program?.params["employee-hourly-amount"];
    assert.ok(hourly && typeof hourly === "object" && "value" in hourly);
    hourly.value = 0.018;
  }, "single");
  assert.ok(rate.some(f => f.reason.startsWith("Weekly flat reporting must add $18.72")));
  // Text the field takes as hours cannot be listed as rejected.
  const accepted = broken(file => entries(file).rejected.push("40"), "single");
  assert.ok(accepted.length && accepted.every(f => f.reason === 'adult-1 accepts "40" as hours (#906).'));
  const missing = broken(file => {
    delete file.editableInputs.orWbfHours;
  }, "single");
  assert.equal(missing.length, 4);
});

test("Oregon alone reports the hours question to the publication check", () => {
  const file = { ...launch, profiles: launch.profiles.filter(p => ["single", "mfj-two-children"].includes(p.id)) };
  const paths = (code: "US-OR" | "US-OK") =>
    checkJurisdiction(data, file, code).findings.filter(f => f.path === "orWbfHours").length;
  assert.equal(paths("US-OR"), 4);
  assert.equal(paths("US-OK"), 0);
});
