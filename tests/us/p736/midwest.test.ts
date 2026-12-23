import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { controlProfiles, launchCases } from "../../../scripts/us/acceptance/cases.ts";
import {
  acceptsRun,
  comparisons,
  readTable,
  tolerance,
  worksheetTotalDifference,
} from "../../../scripts/us/acceptance/compare.ts";
import { midwestHandStates } from "../../../scripts/us/acceptance/scope.ts";
import { calculateHousehold } from "../../../src/us/engine/household.ts";
import { household, year } from "../p414-midwest/production.ts";
import golden from "../p812/mi-city-golden.json" with { type: "json" };

const launches = [...launchCases(midwestHandStates, controlProfiles(), year)].filter(({ input }) =>
  midwestHandStates.has(input.state),
);
const midwest = (table: string) => new Map([...readTable(table)].filter(([, row]) => midwestHandStates.has(row.state)));
const hands = midwest("hand");
const oracle = midwest("policyengine");
const statewide = readTable("midwest-policyengine");
test("live Midwest acceptance clears the reviewed KS, MI, MN, NE and WI cases and keeps the remaining gaps", () => {
  const passes: Record<string, number> = {};
  for (const row of readTable("triage", "live").values()) {
    if (!midwestHandStates.has(row.state)) continue;
    passes[row.state] ??= 0;
    if (row.acceptance === "pass") {
      if (row.outcome === "mismatch") {
        if (row.state === "WI") {
          assert.equal(row.profile, "mfj-high-itemizing");
          assert.equal(row.finding, "wi-itemized");
        } else assert.ok(["mi-medicare", "mn-marriage", "mn-itemized"].includes(row.finding));
      }
      passes[row.state]++;
    }
  }
  assert.deepEqual(passes, { IA: 30, IL: 30, IN: 30, KS: 30, MI: 30, MN: 30, MO: 30, ND: 30, NE: 30, OH: 14, WI: 30 });
});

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
    const missingCredit = ["hoh-child-care", "hoh-eitc-two-children", "mfj-eitc-two-children"].some(
      profile => run.id === `KS/${profile}/owner`,
    );
    if (run.state === "KS" && missingCredit) {
      assert.equal(run.complete, false, run.id);
      const election = sample.result.incomeTax;
      assert.equal(election.status, "incomplete");
      assert.ok(
        election.gaps.some(gap => gap.path === "ksHomestead.federalEitcReceived"),
        run.id,
      );
    }
    if (run.state === "KS" && run.complete) {
      const election = sample.result.incomeTax;
      assert.equal(election.status, "complete");
      const credit = election.value.stateTaxes
        .flatMap(r => r.refundableCredits)
        .find(c => c.programId === "ks-homestead-deferred");
      assert.ok(credit, run.id);
      assert.equal(credit.amount, Number(sheet["ks-homestead-deferred"]), run.id);
    }
    if (run.complete) {
      assert.equal(run.handDelta === undefined, missingCredit, run.id);
      assert.equal(run.handComponents.length === 0, missingCredit, run.id);
      for (const [field, difference] of Object.entries(run.handDifferences)) {
        const allowed = field === "default-city-income" && run.state === "MO" ? 9.53 : 0.01;
        assert.ok(Math.abs(difference) <= allowed, `${run.id} ${field}: ${difference}`);
      }
    }
  }
  assert.deepEqual(counts, {
    IA: [30, 0, 0],
    IL: [30, 0, 0],
    IN: [30, 0, 0],
    KS: [27, 0, 3],
    MI: [26, 4, 0],
    MN: [25, 5, 0],
    MO: [30, 0, 0],
    ND: [30, 0, 0],
    NE: [22, 0, 8],
    OH: [14, 0, 16],
    WI: [28, 2, 0],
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
  // Reintroduce the old tax on the exempt family premium, then stack a sales error.
  assert.equal(city.amount.toFixed(4), sheet["default-city-income"]);
  const overcharge = (7471 * 0.01 * (521220 + 278144)) / 6270541;
  city.amount += overcharge;
  changed.defaultTax.netYearlyTax += overcharge;
  assert.ok(acceptsRun(run(sheet, statewide, changed)));
  const sales = String(Number(sheet.sales) - 10);
  const combined = run({ ...sheet, sales }, statewide, changed);
  assert.ok(combined.worksheetTotals.some(total => total > tolerance));
  assert.ok(!acceptsRun(combined));
  assert.ok(acceptsRun(run({ ...sheet, sales })));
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

test("Michigan city returns and both signed totals match the independent household worksheets", () => {
  // Signed differences against the second, continuous PolicyEngine income-tax comparison.
  const residuals: Record<string, readonly [number, number]> = {
    single: [-1.34, -1.13],
    "single-eitc": [-0.73, -0.51],
    "single-high-itemizing": [-0.19, -0.2],
    "hoh-one-child": [-2.08, -1.86],
    "hoh-eitc-two-children": [1.83, 2.04],
    "hoh-child-care": [-0.88, -0.66],
    "mfj-no-children": [-0.46, -0.46],
    "mfj-two-children": [-0.96, -0.96],
    "mfj-child-care": [-0.96, -0.96],
    "mfj-eitc-two-children": [-0.25, -0.04],
    "mfj-high-itemizing": [-0.48, -0.48],
  };
  for (const { input } of launches.filter(({ input }) => input.state === "MI")) {
    const id = idOf(input);
    const { sheet, run, sample } = fixture(id);
    const expected = golden.launch[input.profile as keyof typeof golden.launch];
    const city = sample.result.tax.lines.find(l => l.id === "city-income");
    assert.ok(city?.amount != null && Math.abs(city.amount - expected.city) < 1e-8, id);
    assert.equal(Number(sheet["city-income"]).toFixed(4), expected.city.toFixed(4), id);
    assert.equal(sheet["city-income"], sheet["default-city-income"]);
    const compared = run();
    if (!("owner" in expected)) {
      const delta: Record<string, [number, number]> = {
        "single-senior-retired": [46.95, 47.27],
        "mfj-senior-retired": [257.6, 345.85],
        "single-senior-working-pension": [-0.25, -0.25],
        "mfj-senior-working": [3.5, 3.5],
      };
      assert.ok(compared.complete, id);
      assert.equal(
        acceptsRun(compared),
        input.profile.endsWith("working") || input.profile.endsWith("working-pension"),
        id,
      );
      assert.equal(
        worksheetTotalDifference(compared.worksheetTotals)?.toFixed(2),
        delta[input.profile][input.tenure === "owner" ? 0 : 1].toFixed(2),
        id,
      );
    } else assert.equal(acceptsRun(compared), true, id);
    if ("owner" in expected) {
      assert.ok(sample.result.tax.status === "complete", id);
      assert.equal(sample.result.tax.netYearlyTax.toFixed(2), expected[input.tenure].toFixed(2), id);
      const residual = residuals[input.profile][input.tenure === "owner" ? 0 : 1];
      assert.equal(worksheetTotalDifference(compared.worksheetTotals)?.toFixed(2), residual.toFixed(2), id);
    }
  }
});

test("Indiana omits both county calculations when the senior owner's paid bill is unknown", () => {
  const { sheet: launch, sample, run } = fixture("IN/mfj-senior-working/owner");
  const personal = household("US-IN", {
    wages: sample.input.filingUnit.adults.map(a => a.grossAnnualWages),
    status: "married-filing-jointly",
    tenure: "owner",
  });
  personal.filingUnit = structuredClone(sample.input.filingUnit);
  const data = { ...year, jurisdictions: year.jurisdictions.filter(j => j.jurisdiction === "US-IN") };
  const defaultTax = calculateHousehold(personal, data).results[0].tax;
  personal.homeOverrides = { home: "US-IN", year: 2026, inCountyFips: "001" };
  const result = calculateHousehold(personal, data).results[0];
  const sheet = { ...launch, property: "", "county-income": "", "default-county-income": "" };
  assert.equal(launch["in-acs-property-before-relief"], "1956.3457");
  for (const field of ["property", "county-income", "default-county-income"] as const) {
    assert.equal(sheet[field], "");
    const tax = field === "default-county-income" ? defaultTax : result.tax;
    assert.equal(tax.lines.find(l => l.id === field.replace("default-", ""))?.status, "missing");
    assert.equal(tax.netYearlyTax, null);
  }
  assert.equal(run(sheet, statewide, { ...sample, result, defaultTax }).complete, false);
  const renter = fixture("IN/mfj-senior-working/renter");
  assert.equal(renter.sheet["county-income"], "784.0000");
  assert.equal(renter.sheet["default-county-income"], "859.4229");
  assert.ok(acceptsRun(renter.run()));
});

test("The Nebraska parcel is priced and missing Kansas EITC receipts cannot pass the hand check", () => {
  const ne = fixture("NE/single/owner");
  assert.equal(ne.sheet["ne-community-college-credit"], "52.0000");
  assert.ok(acceptsRun(ne.run()));
  assert.ok(!acceptsRun(ne.run({ ...ne.sheet, "ne-community-college-credit": "" })));
  assert.ok(!acceptsRun(ne.run({ ...ne.sheet, "ne-community-college-credit": "0" })));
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

test("Iowa school surtax matches the corrected worksheet at four decimals", () => {
  const iowa = launches.filter(({ input }) => input.state === "IA");
  assert.equal(iowa.length, 30);
  const rows = execFileSync("python3", ["-B", "tests/us/p736/midwest_worksheet.py", "--iowa-city"], {
    input: iowa.map(({ input }) => JSON.stringify(input)).join("\n"),
    encoding: "utf8",
  });
  const expected: Record<string, string> = JSON.parse(rows);
  for (const { input, result } of iowa) {
    const city = result.tax.lines.find(line => line.id === "city-income");
    assert.ok(city?.amount != null, idOf(input));
    assert.equal(city.amount.toFixed(4), expected[idOf(input)], idOf(input));
  }
});
