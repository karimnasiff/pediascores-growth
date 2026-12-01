import { describe, it, expect } from 'vitest';
import { normalCdf, normalQuantile, percentileToZ, zToPercentile, erf, erfc } from './normal';

/**
 * Reference values of Φ(z). Those with a "round" argument are published
 * values; those with a long argument are quantile-probability pairs that are
 * exact by construction (Φ(Φ⁻¹(p)) = p). All those with |z| >= 1 are also
 * checked below against a continued fraction, an algorithm completely
 * different from the Cephes rational approximation the implementation uses.
 */
const PHI: Array<[number, number]> = [
    [-6, 9.865876450376946e-10],
    [-5, 2.866515718791939e-7],
    [-4, 3.167124183311992e-5],
    [-3.090232306167813, 1.0e-3],
    [-3, 1.3498980316300946e-3],
    [-2.5758293035489004, 5.0e-3],
    [-2, 2.2750131948179207e-2],
    [-1.959963984540054, 2.5e-2],
    [-1.8807936081512509, 3.0e-2],
    [-1, 1.5865525393145705e-1],
    [-0.5, 3.085375387259869e-1],
    [0, 0.5],
    [0.5, 6.914624612740131e-1],
    [1, 8.413447460685429e-1],
    [1.2815515655446004, 9.0e-1],
    [1.6448536269514722, 9.5e-1],
    [2, 9.772498680518208e-1],
    [3, 9.986501019683699e-1],
    [4, 9.999683287581669e-1],
    [5, 9.999997133484281e-1],
];

/**
 * erfc by continued fraction (modified Lentz). It converges well for x >~ 1
 * and shares nothing with the Cephes rational approximation, so it serves as
 * an independent check in the tails, which is where it matters.
 */
function erfcByContinuedFraction(x: number): number {
    const tiny = 1e-300;
    let f = tiny;
    let C = f;
    let D = 0;
    for (let n = 1; n <= 400; n++) {
        const a = n === 1 ? 1 : (n - 1) / 2;
        D = x + a * D;
        if (D === 0) D = tiny;
        C = x + a / C;
        if (C === 0) C = tiny;
        D = 1 / D;
        const delta = C * D;
        f *= delta;
        if (Math.abs(delta - 1) < 1e-17) break;
    }
    return (Math.exp(-x * x) / Math.sqrt(Math.PI)) * f;
}

const SQRT1_2 = 0.7071067811865475244008444;
const phiByContinuedFraction = (z: number) =>
    z < 0 ? 0.5 * erfcByContinuedFraction(-z * SQRT1_2) : 1 - 0.5 * erfcByContinuedFraction(z * SQRT1_2);

describe('Φ: standard normal distribution function', () => {
    it.each(PHI)('Φ(%s) with relative error < 1e-13', (z, expected) => {
        const got = normalCdf(z);
        expect(Math.abs(got - expected) / expected).toBeLessThan(1e-13);
    });

    it('keeps relative precision in the left tail, where a 1e-8 approximation would lose it', () => {
        // A&S 26.2.17 has an absolute error of ~7.5e-8: at z=-6 that is 76 times the true value.
        expect(normalCdf(-6)).toBeGreaterThan(9.8e-10);
        expect(normalCdf(-6)).toBeLessThan(9.9e-10);
    });

    it('matches an independent continued fraction over the whole tail', () => {
        for (let z = -6; z <= -1; z += 0.017) {
            const mine = normalCdf(z);
            const witness = phiByContinuedFraction(z);
            expect(Math.abs(mine - witness) / witness).toBeLessThan(1e-13);
        }
    });

    it('is symmetric', () => {
        for (const z of [0.3, 1, 1.96, 2.5, 3.7, 5.2]) {
            expect(normalCdf(-z)).toBeCloseTo(1 - normalCdf(z), 15);
        }
    });

    it('erf and erfc are complementary', () => {
        for (const x of [0, 0.2, 0.9, 1, 1.5, 3, 5]) {
            expect(erf(x) + erfc(x)).toBeCloseTo(1, 14);
        }
    });
});

describe('Φ⁻¹: normal quantile', () => {
    it.each([
        [0.5, 0],
        [0.9, 1.2815515655446004],
        [0.95, 1.6448536269514722],
        [0.975, 1.959963984540054],
        [0.03, -1.8807936081512509],
        [0.001, -3.090232306167813],
        [0.999, 3.090232306167813],
    ])('Φ⁻¹(%s)', (p, expected) => {
        expect(normalQuantile(p)).toBeCloseTo(expected, 12);
    });

    it('inverts Φ over the whole useful range', () => {
        // Above z≈4 the round trip loses precision in the double, not in the
        // algorithm: Φ(4.5) is 3e-6 away from 1, and near 1 the double has no
        // digits left to give back. The right tail is covered by symmetry in
        // the test above.
        for (let z = -6; z <= 4; z += 0.013) {
            expect(normalQuantile(normalCdf(z))).toBeCloseTo(z, 9);
        }
    });

    it('percentileToZ and zToPercentile are inverses', () => {
        for (const p of [0.1, 1, 3, 15, 50, 85, 97, 99, 99.9]) {
            expect(zToPercentile(percentileToZ(p))).toBeCloseTo(p, 11);
        }
    });

    it('handles the extremes without breaking', () => {
        expect(normalQuantile(0)).toBe(-Infinity);
        expect(normalQuantile(1)).toBe(Infinity);
        expect(Number.isNaN(normalQuantile(1.5))).toBe(true);
    });
});
