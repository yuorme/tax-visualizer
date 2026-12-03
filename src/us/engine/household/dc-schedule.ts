import type { StateBaseInput, StateScheduleCalculator } from "../../contracts/stages.ts";
import { covered, number, positive, rows } from "../federal/parameters.ts";
import { calculateStateSchedule } from "../state/schedules/index.ts";

/** Calculation J moves one dollar at a time. P6b gives the same schedule lines throughout a D-40 table row. */
export function splitSchedule(input: StateBaseInput): StateScheduleCalculator {
  const schedule = input.data.incomeTax.schedule;
  if (
    input.data.jurisdiction !== "US-DC" ||
    input.filingUnit.filingStatus !== "married-filing-jointly" ||
    schedule.status !== "available"
  )
    return calculateStateSchedule;
  const programs = schedule.programs.filter(p => p.filingStatuses.includes("married-filing-separately"));
  if (programs.length !== 1 || programs[0].program !== "dc-resident-schedule-v1") return calculateStateSchedule;

  // Use the actual published intervals. If the table has a hole or a different layout, P6b handles each income.
  const layout = covered(() => {
    const p = programs[0].params;
    const width = positive(p, "table-bin", "USD/year");
    const ceiling = number(p, "table-through", "USD/year");
    const table = rows(p["tax-table-rows"], "tax-table-rows");
    const regular = table.every(
      (row, i) =>
        !row.below &&
        !row["through-exclusive"] &&
        number(row, "from", "USD/year") === i * width &&
        number(row, "through", "USD/year") === Math.min((i + 1) * width - 1, ceiling),
    );
    return regular && table.length === Math.floor(ceiling / width) + 1 ? { width, ceiling } : undefined;
  });
  if (layout.status === "incomplete" || !layout.value) return calculateStateSchedule;
  const { width, ceiling } = layout.value;
  const previous = new Map<string, { row: number; schedule: ReturnType<StateScheduleCalculator> }>();
  return input => {
    const { base } = input;
    if (base.filingStatus !== "married-filing-separately" || base.taxableIncome > ceiling)
      return calculateStateSchedule(input);
    const row = Math.floor(base.taxableIncome / width);
    const cached = previous.get(base.unitId);
    if (cached?.row === row) return cached.schedule;
    const schedule = calculateStateSchedule(input);
    previous.set(base.unitId, { row, schedule });
    return schedule;
  };
}
