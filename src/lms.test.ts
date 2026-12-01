import { describe, it, expect } from 'vitest';
import { valueAtZ, zScoreRaw, zScoreAdjusted, interpolateLms } from './lms';

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * The three worked examples the WHO publishes in "Computation of centiles and
 * z-scores for height-for-age, weight-for-age and BMI-for-age", with their
 * L/M/S and intermediate results. They are the canonical reference for the
 * restriction beyond ±3 SD.
 */
describe('WHO worked examples (BMI-for-age, boys)', () => {
    it('Child 1: 11 years, BMI 30: unrestricted z 3.24 -> restricted 3.35', () => {
        const lms = { L: -1.7862, M: 16.9392, S: 0.1107 };
        expect(zScoreRaw(30, lms)).toBeCloseTo(3.24, 2);

        const sd3pos = valueAtZ(lms, 3);
        const sd2pos = valueAtZ(lms, 2);
        expect(sd3pos).toBeCloseTo(28.03, 2);
        expect(sd2pos).toBeCloseTo(22.45, 2);
        // The document prints SD23 = 5.58 because it computes it from its own
        // already rounded values. Unrounded it is 5.5747: the check is against
        // the difference of the rounded values, not the printed intermediate.
        expect(round2(sd3pos) - round2(sd2pos)).toBeCloseTo(5.58, 10);

        expect(zScoreAdjusted(30, lms)).toBeCloseTo(3.35, 2);
    });

    it('Child 2: 16 years, BMI 14: unrestricted z -3.96 -> restricted -3.80', () => {
        const lms = { L: -1.3529, M: 20.4951, S: 0.12579 };
        expect(zScoreRaw(14, lms)).toBeCloseTo(-3.96, 2);

        const sd2neg = valueAtZ(lms, -2);
        const sd3neg = valueAtZ(lms, -3);
        expect(sd2neg).toBeCloseTo(16.5, 2);
        expect(sd3neg).toBeCloseTo(15.11, 2);
        expect(round2(sd2neg) - round2(sd3neg)).toBeCloseTo(1.39, 10);

        // Redoing the calculation with the document's rounded intermediates
        // gives exactly the -3.80 the WHO prints.
        expect(round2(-3 + (14 - round2(sd3neg)) / (round2(sd2neg) - round2(sd3neg)))).toBe(-3.8);

        // Without rounding the intermediates the result is -3.79: the
        // difference is the document's rounding, not the method. The tolerance
        // is relaxed to 0.01 z, the precision the WHO reports z-scores with.
        expect(zScoreAdjusted(14, lms)).toBeCloseTo(-3.8, 1);
        expect(Math.abs(zScoreAdjusted(14, lms) - -3.8)).toBeLessThan(0.01);
    });

    it('Child 3: 9 years, BMI 19: within ±3 SD, the restriction does not apply', () => {
        const lms = { L: -1.6318, M: 16.049, S: 0.10038 };
        expect(zScoreRaw(19, lms)).toBeCloseTo(1.47, 2);
        expect(zScoreAdjusted(19, lms)).toBe(zScoreRaw(19, lms));
    });
});

describe('LMS', () => {
    const lms = { L: 0.3487, M: 3.3464, S: 0.14602 };

    it('valueAtZ and zScoreRaw are inverses', () => {
        for (let z = -3; z <= 3; z += 0.25) {
            expect(zScoreRaw(valueAtZ(lms, z), lms)).toBeCloseTo(z, 12);
        }
    });

    it('the median is at z = 0', () => {
        expect(valueAtZ(lms, 0)).toBe(lms.M);
        expect(zScoreRaw(lms.M, lms)).toBeCloseTo(0, 15);
    });

    it('treats L = 0 as the lognormal case', () => {
        const ln = { L: 0, M: 10, S: 0.2 };
        expect(valueAtZ(ln, 1)).toBeCloseTo(10 * Math.exp(0.2), 12);
        expect(zScoreRaw(10 * Math.exp(0.2), ln)).toBeCloseTo(1, 12);
    });

    it('the restriction is continuous at the ±3 SD junction', () => {
        const eps = 1e-7;
        for (const sign of [1, -1]) {
            const at3 = valueAtZ(lms, sign * 3);
            expect(zScoreAdjusted(at3 * (1 + sign * eps), lms))
                .toBeCloseTo(zScoreAdjusted(at3 * (1 - sign * eps), lms), 5);
        }
    });

    it('interpolateLms returns the endpoints unchanged', () => {
        const a = { L: 1, M: 10, S: 0.1 };
        const b = { L: 2, M: 20, S: 0.2 };
        expect(interpolateLms(a, b, 0)).toEqual(a);
        expect(interpolateLms(a, b, 1)).toEqual(b);
        expect(interpolateLms(a, b, 0.5)).toEqual({ L: 1.5, M: 15, S: 0.15000000000000002 });
    });
});
