import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { run } from "./random.ts";

/** What the random test would notice: each deliberate fault in the store has to fail the same random steps. */
type File = "store" | "owners" | "paths" | "saves" | "table";
const answersDir = path.resolve(import.meta.dirname, "../../../src/us/ui/answers");
const ends = '  const { name = "", ends = [] } = entryOf(field) ?? {};\n';
/** `about` is a question the fault needs, so its run stays on that card. */
type Fault = [name: string, file: File, original: string, faulty: string, about?: string];
/** A fault in which one kind of answer never ends. */
const keep = (name: string, kept: string): Fault => [
  name,
  "owners",
  ends,
  `${ends}  if (/${kept}/.test(field)) return false;\n`,
  kept.split("|")[0],
];
/** Each fault changes one place in the store. */
const faults: Fault[] = [
  // The nine from appendix E.
  [
    "drop a keystroke",
    "store",
    "{ [action.box.field]: action.text }",
    "{ [action.box.field]: action.text.length > 3 ? action.text.slice(0, -1) : action.text }",
  ],
  ["reuse a row", "paths", "tree.rows[at(...above)]?.splice(place, 1);", "tree.rows[at(...above)]?.pop();"],
  [
    "reorder commits",
    "store",
    "of Object.entries(state.drafts.open)) {\n    if (!error)",
    "of Object.entries(state.drafts.open).reverse()) {\n    if (!error)",
  ],
  [
    "lose a finished child",
    "store",
    "  if (isWhole(state.snapshot, tab.drafts))",
    "  if (Object.keys(tab.drafts.open).some(group => group.startsWith('person/dependent')))\n" +
      "    state.snapshot.household.filingUnit.dependents.pop();\n" +
      "  if (isWhole(state.snapshot, tab.drafts))",
  ],
  [
    "delete on a view change",
    "store",
    "|| request.view !== view) return state;",
    ") return state;\n      if (request.view !== view) return withOpen(state, {});",
  ],
  ["tidy a conflict", "store", "if (next.assumed.includes(careAge)) set", "set", "incapableOfSelfCare"],
  [
    // The tab's save adds to the last one instead of replacing it.
    "revive cleared data on reload",
    "store",
    "({ snapshot, drafts }: State) => ({\n  device: JSON.stringify(snapshot),\n  tab: JSON.stringify({ snapshot, drafts }),",
    "({ snapshot, drafts, session }: State) => ({\n  device: JSON.stringify(snapshot),\n" +
      "  tab: JSON.stringify({ snapshot, drafts: { ...drafts, open: (globalThis.last = " +
      "{ ...(session !== 'load' && globalThis.last), ...drafts.open }) } }),",
  ],
  ["accept a late reply", "store", "request.revision !== state.snapshot.revision || ", ""],
  [
    "forget that an answer was typed",
    "store",
    "next.assumed = next.assumed.filter(field => !open.touched.includes(field));",
    "",
  ],
  // One of our own for each rule.
  ["rule 1: count a group that nobody left", "store", "if (!error) continue;", ""],
  ["rule 2: accept 370 days", "store", "if (tooManyDays) throw", "if (false) throw"],
  [
    "rule 2: accept an answer the household dropped",
    "store",
    "if (value !== undefined && sorted",
    "if (false && sorted",
  ],
  ["rule 3: give out an id again", "store", "[tab?.snapshot, tab?.drafts, device]", "[tab?.snapshot, device]"],
  ["rule 3: keep the text of what has gone", "store", "&& !isGone(field, text);", ";"],
  ["rule 3: keep an unfinished row that has gone", "store", 'isGone(group.slice("row/".length), "")', "false"],
  ["rule 3: let an entry name somebody who left", "store", 'change.left.has(personOf(field) ?? "") ||', ""],
  ["rule 3: listen to an old box", "store", " || now.of !== box.of", ""],
  ["rule 3: keep the old bill's version", "store", "next.bills = raise(next.bills, owners.endedBills(change));", ""],
  ["rule 4: an empty section says No", "paths", "if (name && !kept.has(name)", "if (name === '' && !kept.has(name)"],
  [
    "rule 5: a move drops other cards' entries",
    "store",
    'choose(state, "home", action.home)',
    'choose(withOpen(state, {}), "home", action.home)',
  ],
  ["rule 6: put the old answer back in a refused box", "store", "[group]: { ...open, error: error.message }", ""],
  ["rule 7: forget the unfinished on reload", "store", "state.drafts.open = tab.drafts.open;", "state.notice = '';"],
  [
    "rule 8: call a typed answer assumed",
    "store",
    "field => !open.touched.includes(field) && !within(field, care)",
    "field => !within(field, care)",
  ],
  [
    "rule 8: lose the list in the link",
    "saves",
    "assumed.map(field => names.get(field))",
    "[].map(field => names.get(field))",
  ],
  [
    "keep the class of a pension that was cleared after it",
    "store",
    "!after(field).some(later => owners.isRuledOut(next, field, later))",
    "field",
  ],
  ["accept more taxable Social Security than the page allows", "store", "maxTaxableRate)", "undefined)"],
  // The five and the fourteen that survived the first version of this test (reviews of #1197).
  [
    "drop 25 on the way to a wage",
    "store",
    "{ [action.box.field]: action.text }",
    "{ [action.box.field]: action.text === '25' ? '' : action.text }",
  ],
  ["ignore unfinished text in read", "store", 'drafts.open[groupOf(snapshot, field) ?? ""]?.text ?? {}', "{}"],
  [
    "forget that a child's Social Security number was assumed",
    "store",
    "field => !open.touched.includes(field) && !within(field, care)",
    "field => !open.touched.includes(field) && !within(field, care) && !/dependents.*Ssn/.test(field)",
  ],
  keep("keep DC's split of the rent", "rentShare"),
  keep("keep Maine's deferred tax", "meDeferredTax"),
  keep("keep the Oregon hours of somebody who left", "orWbfHours"),
  keep("keep the Missouri pension of somebody who left", "moPensions"),
  keep("keep the Pennsylvania relationship of somebody who left", "paDescendant"),
  keep("keep somebody who left as the premium payer", "defaultPremiumPayerId"),
  keep("keep somebody who left on DC's disability list", "dcDisabilityClaimants"),
  keep("keep DC's Schedule N after its claimant left", "dcScheduleN"),
  keep("keep the deemed months of somebody who left", "deemedEarningsMonths"),
  [
    "keep New Jersey's relief with a new bill",
    "table",
    '"bill:home propertyReliefAlreadyIncluded=yes|"',
    '"nobill:home propertyReliefAlreadyIncluded=yes|"',
    "njEmbeddedRelief",
  ],
  [
    "lose the older Kansas receipt",
    "store",
    '  "homeOverrides/ksHomestead/federalEitcReceived": "filingUnit/ksFederalEitcReceived",\n',
    "",
    "ksFederalEitcReceived",
  ],
  keep("keep the facts about Kansas's refund without its bill", "ksPriorYearRefund|ksRefundAdvance"),
  keep("keep Pennsylvania's rent facts after a purchase", "landlordPaid|supplementalCity|qualifyingRentPaid"),
  keep("keep New York's rent facts after a purchase", "nyTaxableRental|nyResidenceMonths"),
  keep("keep Oklahoma's property claim after a sale", "okPropertyClaim"),
  [
    "keep a single filer's care for themselves",
    "owners",
    "if (was.adults.length > 1 && now.adults.length < 2)",
    "if (false)",
  ],
  // Two that survived the second version, and one for each thing that review found.
  [
    "keep the military part of another amount",
    "table",
    '"~pension !pension scPension=ordinary"',
    '"!pension scPension=ordinary"',
    "scMilitaryPortion",
  ],
  [
    "stop listening to every statement when one goes",
    "store",
    ".map(name => versions[name] ?? 0)",
    '.map(name => Math.max(0, ...Object.keys(versions).filter(one => one === name || (name.startsWith("care/") && one.startsWith("care/"))).map(one => versions[one])))',
    "dependentCare/persons",
  ],
  ["listen to the class of the last pension", "owners", "...causesOf(end, person, tree).map(c => c.name)", ""],
  [
    "end Maine's care for adults with a child's statement",
    "table",
    'grown: "meAdultCareExpenses/#"',
    '"grown claim": "meAdultCareExpenses/#"',
    "meAdultCareExpenses",
  ],
  keep("keep Maine's care for an adult who left", "meAdultCareExpenses"),
  [
    "let $0 replace an older care claim",
    "store",
    "if (older && paid?.every(",
    "if (false && paid?.every(",
    "paScheduleDC",
  ],
  [
    "keep an older answer beside a cleared one",
    "owners",
    'name.startsWith("^") ? typed.includes(on)',
    'name.startsWith("^") ? typed.includes(on) && get(after, on) !== undefined',
    "ksHomestead/federalEitcReceived",
  ],
];

/** Try one of the two halves of the list, so that each file takes well under a minute in CI. */
export async function check(t: TestContext, half: 0 | 1) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "answers-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  for (const [i, [name, file, original, faulty, about]] of faults.entries()) {
    if (i % 2 !== half) continue;
    await t.test(name, async t => {
      const outfile = path.join(dir, `${i}.mjs`);
      await build({
        entryPoints: [path.join(answersDir, "store.ts")],
        bundle: true,
        format: "esm",
        platform: "node",
        outfile,
        logLevel: "silent",
        plugins: [
          {
            name: "fault",
            setup({ onLoad, onResolve }) {
              // Everything outside the store is the real thing.
              onResolve({ filter: /^zod$|^\.\.\// }, ({ path: name, resolveDir }) => ({
                path: name === "zod" ? import.meta.resolve(name) : pathToFileURL(path.resolve(resolveDir, name)).href,
                external: true,
              }));
              onLoad({ filter: new RegExp(`answers/${file}\\.ts$`) }, ({ path }) => {
                const parts = fs.readFileSync(path, "utf8").split(original);
                assert.equal(parts.length, 2, `the store has the original of "${name}" once`);
                return { contents: parts.join(faulty), loader: "ts" };
              });
            },
          },
        ],
      });
      const { failure, length } = run(await import(pathToFileURL(outfile).href), 1196, 30_000, about);
      assert.ok(failure, `nothing noticed "${name}"`);
      t.diagnostic(`${name}: caught, ${length} steps\n${failure.slice(0, 1500)}`);
    });
  }
}
