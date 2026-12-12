import { launchCases } from "./cases.ts";

for (const { input, digest } of launchCases()) {
  console.log(JSON.stringify({ ...input, digest }));
}
