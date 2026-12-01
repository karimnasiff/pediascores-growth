/**
 * Generates the WHO LMS tables used by the library.
 *
 * Usage:  node scripts/build-who-tables.mjs
 *
 * Downloads the official XLSX files from cdn.who.int, extracts the L/M/S
 * parameters and writes them as JSON to src/data/. The XLSX files are cached
 * in .who-cache/ (ignored by git) so they are not downloaded again.
 *
 * Before writing anything, it checks that L/M/S regenerate the SD columns the
 * WHO itself publishes in those same files, including the ±4/±5 SD columns
 * that reveal each indicator's restriction policy. If a single value departs
 * more than its rounding allows, the script aborts.
 */

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSheet, fetchCached } from './lib/xlsx.mjs';
import { SOURCES, FLATTEN, cacheName, findXKey } from './lib/who-sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, '.who-cache');
const OUT = join(ROOT, 'src', 'data');

const valueAtZ = (L, M, S, z) => (L === 0 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L));

/**
 * Recomputes every published SD column from L/M/S and compares it with the
 * WHO value. The tolerance is half the last printed decimal: the largest
 * error the WHO's own rounding can introduce.
 */
function verify(rows, indicator, label) {
    const flatten = FLATTEN[indicator];
    const sdCols = Object.keys(rows[0]).filter((k) => /^SD\d(neg)?$/.test(k));

    let decimals = 0;
    for (const r of rows) {
        for (const c of sdCols) {
            if (r[c] !== undefined) decimals = Math.max(decimals, (String(r[c]).split('.')[1] ?? '').length);
        }
    }
    const tol = 0.5 * 10 ** -decimals + 1e-9;

    let worst = 0;
    let worstAt = '';
    for (const r of rows) {
        const { L, M, S } = r;
        for (const col of sdCols) {
            const z = (col.endsWith('neg') ? -1 : 1) * Number(col.slice(2, 3));
            let expected;
            if (!flatten || Math.abs(z) <= 3) {
                expected = valueAtZ(L, M, S, z);
            } else if (z > 0) {
                const sd3 = valueAtZ(L, M, S, 3);
                expected = sd3 + (z - 3) * (sd3 - valueAtZ(L, M, S, 2));
            } else {
                const sd3 = valueAtZ(L, M, S, -3);
                expected = sd3 - (-z - 3) * (valueAtZ(L, M, S, -2) - sd3);
            }
            const err = Math.abs(expected - r[col]);
            if (err > worst) { worst = err; worstAt = `${col} @ ${r[findXKey(r)]}`; }
        }
    }

    const ok = worst <= tol;
    console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${label.padEnd(22)} max err ${worst.toExponential(2)}  tol ${tol.toExponential(2)}  ${sdCols.length} col x ${rows.length} rows`);
    if (!ok) throw new Error(`${label}: L/M/S do not reproduce the published SD columns (worst case ${worstAt})`);
}

async function main() {
    mkdirSync(OUT, { recursive: true });
    const byIndicator = new Map();

    for (const s of SOURCES) {
        const rows = readSheet(await fetchCached(CACHE, s.z, cacheName(s, 'z')));
        const xKey = findXKey(rows[0]);
        if (!xKey) throw new Error(`${cacheName(s, 'z')}: index column not found`);

        verify(rows, s.ind, `${s.ind}/${s.seg}/${s.sex}`);

        // The index must be regular: only x0 + step and L/M/S are stored.
        const xs = rows.map((r) => r[xKey]);
        const step = s.unit === 'cm' ? 0.1 : 1;
        for (let i = 1; i < xs.length; i++) {
            if (Math.abs(xs[i] - xs[i - 1] - step) > 1e-9) {
                throw new Error(`${cacheName(s, 'z')}: irregular index at row ${i}`);
            }
        }

        if (!byIndicator.has(s.ind)) {
            byIndicator.set(s.ind, { indicator: s.ind, flatten: FLATTEN[s.ind], segments: {} });
        }
        const file = byIndicator.get(s.ind);
        file.segments[s.seg] ??= { key: s.seg, unit: s.unit, source: s.src };
        // No rounding: JSON.stringify emits the shortest representation that
        // round-trips to the same double, so this is exactly what was published.
        file.segments[s.seg][s.sex] = {
            x0: xs[0],
            step,
            n: rows.length,
            L: rows.map((r) => r.L),
            M: rows.map((r) => r.M),
            S: rows.map((r) => r.S),
        };
    }

    let total = 0;
    for (const [ind, file] of byIndicator) {
        file.segments = Object.values(file.segments);
        const json = JSON.stringify(file);
        writeFileSync(join(OUT, `${ind}.json`), json);
        total += json.length;
        console.log(`  -> src/data/${ind}.json  ${(json.length / 1024).toFixed(0)} KB`);
    }
    console.log(`\nDone. ${(total / 1024).toFixed(0)} KB of JSON in total.`);
}

main().catch((e) => { console.error('\n' + e.message); process.exit(1); });
