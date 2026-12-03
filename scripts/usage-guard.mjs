import { readFileSync } from "node:fs";
import { claudeLimits } from "./limits.mjs";

let event;
try {
  event = JSON.parse(readFileSync(0, "utf8"));
} catch {
  // Leave the normal permission flow in place for unreadable input.
}

const window = claudeLimits().five_hour;
if (window) {
  const agent = event?.tool_name === "Agent" && window.used_percentage >= 85;
  const codex =
    event?.tool_name === "Bash" && window.used_percentage >= 100 && /\bcodex\s+exec\b/.test(event.tool_input?.command);
  if (agent || codex) {
    const reset = new Date(window.resets_at * 1000).toISOString();
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `Claude five-hour usage is ${window.used_percentage}%. It resets at ${reset}.`,
        },
      }),
    );
  }
}
