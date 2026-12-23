// Oregon Workers' Benefit Fund (WBF) hours for the publication check (#906). The launch scenario declares the
// untracked weekly flat method for every worker, so the ordinary runs never touch the question. This types each
// answer into the Household field, worker by worker, and checks what the total does with it.
import { isDeepStrictEqual } from "node:util";
import type { UsScenario } from "../contracts/household.ts";
import type { PublicationProfilesFile, UsYearData } from "../data/schema.ts";
import { calculateHousehold } from "../engine/household.ts";
import { applyTopicPending, FieldError } from "../ui/topics/fields.ts";
import { viewSchema } from "../ui/topics/view.ts";
import type { Finding, profileScenario } from "./check.ts";

type Column = UsYearData["jurisdictions"][number];
const line = "or-workers-benefit-fund";
const home = "US-OR";
// Sums of cents and four-decimal lines leave a floating-point residue.
const near = (a: number | null, b: number) => a !== null && Math.abs(a - b) < 1e-6;

/** Why publishing still waits although the entries work: the page opens without these answers. */
export const unansweredHoursReason =
  "A household with wages gets no Oregon total or ranking until every worker's WBF hours are entered (#906).";

export function oregonHoursFindings(
  data: UsYearData,
  launch: PublicationProfilesFile,
  oregon: Column,
  neighbour: Column,
  // check.ts passes its own builder, so the two modules do not import each other.
  scenarioFor: typeof profileScenario,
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
        const enter = (scenario: UsScenario, entries: Record<string, string>) => {
          const next = structuredClone(scenario);
          applyTopicPending("Household", next, view, new Map(Object.entries(entries)));
          return next;
        };
        const priced = new Map<string, ReturnType<typeof calculate>>();
        // Clearing an answer returns to a scenario already priced.
        const price = (scenario: UsScenario) => {
          const key = JSON.stringify(scenario);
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
          const all = (field: "field" | "method", entry: string) =>
            Object.fromEntries(workers.map(w => [w[field], entry]));
          // Explicit zeros give the total without the assessment. Every other answer adds to it dollar for dollar.
          const zero = price(enter(blank, all("field", "0")));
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
            return tax;
          };

          check("Explicit zeros", enter(blank, all("field", "0")), 0);
          const unanswered = check("Unanswered hours", blank, null);
          if (from === oregon && unanswered.netYearlyTax === null)
            findings.push({ ...label, check: "complete", reason: unansweredHoursReason });

          const flat = enter(blank, all("method", "untracked-flat"));
          const { untrackedFlatUsd } = cases;
          check("Weekly flat reporting", flat, workers.length * untrackedFlatUsd);
          for (const { id, field, method } of workers) {
            // Switching from the flat method first exposes the hours field, blank.
            const open = enter(flat, { [method]: "" });
            check(`${id} left blank`, open, null);
            for (const { entry, usd } of cases.annual) {
              const answered = enter(open, { [field]: entry });
              check(`${id} at ${entry} hours`, answered, (workers.length - 1) * untrackedFlatUsd + usd);
              check(`${id} cleared after ${entry} hours`, enter(answered, { [field]: "" }), null);
              for (const text of cases.rejected) {
                const kept = structuredClone(answered);
                try {
                  applyTopicPending("Household", kept, view, new Map([[field, text]]));
                  fail(`${id} accepts "${text}" as hours (#906).`);
                } catch (error) {
                  if (!(error instanceof FieldError) || error.fieldId !== field) throw error;
                  if (!isDeepStrictEqual(kept, answered)) fail(`${id} loses its answer to "${text}" (#906).`);
                }
              }
            }
            if (workers.length > 1) {
              const [{ entry }] = cases.annual;
              check(`Only ${id} at ${entry} hours`, enter(blank, { [field]: entry }), null);
              check(`Only ${id} on the flat method`, enter(blank, { [method]: "untracked-flat" }), null);
            }
          }
        } catch (error) {
          fail(`WBF entry check stopped: ${error instanceof Error ? error.message : String(error)} (#906).`);
        }
      }
  return findings;
}
