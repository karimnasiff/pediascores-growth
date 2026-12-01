/**
 * Reading of the z-score with the cut-off points of each standard.
 *
 * WHO: the cut-offs change with age. From 0 to 5 years BMI is read as +1
 * possible risk of overweight, +2 overweight and +3 obesity; from 5 to 19
 * years, +1 overweight, +2 obesity and +3 severe obesity. And there is
 * something the WHO does not classify: overweight by weight-for-age. A child
 * can be heavy because they are big; reporting a weight at the 99th percentile
 * as "within range" is wrong, but so is calling it overweight.
 *
 * INTERGROWTH-21st: birth weight is read with the 10th and 90th percentiles
 * (small and large for gestational age), not with ±2 SD.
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

// ──────────────────────────────────────────── INTERGROWTH-21st

const Z_P3 = percentileToZ(3);
const Z_P10 = percentileToZ(10);
const Z_P90 = percentileToZ(90);
const Z_P97 = percentileToZ(97);

const NOTE_SGA =
    'Small for gestational age is a birth weight below the 10th percentile, the limit the ' +
    'standard uses.';

const NOTE_LGA =
    'Large for gestational age is a birth weight above the 90th percentile, the limit the ' +
    'standard uses.';

const NOTE_BIRTH_LENGTH =
    'Birth length and head circumference are read together with weight: if all three are ' +
    'equally low, the restriction is symmetric; if only weight is low, it is asymmetric.';

/**
 * Reading of size at birth (INTERGROWTH-21st). For weight, the cut-offs are the
 * 10th and 90th percentiles (small and large for gestational age), not ±2 SD.
 */
export function interpretNewbornSize(indicator: 'wfa' | 'lhfa' | 'hcfa', z: number): Band {
    switch (indicator) {
        case 'wfa':
            if (z < Z_P3) return { label: 'Small for gestational age, severe', tone: 'alert', note: NOTE_SGA };
            if (z < Z_P10) return { label: 'Small for gestational age', tone: 'caution', note: NOTE_SGA };
            if (z > Z_P97) return { label: 'Large for gestational age, marked', tone: 'alert', note: NOTE_LGA };
            if (z > Z_P90) return { label: 'Large for gestational age', tone: 'caution', note: NOTE_LGA };
            return { label: 'Appropriate for gestational age', tone: 'ok' };

        case 'lhfa':
            if (z < -3) return { label: 'Very short length for gestational age', tone: 'alert', note: NOTE_BIRTH_LENGTH };
            if (z < -2) return { label: 'Short length for gestational age', tone: 'caution', note: NOTE_BIRTH_LENGTH };
            if (z > 2) return { label: 'Long length for gestational age', tone: 'neutral' };
            return IN_RANGE;

        case 'hcfa':
            return headCircumference(z);
    }
}

const NOTE_PRETERM_TRAJECTORY =
    'In preterm infants the trajectory matters more than a single value: what guides the reading ' +
    'is whether the infant keeps their channel between visits. These charts are used up to 64 ' +
    'weeks of postmenstrual age; from then on the WHO charts by corrected age apply.';

/**
 * Reading of preterm postnatal growth (INTERGROWTH-21st). Uses ±2 SD but avoids
 * the undernutrition labels, which were designed for another population.
 */
export function interpretPretermGrowth(indicator: 'wfa' | 'lhfa' | 'hcfa' | 'wfl', z: number): Band {
    if (indicator === 'hcfa') return headCircumference(z);

    const what = indicator === 'lhfa' ? 'Length' : 'Weight';
    if (z < -3) return { label: `${what} well below expected`, tone: 'alert', note: NOTE_PRETERM_TRAJECTORY };
    if (z < -2) return { label: `${what} below expected`, tone: 'caution', note: NOTE_PRETERM_TRAJECTORY };
    if (z > 3) return { label: `${what} well above expected`, tone: 'caution', note: NOTE_PRETERM_TRAJECTORY };
    if (z > 2) return { label: `${what} above expected`, tone: 'neutral', note: NOTE_PRETERM_TRAJECTORY };
    return IN_RANGE;
}
