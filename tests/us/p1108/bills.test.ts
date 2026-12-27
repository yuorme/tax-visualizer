import assert from "node:assert/strict";
import test from "node:test";
import { productionYear } from "../../../scripts/us/test-fixtures/production-year.ts";
import { defaultUsScenario, readUsDraft, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { changeHome, parseScenario } from "../../../src/us/contracts/household.ts";
import { topicEstimate } from "../../../src/us/ui/topics/estimate.ts";
import { applyTopicPending, fieldsFor } from "../../../src/us/ui/topics/fields.ts";
import { viewSchema } from "../../../src/us/ui/topics/view.ts";

let data: ReturnType<typeof productionYear>;

test.beforeEach(() => {
  data = productionYear(2026);
});

// Independent 2026 bill and signed annual tax examples in p1108.md. No income,
// taxable spending, miles or other credits. Columns are age 35 and age 70.
const bills = [
  ["AL", 1329, 1160, /school homestead/],
  ["AR", 1900, 1400, /freeze and the homestead credit/],
  ["CA", 2930, 1930, /base-year value transfer/],
  ["DE", 2400, 1900, /senior school/],
  ["FL", 2792.95, 2542.95, /local senior/],
  ["GA", 2000, 1860, /Property Tax Relief Grant/],
  ["ID", 2000, 500, /Circuit Breaker/],
  ["KY", 2000, 1607.2, /disability homestead/],
  ["MS", 1700, 1400, /regular homestead credit/],
  ["NC", 3000, 1200, /Circuit Breaker deferral/],
  ["SC", 1800, 1350, /supplemental exemption/],
  ["TX", 3400, 2700, /tax ceiling/],
  ["VA", 2400, 1200, /local age or disability/],
  ["WA", 3200, 720, /frozen assessment/],
] as const;

for (const [code, working, senior, relief] of bills)
  for (const [age, bill] of [
    [35, working],
    [70, senior],
  ] as const)
    test(`${code} final comparison bill counts relief once at age ${age}`, () => {
      const s = changeHome(defaultUsScenario(), "US-NV");
      const adult = s.filingUnit.adults[0];
      adult.age = age;
      if (code === "ID") adult.idFoodMonths = 0;
      s.household = { annualTaxableSpending: 0, annualMiles: 0 };
      const destination = `US-${code}` as const;
      const view = viewSchema.parse({ destination });
      const id = `${code.toLowerCase()}ComparisonPropertyBill`;
      const field = fieldsFor("Home", s, view).find(f => f.id === id);
      assert.ok(field?.alwaysEditable);
      assert.match(field.hint ?? "", relief);
      const edit = (value: string) => applyTopicPending("Home", s, view, new Map([[id, value]]));
      const estimate = () => topicEstimate({ scenario: s, destination, chartMembers: [destination] }, data);
      const blank = estimate();
      for (const amount of [0, bill]) {
        edit(String(amount));
        const saved = readUsDraft(new URLSearchParams(usScenarioHash(s).slice(1)));
        assert.deepEqual(saved, s);
        const result = estimate();
        assert.deepEqual(result.home, blank.home);
        const column = result.destination;
        assert.equal(column.status, "available");
        assert.equal(column.inputs.propertyReliefAlreadyIncluded, true);
        assert.equal(column.tax.netYearlyTax, amount);
        assert.equal(result.chart[0].total, amount);
      }
      assert.ok(!(id in changeHome(s, destination)));
      assert.throws(() => parseScenario({ ...s, home: destination }), /comparison bill/);
      edit("");
      assert.deepEqual(estimate(), blank);
      edit(String(bill));
      applyTopicPending("Home", s, view, new Map([["tenure", "renter"]]));
      assert.ok(!(id in s));
    });
