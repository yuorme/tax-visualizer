import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("MI");

const states = ["MI", "MN"] as const;
type State = (typeof states)[number];
const launch = loadProfiles(2026);
// MI/worksheet.py --columns. Difference from the destination-home total, owner then renter.
const movement: Record<string, Record<State, number[]>> = {
  single: { MI: [1844.9393, -198.2677], MN: [-838.6142, 175.3481] },
  "single-eitc": { MI: [2736.0302, -126.1768], MN: [-834.5127, 260.4496] },
  "single-high-itemizing": { MI: [697.7458, -80.995], MN: [-545.165, -22.9506] },
  "hoh-one-child": { MI: [2044.7575, -205.4496], MN: [-822.0345, 219.9278] },
  "hoh-eitc-two-children": { MI: [2664.3029, -180.9041], MN: [-815.0303, 293.932] },
  "hoh-child-care": { MI: [2301.3029, -198.9041], MN: [-821.9714, 241.9909] },
  "mfj-no-children": { MI: [1106.1261, -39.0809], MN: [-844.3226, 7.6397] },
  "mfj-two-children": { MI: [1088.217, -56.99], MN: [-816.7002, 35.2621] },
  "mfj-child-care": { MI: [1081.1261, -64.0809], MN: [-819.1611, 32.8012] },
  "mfj-eitc-two-children": { MI: [2582.9443, -186.2628], MN: [-815.6433, 298.319] },
  "mfj-high-itemizing": { MI: [687.9128, -182.4446], MN: [-592.544, -8.8927] },
  "single-senior-retired": { MI: [-12.6314, -193.6314], MN: [14.831, 264.831] },
  "mfj-senior-retired": { MI: [-22.8991, -95.8991], MN: [12.4985, 214.4985] },
  "single-senior-working-pension": { MI: [-49.2677, -49.2677], MN: [-2.6164, -2.6164] },
  "mfj-senior-working": { MI: [-28.0809, -28.0809], MN: [12.1672, 160.1672] },
};
// MI/worksheet.py --edits, single owner/renter then joint owner/renter. Null means unavailable.
const edited: Record<string, Record<State, (number | null)[]>> = {
  "taxable-spending": {
    MI: [16122.2466, 12877.4085, 18088.0219, 15026.1837],
    MN: [18255.2581, 13718.644, 19085.1867, 15239.5726],
  },
  "sales-rate": {
    MI: [15270.2466, 12025.4085, 17828.5219, 14766.6837],
    MN: [16731.5721, 12194.958, 18114.8437, 14269.2296],
  },
  "county-rate": {
    MI: [15554.2466, 12309.4085, 18315.0219, 15253.1837],
    MN: [17243.8221, 12707.208, 18974.2187, 15128.6046],
  },
  "city-rate": {
    MI: [15710.8979, 12466.0597, 18591.2421, 15529.4039],
    MN: [17543.8221, 13007.208, 19474.2187, 15628.6046],
  },
  "charitable-gifts": {
    MI: [14834.2466, 11589.4085, 17075.0219, 14013.1837],
    MN: [16285.8221, 11749.208, 17596.2187, 13750.6046],
  },
  "medical-expenses": {
    MI: [14954.2466, 11709.4085, 17315.0219, 14253.1837],
    MN: [16547.8221, 12107.208, 17974.2187, 14128.6046],
  },
  "health-premium": {
    MI: [15376.3779, 12131.5397, 19177.1089, 16115.2707],
    MN: [17147.3376, 12630.7236, 20031.4711, 16455.857],
  },
  "home-value": { MI: [18290.9988, null, 19933.7741, null], MN: [18121.3653, null, 19451.7618, null] },
  "mortgage-interest": { MI: [14522.2466, null, 17315.0219, null], MN: [15825.8221, null, 17974.2187, null] },
  "property-bill": { MI: [16710.4085, null, 20253.1837, null], MN: [19068.208, null, 20398.6046, null] },
  "property-bill-before-relief": { MI: [16710.4085, null, 20253.1837, null], MN: [19068.208, null, 20398.6046, null] },
  "driving-distance": {
    MI: [15040.3707, 11795.5325, 17075.1783, 14013.3401],
    MN: [16692.4237, 12155.8096, 17774.2682, 13928.6541],
  },
  "no-gasoline": {
    MI: [14628.2789, 11383.4407, 16663.0865, 13601.2483],
    MN: [16395.27, 11858.656, 17477.1146, 13631.5005],
  },
  "traditional-401k": {
    MI: [13066.4033, 9821.5651, 13483.3352, 10403.497],
    MN: [14703.9326, 9957.3185, 14023.9047, 9486.2906],
  },
  "roth-401k": {
    MI: [14954.2466, 11709.4085, 17315.0219, 14253.1837],
    MN: [16643.8221, 12107.208, 17974.2187, 14128.6046],
  },
  rent: { MI: [null, 11246.4085, null, 14253.1837], MN: [null, 11932.208, null, 14128.6046] },
  "housing-subsidy": { MI: [null, 11709.4085, null, 14253.1837], MN: [null, 12107.208, null, 14128.6046] },
  "premium-payer": { MI: [null, null, 17315.0219, 14253.1837], MN: [null, null, 18025.2187, 14179.6046] },
};

function* scenarios(state: State) {
  const home = `US-${state}` as const;
  assert.deepEqual(launch.editableInputs.profiles, ["single", "mfj-two-children"]);
  for (const [i, name] of launch.editableInputs.profiles.entries()) {
    const profile = launch.profiles.find(p => p.id === name);
    assert.ok(profile);
    assert.deepEqual(profile.tenures, ["owner", "renter"]);
    for (const [j, tenure] of profile.tenures.entries()) {
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, name, tenure, home)) continue;
        const id = [state, name, tenure, edit.id].join("/");
        const scenario = editedScenario(profileScenario(profile, tenure, home), edit);
        assert.ok(!("invalid" in scenario), id);
        yield { id, scenario, expected: edited[edit.id]?.[state][2 * i + j] };
      }
    }
  }
}

if (process.argv.includes("--export-edits")) {
  for (const state of states)
    for (const { id, scenario } of scenarios(state)) console.log(JSON.stringify({ id, scenario }));
} else {
  const data = loadYear(2026);
  const selfPath = fileURLToPath(import.meta.url);
  const worksheetPath = fileURLToPath(new URL("./worksheet.py", import.meta.url));
  const parseReplay = (output: string) =>
    output
      .trim()
      .split("\n")
      .map(line => {
        const [id, value] = line.split(" ");
        return [id, value] as const;
      });

  // Hand check on MI/single/renter/traditional-401k (MCL 206.510(1), RAB 2015-18, IRS Topic 424):
  // $60,000 gross - $1,672 §125 - $10,000 traditional 401(k) = $48,328 resources.
  // Rent credit = round(0.60 * (round(0.23 * $14,640) - round(0.032 * $48,328)))
  //             = round(0.60 * ($3,367 - $1,546)) = round($1,092.60) = $1,093.
  // Adding the $10,000 deferral back raises resources to $58,328 (floor $1,866),
  // cutting the credit to round(0.60 * ($3,367 - $1,866)) = $901 (+$192.00 total, $10,013.5651 vs $9,821.5651).
  test("MI/worksheet.py --edits matches edited expectations on every exported scenario", () => {
    const exported = execFileSync(process.execPath, ["--import", "tsx", selfPath, "--export-edits"], {
      encoding: "utf8",
    });
    const replayed = execFileSync("python3", ["-B", worksheetPath, "--edits"], {
      encoding: "utf8",
      input: exported,
    });
    const expected = states.flatMap(state =>
      [...scenarios(state)].map(({ id, expected }) => {
        assert.ok(typeof expected === "number", id);
        return [id, expected.toFixed(4)] as const;
      }),
    );
    assert.equal(expected.length, 116);
    assert.deepEqual(parseReplay(replayed), expected);
  });

  for (const state of states) {
    const index = data.jurisdictions.findIndex(c => c.jurisdiction === `US-${state}`);
    const column = data.jurisdictions[index];
    const neighbour = data.jurisdictions[index - 1];
    test(`${state} editor totals agree with the signed worksheet on every offered edit`, () => {
      const cases = [...scenarios(state)];
      assert.equal(cases.length, 58);
      for (const { id, scenario, expected } of cases) {
        assert.ok(typeof expected === "number", id);
        const {
          results: [{ tax }],
        } = calculateHousehold(scenario, { ...data, jurisdictions: [column] });
        assert.equal(tax.status, "complete", id);
        assert.ok(assert.within(tax.netYearlyTax, expected, 0.01), `${id}: ${tax.netYearlyTax} versus ${expected}`);
      }
    });

    test(`${state} home and comparison column preserve all Midwest cells and use each reviewed line once`, () => {
      const codes = new Set([state]);
      const tables = selected(captures(), codes);
      const evidence = readEvidence(state);
      const changes = parseTable(readFileSync(new URL(`../${state}/hand.csv`, import.meta.url), "utf8"));
      assert.equal(changes.size, state === "MI" ? 4 : 5);
      const cases = assert.cases(codes, launch, data);
      assert.equal(cases.length, 30);
      const replayedColumns = execFileSync("python3", ["-B", worksheetPath, "--columns"], {
        encoding: "utf8",
        input: `${cases.map(({ input, digest }) => JSON.stringify({ ...input, digest })).join("\n")}\n`,
      });
      assert.deepEqual(
        parseReplay(replayedColumns),
        cases.map(({ input: { profile, tenure } }) => [
          [state, profile, tenure].join("/"),
          movement[profile][state][tenure === "owner" ? 0 : 1].toFixed(4),
        ]),
      );
      for (const sample of cases) {
        const { profile, tenure, county, heatingClaim, homesteadReceipt } = sample.input;
        const id = [state, profile, tenure].join("/");
        assert.check(id);
        assert.deepEqual([county, heatingClaim, homesteadReceipt], [null, false, false], id);
        const { tax, incomeTax } = sample.result;
        assert.equal(tax.status, "complete", id);
        assert.equal(incomeTax.status, "complete", id);
        const p = launch.profiles.find(p => p.id === profile);
        assert.ok(p);
        const scenario = profileScenario(p, tenure, neighbour.jurisdiction, column.jurisdiction);
        const {
          results: [, other],
        } = calculateHousehold(scenario, { ...data, jurisdictions: [neighbour, column] });
        assert.equal(other.tax.status, "complete", id);
        assert.equal(neighbour.jurisdiction, state === "MI" ? "US-ME" : "US-MI");
        const shift = other.tax.netYearlyTax - tax.netYearlyTax - movement[profile][state][tenure === "owner" ? 0 : 1];
        assert.ok(assert.within(shift, 0, 0.01), `${id} column movement off by ${shift}`);
        const original = tables.hand.get(id);
        assert.ok(original);
        const sheet = changes.get(id) ?? original;
        for (const [field, cell] of Object.entries(original))
          if (cell) assert.equal(sheet[field], cell, `${id}/${field}`);
        const staged = { ...tables, hand: new Map(tables.hand).set(id, sheet) };
        const run = scoreCase(sample, staged, evidence);
        assert.ok(acceptsRun(run), id);
        assert.ok(run.comparable && run.handDelta !== undefined);
        assert.ok(assert.atMost(run.comparable.delta + run.handDelta + shift, 0, 15), id);
        const raw = scoreCase(sample, tables, { ...evidence, findings: [] });
        assert.equal(acceptsRun(raw), !changes.has(id), id);
        assert.equal(run.delta, raw.delta, id);
        const { nonrefundableCredits, refundableCredits } = incomeTax.value.stateTaxes[0];
        const credit = (program: string) =>
          [...nonrefundableCredits, ...refundableCredits].find(c => c.programId === program)?.amount ?? 0;
        if (state === "MI") {
          assert.equal(credit("mi-home-heating"), 0, id);
          assert.equal(credit("mi-farmland-preservation"), 0, id);
        } else if (profile.includes("-senior-")) {
          const renter: Record<string, number> = {
            "single-senior-retired": 2151,
            "mfj-senior-retired": 1593,
            "single-senior-working-pension": 0,
            "mfj-senior-working": 632,
          };
          assert.equal(credit("mn-renter-credit"), tenure === "owner" ? 0 : renter[profile], id);
          assert.equal(sheet.property, tenure === "owner" ? "1578.0000" : "0.0000", id);
          assert.equal(sheet["mn-homeowner-refund"], "0.0000", id);
        }
        if (!changes.has(id)) continue;
        const check = (field: string, n: number) => assert.equal(sheet[field], n.toFixed(4), `${id}/${field}`);
        const line = tax.lines.find(l => l.id === "state-income")?.amount;
        const replacement = state === "MI" ? "review-mi-refund" : "review-mn-net";
        if (state === "MI") {
          const joint = profile === "mfj-senior-retired";
          const resources = joint ? 70000 : 44000;
          const eligible = tenure === "owner" ? 3000 : Math.round(14640 * 0.23);
          const award = Math.round(Math.round((eligible - resources * 0.032) * 0.6) * (joint ? 0.4 : 1));
          check("mi-premiums", 0);
          check("mi-resources", resources);
          check(replacement, award);
          assert.equal(credit("mi-homestead-credit"), award, id);
          assert.equal(line, -award, id);
        } else {
          const high = profile === "single-high-itemizing";
          const care = profile === "mfj-child-care";
          const marriage = high ? 0 : care ? 215 : 77;
          const rent = profile === "mfj-two-children" && tenure === "renter" ? 270 : 0;
          const basic = high ? 21529 : care ? 3466 : 2786;
          check("mn-taxable", high ? 276387 : care ? 61329 : 51329);
          check("mn-standard-limited", high ? 13682 : 30600);
          check("mn-itemized-limited", high ? 15399 : tenure === "owner" ? 3576 : 0);
          check("mn-charity-subtraction", high ? 8259 : 0);
          check("mn-basic", basic);
          check("mn-marriage", marriage);
          check("mn-renter-credit", rent);
          check(replacement, basic - marriage - rent);
          assert.equal(credit("mn-marriage"), marriage, id);
          assert.equal(credit("mn-renter-credit"), rent, id);
          assert.equal(line, basic - marriage - rent, id);
        }
        for (const mutation of [
          { [replacement]: String(-Number(sheet[replacement])) },
          { [state === "MI" ? "mi-home-heating" : "mn-homeowner-refund"]: "" },
        ]) {
          const hand = new Map(staged.hand).set(id, { ...sheet, ...mutation });
          assert.equal(acceptsRun(scoreCase(sample, { ...staged, hand }, evidence)), false, id);
        }
      }
    });
  }
}
