import { describe, it, expect } from 'vitest';
import { interpretWho, type BandTone } from './interpretation';
import { assessGrowth, LAST_DAY_0_5, type IndicatorId } from './who';

const CHILD = 400;          // within the 0-5 range
const TEEN = LAST_DAY_0_5 + 400; // within the 5-19 range

describe('weight-for-age', () => {
    it('flags underweight below -2 and severe below -3', () => {
        expect(interpretWho('wfa', -2.1, CHILD)).toMatchObject({ label: 'Underweight', tone: 'caution' });
        expect(interpretWho('wfa', -3.1, CHILD)).toMatchObject({ label: 'Severely underweight', tone: 'alert' });
    });

    it('does NOT report a weight above +2 as "within range"', () => {
        // A weight at the 99.75th percentile cannot be reported as normal.
        const band = interpretWho('wfa', 2.81, CHILD);
        expect(band.label).not.toBe('Within range');
        expect(band.tone).not.toBe('ok');
        expect(band.label).toBe('High weight-for-age');
    });

    it('does not call it overweight, because the WHO does not classify overweight here', () => {
        const band = interpretWho('wfa', 3.5, CHILD);
        expect(band.label.toLowerCase()).not.toContain('overweight');
        expect(band.label.toLowerCase()).not.toContain('obes');
        expect(band.note).toMatch(/BMI-for-age and weight-for-height/);
    });

    it('between -2 and +2 is within range', () => {
        for (const z of [-1.99, -1, 0, 1, 1.99]) {
            expect(interpretWho('wfa', z, CHILD).tone).toBe('ok');
        }
    });
});

describe('BMI-for-age: the cut-offs change at 5 years', () => {
    it('from 0 to 5 years: +2 overweight, +3 obese', () => {
        expect(interpretWho('bfa', 1.5, CHILD).label).toBe('Possible risk of overweight');
        expect(interpretWho('bfa', 2.5, CHILD).label).toBe('Overweight');
        expect(interpretWho('bfa', 3.5, CHILD).label).toBe('Obese');
    });

    it('from 5 to 19 years: +1 overweight, +2 obesity, +3 severe obesity', () => {
        expect(interpretWho('bfa', 1.5, TEEN).label).toBe('Overweight');
        expect(interpretWho('bfa', 2.5, TEEN).label).toBe('Obesity');
        expect(interpretWho('bfa', 3.5, TEEN).label).toBe('Severe obesity');
    });

    it('the same z reads differently on each side of the switch', () => {
        // At +1.5 SD: a risk in preschoolers, already overweight in school-age children.
        expect(interpretWho('bfa', 1.5, CHILD).label).not.toBe(interpretWho('bfa', 1.5, TEEN).label);
        // At +2.5 SD: overweight versus obesity.
        expect(interpretWho('bfa', 2.5, CHILD).tone).toBe('caution');
        expect(interpretWho('bfa', 2.5, TEEN).tone).toBe('alert');
    });

    it('below the range it is wasting in preschoolers and thinness in school-age children', () => {
        expect(interpretWho('bfa', -2.5, CHILD).label).toBe('Wasted');
        expect(interpretWho('bfa', -2.5, TEEN).label).toBe('Thinness');
    });
});

describe('length/height-for-age', () => {
    it('flags stunting and severe stunting', () => {
        expect(interpretWho('lhfa', -2.5, CHILD)).toMatchObject({ label: 'Stunted', tone: 'caution' });
        expect(interpretWho('lhfa', -3.5, CHILD)).toMatchObject({ label: 'Severely stunted', tone: 'alert' });
    });

    it('a height above +2 is neither "within range" nor an alarm', () => {
        const tall = interpretWho('lhfa', 2.5, CHILD);
        expect(tall.label).toBe('Tall');
        expect(tall.tone).toBe('neutral');

        const veryTall = interpretWho('lhfa', 3.5, CHILD);
        expect(veryTall.label).toBe('Very tall');
        expect(veryTall.note).toMatch(/rarely a problem/);
    });
});

describe('weight-for-length/height', () => {
    it('always uses the 0 to 5 year cut-offs', () => {
        expect(interpretWho('wfl', 2.5, CHILD).label).toBe('Overweight');
        expect(interpretWho('wfl', 3.5, CHILD).label).toBe('Obese');
        expect(interpretWho('wfl', -2.5, CHILD).label).toBe('Wasted');
    });
});

describe('head circumference', () => {
    it('uses ±2 SD and states it as a convention, not a published cut-off', () => {
        expect(interpretWho('hcfa', -2.5, CHILD).label).toBe('Microcephaly');
        expect(interpretWho('hcfa', 2.5, CHILD).label).toBe('Macrocephaly');
        // The WHO publishes no head circumference cut-offs: ±2 SD is a clinical convention.
        expect(interpretWho('hcfa', 2.5, CHILD).note).toMatch(/published cut-offs/);
        expect(interpretWho('hcfa', 2.5, CHILD).note).toMatch(/clinical convention/);
    });

    it('escalates to alert beyond ±3', () => {
        expect(interpretWho('hcfa', 3.5, CHILD).tone).toBe('alert');
        expect(interpretWho('hcfa', -3.5, CHILD).tone).toBe('alert');
    });
});

describe('overall consistency', () => {
    const INDICATORS: IndicatorId[] = ['wfa', 'lhfa', 'bfa', 'hcfa', 'wfl'];

    it('never reports "within range" beyond ±2 SD', () => {
        for (const indicator of INDICATORS) {
            for (const ageDays of [CHILD, TEEN]) {
                for (const z of [-6, -4, -3.5, -2.5, -2.01, 2.01, 2.5, 3.5, 4, 6]) {
                    const band = interpretWho(indicator, z, ageDays);
                    expect(band.tone, `${indicator} z=${z}`).not.toBe('ok');
                    expect(band.label, `${indicator} z=${z}`).not.toBe('Within range');
                }
            }
        }
    });

    it('always reports "within range" within ±1 SD', () => {
        for (const indicator of INDICATORS) {
            for (const ageDays of [CHILD, TEEN]) {
                for (const z of [-1, -0.5, 0, 0.5, 1]) {
                    expect(interpretWho(indicator, z, ageDays).tone, `${indicator} z=${z}`).toBe('ok');
                }
            }
        }
    });

    it('severity never decreases moving away from the median', () => {
        const rank: Record<BandTone, number> = { ok: 0, neutral: 1, caution: 2, alert: 3 };
        for (const indicator of INDICATORS) {
            for (const ageDays of [CHILD, TEEN]) {
                for (const sign of [1, -1]) {
                    let prev = -1;
                    for (let m = 0; m <= 6; m += 0.25) {
                        const t = rank[interpretWho(indicator, sign * m, ageDays).tone];
                        expect(t, `${indicator} z=${sign * m}`).toBeGreaterThanOrEqual(prev);
                        prev = t;
                    }
                }
            }
        }
    });
});

describe('high weight-for-age', () => {
    // Boy aged 554 days (18 months and 6 days), 15 kg, 90 cm standing, HC 49 cm:
    // weight at the 99.75th percentile, which must not be reported as "Within range".
    const a = assessGrowth({
        sex: 'male', ageDays: 554, weightKg: 15, lenheiCm: 90,
        lenheiPosition: 'standing', headCircumferenceCm: 49,
    });

    it('the weight is above +2 SD', () => {
        const wfa = a.results.find((r) => r.indicator === 'wfa')!;
        expect(wfa.z).toBeGreaterThan(2);
        expect(wfa.percentile).toBeGreaterThan(99);
    });

    it('is not reported as within range', () => {
        const wfa = a.results.find((r) => r.indicator === 'wfa')!;
        const band = interpretWho('wfa', wfa.z, a.ageDays);
        expect(band.tone).not.toBe('ok');
        expect(band.label).toBe('High weight-for-age');
    });

    it('weight-for-height is the indicator that does classify it', () => {
        const wfl = a.results.find((r) => r.indicator === 'wfl')!;
        const band = interpretWho('wfl', wfl.z, a.ageDays);
        expect(['Overweight', 'Possible risk of overweight', 'Obese']).toContain(band.label);
    });
});

describe('the notes do not give clinical instructions', () => {
    it('none of them says what to do with the patient', () => {
        const notes = [
            interpretWho('wfa', 3.5, CHILD).note,
            interpretWho('lhfa', 3.5, CHILD).note,
            interpretWho('hcfa', 2.5, CHILD).note,
        ];
        for (const note of notes) {
            expect(note ?? '').not.toMatch(/should|rule out|monitor|refer|evaluate/i);
        }
    });
});
