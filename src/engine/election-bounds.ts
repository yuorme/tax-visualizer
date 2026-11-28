// A full relative ulp covers rounding to nearest, including at a binade boundary.
// The subnormal term covers results too small for the relative product to survive.
const ulp = (n: number) => Math.abs(n) * Number.EPSILON + Number.MIN_VALUE;
const down = (n: number) => (Number.isFinite(n) ? n - ulp(n) : n);
const up = (n: number) => (Number.isFinite(n) ? n + ulp(n) : n);
const roundingOf = (a: number, b: number, c: number) => up(up(ulp(a) + ulp(b)) + ulp(c));

// On a box, x and y range independently over [-1, 1]. The residual is bounded by ±error.
// Keeping the two shared coefficients lets equal and opposite pension transfers cancel.
export class ElectionBound {
  readonly center: number;
  readonly x: number;
  readonly y: number;
  readonly error: number;
  readonly radius: number;
  readonly low: number;
  readonly high: number;
  private readonly floor: number;
  private readonly ceiling: number;

  constructor(center: number, x = 0, y = 0, error = 0, floor = -Infinity, ceiling = Infinity) {
    this.center = center;
    this.x = x;
    this.y = y;
    this.error = error;
    this.floor = floor;
    this.ceiling = ceiling;
    this.radius = x || y || error ? up(up(Math.abs(x) + Math.abs(y)) + error) : 0;
    this.low = Math.max(floor, this.radius ? down(center - this.radius) : center);
    this.high = Math.min(ceiling, this.radius ? up(center + this.radius) : center);
  }

  plus(other: ElectionBound | number) {
    if (typeof other === "number") {
      if (other === 0) return this;
      const center = this.center + other;
      return new ElectionBound(
        center,
        this.x,
        this.y,
        up(this.error + ulp(center)),
        down(this.low + other),
        up(this.high + other),
      );
    }
    if (other.low === 0 && other.high === 0) return this;
    if (this.low === 0 && this.high === 0) return other;
    const center = this.center + other.center;
    const x = this.x + other.x;
    const y = this.y + other.y;
    return new ElectionBound(
      center,
      x,
      y,
      up(up(this.error + other.error) + roundingOf(center, x, y)),
      down(this.low + other.low),
      up(this.high + other.high),
    );
  }

  times(scale: number) {
    if (scale === 0) return electionRange(0, 0);
    if (scale === 1) return this;
    if (scale === -1) return new ElectionBound(-this.center, -this.x, -this.y, this.error, -this.ceiling, -this.floor);
    const center = this.center * scale;
    const x = this.x * scale;
    const y = this.y * scale;
    return new ElectionBound(
      center,
      x,
      y,
      up(up(this.error * Math.abs(scale)) + roundingOf(center, x, y)),
      down((scale > 0 ? this.low : this.high) * scale),
      up((scale > 0 ? this.high : this.low) * scale),
    );
  }

  widen(amount: number) {
    if (amount === 0) return this;
    return new ElectionBound(
      this.center,
      this.x,
      this.y,
      up(this.error + amount),
      down(this.floor - amount),
      up(this.ceiling + amount),
    );
  }

  minus(other: ElectionBound | number) {
    return this.plus(typeof other === "number" ? -other : other.times(-1));
  }

  max(other: ElectionBound | number): ElectionBound {
    if (this.low >= (typeof other === "number" ? other : other.high)) return this;
    const b = typeof other === "number" ? electionRange(other, other) : other;
    if (this.high <= b.low) return b;
    const d = this.minus(b);
    if (d.low >= 0) return this;
    if (d.high <= 0) return b;
    // For any represented slope s in [0, 1], max(v, 0) - s*v lies in
    // [0, max(-l*s, h*(1-s))]. The expression b+s*(a-b) keeps the coefficients correlated.
    const slope = d.high / (d.high - d.low);
    const half = up(Math.max(up(-d.low * slope), up(d.high * up(1 - slope))) / 2);
    const line = b.plus(d.times(slope)).plus(half).widen(half);
    return new ElectionBound(
      line.center,
      line.x,
      line.y,
      line.error,
      Math.max(this.low, b.low),
      Math.max(this.high, b.high),
    );
  }

  min(other: ElectionBound | number): ElectionBound {
    if (this.high <= (typeof other === "number" ? other : other.low)) return this;
    const b = typeof other === "number" ? electionRange(other, other) : other;
    if (this.low >= b.high) return b;
    return this.times(-1).max(b.times(-1)).times(-1);
  }

  roundCents() {
    const low = Math.round((this.low + Number.EPSILON) * 100) / 100;
    const high = Math.round((this.high + Number.EPSILON) * 100) / 100;
    if (low === high) return electionRange(low, high);
    const residual = up(0.005 + Math.max(ulp(low), ulp(high)) * 4);
    return new ElectionBound(this.center, this.x, this.y, up(this.error + residual), low, high);
  }

  // minimum is an independently known positive lower bound on the denominator.
  divide(denominator: ElectionBound, minimum: number) {
    const low = Math.max(minimum, denominator.low);
    const high = Math.max(low, denominator.high);
    const d0 = Math.max(low, denominator.center);
    const quotient = this.center / d0;
    const difference = this.minus(denominator.times(quotient));
    const slope = 1 / d0;
    const linear = difference.times(slope).plus(quotient);
    // This identity holds for any represented q and s, including a rounded reciprocal s.
    // n/d = q + (n - q*d)*s + (n - q*d)*(1/d - s).
    const reciprocalError = Math.max(up(up(1 / low) - slope), up(slope - down(1 / high)));
    const remainder = up(Math.max(Math.abs(difference.low), Math.abs(difference.high)) * reciprocalError);
    return new ElectionBound(
      linear.center,
      linear.x,
      linear.y,
      up(linear.error + remainder),
      down(this.low / (this.low >= 0 ? high : low)),
      up(this.high / (this.high >= 0 ? low : high)),
    );
  }
}

export function electionRange(low: number, high: number) {
  const center = low / 2 + high / 2;
  return new ElectionBound(center, 0, 0, low === high ? 0 : up(Math.max(center - low, high - center)), low, high);
}

export function electionChoice(test: ElectionBound, nonpositive: ElectionBound, positive: ElectionBound) {
  if (nonpositive === positive) return nonpositive;
  if (test.high <= 0) return nonpositive;
  if (test.low > 0) return positive;
  // Keep the nominal branch at a constant test, while enclosing both possible results.
  const constant = test.x === 0 && test.y === 0;
  const nominal = constant ? (test.center <= 0 ? nonpositive : positive) : nonpositive.plus(positive).times(0.5);
  const difference = nonpositive.minus(positive).times(constant ? 1 : 0.5);
  return new ElectionBound(
    nominal.center,
    nominal.x,
    nominal.y,
    up(nominal.error + Math.max(Math.abs(difference.low), Math.abs(difference.high))),
    Math.min(nonpositive.low, positive.low),
    Math.max(nonpositive.high, positive.high),
  );
}

export function electionSum(values: ElectionBound[]) {
  return values.reduce((sum, value) => sum.plus(value), new ElectionBound(0));
}
