# pediascores-growth

[![CI](https://github.com/karimnasiff/pediascores-growth/actions/workflows/ci.yml/badge.svg)](https://github.com/karimnasiff/pediascores-growth/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/pediascores-growth)](https://www.npmjs.com/package/pediascores-growth)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue)](LICENSE)
[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.24728149-blue)](https://doi.org/10.5281/zenodo.24728149)

TypeScript library that computes z-scores and percentiles for a child's growth measurements using two international standards:

- **WHO:** weight, length or height, BMI, head circumference and weight-for-length/height, from 0 to 19 years depending on the indicator.
- **INTERGROWTH-21st:** size at birth by gestational age, from 24 to 42+6 weeks, and preterm postnatal growth, from 27 to 64 weeks of postmenstrual age.

It is checked against the published tables of both standards: 10,416 values from the WHO and 22,792 from INTERGROWTH-21st. It has no dependencies, so it runs in any JavaScript environment: a web application, an app that has to work offline, or the front end of an electronic health record.

It is the percentile engine behind [Pediascores](https://pediascores.com).

[Try it in your browser](https://karimnasiff.github.io/pediascores-growth/), with no installation.

## What it computes

### WHO

| Indicator | Age | Reference |
|---|---|---|
| Weight-for-age | 0 to 10 years | WHO 2006 / WHO 2007 |
| Length/height-for-age | 0 to 19 years | WHO 2006 / WHO 2007 |
| BMI-for-age | 0 to 19 years | WHO 2006 / WHO 2007 |
| Head circumference-for-age | 0 to 5 years | WHO 2006 |
| Weight-for-length/height | 45 to 120 cm | WHO 2006 |

It follows the same conventions as the WHO's official packages (`anthro` and `anthroplus`):

- From 0 to 5 years, age is counted in completed days and the exact table row is used, without interpolation.
- From 5 to 19 years, L, M and S are interpolated between the completed month and the next one.
- For the weight indicators, the WHO restricted application of the LMS method is used beyond ±3 SD instead of the plain LMS formula.
- Recumbent length is expected before 24 months and standing height afterwards; a measurement taken in the other position is corrected by 0.7 cm.

### INTERGROWTH-21st

| Assessment | Indicators | Range |
|---|---|---|
| Size at birth | Weight, length and head circumference | 24+0 to 42+6 weeks of gestational age |
| Preterm postnatal growth | Weight, length and head circumference | 27 to 64 weeks of postmenstrual age |
| | Weight-for-length | 35 to 65 cm |

- Size at birth uses two publications: from 24+0 to 32+6 weeks, the very preterm charts (2016); from 33+0, the newborn standard (2014). For head circumference the two do not join: at 33 weeks the median jumps by about 0.7 cm, as in the published tables.
- The newborn standard is a four-parameter skew t tabulated by day of gestation. The other two are normal distributions with μ and σ given by equations. The z-score is always Φ⁻¹(F(y)), not (y − μ)/σ.
- Postnatal growth is for infants born before 37 weeks (it does not compute at 37 weeks or later) and is used up to 64 weeks of postmenstrual age; from then on the WHO charts by corrected age apply.

## Installation

```bash
npm install pediascores-growth
```

## Usage

### WHO

```ts
import { assessGrowth, ageInDays } from 'pediascores-growth';

const assessment = assessGrowth({
    sex: 'female',
    ageDays: ageInDays(new Date('2025-01-10'), new Date('2026-01-10')),
    weightKg: 9,
    lenheiCm: 74,
    lenheiPosition: 'lying',
    headCircumferenceCm: 45,
});

for (const r of assessment.results) {
    console.log(r.indicator, r.zRounded, r.percentile.toFixed(1));
}
// wfa 0.05 51.9
// lhfa 0 49.9
// bfa 0.05 52.1
// hcfa 0.08 53.1
// wfl 0.05 52.0
```

For a preterm infant past 64 weeks of postmenstrual age, pass the corrected age (`correctedAgeDays`), not the chronological one.

`interpretWho(indicator, z, ageDays)` returns the WHO category for a z-score (for example, "Underweight" or "Stunted"), with the cut-offs that apply at each age.

`referenceValue(indicator, sex, ageDays, z)` returns the measurement that corresponds to a z-score, for example to draw percentile curves.

### INTERGROWTH-21st

```ts
import { newbornSize, pretermGrowth, interpretNewbornSize } from 'pediascores-growth';

// Boy born at 40+0 weeks (280 days), measured at birth.
const atBirth = newbornSize({
    sex: 'male',
    gestationalAgeDays: 280,
    weightKg: 3.3,
    lengthCm: 50,
    headCircumferenceCm: 35,
});
interpretNewbornSize('wfa', atBirth.results[0].z).label;
// 'Appropriate for gestational age'

// Girl born at 30+0 weeks, 28 days old: 34 weeks of postmenstrual age.
const followUp = pretermGrowth({
    sex: 'female',
    gestationalAgeAtBirthDays: 210,
    ageDays: 28,
    weightKg: 1.6,
    lengthCm: 42,
    headCircumferenceCm: 29.5,
});
```

`newbornSizeValue` and `pretermGrowthValue` return the measurement that corresponds to a z-score, to draw the charts. `interpretPretermGrowth` returns the category for preterm follow-up.

### Missing or invalid data

Every indicator that cannot be computed is listed in `unavailable` with the reason: the measurement is missing, it is not a number greater than zero, the age is invalid, or it falls outside the range of the standard. A `sex` other than `'male'` or `'female'` throws an error.

## Verification

The results are compared against published values that are not used in the calculation: the SD and percentile columns of the official tables, not the parameters that generate them.

**WHO**, in both directions:

- **Measurement → z-score:** 3,936 values from the SD columns of the z-score tables, including the ±4 and ±5 SD tails.
- **Percentile → measurement:** 6,480 values from the percentile tables, from P0.1 to P99.9.

**INTERGROWTH-21st:** 22,792 values from the z-score (−3 to +3) and percentile (P3 to P97) tables. Since the tables were published rounded, a value matches if it falls within the rounding it was printed with. In 20 cells the z-score and percentile tables contradict each other; in all of them, the calculation matches the z-score table.

`npm run tables` regenerates the parameters from the original files (from the WHO and from `gigs`), together with the INTERGROWTH-21st verification cases; `npm run fixtures` generates the WHO ones.

```bash
npm test
```

## Sources

- WHO Multicentre Growth Reference Study Group. *WHO Child Growth Standards: Length/height-for-age, weight-for-age, weight-for-length, weight-for-height and body mass index-for-age. Methods and development.* Geneva: World Health Organization; 2006.
- de Onis M, Onyango AW, Borghi E, Siyam A, Nishida C, Siekmann J. Development of a WHO growth reference for school-aged children and adolescents. *Bull World Health Organ.* 2007;85(9):660-7.
- Cole TJ, Green PJ. Smoothing reference centile curves: the LMS method and penalized likelihood. *Stat Med.* 1992;11(10):1305-19.
- Villar J, Cheikh Ismail L, Victora CG, Ohuma EO, et al. International standards for newborn weight, length, and head circumference by gestational age and sex: the Newborn Cross-Sectional Study of the INTERGROWTH-21st Project. *Lancet.* 2014;384(9946):857-68.
- Villar J, Giuliani F, Bhutta ZA, Bertino E, Ohuma EO, et al. Postnatal growth standards for preterm infants: the Preterm Postnatal Follow-up Study of the INTERGROWTH-21st Project. *Lancet Glob Health.* 2015;3(11):e681-91.
- Villar J, Giuliani F, Fenton TR, Ohuma EO, et al. INTERGROWTH-21st very preterm size at birth reference charts. *Lancet.* 2016;387(10021):844-5.

The WHO tables belong to the World Health Organization and are downloaded from its official website. The INTERGROWTH-21st coefficients are not given in full in the papers: they are taken from the R package [gigs](https://github.com/ropensci/gigs) (Parker, Vesel and Ohuma, GPL-3), which distributes them.

## Citation

If you use this library in research, please cite it:

> Nasif K. pediascores-growth: child growth z-scores and percentiles from the WHO and INTERGROWTH-21st standards [software]. Zenodo; 2026. https://doi.org/10.5281/zenodo.24728149

The DOI always points to the latest version. Each release also has its own DOI, listed on the [Zenodo record](https://doi.org/10.5281/zenodo.24728149). The "Cite this repository" button on GitHub gives the same reference in APA and BibTeX.

## Disclaimer

This is a support tool. It does not replace clinical judgement or the assessment of the patient.

## Contributing

Bug reports and suggestions are welcome as issues. If you find a value that does not match the published tables, please include the standard, indicator, sex, age and measurement.

## License

[GPL-3.0](LICENSE) or later. © 2026 Karim Nasif

You may use, study, modify and redistribute this code. If you include it in a program you distribute, that program must also be released under the GPL.
