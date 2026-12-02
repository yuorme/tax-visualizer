export const signedMoney = (n: number) =>
  (Math.round(n) < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-CA");
/** The historical table rounds the magnitude before displaying the sign, including negative half-dollars. */
export const historyMoney = (n: number) => (n < 0 ? "−" : "") + signedMoney(Math.abs(n));
export const pct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`;
export const kMoney = (v: number) =>
  v >= 1000 ? `$${+(v / 1000).toFixed(v >= 100000 ? 0 : 1)}k` : `$${Math.round(v)}`;
