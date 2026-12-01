import { describe, it, expect } from 'vitest';
import {
    newbornSize,
    newbornSizeValue,
    pretermGrowth,
    pretermGrowthValue,
    IG_PNG_LAST_WEEK,
    type IntergrowthIndicator,
} from './intergrowth';
import { interpretNewbornSize } from './interpretation';
import { percentileToZ } from './normal';
import { skewTCdf, skewTQuantile } from './skew-t';
import type { Sex } from './who';

import fixture from './__fixtures__/intergrowth.json';
import nbs from './data/intergrowth-nbs.json';

/**
 * The published percentile and z-score tables are a source independent of the
 * coefficients, and the calculation is checked against them: 22,792 values.
 *
 * The tables were published rounded: weight to two decimals, length and head
 * circumference to one. A computed value "matches" if it falls within half
 * the rounding step, which is the most a printed table can claim.
 */

type Kind = 'zscores' | 'percentiles';
interface Published { decimals: number; rows: number[][] }
type Fixture = Record<string, Record<string, Record<Sex, Record<Kind, Published>>>>;

const TABLES = fixture as unknown as Fixture;

const ZS = [-3, -2, -1, 0, 1, 2, 3];
const CENTILES = [3, 5, 10, 50, 90, 95, 97];
const SEXES: Sex[] = ['male', 'female'];

const targetZ = (kind: Kind): number[] => (kind === 'zscores' ? ZS : CENTILES.map(percentileToZ));

/**
 * Computed value for a point of a table. Size at birth is indexed by day of
 * gestation; follow-up by postmenstrual week or by cm.
 */
function computed(set: string, indicator: string, sex: Sex, x: number, z: number): number | null {
    return set === 'nbs'
        ? newbornSizeValue(indicator as 'wfa' | 'lhfa' | 'hcfa', sex, x, z)
        : pretermGrowthValue(indicator as IntergrowthIndicator, sex, x, z);
}

interface Comparison { where: string; ratio: number }

function compareAll(kind: Kind): Comparison[] {
    const out: Comparison[] = [];
    for (const set of Object.keys(TABLES)) {
        for (const indicator of Object.keys(TABLES[set])) {
            for (const sex of SEXES) {
                const { decimals, rows } = TABLES[set][indicator][sex][kind];
                const half = 0.5 * 10 ** -decimals;
                const zs = targetZ(kind);
                for (const [x, ...published] of rows) {
                    for (let i = 0; i < zs.length; i++) {
                        const value = computed(set, indicator, sex, x, zs[i]);
                        expect(value, `${set}/${indicator}/${sex} at ${x}`).not.toBeNull();
                        out.push({
                            where: `${set}/${indicator}/${sex}/${kind} x=${x} col=${i}`,
                            ratio: Math.abs(value! - published[i]) / half,
                        });
                    }
                }
            }
        }
    }
    return out;
}

describe('against the published INTERGROWTH-21st tables', () => {
    const byZ = compareAll('zscores');
    const byCentile = compareAll('percentiles');

    it('compares all 22,792 published cells', () => {
        expect(byZ.length + byCentile.length).toBe(22792);
    });

    it('reproduces the z-score tables within their rounding', () => {
        const outside = byZ.filter((c) => c.ratio > 1);
        const worst = byZ.reduce((a, b) => (b.ratio > a.ratio ? b : a));
        expect(outside.length / byZ.length, 'share outside the rounding').toBeLessThan(0.01);
        expect(worst.ratio, `worst case at ${worst.where}`).toBeLessThan(1.5);
    });

    it('reproduces the percentile tables except where they contradict themselves', () => {
        // Between 33 and 38 weeks the birth weight percentile table is rounded
        // differently from the z-score table.
        const outside = byCentile.filter((c) => c.ratio > 1);
        expect(outside.length / byCentile.length).toBeLessThan(0.03);

        const rest = byCentile.filter((c) => !c.where.startsWith('nbs/wfa'));
        const worstRest = rest.reduce((a, b) => (b.ratio > a.ratio ? b : a));
        expect(worstRest.ratio, `worst case at ${worstRest.where}`).toBeLessThan(1.5);
    });

    it('where the two published tables contradict each other, the calculation matches the z-score table', () => {
        // The 50th percentile and z-score 0 are the same quantity, the median.
        // In 20 cells the distributed tables give different numbers.
        let contradictions = 0;
        for (const set of Object.keys(TABLES)) {
            for (const indicator of Object.keys(TABLES[set])) {
                for (const sex of SEXES) {
                    const z = TABLES[set][indicator][sex].zscores.rows;
                    const p = TABLES[set][indicator][sex].percentiles.rows;
                    for (let i = 0; i < z.length; i++) {
                        if (z[i][4] === p[i][4]) continue;
                        contradictions++;
                        const median = computed(set, indicator, sex, z[i][0], 0)!;
                        expect(Math.abs(median - z[i][4])).toBeLessThan(Math.abs(median - p[i][4]));
                    }
                }
            }
        }
        expect(contradictions).toBe(20);
    });
});

describe('skew t type 3', () => {
    it('with ν = 1 it is symmetric around μ', () => {
        for (const q of [-2, -0.5, 0, 0.5, 2]) {
            expect(skewTCdf(3 + q, 3, 1, 1, 8) + skewTCdf(3 - q, 3, 1, 1, 8)).toBeCloseTo(1, 12);
        }
    });

    it('the distribution and the quantile are inverses', () => {
        for (const p of [1e-4, 0.03, 0.1, 0.5, 0.9, 0.97, 0.999]) {
            for (const nu of [0.85, 1, 1.3]) {
                const q = skewTQuantile(p, 3.2, 0.45, nu, 17);
                expect(skewTCdf(q, 3.2, 0.45, nu, 17), `p=${p} ν=${nu}`).toBeCloseTo(p, 12);
            }
        }
    });

    it('the z-score of the median is zero even though the distribution is skewed', () => {
        // At exactly 40 weeks (day 280), row 280 − 231 = 49 of the table.
        const p = (nbs as unknown as { indicators: Record<string, Record<Sex, Record<string, number[]>>> })
            .indicators.wfa.male;
        const k = 280 - 231;
        const median = newbornSizeValue('wfa', 'male', 280, 0)!;
        expect(median).not.toBeCloseTo(p.mu[k], 4);
        expect(skewTCdf(median, p.mu[k], p.sigma[k], p.nu[k], p.tau[k])).toBeCloseTo(0.5, 12);
    });
});

describe('size at birth', () => {
    const born = (gestWeeks: number, gestDays: number, weightKg = 3.5) =>
        newbornSize({
            sex: 'male',
            gestationalAgeDays: gestWeeks * 7 + gestDays,
            weightKg, lengthCm: 50, headCircumferenceCm: 35,
        });

    it('switches publication at 33 weeks', () => {
        expect(born(32, 6).results[0].standard).toBe('very-preterm');
        expect(born(33, 0).results[0].standard).toBe('newborn');
    });

    it('weight and length join without a step at 33 weeks', () => {
        for (const indicator of ['wfa', 'lhfa'] as const) {
            for (const sex of SEXES) {
                const before = newbornSizeValue(indicator, sex, 230, 0)!;
                const after = newbornSizeValue(indicator, sex, 231, 0)!;
                expect(Math.abs(after - before) / before, `${indicator}/${sex}`).toBeLessThan(0.02);
                expect(after).toBeGreaterThan(before);
            }
        }
    });

    it('head circumference has a step at 33 weeks, as in the published tables', () => {
        // It is the seam between the very preterm charts (2016) and the newborn
        // standard (2014): the median jumps by about 0.7 cm.
        const published = TABLES.nbs.hcfa.male.zscores.rows;
        const medianAt = (day: number) => published.find((r) => r[0] === day)![4];
        expect(medianAt(231) - medianAt(230)).toBeCloseTo(0.7, 6);
        expect(newbornSizeValue('hcfa', 'male', 230, 0)!).toBeCloseTo(medianAt(230), 1);
        expect(newbornSizeValue('hcfa', 'male', 231, 0)!).toBeCloseTo(medianAt(231), 1);
    });

    it('covers 24+0 to 42+6 weeks, endpoints included', () => {
        expect(born(23, 6).results).toHaveLength(0);
        expect(born(43, 0).results).toHaveLength(0);
        expect(born(24, 0).results).toHaveLength(3);
        expect(born(42, 6).results).toHaveLength(3);
    });

    it('classifies small, appropriate and large for gestational age with the 10th and 90th percentiles', () => {
        const at40 = (weightKg: number) => interpretNewbornSize('wfa', born(40, 0, weightKg).results[0].z).label;
        const p10 = newbornSizeValue('wfa', 'male', 280, percentileToZ(10))!;
        const p90 = newbornSizeValue('wfa', 'male', 280, percentileToZ(90))!;
        expect(at40(p10 - 0.05)).toMatch(/Small for gestational age/);
        expect(at40((p10 + p90) / 2)).toBe('Appropriate for gestational age');
        expect(at40(p90 + 0.05)).toMatch(/Large for gestational age/);

        // Between −2 SD and the 10th percentile it is already small for gestational age.
        const zMinus2 = newbornSizeValue('wfa', 'male', 280, -2)!;
        expect(zMinus2).toBeLessThan(p10);
        expect(at40((zMinus2 + p10) / 2)).toMatch(/Small for gestational age/);
    });

    it('reports a measurement that is not given as missing', () => {
        const a = newbornSize({ sex: 'female', gestationalAgeDays: 280, weightKg: 3.2 });
        expect(a.results.map((r) => r.indicator)).toEqual(['wfa']);
        expect(a.unavailable.map((u) => u.indicator)).toEqual(['lhfa', 'hcfa']);
    });
});

describe('preterm postnatal growth', () => {
    const follow = (gestWeeks: number, ageDays: number, lengthCm = 45) =>
        pretermGrowth({
            sex: 'female',
            gestationalAgeAtBirthDays: gestWeeks * 7,
            ageDays,
            weightKg: 2.5, lengthCm, headCircumferenceCm: 32,
        });

    it('the axis is postmenstrual age, not postnatal age', () => {
        // 30 weeks at birth plus 4 of life make 34, the same as 32 plus 2.
        const a = follow(30, 28);
        const b = follow(32, 14);
        expect(a.postmenstrualWeeks).toBeCloseTo(34, 9);
        expect(a.results[0].z).toBeCloseTo(b.results[0].z, 12);
    });

    it('covers 27 to 64 weeks of postmenstrual age, endpoints included', () => {
        const hasWeight = (a: ReturnType<typeof follow>) => a.results.some((r) => r.indicator === 'wfa');
        expect(hasWeight(follow(27, 0))).toBe(true);
        expect(hasWeight(follow(26, 6))).toBe(false);
        expect(hasWeight(follow(30, (IG_PNG_LAST_WEEK - 30) * 7))).toBe(true);
        expect(hasWeight(follow(30, (IG_PNG_LAST_WEEK - 30) * 7 + 1))).toBe(false);
    });

    it('weight-for-length is indexed by centimetres, from 35 to 65', () => {
        const wfl = (cm: number) => follow(30, 28, cm).results.find((r) => r.indicator === 'wfl');
        expect(wfl(45)?.x).toBe(45);
        expect(wfl(34.9)).toBeUndefined();
        expect(wfl(65)).toBeDefined();
    });

    it('the medians increase over the whole range', () => {
        for (const indicator of ['wfa', 'lhfa', 'hcfa'] as const) {
            let previous = -Infinity;
            for (let w = 27; w <= 64; w += 0.5) {
                const m = pretermGrowthValue(indicator, 'male', w, 0)!;
                expect(m, `${indicator} at ${w} weeks`).toBeGreaterThan(previous);
                previous = m;
            }
        }
    });
});

describe('invalid data', () => {
    it('rejects a sex other than male or female with a clear message', () => {
        expect(() => newbornSize({ sex: 'x' as Sex, gestationalAgeDays: 280, weightKg: 3 })).toThrow(/male.*female/);
        expect(() => pretermGrowth({ sex: 'x' as Sex, gestationalAgeAtBirthDays: 210, ageDays: 10, weightKg: 1.5 }))
            .toThrow(/male.*female/);
        expect(() => newbornSizeValue('wfa', 'x' as Sex, 280, 0)).toThrow(/male.*female/);
    });

    it('does not compute with negative, zero or non-numeric measurements', () => {
        for (const weightKg of [0, -1, Number.NaN]) {
            const a = newbornSize({ sex: 'male', gestationalAgeDays: 280, weightKg });
            expect(a.results, `weight ${weightKg}`).toHaveLength(0);
            expect(a.unavailable[0].reason).toMatch(/greater than zero/);
        }
    });

    it('reports an invalid gestational age when it is not a number', () => {
        const a = newbornSize({ sex: 'female', gestationalAgeDays: Number.NaN, weightKg: 3 });
        expect(a.results).toHaveLength(0);
        expect(a.unavailable[0].reason).toMatch(/Gestational age must be/);
    });

    it('postnatal growth does not apply to infants born at term', () => {
        const a = pretermGrowth({ sex: 'male', gestationalAgeAtBirthDays: 37 * 7, ageDays: 10, weightKg: 3.5 });
        expect(a.results).toHaveLength(0);
        expect(a.unavailable[0].reason).toMatch(/before 37 weeks/);

        const b = pretermGrowth({ sex: 'male', gestationalAgeAtBirthDays: 36 * 7 + 6, ageDays: 10, weightKg: 2.8 });
        expect(b.results.map((r) => r.indicator)).toEqual(['wfa']);
    });

    it('does not compute with a negative postnatal age', () => {
        const a = pretermGrowth({ sex: 'female', gestationalAgeAtBirthDays: 210, ageDays: -30, weightKg: 1 });
        expect(a.results).toHaveLength(0);
        expect(a.unavailable[0].reason).toMatch(/Age must be/);
    });
});
