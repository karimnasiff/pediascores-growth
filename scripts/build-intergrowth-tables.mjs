/**
 * Generates the INTERGROWTH-21st data and the published tables it is checked
 * against.
 *
 * Usage:  node scripts/build-intergrowth-tables.mjs
 *
 * INTERGROWTH-21st is not one standard but three, with three different kinds
 * of mathematics:
 *
 *  1. **Size at birth, 33 to 42+6 weeks**: Villar J et al. "International
 *     standards for newborn weight, length, and head circumference by
 *     gestational age and sex." Lancet 2014;384(9946):857-68.
 *     A *skew t type 3* with μ, σ, ν and τ tabulated by day of gestational
 *     age. It is the only one that needs a table, and the only thing this
 *     script writes.
 *
 *  2. **Very preterm size at birth, 24 to 32+6 weeks**: Villar J et al.
 *     Lancet 2016;387(10021):844-45. Normal, with μ and σ from a closed-form
 *     regression.
 *
 *  3. **Preterm postnatal growth, 27 to 64 weeks of postmenstrual age**:
 *     Villar J et al. Lancet Glob Health 2015;3(11):e681-91. Normal again,
 *     with other equations.
 *
 * The last two are equations and live as code in src/intergrowth.ts, not as
 * data: turning them into a table would only add an intermediate rounding
 * between the equation and the result.
 *
 * **Origin.** The skew t coefficients and the equations are not in the papers:
 * they were distributed by Eric Ohuma, a co-author of all three, and arrive
 * here through `gigs` (GPL-3), the peer-reviewed rOpenSci R package that
 * bundles them. That is why the numerical check is not made against them but
 * against the **published percentile and z-score tables**, a different source:
 * this script downloads them and stores them as a fixture, and
 * src/intergrowth.test.ts reproduces them with the actual calculation.
 *
 * Only the structure is checked here, which is what can be verified without
 * duplicating the engine's mathematics.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchCached, readSheet } from './lib/xlsx.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.who-cache');
const OUT = join(ROOT, 'src', 'data');
const FIXTURES = join(ROOT, 'src', '__fixtures__');

const GIGS = 'https://raw.githubusercontent.com/ropensci/gigs/main/data-raw/tables';

const SOURCE_NBS =
    'Villar J, Cheikh Ismail L, Victora CG, Ohuma EO, et al. International standards for newborn '
    + 'weight, length, and head circumference by gestational age and sex. Lancet 2014;384(9946):857-68.';

/** First day of gestation covered by the skew t. Before it, the very preterm charts apply. */
const FIRST_SKEW_T_DAY = 231;
const LAST_DAY = 300;

/** The three coefficient workbooks, and the indicator each one belongs to. */
const BOOKS = [
    { file: 'Newborn standards parameters (BW).xlsx', indicator: 'wfa', label: 'weight' },
    { file: 'Newborn standards parameters (BL).xlsx', indicator: 'lhfa', label: 'length' },
    { file: 'Newborn standards parameters (HC).xlsx', indicator: 'hcfa', label: 'head circumference' },
];

/** The published tables stored as a fixture. */
const PUBLISHED = [
    { set: 'nbs', dir: 'ig_nbs', stem: 'ig_nbs_weight_', indicator: 'wfa', rows: 133 },
    { set: 'nbs', dir: 'ig_nbs', stem: 'ig_nbs_len_', indicator: 'lhfa', rows: 133 },
    { set: 'nbs', dir: 'ig_nbs', stem: 'ig_nbs_hc_', indicator: 'hcfa', rows: 133 },
    { set: 'png', dir: 'ig_png', stem: 'ig_png_weight_', indicator: 'wfa', rows: 38 },
    { set: 'png', dir: 'ig_png', stem: 'ig_png_len_', indicator: 'lhfa', rows: 38 },
    { set: 'png', dir: 'ig_png', stem: 'ig_png_hc_', indicator: 'hcfa', rows: 38 },
    { set: 'png', dir: 'ig_png', stem: 'ig_png_wfl_', indicator: 'wfl', rows: 301 },
];

const SEXES = [['male', 'Male'], ['female', 'Female']];

const fail = (msg) => { throw new Error(msg); };

// ------------------------------------------------------------- coefficients

/**
 * Reads a coefficient workbook.
 *
 * Sheet 2, not 1: the first one starts at day 232 and skips day 231.
 * Sex is read as text because one row has a trailing space.
 */
function readCoefficients(buf, label) {
    const rows = readSheet(buf, { sheet: 2, text: ['sex', 'anthro'] });
    const out = {};

    for (const [key, sexLabel] of SEXES) {
        const mine = rows.filter((r) => r.sex === sexLabel).sort((a, b) => a.GA - b.GA);
        const expected = LAST_DAY - FIRST_SKEW_T_DAY + 1;
        if (mine.length !== expected) {
            fail(`${label}/${key}: ${mine.length} rows, expected ${expected}`);
        }
        for (let i = 0; i < mine.length; i++) {
            const day = FIRST_SKEW_T_DAY + i;
            if (mine[i].GA !== day) fail(`${label}/${key}: gestational day ${day} is missing`);
        }
        out[key] = mine;
    }

    const unknown = new Set(rows.map((r) => r.sex).filter((s) => s !== 'Male' && s !== 'Female'));
    if (unknown.size) fail(`${label}: unrecognised sex values: ${[...unknown].join(', ')}`);

    return out;
}

/** Second difference: detects a spike, which is what a misread row leaves behind. */
function worstSecondDifference(values) {
    let worst = 0;
    for (let i = 2; i < values.length; i++) {
        worst = Math.max(worst, Math.abs(values[i] - 2 * values[i - 1] + values[i - 2]));
    }
    return worst;
}

/**
 * Checks the structure of a set of coefficients.
 *
 * The standard has a property worth exploiting: **ν and τ do not depend on
 * gestational age**. Skewness and tails were fitted once per sex and
 * measurement, and only the median and the spread move with the weeks.
 * Requiring them to be constant is a stronger check than requiring
 * smoothness, and would catch a shifted column at once.
 */
function verifyCoefficients(rows, label, sex) {
    for (const r of rows) {
        // σ, ν and τ must be positive or the distribution does not exist. μ can
        // be negative: weight is modelled on the log scale.
        for (const name of ['sigma', 'nu', 'tau']) {
            if (!(r[name] > 0)) fail(`${label}/${sex}: ${name} = ${r[name]} on day ${r.GA}`);
        }
        if (!Number.isFinite(r.mu)) fail(`${label}/${sex}: non-finite μ on day ${r.GA}`);
    }

    // ν and τ, constant. The tolerance allows for the length workbook, where
    // the row for day 231 is printed with one significant digit fewer than the
    // others (0.967756 against 0.9677558): it is the source's rounding, not a
    // different value. It is kept as published, without normalising.
    let worstDrift = 0;
    for (const name of ['nu', 'tau']) {
        const values = rows.map((r) => r[name]);
        const first = values[0];
        for (const v of values) {
            const drift = Math.abs(v - first) / Math.abs(first);
            if (drift > 1e-5) {
                fail(`${label}/${sex}: ${name} is not constant (${first} against ${v})`);
            }
            worstDrift = Math.max(worstDrift, drift);
        }
    }

    // Size at birth only increases with gestational age.
    for (let i = 1; i < rows.length; i++) {
        if (rows[i].mu <= rows[i - 1].mu) {
            fail(`${label}/${sex}: the median does not increase between days ${rows[i - 1].GA} and ${rows[i].GA}`);
        }
    }

    // μ and σ do move, and they are smooth functions of gestational age: a
    // jump in the second difference means a row read from another column.
    // The threshold is deliberately loose; it looks for gross errors.
    let worstSpike = 0;
    for (const name of ['mu', 'sigma']) {
        const values = rows.map((r) => r[name]);
        const spread = Math.max(...values) - Math.min(...values);
        const spike = worstSecondDifference(values);
        if (spike > 0.05 * spread) {
            fail(`${label}/${sex}: ${name} jumps by ${spike.toFixed(6)} over a range of ${spread.toFixed(6)}`);
        }
        worstSpike = Math.max(worstSpike, spike / (spread || 1));
    }

    return { worstSpike, worstDrift };
}

// --------------------------------------------------------- published tables

const parseGestationalDay = (s) => {
    const m = /^(\d+)\+(\d+)$/.exec(s);
    if (!m) fail(`could not read gestational age "${s}"`);
    return Number(m[1]) * 7 + Number(m[2]);
};

function parsePublished(text, kind, spec, sex) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length !== spec.rows) {
        fail(`${spec.stem}${sex}_${kind}: ${lines.length} rows, expected ${spec.rows}`);
    }

    // How many decimals the table is printed with. This is needed because the
    // fixture stores numbers and JSON does not keep the trailing zero: "2.40"
    // comes back as 2.4, and without knowing there are two decimals one cannot
    // claim that a value falls within its own rounding.
    const decimalsSeen = new Set();

    const rows = lines.map((line, i) => {
        const parts = line.trim().split(/\s+/);
        if (parts.length !== 8) fail(`${spec.stem}${sex}_${kind} row ${i + 1}: ${parts.length} columns`);

        // The axis comes as "33+2" only for size at birth.
        const x = spec.set === 'nbs' ? parseGestationalDay(parts[0]) : Number(parts[0]);
        for (const p of parts.slice(1)) {
            const dot = p.indexOf('.');
            decimalsSeen.add(dot < 0 ? 0 : p.length - dot - 1);
        }
        const values = parts.slice(1).map(Number);
        if (!Number.isFinite(x) || values.some((v) => !Number.isFinite(v))) {
            fail(`${spec.stem}${sex}_${kind} row ${i + 1}: non-numeric value`);
        }

        // The seven columns go from the 3rd to the 97th percentile: they must increase.
        for (let k = 1; k < values.length; k++) {
            if (values[k] < values[k - 1]) {
                fail(`${spec.stem}${sex}_${kind} at ${parts[0]}: column ${k + 1} does not increase`);
            }
        }
        return [x, ...values];
    });

    // The maximum, not uniformity: some files have the trailing zero trimmed
    // ("5.9" for "5.90"), so a row with fewer decimals does not mean the table
    // is less precise, only that the value ended in zero. Any value with two
    // decimals does prove that the table was published with two.
    const decimals = Math.max(...decimalsSeen);
    if (!(decimals >= 0 && decimals <= 3)) {
        fail(`${spec.stem}${sex}_${kind}: ${decimals} decimals, outside the expected range`);
    }
    return { decimals, rows };
}

// --------------------------------------------------------------------- main

async function main() {
    mkdirSync(OUT, { recursive: true });
    mkdirSync(FIXTURES, { recursive: true });

    console.log('Skew t coefficients (size at birth, 33 to 42+6 weeks)\n');

    const indicators = {};
    for (const book of BOOKS) {
        const buf = await fetchCached(CACHE, `${GIGS}/ig_nbs/${encodeURIComponent(book.file)}`, `ig-${book.indicator}.xlsx`);
        const bySex = readCoefficients(buf, book.label);

        const entry = {};
        for (const [key] of SEXES) {
            const rows = bySex[key];
            const { worstSpike } = verifyCoefficients(rows, book.label, key);
            entry[key] = {
                mu: rows.map((r) => r.mu),
                sigma: rows.map((r) => r.sigma),
                nu: rows.map((r) => r.nu),
                tau: rows.map((r) => r.tau),
            };
            console.log(
                `  OK  ${book.label.padEnd(19)} ${key.padEnd(7)} ${rows.length} days, `
                + `μ from ${rows[0].mu.toFixed(3)} to ${rows[rows.length - 1].mu.toFixed(3)}, `
                + `ν ${rows[0].nu.toFixed(4)} and τ ${rows[0].tau.toFixed(2)} constant, `
                + `smoothness ${(worstSpike * 100).toFixed(2)} %`,
            );
        }
        indicators[book.indicator] = entry;
    }

    const table = {
        source: SOURCE_NBS,
        // The axis is in weeks, which is how gestational age is reported.
        // A step of 1/7 keeps one point per day, which is how it was published.
        unit: 'week',
        x0: FIRST_SKEW_T_DAY / 7,
        step: 1 / 7,
        n: LAST_DAY - FIRST_SKEW_T_DAY + 1,
        indicators,
    };

    const json = JSON.stringify(table);
    writeFileSync(join(OUT, 'intergrowth-nbs.json'), json);
    console.log(`\n  -> src/data/intergrowth-nbs.json  ${(json.length / 1024).toFixed(1)} KB`);

    console.log('\nPublished tables, to check against\n');

    const fixture = { nbs: {}, png: {} };
    let total = 0;

    for (const spec of PUBLISHED) {
        const bucket = (fixture[spec.set][spec.indicator] ??= {});
        for (const [key] of SEXES) {
            const forSex = (bucket[key] ??= {});
            for (const kind of ['zscores', 'percentiles']) {
                const name = `${spec.stem}${key}_${kind}.csv`;
                const buf = await fetchCached(CACHE, `${GIGS}/${spec.dir}/${name}`, name);
                const { decimals, rows } = parsePublished(buf.toString('utf8'), kind, spec, key);
                forSex[kind] = { decimals, rows };
                total += rows.length * 7;
            }
        }
        const dp = bucket.male.zscores.decimals;
        console.log(`  OK  ${spec.set}/${spec.indicator.padEnd(5)} ${spec.rows} rows per sex and table, ${dp} decimals`);
    }

    const fixtureJson = JSON.stringify(fixture);
    writeFileSync(join(FIXTURES, 'intergrowth.json'), fixtureJson);
    console.log(`\n  ${total} published values stored as a fixture.`);
    console.log(`  -> src/__fixtures__/intergrowth.json  ${(fixtureJson.length / 1024).toFixed(0)} KB`);
    console.log('\n  The numerical check runs in src/intergrowth.test.ts.');
}

main().catch((e) => { console.error('\n' + e.message); process.exit(1); });
