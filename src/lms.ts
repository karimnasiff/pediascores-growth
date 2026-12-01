/**
 * The LMS method (Cole & Green, 1992) as applied by the WHO.
 *
 * The WHO does not use plain LMS for every indicator. For the weight-based
 * ones (weight-for-age, BMI-for-age, weight-for-length/height) it restricts
 * the Box-Cox distribution to the −3…+3 SD interval and, beyond it, fixes the
 * standard deviation to the distance between ±2 and ±3 SD. There is no
 * restriction for length/height-for-age and head circumference-for-age: plain
 * LMS is used.
 *
 * Leaving out this restriction is the classic mistake when reproducing WHO
 * percentiles: in the tails it departs by up to ~0.7 kg / 0.8 SD from the
 * WHO's own published tables.
 *
 * Reference: WHO, "Computation of centiles and z-scores for height-for-age,
 * weight-for-age and BMI-for-age"; and the official anthro/anthroplus packages.
 */

export interface Lms {
    L: number;
    M: number;
    S: number;
}

/** Measurement value that corresponds to a given z-score. */
export function valueAtZ({ L, M, S }: Lms, z: number): number {
    return L === 0 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L);
}

/** Unrestricted z-score: plain LMS. */
export function zScoreRaw(y: number, { L, M, S }: Lms): number {
    return L === 0 ? Math.log(y / M) / S : (Math.pow(y / M, L) - 1) / (L * S);
}

/**
 * Z-score with the WHO restriction beyond ±3 SD.
 * Equivalent to `compute_zscore_adjusted` in the anthro package.
 */
export function zScoreAdjusted(y: number, lms: Lms): number {
    const z = zScoreRaw(y, lms);
    if (z > 3) {
        const sd3 = valueAtZ(lms, 3);
        const sd23 = sd3 - valueAtZ(lms, 2);
        return 3 + (y - sd3) / sd23;
    }
    if (z < -3) {
        const sd3 = valueAtZ(lms, -3);
        const sd23 = valueAtZ(lms, -2) - sd3;
        return -3 + (y - sd3) / sd23;
    }
    return z;
}

/** Z-score with or without the restriction, depending on the indicator. */
export function zScore(y: number, lms: Lms, flatten: boolean): number {
    return flatten ? zScoreAdjusted(y, lms) : zScoreRaw(y, lms);
}

/**
 * Interpolates L, M and S linearly between two table rows.
 * The WHO interpolates the parameters, not the resulting z-score.
 */
export function interpolateLms(lower: Lms, upper: Lms, fraction: number): Lms {
    if (fraction <= 0) return lower;
    return {
        L: lower.L + fraction * (upper.L - lower.L),
        M: lower.M + fraction * (upper.M - lower.M),
        S: lower.S + fraction * (upper.S - lower.S),
    };
}
