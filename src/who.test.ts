import { describe, it, expect } from 'vitest';
import {
    assessGrowth,
    referenceValue,
    zScoreIn,
    adjustLenhei,
    ageInDays,
    correctedAgeDays,
    LAST_DAY_0_5,
    type IndicatorId,
    type Sex,
} from './who';
import { percentileToZ } from './normal';

import percentileFixture from './__fixtures__/who-percentiles.json';
import sdFixture from './__fixtures__/who-sd.json';

interface PercentileCase {
    indicator: IndicatorId;
    segment: string;
    sex: Sex;
    unit: 'day' | 'month' | 'cm';
    x: number;
    percentile: number;
    expected: number;
    tol: number;
}

interface SdCase extends Omit<PercentileCase, 'percentile'> {
    z: number;
}

const pCases = (percentileFixture as { cases: PercentileCase[] }).cases;
const sdCases = (sdFixture as { cases: SdCase[] }).cases;

/** Groups by table so that a failure points to the table that broke. */
function groupBy<T extends { indicator: string; segment: string; sex: string }>(cases: T[]) {
    const map = new Map<string, T[]>();
    for (const c of cases) {
        const key = `${c.indicator}/${c.segment}/${c.sex}`;
        (map.get(key) ?? map.set(key, []).get(key)!).push(c);
    }
    return [...map.entries()];
}

describe('against the percentile tables published by the WHO', () => {
    // These tables are different files from the ones that feed src/data:
    // reproducing them checks L/M/S, interpolation and Φ⁻¹ end to end.
    it(`covers ${pCases.length} published values`, () => {
        expect(pCases.length).toBeGreaterThan(6000);
    });

    it.each(groupBy(pCases))('%s', (_key, cases) => {
        let worst = 0;
        let worstCase: PercentileCase | null = null;

        for (const c of cases) {
            const got = referenceValue(c.indicator, c.sex, c.x, percentileToZ(c.percentile), c.segment);
            expect(got).not.toBeNull();
            const err = Math.abs(got! - c.expected);
            if (err > worst) { worst = err; worstCase = c; }
        }

        const tol = cases[0].tol;
        if (worst > tol) {
            throw new Error(
                `maximum error ${worst.toExponential(3)} > tolerance ${tol.toExponential(3)} ` +
                `at x=${worstCase!.x} P${worstCase!.percentile} (expected ${worstCase!.expected})`,
            );
        }
        expect(worst).toBeLessThanOrEqual(tol);
    });
});

describe('against the SD columns published by the WHO', () => {
    // Reverse direction: measurement -> z-score, including the restriction
    // beyond ±3 SD that only applies to the weight-based indicators.
    it(`covers ${sdCases.length} published values`, () => {
        expect(sdCases.length).toBeGreaterThan(3500);
    });

    it.each(groupBy(sdCases))('%s', (_key, cases) => {
        let worst = 0;
        let worstCase: SdCase | null = null;

        for (const c of cases) {
            const got = zScoreIn(c.indicator, c.segment, c.sex, c.x, c.expected);
            expect(got).not.toBeNull();
            const err = Math.abs(got! - c.z);
            if (err > worst) { worst = err; worstCase = c; }
        }

        // The tolerance comes from the rounding of the published measurement:
        // an error of `tol` in y becomes an error in z of the order of
        // tol / SD. With 3 published decimals that is comfortably below
        // 0.01 z, the precision WHO Anthro reports.
        if (worst > 0.01) {
            throw new Error(
                `maximum error ${worst.toFixed(5)} z at x=${worstCase!.x} SD${worstCase!.z} ` +
                `(measurement ${worstCase!.expected})`,
            );
        }
        expect(worst).toBeLessThanOrEqual(0.01);
    });
});

describe('table selection by age', () => {
    it('uses the 0-5 tables up to and including day 1856', () => {
        const a = assessGrowth({ sex: 'male', ageDays: LAST_DAY_0_5, weightKg: 18, lenheiCm: 110 });
        expect(a.results.find((r) => r.indicator === 'wfa')?.reference).toContain('2006');
    });

    it('switches to the 5-19 tables from day 1857, with no gap', () => {
        const a = assessGrowth({ sex: 'male', ageDays: LAST_DAY_0_5 + 1, weightKg: 18, lenheiCm: 110 });
        expect(a.results.find((r) => r.indicator === 'wfa')?.reference).toContain('2007');
        expect(a.results.find((r) => r.indicator === 'lhfa')?.reference).toContain('2007');
    });

    it('the junction is continuous: z barely moves when crossing tables', () => {
        // The residual jump is not a calculation defect: the 2006 standard and
        // the 2007 reference are different studies and do not join exactly.
        const before = assessGrowth({ sex: 'female', ageDays: LAST_DAY_0_5, weightKg: 17.5, lenheiCm: 109 });
        const after = assessGrowth({ sex: 'female', ageDays: LAST_DAY_0_5 + 1, weightKg: 17.5, lenheiCm: 109 });
        for (const ind of ['wfa', 'lhfa', 'bfa'] as const) {
            const z0 = before.results.find((r) => r.indicator === ind)!.z;
            const z1 = after.results.find((r) => r.indicator === ind)!.z;
            expect(Math.abs(z1 - z0)).toBeLessThan(0.1);
        }
    });

    it('interpolates between months in the 5-19 range', () => {
        const at61 = referenceValue('lhfa', 'male', 61, 0, '5-19')!;
        const at62 = referenceValue('lhfa', 'male', 62, 0, '5-19')!;
        const mid = referenceValue('lhfa', 'male', 61.5, 0, '5-19')!;
        expect(mid).toBeCloseTo((at61 + at62) / 2, 10);
        expect(mid).toBeGreaterThan(at61);
        expect(mid).toBeLessThan(at62);
    });

    it('does not interpolate within the 0-5 range: the day row is exact', () => {
        const d100 = referenceValue('wfa', 'male', 100, 0, '0-5')!;
        // Any fraction of a day falls on the same row.
        expect(referenceValue('wfa', 'male', 100.4, 0, '0-5')).toBe(d100);
    });
});

describe('age granularity: completed day, not completed month', () => {
    // Case compared against the calculator of the Argentine Society of
    // Paediatrics (SAP). Boy born on 2025-08-14, visit on 2026-08-27: 378 days
    // (12.42 months). Length 77 cm, weight 10 kg, head circumference 46 cm.
    //
    // The SAP truncates age to completed months and uses the WHO monthly
    // tables: it looks up month 12, that is day 365, and drops 13 days. Here
    // the actual day is used, which is what the official `anthro` package
    // does. This test pins that decision: if someone switches the lookup to
    // months, it fails.
    const measurements = { sex: 'male' as const, weightKg: 10, lenheiCm: 77, headCircumferenceCm: 46 };
    const zOf = (ageDays: number) => {
        const a = assessGrowth({ ...measurements, ageDays });
        return Object.fromEntries(a.results.map((r) => [r.indicator, Number(r.z.toFixed(2))]));
    };

    it('on day 378 it uses the row for day 378', () => {
        expect(zOf(378)).toMatchObject({ lhfa: 0.32, wfa: 0.24, bfa: 0.09, hcfa: -0.14 });
    });

    it('on day 365 it reproduces exactly what the SAP reports', () => {
        // The four values the SAP app shows for this case.
        expect(zOf(365)).toMatchObject({ lhfa: 0.53, wfa: 0.33, bfa: 0.05, hcfa: -0.05 });
    });

    it('thirteen days of age move the length z-score by more than 0.2', () => {
        expect(zOf(365).lhfa - zOf(378).lhfa).toBeGreaterThan(0.2);
    });

    it('day 365 matches month 12 of the WHO monthly tables', () => {
        // The WHO derives the monthly table at day = month x 30.4375; month 12
        // falls on day 365.25. This checks that the median length there is the
        // one the monthly table publishes (75.7488 cm), within its rounding.
        expect(referenceValue('lhfa', 'male', 365, 0)!).toBeCloseTo(75.7488, 1);
    });
});

describe('recumbent length vs. standing height', () => {
    it('adds 0.7 cm if measured standing before 24 months', () => {
        expect(adjustLenhei(700, 85, 'standing')).toEqual({ value: 85.7, adjusted: true });
    });

    it('subtracts 0.7 cm if measured lying from 24 months on', () => {
        expect(adjustLenhei(800, 90, 'lying')).toEqual({ value: 89.3, adjusted: true });
    });

    it('changes nothing if the position is the one expected for the age', () => {
        expect(adjustLenhei(700, 85, 'lying').adjusted).toBe(false);
        expect(adjustLenhei(800, 90, 'standing').adjusted).toBe(false);
    });

    it('the adjustment carries over to BMI and weight-for-length', () => {
        const base = { sex: 'male' as const, ageDays: 700, weightKg: 11, lenheiCm: 85 };
        const standing = assessGrowth({ ...base, lenheiPosition: 'standing' });
        const lying = assessGrowth({ ...base, lenheiPosition: 'lying' });
        expect(standing.adjustedLenheiCm).toBe(85.7);
        expect(lying.adjustedLenheiCm).toBe(85);
        // Converting "standing" to length makes it longer: with the same
        // weight, both BMI and weight-for-length go down.
        expect(standing.bmi).toBeLessThan(lying.bmi!);
        expect(standing.results.find((r) => r.indicator === 'wfl')!.z)
            .toBeLessThan(lying.results.find((r) => r.indicator === 'wfl')!.z);
    });

    it('`measured` reports the value assessed, not the one entered', () => {
        // This is what gets plotted: if it showed the raw value, the point
        // would fall off the curve that assessed it.
        const a = assessGrowth({
            sex: 'male', ageDays: 700, weightKg: 11, lenheiCm: 85, lenheiPosition: 'standing',
        });
        expect(a.adjustedLenheiCm).toBe(85.7);
        expect(a.results.find((r) => r.indicator === 'lhfa')!.measured).toBe(85.7);
        expect(a.results.find((r) => r.indicator === 'wfa')!.measured).toBe(11);
        expect(a.results.find((r) => r.indicator === 'bfa')!.measured).toBeCloseTo(a.bmi!, 12);
    });

    it('chooses weight-for-length before 24 months and weight-for-height from then on', () => {
        const young = assessGrowth({ sex: 'male', ageDays: 730, weightKg: 11, lenheiCm: 86 });
        const older = assessGrowth({ sex: 'male', ageDays: 731, weightKg: 11, lenheiCm: 86 });
        // Same measurement, different table: the z-scores differ, but slightly.
        const zy = young.results.find((r) => r.indicator === 'wfl')!.z;
        const zo = older.results.find((r) => r.indicator === 'wfl')!.z;
        expect(zy).not.toBe(zo);
        expect(Math.abs(zy - zo)).toBeLessThan(0.3);
    });
});

describe('limits of each indicator', () => {
    it('gives no weight-for-age after 10 years', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 4000, weightKg: 35, lenheiCm: 140 });
        expect(a.results.some((r) => r.indicator === 'wfa')).toBe(false);
        expect(a.unavailable.find((u) => u.indicator === 'wfa')?.reason).toMatch(/10 years/);
    });

    it('gives no head circumference after 5 years', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 2000, headCircumferenceCm: 51 });
        expect(a.unavailable.find((u) => u.indicator === 'hcfa')?.reason).toMatch(/5 years/);
    });

    it('gives no weight-for-height after 5 years', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 2000, weightKg: 20, lenheiCm: 115 });
        expect(a.unavailable.find((u) => u.indicator === 'wfl')?.reason).toMatch(/5 years/);
    });

    it('age decides for weight-for-height even if the height fits the table', () => {
        // Regression: the generic engine routed weight-for-height by
        // centimetres only. A child aged 5 and a half with 115 cm fits the 65
        // to 120 cm table, and got a z-score from a table the WHO only
        // publishes up to 5 years. Age has to cut off before the axis is checked.
        const a = assessGrowth({ sex: 'male', ageDays: 2000, weightKg: 20, lenheiCm: 115 });
        expect(a.results.some((r) => r.indicator === 'wfl')).toBe(false);
        expect(a.unavailable.some((u) => u.indicator === 'wfl')).toBe(true);
    });

    it('says so when the length falls outside the weight-for-length table', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 300, weightKg: 8, lenheiCm: 44 });
        expect(a.unavailable.find((u) => u.indicator === 'wfl')?.reason).toMatch(/45 to 110/);
    });

    it('returns nothing above 19 years', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 7000, weightKg: 70, lenheiCm: 175 });
        expect(a.results).toHaveLength(0);
    });

    it('lists the missing indicators instead of leaving them out', () => {
        const a = assessGrowth({ sex: 'female', ageDays: 400 });
        expect(a.results).toHaveLength(0);
        expect(a.unavailable.map((u) => u.indicator).sort())
            .toEqual(['bfa', 'hcfa', 'lhfa', 'wfa', 'wfl']);
    });
});

describe('flagging of implausible values', () => {
    it('flags a weight-for-age below -6 SD', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 365, weightKg: 3.5 });
        const wfa = a.results.find((r) => r.indicator === 'wfa')!;
        expect(wfa.z).toBeLessThan(-6);
        expect(wfa.flagged).toBe(true);
    });

    it('does not flag an extreme but plausible value', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 365, weightKg: 7 });
        const wfa = a.results.find((r) => r.indicator === 'wfa')!;
        expect(wfa.flagged).toBe(false);
    });
});

describe('percentile and z-score', () => {
    it('the table median gives z = 0 and the 50th percentile', () => {
        const median = referenceValue('wfa', 'male', 365, 0)!;
        const a = assessGrowth({ sex: 'male', ageDays: 365, weightKg: median });
        const wfa = a.results.find((r) => r.indicator === 'wfa')!;
        expect(wfa.z).toBeCloseTo(0, 12);
        expect(wfa.percentile).toBeCloseTo(50, 10);
        expect(wfa.median).toBeCloseTo(median, 12);
    });

    it('rounds z to 2 decimals like WHO Anthro, keeping the exact value', () => {
        const a = assessGrowth({ sex: 'male', ageDays: 365, weightKg: 9.3 });
        const wfa = a.results.find((r) => r.indicator === 'wfa')!;
        expect(wfa.zRounded).toBe(Math.round(wfa.z * 100) / 100);
        expect(wfa.zRounded).not.toBe(wfa.z);
    });

    it('the percentile moves monotonically with the measurement', () => {
        let prev = -Infinity;
        for (let w = 6; w <= 14; w += 0.5) {
            const p = assessGrowth({ sex: 'male', ageDays: 365, weightKg: w })
                .results.find((r) => r.indicator === 'wfa')!.percentile;
            expect(p).toBeGreaterThan(prev);
            prev = p;
        }
    });
});

describe('age', () => {
    it('counts completed days between dates', () => {
        expect(ageInDays(new Date(2024, 0, 1), new Date(2024, 0, 1))).toBe(0);
        expect(ageInDays(new Date(2024, 0, 1), new Date(2024, 1, 1))).toBe(31);
        // 2024 is a leap year.
        expect(ageInDays(new Date(2024, 0, 1), new Date(2025, 0, 1))).toBe(366);
    });

    it('is not shifted by daylight saving time', () => {
        // The calculation must be immune to it wherever it applies.
        expect(ageInDays(new Date(2024, 2, 15), new Date(2024, 10, 15))).toBe(245);
    });

    it('corrects age for prematurity up to 40 weeks', () => {
        expect(correctedAgeDays(100, 32)).toBe(100 - 56);
        expect(correctedAgeDays(100, 34, 3)).toBe(100 - (280 - 241));
        expect(correctedAgeDays(100, 40)).toBe(100);
        expect(correctedAgeDays(100, 41)).toBe(100);
        expect(correctedAgeDays(10, 28)).toBe(0);
    });

    it('the correction changes the percentile of a preterm infant', () => {
        const chrono = assessGrowth({ sex: 'male', ageDays: 120, weightKg: 4.2 });
        const corrected = assessGrowth({ sex: 'male', ageDays: correctedAgeDays(120, 30), weightKg: 4.2 });
        const zc = chrono.results.find((r) => r.indicator === 'wfa')!.z;
        const zk = corrected.results.find((r) => r.indicator === 'wfa')!.z;
        expect(zk).toBeGreaterThan(zc);
    });
});

describe('invalid data', () => {
    const reasons = (input: Parameters<typeof assessGrowth>[0]) => {
        const a = assessGrowth(input);
        return Object.fromEntries(a.unavailable.map((u) => [u.indicator, u.reason]));
    };

    it('rejects a sex other than male or female with a clear message', () => {
        expect(() => assessGrowth({ sex: 'man' as Sex, ageDays: 100, weightKg: 6 })).toThrow(/male.*female/);
        expect(() => referenceValue('wfa', 'x' as Sex, 100, 0)).toThrow(/male.*female/);
    });

    it('does not compute with negative, zero or non-numeric measurements', () => {
        for (const weightKg of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
            const a = assessGrowth({ sex: 'male', ageDays: 100, weightKg });
            expect(a.results, `weight ${weightKg}`).toHaveLength(0);
            expect(reasons({ sex: 'male', ageDays: 100, weightKg }).wfa).toMatch(/greater than zero/);
        }
    });

    it('an invalid length also invalidates BMI and weight-for-length', () => {
        const r = reasons({ sex: 'male', ageDays: 100, weightKg: 6, lenheiCm: 0 });
        expect(r.lhfa).toMatch(/height must be/);
        expect(r.bfa).toMatch(/BMI needs/);
        expect(r.wfl).toMatch(/height must be/);
    });

    it('reports an invalid age when it is negative or not a number', () => {
        for (const ageDays of [-5, Number.NaN]) {
            const a = assessGrowth({ sex: 'female', ageDays, weightKg: 3 });
            expect(a.results).toHaveLength(0);
            expect(reasons({ sex: 'female', ageDays, weightKg: 3 }).wfa).toMatch(/Age must be/);
        }
    });

    it('zScoreIn returns null for an invalid measurement', () => {
        expect(zScoreIn('wfa', '0-5', 'male', 100, -2)).toBeNull();
        expect(zScoreIn('wfa', '0-5', 'male', 100, 6)).not.toBeNull();
    });
});
