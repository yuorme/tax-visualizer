import { loadProfiles } from "../../../src/us/publication/load.ts";
import { controlProfiles, launchCases, selectStates } from "./cases.ts";
import { readEvidence, withFacts } from "./scope.ts";

const args = process.argv.slice(2);
const staged = args[0] === "--staged";
const control = args[0] === "--control";
if (staged || control) args.shift();
const states = selectStates(args);
// The shared captures still price the original missing-fact cases after activation.
let launch = control ? controlProfiles() : loadProfiles(2026);
if (staged) {
  if (!states.size) throw new Error("Select a state for --staged");
  for (const state of states) launch = withFacts(launch, readEvidence(state));
}
for (const { input, digest } of launchCases(states.size ? states : undefined, launch, undefined, staged)) {
  console.log(JSON.stringify({ ...input, digest }));
}
