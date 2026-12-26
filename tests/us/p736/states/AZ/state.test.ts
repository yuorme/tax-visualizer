import { readFileSync } from "node:fs";
import test from "node:test";
import { acceptsRun, captures, parseTable, scoreCase, selected } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { loadYear } from "../../../../../src/us/data/load.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("AZ");

type State = "AZ" | "GA";
const states: State[] = ["AZ", "GA"];
// Published-line reconstruction from worksheet.py --edits. Each row is single owner/renter,
// then joint owner/renter. Null denotes a profile or tenure for which the edit is absent.
const signed: Record<string, Record<State, readonly (number | null)[]>> = {
  "taxable-spending": {
    AZ: [14904.0525, 13043.6317, 15396.9687, 13536.5479],
    GA: [16588.9884, 13887.8726, 17386.1455, 14685.0298],
  },
  "sales-rate": {
    AZ: [13350.9096, 11490.4888, 14480.2544, 12619.8336],
    GA: [15322.9884, 12621.8726, 16745.6455, 14044.5298],
  },
  "county-rate": {
    AZ: [13897.4239, 12037.0031, 15392.8258, 13532.4051],
    GA: [15758.3984, 13057.2826, 17476.1105, 14774.9948],
  },
  "city-rate": {
    AZ: [14197.4239, 12337.0031, 15892.8258, 14032.4051],
    GA: [16058.3984, 13357.2826, 17976.1105, 15274.9948],
  },
  "charitable-gifts": {
    AZ: [13152.4239, 11292.0031, 14102.8258, 12242.4051],
    GA: [15038.3984, 12337.2826, 16236.1105, 13534.9948],
  },
  "medical-expenses": {
    AZ: [13252.4239, 11437.0031, 14392.8258, 12532.4051],
    GA: [14946.3984, 12457.2826, 16476.1105, 13774.9948],
  },
  "health-premium": {
    AZ: [13732.189, 11871.7683, 16133.5144, 14273.0937],
    GA: [15626.7364, 12925.6206, 18393.6695, 15692.5538],
  },
  "home-value": {
    AZ: [13612.425, null, 14707.8269, null],
    GA: [16354.9966, null, 17672.7087, null],
  },
  "mortgage-interest": {
    AZ: [13036.4239, null, 14392.8258, null],
    GA: [14235.3984, null, 16476.1105, null],
  },
  "property-bill": {
    AZ: [17437.0031, null, 18532.4051, null],
    GA: [18457.2826, null, 19774.9948, null],
  },
  "property-bill-before-relief": {
    AZ: [17437.0031, null, 18532.4051, null],
    GA: [18457.2826, null, 19774.9948, null],
  },
  "driving-distance": {
    AZ: [13361.5392, 11501.1185, 14306.4015, 12445.9807],
    GA: [15173.6823, 12472.5665, 16293.6138, 13592.498],
  },
  "no-gasoline": {
    AZ: [13146.8842, 11286.4634, 14091.7464, 12231.3256],
    GA: [14960.6178, 12259.502, 16080.5493, 13379.4335],
  },
  "traditional-401k": {
    AZ: [11777.4382, 9917.0174, 10960.4615, 9100.0408],
    GA: [13399.4784, 10698.3626, 12565.7605, 9864.6448],
  },
  "roth-401k": {
    AZ: [13297.4239, 11437.0031, 14392.8258, 12532.4051],
    GA: [15158.3984, 12457.2826, 16476.1105, 13774.9948],
  },
  rent: {
    AZ: [null, 11437.0031, null, 12532.4051],
    GA: [null, 12457.2826, null, 13774.9948],
  },
  "housing-subsidy": {
    AZ: [null, 11437.0031, null, 12532.4051],
    GA: [null, 12457.2826, null, 13774.9948],
  },
  "premium-payer": {
    AZ: [null, null, 14392.8258, 12532.4051],
    GA: [null, null, 16476.1105, 13774.9948],
  },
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
    test(`${state} signed annual tax matches the independent worksheet after every offered edit`, () => {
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
      }
    });

  test("AZ overlays only the four Form 140 care rows and keeps the original West amounts", () => {
    const states = new Set(["AZ"]);
    const tables = selected(captures(), states);
    const evidence = readEvidence("AZ");
    const changes = parseTable(readFileSync(new URL("hand.csv", import.meta.url), "utf8"));
    const homes = assert.cases(states, undefined, data);
    for (const { input } of homes) assert.check([input.state, input.profile, input.tenure].join("/"));
    const cases = homes.filter(({ input }) => input.filingUnit.dependentCare);
    assert.equal(cases.length, 4);
    assert.equal(changes.size, 4);
    for (const sample of cases) {
      const { profile, tenure } = sample.input;
      const id = `AZ/${profile}/${tenure}`;
      const old = tables.hand.get(id);
      const sheet = changes.get(id);
      assert.ok(old && sheet, id);
      for (const [key, value] of Object.entries(old)) if (value !== "") assert.equal(sheet[key], value, `${id}/${key}`);
      const cell = (name: string) => {
        assert.ok(sheet[name]?.trim(), `${id}/${name}`);
        return Number(sheet[name]);
      };
      const { tax, incomeTax } = sample.result;
      assert.equal(incomeTax.status, "complete", id);
      const care = sample.input.filingUnit.dependentCare;
      assert.ok(care, id);
      const paid = care.persons.reduce((sum, person) => {
        assert.equal(typeof person.netExpenses, "number", id);
        return sum + (person.netExpenses as number);
      }, 0);
      assert.equal(cell("az-care-expenses"), paid, `${id}/az-care-expenses`);
      const federalCareCredit = cell("az-federal-care-credit");
      assert.equal(incomeTax.value.federal.additionalLines.dependentCareCredit, federalCareCredit, id);
      // A.R.S. §43-1022(34) / Form 140 adjustment X: net qualifying care paid less federal Form 2441 credit.
      const subtraction = cell("az-care-subtraction");
      assert.equal(subtraction, Math.max(0, paid - federalCareCredit), `${id}/az-care-subtraction`);
      // Recompute Form 140 net tax from the statute (2.5% flat rate, 2026 standard deduction, $125/dependent).
      const agi = profile === "hoh-child-care" ? 34_529 : 102_529;
      assert.equal(incomeTax.value.federal.adjustedGrossIncome, agi, `${id}/agi`);
      const standardDeduction = sample.input.filingUnit.filingStatus === "head-of-household" ? 24_150 : 32_200;
      const taxable = Math.max(0, agi - subtraction - standardDeduction);
      const dependentCredit = 125 * sample.input.filingUnit.dependents.length;
      const form140Net = Math.max(0, Math.floor(taxable * 0.025 + 0.5) - dependentCredit);
      assert.equal(cell("review-az-care"), form140Net, `${id}/review-az-care`);
      assert.equal(tax.lines.find(line => line.id === "state-income")?.amount, cell("review-az-care"), id);
      const { nonrefundableCredits, refundableCredits } = incomeTax.value.stateTaxes[0];
      for (const program of ["az-dependent-credit", "az-increased-excise-credit", "az-property-refund"]) {
        const actual = [...nonrefundableCredits, ...refundableCredits].find(credit => credit.programId === program);
        assert.equal(actual?.amount ?? 0, cell(program), `${id}/${program}`);
      }
      const staged = { ...tables, hand: new Map(tables.hand).set(id, sheet) };
      assert.ok(acceptsRun(scoreCase(sample, staged, evidence)), id);
      const missing = { ...staged, hand: new Map(staged.hand).set(id, { ...sheet, "az-employee-payroll-zero": "" }) };
      assert.equal(acceptsRun(scoreCase(sample, missing, evidence)), false, id);
    }
  });
}
