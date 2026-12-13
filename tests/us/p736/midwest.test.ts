import assert from "node:assert/strict";
import test from "node:test";
import { launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  comparisons,
  readTable,
  tolerance,
  worksheetTotalDifference,
} from "../../../scripts/us/acceptance/compare.ts";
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
      .filter(
        ({ input }) =>
          input.county &&
          !(input.state === "IN" && input.tenure === "owner" && input.filingUnit.adults.some(adult => adult.age >= 65)),
      )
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
      if (run.state === "MI" && field === "city-income") continue; // Independently priced below.
      if (field !== "county-income" && field !== "city-income") {
        assert.equal(Boolean(sheet[field]), line.status !== "missing", `${run.id} ${field}`);
      }
      if (line.amount != null) {
        assert.ok(sheet[field] && Math.abs(Number(sheet[field]) - line.amount) < 0.01, `${run.id} ${field}`);
      }
    }
    const missingCredit =
      (run.state === "NE" && run.tenure === "owner") ||
      ["hoh-child-care", "hoh-eitc-two-children", "mfj-eitc-two-children"].some(
        profile => run.id === `KS/${profile}/owner`,
      );
    if (run.complete) {
      assert.equal(run.handDelta === undefined, missingCredit, run.id);
      assert.equal(run.handComponents.length === 0, missingCredit, run.id);
      for (const [field, difference] of Object.entries(run.handDifferences)) {
        if (run.state === "MI" && (field === "city-income" || field === "default-city-income")) continue;
        const allowed = field === "default-city-income" && run.state === "MO" ? 9.53 : 0.01;
        assert.ok(Math.abs(difference) <= allowed, `${run.id} ${field}: ${difference}`);
      }
    }
  }
  assert.deepEqual(counts, {
    IA: [30, 0, 0],
    IL: [30, 0, 0],
    IN: [23, 0, 7],
    KS: [19, 3, 8],
    MI: [6, 16, 8],
    MN: [17, 5, 8],
    MO: [30, 0, 0],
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

test("Missouri requires St. Louis and uses its earnings tax in the statewide total", () => {
  const { run, sheet } = fixture("MO/mfj-high-itemizing/renter");
  const original = run();
  assert.ok(acceptsRun(original));
  assert.equal(sheet["mo-st-louis-earnings-tax"], "4425.2900");
  const changed = run({ ...sheet, "mo-st-louis-earnings-tax": "4500" });
  assert.equal(changed.handDifferences["mo-st-louis-earnings-tax"].toFixed(2), "-74.71");
  assert.equal(changed.worksheetTotals[0], original.worksheetTotals[0], "Kansas City return");
  assert.equal((original.worksheetTotals[1] - changed.worksheetTotals[1]).toFixed(2), "3.31");
  assert.ok(!acceptsRun(changed));
  assert.ok(!acceptsRun(run({ ...sheet, "mo-st-louis-earnings-tax": "" })));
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

test("Michigan's household city worksheet exposes material differences from the gross-wages proxy", () => {
  const expected = {
    "hoh-one-child": [115.04, 18.42, 18.64],
    "hoh-eitc-two-children": [36.48, 24.5, 24.71],
    "hoh-child-care": [82.75, 19.88, 20.1],
    "mfj-no-children": [276.53, 18.75, 18.75],
    "mfj-two-children": [223.79, 21.69, 21.69],
    "mfj-child-care": [248.64, 21.5, 21.5],
    "mfj-eitc-two-children": [44.92, 23.83, 24.05],
    "mfj-high-itemizing": [1093.31, 15.23, 15.23],
  };
  for (const { input } of launches.filter(({ input }) => input.state === "MI")) {
    const { sheet, run, sample } = fixture(idOf(input));
    const city = sample.result.tax.lines.find(l => l.id === "city-income");
    assert.ok(city?.amount != null && sheet["city-income"], idOf(input));
    const gross = input.filingUnit.adults.reduce((wages, adult) => wages + adult.grossAnnualWages, 0);
    // Basic keeps its $75,000 single-worker benchmark. The household return tests its accuracy.
    assert.ok(Math.abs(city.amount - (gross * 184.837056) / 75000) < 0.01, idOf(input));
    assert.equal(sheet["city-income"], sheet["default-city-income"]);
    const compared = run();
    const amounts = expected[input.profile as keyof typeof expected];
    assert.equal(acceptsRun(compared), compared.complete && !amounts, idOf(input));
    if (amounts) {
      const [local, ownerTotal, renterTotal] = amounts;
      assert.equal(Number(sheet["city-income"]).toFixed(2), local.toFixed(2), idOf(input));
      const signed = input.tenure === "owner" ? ownerTotal : renterTotal;
      assert.equal(worksheetTotalDifference(compared.worksheetTotals)?.toFixed(2), signed.toFixed(2), idOf(input));
    } else {
      assert.ok(Math.abs(city.amount - Number(sheet["city-income"])) <= 6, idOf(input));
    }
  }
});

test("Indiana omits both county calculations when the senior owner's paid bill is unknown", () => {
  const { sheet, run } = fixture("IN/mfj-senior-working/owner");
  assert.equal(sheet["in-acs-property-before-relief"], "1956.3457");
  for (const field of ["property", "county-income", "default-county-income"]) assert.equal(sheet[field], "");
  assert.equal(run().complete, false);
  const renter = fixture("IN/mfj-senior-working/renter");
  assert.equal(renter.sheet["county-income"], "784.0000");
  assert.equal(renter.sheet["default-county-income"], "859.4229");
  assert.ok(acceptsRun(renter.run()));
});

test("Missing Nebraska claim facts and unmodeled Kansas refunds cannot pass the hand check", () => {
  const ne = fixture("NE/single/owner");
  assert.equal(ne.sheet["ne-community-college-credit"], "");
  assert.equal(ne.run().handDelta, undefined);
  const ks = fixture("KS/hoh-child-care/owner");
  assert.equal(ks.sheet["ks-homestead-deferred"], "");
  assert.equal(ks.sheet["ks-homestead-no-prior-eitc"], "35.0000");
  assert.equal(ks.sheet["ks-homestead-eitc-over-cutoff"], "0.0000");
  assert.equal(ks.run().handDelta, undefined);
  assert.ok(!acceptsRun(ks.run()));
  const disputed = fixture("KS/hoh-eitc-two-children/owner");
  assert.equal(disputed.sheet["ks-homestead-deferred"], "");
  assert.equal(disputed.sheet["ks-homestead-no-prior-eitc"], "385.0000");
  assert.equal(disputed.sheet["ks-homestead-max-prior-eitc"], "140.0000");
});
