import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import * as store from "../../../src/us/ui/answers/store.ts";
import { run } from "./random.ts";

/**
 * The random test of docs/us-ui-plan.md, appendix E: 100,000 steps in CI, in well under a minute. For a longer run:
 *
 *   ANSWER_STEPS=1000000 node --import tsx --test tests/us/p1196/random.test.ts
 *
 * A failure prints the shortest sequence of steps that still goes wrong, in the names of model.ts.
 */
const seed = 1196;
const steps = Number(process.env.ANSWER_STEPS ?? 100_000);

test(`${steps.toLocaleString("en-US")} random edits, reloads and link opens agree with the simpler model`, () => {
  const { failure, taken } = run(store, seed, steps);
  assert.equal(failure, undefined, `\n${failure}`);
  for (const [step, count] of Object.entries(taken)) assert.ok(count > steps / 1000, `${step} was hardly tried`);
  assert.equal(Object.keys(taken).length, 22);
});

const answersDir = path.resolve(import.meta.dirname, "../../../src/us/ui/answers");
/** Each fault changes one place in the store: [what goes wrong, file, original, faulty]. */
const faults: [string, "store" | "paths" | "saves", string, string][] = [
  // The nine from appendix E.
  ["drop a keystroke", "store", "{ [field]: text }", "{ [field]: text.length > 3 ? text.slice(0, -1) : text }"],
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
    "  if (tab.drafts.revision === tab.snapshot.revision)",
    "  if (Object.keys(tab.drafts.open).some(group => group.startsWith('person/dependent')))\n" +
      "    state.snapshot.household.filingUnit.dependents.pop();\n" +
      "  if (tab.drafts.revision === tab.snapshot.revision)",
  ],
  [
    "delete on a view change",
    "store",
    "|| request.view !== view) return state;",
    ") return state;\n      if (request.view !== view) return withOpen(state, {});",
  ],
  ["tidy a conflict", "store", "if (next.assumed.includes(careAge)) set", "set"],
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
  [
    "rule 3: keep the text of somebody who has gone",
    "store",
    "settle(forget(accept(state, next), isGone))",
    "settle(accept(state, next))",
  ],
  ["rule 3: keep the old bill's version", "store", "  next.bills = raise(next.bills, [state]);\n", ""],
  ["rule 4: an empty section says No", "paths", "if (name && !kept.has(name)", "if (name === '' && !kept.has(name)"],
  [
    "rule 5: a move drops other cards' entries",
    "store",
    '    field === "home" ||\n    (from',
    '    !within(field, "home") ||\n    (from',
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
];

test("the random test catches each deliberate fault", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "answers-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  for (const [i, [name, file, original, faulty]] of faults.entries())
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
            setup({ onLoad }) {
              onLoad({ filter: new RegExp(`answers/${file}\\.ts$`) }, ({ path }) => {
                const parts = fs.readFileSync(path, "utf8").split(original);
                assert.equal(parts.length, 2, `the store has the original of "${name}" once`);
                return { contents: parts.join(faulty), loader: "ts" };
              });
            },
          },
        ],
      });
      const { failure, length } = run(await import(pathToFileURL(outfile).href), seed, 30_000);
      assert.ok(failure, `nothing noticed "${name}"`);
      t.diagnostic(`${name}: caught, ${length} steps\n${failure}`);
    });
});
