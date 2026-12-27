/** Older browsers can still open the same offline script. */
export function decodeYearBytes(encoded: string): Uint8Array<ArrayBuffer> {
  if ("fromBase64" in Uint8Array && typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(encoded);
  return Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
}
