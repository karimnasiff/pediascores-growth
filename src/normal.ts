/**
 * Standard normal distribution in double precision.
 *
 * The percentile is just Φ(z), but a poor approximation of Φ undoes the work
 * done upstream: the textbook approximations (Abramowitz & Stegun 26.2.17,
 * Zelen & Severo) have an absolute error of ~7.5e-8, which in the tails is a
 * huge *relative* error, exactly where the children of clinical concern are.
 * This uses the Cephes rational approximation (`ndtr`), with a relative error
 * of the order of 1e-16 over the whole range.
 */

/** Evaluates a polynomial with coefficients in descending order. */
function polevl(x: number, coef: readonly number[]): number {
    let ans = coef[0];
    for (let i = 1; i < coef.length; i++) ans = ans * x + coef[i];
    return ans;
}

/** Same as `polevl`, with the leading coefficient implicitly 1. */
function p1evl(x: number, coef: readonly number[]): number {
    let ans = x + coef[0];
    for (let i = 1; i < coef.length; i++) ans = ans * x + coef[i];
    return ans;
}

const P = [
    2.46196981473530512524e-10, 5.64189564831068821977e-1, 7.46321056442269912687,
    4.86371970985681366614e1, 1.96520832956077098242e2, 5.26445194995477358631e2,
    9.3452852717195760754e2, 1.02755188689515710272e3, 5.57535335369399327526e2,
] as const;

const Q = [
    1.32281951154744992508e1, 8.67072140885989742329e1, 3.54937778887819891062e2,
    9.75708501743205489753e2, 1.82390916687909736289e3, 2.24633760818710981792e3,
    1.65666309194161350182e3, 5.57535340817727675546e2,
] as const;

const R = [
    5.64189583547755073984e-1, 1.27536670759978104416, 5.01905042251180477414,
    6.16021097993053585195, 7.4097426995044893916, 2.9788666537210024067,
] as const;

const S = [
    2.2605286322011727659, 9.39603524938001434673, 1.20489539808096656605e1,
    1.70814450747565897222e1, 9.60896809063285878198, 3.3690764510008151605,
] as const;

const T = [
    9.60497373987051638749, 9.00260197203842689217e1, 2.23200534594684319226e3,
    7.00332514112805075473e3, 5.55923013010394962768e4,
] as const;

const U = [
    3.35617141647503099647e1, 5.21357949780152679795e2, 4.59432382970980127987e3,
    2.26290000613890934246e4, 4.92673942608635921086e4,
] as const;

const MAXLOG = 7.09782712893383996732e2;
const SQRT1_2 = 0.7071067811865475244008444;

/** Error function. */
export function erf(x: number): number {
    if (Math.abs(x) > 1) return 1 - erfc(x);
    const z = x * x;
    return (x * polevl(z, T)) / p1evl(z, U);
}

/** Complementary error function, 1 − erf(x), without loss of precision in the tails. */
export function erfc(a: number): number {
    const x = Math.abs(a);
    if (x < 1) return 1 - erf(a);

    let z = -a * a;
    if (z < -MAXLOG) return a < 0 ? 2 : 0;
    z = Math.exp(z);

    const p = x < 8 ? polevl(x, P) : polevl(x, R);
    const q = x < 8 ? p1evl(x, Q) : p1evl(x, S);
    let y = (z * p) / q;

    if (a < 0) y = 2 - y;
    return y === 0 ? (a < 0 ? 2 : 0) : y;
}

/** Standard normal cumulative distribution function, Φ(z). */
export function normalCdf(z: number): number {
    if (Number.isNaN(z)) return NaN;
    const x = z * SQRT1_2;
    const a = Math.abs(x);
    if (a < SQRT1_2) return 0.5 + 0.5 * erf(x);
    const y = 0.5 * erfc(a);
    return x > 0 ? 1 - y : y;
}

/** Percentile (0–100) for a z-score. */
export function zToPercentile(z: number): number {
    return normalCdf(z) * 100;
}

/**
 * Inverse of Φ. Acklam's rational approximation refined with one Halley step
 * on `normalCdf`, which brings it to machine precision.
 */
export function normalQuantile(p: number): number {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;

    const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
    const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
    const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];

    const pLow = 0.02425;
    let x: number;

    if (p < pLow) {
        const q = Math.sqrt(-2 * Math.log(p));
        x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
            ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= 1 - pLow) {
        const q = p - 0.5;
        const r = q * q;
        x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
            (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
        const q = Math.sqrt(-2 * Math.log(1 - p));
        x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
            ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }

    // Halley refinement: one step is enough to reach ~1e-15.
    const e = normalCdf(x) - p;
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    return x - u / (1 + (x * u) / 2);
}

/** Z-score for a percentile (0–100). */
export function percentileToZ(percentile: number): number {
    return normalQuantile(percentile / 100);
}
