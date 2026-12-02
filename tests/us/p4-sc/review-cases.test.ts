import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parse } from "yaml";

const root = path.resolve(import.meta.dirname, "../../..");
const column = (code: string) =>
  parse(fs.readFileSync(path.join(root, "data/us/2026/south-central", `${code}.yaml`), "utf8"));
type Row = { fields: { from: { value: number }; rate: { value: number } } };
const marginal = (income: number, rows: Row[]) =>
  rows.reduce(
    (sum, row, i) =>
      sum +
      (Math.max(0, Math.min(income, rows[i + 1]?.fields.from.value ?? Infinity) - row.fields.from.value) *
        row.fields.rate.value) /
        100,
    0,
  );

test("AL Form40 ScheduleA: $100k renter deducts $7,650 FICA, saving about $258", () => {
  const al = column("AL");
  const b = al.incomeTax.base.programs[0].params;
  assert.equal(b["employee-fica-deductible"], true);
  assert.equal(b["w2-occupational-taxes-deductible"], true);
  const standard = b["standard-deduction"].fields.single.fields.minimum.value;
  const fica = b["employee-fica-deductible"] ? 7_650 : 0;
  const local = b["w2-occupational-taxes-deductible"] ? 1_000 : 0;
  const rows = al.incomeTax.schedule.programs[0].params.brackets;
  assert.equal(marginal(100_000 - standard, rows) - marginal(100_000 - fica, rows), 257.5);
  assert.equal(marginal(100_000 - fica, rows) - marginal(100_000 - fica - local, rows), 50);
});

test("AL IRS worksheet lines 7-10: separate filer gets $13,075 at $300k AGI and $5,575 at $350k", () => {
  const p = column("AL").incomeTax.base.programs[0].params["property-tax-limit"].fields;
  const allowed = (agi: number, status: string, paid: number) =>
    Math.min(
      paid,
      Math.max(
        p.minimum.fields[status].value,
        p.maximum.fields[status].value -
          (Math.max(0, agi - p["phaseout-starts"].fields[status].value) * p["phaseout-rate"].value) / 100,
      ) * p["post-phaseout-multiplier"].fields[status].value,
    );
  assert.equal(allowed(100_000, "single", 50_000), 40_400);
  assert.equal(allowed(600_000, "single", 50_000), 11_900);
  assert.equal(allowed(700_000, "single", 50_000), 10_000);
  const separate = "married-filing-separately";
  assert.equal(allowed(252_500, separate, 50_000), 20_200);
  assert.equal(allowed(252_501, separate, 50_000), 20_199.85);
  assert.equal(allowed(300_000, separate, 50_000), 13_075);
  assert.equal(allowed(350_000, separate, 50_000), 5_575);
  assert.equal(allowed(353_800, separate, 50_000), 5_005);
  assert.equal(allowed(353_900, separate, 50_000), 5_000);
  assert.equal(allowed(300_000, separate, 10_000), 10_000);
  for (const status of ["single", "head-of-household", "married-filing-jointly"]) {
    assert.equal(allowed(505_000, status, 50_000), 40_400);
    assert.equal(allowed(505_001, status, 50_000), 40_399.7);
  }
});

test("AL published annual table and worksheets: $16k single $763; preserve both high-income bases", () => {
  const [single, joint] = column("AL").incomeTax.schedule.programs;
  for (const schedule of [single, joint]) {
    const p = schedule.params;
    assert.equal(p["annual-table-band-width"].value, 100);
    assert.equal(p["first-band-width"].value, 50);
    assert.deepEqual(
      p["first-two-band-taxes"].map((v: { value: number }) => v.value),
      [0, 1],
    );
    assert.equal(p["small-band-ceiling"].value, 100);
    assert.equal(p["high-income-threshold"].value, 100_000);
  }
  const width = single.params["annual-table-band-width"].value;
  assert.equal(Math.round(marginal(Math.floor(16_000 / width) * width + width / 2, single.params.brackets)), 763);
  assert.equal(single.params["high-income-base-tax"].value, 4_958);
  assert.equal(joint.params["high-income-base-tax"].value, 4_918);
  assert.equal(
    single.params["high-income-base-tax"].value +
      marginal(110_000, single.params.brackets) -
      marginal(100_000, single.params.brackets),
    5_458,
  );
  assert.equal(
    joint.params["high-income-base-tax"].value +
      marginal(110_000, joint.params.brackets) -
      marginal(100_000, joint.params.brackets),
    5_418,
  );
});

test("AR AR3 line3 uses 10% AGI: $80k AGI/$12k medical allows $4k, $74 less tax benefit", () => {
  const ar = column("AR");
  const floor = ar.incomeTax.base.programs[0].params["medical-agi-floor"].value;
  const deduction = Math.max(0, 12_000 - (80_000 * floor) / 100);
  assert.equal(deduction, 4_000);
  const rows = ar.incomeTax.schedule.programs[0].params["regular-brackets"];
  assert.equal(marginal(80_000 - deduction, rows) - marginal(80_000 - 6_000, rows), 74);
});

test("LA final RIB26-019: published $12,838/$25,676 and $75k single tax $1,865", () => {
  const la = column("LA");
  const d = la.incomeTax.base.programs[0].params["standard-deduction"].fields;
  for (const [status, amount] of Object.entries({
    single: 12_838,
    "married-filing-separately": 12_838,
    "head-of-household": 25_676,
    "married-filing-jointly": 25_676,
  })) {
    assert.equal(d[status].value, amount);
    assert.equal(d[status].evidence.estimated, false);
    assert.equal(d[status].evidence.basis, "published");
  }
  assert.equal(Math.round(marginal(75_000 - d.single.value, la.incomeTax.schedule.programs[0].params.brackets)), 1_865);
});

test("LA RS47:101: $15k independent under65 single owes zero before refundable credits", () => {
  const la = column("LA");
  const p = la.incomeTax.schedule.programs[0].params;
  const threshold = p["independent-under65-wages-only-filing-threshold"].fields.single.value;
  const tax = (wages: number, refundable: number) => {
    const scheduled = Math.round(marginal(Math.max(0, wages - 12_838), p.brackets));
    return (p["federal-return-required-for-tax"] && wages < threshold ? 0 : scheduled) - refundable;
  };
  assert.equal(p["federal-return-required-for-tax"], true);
  assert.equal(p["filing-gate-evidence"].fields["apply-before-refundable-credits"], true);
  assert.equal(threshold, 16_100);
  assert.equal(tax(15_000, 0), 0);
  assert.equal(tax(15_000, 100), -100);
  assert.equal(tax(16_100, 0), 98);
});

test("LA IRS Chart A: all four filing thresholds; $28k head owes $70 while joint owes zero", () => {
  const la = column("LA");
  const p = la.incomeTax.schedule.programs[0].params;
  const thresholds = p["independent-under65-wages-only-filing-threshold"].fields;
  assert.deepEqual(
    Object.fromEntries(Object.entries(thresholds).map(([status, d]) => [status, (d as RowDatum).value])),
    {
      single: 16_100,
      "head-of-household": 24_150,
      "married-filing-jointly": 32_200,
      "married-filing-separately": 5,
    },
  );
  const deductions = la.incomeTax.base.programs[0].params["standard-deduction"].fields;
  const tax = (wages: number, status: string) =>
    p["federal-return-required-for-tax"] && wages < thresholds[status].value
      ? 0
      : Math.round(marginal(Math.max(0, wages - deductions[status].value), p.brackets));
  assert.equal(tax(28_000, "head-of-household"), 70);
  assert.equal(tax(28_000, "married-filing-jointly"), 0);
  assert.equal(tax(32_199, "married-filing-jointly"), 0);
  assert.equal(tax(32_200, "married-filing-jointly"), 196);
});

test("OK 2026 Form538-S page3: $21k less $2k traditional401k permits $40 sales relief", () => {
  const p = column("OK").incomeTax.credits.programs.find((p: { id: string }) => p.id === "ok-sales-relief").params;
  const income = 21_000 - (p["traditional401k-excluded"] ? 2_000 : 0);
  assert.equal(income, 19_000);
  assert.equal(income <= p["gross-household-income-maximum"].value ? p["amount-per-exemption"].value : 0, 40);
});

test("All eight jurisdictions preserve explicitly unused credit records; MS care retains 25%/$50k", () => {
  for (const code of ["AL", "KY", "MS", "TN", "AR", "LA", "OK", "TX"]) {
    const c = column(code);
    const entries = [...c.incomeTax.credits.programs, ...(c.housingCredits.programs ?? [])].filter(
      (p: { params: Record<string, unknown> }) => p.params["not-yet-modelled"],
    );
    assert.ok(entries.length > 0, code);
    for (const p of entries) {
      assert.equal(p.params.unused, true);
      assert.ok(p.evidence.sources.length > 0);
      assert.match(p.params["launch-assumption"], /exclude from launch/i);
    }
    assert.ok(
      entries.some((p: { id: string }) => /dependent-care/.test(p.id)),
      `${code} care audited`,
    );
  }
  const p = column("MS").incomeTax.credits.programs.find(
    (p: { id: string }) => p.id === "ms-unused-dependent-care",
  ).params;
  assert.equal(p["federal-credit-percent"].value, 25);
  assert.equal(p["federal-agi-maximum"].value, 50_000);
  assert.equal(p.refundable, false);
});

type RowDatum = { value: number; evidence: { estimated: boolean; basis: string; sources: string[] } };
const unusedProgram = (code: string, id: string, housing = false) => {
  const c = column(code);
  const record = (housing ? c.housingCredits : c.incomeTax.credits).programs.find((p: { id: string }) => p.id === id);
  assert.ok(record, id);
  assert.equal(record.params["not-yet-modelled"], true);
  assert.equal(record.params.unused, true);
  assert.match(record.params["launch-assumption"], /exclude from launch/i);
  return record;
};

test("AL Act2023-418: unused SGO donations allow 100% of liability, capped at $100k per return", () => {
  const record = unusedProgram("AL", "al-unused-sgo-donation");
  const p = record.params;
  assert.equal(p["contribution-percent"].value, 100);
  assert.equal(p["tax-liability-limit-percent"].value, 100);
  assert.equal(p["maximum-per-return"].value, 100_000);
  assert.ok(record.evidence.sources.includes("p4-sc-al-sgo-law"));
  const credit = (donated: number, liability: number) =>
    Math.min(
      (donated * p["contribution-percent"].value) / 100,
      (liability * p["tax-liability-limit-percent"].value) / 100,
      p["maximum-per-return"].value,
    );
  assert.equal(credit(80_000, 80_000), 80_000);
  assert.equal(credit(150_000, 150_000), 100_000);
  assert.equal(p.refundable, false);
});

test("LA Pathways: unused 2026 professional credits are published $2249/$2997/$3748/$4495", () => {
  const record = unusedProgram("LA", "la-unused-school-readiness-directors-staff");
  assert.equal(record.evidence.estimated, false);
  assert.equal(record.evidence.basis, "published");
  assert.ok(record.evidence.sources.includes("p4-sc-la-pathways-2026"));
  assert.deepEqual(
    record.params["amount-by-level"].map((d: RowDatum) => d.value),
    [2_249, 2_997, 3_748, 4_495],
  );
  for (const d of record.params["amount-by-level"] as RowDatum[]) {
    assert.equal(d.evidence.estimated, false);
    assert.equal(d.evidence.basis, "published");
  }
});

test("LA RS47:297.24: unused firearm credit requires a Louisiana dealer transaction and return receipts", () => {
  const record = unusedProgram("LA", "la-unused-firearm-safety");
  const p = record.params;
  assert.equal(p["louisiana-sales-transaction-required"], true);
  assert.equal(p["dealer-required-to-collect-sales-and-use-tax"], true);
  assert.equal(p["purchase-receipts-with-return-required"], true);
  assert.doesNotMatch(p.eligibility, /DPS|public safety/i);
  assert.equal(p.maximum.value, 500);
  assert.equal(p.refundable, false);
  assert.equal(p["carryforward-years"].value, 5);
  assert.ok(record.evidence.sources.includes("p4-sc-la-firearm-law"));
});

test("LA RS47:6044: unused fortified-roof credit is nonrefundable with three-year carryforward", () => {
  const record = unusedProgram("LA", "la-unused-fortified-roof", true);
  assert.equal(record.params.refundable, false);
  assert.equal(record.params["carryforward-years"].value, 3);
  assert.equal(record.params.maximum.value, 10_000);
  assert.ok(record.evidence.sources.includes("p4-sc-la-roof-law"));
});

test("MS SB3124: unused pregnancy-resource credit includes individual nonbusiness taxpayers in 2026", () => {
  const record = unusedProgram("MS", "ms-unused-pregnancy-resource-charitable");
  assert.equal(record.params["business-only"], false);
  assert.ok(record.evidence.sources.includes("p4-sc-ms-pregnancy-law"));
  assert.equal(record.effective.from, "2026-01-01");
  assert.equal(record.effective.through, "2026-12-31");
});

type Levy = {
  id: string;
  component: string;
  effective: { from: string; through: string };
  annualTaxAtBenchmark: { value: number };
};
type Area = {
  id: string;
  residents: { value: number };
  countyAnnualTaxAtBenchmark: { value: number };
  cityAnnualTaxAtBenchmark: { value: number };
  levies: Levy[];
};
const localAreas = (code: string): Area[] => column(code).localIncome.population.areas;
const placeAreas = (code: string, fips: string) => localAreas(code).filter(area => area.id.includes(`-place-${fips}`));

test("AL primary returns: Beaverton and Notasulga 1%, Tarrant 0.5% adds $0.41 statewide", () => {
  for (const [fips, dollars] of [
    ["04948", 750],
    ["55440", 750],
    ["74976", 375],
  ] as const) {
    const areas = placeAreas("AL", fips);
    assert.ok(areas.length > 0);
    for (const area of areas) assert.equal(area.cityAnnualTaxAtBenchmark.value, dollars);
  }
  const al = column("AL").localIncome.population;
  const tarrant = placeAreas("AL", "74976")[0];
  assert.equal(Math.round(((375 * tarrant.residents.value) / al.stateTotal.value) * 100) / 100, 0.41);
  assert.ok(placeAreas("AL", "55440").every(area => area.countyAnnualTaxAtBenchmark.value === 0));
});

test("KY collecting authorities: Georgetown $1,875, Fayette school $375, Jeffersontown city $750", () => {
  const georgetown = placeAreas("KY", "30700")[0];
  assert.equal(georgetown.cityAnnualTaxAtBenchmark.value, 750);
  assert.equal(georgetown.countyAnnualTaxAtBenchmark.value, 1_125);
  assert.equal(georgetown.cityAnnualTaxAtBenchmark.value + georgetown.countyAnnualTaxAtBenchmark.value, 1_875);
  const fayette = placeAreas("KY", "46027")[0];
  const school = fayette.levies.filter(levy => levy.id === "ky-fayette-school");
  assert.equal(school.length, 1);
  assert.equal(school[0].component, "county");
  assert.equal(school[0].annualTaxAtBenchmark.value, 375);
  assert.equal(fayette.countyAnnualTaxAtBenchmark.value, 2_062.5);
  const statewide = (375 * fayette.residents.value) / column("KY").localIncome.population.stateTotal.value;
  assert.equal(Math.round(statewide * 100) / 100, 26.84);
  assert.equal(placeAreas("KY", "40222")[0].cityAnnualTaxAtBenchmark.value, 750);
});

test("KY Elsmere July 1 increase is day-weighted, rather than carrying 1.25% all year", () => {
  const elsmere = placeAreas("KY", "24778")[0];
  const city = elsmere.levies.filter(levy => levy.component === "city");
  assert.deepEqual(
    city.map(levy => levy.effective),
    [
      { from: "2026-01-01", through: "2026-06-30" },
      { from: "2026-07-01", through: "2026-12-31" },
    ],
  );
  const expected = (75_000 * (0.0125 * 181 + 0.0175 * 184)) / 365;
  assert.ok(Math.abs(elsmere.cityAnnualTaxAtBenchmark.value - expected) < 1e-9);
});

test("KY school inventory: six extra county levies, block splits, and no duplicate Jefferson levy", () => {
  const areas = localAreas("KY");
  for (const name of ["boone", "cumberland", "fayette", "marshall", "scott", "warren"]) {
    const levies = areas.flatMap(area => area.levies.filter(levy => levy.id === `ky-${name}-school`));
    assert.ok(levies.length > 0, name);
    assert.ok(levies.every(levy => levy.component === "county" && levy.annualTaxAtBenchmark.value === 375));
  }
  for (const county of ["015", "227"]) {
    const overlaps = areas.filter(area => area.id.startsWith(`ky-county-${county}-`) && area.residents.value > 0);
    assert.ok(overlaps.some(area => area.id.endsWith("-school")));
    assert.ok(overlaps.some(area => area.id.endsWith("-no-school")));
    for (const area of overlaps) {
      assert.equal(
        area.levies.some(levy => /-(boone|warren)-school$/.test(levy.id)),
        !area.id.endsWith("-no-school"),
      );
    }
  }
  for (const area of areas.filter(area => area.id.startsWith("ky-county-111-"))) {
    assert.ok(Math.abs(area.countyAnnualTaxAtBenchmark.value - 1_650) < 1e-9);
    assert.equal(area.levies.filter(levy => levy.component === "county").length, 1);
  }
});

test("KY municipal audit replaces blanket proxies and includes Falmouth's new July levy", () => {
  const proxies = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "local-proxies.json"), "utf8"));
  assert.deepEqual(proxies.cities, []);
  const packet = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "packets/KY-local.json"), "utf8"));
  assert.ok(packet.levies.every((levy: { source: string }) => levy.source !== "p4-sc-ky-city-register"));
  const falmouth = localAreas("KY").find(area => area.levies.some(levy => levy.id === "ky-city-26434"));
  assert.ok(falmouth);
  assert.ok(Math.abs(falmouth.cityAnnualTaxAtBenchmark.value - (75_000 * 0.015 * 184) / 365) < 1e-9);
  const somerset = placeAreas("KY", "71688")[0];
  assert.equal(somerset.cityAnnualTaxAtBenchmark.value, 900);
});

test("KY every audited city resolves to Census place IDs and its taxing areas", () => {
  const audit = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "city-rate-audit.json"), "utf8"));
  const packet = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "packets/KY-local.json"), "utf8"));
  const places = new Set(
    packet.counties.flatMap((county: { places: { id: string }[] }) => county.places.map(p => p.id)),
  );
  const allAreas = localAreas("KY");
  assert.equal(new Set(audit.map((row: { placeId: string }) => row.placeId)).size, audit.length);
  for (const row of audit as { name: string; placeId: string; rate: number }[]) {
    assert.match(row.placeId, /^\d{5}$/, row.name);
    assert.ok(places.has(`ky-place-${row.placeId}`), row.name);
    const areas = allAreas.filter(area => area.id.includes(`-place-${row.placeId}`));
    assert.ok(areas.length > 0, row.name);
    if (row.rate > 0)
      assert.ok(
        areas.every(area => area.cityAnnualTaxAtBenchmark.value > 0),
        row.name,
      );
  }
  assert.equal(audit.find((row: { name: string }) => row.name === "Middlesboro").placeId, "51924");
});

test("KY Middlesborough Census place 51924 retains its published 2% city levy: $1500 at $75k", () => {
  const areas = placeAreas("KY", "51924");
  assert.equal(areas.length, 1);
  assert.equal(areas[0].cityAnnualTaxAtBenchmark.value, 1_500);
  assert.equal(areas[0].countyAnnualTaxAtBenchmark.value, 0);
});

test("KY Winchester's $1612.50 city payment fully offsets Clark County's $1125", () => {
  const areas = placeAreas("KY", "83676");
  assert.equal(areas.length, 1);
  assert.ok(Math.abs(areas[0].cityAnnualTaxAtBenchmark.value - 1_612.5) < 1e-9);
  assert.equal(areas[0].countyAnnualTaxAtBenchmark.value, 0);
  const remainder = localAreas("KY").find(area => area.id === "ky-county-049-remainder");
  assert.ok(remainder);
  assert.equal(remainder.countyAnnualTaxAtBenchmark.value, 1_125);
});

test("KY Owensboro's $75k wages are excluded from Daviess County: city $1335, county $0", () => {
  const areas = placeAreas("KY", "58620");
  assert.equal(areas.length, 1);
  assert.equal(areas[0].cityAnnualTaxAtBenchmark.value, 1_335);
  assert.equal(areas[0].countyAnnualTaxAtBenchmark.value, 0);
  const remainder = localAreas("KY").find(area => area.id === "ky-county-059-remainder");
  assert.ok(remainder);
  assert.equal(remainder.countyAnnualTaxAtBenchmark.value, 750);
});

test("KY three corrected intersections lower the population-weighted $75k default by $11.82", () => {
  const local = column("KY").localIncome;
  // Census 2025 place-part counts; all other areas and liabilities are unchanged from the reviewed packet.
  const countyChange = (-19_514 * 1_125 - 60_892 * 750) / 4_606_864;
  const cityChange = (8_776 * 1_500) / 4_606_864;
  assert.equal(Math.round((countyChange + cityChange) * 100) / 100, -11.82);
  assert.ok(
    Math.abs(local.countyEffectivePercentOfGross.value * 750 - (1.1771697731110216 * 750 + countyChange)) < 1e-9,
  );
  assert.ok(Math.abs(local.cityEffectivePercentOfGross.value * 750 - (0.48423479710763456 * 750 + cityChange)) < 1e-9);
  assert.ok(
    Math.abs(local.basicEffectivePercentOfGross.value * 750 - (1.6614045702186562 * 750 + countyChange + cityChange)) <
      1e-9,
  );
});

test("Fuel evidence includes operative KY scan transcription and AR October notice", () => {
  const sources = path.join(root, "docs/verification/2026/sources");
  assert.match(fs.readFileSync(path.join(sources, "p4-sc-ky-gas-order.txt"), "utf8"), /reduced by10 cents/);
  const ar = column("AR").driving.gasoline.periods[0].rate;
  assert.ok(ar.evidence.sources.includes("p4-sc-ar-gas-october"));
  assert.equal(ar.value, 0.25);
  assert.match(
    fs.readFileSync(path.join(sources, "p4-sc-ar-gas-october.txt"), "utf8"),
    /October 1, 2026 through September 30, 2027/,
  );
});
