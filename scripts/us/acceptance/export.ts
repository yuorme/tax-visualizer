import { loadProfiles } from "../../../src/us/publication/load.ts";
import { launchCases, selectStates } from "./cases.ts";
import { readEvidence, withFacts } from "./scope.ts";

const args = process.argv.slice(2);
const staged = args[0] === "--staged";
if (staged) args.shift();
const states = selectStates(args);
let launch = loadProfiles(2026);
if (staged) {
  if (!states.size) throw new Error("Select a state for --staged");
  for (const state of states) launch = withFacts(launch, readEvidence(state));
}
for (const { input, digest } of launchCases(states.size ? states : undefined, launch)) {
  console.log(JSON.stringify({ ...input, digest }));
}
