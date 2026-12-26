import type { years } from "../../canada/browser.ts";

/** What the US script borrows from index.html: Canada's data, which is large, and code that must run only once. */
export interface Shell {
  /** A copy of a year's data, if that year is installed. */
  canadaYear: (year: number) => (typeof years)[number] | undefined;
  hideTip: () => void;
  updateAddress: (hash: string) => void;
}

let connected: Shell | undefined;
export function connectShell(shell: Shell) {
  connected = shell;
}
export function shell(): Shell {
  if (!connected) throw new Error("The US view isn't connected to its page");
  return connected;
}
