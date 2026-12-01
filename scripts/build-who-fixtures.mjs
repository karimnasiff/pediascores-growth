/**
 * Generates the verification cases for the WHO calculation.
 *
 * Usage:  node scripts/build-who-fixtures.mjs
 *
 * Produces two sets of cases, one for each direction of the calculation:
 *
 *  percentiles  From the WHO **percentile** tables. They check
 *               percentile -> measurement, that is Φ⁻¹ + LMS. They are
 *               different files from the ones that feed src/data, so the
 *               check is independent and not a tautology.
 *
 *  sd           From the SD columns of the **z-score** tables. They check
 *               measurement -> z-score, including the restriction beyond
 *               ±3 SD for the weight-based indicators.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet, fetchCached } from './lib/xlsx.mjs';
import { SOURCES, cacheName, findXKey } from './lib/who-sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.who-cache');
const OUT = join(ROOT, 'src', '__fixtures__');

/** Percentile columns as the WHO names them -> numeric percentile. */
const PCT_COLS = {
    P01: 0.1, P1: 1, P3: 3, P5: 5, P10: 10, P15: 15, P25: 25, P50: 50,
    P75: 75, P85: 85, P90: 90, P95: 95, P97: 97, P99: 99, P999: 99.9,
};

/** SD columns -> z-score. Includes ±4/±5, where the restriction shows. */
const SD_COLS = {
    SD5neg: -5, SD4neg: -4, SD3neg: -3, SD2neg: -2, SD1neg: -1,
    SD0: 0, SD1: 1, SD2: 2, SD3: 3, SD4: 4,
};

/** Samples ~24 rows spread along the table, endpoints included. */
function sample(rows, n = 24) {
    if (rows.length <= n) return rows;
    const out = [];
    for (let i = 0; i < n; i++) out.push(rows[Math.round((i * (rows.length - 1)) / (n - 1))]);
    return out;
}

/** Decimals printed in a column, to derive the rounding tolerance. */
function decimalsOf(rows, col) {
    let d = 0;
    for (const r of rows) {
        if (r[col] === undefined) continue;
        d = Math.max(d, (String(r[col]).split('.')[1] ?? '').length);
    }
    return d;
}

function extract(rows, colMap, valueKey, s) {
    const xKey = findXKey(rows[0]);
    if (!xKey) throw new Error(`index column not found in ${JSON.stringify(Object.keys(rows[0]))}`);

    const cols = Object.keys(colMap).filter((c) => rows[0][c] !== undefined);
    if (!cols.length) throw new Error(`no ${valueKey} columns found`);

    const out = [];
    for (const r of sample(rows)) {
        for (const col of cols) {
            out.push({
                indicator: s.ind, segment: s.seg, sex: s.sex, unit: s.unit,
                x: r[xKey],
                [valueKey]: colMap[col],
                expected: r[col],
                tol: 0.5 * 10 ** -decimalsOf(rows, col) + 1e-9,
            });
        }
    }
    return { cases: out, cols: cols.length };
}

async function main() {
    mkdirSync(OUT, { recursive: true });
    const percentiles = [];
    const sd = [];

    for (const s of SOURCES) {
        const pRows = readSheet(await fetchCached(CACHE, s.p, cacheName(s, 'p')));
        const zRows = readSheet(await fetchCached(CACHE, s.z, cacheName(s, 'z')));

        const p = extract(pRows, PCT_COLS, 'percentile', s);
        const z = extract(zRows, SD_COLS, 'z', s);
        percentiles.push(...p.cases);
        sd.push(...z.cases);

        console.log(`  ${`${s.ind}/${s.seg}/${s.sex}`.padEnd(22)} ${p.cols} percentiles, ${z.cols} SD columns`);
    }

    const write = (name, cases) => {
        const path = join(OUT, name);
        writeFileSync(path, JSON.stringify({ generated: 'scripts/build-who-fixtures.mjs', cases }));
        console.log(`  -> ${name}  ${cases.length} cases`);
    };

    console.log('');
    write('who-percentiles.json', percentiles);
    write('who-sd.json', sd);
}

main().catch((e) => { console.error('\n' + e.message); process.exit(1); });
