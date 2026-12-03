import assert from "node:assert/strict";
import test from "node:test";
import { calculator, data, type Fixture, inputFor, programs, read } from "./helpers.ts";

function amount(fixture: Fixture, lines: Record<string, number> = {}) {
  const input = inputFor(fixture);
  input.base.returnLines = { ...input.base.returnLines, ...lines };
  return { input, result: () => calculator(input) };
}

test("round 2: Arkansas adjustment bands include exact upper hundreds", () => {
  for (const taxableIncome of [94701, 94800, 94800.99]) {
    const { result } = amount({
      id: "ar-published-band",
      jurisdiction: "US-AR",
      taxableIncome,
      election: "itemized",
      calculation: "2026 AR1000ES page 3: 94701–94800.99 gives3136",
    });
    assert.deepEqual(result().status, "complete");
    const tax = result();
    if (tax.status === "complete") assert.equal(tax.value.taxBeforeCredits, 3136);
  }
  const tax = amount({
    id: "ar-final-band",
    jurisdiction: "US-AR",
    taxableIncome: 97600,
    election: "itemized",
    calculation: "AR1000ES: 97600 gives3519",
  }).result();
  assert.equal(tax.status, "complete");
  if (tax.status === "complete") assert.equal(tax.value.taxBeforeCredits, 3519);
});

test("round 2: Wisconsin and Minnesota use published resident table cells", () => {
  for (const [jurisdiction, taxableIncome, expected] of [
    ["US-WI", 1000, 37],
    ["US-MN", 51300, 3009],
  ] as const) {
    const tax = amount({
      id: "published-cell",
      jurisdiction,
      taxableIncome,
      calculation: "2026 WI Form1 / MN M1 publisher table",
    }).result();
    assert.equal(tax.status, "complete");
    if (tax.status === "complete") assert.equal(tax.value.taxBeforeCredits, expected);
  }
});

test("round 2: California property-tax itemization produces positive AMT", () => {
  const { input, result } = amount(
    {
      id: "ca-itemized",
      jurisdiction: "US-CA",
      taxableIncome: 130000,
      agi: 240000,
      election: "itemized",
      calculation: "8408 regular and10087 tentative;1679 addition",
    },
    { medicalDeduction: 0, itemizedReduction: 0, federalAdjustedGrossIncome: 240000 },
  );
  input.jurisdictionInputs.annualOwnerTax = {
    status: "available",
    value: 110000,
    unit: "USD/year",
    origin: "User-entered",
    estimated: false,
  };
  const tax = result();
  assert.equal(tax.status, "complete", JSON.stringify(tax));
  if (tax.status === "complete") {
    assert.equal(tax.value.scheduleTax, 8408);
    assert.equal(tax.value.surcharges, 1679);
    assert.equal(tax.value.taxBeforeCredits, 10087);
  }
});

test("round 2: full Colorado, Connecticut and Idaho program sets are calculable", () => {
  for (const [jurisdiction, taxableIncome, agi, expected] of [
    ["US-CO", 125000, 141100, 5500],
    ["US-CT", 13000, 13000, 335],
    ["US-ID", 125000, 141100, 6373],
  ] as const) {
    const tax = amount(
      { id: "full-program", jurisdiction, taxableIncome, agi, calculation: "Ordinary wage filer; federal AMT zero" },
      {
        federalAdjustedGrossIncome: agi,
        federalAlternativeMinimumTax: 0,
        federalAlternativeMinimumTaxableIncome: agi,
        federalAmtExemption: 90100,
        federalTentativeMinimumTax: 0,
      },
    ).result();
    assert.equal(tax.status, "complete", JSON.stringify(tax));
    if (tax.status === "complete") assert.equal(tax.value.taxBeforeCredits, expected);
  }
});

test("round 2: missing Alaska zero and Hawaii final row remain incomplete", () => {
  const alaska = inputFor({
    id: "ak-missing-zero",
    jurisdiction: "US-AK",
    taxableIncome: 100000,
    calculation: "Missing zero is not verified zero",
  });
  delete programs(alaska.data)[0].params.amount;
  assert.equal(calculator(alaska).status, "incomplete");
  const hawaii = inputFor({
    id: "hi-missing-last-row",
    jurisdiction: "US-HI",
    taxableIncome: 99999,
    calculation: "Missing final lookup row is not a schedule election",
  });
  const table = programs(hawaii.data).find(p => p.program === "hi-published-tax-table");
  assert.ok(table && Array.isArray(table.params.rows));
  table.params.rows.pop();
  assert.equal(calculator(hawaii).status, "incomplete");
});

test("round 2: WI/MN required tables cannot change their cutoff when the final row is removed", () => {
  for (const [jurisdiction, taxableIncome] of [
    ["US-WI", 99999],
    ["US-MN", 89999],
  ] as const) {
    const input = inputFor({
      id: "required-last-cell",
      jurisdiction,
      taxableIncome,
      calculation: "Numeric publisher cutoff is independent of the last surviving row",
    });
    const p = programs(input.data).find(p => p.filingStatuses.includes("single"));
    assert.ok(p && Array.isArray(p.params["tax-table-rows"]));
    p.params["tax-table-rows"].pop();
    assert.equal(calculator(input).status, "incomplete");
  }
});

test("round 2: resident table extraction preserves all bounds and draft evidence", () => {
  for (const [code, count, cutoff] of [
    ["US-WI", 1002, 100000],
    ["US-MN", 901, 90000],
  ] as const) {
    const j = data.jurisdictions.find(j => j.jurisdiction === code);
    assert.ok(j);
    for (const p of programs(j)) {
      const table = p.params["tax-table-rows"];
      assert.ok(Array.isArray(table));
      assert.equal(table.length, count);
      let previousBelow = 0;
      for (const [i, row] of table.entries()) {
        assert.ok(typeof row === "object" && row !== null && !Array.isArray(row) && "fields" in row);
        const from = row.fields.from;
        const below = row.fields.below;
        assert.ok(typeof from === "object" && !Array.isArray(from) && "status" in from && from.status === "available");
        assert.ok(
          typeof below === "object" && !Array.isArray(below) && "status" in below && below.status === "available",
        );
        assert.equal(from.value, previousBelow, `${code}: contiguous row ${i}`);
        assert.ok(below.value > from.value);
        previousBelow = below.value;
        if (i === table.length - 1) assert.equal(below.value, cutoff);
        if (code === "US-MN") assert.equal(from.evidence.estimated, true);
      }
    }
  }
  assert.equal(data.sources["p6b-mn-table-2026"].publicationStatus, "draft");
});

test("round 2: collector ME/MA derived top rates retain their exact arithmetic and estimate flags", () => {
  const refs: { jurisdiction: string; percent: number; estimated?: boolean; derivation?: string }[] =
    read("inputs/top-rates.json");
  assert.deepEqual(
    refs
      .filter(r => ["US-ME", "US-MA"].includes(r.jurisdiction))
      .map(r => ({
        jurisdiction: r.jurisdiction,
        percent: r.percent,
        estimated: r.estimated,
        derivation: r.derivation,
      })),
    [
      {
        jurisdiction: "US-ME",
        percent: 9.15,
        estimated: true,
        derivation: "Published 7.15% top schedule rate plus enacted 2% surcharge.",
      },
      {
        jurisdiction: "US-MA",
        percent: 9,
        estimated: true,
        derivation: "Published 5% wage rate plus enacted 4% surtax.",
      },
    ],
  );
});

test("round 2: absent forwarded AMT lines are distinct from explicit zero", () => {
  const co = inputFor({
    id: "co-missing-exemption",
    jurisdiction: "US-CO",
    taxableIncome: 10000,
    calculation: "A missing exemption is not an exemption of zero",
    returnLines: { federalAlternativeMinimumTaxableIncome: 141100 },
  });
  assert.equal(calculator(co).status, "incomplete");
  const ct = inputFor({
    id: "ct-positive-missing-tmt",
    jurisdiction: "US-CT",
    taxableIncome: 13000,
    calculation: "Positive federal AMT requires both AMTI and TMT",
    returnLines: { federalAlternativeMinimumTax: 283, federalAlternativeMinimumTaxableIncome: 240000 },
  });
  assert.equal(calculator(ct).status, "incomplete");
});
