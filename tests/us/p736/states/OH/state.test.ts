import test from "node:test";
import { preview, summary } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, captures, type Row, readTable, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("OH");
const launch = loadProfiles(2026);
const home = "US-OH";

// OH/worksheet.py --edits, single owner/renter then joint owner/renter. Null means not offered.
const edited: Record<string, (number | null)[]> = {
  "taxable-spending": [16886.0043, 13719.9669, 18444.5306, 15278.4932],
  "sales-rate": [15782.1347, 12616.0973, 17962.0523, 14796.0149],
  "county-rate": [16059.3893, 12893.3519, 18457.7115, 15291.6741],
  "city-rate": [15723.6977, 12557.6603, 17944.2142, 14778.1768],
  "charitable-gifts": [15456.3399, 12290.3025, 17398.1932, 14232.1558],
  "medical-expenses": [15261.5733, 12095.5359, 17411.6834, 14245.646],
  "health-premium": [16035.0572, 12869.0198, 19490.9542, 16324.9168],
  "home-value": [18640.2069, null, 20702.0602, null],
  "mortgage-interest": [15084.3399, null, 17638.1932, null],
  "property-bill": [18410.3025, null, 20472.1558, null],
  "property-bill-before-relief": [18410.3025, null, 20472.1558, null],
  "driving-distance": [15627.7661, 12461.7287, 17468.3374, 14302.3],
  "no-gasoline": [15355.058, 12189.0206, 17195.6292, 14029.5918],
  "traditional-401k": [14016.1584, 10850.121, 14062.0216, 10895.9842],
  "roth-401k": [15576.3399, 12410.3025, 17638.1932, 14472.1558],
  rent: [null, 12410.3025, null, 14472.1558],
  "housing-subsidy": [null, 12410.3025, null, 14472.1558],
  "premium-payer": [null, null, 17638.1932, 14472.1558],
};
// OH/worksheet.py --columns ND, then NY. Signed Ohio total beside each home, owner then renter.
const columns: Record<string, Record<"ND" | "NY", number[]>> = {
  single: { ND: [15838.0238, 12328.0957], NY: [18174.1299, 12306.806] },
  "single-eitc": { ND: [4914.5281, 1404.6], NY: [7217.1002, 1349.7762] },
  "single-high-itemizing": { ND: [87017.7758, 92972.0946], NY: [88664.3962, 93015.6859] },
  "hoh-one-child": { ND: [9137.5718, 5627.6437], NY: [11441.2373, 5573.9134] },
  "hoh-eitc-two-children": { ND: [-2924.1594, -6434.0875], NY: [-651.4764, -6518.8003] },
  "hoh-child-care": { ND: [3235.7793, -274.1489], NY: [5537.2578, -330.0661] },
  "mfj-no-children": { ND: [27063.4061, 23553.478], NY: [29298.3969, 23431.073] },
  "mfj-two-children": { ND: [17932.1549, 14422.2268], NY: [20118.3027, 14250.9788] },
  "mfj-child-care": { ND: [18275.7556, 14765.8275], NY: [20462.2679, 14594.944] },
  "mfj-eitc-two-children": { ND: [-3371.337, -6881.2651], NY: [-1195.3952, -7062.7191] },
  "mfj-high-itemizing": { ND: [122807.9191, 128780.3737], NY: [124452.3489, 128633.1827] },
  "single-senior-retired": { ND: [3541.2869, 976.2869], NY: [3515.2586, 950.2586] },
  "mfj-senior-retired": { ND: [4088.6708, 1523.6708], NY: [3958.2468, 1393.2468] },
  "single-senior-working-pension": { ND: [37388.4019, 34823.4019], NY: [37399.1882, 34834.1882] },
  "mfj-senior-working": { ND: [14470.6549, 11905.6549], NY: [14342.7824, 11777.7824] },
};

function* scenarios() {
  assert.deepEqual(launch.editableInputs.profiles, ["single", "mfj-two-children"]);
  for (const [i, name] of launch.editableInputs.profiles.entries()) {
    const profile = launch.profiles.find(p => p.id === name);
    assert.ok(profile);
    assert.deepEqual(profile.tenures, ["owner", "renter"]);
    for (const [j, tenure] of profile.tenures.entries())
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, name, tenure, home)) continue;
        const id = [name, tenure, edit.id].join("/");
        const scenario = editedScenario(profileScenario(profile, tenure, home), edit);
        assert.ok(!("invalid" in scenario), id);
        yield { id, scenario, expected: edited[edit.id]?.[2 * i + j] };
      }
  }
}

if (process.argv.includes("--export-edits")) {
  for (const { id, scenario } of scenarios()) console.log(JSON.stringify({ id, scenario }));
} else {
  const data = loadYear(2026);
  const column = data.jurisdictions.find(c => c.jurisdiction === home);
  assert.ok(column);
  const ctx = { data, launch, base: captures(), previous: readTable("triage", "live") };

  test("OH edited totals agree with the publisher worksheet in both tenures", () => {
    const cases = [...scenarios()];
    assert.equal(cases.length, 58);
    for (const { id, scenario, expected } of cases) {
      assert.ok(typeof expected === "number", id);
      const { results } = calculateHousehold(scenario, { ...data, jurisdictions: [column] });
      const { tax } = results[0];
      assert.equal(tax.status, "complete", id);
      assert.ok(assert.within(tax.netYearlyTax, expected, 0.01), `${id}: ${tax.netYearlyTax} versus ${expected}`);
    }
  });

  test("OH line amounts, remittances and comparison columns agree with the publisher worksheet", () => {
    const evidence = readEvidence("OH");
    const result = preview("OH", ctx);
    const { tables, runs } = result;
    const cases = assert.cases(new Set(["OH"]), launch, data);
    assert.equal(cases.length, 30);
    const totals = new Map(runs.map(r => [r.id, r]));
    for (const sample of cases) {
      const { profile, tenure } = sample.input;
      const id = ["OH", profile, tenure].join("/");
      assert.check(id);
      const sheet: Row | undefined = tables.hand.get(id);
      const { tax, incomeTax } = sample.result;
      assert.ok(sheet && tax.status === "complete" && incomeTax.status === "complete", id);
      const near = (field: string, actual: number | undefined) => {
        // A blank worksheet cell is missing evidence, never zero.
        assert.match(sheet[field], /^-?\d+\.\d{4}$/, `${id}/${field}`);
        assert.ok(typeof actual === "number", `${id}/${field}`);
        assert.ok(assert.within(actual, Number(sheet[field]), 0.0001), `${id}/${field}: ${actual}`);
      };
      const { federal, stateReturn, stateTaxes, estimatedStateLocalIncomeTaxPaid: paid } = incomeTax.value;
      const [base] = stateReturn.bases;
      near("signed", tax.netYearlyTax);
      near("state-payment", paid.value);
      near("oh-agi", base.adjustedGrossIncome);
      near("oh-exemption", base.exemptions);
      near("oh-taxable", base.taxableIncome);
      near("oh-tax", stateTaxes[0].taxBeforeCredits);
      near("federal-agi", federal.adjustedGrossIncome);
      near("federal-taxable", federal.taxableIncome);
      near("federal-eic", federal.earnedIncomeCredit);
      assert.deepEqual(stateTaxes[0].refundableCredits, [], id);
      const local = (line: string) => {
        const found = tax.lines.filter(l => l.id === line);
        assert.equal(found.length, 1, `${id}/${line}`);
        const { amount } = found[0];
        assert.ok(typeof amount === "number", `${id}/${line}`);
        return amount;
      };
      const school = local("county-income");
      const city = local("city-income");
      near("county-income", school);
      near("city-income", city);
      const refund = tax.lines.reduce((n, l) => n - (l.category === "refundable-credit" ? (l.amount ?? NaN) : 0), 0);
      // The app prices only the two net lines. Up to three cells rounded to four places can differ by 0.00015.
      const reconciles = (row: Row) => {
        const cell = (field: string) => {
          assert.match(row[field], /^-?\d+\.\d{4}$/, `${id}/${field}`);
          return Number(row[field]);
        };
        return (
          assert.within(cell("oh-school-levy") - cell("oh-school-senior"), school, 0.0002) &&
          assert.within(cell("oh-city-home") + cell("oh-city-work") - cell("oh-city-credit"), city, 0.0002) &&
          assert.within(cell("default-local-refund"), refund, 0.0001)
        );
      };
      assert.ok(reconciles(sheet), `${id} local parts`);
      for (const field of [
        "oh-school-levy",
        "oh-school-senior",
        "oh-city-home",
        "oh-city-work",
        "oh-city-credit",
        "default-local-refund",
      ])
        for (const step of [25, -25])
          assert.ok(!reconciles({ ...sheet, [field]: (Number(sheet[field]) + step).toFixed(4) }), `${id}/${field}`);

      for (const neighbour of ["ND", "NY"] as const) {
        const other = data.jurisdictions.find(c => c.jurisdiction === `US-${neighbour}`);
        const p = launch.profiles.find(p => p.id === profile);
        assert.ok(other && p);
        const scenario = profileScenario(p, tenure, `US-${neighbour}`, home);
        const { results } = calculateHousehold(scenario, { ...data, jurisdictions: [other, column] });
        const beside = results[1].tax;
        assert.equal(beside.status, "complete", id);
        const expected = columns[profile][neighbour][tenure === "owner" ? 0 : 1];
        assert.ok(
          assert.within(beside.netYearlyTax, expected, 0.01),
          `${id} beside ${neighbour}: ${beside.netYearlyTax}`,
        );
      }

      const run = totals.get(id);
      assert.ok(run && acceptsRun(run), id);
      // Each local line and return line is required, and a wrong amount or swapped line fails.
      const swap = { "county-income": sheet["city-income"], "city-income": sheet["county-income"] };
      const mutations: Row[] = [
        ...["county-income", "city-income", "default-city-income", "oh-other-worker-payroll", "oh-eitc"].map(f => ({
          [f]: "",
        })),
        // Retired homes owe no wage tax. Their share of village tax, $0.04 or $0.07, is the whole line.
        { "city-income": "0.0000" },
        swap,
        { "state-income": (Number(sheet["state-income"]) + 1).toFixed(4) },
        { "state-refund": "1.0000" },
      ];
      for (const mutation of mutations) {
        const hand = new Map(tables.hand).set(id, { ...sheet, ...mutation });
        assert.equal(
          acceptsRun(scoreCase(sample, { ...tables, hand }, evidence)),
          false,
          JSON.stringify([id, mutation]),
        );
      }
    }
    const { cases: n, pass, incomplete, rawMismatch, worst, otherBlockers, publication } = summary(result);
    assert.deepEqual([n, pass, incomplete, rawMismatch, otherBlockers], [30, 30, 0, 0, 0]);
    assert.equal(publication, "published");
    assert.equal(worst?.id, "OH/mfj-senior-working/owner");
  });
}
