declare module "virtual:us/compressedYear" {
  const encoded: string;
  export default encoded;
}
declare module "virtual:us/withheld" {
  const jurisdictions: readonly import("../../contracts/values.ts").Jurisdiction[];
  export default jurisdictions;
}
declare module "virtual:us/worker" {
  const source: string;
  export default source;
}
declare module "*.css" {
  const css: string;
  export default css;
}
