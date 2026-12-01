/**
 * Z-scores and percentiles from the WHO Child Growth Standards 2006 (0 to 5
 * years) and the WHO Growth Reference 2007 (5 to 19 years).
 *
 * Follows the conventions of the official `anthro` (0-5) and `anthroplus`
 * (5-19) packages:
 *
 *  - 0-5 years: tables with one row per day; the row for the completed day is
 *    used, without interpolation.
 *  - 5-19 years: monthly tables; L, M and S are interpolated between the
 *    completed month and the next one.
 *  - Weight-for-length/height: tables every 0.1 cm, with interpolation.
 *  - For the weight indicators, the WHO restricted application of the LMS
 *    method is used beyond ±3 SD instead of the plain LMS formula.
 *  - Recumbent length before 24 months and standing height afterwards; a
 *    measurement taken in the other position is corrected by 0.7 cm.
 *
 * The switch between the two sets of tables falls on day 1856, the last row of
 * the 0-5 tables (60.98 months), immediately before month 61, the first row of
 * the 5-19 tables. There is no gap and no overlap.
 */

import { interpolateLms, valueAtZ, zScore, type Lms } from './lms';
import { zToPercentile } from './normal';

import wfaTable from './data/wfa.json';
import lhfaTable from './data/lhfa.json';
import bfaTable from './data/bfa.json';
import hcfaTable from './data/hcfa.json';
import wflTable from './data/wfl.json';

export type Sex = 'male' | 'female';

/** Position in which length or height was measured. */
export type LenheiPosition = 'lying' | 'standing';

/**
 * wfa: weight-for-age · lhfa: length/height-for-age · bfa: BMI-for-age ·
 * hcfa: head circumference-for-age · wfl: weight-for-length/height.
 */
export type IndicatorId = 'wfa' | 'lhfa' | 'bfa' | 'hcfa' | 'wfl';

/** Days per month, the conversion used by the WHO (365.25 / 12). */
export const DAYS_PER_MONTH = 30.4375;

/** Last day covered by the 0-5 tables. */
export const LAST_DAY_0_5 = 1856;

/** From this day on the WHO expects standing height (24 completed months). */
export const STANDING_FROM_DAY = 731;

/** Difference between recumbent length and standing height. */
const LENHEI_DELTA_CM = 0.7;

/** Throws a clear error if sex is neither 'male' nor 'female'. */
export function assertSex(sex: unknown): asserts sex is Sex {
    if (sex !== 'male' && sex !== 'female') {
        throw new TypeError(`sex must be 'male' or 'female' (received ${JSON.stringify(sex)})`);
    }
}

/** A finite number greater than zero. */
export const isPositiveNumber = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v > 0;

// ------------------------------------------------------------------- tables

interface Series { x0: number; step: number; n: number; L: number[]; M: number[]; S: number[] }

interface Segment {
    key: string;
    unit: 'day' | 'month' | 'cm';
    /** No interpolation from 0 to 5 years: the table already has one row per day. */
    interpolate: boolean;
    /** For weight-for-length/height, the position the table represents. */
    position: LenheiPosition | null;
    source: string;
    male: Series;
    female: Series;
}

interface RawTable {
    segments: Array<{ key: string; unit: string; source: string; male: Series; female: Series }>;
}

function segmentsOf(table: unknown, positions: Record<string, LenheiPosition> = {}): Segment[] {
    return (table as RawTable).segments.map((s) => ({
        key: s.key,
        unit: s.unit as Segment['unit'],
        interpolate: s.unit !== 'day',
        position: positions[s.key] ?? null,
        source: s.source,
        male: s.male,
        female: s.female,
    }));
}

const rangeOf = (s: Series) => ({ min: s.x0, max: s.x0 + (s.n - 1) * s.step });

// --------------------------------------------------------------- indicators

interface IndicatorSpec {
    indicator: IndicatorId;
    label: string;
    unit: string;
    /** Which of the child's measurements feeds the indicator. */
    input: 'weight' | 'lenhei' | 'bmi' | 'headCircumference';
    /** Whether the WHO adjustment beyond ±3 SD applies. */
    flatten: boolean;
    /** Z-scores the WHO considers implausible. */
    flag: { min: number; max: number };
    /** Age, in days, over which the WHO defines the indicator. */
    validAgeDays: { min: number; max: number };
    outOfRange: string | ((ageDays: number) => string);
    segments: Segment[];
}

const INDICATORS: IndicatorSpec[] = [
    {
        indicator: 'wfa',
        label: 'Weight-for-age',
        unit: 'kg',
        input: 'weight',
        flatten: true,
        flag: { min: -6, max: 5 },
        validAgeDays: { min: 0, max: 120 * DAYS_PER_MONTH },
        outOfRange: 'The WHO does not publish weight-for-age after 10 years; use BMI-for-age',
        segments: segmentsOf(wfaTable),
    },
    {
        indicator: 'lhfa',
        label: 'Length/height-for-age',
        unit: 'cm',
        input: 'lenhei',
        flatten: false,
        flag: { min: -6, max: 6 },
        validAgeDays: { min: 0, max: 228 * DAYS_PER_MONTH },
        outOfRange: 'Age outside the 0 to 19 year range',
        segments: segmentsOf(lhfaTable),
    },
    {
        indicator: 'bfa',
        label: 'BMI-for-age',
        unit: 'kg/m²',
        input: 'bmi',
        flatten: true,
        flag: { min: -5, max: 5 },
        validAgeDays: { min: 0, max: 228 * DAYS_PER_MONTH },
        outOfRange: 'Age outside the 0 to 19 year range',
        segments: segmentsOf(bfaTable),
    },
    {
        indicator: 'hcfa',
        label: 'Head circumference-for-age',
        unit: 'cm',
        input: 'headCircumference',
        flatten: false,
        flag: { min: -5, max: 5 },
        validAgeDays: { min: 0, max: LAST_DAY_0_5 },
        outOfRange: 'The WHO only publishes head circumference up to 5 years',
        segments: segmentsOf(hcfaTable),
    },
    {
        indicator: 'wfl',
        label: 'Weight-for-length/height',
        unit: 'kg',
        input: 'weight',
        flatten: true,
        flag: { min: -5, max: 5 },
        validAgeDays: { min: 0, max: LAST_DAY_0_5 },
        // Two things can put a child out of range here: being older than 5
        // years, or a length/height outside the table. The range named comes
        // from the data.
        outOfRange: (ageDays) => {
            if (ageDays > LAST_DAY_0_5) {
                return 'The WHO only publishes weight-for-height up to 5 years; use BMI-for-age';
            }
            const segment = WFL_SEGMENTS.find((s) => s.position === expectedPosition(ageDays))!;
            const { min, max } = rangeOf(segment.male);
            return `Length/height outside the table range (${min} to ${max} cm)`;
        },
        // Two tables: length from 45 to 110 cm and height from 65 to 120 cm.
        segments: segmentsOf(wflTable, { wfl: 'lying', wfh: 'standing' }),
    },
];

const WFL_SEGMENTS = INDICATORS.find((i) => i.indicator === 'wfl')!.segments;

function specOf(id: IndicatorId): IndicatorSpec {
    const spec = INDICATORS.find((i) => i.indicator === id);
    if (!spec) throw new TypeError(`unknown indicator: ${JSON.stringify(id)}`);
    return spec;
}

export const INDICATOR_LABELS: Record<IndicatorId, string> = Object.fromEntries(
    INDICATORS.map((i) => [i.indicator, i.label]),
) as Record<IndicatorId, string>;

// ------------------------------------------------------------------- lookup

/**
 * LMS parameters at point `x` on the axis. Without interpolation the row
 * containing `x` is used; with interpolation the parameters are interpolated,
 * never the resulting z-score.
 */
function lmsAt(series: Series, x: number, interpolate: boolean): Lms | null {
    const { min, max } = rangeOf(series);
    if (!(x >= min - 1e-9) || x > max + 1e-9) return null;

    const pos = (x - series.x0) / series.step;
    const i = Math.max(0, Math.min(Math.floor(pos + 1e-9), series.n - 1));
    const frac = pos - i;
    const row = (k: number): Lms => ({ L: series.L[k], M: series.M[k], S: series.S[k] });

    if (!interpolate || frac <= 1e-9 || i >= series.n - 1) return row(i);
    return interpolateLms(row(i), row(i + 1), frac);
}

function axisValue(unit: Segment['unit'], ageDays: number): number {
    return unit === 'month' ? ageDays / DAYS_PER_MONTH : ageDays;
}

/** Table that covers a given age. */
function segmentForAge(spec: IndicatorSpec, sex: Sex, ageDays: number) {
    for (const segment of spec.segments) {
        const x = axisValue(segment.unit, ageDays);
        const { min, max } = rangeOf(segment[sex]);
        if (x >= min - 1e-9 && x <= max + 1e-9) return { segment, x };
    }
    return null;
}

/**
 * Weight-for-length/height table. The position expected at that age decides
 * which table is tried first; if the length/height does not fit, the other
 * one is used.
 */
function segmentForLenhei(sex: Sex, lenheiCm: number, ageDays: number) {
    const preferred = expectedPosition(ageDays);
    const ordered = [
        ...WFL_SEGMENTS.filter((s) => s.position === preferred),
        ...WFL_SEGMENTS.filter((s) => s.position !== preferred),
    ];
    for (const segment of ordered) {
        const { min, max } = rangeOf(segment[sex]);
        if (lenheiCm >= min - 1e-9 && lenheiCm <= max + 1e-9) return { segment, x: lenheiCm };
    }
    return null;
}

// ---------------------------------------------------- age and length/height

/** Completed days between two dates, ignoring the time of day. */
export function ageInDays(birthDate: Date, visitDate: Date): number {
    const a = Date.UTC(birthDate.getFullYear(), birthDate.getMonth(), birthDate.getDate());
    const b = Date.UTC(visitDate.getFullYear(), visitDate.getMonth(), visitDate.getDate());
    return Math.floor((b - a) / 86_400_000);
}

/**
 * Age corrected for prematurity: subtracts the weeks missing to 40 weeks of
 * gestation. Returns the chronological age for a child born at term or later.
 */
export function correctedAgeDays(ageDays: number, gestationalAgeWeeks: number, gestationalAgeDays = 0): number {
    const gestDays = gestationalAgeWeeks * 7 + gestationalAgeDays;
    if (gestDays >= 280) return ageDays;
    return Math.max(0, ageDays - (280 - gestDays));
}

/** Position in which the WHO expects the measurement at a given age. */
export function expectedPosition(ageDays: number): LenheiPosition {
    return ageDays >= STANDING_FROM_DAY ? 'standing' : 'lying';
}

/**
 * Converts length/height to the position the WHO expects at that age: adds
 * 0.7 cm to a standing height before 24 months and subtracts 0.7 cm from a
 * recumbent length afterwards. Without a stated position the value is left
 * unchanged.
 */
export function adjustLenhei(
    ageDays: number,
    lenheiCm: number,
    position: LenheiPosition | null | undefined,
): { value: number; adjusted: boolean } {
    if (!position) return { value: lenheiCm, adjusted: false };
    const expected = expectedPosition(ageDays);
    if (position === expected) return { value: lenheiCm, adjusted: false };
    const delta = expected === 'lying' ? LENHEI_DELTA_CM : -LENHEI_DELTA_CM;
    return { value: lenheiCm + delta, adjusted: true };
}

/** Rounds .5 up, like `round_up` in anthro. */
const roundHalfUp = (x: number) => Math.floor(x) + (x - Math.floor(x) >= 0.5 ? 1 : 0);

// --------------------------------------------------------------- assessment

export interface GrowthInput {
    sex: Sex;
    /** Age in days. For preterm infants, use the corrected age. */
    ageDays: number;
    weightKg?: number | null;
    lenheiCm?: number | null;
    lenheiPosition?: LenheiPosition | null;
    headCircumferenceCm?: number | null;
}

export interface IndicatorResult {
    indicator: IndicatorId;
    label: string;
    /** Measurement assessed, with the length/height correction applied if any. */
    measured: number;
    z: number;
    /** Z rounded to 2 decimals, the WHO Anthro convention. */
    zRounded: number;
    percentile: number;
    /** Outside the WHO plausibility limits. */
    flagged: boolean;
    /** WHO table used. */
    reference: string;
    /** Median at that age or length/height. */
    median: number;
    unit: string;
    /** Table used ('0-5', '5-19', '5-10', 'wfl' or 'wfh'). */
    segmentKey: string;
    /** The child's position on that table's axis: days, months or cm. */
    x: number;
}

export interface UnavailableIndicator {
    indicator: IndicatorId;
    label: string;
    reason: string;
}

export interface GrowthAssessment {
    results: IndicatorResult[];
    unavailable: UnavailableIndicator[];
    adjustedLenheiCm: number | null;
    lenheiWasAdjusted: boolean;
    bmi: number | null;
    ageDays: number;
    ageMonths: number;
}

const MISSING: Record<IndicatorSpec['input'], string> = {
    weight: 'Weight is missing',
    lenhei: 'Length or height is missing',
    bmi: 'Weight or height is missing',
    headCircumference: 'Head circumference is missing',
};

const INVALID: Record<IndicatorSpec['input'], string> = {
    weight: 'Weight must be a number greater than zero',
    lenhei: 'Length or height must be a number greater than zero',
    bmi: 'BMI needs a weight and a height greater than zero',
    headCircumference: 'Head circumference must be a number greater than zero',
};

const INVALID_AGE = 'Age must be a number of days greater than or equal to zero';

/** Assesses every indicator the data allow. */
export function assessGrowth(input: GrowthInput): GrowthAssessment {
    assertSex(input.sex);
    const { sex } = input;
    const validAge = typeof input.ageDays === 'number' && Number.isFinite(input.ageDays) && input.ageDays >= 0;
    const ageDays = validAge ? roundHalfUp(input.ageDays) : NaN;

    // A measurement that is given but is not a positive number is rejected
    // with its reason, instead of producing a meaningless z-score.
    const read = (v: number | null | undefined) => (v == null ? null : isPositiveNumber(v) ? v : NaN);
    const weightKg = read(input.weightKg);
    const lenheiRaw = read(input.lenheiCm);
    const headCircumferenceCm = read(input.headCircumferenceCm);

    const adj = validAge && lenheiRaw != null && !Number.isNaN(lenheiRaw)
        ? adjustLenhei(ageDays, lenheiRaw, input.lenheiPosition)
        : null;
    const lenhei = adj ? adj.value : lenheiRaw;

    const bmi = isPositiveNumber(weightKg) && isPositiveNumber(lenhei)
        ? weightKg / (lenhei / 100) ** 2
        : null;

    const measurements: Record<IndicatorSpec['input'], number | null> = {
        weight: weightKg,
        lenhei,
        bmi: weightKg == null || lenhei == null ? null : (bmi ?? NaN),
        headCircumference: headCircumferenceCm,
    };

    const results: IndicatorResult[] = [];
    const unavailable: UnavailableIndicator[] = [];
    const reason = (spec: IndicatorSpec) =>
        typeof spec.outOfRange === 'string' ? spec.outOfRange : spec.outOfRange(ageDays);

    for (const spec of INDICATORS) {
        const y = measurements[spec.input];
        const skip = (why: string) => unavailable.push({ indicator: spec.indicator, label: spec.label, reason: why });

        if (y == null) { skip(MISSING[spec.input]); continue; }
        if (Number.isNaN(y)) { skip(INVALID[spec.input]); continue; }
        if (spec.indicator === 'wfl' && lenhei != null && Number.isNaN(lenhei)) { skip(INVALID.lenhei); continue; }
        if (!validAge) { skip(INVALID_AGE); continue; }

        // Age decides even when the indicator is tabulated against length/height.
        if (ageDays < spec.validAgeDays.min || ageDays > spec.validAgeDays.max) { skip(reason(spec)); continue; }

        const hit = spec.indicator === 'wfl'
            ? (lenhei != null ? segmentForLenhei(sex, lenhei, ageDays) : null)
            : segmentForAge(spec, sex, ageDays);
        const lms = hit ? lmsAt(hit.segment[sex], hit.x, hit.segment.interpolate) : null;

        if (!hit || !lms) { skip(reason(spec)); continue; }

        const z = zScore(y, lms, spec.flatten);
        results.push({
            indicator: spec.indicator,
            label: spec.label,
            measured: y,
            z,
            zRounded: Math.round(z * 100) / 100 || 0,
            percentile: zToPercentile(z),
            flagged: z < spec.flag.min || z > spec.flag.max,
            reference: hit.segment.source,
            median: valueAtZ(lms, 0),
            unit: spec.unit,
            segmentKey: hit.segment.key,
            x: hit.x,
        });
    }

    return {
        results,
        unavailable,
        adjustedLenheiCm: isPositiveNumber(lenhei) ? lenhei : null,
        lenheiWasAdjusted: adj?.adjusted ?? false,
        bmi,
        ageDays,
        ageMonths: ageDays / DAYS_PER_MONTH,
    };
}

// --------------------------------------------------------- reference values

function lmsInSegment(indicator: IndicatorId, segmentKey: string, sex: Sex, x: number): Lms | null {
    assertSex(sex);
    if (!Number.isFinite(x)) return null;
    const segment = specOf(indicator).segments.find((s) => s.key === segmentKey);
    return segment ? lmsAt(segment[sex], x, segment.interpolate) : null;
}

/**
 * Value of an indicator at a given z-score, for example to draw percentile
 * curves.
 *
 * Without `segmentKey`, `x` is the age in days (or the length/height in cm for
 * weight-for-length/height) and the table is chosen as in `assessGrowth`. Uses
 * plain LMS, without the ±3 SD adjustment: this is the percentile -> value
 * direction, which is how the WHO builds its percentile tables.
 */
export function referenceValue(
    indicator: IndicatorId,
    sex: Sex,
    x: number,
    z: number,
    segmentKey?: string,
): number | null {
    let key = segmentKey;
    let pos = x;
    if (!key) {
        if (indicator === 'wfl') {
            key = x < 87 ? 'wfl' : 'wfh';
        } else if (x <= LAST_DAY_0_5) {
            key = '0-5';
        } else {
            key = specOf(indicator).segments.some((s) => s.key === '5-19') ? '5-19' : '5-10';
            pos = x / DAYS_PER_MONTH;
        }
    }
    const lms = lmsInSegment(indicator, key, sex, pos);
    return lms ? valueAtZ(lms, z) : null;
}

/** Z-score of a measurement against a specific table. */
export function zScoreIn(indicator: IndicatorId, segmentKey: string, sex: Sex, x: number, y: number): number | null {
    const lms = lmsInSegment(indicator, segmentKey, sex, x);
    return lms && isPositiveNumber(y) ? zScore(y, lms, specOf(indicator).flatten) : null;
}
