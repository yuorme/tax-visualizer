import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  acceptsRun,
  captures,
  parseTable,
  scoreCase,
  selected,
  tolerance,
} from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("AL");

type State = "AL" | "AR";
const states: State[] = ["AL", "AR"];
// Published-line reconstruction from AL/worksheet.py. Each row is single owner/renter,
// then joint owner/renter. Null denotes a profile or tenure for which the edit is absent.
const signed: Record<string, Record<State, readonly (number | null)[]>> = {
  "taxable-spending": {
    AL: [15698.9155, 14840.2317, 17740.6347, 16881.951],
    AR: [15132.4743, 13975.1079, 16179.8667, 15022.5003],
  },
  "sales-rate": {
    AL: [14042.1655, 13183.4817, 16977.1347, 16118.451],
    AR: [13392.4743, 12235.1079, 15161.2513, 14003.8849],
  },
  "county-rate": {
    AL: [14671.5806, 13812.8969, 18031.5649, 17177.8812],
    AR: [14048.5943, 12891.2279, 16254.2421, 15096.8757],
  },
  "city-rate": {
    AL: [14898.1093, 14039.4256, 18410.7795, 17552.0957],
    AR: [14348.5943, 13191.2279, 16754.2421, 15596.8757],
  },
  "charitable-gifts": {
    AL: [13602.5405, 12743.8567, 16478.1647, 15624.481],
    AR: [13080.5943, 11968.2279, 14859.2421, 13741.8757],
  },
  "medical-expenses": {
    AL: [13472.5405, 12613.8567, 16518.1647, 15664.481],
    AR: [13160.5943, 12043.2279, 15180.2421, 14066.8757],
  },
  "health-premium": {
    AL: [14545.3985, 13686.7147, 18854.0262, 17995.3425],
    AR: [13920.6377, 12763.2713, 17107.5613, 15950.1948],
  },
  "home-value": { AL: [14986.8866, null, 17967.5108, null], AR: [14821.8672, null, 16630.515, null] },
  "mortgage-interest": { AL: [13164.5405, null, 16333.1647, null], AR: [12797.5943, null, 14840.2421, null] },
  "property-bill": { AL: [18943.8567, null, 21924.481, null], AR: [18162.2279, null, 20058.8757, null] },
  "property-bill-before-relief": { AL: [18943.8567, null, 21924.481, null], AR: [18162.2279, null, 20058.8757, null] },
  "driving-distance": {
    AL: [14063.3201, 13204.6364, 16721.1956, 15862.5119],
    AR: [13511.6701, 12354.3037, 15131.302, 13973.9356],
  },
  "no-gasoline": {
    AL: [13779.7918, 12921.108, 16437.6673, 15578.9836],
    AR: [13262.5784, 12105.212, 14882.2103, 13724.8439],
  },
  "traditional-401k": {
    AL: [12384.4955, 11525.8117, 13242.3447, 12383.661],
    AR: [11791.2712, 10633.9048, 11543.3282, 10385.9618],
  },
  "roth-401k": {
    AL: [14102.5405, 13243.8567, 17083.1647, 16224.481],
    AR: [13448.5943, 12291.2279, 15254.2421, 14096.8757],
  },
  rent: { AL: [null, 13243.8567, null, 16224.481], AR: [null, 12291.2279, null, 14096.8757] },
  "housing-subsidy": { AL: [null, 13243.8567, null, 16224.481], AR: [null, 12291.2279, null, 14096.8757] },
  "premium-payer": { AL: [null, null, 17083.1647, 16224.481], AR: [null, null, 15254.2421, 14096.8757] },
};

const editProfiles = ["single", "mfj-two-children"];
const tenures = ["owner", "renter"] as const;

function* editorCases(state: State) {
  const jurisdiction = `US-${state}` as const;
  const launch = loadProfiles(2026);
  assert.deepEqual(launch.editableInputs.profiles, editProfiles);
  for (const [profileIndex, profileId] of editProfiles.entries()) {
    const profile = launch.profiles.find(p => p.id === profileId);
    assert.ok(profile);
    assert.deepEqual(profile.tenures, tenures);
    for (const [tenureIndex, tenure] of tenures.entries()) {
      for (const edit of launch.editableInputs.edits) {
        const expected = signed[edit.id]?.[state][2 * profileIndex + tenureIndex];
        const id = `${state}/${profileId}/${tenure}/${edit.id}`;
        const available = offered(edit, profileId, tenure, jurisdiction);
        assert.equal(typeof expected === "number", available, id);
        if (!available) continue;
        assert.ok(typeof expected === "number", id);
        const scenario = editedScenario(profileScenario(profile, tenure, jurisdiction), edit);
        assert.ok(!("invalid" in scenario), id);
        yield { id, scenario, expected };
      }
    }
  }
}

if (process.argv.includes("--export-edits")) {
  for (const state of states)
    for (const { id, scenario } of editorCases(state)) console.log(JSON.stringify({ id, scenario }));
} else {
  const data = loadYear(2026);
  for (const state of states)
    test(`${state} signed annual tax matches the gross-pay benchmark after every offered edit`, () => {
      const jurisdictions = data.jurisdictions.filter(column => column.jurisdiction === `US-${state}`);
      const cases = [...editorCases(state)];
      assert.equal(cases.length, 58);
      for (const { id, scenario, expected } of cases) {
        const {
          results: [result],
        } = calculateHousehold(scenario, { ...data, jurisdictions });
        assert.equal(result.tax.status, "complete", id);
        assert.ok(
          assert.within(result.tax.netYearlyTax, expected, 0.01),
          `${id}: ${result.tax.netYearlyTax.toFixed(4)} actual, ${expected.toFixed(4)} from the worksheet`,
        );
        if (state === "AL" && id.endsWith("/traditional-401k")) {
          // Schedule A line 8 changes, but neither Form 40 band nor federal tax
          // changes anywhere in these four intervals (worksheet.py --bounds).
          const joint = scenario.filingUnit.adults.length === 2;
          const gross = joint ? 100_000 : 60_000;
          const excluded = joint ? 27_471 : 11_672;
          const paid = (weight: number) => (gross * weight) / 519_308_800;
          for (const [name, amount] of [
            ["county-income", paid(8308)],
            ["city-income", paid(557_661)],
          ] as const) {
            const actual: number | undefined = result.tax.lines.find(line => line.id === name)?.amount;
            assert.ok(actual !== undefined && assert.within(actual, amount, 0.01), `${id}/${name}`);
          }
          const delta = result.tax.netYearlyTax - expected;
          assert.ok(assert.atMost(delta, paid(8644), tolerance), id);
          // This bound is conditional on both cities taxing both reductions (#1006).
          assert.ok(assert.atMost(delta + (excluded * 274_638) / 519_308_800, 0, tolerance), id);
          if (!joint) assert.ok(assert.atMost(delta + (excluded * 336_335) / 519_308_800, 0, tolerance), id);
          // Allowing both exclusions everywhere outside Auburn fails both joint edits.
          if (joint) assert.ok((excluded * 480_856) / 519_308_800 > tolerance, id);
        }
      }
    });

  const launch = loadProfiles(2026);
  test("AL publishes under #736 and preserves both historical joint stress cases (#1006)", () => {
    assert.ok(launch.acceptance.verifiedJurisdictions.includes("US-AL"));
    const jurisdictions = data.jurisdictions.filter(column => column.jurisdiction === "US-AL");
    const edits = [...editorCases("AL")].filter(
      ({ id }) => id.includes("/mfj-two-children/") && id.endsWith("/traditional-401k"),
    );
    assert.equal(edits.length, 2);
    for (const { id, scenario, expected } of edits) {
      // Historical stress cases at the survey and published rates, before
      // Birmingham's deferral inclusion was verified. Only the city component changes.
      for (const rate of [2, 3]) {
        const weight = 274_638 + 35_765 + rate * 8644;
        const difference = (27_471 * weight + 100_000 * (3 - rate) * 8644) / 519_308_800;
        const cityEffectivePercentOfGross = 557_661 / 5_193_088 - difference / 1000;
        const alternative = structuredClone(scenario);
        alternative.homeOverrides = { home: scenario.home, year: scenario.year, cityEffectivePercentOfGross };
        const { tax, incomeTax } = calculateHousehold(alternative, { ...data, jurisdictions }).results[0];
        assert.equal(tax.status, "complete", id);
        assert.equal(incomeTax.status, "complete", id);
        assert.equal(incomeTax.value.stateReturn.bases[0].returnLines.occupationalDeduction, rate === 3 ? 91 : 90, id);
        assert.equal(incomeTax.value.federal.netIncomeTax, -457, id);
        assert.equal(
          tax.lines.find(line => line.id === "state-income")?.amount,
          scenario.tenure === "owner" ? 2943 : 2988,
          id,
        );
        assert.ok(assert.within(expected - tax.netYearlyTax, difference, 0.01), id);
        assert.ok(assert.above(expected - tax.netYearlyTax, tolerance), id);
      }
    }
  });

  test("AL traditional-deferral stress endpoints fail if local_payments drops exclusions (#973)", () => {
    // Auburn-only counterfactual in AL/worksheet.py local_payments (stress=True):
    // Denominator = 100 * 5,193,088 = 519,308,800 (2025 Census AL population).
    // Excluded weight = Macon County remainder (8,308 at 1%) + 28 non-Auburn taxing cities
    // (557,661 - 85,113 = 472,548, including Tuskegee at 3% under #999) = 480,856.
    // Neither Form 40's $100 table band nor federal tax changes across the local-tax drop:
    // - single/{owner,renter}: excluded = $1,672 (§125) + $10,000 (401k) = $11,672;
    //   drop = 11,672 * 480,856 / 519,308,800 = $10.8077 (line 8: $65 -> $55; taxable 37,778->37,788 / 38,682->38,692).
    //   owner: 12384.4955 - 10.8077 = 12373.6878; renter: 11525.8117 - 10.8077 = 11515.0040.
    // - mfj-two-children/{owner,renter}: excluded = $7,471 (§125) + $20,000 (2 * $10,000 401k) = $27,471;
    //   drop = 27,471 * 480,856 / 519,308,800 = $25.4369 (line 8: $109 -> $84; taxable 60,438->60,463 / 61,342->61,367).
    //   owner: 13242.3447 - 25.4369 = 13216.9078; renter: 12383.6610 - 25.4369 = 12358.2241.
    const edits = [...editorCases("AL")].filter(({ id }) => id.endsWith("/traditional-401k"));
    assert.equal(edits.length, 4);
    const worksheetPath = fileURLToPath(new URL("./worksheet.py", import.meta.url));
    const input = edits.map(({ id, scenario }) => JSON.stringify({ id, scenario })).join("\n");
    const replay = spawnSync("python3", ["-B", worksheetPath, "--stress"], { encoding: "utf8", input });
    assert.equal(replay.status, 0, replay.stderr || String(replay.error ?? "python3 failed"));
    assert.equal(replay.stderr, "");
    const lines = replay.stdout.trim().split("\n").filter(Boolean);
    assert.equal(lines.length, 4);
    const byId = new Map(
      lines.map(line => {
        const [id, base, alternative, diff] = line.split(" ");
        return [id, { base: Number(base), alternative: Number(alternative), diff: Number(diff) }];
      }),
    );
    const singleDrop = (11_672 * 480_856) / 519_308_800;
    const jointDrop = (27_471 * 480_856) / 519_308_800;
    for (const [id, benchmark, drop, exceedsTolerance] of [
      ["AL/single/owner/traditional-401k", 12384.4955, singleDrop, false],
      ["AL/single/renter/traditional-401k", 11525.8117, singleDrop, false],
      ["AL/mfj-two-children/owner/traditional-401k", 13242.3447, jointDrop, true],
      ["AL/mfj-two-children/renter/traditional-401k", 12383.661, jointDrop, true],
    ] as const) {
      const entry = byId.get(id);
      assert.ok(entry, id);
      assert.ok(assert.within(entry.base, benchmark, 0.0001), `${id} benchmark`);
      assert.ok(assert.within(entry.alternative, benchmark - drop, 0.0001), `${id} stress endpoint`);
      assert.ok(assert.within(entry.diff, drop, 0.0001), `${id} stress drop`);
      if (exceedsTolerance) assert.ok(assert.above(entry.diff, tolerance), `${id} exceeds tolerance`);
    }
  });

  for (const state of states)
    test(`${state} launch returns, payments, credits and comparison columns`, () => {
      const home = `US-${state}` as const;
      const i = data.jurisdictions.findIndex(c => c.jurisdiction === home);
      const neighbour = data.jurisdictions[i - 1];
      const selectedStates = new Set([state]);
      const cases = assert.cases(selectedStates, launch, data);
      const tables = selected(captures(), selectedStates);
      const evidence = readEvidence(state);
      tables.hand = parseTable(readFileSync(new URL(`../${state}/hand.csv`, import.meta.url), "utf8"));
      assert.equal(cases.length, 30);
      assert.equal(tables.hand.size, 30);
      assert.equal(evidence.findings.length, state === "AL" ? 4 : 8);
      for (const sample of cases) {
        const { profile, tenure } = sample.input;
        const id = `${state}/${profile}/${tenure}`;
        assert.check(id);
        const sheet = tables.hand.get(id);
        assert.ok(sheet, id);
        const cell = (name: string) => {
          assert.ok(sheet[name]?.trim(), `${id}/${name}`);
          return Number(sheet[name]);
        };
        const { tax, incomeTax } = sample.result;
        assert.equal(tax.status, "complete", id);
        assert.equal(incomeTax.status, "complete", id);
        const { stateReturn, stateTaxes, estimatedStateLocalIncomeTaxPaid, federal } = incomeTax.value;
        const near = (actual: number, expected: number, field: string) =>
          assert.ok(assert.within(actual, expected, 0.01), `${id}/${field} expected ${expected}, received ${actual}`);
        near(estimatedStateLocalIncomeTaxPaid.value, cell("payment"), "payment");
        near(federal.netIncomeTax, cell("federal-net"), "federal-net");
        const line = (name: string) => tax.lines.find(l => l.id === name)?.amount ?? NaN;
        near(
          line("federal-social-security") + line("federal-medicare") + line("federal-additional-medicare"),
          cell("fica"),
          "fica",
        );
        assert.equal(line("state-income"), cell("state-income"), id);
        // All credits and refunds have already been applied to the net income lines.
        let total = cell("federal-net") + cell("fica") + cell("state-income");
        const payroll = `${state.toLowerCase()}-employee-payroll-zero`;
        for (const name of [
          "sales",
          "property",
          "federal_gasoline",
          "state_gasoline",
          "county-income",
          "city-income",
          payroll,
        ]) {
          near(line(name.replace("_", "-")), cell(name), name);
          total += cell(name);
        }
        near(tax.netYearlyTax, total, "signed");
        const credits = stateTaxes.flatMap(t => t.nonrefundableCredits);
        const award = (name: string) => credits.filter(c => c.programId === name).reduce((n, c) => n + c.amount, 0);
        assert.equal(
          stateTaxes.flatMap(t => t.refundableCredits).reduce((n, c) => n + c.amount, 0),
          cell("state-refund"),
          id,
        );
        const bases = stateReturn.bases;
        if (state === "AL") {
          const [base] = bases;
          assert.equal(base.taxableIncome, cell("al-taxable"), id);
          assert.equal(base.federalTaxSubtraction, cell("al-federal-subtraction"), id);
          assert.equal(
            credits.reduce((n, c) => n + c.amount, 0),
            cell("al-credits"),
            id,
          );
          if (base.election === "itemized") {
            assert.equal(base.returnLines.ficaDeduction, cell("al-withheld"), id);
            assert.equal(base.returnLines.occupationalDeduction, cell("al-occupational"), id);
          }
        } else {
          assert.equal(bases.length, 1 + cell("ar-split"), id);
          assert.equal(stateTaxes[0].returnLines.arLine28, cell("ar-primary"), id);
          assert.equal(stateTaxes[1]?.returnLines.arLine28 ?? 0, cell("ar-spouse"), id);
          assert.equal(
            stateTaxes.reduce((n, t) => n + t.taxBeforeCredits, 0),
            cell("ar-gross"),
            id,
          );
          for (const k of ["ar-personal-credit", "ar-additional-credit"]) assert.equal(award(k), cell(k), id);
          assert.equal(award("ar-dependent-care:ordinary"), cell("ar-care"), id);
        }
        const p = launch.profiles.find(p => p.id === profile);
        assert.ok(p);
        const scenario = profileScenario(p, tenure, neighbour.jurisdiction, home);
        const column = calculateHousehold(scenario, { ...data, jurisdictions: [neighbour, data.jurisdictions[i]] })
          .results[1];
        assert.equal(column.tax.status, "complete", id);
        near(column.tax.netYearlyTax, cell("column-total"), "column");
        if (state === "AR" && profile.endsWith("-child-care")) {
          // AR2441 attendance changes which line receives the award. Neither household exhausts tax.
          for (const approvedDays of [0, 1, 4]) {
            const homeScenario = profileScenario(p, tenure, home);
            homeScenario.filingUnit.ar2441 = { attendance: { approvedDays, otherDays: 4 - approvedDays } };
            const claim = calculateHousehold(homeScenario, { ...data, jurisdictions: [data.jurisdictions[i]] })
              .results[0];
            assert.equal(claim.incomeTax.status, "complete", id);
            assert.equal(claim.tax.status, "complete", id);
            const refunds = claim.incomeTax.value.stateTaxes.flatMap(t => t.refundableCredits);
            assert.equal(
              refunds.reduce((n, c) => n + c.amount, 0),
              Math.round((cell("ar-care") * approvedDays) / 4),
              id,
            );
            near(claim.tax.netYearlyTax, total, "attendance");
          }
        }
        if (state === "AL") {
          assert.ok(assert.atMost(total, cell("al-local-alternative"), 15), id);
          // Single profile has $1,672 §125 health premium excluded in local_payments(stress=True)
          // without crossing a Form 40 band: 1,672 * 480,856 / 519,308,800 = $1.5482.
          if (profile === "single")
            assert.ok(
              assert.within(total - cell("al-local-alternative"), (1672 * 480_856) / 519_308_800, 0.001),
              `${id}/al-local-alternative`,
            );
        }
        const run = scoreCase(sample, tables, evidence);
        assert.ok(acceptsRun(run), id);
        if (state === "AL") {
          const low = cell("al-local-low");
          const high = cell("al-local-high");
          assert.ok(low <= 0 && high >= 0 && run.comparable && run.handDelta !== undefined, id);
          assert.ok(run.filedWorksheets?.aligned, id);
          // Add the local sensitivity once to each independent signed comparison.
          for (const delta of [
            tax.netYearlyTax - total,
            run.comparable.delta + run.handDelta,
            run.filedWorksheets.aligned.delta,
            ...run.worksheetTotals,
          ]) {
            assert.ok(assert.atMost(delta, -low, tolerance) && assert.atMost(delta, -high, tolerance), id);
          }
        }
        const finding = evidence.findings.find(f => f.id === id);
        if (finding) {
          assert.equal(cell(finding.replacement), cell("state-income"));
          const missing = { ...tables, hand: new Map(tables.hand).set(id, { ...sheet, [payroll]: "" }) };
          assert.equal(acceptsRun(scoreCase(sample, missing, evidence)), false, id);
          const wrong = {
            ...tables,
            hand: new Map(tables.hand).set(id, { ...sheet, [finding.replacement]: String(finding.modeled) }),
          };
          assert.throws(() => scoreCase(sample, wrong, evidence), /empty PE replacement/);
        }
      }
    });
}
