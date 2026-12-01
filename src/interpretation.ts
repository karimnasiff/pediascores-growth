/**
 * Reading of the z-score with the WHO cut-off points.
 *
 * The cut-offs change with age: from 0 to 5 years BMI is read as +1 possible
 * risk of overweight, +2 overweight and +3 obesity; from 5 to 19 years, +1
 * overweight, +2 obesity and +3 severe obesity.
 *
 * And there is something the WHO does not classify: overweight by
 * weight-for-age. A child can be heavy because they are big. Reporting a
 * weight at the 99th percentile as "within range" is wrong, but so is calling
 * it overweight.
 */

import { LAST_DAY_0_5, type IndicatorId } from './who';
import { percentileToZ } from './normal';

/**
 * `neutral` is the case that is usually missing: the measurement falls beyond
 * ±2 SD but the WHO defines no category there. It is neither "normal" nor an
 * alarm.
 */
export type BandTone = 'ok' | 'neutral' | 'caution' | 'alert';

export interface Band {
    label: string;
    tone: BandTone;
    /** Clarification from the source, when there is one. */
    note?: string;
}

const IN_RANGE: Band = { label: 'Within range', tone: 'ok' };

const NOTE_WFA_HIGH =
    'Weight-for-age does not classify overweight: a high weight can reflect a large body size ' +
    'rather than excess fat. The indicators that classify it are BMI-for-age and ' +
    'weight-for-height.';

const NOTE_TALL =
    'According to the WHO, very tall stature (above +3 SD) is rarely a problem in itself.';

const NOTE_HC =
    'There are no published cut-offs for head circumference. ±2 SD is used by clinical convention.';

/** Weight-for-age cut-offs. */
function weightForAge(z: number): Band {
    if (z < -3) return { label: 'Severely underweight', tone: 'alert' };
    if (z < -2) return { label: 'Underweight', tone: 'caution' };
    if (z > 2) return { label: 'High weight-for-age', tone: 'neutral', note: NOTE_WFA_HIGH };
    return IN_RANGE;
}

/** Head circumference cut-offs: ±2 SD by convention, not by publication. */
function headCircumference(z: number): Band {
    if (z < -3) return { label: 'Microcephaly', tone: 'alert', note: NOTE_HC };
    if (z < -2) return { label: 'Microcephaly', tone: 'caution', note: NOTE_HC };
    if (z > 3) return { label: 'Macrocephaly', tone: 'alert', note: NOTE_HC };
    if (z > 2) return { label: 'Macrocephaly', tone: 'caution', note: NOTE_HC };
    return IN_RANGE;
}

/** Wasting and overweight from 0 to 5 years, according to the WHO. */
function wastingWho(z: number): Band {
    if (z < -3) return { label: 'Severely wasted', tone: 'alert' };
    if (z < -2) return { label: 'Wasted', tone: 'caution' };
    if (z > 3) return { label: 'Obese', tone: 'alert' };
    if (z > 2) return { label: 'Overweight', tone: 'caution' };
    if (z > 1) return { label: 'Possible risk of overweight', tone: 'caution' };
    return IN_RANGE;
}

// ─────────────────────────────────────────────────────────────────── WHO

/**
 * WHO cut-offs.
 * Source: WHO Training Course on Child Growth Assessment, module C; and the
 * WHO AnthroPlus manual for the 5 to 19 year range.
 */
export function interpretWho(indicator: IndicatorId, z: number, ageDays: number): Band {
    switch (indicator) {
        case 'wfa':
            return weightForAge(z);

        case 'lhfa':
            if (z < -3) return { label: 'Severely stunted', tone: 'alert' };
            if (z < -2) return { label: 'Stunted', tone: 'caution' };
            if (z > 3) return { label: 'Very tall', tone: 'neutral', note: NOTE_TALL };
            if (z > 2) return { label: 'Tall', tone: 'neutral' };
            return IN_RANGE;

        case 'hcfa':
            return headCircumference(z);

        case 'bfa':
            // The cut-offs change at 5 years: the adolescent ones join the adult
            // BMI of 25 and 30 at 19 years.
            if (ageDays > LAST_DAY_0_5) {
                if (z < -3) return { label: 'Severe thinness', tone: 'alert' };
                if (z < -2) return { label: 'Thinness', tone: 'caution' };
                if (z > 3) return { label: 'Severe obesity', tone: 'alert' };
                if (z > 2) return { label: 'Obesity', tone: 'alert' };
                if (z > 1) return { label: 'Overweight', tone: 'caution' };
                return IN_RANGE;
            }
            return wastingWho(z);

        case 'wfl':
            return wastingWho(z);
    }
}
