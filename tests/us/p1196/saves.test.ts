import assert from "node:assert/strict";
import test from "node:test";
import { defaultUsScenario, usScenarioHash } from "../../../src/ui/country/us-scenario.ts";
import { parseScenario, type UsScenario } from "../../../src/us/contracts/household.ts";
import { loadYear } from "../../../src/us/data/load.ts";
import { profileScenario } from "../../../src/us/publication/check.ts";
import { loadProfiles } from "../../../src/us/publication/load.ts";
import { linkOf, readLink, saves, start } from "../../../src/us/ui/answers/store.ts";
import { wageHash, wholeDollarScenario } from "../../../src/us/ui/wages/draft.ts";
import { adult, care, child, household, nmRows, Page, person } from "./page.ts";

const wages = person("adult-1", "grossAnnualWages");
const started = ["home", "filing", "wages-1", "age-1", "ssn-1", "count", "tenure"];

test("a draft stays on the second of two equal rows after a reload and a removal", () => {
  const row = { days: 5, dailyFee: 3 };
  const page = new Page(household({ filingUnit: { dependents: [child("child-1", 14)] } }));
  for (let i = 0; i < 2; i++) {
    const added = page.addRow(nmRows("child-1"));
    page.enter(`${added}/days`, "5").enter(`${added}/dailyFee`, "3");
  }
  assert.deepEqual(page.unit.nmPitRc?.qualifyingCare?.["child-1"], [row, row]);
  const [first, second] = page.rows(nmRows("child-1"));
  page.enter(`${second}/dailyFee`, "7.").type(`${second}/dailyFee`, "").reload().remove(first);
  assert.deepEqual(page.rows(nmRows("child-1")), [second]);
  assert.equal(page.read(`${second}/dailyFee`), "");
  assert.equal(page.errors.length, 1);
  page.enter(`${second}/dailyFee`, "7");
  assert.deepEqual(page.unit.nmPitRc?.qualifyingCare?.["child-1"], [{ days: 5, dailyFee: 7 }]);
});

test("an id given to an unfinished child is never given out again after a reload", () => {
  const page = new Page(household());
  const first = page.add("dependent");
  page.reload();
  const second = page.add("dependent");
  assert.notEqual(second, first);
  // Also when only the finished household is left, or an open link names the id.
  page
    .enter(person(second, "age"), "4")
    .remove(`filingUnit/dependents/${second}`)
    .remove(`filingUnit/dependents/${first}`);
  const third = page.add("dependent");
  assert.ok(![first, second].includes(third));
  page.enter(person(third, "age"), "4");
  assert.notEqual(new Page({ hash: page.link }).add("dependent"), third);
});

test("another tab's save never takes this tab's unfinished entries", () => {
  const here = new Page(household()).type(wages, "50");
  const there = new Page({ device: saves(here.state).device }).enter(wages, "90000");
  here.reload(here.link, saves(there.state).device);
  assert.equal(here.unit.adults[0].grossAnnualWages, 25_000);
  assert.equal(here.read(wages), "50");
  // Drafts of another version are dropped, and the page says so.
  const tab = JSON.stringify({ snapshot: there.state.snapshot, drafts: here.state.drafts });
  const mixed = new Page({ tab });
  assert.equal(mixed.read(wages), "90000");
  assert.deepEqual(mixed.open, {});
  assert.match(mixed.state.notice, /dropped/);
  assert.equal(mixed.enter(wages, "1").state.notice, "");
});

test("a link to another household opens it without this one's entries", () => {
  const old = linkOf({ household: household({ maComparisonPropertyBill: 3300 }), assumed: [] });
  const page = new Page({ hash: old }).enter(wages, "30000").type(wages, "4");
  const late = { group: page.group("filingUnit/maEligiblePropertyTax"), field: "filingUnit/maEligiblePropertyTax" };
  page.openLink(page.link);
  assert.equal(page.read(wages), "4", "the same household keeps them");
  page.enter("maComparisonPropertyBill", "4000").type(wages, "5").openLink(old);
  page.do({ type: "type", ...late, text: "900" }).do({ type: "leave", group: late.group });
  assert.deepEqual(page.household, household({ maComparisonPropertyBill: 3300 }));
  assert.deepEqual(page.open, {});
  // A reload on another household's address, too.
  page.type(wages, "5").reload(linkOf({ household: household({ home: "US-TX" }), assumed: [] }));
  assert.deepEqual(page.household, household({ home: "US-TX" }));
  assert.deepEqual(page.open, {});
});

test("every launch link and earlier save opens unchanged", () => {
  const data = loadYear(2026);
  let count = 0;
  for (const profile of loadProfiles(2026).profiles)
    for (const { jurisdiction: home } of data.jurisdictions)
      for (const tenure of profile.tenures) {
        // In the order of entries that the page's own links have.
        const launch = profileScenario(profile, tenure, home, home, data.nhDp8Towns);
        const scenario: UsScenario = JSON.parse(JSON.stringify(parseScenario(launch)));
        const plain = usScenarioHash(scenario);
        const named = wageHash({ scenario, defaults: started });
        for (const hash of [plain, named]) {
          const { snapshot } = start({ hash }, "tab");
          assert.deepEqual(snapshot.household, scenario);
          assert.equal(linkOf(snapshot), hash);
        }
        assert.equal(start({ hash: named }, "tab").snapshot.assumed.length, started.length);
        for (const device of [scenario, { scenario, defaults: started, view: { region: "West" } }])
          assert.deepEqual(start({ device: JSON.stringify(device) }, "tab").snapshot.household, scenario);
        count++;
      }
  assert.equal(count, 1530);
});

test("older links in cents open in whole dollars, as on the page today", () => {
  const cents = household({
    home: "US-TX",
    household: { annualMortgageInterest: 8000.4, homeValue: 300_000.6 },
    homeOverrides: { home: "US-TX", year: 2026, annualPropertyBill: 3300.75 },
    filingUnit: { adults: [adult("adult-1", { grossAnnualWages: 25_000.5, annualHealthPremium: 1200.25 })] },
  });
  const hash = usScenarioHash(cents);
  const rounded = start({ hash }, "tab", wholeDollarScenario);
  assert.deepEqual(rounded.snapshot.household, wholeDollarScenario(cents));
  assert.deepEqual(
    start({ device: JSON.stringify(cents) }, "tab", wholeDollarScenario).snapshot.household,
    rounded.snapshot.household,
  );
  // The address still says cents on the reload, and this tab's entries still belong to it.
  const page = new Page({ hash });
  page.state = rounded;
  page.type(wages, "5");
  const again = start({ hash, tab: saves(page.state).tab }, "again", wholeDollarScenario);
  assert.deepEqual(again.drafts.open, page.open);
});

test("unusual addresses and saves", () => {
  const first = defaultUsScenario();
  assert.deepEqual(start({}, "tab").snapshot.household, first);
  assert.equal(start({}, "tab").snapshot.assumed.length, started.length);
  assert.deepEqual(start({ hash: "#s=1&country=US&year=2026" }, "tab").snapshot.household, first);
  assert.equal(readLink("#s=1&country=US&year=2026&draft=%7B%7D"), undefined);
  assert.equal(readLink("#s=1&country=CA&prov=ON"), undefined);
  for (const text of ["", "{", "null", "[]", "3", '{"revision":"x"}', '{"scenario":{},"defaults":[]}'])
    assert.deepEqual(start({ device: text, tab: text }, "tab").snapshot.household, first, text);
  const renter: UsScenario = household({ tenure: "renter", household: { annualMortgageInterest: 5 } });
  assert.deepEqual(
    start({ device: JSON.stringify(renter) }, "tab").snapshot.household,
    household({ tenure: "renter" }),
  );
  // An old starting-value name that this household has no place for is left out.
  const link = `${usScenarioHash(household())}&defaults=age-1,months-4`;
  assert.deepEqual(readLink(link)?.assumed, [person("adult-1", "age")]);
});

test("starting values stay apart from typed ones, by person", () => {
  const page = new Page({});
  const assumed = () => page.state.snapshot.assumed;
  page.enter(wages, "0").do({ type: "setTenure", tenure: "owner" }).do({ type: "setStatus", status: "single" });
  page.do({ type: "move", home: "US-CA" });
  assert.deepEqual(assumed(), [person("adult-1", "age"), person("adult-1", "eligibleSsn"), "filingUnit/dependents"]);
  const [one, two] = [page.add("dependent"), page.add("dependent")];
  page.enter(person(one, "age"), "3").enter(person(two, "monthsInHome"), "12").enter(person(two, "age"), "4");
  assert.ok(assumed().includes(person(one, "monthsInHome")) && !assumed().includes(person(two, "monthsInHome")));
  page.remove(`filingUnit/dependents/${one}`);
  // The link numbers people by position. The answers must stay with the second child.
  assert.deepEqual(new Page({ hash: page.link }).state.snapshot.assumed, assumed());
  assert.ok(!assumed().includes(person(two, "monthsInHome")) && assumed().includes(person(two, "relationship")));
  assert.ok(!page.link.includes(encodeURIComponent(care(two))));
});
