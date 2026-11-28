// On a box, x and y range independently over [-1, 1]. The residual is bounded by ±error.
// Keeping the two shared coefficients lets equal and opposite pension transfers cancel.
export class ElectionBound {
  readonly center: number;
  readonly x: number;
  readonly y: number;
  readonly error: number;
  private readonly floor: number;
  private readonly ceiling: number;

  constructor(center: number, x = 0, y = 0, error = 0, floor = -Infinity, ceiling = Infinity) {
    this.center = center;
    this.x = x;
    this.y = y;
    this.error = error;
    this.floor = floor;
    this.ceiling = ceiling;
  }

  get radius() {
    return Math.abs(this.x) + Math.abs(this.y) + this.error;
  }

  get low() {
    return Math.max(this.floor, this.center - this.radius);
  }

  get high() {
    return Math.min(this.ceiling, this.center + this.radius);
  }

  plus(other: ElectionBound | number) {
    if (typeof other === "number")
      return new ElectionBound(this.center + other, this.x, this.y, this.error, this.low + other, this.high + other);
    return new ElectionBound(
      this.center + other.center,
      this.x + other.x,
      this.y + other.y,
      this.error + other.error,
      this.low + other.low,
      this.high + other.high,
    );
  }

  times(scale: number) {
    if (scale === 0) return new ElectionBound(0);
    return new ElectionBound(
      this.center * scale,
      this.x * scale,
      this.y * scale,
      this.error * Math.abs(scale),
      (scale > 0 ? this.low : this.high) * scale,
      (scale > 0 ? this.high : this.low) * scale,
    );
  }

  minus(other: ElectionBound | number) {
    return this.plus(typeof other === "number" ? -other : other.times(-1));
  }

  max(other: ElectionBound | number): ElectionBound {
    const b = typeof other === "number" ? new ElectionBound(other) : other;
    const d = this.minus(b);
    if (d.low >= 0) return this;
    if (d.high <= 0) return b;
    // For l < 0 < h, 0 <= max(v, 0) - h/(h-l)*v <= -l*h/(h-l).
    const slope = d.high / (d.high - d.low);
    const half = (-d.low * slope) / 2;
    const line = this.times(slope).plus(b.times(1 - slope));
    return new ElectionBound(
      line.center + half,
      line.x,
      line.y,
      line.error + half,
      Math.max(this.low, b.low),
      Math.max(this.high, b.high),
    );
  }

  min(other: ElectionBound | number): ElectionBound {
    return this.times(-1)
      .max(typeof other === "number" ? -other : other.times(-1))
      .times(-1);
  }

  roundCents() {
    const low = Math.round((this.low + Number.EPSILON) * 100) / 100;
    const high = Math.round((this.high + Number.EPSILON) * 100) / 100;
    if (low === high) return new ElectionBound(low);
    return new ElectionBound(this.center, this.x, this.y, this.error + 0.005, low, high);
  }

  // minimum is an independently known positive lower bound on the denominator.
  divide(denominator: ElectionBound, minimum: number) {
    const low = Math.max(minimum, denominator.low);
    const high = Math.max(low, denominator.high);
    const d0 = Math.max(low, denominator.center);
    const quotient = this.center / d0;
    const difference = this.minus(denominator.times(quotient));
    const linear = difference.times(1 / d0).plus(quotient);
    // n/d = q0 + (n - q0*d)/d0 + (n - q0*d)*(1/d - 1/d0).
    const remainder =
      Math.max(Math.abs(difference.low), Math.abs(difference.high)) *
      Math.max(Math.abs(1 / low - 1 / d0), Math.abs(1 / high - 1 / d0));
    return new ElectionBound(
      linear.center,
      linear.x,
      linear.y,
      linear.error + remainder,
      this.low / (this.low >= 0 ? high : low),
      this.high / (this.high >= 0 ? low : high),
    );
  }
}

export function electionRange(low: number, high: number) {
  return new ElectionBound((low + high) / 2, 0, 0, (high - low) / 2);
}

export function electionChoice(test: ElectionBound, nonpositive: ElectionBound, positive: ElectionBound) {
  // A reconstructed box endpoint can land a few binary bits either side of an inclusive cut.
  // Keep both branches in that box. A constant expression uses the rule's ordinary comparison.
  const slack = test.radius ? Math.max(1e-9, test.radius * Number.EPSILON * 32) : 0;
  if (test.high <= -slack) return nonpositive;
  if (test.low > slack) return positive;
  const average = nonpositive.plus(positive).times(0.5);
  const difference = nonpositive.minus(positive).times(0.5);
  return new ElectionBound(
    average.center,
    average.x,
    average.y,
    average.error + Math.max(Math.abs(difference.low), Math.abs(difference.high)),
    Math.min(nonpositive.low, positive.low),
    Math.max(nonpositive.high, positive.high),
  );
}

export function electionSum(values: ElectionBound[]) {
  return values.reduce((sum, value) => sum.plus(value), new ElectionBound(0));
}
