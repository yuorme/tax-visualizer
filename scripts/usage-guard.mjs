import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { claudeRefreshResult, claudeRefreshState } from "./limits.mjs";
import {
  recordClaudeAgents,
  refreshReservedClaudeLimits,
  reserveClaudeRefresh,
  waitForClaudeRefresh,
} from "./refresh-limits.mjs";

const hookProbeBudgetMs = 3_500;

// Read literal shell words only. Quoted operators stay in the word that contains them.
function shellCommands(input) {
  if (typeof input !== "string") return [];
  const word = /(?:'[^']*'|"(?:\\[\s\S]|[^"\\`$]|\$(?!\())*"|\\[\s\S]|[^ \t\n'"\\;&|<>()`])+/y;
  const punctuation = /[ \t]+|#[^\n]*|\\\n|&&|\|\||[;|\n]|\d*(?:<<-?|>>|[<>]&?)/y;
  const commands = [];
  let args = [];
  let redirect = false;
  let needsCommand = false;
  for (let i = 0; i < input.length; ) {
    punctuation.lastIndex = i;
    const token = punctuation.exec(input)?.[0];
    if (token !== undefined) {
      i += token.length;
      if (/^[ \t#]/.test(token) || token === "\\\n") continue;
      if (redirect) return [];
      if (/[<>]/.test(token)) {
        redirect = true;
        continue;
      }
      if (token === "\n" && !args.length) continue;
      if (!args.length) return [];
      commands.push(args);
      args = [];
      needsCommand = token !== ";" && token !== "\n";
      continue;
    }
    word.lastIndex = i;
    const raw = word.exec(input)?.[0];
    if (!raw) return []; // Unsupported syntax or an unterminated quote.
    i += raw.length;
    if (!redirect) {
      if (!args.length && /^(?:\{|if|for|while|until|case)$/.test(raw)) return [];
      args.push(
        raw.replace(
          /'([^']*)'|"((?:\\[\s\S]|[^"\\])*)"|\\([\s\S])/g,
          (_, single, double, escaped) =>
            single ??
            double?.replace(/\\(["$`\\\n])/g, (_, c) => (c === "\n" ? "" : c)) ??
            (escaped === "\n" ? "" : escaped),
        ),
      );
      needsCommand = false;
    }
    redirect = false;
  }
  return redirect || needsCommand ? [] : [...commands, args];
}

const launchPattern = /\bcodex\s+(?:exec|e)(?=$|[\s;&|()<>`])/;

function matchesCodexExec(input) {
  if (typeof input !== "string" || !input.trim()) return false;
  const commands = shellCommands(input);
  if (commands.some(isCodexExec)) return true;

  // Never strip or mask heredoc text: when a heredoc operator (`<<`, not `<<<`) is present,
  // check the raw command text so delimiter edge cases or `bash -s <<'EOF'` cannot hide a launch.
  if (/(?<!<)<<(?!<)/.test(input)) return launchPattern.test(input);
  if (commands.length) return false;

  // Outside the simple-command grammar, look for a literal launch in unquoted, uncommented text.
  const masked = input.replace(/\\[\s\S]|'[^']*(?:'|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|(?<![^\s;&|()<>])#[^\n]*/g, "\0");
  return launchPattern.test(masked);
}

// Options with a separate operand. Attached values and flags occupy a single word.
const launcherOptions = new Map([
  ["timeout", ["-s", "--signal", "-k", "--kill-after"]],
  ["nice", ["-n", "--adjustment"]],
  ["time", ["-o", "--output", "-f", "--format"]],
  ["caffeinate", ["-t", "-w"]],
  ["npx", ["-p", "--package", "-c", "--call", "--cache", "--registry", "--userconfig"]],
  ["sudo", ["-u", "--user", "-g", "--group", "-D", "--chdir", "-R", "--chroot", "-h", "--host", "-p", "--prompt"]],
]);

function isCodexExec(args) {
  let i = 0;
  while (i < args.length) {
    const name = args[i++];
    if (/^[A-Za-z_][A-Za-z_0-9]*=/.test(name)) continue;
    const executable = basename(name);
    if (executable === "codex") break;
    if (executable === "bash" || executable === "sh") {
      while (/^-[a-zA-Z]+$/.test(args[i])) {
        if (args[i++].includes("c")) return matchesCodexExec(args[i]);
      }
      return false;
    }
    const options = launcherOptions.get(executable);
    if (options) {
      while (args[i]?.startsWith("-")) {
        const option = args[i++];
        if (option === "--") break;
        if (options.includes(option)) i++;
      }
      if (executable === "timeout") i++; // Duration precedes the command.
    } else if (executable === "fnm") {
      if (args[i++] !== "exec") return false;
      if (args[i] === "--using") i += 2;
      else if (args[i]?.startsWith("--using=")) i++;
    } else if (!["env", "command", "exec", "nohup"].includes(executable)) return false;
    if (args[i] === "--") i++;
  }
  // Consume global option values before examining the first positional argument.
  for (; i < args.length; i++) {
    const arg = args[i];
    if (valueOptions.has(arg)) i++;
    else if (valueOptions.has(arg.split("=", 1)[0]) || /^-[cimpsCa]./.test(arg)) continue;
    else if (!flagOptions.has(arg)) return arg === "exec" || arg === "e";
  }
  return false;
}

const valueOptions = new Set(
  `-c --config --enable --disable --remote --remote-auth-token-env -i --image
  -m --model --local-provider -p --profile -s --sandbox -C --cd --add-dir -a --ask-for-approval`.split(/\s+/),
);
const flagOptions = new Set(
  `--strict-config --oss --approve-for-me --dangerously-bypass-approvals-and-sandbox --yolo
  --dangerously-bypass-hook-trust --worktree --search --no-alt-screen --no-daemon`.split(/\s+/),
);

let event;
try {
  recordClaudeAgents(process.argv.slice(2));
} catch {
  // Keep using the last recorded count if the update is invalid or unwritable.
}
try {
  event = JSON.parse(readFileSync(0, "utf8"));
} catch {
  // Leave the normal permission flow in place for unreadable input.
}

const agent = event?.tool_name === "Agent";
if (agent || (event?.tool_name === "Bash" && matchesCodexExec(event.tool_input?.command))) {
  // Leave time to record the outcome and respond before the five-second hook deadline.
  const signal = AbortSignal.timeout(hookProbeBudgetMs);
  let state = claudeRefreshState();
  let refreshReason;
  if (state.dueInMs === 0) {
    const reservation = reserveClaudeRefresh(state.intervalMs);
    if (reservation.claim) {
      refreshReason = await refreshReservedClaudeLimits(reservation, signal);
    } else if (reservation.pendingClaim) {
      refreshReason = await waitForClaudeRefresh(reservation.pendingClaim, signal);
    } else {
      refreshReason = reservation.error ?? reservation.reason;
    }
    state = claudeRefreshState();
  }
  const limits = claudeRefreshResult(state, refreshReason);
  const window = limits.five_hour;
  const hookSpecificOutput = { hookEventName: "PreToolUse" };
  if (!window) {
    const reason = limits.unknown_reasons.five_hour;
    hookSpecificOutput.additionalContext = `Warning: Claude five-hour usage is unknown (${reason}). Ask the user for current Claude usage.`;
  } else if (window.used_percentage >= (agent ? 95 : 100)) {
    const reset = new Date(window.resets_at * 1000).toISOString();
    hookSpecificOutput.permissionDecision = "deny";
    hookSpecificOutput.permissionDecisionReason = `Claude five-hour usage is ${window.used_percentage}%. It resets at ${reset}.`;
  }
  if (hookSpecificOutput.additionalContext || hookSpecificOutput.permissionDecision) {
    console.log(JSON.stringify({ hookSpecificOutput }));
  }
}
