import test from "node:test";
import { context, preview } from "../../../../../scripts/us/acceptance/batch.ts";
import { acceptsRun, scoreCase } from "../../../../../scripts/us/acceptance/compare.ts";
import { type StateAssertions, stateAssertions } from "../../../../../scripts/us/acceptance/guard.ts";
import { readEvidence } from "../../../../../scripts/us/acceptance/scope.ts";
import { calculateHousehold } from "../../../../../src/us/engine/household.ts";
import { editedScenario, offered, profileScenario } from "../../../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../../../src/us/publication/load.ts";

const assert: StateAssertions = stateAssertions("MS");

const states = ["MS", "LA"] as const;
type State = (typeof states)[number];
const launch = loadProfiles(2026);

function* edits(state: State) {
  const home = `US-${state}` as const;
  assert.deepEqual(launch.editableInputs.profiles, ["single", "mfj-two-children"]);
  for (const [i, name] of launch.editableInputs.profiles.entries()) {
    const p = launch.profiles.find(p => p.id === name);
    assert.ok(p);
    assert.deepEqual(p.tenures, ["owner", "renter"]);
    for (const [j, tenure] of p.tenures.entries())
      for (const edit of launch.editableInputs.edits) {
        if (!offered(edit, name, tenure, home)) continue;
        const scenario = editedScenario(profileScenario(p, tenure, home), edit);
        assert.ok(!("invalid" in scenario));
        yield { id: `${state}/${name}/${tenure}/${edit.id}`, edit: edit.id, index: 2 * i + j, scenario };
      }
  }
}

if (process.argv.includes("--export-edits")) {
  for (const state of states) for (const entry of edits(state)) console.log(JSON.stringify(entry));
} else {
  const ctx = context();
  for (const state of states) {
    test(`${state} signed annual total after each offered home edit`, () => {
      const data = { ...ctx.data, jurisdictions: ctx.data.jurisdictions.filter(c => c.jurisdiction === `US-${state}`) };
      const cases = [...edits(state)];
      assert.equal(cases.length, 58);
      const differences = [];
      for (const { id, scenario, edit, index } of cases) {
        const expected = signed[edit]?.[state][index];
        assert.ok(typeof expected === "number", id);
        const { tax } = calculateHousehold(scenario, data).results[0];
        assert.equal(tax.status, "complete", id);
        if (!assert.within(tax.netYearlyTax, expected, 0.01))
          differences.push({ id, expected, actual: tax.netYearlyTax });
      }
      assert.deepEqual(differences, []);
    });
    test(`${state} hand return, applied credits and employee charges for both tenures`, () => {
      const result = preview(state, ctx);
      const evidence = readEvidence(state);
      const { tables } = result;
      assert.equal(tables.hand.size, 30);
      const credits =
        state === "MS"
          ? ["ms-dependent-care", "ms-common-case-credits"]
          : ["la-dependent-care", "la-workforce-child-care", "la-eitc"];
      const payroll = `${state.toLowerCase()}-employee-payroll-zero`;
      for (const sample of assert.cases(new Set([state]), result.launch, ctx.data)) {
        const { profile, tenure } = sample.input;
        const id = `${state}/${profile}/${tenure}`;
        assert.check(id);
        const sheet = tables.hand.get(id);
        assert.ok(sheet, id);
        const { tax, incomeTax } = sample.result;
        assert.equal(tax.status, "complete", id);
        assert.equal(incomeTax.status, "complete", id);
        const awards = incomeTax.value.stateTaxes.flatMap(t => [...t.nonrefundableCredits, ...t.refundableCredits]);
        for (const field of credits) {
          assert.ok(sheet[field]?.trim(), id);
          const amount = awards.filter(a => a.programId.split(":")[0] === field).reduce((n, a) => n + a.amount, 0);
          assert.equal(amount, Number(sheet[field]), `${id}/${field}`);
        }
        const run = scoreCase(sample, tables, evidence);
        assert.ok(acceptsRun(run), id);
        assert.ok(
          Object.values(run.handDifferences).every(d => assert.within(d, 0, 0.01)),
          id,
        );
        assert.equal(tax.lines.find(l => l.id === "state-income")?.amount, Number(sheet["state-income"]), id);
        if (profile === "hoh-child-care") {
          const blank = { ...tables, hand: new Map(tables.hand).set(id, { ...sheet, [payroll]: "" }) };
          assert.equal(acceptsRun(scoreCase(sample, blank, evidence)), false, id);
          const wrong = {
            ...tables,
            hand: new Map(tables.hand).set(id, {
              ...sheet,
              "state-income": String(Number(sheet["state-income"]) + 124),
            }),
          };
          assert.equal(acceptsRun(scoreCase(sample, wrong, evidence)), false, id);
        }
      }
    });
  }
}

// MS/worksheet.py --edits. Single owner/renter then joint owner/renter. Null means unavailable.
const signed: Record<string, Record<State, readonly (number | null)[]>> = {
  "taxable-spending": {
    MS: [14284.007, 13274.6346, 15214.9261, 14205.5537],
    LA: [15170.0556, 13887.9151, 16160.2552, 14878.1148],
  },
  "sales-rate": {
    MS: [13543.007, 12533.6346, 15529.4975, 14520.1251],
    LA: [13193.6556, 11911.5151, 14830.0552, 13547.9148],
  },
  "county-rate": {
    MS: [13846.187, 12836.8146, 16005.1432, 14995.7708],
    LA: [13923.9696, 12641.8291, 16040.0672, 14757.9268],
  },
  "city-rate": {
    MS: [14146.187, 13136.8146, 16505.1432, 15495.7708],
    LA: [14223.9696, 12941.8291, 16540.0672, 15257.9268],
  },
  "charitable-gifts": {
    MS: [12869.187, 11900.8146, 14607.1432, 13637.7708],
    LA: [13203.9696, 11921.8291, 14800.0672, 13517.9268],
  },
  "medical-expenses": {
    MS: [12873.187, 11903.8146, 14826.1432, 13856.7708],
    LA: [13323.9696, 12041.8291, 15040.0672, 13757.9268],
  },
  "health-premium": {
    MS: [13708.635, 12699.2626, 16866.4462, 15857.0738],
    LA: [13782.7136, 12500.5731, 16838.7207, 15556.5803],
  },
  "home-value": {
    MS: [14842.84, null, 16614.7962, null],
    LA: [14807.447, null, 16523.5446, null],
  },
  "mortgage-interest": {
    MS: [12578.187, null, 14548.1432, null],
    LA: [13137.9696, null, 15040.0672, null],
  },
  "property-bill": {
    MS: [18088.8146, null, 19939.7708, null],
    LA: [18041.8291, null, 19757.9268, null],
  },
  "property-bill-before-relief": {
    MS: [18088.8146, null, 19939.7708, null],
    LA: [18041.8291, null, 19757.9268, null],
  },
  "driving-distance": {
    MS: [13208.754, 12199.3816, 14693.1677, 13683.7953],
    LA: [13340.8499, 12058.7095, 14848.1244, 13565.984],
  },
  "no-gasoline": {
    MS: [12971.6444, 11962.272, 14456.058, 13446.6856],
    LA: [13115.1464, 11833.006, 14622.4209, 13340.2805],
  },
  "traditional-401k": {
    MS: [11574.5784, 10565.206, 11259.9089, 10250.5365],
    LA: [11735.0016, 10452.8611, 11476.2852, 10194.1448],
  },
  "roth-401k": {
    MS: [13246.187, 12236.8146, 15005.1432, 13995.7708],
    LA: [13323.9696, 12041.8291, 15040.0672, 13757.9268],
  },
  rent: {
    MS: [null, 12236.8146, null, 13995.7708],
    LA: [null, 12041.8291, null, 13757.9268],
  },
  "housing-subsidy": {
    MS: [null, 12236.8146, null, 13995.7708],
    LA: [null, 12041.8291, null, 13757.9268],
  },
  "premium-payer": {
    MS: [null, null, 15005.1432, 13995.7708],
    LA: [null, null, 15040.0672, 13757.9268],
  },
};
