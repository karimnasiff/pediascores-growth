/**
 * Student's t distribution in double precision.
 *
 * It is needed because INTERGROWTH-21st does not use LMS: its newborn size
 * standards were fitted with a **four-parameter skew t**, which cannot be
 * evaluated without Student's t. The WHO only needs the normal distribution.
 *
 * The distribution function comes from the regularized incomplete beta:
 *
 *     P(T ≤ t) = 1 − ½ · I_x(ν/2, ½)   with x = ν/(ν + t²),  for t ≥ 0
 *
 * and the quantile is obtained by inverting it. The incomplete beta is
 * evaluated with Lentz's continued fraction, which converges over the whole
 * useful range.
 *
 * Checked against exact closed forms, not against constants copied from a
 * table: with ν = 1 the t is a Cauchy, with ν = 2 it has an elementary
 * antiderivative, and the incomplete beta has a closed form for a = 1, b = 1
 * and a = b = ½. See student-t.test.ts.
 *
 * **Useful range: up to ~1e4 degrees of freedom**, where the round trip
 * between distribution and quantile closes within ~2e-13. It stays good up to
 * ~1e8 (of the order of 1e-9) and degrades beyond that, because the incomplete
 * beta with a huge a = ν/2 loses digits to cancellation. This is not a
 * practical limitation: the INTERGROWTH-21st tau values range from 15 to 27,
 * and from a few thousand degrees of freedom on the t is indistinguishable
 * from the normal, already handled in normal.ts.
 */

/** Lanczos coefficients (g = 7, n = 9). */
const LANCZOS = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
] as const;

/** Logarithm of the gamma function. */
export function lgamma(x: number): number {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    const z = x - 1;
    let a = 0.99999999999980993;
    const t = z + 7.5;
    for (let i = 0; i < 8; i++) a += LANCZOS[i] / (z + i + 1);
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued fraction of the incomplete beta, with Lentz's algorithm. */
function betaContinuedFraction(a: number, b: number, x: number): number {
    const TINY = 1e-300;
    const qab = a + b;
    const qap = a + 1;
    const qam = a - 1;
    let c = 1;
    let d = 1 - (qab * x) / qap;
    if (Math.abs(d) < TINY) d = TINY;
    d = 1 / d;
    let h = d;

    for (let m = 1; m <= 400; m++) {
        const m2 = 2 * m;
        let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
        d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
        c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
        d = 1 / d;
        h *= d * c;

        aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
        d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
        c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
        d = 1 / d;
        const delta = d * c;
        h *= delta;
        if (Math.abs(delta - 1) < 3e-16) break;
    }
    return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function incompleteBeta(a: number, b: number, x: number): number {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const front = Math.exp(
        lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x),
    );
    // The continued fraction converges quickly only on one side of the
    // symmetry point; on the other side the identity I_x(a,b) = 1 − I_{1−x}(b,a)
    // is used.
    return x < (a + 1) / (a + b + 2)
        ? (front * betaContinuedFraction(a, b, x)) / a
        : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Cumulative distribution function of Student's t with `df` degrees of freedom. */
export function studentTCdf(t: number, df: number): number {
    if (Number.isNaN(t)) return NaN;
    if (!Number.isFinite(t)) return t > 0 ? 1 : 0;
    const half = 0.5 * incompleteBeta(df / 2, 0.5, df / (df + t * t));
    return t > 0 ? 1 - half : half;
}

/** Density of Student's t. */
export function studentTPdf(t: number, df: number): number {
    return Math.exp(
        lgamma((df + 1) / 2) - lgamma(df / 2)
        - 0.5 * Math.log(df * Math.PI)
        - ((df + 1) / 2) * Math.log(1 + (t * t) / df),
    );
}

/**
 * Quantile of Student's t.
 *
 * Starts from the Cornish-Fisher expansion around the normal quantile, which
 * already lands very close, and refines with Newton. The fallback bisection is
 * there because with few degrees of freedom the tails are so heavy that a
 * Newton step can leave the bracket; without it the method diverges.
 *
 * @param p Cumulative probability, strictly between 0 and 1.
 * @param df Degrees of freedom, positive.
 * @param normalQuantile Inverse of Φ, injected to avoid a circular dependency
 *        with the normal module.
 */
export function studentTQuantile(
    p: number,
    df: number,
    normalQuantile: (p: number) => number,
): number {
    if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;

    const z = normalQuantile(p);
    const z2 = z * z;
    const z3 = z2 * z;
    const z5 = z3 * z2;
    const z7 = z5 * z2;
    let t = z
        + (z3 + z) / (4 * df)
        + (5 * z5 + 16 * z3 + 3 * z) / (96 * df * df)
        + (3 * z7 + 19 * z5 + 17 * z3 - 15 * z) / (384 * df * df * df);

    // Initial bracket around the seed, widened until the distribution
    // function changes sign on both sides.
    let lo = t;
    let hi = t;
    let span = Math.max(1, Math.abs(t));
    for (let i = 0; i < 200 && studentTCdf(lo, df) > p; i++) { lo = t - span; span *= 2; }
    span = Math.max(1, Math.abs(t));
    for (let i = 0; i < 200 && studentTCdf(hi, df) < p; i++) { hi = t + span; span *= 2; }
    if (!(t > lo && t < hi)) t = (lo + hi) / 2;

    for (let i = 0; i < 200; i++) {
        const f = studentTCdf(t, df) - p;
        if (f > 0) hi = t; else lo = t;
        const d = studentTPdf(t, df);
        let next = d > 1e-300 ? t - f / d : (lo + hi) / 2;
        if (!(next > lo && next < hi)) next = (lo + hi) / 2;
        if (Math.abs(next - t) <= 1e-15 * (1 + Math.abs(t))) return next;
        t = next;
    }
    return t;
}
