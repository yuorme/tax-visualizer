// The build injects every validated year of data/years/ as country-scoped modules (see scripts/build.ts).
// An ambient module can't use a relative import declaration (and skipLibCheck would hide the error, leaving the data
// typed as any), so the type is referenced with an import() type instead.
declare module "virtual:canada/years" {
  const years: Record<number, import("../data/schema.ts").YearData>;
  export default years;
}
declare module "virtual:canada/cpi" {
  const cpi: import("../data/cpi.ts").CpiData;
  export default cpi;
}
declare module "virtual:canada/worker" {
  const source: string;
  export default source;
}
