import { freezeYear } from "./freeze-year.ts";
import { productionYear } from "./production-year.ts";

let year: ReturnType<typeof productionYear> | undefined;
export function parameterYear() {
  year ??= freezeYear(productionYear(2026));
  return year;
}
