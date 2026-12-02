// Node-only build inputs. The browser receives validated data and a separately bundled worker.
import { listYears, loadCpi, loadYear } from "../data/load.ts";

export function loadCanadaBuild() {
  const years = listYears();
  // Open-ended brackets use Infinity, which plain JSON would serialize as null.
  const data = Object.fromEntries(years.map(year => [year, loadYear(year)]));
  const json = JSON.stringify(data, (_key, value) => (value === Infinity ? "__INF__" : value));
  return {
    id: "canada",
    latestYear: Math.max(...years),
    workerEntry: "src/canada/worker.ts",
    modules: { years: json.replaceAll(JSON.stringify("__INF__"), "Infinity"), cpi: JSON.stringify(loadCpi()) },
  };
}
