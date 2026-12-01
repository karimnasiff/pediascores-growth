/** Minimal dependency-free XLSX reader for the data scripts. */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { join } from 'node:path';

/** Reads one entry from a ZIP. The WHO XLSX files use plain deflate. */
export function unzipEntry(buf, wanted) {
    let eocd = -1;
    for (let i = buf.length - 22; i >= 0 && i > buf.length - 65558; i--) {
        if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Invalid ZIP: EOCD not found');

    let p = buf.readUInt32LE(eocd + 16);
    const count = buf.readUInt16LE(eocd + 10);
    for (let i = 0; i < count; i++) {
        if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Invalid ZIP: central directory entry');
        const method = buf.readUInt16LE(p + 10);
        const compSize = buf.readUInt32LE(p + 20);
        const nameLen = buf.readUInt16LE(p + 28);
        const extraLen = buf.readUInt16LE(p + 30);
        const cmtLen = buf.readUInt16LE(p + 32);
        const localOff = buf.readUInt32LE(p + 42);
        const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');

        if (name === wanted) {
            const lNameLen = buf.readUInt16LE(localOff + 26);
            const lExtraLen = buf.readUInt16LE(localOff + 28);
            const start = localOff + 30 + lNameLen + lExtraLen;
            const data = buf.subarray(start, start + compSize);
            return method === 0 ? data : inflateRawSync(data);
        }
        p += 46 + nameLen + extraLen + cmtLen;
    }
    throw new Error(`ZIP: ${wanted} not found`);
}

/**
 * Rows of a sheet as {header: value} objects.
 * The header comes from row 1, so the column order does not matter (and it
 * does in fact differ between the 0-5 and the 5-19 tables).
 *
 * @param xlsxBuf  File contents.
 * @param options.sheet  Sheet number, starting at 1.
 * @param options.text  Columns to return as text instead of numbers. They are
 *        declared rather than guessed from the content so that a mistyped
 *        cell is noticed instead of silently changing the type. They are
 *        trimmed.
 */
export function readSheet(xlsxBuf, { sheet = 1, text = [] } = {}) {
    const shared = [];
    try {
        const ss = unzipEntry(xlsxBuf, 'xl/sharedStrings.xml').toString('utf8');
        for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
            shared.push([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''));
        }
    } catch {
        /* algunas hojas no traen cadenas compartidas */
    }

    const xml = unzipEntry(xlsxBuf, `xl/worksheets/sheet${sheet}.xml`).toString('utf8');
    const rows = [];
    for (const rm of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells = {};
        for (const cm of rm[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:<v>([^<]*)<\/v>)?[\s\S]*?<\/c>|<c r="([A-Z]+)\d+"([^>]*)\/>/g)) {
            const col = cm[1] ?? cm[4];
            const attrs = cm[2] ?? cm[5] ?? '';
            const raw = cm[3];
            if (raw === undefined) continue;
            cells[col] = / t="s"/.test(attrs) ? shared[Number(raw)] : raw;
        }
        rows.push(cells);
    }

    const colOf = {};
    for (const [col, name] of Object.entries(rows[0])) colOf[String(name).trim()] = col;

    const asText = new Set(text);
    return rows.slice(1).map((cells) => {
        const o = {};
        for (const [name, col] of Object.entries(colOf)) {
            if (cells[col] === undefined) continue;
            o[name] = asText.has(name) ? String(cells[col]).trim() : Number(cells[col]);
        }
        return o;
    });
}

/** Download with an on-disk cache, so the XLSX files are not fetched again on every run. */
export async function fetchCached(cacheDir, url, name) {
    mkdirSync(cacheDir, { recursive: true });
    const path = join(cacheDir, name);
    if (existsSync(path)) return readFileSync(path);
    process.stdout.write(`  downloading ${name} ... `);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(path, buf);
    console.log(`${(buf.length / 1024).toFixed(0)} KB`);
    return buf;
}
