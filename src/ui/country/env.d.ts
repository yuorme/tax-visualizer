declare module "virtual:us/regions" {
  const regions: typeof import("../../us/data/load.ts").regions;
  export default regions;
}
declare module "virtual:us/script" {
  /** The US script's file name, beside index.html, and the tax year it covers. */
  const script: { file: string; year: number };
  export default script;
}
