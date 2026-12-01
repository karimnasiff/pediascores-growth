/**
 * INTERGROWTH-21st standards for the newborn and the preterm infant.
 *
 * They are two different assessments, with different axes:
 *
 *  · **Size at birth**: weight, length and head circumference taken at birth,
 *    against gestational age at birth. From 24+0 to 32+6 weeks the very
 *    preterm charts apply (Villar 2016); from 33+0 to 42+6, the newborn
 *    standard (Villar 2014).
 *
 *  · **Preterm postnatal growth**: follow-up measurements against
 *    postmenstrual age (gestational age at birth plus postnatal age), from 27
 *    to 64 weeks (Villar 2015). Includes weight-for-length, from 35 to 65 cm.
 *
 * They do not use LMS. The newborn standard is a four-parameter skew t (μ, σ,
 * ν, τ) tabulated by day of gestation; the other two are normal distributions
 * with μ and σ given by equations. In every case the z-score is Φ⁻¹(F(y)), the
 * standard normal value with the same cumulative probability, not (y − μ)/σ.
 * INTERGROWTH-21st does not apply the WHO adjustment beyond ±3 SD.
 *
 * **Origin of the coefficients.** Neither the skew t nor these equations are
 * given in full in the papers: they were distributed by Eric Ohuma, a co-author
 * of all three, and are available through the rOpenSci `gigs` package (GPL-3).
 * What is public are the percentile and z-score tables, and this module is
 * checked against them.
 */

import { normalCdf, normalQuantile } from './normal';
import { skewTCdf, skewTQuantile } from './skew-t';
import { assertSex, isPositiveNumber, type Sex } from './who';

import nbsTable from './data/intergrowth-nbs.json';

/** Indicators: weight, length, head circumference and weight-for-length. */
export type IntergrowthIndicator = 'wfa' | 'lhfa' | 'hcfa' | 'wfl';

/** First day of gestation covered by size at birth: 24+0 weeks. */
export const IG_BIRTH_FIRST_DAY = 168;
/** Last day of the very preterm charts: 32+6 weeks. */
export const IG_VERY_PRETERM_LAST_DAY = 230;
/** Last day of gestation covered by size at birth: 42+6 weeks. */
export const IG_BIRTH_LAST_DAY = 300;

/** Postnatal growth is for infants born before 37+0 weeks (259 days). */
export const IG_PRETERM_LIMIT_DAY = 259;

/** Postmenstrual age, in weeks, covered by postnatal growth. */
export const IG_PNG_FIRST_WEEK = 27;
export const IG_PNG_LAST_WEEK = 64;

/** Length, in cm, covered by preterm weight-for-length. */
export const IG_PNG_WFL_MIN_CM = 35;
export const IG_PNG_WFL_MAX_CM = 65;

const SOURCE_NEWBORN =
    'Villar J, Cheikh Ismail L, Victora CG, Ohuma EO, et al. International standards for newborn weight, '
    + 'length, and head circumference by gestational age and sex. Lancet 2014;384(9946):857-68.';

const SOURCE_VERY_PRETERM =
    'Villar J, Giuliani F, Fenton TR, Ohuma EO, et al. INTERGROWTH-21st very preterm size at birth '
    + 'reference charts. Lancet 2016;387(10021):844-45.';

const SOURCE_PNG =
    'Villar J, Giuliani F, Bhutta ZA, Bertino E, Ohuma EO, et al. Postnatal growth standards for '
    + 'preterm infants: the Preterm Postnatal Follow-up Study of the INTERGROWTH-21st Project. '
    + 'Lancet Glob Health 2015;3(11):e681-91.';

// ------------------------------------------------------------ distributions

type Dist =
    | { kind: 'normal'; mu: number; sigma: number; log: boolean }
    | { kind: 'skewT'; mu: number; sigma: number; nu: number; tau: number };

function zOf(y: number, d: Dist): number {
    if (d.kind === 'normal') return ((d.log ? Math.log(y) : y) - d.mu) / d.sigma;
    return normalQuantile(skewTCdf(y, d.mu, d.sigma, d.nu, d.tau));
}

function valueOf(d: Dist, z: number): number {
    if (d.kind === 'normal') {
        const y = d.mu + z * d.sigma;
        return d.log ? Math.exp(y) : y;
    }
    return skewTQuantile(normalCdf(z), d.mu, d.sigma, d.nu, d.tau);
}

// ------------------------------------------------- size at birth, 24 to 32+6

/**
 * Very preterm (Villar 2016): normal, with μ from a regression on gestational
 * age in weeks and a constant σ. Weight is modelled on its logarithm.
 */
const VERY_PRETERM = {
    wfa: { intercept: -7.00303, slope: 1.325911, male: 0.0571937, variance: 0.0373218, sqrtWeeks: true, log: true },
    lhfa: { intercept: 1.307633, slope: 1.270022, male: 0.4263885, variance: 6.757543, sqrtWeeks: false, log: false },
    hcfa: { intercept: 0.7866522, slope: 0.887638, male: 0.2513385, variance: 2.433481, sqrtWeeks: false, log: false },
} as const;

function veryPreterm(indicator: keyof typeof VERY_PRETERM, sex: Sex, gestationalAgeDays: number): Dist {
    const c = VERY_PRETERM[indicator];
    const weeks = gestationalAgeDays / 7;
    return {
        kind: 'normal',
        mu: c.intercept + c.slope * (c.sqrtWeeks ? Math.sqrt(weeks) : weeks) + c.male * (sex === 'male' ? 1 : 0),
        sigma: Math.sqrt(c.variance),
        log: c.log,
    };
}

// ------------------------------------------------- size at birth, 33 to 42+6

interface SkewTSeries { mu: number[]; sigma: number[]; nu: number[]; tau: number[] }
const NBS = nbsTable as unknown as { indicators: Record<string, Record<Sex, SkewTSeries>> };

/** Newborn standard (Villar 2014): skew t, one row per day of gestation, no interpolation. */
function newbornStandard(indicator: keyof typeof VERY_PRETERM, sex: Sex, gestationalAgeDays: number): Dist {
    const s = NBS.indicators[indicator][sex];
    const k = gestationalAgeDays - (IG_VERY_PRETERM_LAST_DAY + 1);
    return { kind: 'skewT', mu: s.mu[k], sigma: s.sigma[k], nu: s.nu[k], tau: s.tau[k] };
}

function birthDist(indicator: keyof typeof VERY_PRETERM, sex: Sex, gestationalAgeDays: number) {
    return gestationalAgeDays <= IG_VERY_PRETERM_LAST_DAY
        ? { dist: veryPreterm(indicator, sex, gestationalAgeDays), standard: 'very-preterm' as const, source: SOURCE_VERY_PRETERM }
        : { dist: newbornStandard(indicator, sex, gestationalAgeDays), standard: 'newborn' as const, source: SOURCE_NEWBORN };
}

// -------------------------------------------------- preterm postnatal growth

/**
 * Preterm follow-up (Villar 2015): normal, with μ and σ depending on
 * postmenstrual age in weeks. Weight and length are modelled on their
 * logarithm.
 */
function postnatal(indicator: 'wfa' | 'lhfa' | 'hcfa', sex: Sex, weeks: number): Dist {
    const male = sex === 'male' ? 1 : 0;
    const x = weeks;
    switch (indicator) {
        case 'wfa':
            return {
                kind: 'normal',
                mu: 2.591277 - 0.01155 * Math.sqrt(x) - 2201.705 / (x * x) + 0.0911639 * male,
                sigma: 0.1470258 + 505.92394 / (x * x) - (140.0576 / (x * x)) * Math.log(x),
                log: true,
            };
        case 'lhfa':
            return {
                kind: 'normal',
                mu: 4.136244 - 547.0018 / (x * x) + 0.0026066 * x + 0.0314961 * male,
                sigma: 0.050489 + 310.44761 / (x * x) - (90.0742 / (x * x)) * Math.log(x),
                log: true,
            };
        case 'hcfa':
            return {
                kind: 'normal',
                mu: 55.53617 - 852.0059 / x + 0.7957903 * male,
                sigma: 3.0582292 + 3910.05 / (x * x) - 180.5625 / x,
                log: false,
            };
    }
}

/**
 * Preterm weight-for-length. The equations differ between boys and girls
 * rather than sharing one equation with a sex term: that is how they were
 * published.
 */
function postnatalWeightForLength(sex: Sex, lengthCm: number): Dist {
    const d = lengthCm / 10;
    const cube = d * d * d;
    const log = Math.log(d);
    return sex === 'male'
        ? {
            kind: 'normal',
            mu: 13.98383 + 203.5677 / (d * d) - (291.114 / (d * d)) * log,
            sigma: Math.exp(-1.830098 + 0.0049708 * cube),
            log: false,
        }
        : {
            kind: 'normal',
            mu: 50.32492 + 140.8019 / d - 167.906 / Math.sqrt(d),
            sigma: 0.2195888 - 0.0046046 * cube + 0.0033017 * cube * log,
            log: false,
        };
}

// ------------------------------------------------------------------ results

export interface IntergrowthResult {
    indicator: IntergrowthIndicator;
    label: string;
    measured: number;
    z: number;
    /** Z rounded to 2 decimals. */
    zRounded: number;
    percentile: number;
    median: number;
    unit: string;
    /** 'very-preterm', 'newborn' or 'preterm-postnatal'. */
    standard: 'very-preterm' | 'newborn' | 'preterm-postnatal';
    reference: string;
    /** Axis value: weeks of gestation, postmenstrual weeks or cm. */
    x: number;
}

export interface IntergrowthUnavailable {
    indicator: IntergrowthIndicator;
    label: string;
    reason: string;
}

export interface IntergrowthAssessment {
    results: IntergrowthResult[];
    unavailable: IntergrowthUnavailable[];
}

function result(
    indicator: IntergrowthIndicator,
    label: string,
    unit: string,
    y: number,
    dist: Dist,
    standard: IntergrowthResult['standard'],
    reference: string,
    x: number,
): IntergrowthResult {
    const z = zOf(y, dist);
    return {
        indicator, label, measured: y, z,
        zRounded: Math.round(z * 100) / 100 || 0,
        percentile: normalCdf(z) * 100,
        median: valueOf(dist, 0),
        unit, standard, reference, x,
    };
}

// ------------------------------------------------------------ size at birth

export interface NewbornSizeInput {
    sex: Sex;
    /** Gestational age at birth, in days (for example, 38+2 = 268). */
    gestationalAgeDays: number;
    /** Measurements taken at birth. */
    weightKg?: number | null;
    lengthCm?: number | null;
    headCircumferenceCm?: number | null;
}

const INVALID_GA = 'Gestational age must be a number of days';

const INVALID = {
    weight: 'Weight must be a number greater than zero',
    length: 'Length must be a number greater than zero',
    head: 'Head circumference must be a number greater than zero',
};

const BIRTH_OUT_OF_RANGE =
    'INTERGROWTH-21st size at birth covers 24+0 to 42+6 weeks of gestational age';

/** Assesses size at birth against gestational age. */
export function newbornSize(input: NewbornSizeInput): IntergrowthAssessment {
    assertSex(input.sex);
    const validGa = Number.isFinite(input.gestationalAgeDays);
    const ga = Math.round(input.gestationalAgeDays);
    const inRange = ga >= IG_BIRTH_FIRST_DAY && ga <= IG_BIRTH_LAST_DAY;
    const items = [
        { indicator: 'wfa' as const, label: 'Birth weight-for-gestational age', unit: 'kg', y: input.weightKg, missing: 'Weight is missing', invalid: INVALID.weight },
        { indicator: 'lhfa' as const, label: 'Birth length-for-gestational age', unit: 'cm', y: input.lengthCm, missing: 'Length is missing', invalid: INVALID.length },
        { indicator: 'hcfa' as const, label: 'Birth head circumference-for-gestational age', unit: 'cm', y: input.headCircumferenceCm, missing: 'Head circumference is missing', invalid: INVALID.head },
    ];

    const out: IntergrowthAssessment = { results: [], unavailable: [] };
    for (const it of items) {
        if (it.y == null) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: it.missing });
        } else if (!isPositiveNumber(it.y)) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: it.invalid });
        } else if (!validGa) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: INVALID_GA });
        } else if (!inRange) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: BIRTH_OUT_OF_RANGE });
        } else {
            const { dist, standard, source } = birthDist(it.indicator, input.sex, ga);
            out.results.push(result(it.indicator, it.label, it.unit, it.y, dist, standard, source, ga / 7));
        }
    }
    return out;
}

/**
 * Birth value that corresponds to a z-score, for a gestational age in days.
 * Useful to draw the charts. `null` outside 24+0 to 42+6 weeks.
 */
export function newbornSizeValue(
    indicator: 'wfa' | 'lhfa' | 'hcfa',
    sex: Sex,
    gestationalAgeDays: number,
    z: number,
): number | null {
    assertSex(sex);
    if (!Number.isFinite(gestationalAgeDays)) return null;
    const ga = Math.round(gestationalAgeDays);
    if (ga < IG_BIRTH_FIRST_DAY || ga > IG_BIRTH_LAST_DAY) return null;
    return valueOf(birthDist(indicator, sex, ga).dist, z);
}

// -------------------------------------------------- preterm postnatal growth

export interface PretermGrowthInput {
    sex: Sex;
    /** Gestational age at birth, in days. */
    gestationalAgeAtBirthDays: number;
    /** Postnatal age, in days. */
    ageDays: number;
    weightKg?: number | null;
    lengthCm?: number | null;
    headCircumferenceCm?: number | null;
}

export interface PretermGrowthAssessment extends IntergrowthAssessment {
    /** Postmenstrual age in weeks: gestational age at birth plus postnatal age. */
    postmenstrualWeeks: number;
}

const PNG_TERM =
    'INTERGROWTH-21st postnatal growth is for infants born before 37 weeks; '
    + 'for an infant born at term the WHO charts apply';

const PNG_OUT_OF_RANGE =
    'Preterm postnatal growth covers 27 to 64 weeks of postmenstrual age';

/** Assesses the growth of a preterm infant against postmenstrual age. */
export function pretermGrowth(input: PretermGrowthInput): PretermGrowthAssessment {
    assertSex(input.sex);
    const { gestationalAgeAtBirthDays: ga, ageDays } = input;
    const weeks = (ga + ageDays) / 7;
    const inRange = weeks >= IG_PNG_FIRST_WEEK - 1e-9 && weeks <= IG_PNG_LAST_WEEK + 1e-9;
    const out: PretermGrowthAssessment = { postmenstrualWeeks: weeks, results: [], unavailable: [] };

    // Reason shared by every indicator, if any.
    const blocked = !Number.isFinite(ga) || ga <= 0
        ? INVALID_GA
        : !Number.isFinite(ageDays) || ageDays < 0
            ? 'Age must be a number of days greater than or equal to zero'
            : ga >= IG_PRETERM_LIMIT_DAY
                ? PNG_TERM
                : !inRange
                    ? PNG_OUT_OF_RANGE
                    : null;

    const byAge = [
        { indicator: 'wfa' as const, label: 'Weight-for-postmenstrual age', unit: 'kg', y: input.weightKg, missing: 'Weight is missing', invalid: INVALID.weight },
        { indicator: 'lhfa' as const, label: 'Length-for-postmenstrual age', unit: 'cm', y: input.lengthCm, missing: 'Length is missing', invalid: INVALID.length },
        { indicator: 'hcfa' as const, label: 'Head circumference-for-postmenstrual age', unit: 'cm', y: input.headCircumferenceCm, missing: 'Head circumference is missing', invalid: INVALID.head },
    ];
    for (const it of byAge) {
        if (it.y == null) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: it.missing });
        } else if (!isPositiveNumber(it.y)) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: it.invalid });
        } else if (blocked) {
            out.unavailable.push({ indicator: it.indicator, label: it.label, reason: blocked });
        } else {
            out.results.push(result(
                it.indicator, it.label, it.unit, it.y,
                postnatal(it.indicator, input.sex, weeks), 'preterm-postnatal', SOURCE_PNG, weeks,
            ));
        }
    }

    const wflLabel = 'Weight-for-length';
    const { weightKg, lengthCm } = input;
    if (weightKg == null || lengthCm == null) {
        out.unavailable.push({ indicator: 'wfl', label: wflLabel, reason: 'Weight or length is missing' });
    } else if (!isPositiveNumber(weightKg)) {
        out.unavailable.push({ indicator: 'wfl', label: wflLabel, reason: INVALID.weight });
    } else if (!isPositiveNumber(lengthCm)) {
        out.unavailable.push({ indicator: 'wfl', label: wflLabel, reason: INVALID.length });
    } else if (blocked) {
        out.unavailable.push({ indicator: 'wfl', label: wflLabel, reason: blocked });
    } else if (lengthCm < IG_PNG_WFL_MIN_CM || lengthCm > IG_PNG_WFL_MAX_CM) {
        out.unavailable.push({ indicator: 'wfl', label: wflLabel, reason: 'Preterm weight-for-length covers 35 to 65 cm' });
    } else {
        out.results.push(result(
            'wfl', wflLabel, 'kg', weightKg,
            postnatalWeightForLength(input.sex, lengthCm), 'preterm-postnatal', SOURCE_PNG, lengthCm,
        ));
    }
    return out;
}

/**
 * Value that corresponds to a z-score in preterm postnatal growth. `x` is the
 * postmenstrual age in weeks, or the length in cm for weight-for-length.
 * `null` outside the range.
 */
export function pretermGrowthValue(indicator: IntergrowthIndicator, sex: Sex, x: number, z: number): number | null {
    assertSex(sex);
    if (!Number.isFinite(x)) return null;
    if (indicator === 'wfl') {
        if (x < IG_PNG_WFL_MIN_CM || x > IG_PNG_WFL_MAX_CM) return null;
        return valueOf(postnatalWeightForLength(sex, x), z);
    }
    if (x < IG_PNG_FIRST_WEEK - 1e-9 || x > IG_PNG_LAST_WEEK + 1e-9) return null;
    return valueOf(postnatal(indicator, sex, x), z);
}
