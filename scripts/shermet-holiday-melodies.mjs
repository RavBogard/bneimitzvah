#!/usr/bin/env node
// Maps Cantor Wendy Shermet's holiday and Megillah recordings to single verses and a melody, from the
// published library metadata only (src/server/shermet-audio/nonverse-catalog.json). Deterministic and
// re-runnable: `node scripts/shermet-holiday-melodies.mjs` writes the mapping, `--check` fails when the
// committed file differs. Metadata only (citations, item ids, kinds, durations); never audio.
//
// An item is mapped only when every piece of its own metadata agrees:
// - the library row carries a verified recording (status available, exactly one recording);
// - the collection pipeline established a single canonical verse (`ref`) inside the book's verse count;
// - the row's own visible label names that same verse (Omaha's book names normalized);
// - the page names the occasion or the book: a Rosh Hashanah or Yom Kippur page for the High Holiday
//   melody (Torah verses only), a Megillah chapter page whose chapter matches the verse for the others.
// Anything else is listed under `excluded` with the reason and is never offered as a holiday melody.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCanonicalReading } from './shermet-source-runtime.mjs';

export const HOLIDAY_MELODY_FILE = 'src/server/shermet-audio/holiday-melodies.json';
const CATALOG_FILE = 'src/server/shermet-audio/nonverse-catalog.json';
const SINGLE = /^((?:I{1,2} )?[A-Z][A-Za-z ]*?) ([1-9]\d*):([1-9]\d*)$/;
const TORAH = new Set(['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy']);
/** The Megillot and their melodies. Ecclesiastes has no recordings in the library, so no melody is named for it. */
const MEGILLAH_MELODY = Object.freeze({ Esther: 'megillah-esther', Ruth: 'megillah-ruth', 'Song of Songs': 'megillah-song', Lamentations: 'eicha' });
/** Omaha's page titles name the Megillot this way; the chapter in the title must match the verse's chapter. */
const MEGILLAH_TITLE = /^(Esther|Ruth|Shir haShirim|Eicha) Ch ([1-9]\d*)$/;
const TITLE_BOOK = Object.freeze({ Esther: 'Esther', Ruth: 'Ruth', 'Shir haShirim': 'Song of Songs', Eicha: 'Lamentations' });
const HIGH_HOLIDAY_PAGE = /^https:\/\/www\.templeisraelomaha\.com\/(?:rosh-hashanah|yom-kippur)[a-z0-9-]*(?:\.html)?$/;
const HIGH_HOLIDAY_TITLE = /^(?:Rosh Hashanah|Yom Kippur)\b/;
const normalizeLabel = label => label.replace(/^Shir haShirim\b/, 'Song of Songs').replace(/^Eicha\b/, 'Lamentations');

function exclude(item, reason) {
  return { itemId: item.id, category: item.category, title: item.title, label: item.label, reason };
}

/** The mapping for one library, given the app's verse counts. Pure; the order follows the library's own order. */
export function mapHolidayMelodies(catalog, counts) {
  if (!catalog || catalog.version !== 1 || !Array.isArray(catalog.items)) throw new Error('Unexpected Shermet library format');
  const items = [], excluded = [], seen = new Set();
  for (const item of catalog.items) {
    if (item.category !== 'holiday-variant' && item.category !== 'megillah') continue;
    if (item.status !== 'available' || !Array.isArray(item.recordings) || item.recordings.length !== 1) { excluded.push(exclude(item, 'No single verified recording')); continue; }
    const match = typeof item.ref === 'string' ? SINGLE.exec(item.ref) : null;
    if (!match) {
      excluded.push(exclude(item, item.category === 'holiday-variant' && !SINGLE.test(item.label)
        ? 'Not a Bible verse (a prayer or blessing)'
        : 'The collection did not establish a canonical verse for this row')); continue;
    }
    const [, book, chapter, verse] = match;
    if (!(Number(verse) <= (counts[book]?.[Number(chapter) - 1] ?? 0))) { excluded.push(exclude(item, 'Verse outside the book')); continue; }
    if (normalizeLabel(item.label) !== item.ref) { excluded.push(exclude(item, 'Row label and verse disagree')); continue; }
    let melody = null;
    if (item.category === 'holiday-variant') {
      if (item.kind !== 'torah' || !TORAH.has(book)) { excluded.push(exclude(item, 'Only Torah verses are mapped to the High Holiday melody')); continue; }
      if (!HIGH_HOLIDAY_PAGE.test(item.pageUrl) || !HIGH_HOLIDAY_TITLE.test(item.title)) { excluded.push(exclude(item, 'The page does not name a High Holiday occasion')); continue; }
      melody = 'high-holiday';
    } else {
      const title = MEGILLAH_TITLE.exec(item.title);
      if (item.kind !== 'megillah' || !title || TITLE_BOOK[title[1]] !== book || Number(title[2]) !== Number(chapter) || !MEGILLAH_MELODY[book]) {
        excluded.push(exclude(item, 'The page title does not name this Megillah chapter')); continue;
      }
      melody = MEGILLAH_MELODY[book];
    }
    const key = `${melody}:${item.ref}`;
    if (seen.has(key)) { excluded.push(exclude(item, 'A second recording of the same verse and melody')); continue; }
    seen.add(key);
    // The item id links to the library row, which holds the recording's source id, digest and size; nothing is copied here.
    items.push({ itemId: item.id, melody, kind: item.kind, ref: item.ref, duration: Math.round(item.recordings[0].duration * 1000) / 1000 });
  }
  const summary = {};
  for (const row of items) summary[row.melody] = (summary[row.melody] ?? 0) + 1;
  return { version: 1, generatedBy: 'scripts/shermet-holiday-melodies.mjs', source: CATALOG_FILE, granularity: 'verse', summary, items, excluded };
}

async function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const scratch = await mkdtemp(join(tmpdir(), 'shermet-holiday-'));
  try {
    const { TANAKH_VERSE_COUNTS } = await loadCanonicalReading(scratch);
    const catalog = JSON.parse(await readFile(join(root, CATALOG_FILE), 'utf8'));
    const text = JSON.stringify(mapHolidayMelodies(catalog, TANAKH_VERSE_COUNTS), null, 2) + '\n';
    const target = join(root, HOLIDAY_MELODY_FILE);
    if (process.argv.includes('--check')) {
      const current = await readFile(target, 'utf8').catch(() => '');
      if (current !== text) { console.error(`${HOLIDAY_MELODY_FILE} is out of date; run node scripts/shermet-holiday-melodies.mjs`); process.exitCode = 1; }
      return;
    }
    await writeFile(target, text);
    const mapping = JSON.parse(text);
    console.log(JSON.stringify({ mapped: mapping.items.length, summary: mapping.summary, excluded: mapping.excluded.length }));
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
