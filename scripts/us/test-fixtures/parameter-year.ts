import { beforeEach } from "node:test";
import { productionYear } from "./production-year.ts";

let year: ReturnType<typeof productionYear> | undefined;
beforeEach(() => {
  year = undefined;
});
export function parameterYear() {
  year ??= productionYear(2026);
  return year;
}
