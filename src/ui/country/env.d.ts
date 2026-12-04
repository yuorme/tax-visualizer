declare module "virtual:us/regions" {
  const regions: typeof import("../../us/data/load.ts").regions;
  export default regions;
}
