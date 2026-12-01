import { describe, it, expect } from 'vitest';
import {
    lgamma,
    incompleteBeta,
    studentTCdf,
    studentTPdf,
    studentTQuantile,
} from './student-t';
import { normalQuantile, normalCdf } from './normal';

const qt = (p: number, df: number) => studentTQuantile(p, df, normalQuantile);

/**
 * The checks in this file are exact closed forms, not constants copied from a
 * table. This is deliberate: a mistranscribed table constant looks exactly
 * like a bug and sends the search to the wrong place.
 */
describe("Student's t against closed forms", () => {
    it('with 1 degree of freedom it is a Cauchy', () => {
        // F(t) = ½ + arctan(t)/π, exact.
        for (const t of [-40, -8, -3, -1, -0.2, 0, 0.2, 1, 3, 8, 40]) {
            expect(studentTCdf(t, 1)).toBeCloseTo(0.5 + Math.atan(t) / Math.PI, 15);
        }
    });

    it('with 2 degrees of freedom it has an elementary antiderivative', () => {
        // F(t) = ½ + t / (2·√(2 + t²)), exact.
        for (const t of [-40, -8, -3, -1, -0.2, 0, 0.2, 1, 3, 8, 40]) {
            expect(studentTCdf(t, 2)).toBeCloseTo(0.5 + t / (2 * Math.sqrt(2 + t * t)), 15);
        }
    });

    it('the incomplete beta matches its closed-form cases', () => {
        for (const x of [0.01, 0.1, 0.35, 0.6, 0.9, 0.99]) {
            expect(incompleteBeta(1, 3, x)).toBeCloseTo(1 - (1 - x) ** 3, 14);
            expect(incompleteBeta(4, 1, x)).toBeCloseTo(x ** 4, 14);
            expect(incompleteBeta(0.5, 0.5, x))
                .toBeCloseTo((2 / Math.PI) * Math.asin(Math.sqrt(x)), 14);
        }
    });

    it('lgamma reproduces the factorials', () => {
        // Compared on the log scale: Γ(n+1) = n! grows so fast that an
        // absolute tolerance on the exponentiated value measures the size of
        // the number, not the error of the algorithm.
        let logFactorial = 0;
        for (let n = 1; n <= 20; n++) {
            logFactorial += Math.log(n);
            expect(lgamma(n + 1), `${n}!`).toBeCloseTo(logFactorial, 12);
        }
        // Γ(½) = √π
        expect(lgamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 14);
    });

    it('is symmetric around zero', () => {
        for (const df of [0.5, 1, 2, 4, 8, 30, 1000, 1e6]) {
            for (const t of [0.3, 1, 2.5, 6, 25]) {
                expect(studentTCdf(t, df) + studentTCdf(-t, df)).toBeCloseTo(1, 15);
            }
        }
    });

    it('tends to the normal as the degrees of freedom grow', () => {
        // The property is asserted, not a value: the difference from the
        // normal decays as 1/ν, so each tenfold jump in ν has to shrink it by
        // the same order.
        let previous = Infinity;
        for (const df of [100, 1e3, 1e4, 1e5]) {
            const diff = Math.abs(studentTCdf(1.96, df) - normalCdf(1.96));
            expect(diff, `df=${df}`).toBeLessThan(previous / 5);
            previous = diff;
        }
        expect(Math.abs(studentTCdf(1.96, 1e5) - normalCdf(1.96))).toBeLessThan(1e-5);

        // With few degrees of freedom the tails are heavier, so the left tail
        // holds more mass than the normal, not less.
        expect(studentTCdf(-2.5, 5)).toBeGreaterThan(normalCdf(-2.5));
    });

    it('the density integrates to the distribution', () => {
        // Simpson's rule on the density, as an independent check of the cdf.
        const integrate = (a: number, b: number, df: number, n = 4000) => {
            const h = (b - a) / n;
            let s = studentTPdf(a, df) + studentTPdf(b, df);
            for (let i = 1; i < n; i++) s += studentTPdf(a + i * h, df) * (i % 2 ? 4 : 2);
            return (s * h) / 3;
        };
        for (const df of [3, 8, 20]) {
            expect(integrate(0, 2, df)).toBeCloseTo(studentTCdf(2, df) - 0.5, 9);
        }
    });
});

describe("Student's t quantile", () => {
    it('inverts the cumulative distribution', () => {
        // Up to 1e4 degrees of freedom, the documented range of the module and
        // some four hundred times the largest tau INTERGROWTH-21st uses.
        for (const df of [0.5, 1, 3, 7.3, 25, 300, 5000, 1e4]) {
            for (const p of [1e-8, 1e-4, 0.001, 0.03, 0.25, 0.5, 0.75, 0.97, 0.999, 1 - 1e-8]) {
                const t = qt(p, df);
                expect(studentTCdf(t, df), `df=${df} p=${p}`).toBeCloseTo(p, 12);
            }
        }
    });

    it('covers the degrees of freedom INTERGROWTH-21st uses with room to spare', () => {
        // The published tau values range from about 15 to about 27.
        for (let df = 10; df <= 40; df += 0.5) {
            for (const p of [0.001, 0.03, 0.1, 0.5, 0.9, 0.97, 0.999]) {
                expect(studentTCdf(qt(p, df), df), `df=${df} p=${p}`).toBeCloseTo(p, 13);
            }
        }
    });

    it('matches the exact inverse of the Cauchy', () => {
        for (const p of [0.01, 0.1, 0.5, 0.9, 0.99]) {
            expect(qt(p, 1)).toBeCloseTo(Math.tan(Math.PI * (p - 0.5)), 10);
        }
    });

    it('matches the exact inverse for 2 degrees of freedom', () => {
        // Solving F(t) = ½ + t/(2√(2+t²)) for t gives t = 2(p−½)·√(2/(1−4(p−½)²)).
        for (const p of [0.01, 0.1, 0.5, 0.9, 0.99]) {
            const u = p - 0.5;
            expect(qt(p, 2)).toBeCloseTo(2 * u * Math.sqrt(2 / (1 - 4 * u * u)), 10);
        }
    });

    it('is monotonically increasing in p', () => {
        for (const df of [1, 5, 40]) {
            let previous = -Infinity;
            for (let p = 0.005; p < 1; p += 0.005) {
                const t = qt(p, df);
                expect(t).toBeGreaterThan(previous);
                previous = t;
            }
        }
    });
});
