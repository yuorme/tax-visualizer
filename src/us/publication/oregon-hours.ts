// Oregon Workers' Benefit Fund (WBF) hours for the publication check (#906). The launch scenario declares the
// untracked weekly flat method for every worker, so the ordinary runs never touch the question. This types each
// answer into the Household field, worker by worker, and checks what is saved and what the total does with it.
import { isDeepStrictEqual } from "node:util";
import type { UsScenario } from "../contracts/household.ts";
import type { PublicationProfilesFile, UsYearData } from "../data/schema.ts";
import { calculateHousehold } from "../engine/household.ts";
import { applyTopicPending, FieldError, fieldsFor } from "../ui/topics/fields.ts";
import { viewSchema } from "../ui/topics/view.ts";
import type { Finding, profileScenario } from "./check.ts";

type Column = UsYearData["jurisdictions"][number];
const line = "or-workers-benefit-fund";
const home = "US-OR";
// Sums of cents and four-decimal lines leave a floating-point residue.
const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-6;

const flatMethod = "untracked-flat";
/** The controls under test. The tests pass faulty ones to show that the check fails. */
const householdEditor = { applyTopicPending, fieldsFor };

/**
 * Why publishing still waits although the entries work: the page opens without these answers. Some households also
 * need a disability, pension or property answer, which this hold doesn't track.
 */
export const unansweredHoursReason =
  "Unanswered WBF hours alone withhold the Oregon total and ranking of a household with wages (#906).";

export function oregonHoursFindings(
  data: UsYearData,
  launch: PublicationProfilesFile,
  oregon: Column,
  neighbour: Column,
  // check.ts passes its own builder, so the two modules do not import each other.
  scenarioFor: typeof profileScenario,
  editor: typeof householdEditor = householdEditor,
): Finding[] {
  const findings: Finding[] = [];
  const cases = launch.editableInputs.orWbfHours;
  for (const profile of launch.profiles)
    for (const tenure of profile.tenures)
      for (const from of new Set([oregon, neighbour])) {
        const base = scenarioFor(profile, tenure, from.jurisdiction, home, data.nhDp8Towns);
        const workers = base.filingUnit.adults.flatMap((a, i) =>
          a.grossAnnualWages > 0 ? [{ id: a.id, field: `orWbfHours-${i + 1}`, method: `orWbfMethod-${i + 1}` }] : [],
        );
        if (!workers.length) continue;
        const label = {
          profile: `${profile.id}/${tenure}`,
          view: from === oregon ? "home" : `column:${from.jurisdiction}`,
          path: "orWbfHours",
        };
        const fail = (reason: string) => findings.push({ ...label, check: "editable-inputs", reason });
        if (!cases) {
          fail("The launch file has no Oregon WBF entries to check (#906).");
          continue;
        }
        const columns = from === oregon ? [oregon, neighbour] : [from, oregon];
        const view = viewSchema.parse(from === oregon ? {} : { destination: home });

        const blank = structuredClone(base);
        delete blank.orWbfHours;
        // Each worker's answer is hours, "" for unknown or the flat method, entered only through offered controls.
        const enter = (from: UsScenario, answers: Record<string, string>) => {
          const next = structuredClone(from);
          const saved: Record<string, unknown> = { ...from.orWbfHours };
          for (const { id, field, method } of workers) {
            const answer = answers[id];
            if (answer === undefined) continue;
            const type = (control: string, text: string) => {
              const offered = editor.fieldsFor("Household", next, view).find(f => f.id === control);
              if (!offered?.set || (text && offered.choices && !offered.choices.some(([choice]) => choice === text)))
                throw new Error(`the page does not offer "${text}" in ${control}`);
              editor.applyTopicPending("Household", next, view, new Map([[control, text]]));
            };
            if (answer === flatMethod) type(method, answer);
            else {
              // The flat method hides the hours field until the method is cleared.
              if (next.orWbfHours?.[id] === flatMethod) type(method, "");
              type(field, answer);
            }
            if (answer) saved[id] = answer === flatMethod ? answer : Number(answer);
            else delete saved[id];
          }
          // Totals cannot show that two workers' answers were swapped.
          const expected = { ...from, orWbfHours: saved };
          if (!isDeepStrictEqual({ ...next, orWbfHours: { ...next.orWbfHours } }, expected))
            fail(`${JSON.stringify(answers)} is saved as ${JSON.stringify(next.orWbfHours ?? {})} (#906).`);
          return next;
        };
        const priced = new Map<string, ReturnType<typeof calculate>>();
        // Clearing an answer returns to a scenario already priced.
        const price = (scenario: UsScenario) => {
          const key = JSON.stringify([scenario.seniorResidence, workers.map(w => scenario.orWbfHours?.[w.id] ?? null)]);
          const known = priced.get(key) ?? calculate(scenario);
          priced.set(key, known);
          return known;
        };
        const calculate = (scenario: UsScenario) => {
          const { results } = calculateHousehold(scenario, { ...data, jurisdictions: columns });
          const result = results.find(r => r.jurisdiction === home);
          if (!result) throw new Error("No Oregon result");
          const { tax } = result;
          return {
            tax,
            fund: tax.lines.find(l => l.id === line),
            others: results.filter(r => r !== result).map(r => r.tax),
          };
        };

        try {
          const all = (entry: string) => Object.fromEntries(workers.map(w => [w.id, entry]));
          // Explicit zeros give the total without the assessment. Every other answer adds to it dollar for dollar.
          const zero = price(enter(blank, all("0")));
          const without = zero.tax.netYearlyTax;
          if (without === null || zero.tax.status !== "complete") {
            fail("Zero hours for every worker do not give an Oregon total (#906).");
            continue;
          }
          const check = (what: string, scenario: UsScenario, expected: number | null) => {
            const { tax, fund, others } = price(scenario);
            const right =
              expected === null
                ? fund?.status === "missing" &&
                  tax.status === "incomplete" &&
                  tax.netYearlyTax === null &&
                  !tax.eligibleForRanking &&
                  near(tax.knownTaxSubtotal, without)
                : (fund?.status === "calculated" || fund?.status === "estimated") &&
                  near(fund.amount, expected) &&
                  tax.status === "complete" &&
                  near(tax.netYearlyTax, without + expected);
            if (!right)
              fail(
                expected === null
                  ? `${what} must withhold the Oregon total (#906).`
                  : `${what} must add $${expected.toFixed(2)} to the Oregon total (#906).`,
              );
            if (!isDeepStrictEqual(others, zero.others)) fail(`${what} changes the other column (#906).`);
          };

          check("Explicit zeros", enter(blank, all("0")), 0);
          check("Unanswered hours", blank, null);
          // No page setting supplies the launch file's other answers, so report the hold without them.
          const page = structuredClone(blank);
          delete page.seniorResidence;
          const opened = price(page);
          if (from === oregon && opened.fund?.status === "missing" && opened.tax.netYearlyTax === null)
            findings.push({ ...label, check: "complete", reason: unansweredHoursReason });

          const flat = enter(blank, all(flatMethod));
          const { untrackedFlatUsd } = cases;
          const everyFlat = workers.length * untrackedFlatUsd;
          check("Weekly flat reporting", flat, everyFlat);
          for (const { id, field } of workers) {
            const open = enter(flat, { [id]: "" });
            check(`${id} left blank`, open, null);
            // Typed over one another without clearing, so a replacement cannot be ignored.
            let replaced = open;
            for (const { entry, usd } of cases.annual) {
              const expected = everyFlat - untrackedFlatUsd + usd;
              const answered = enter(open, { [id]: entry });
              check(`${id} at ${entry} hours`, answered, expected);
              replaced = enter(replaced, { [id]: entry });
              check(`${id} changed to ${entry} hours`, replaced, expected);
              check(`${id} cleared after ${entry} hours`, enter(answered, { [id]: "" }), null);
              for (const text of cases.rejected) {
                const kept = structuredClone(answered);
                try {
                  editor.applyTopicPending("Household", kept, view, new Map([[field, text]]));
                  fail(`${id} accepts "${text}" as hours (#906).`);
                } catch (error) {
                  if (!(error instanceof FieldError) || error.fieldId !== field) throw error;
                  if (!isDeepStrictEqual(kept, answered)) fail(`${id} loses its answer to "${text}" (#906).`);
                }
              }
            }
            check(`${id} changed to the flat method`, enter(replaced, { [id]: flatMethod }), everyFlat);
            if (workers.length > 1) {
              const [{ entry }] = cases.annual;
              check(`Only ${id} at ${entry} hours`, enter(blank, { [id]: entry }), null);
              check(`Only ${id} on the flat method`, enter(blank, { [id]: flatMethod }), null);
            }
          }
          // Every worker on a different number of hours, then each on the next worker's.
          if (workers.length > 1) {
            if (cases.annual.length < workers.length) throw new Error("too few entries for the workers");
            const sum = cases.annual.slice(0, workers.length).reduce((n, c) => n + c.usd, 0);
            const hours = (shift: number) =>
              Object.fromEntries(workers.map((w, i) => [w.id, cases.annual[(i + shift) % workers.length].entry]));
            const different = enter(blank, hours(0));
            check("Different hours for each worker", different, sum);
            check("Exchanged hours", enter(different, hours(1)), sum);
          }
        } catch (error) {
          fail(`WBF entry check stopped: ${error instanceof Error ? error.message : String(error)} (#906).`);
        }
      }
  return findings;
}
