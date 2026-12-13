import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import { acceptsRun, comparisons, readTable, tolerance } from "../../../scripts/us/acceptance/compare.ts";
import { midwestHandStates } from "../../../scripts/us/acceptance/scope.ts";

const launches = [...launchCases()].filter(({ input }) => midwestHandStates.has(input.state));
const midwest = (table: string) => new Map([...readTable(table)].filter(([, row]) => midwestHandStates.has(row.state)));
const hands = midwest("hand");
const oracle = midwest("policyengine");
const statewide = readTable("midwest-policyengine");
const idOf = ({ state, profile, tenure }: { state: string; profile: string; tenure: string }) =>
  [state, profile, tenure].join("/");

function fixture(id: string) {
  const sample = launches.find(({ input }) => idOf(input) === id);
  const sheet = hands.get(id);
  const row = oracle.get(id);
  assert.ok(sample && sheet && row, id);
  const run = (cells = sheet, supplements = statewide, launch = sample) => {
    const compared = comparisons(new Map([[id, row]]), new Map([[id, cells]]), [launch], supplements).next().value;
    assert.ok(compared, id);
    return compared;
  };
  return { sheet, sample, run };
}

test("Midwest worksheets cover all profiles and tenures, including known lines in incomplete returns", () => {
  assert.equal(launches.length, 330);
  assert.deepEqual([...hands.keys()].sort(), launches.map(({ input }) => idOf(input)).sort());
  assert.deepEqual(
    [...statewide.keys()].sort(),
    launches
      .filter(({ input }) => input.county)
      .map(({ input }) => idOf(input))
      .sort(),
  );
  const counts: Record<string, number[]> = {};
  for (const run of comparisons(new Map(oracle), new Map(hands), launches, statewide)) {
    const { sheet, sample } = fixture(run.id);
    counts[run.state] ??= [0, 0, 0];
    counts[run.state][!run.complete ? 2 : acceptsRun(run) ? 0 : 1]++;
    for (const [field, id] of [
      ["sales", "sales"],
      ["property", "property"],
      ["federal_gasoline", "federal-gasoline"],
      ["state_gasoline", "state-gasoline"],
      ["county-income", "county-income"],
      ["city-income", "city-income"],
      [
        run.state === "MN" ? "mn-other-payroll" : `${run.state.toLowerCase()}-other-worker-payroll`,
        run.state === "MN" ? "mn-other-payroll" : `${run.state.toLowerCase()}-other-worker-payroll`,
      ],
    ]) {
      const line = sample.result.tax.lines.find(l => l.id === id);
      assert.ok(line, `${run.id} ${id}`);
      if (field !== "county-income" && field !== "city-income") {
        assert.equal(Boolean(sheet[field]), line.status !== "missing", `${run.id} ${field}`);
      }
      if (line.amount != null) {
        assert.ok(sheet[field] && Math.abs(Number(sheet[field]) - line.amount) < 0.01, `${run.id} ${field}`);
      }
    }
    if (run.complete) {
      for (const [field, difference] of Object.entries(run.handDifferences)) {
        const allowed =
          field === "default-city-income" && run.state === "MO"
            ? 9.53
            : field === "ks-homestead-deferred" && run.id === "KS/hoh-child-care/owner"
              ? 35
              : 0.01;
        assert.ok(Math.abs(difference) <= allowed, `${run.id} ${field}: ${difference}`);
      }
    }
  }
  assert.deepEqual(counts, {
    IA: [22, 0, 8],
    IL: [22, 0, 8],
    IN: [23, 0, 7],
    KS: [19, 3, 8],
    MI: [22, 0, 8],
    MN: [17, 5, 8],
    MO: [22, 0, 8],
    ND: [30, 0, 0],
    NE: [7, 7, 16],
    OH: [0, 0, 30],
    WI: [20, 2, 8],
  });
});

test("Midwest acceptance requires individual programs and the separately priced statewide return", () => {
  for (const [id, fields] of [
    ["IN/single/owner", ["in-lake-county", "default-county-income", "default-local-refund"]],
    ["MN/mfj-high-itemizing/owner", ["mn-paid-leave", "mn-other-payroll", "mn-homeowner-refund"]],
    ["ND/single-senior-working-pension/owner", ["nd-income-return-housing-credit", "property"]],
    ["NE/single/renter", ["ne-community-college-credit"]],
  ] as const) {
    const { sheet, run } = fixture(id);
    assert.ok(acceptsRun(run()), id);
    for (const field of fields) {
      assert.ok(!acceptsRun(run({ ...sheet, [field]: "" })), `${id} ${field}`);
    }
  }
  const { run, sheet, sample } = fixture("MO/mfj-high-itemizing/owner");
  assert.equal(sheet["city-income"], "4425.2900");
  assert.equal(sheet["mo-st-louis-earnings-tax"], "4425.2900");
  assert.equal(sheet["default-city-income"], "564.1327");
  assert.ok(acceptsRun(run()));
  assert.ok(!acceptsRun(run(sheet, new Map())));
  const changed = structuredClone(sample);
  const city = changed.defaultTax?.lines.find(l => l.id === "city-income");
  assert.ok(city?.amount != null && changed.defaultTax?.status === "complete");
  // The gross-wages approximation is within $15 alone. Stack an
  // individually immaterial sales error in the same direction.
  const sales = String(Number(sheet.sales) - 10);
  const combined = run({ ...sheet, sales });
  assert.ok(combined.worksheetTotals.some(total => total > tolerance));
  assert.ok(!acceptsRun(combined));
  city.amount = Number(sheet["default-city-income"]);
  changed.defaultTax.netYearlyTax -= run().handDifferences["default-city-income"];
  assert.ok(acceptsRun(run({ ...sheet, sales }, statewide, changed)));
});

test("Michigan's omitted heating claim and sales errors combine with their tax signs", () => {
  const { run, sheet } = fixture("MI/single/owner");
  assert.ok(acceptsRun(run()));
  const heat = { "mi-home-heating": "10" };
  const sales = String(Number(sheet.sales) - 10);
  assert.ok(acceptsRun(run({ ...sheet, ...heat })));
  assert.ok(acceptsRun(run({ ...sheet, sales })));
  assert.ok(!acceptsRun(run({ ...sheet, ...heat, sales })));
});

test("Missing Nebraska claim facts and unmodeled Kansas refunds cannot pass the hand check", () => {
  const ne = fixture("NE/single/owner");
  assert.equal(ne.sheet["ne-community-college-credit"], "");
  assert.equal(ne.run().handDelta, undefined);
  const ks = fixture("KS/hoh-child-care/owner");
  assert.equal(ks.sheet["ks-homestead-deferred"], "35.0000");
  assert.equal(ks.run().handDifferences["ks-homestead-deferred"], 35);
  assert.ok(!acceptsRun(ks.run()));
  const disputed = fixture("KS/hoh-eitc-two-children/owner");
  assert.equal(disputed.sheet["ks-homestead-deferred"], "");
  assert.equal(disputed.sheet["ks-homestead-no-prior-eitc"], "385.0000");
  assert.equal(disputed.sheet["ks-homestead-max-prior-eitc"], "140.0000");
});
