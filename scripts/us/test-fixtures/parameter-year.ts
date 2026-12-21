import { productionYear } from "./production-year.ts";

let year: ReturnType<typeof productionYear> | undefined;
export function parameterYear() {
  year ??= productionYear(2026);
  return year;
}
