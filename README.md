# pediascores-growth

TypeScript library that computes z-scores and percentiles for a child's growth measurements using the WHO growth standards: weight, length or height, BMI, head circumference and weight-for-length/height.

It follows the conventions of the WHO's official packages (`anthro` and `anthroplus`) and is checked against 10,416 values from the published WHO tables. It has no dependencies, so it runs in any JavaScript environment: a web application, an app that has to work offline, or the front end of an electronic health record.

It is the percentile engine behind [Pediascores](https://pediascores.com).

## What it computes

| Indicator | Age | Reference |
|---|---|---|
| Weight-for-age | 0 to 10 years | WHO 2006 / WHO 2007 |
| Length/height-for-age | 0 to 19 years | WHO 2006 / WHO 2007 |
| BMI-for-age | 0 to 19 years | WHO 2006 / WHO 2007 |
| Head circumference-for-age | 0 to 5 years | WHO 2006 |
| Weight-for-length/height | 45 to 120 cm | WHO 2006 |

It follows the same conventions as the WHO's `anthro` and `anthroplus` packages:

- From 0 to 5 years, age is counted in completed days and the exact table row is used, without interpolation.
- From 5 to 19 years, L, M and S are interpolated between the completed month and the next one.
- For the weight indicators, the WHO restricted application of the LMS method is used beyond ±3 SD instead of the plain LMS formula.
- Recumbent length is expected before 24 months and standing height afterwards; a measurement taken in the other position is corrected by 0.7 cm.

## Installation

```bash
npm install pediascores-growth
```

## Usage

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

For a preterm infant, pass the corrected age (`correctedAgeDays`), not the chronological one.

`interpretWho(indicator, z, ageDays)` returns the WHO category for a z-score (for example, "Underweight" or "Stunted"), with the cut-offs that apply at each age.

`referenceValue(indicator, sex, ageDays, z)` returns the measurement that corresponds to a z-score, for example to draw percentile curves.

### Missing or invalid data

Every indicator that cannot be computed is listed in `unavailable` with the reason: the measurement is missing, it is not a number greater than zero, the age is invalid, or it falls outside the range of the standard. A `sex` other than `'male'` or `'female'` throws an error.

## Verification

The results are compared against the tables published by the WHO, in both directions:

- **Measurement → z-score:** 3,936 values from the SD columns of the z-score tables, including the ±4 and ±5 SD tails.
- **Percentile → measurement:** 6,480 values from the percentile tables, from P0.1 to P99.9.

The percentile tables are different files from the ones that feed the calculation, so the check is not circular. The cases are generated with `npm run fixtures` from the original WHO files, and the tables used by the engine with `npm run tables`.

```bash
npm test
```

## Sources

- WHO Multicentre Growth Reference Study Group. *WHO Child Growth Standards: Length/height-for-age, weight-for-age, weight-for-length, weight-for-height and body mass index-for-age. Methods and development.* Geneva: World Health Organization; 2006.
- de Onis M, Onyango AW, Borghi E, Siyam A, Nishida C, Siekmann J. Development of a WHO growth reference for school-aged children and adolescents. *Bull World Health Organ.* 2007;85(9):660-7.
- Cole TJ, Green PJ. Smoothing reference centile curves: the LMS method and penalized likelihood. *Stat Med.* 1992;11(10):1305-19.

The reference tables belong to the World Health Organization and are downloaded from its official website.

## Disclaimer

This is a support tool. It does not replace clinical judgement or the assessment of the patient.

## Contributing

Bug reports and suggestions are welcome as issues. If you find a value that does not match the WHO tables, please include the indicator, sex, age and measurement.

## License

[GPL-3.0](LICENSE) or later. © 2026 Karim Nasif

You may use, study, modify and redistribute this code. If you include it in a program you distribute, that program must also be released under the GPL.
