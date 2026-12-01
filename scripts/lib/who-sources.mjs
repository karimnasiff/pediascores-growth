/**
 * Catalogue of the official WHO tables used by the data scripts.
 *
 * For each indicator the WHO publishes two different files:
 *   `z`  z-score tables, with L/M/S and the SD columns (up to ±4 or ±5)
 *   `p`  percentile tables, with L/M/S and the P0.1 to P99.9 columns
 *
 * src/data is generated from the former; the verification fixtures, from the
 * latter. Their being separate files is what makes the verification mean
 * something.
 */

const CDN = 'https://cdn.who.int/media/docs/default-source/child-growth';
const S05 = `${CDN}/child-growth-standards/indicators`;
const S19 = `${CDN}/growth-reference-5-19-years`;

export const WHO_0_5 = 'WHO Child Growth Standards (2006)';
export const WHO_2007 = 'WHO Growth Reference (2007)';

/**
 * Indicators to which the WHO applies the restriction beyond ±3 SD when
 * computing a z-score from a measurement. The weight-based ones do; length/
 * height and head circumference do not.
 * (anthro: compute_zscore_adjusted vs compute_zscore.)
 */
export const FLATTEN = { wfa: true, bfa: true, wfl: true, lhfa: false, hcfa: false };

/** ind, seg, index unit, sex, source, and the two URLs. */
export const SOURCES = [
    // ---------- 0-5 years, indexed by completed day (0..1856) ----------
    { ind: 'wfa', seg: '0-5', unit: 'day', sex: 'male', src: WHO_0_5,
      z: `${S05}/weight-for-age/expanded-tables/wfa-boys-zscore-expanded-tables.xlsx`,
      p: `${S05}/weight-for-age/expanded-tables/wfa-boys-percentiles-expanded-tables.xlsx` },
    { ind: 'wfa', seg: '0-5', unit: 'day', sex: 'female', src: WHO_0_5,
      z: `${S05}/weight-for-age/expanded-tables/wfa-girls-zscore-expanded-tables.xlsx`,
      p: `${S05}/weight-for-age/expanded-tables/wfa-girls-percentiles-expanded-tables.xlsx` },
    { ind: 'lhfa', seg: '0-5', unit: 'day', sex: 'male', src: WHO_0_5,
      z: `${S05}/length-height-for-age/expandable-tables/lhfa-boys-zscore-expanded-tables.xlsx`,
      p: `${S05}/length-height-for-age/expandable-tables/lhfa-boys-percentiles-expanded-tables.xlsx` },
    { ind: 'lhfa', seg: '0-5', unit: 'day', sex: 'female', src: WHO_0_5,
      z: `${S05}/length-height-for-age/expandable-tables/lhfa-girls-zscore-expanded-tables.xlsx`,
      p: `${S05}/length-height-for-age/expandable-tables/lhfa-girls-percentiles-expanded-tables.xlsx` },
    { ind: 'bfa', seg: '0-5', unit: 'day', sex: 'male', src: WHO_0_5,
      z: `${S05}/body-mass-index-for-age/expanded-tables/bfa-boys-zscore-expanded-tables.xlsx`,
      p: `${S05}/body-mass-index-for-age/expanded-tables/bfa-boys-percentiles-expanded-tables.xlsx` },
    { ind: 'bfa', seg: '0-5', unit: 'day', sex: 'female', src: WHO_0_5,
      z: `${S05}/body-mass-index-for-age/expanded-tables/bfa-girls-zscore-expanded-tables.xlsx`,
      p: `${S05}/body-mass-index-for-age/expanded-tables/bfa-girls-percentiles-expanded-tables.xlsx` },
    { ind: 'hcfa', seg: '0-5', unit: 'day', sex: 'male', src: WHO_0_5,
      z: `${S05}/head-circumference-for-age/expanded-tables/hcfa-boys-zscore-expanded-tables.xlsx`,
      p: `${S05}/head-circumference-for-age/expanded-tables/hcfa-boys-percentiles-expanded-tables.xlsx` },
    { ind: 'hcfa', seg: '0-5', unit: 'day', sex: 'female', src: WHO_0_5,
      z: `${S05}/head-circumference-for-age/expanded-tables/hcfa-girls-zscore-expanded-tables.xlsx`,
      p: `${S05}/head-circumference-for-age/expanded-tables/hcfa-girls-percentiles-expanded-tables.xlsx` },

    // ---------- weight-for-length / height, by cm in 0.1 steps ----------
    { ind: 'wfl', seg: 'wfl', unit: 'cm', sex: 'male', src: WHO_0_5,
      z: `${S05}/weight-for-length-height/expanded-tables/wfl-boys-zscore-expanded-table.xlsx`,
      p: `${S05}/weight-for-length-height/expanded-tables/wfl-boys-percentiles-expanded-tables.xlsx` },
    { ind: 'wfl', seg: 'wfl', unit: 'cm', sex: 'female', src: WHO_0_5,
      z: `${S05}/weight-for-length-height/expanded-tables/wfl-girls-zscore-expanded-table.xlsx`,
      p: `${S05}/weight-for-length-height/expanded-tables/wfl-girls-percentiles-expanded-tables.xlsx` },
    { ind: 'wfl', seg: 'wfh', unit: 'cm', sex: 'male', src: WHO_0_5,
      z: `${S05}/weight-for-length-height/expanded-tables/wfh-boys-zscore-expanded-tables.xlsx`,
      p: `${S05}/weight-for-length-height/expanded-tables/wfh-boys-percentiles-expanded-tables.xlsx` },
    { ind: 'wfl', seg: 'wfh', unit: 'cm', sex: 'female', src: WHO_0_5,
      z: `${S05}/weight-for-length-height/expanded-tables/wfh-girls-zscore-expanded-tables.xlsx`,
      p: `${S05}/weight-for-length-height/expanded-tables/wfh-girls-percentiles-expanded-tables.xlsx` },

    // ---------- 5-19 years, indexed by completed month ----------
    { ind: 'lhfa', seg: '5-19', unit: 'month', sex: 'male', src: WHO_2007,
      z: `${S19}/height-for-age-(5-19-years)/hfa-boys-z-who-2007-exp.xlsx`,
      p: `${S19}/height-for-age-(5-19-years)/hfa-boys-perc-who2007-exp.xlsx` },
    { ind: 'lhfa', seg: '5-19', unit: 'month', sex: 'female', src: WHO_2007,
      z: `${S19}/height-for-age-(5-19-years)/hfa-girls-z-who-2007-exp.xlsx`,
      p: `${S19}/height-for-age-(5-19-years)/hfa-girls-perc-who2007-exp.xlsx` },
    { ind: 'bfa', seg: '5-19', unit: 'month', sex: 'male', src: WHO_2007,
      z: `${S19}/bmi-for-age-(5-19-years)/bmi-boys-z-who-2007-exp.xlsx`,
      p: `${S19}/bmi-for-age-(5-19-years)/bmi-boys-perc-who2007-exp.xlsx` },
    { ind: 'bfa', seg: '5-19', unit: 'month', sex: 'female', src: WHO_2007,
      z: `${S19}/bmi-for-age-(5-19-years)/bmi-girls-z-who-2007-exp.xlsx`,
      p: `${S19}/bmi-for-age-(5-19-years)/bmi-girls-perc-who2007-exp.xlsx` },
    { ind: 'wfa', seg: '5-10', unit: 'month', sex: 'male', src: WHO_2007,
      z: `${S19}/weight-for-age-(5-10-years)/hfa-boys-z-who-2007-exp_0ff9c43c-8cc0-4c23-9fc6-81290675e08b.xlsx`,
      p: `${S19}/weight-for-age-(5-10-years)/hfa-boys-perc-who2007-exp_07eb5053-9a09-4910-aa6b-c7fb28012ce6.xlsx` },
    { ind: 'wfa', seg: '5-10', unit: 'month', sex: 'female', src: WHO_2007,
      z: `${S19}/weight-for-age-(5-10-years)/hfa-girls-z-who-2007-exp_7ea58763-36a2-436d-bef0-7fcfbadd2820.xlsx`,
      p: `${S19}/weight-for-age-(5-10-years)/hfa-girls-perc-who2007-exp_6040a43e-81da-48fa-a2d4-5c856fe4fe71.xlsx` },
];

/** Stable file name for the cache. */
export const cacheName = (s, kind) => `${s.ind}_${s.seg}_${s.sex}_${kind}.xlsx`.replace(/[^\w.-]/g, '_');

/** The index column has a different name in each family of files. */
export const X_KEYS = ['Day', 'Month', 'Length', 'Height', 'Age'];
export const findXKey = (row) => X_KEYS.find((k) => row[k] !== undefined);
