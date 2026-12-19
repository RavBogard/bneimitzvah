import { createHash } from "node:crypto";
import type { BrowserContext, Page, Route } from "@playwright/test";
import course from "../src/lib/learn/lessons.json";
import { studyRangePlan } from "../src/components/portal/workspace/study/api";
import { studyEditions } from "../src/components/portal/workspace/study/credits";
import { projectStudyVerse } from "../src/lib/hebrew/study-tokens";
import { WORD_AID_SCHEMA } from "../src/lib/hebrew/word-aids";
import { WORD_DETAILS_ATTRIBUTION, WORD_DETAILS_SCHEMA } from "../src/lib/hebrew/word-details";
import { expandReadingRanges } from "../src/lib/readings/ranges";
import { TANAKH_VERSE_COUNTS } from "../src/lib/readings/catalog";
import { REFERENCE_ATTRIBUTION } from "../src/lib/reference-audio/contract";
import { SHORT_SOURCE_ATTRIBUTION } from "../src/lib/reference-audio/short-source";

/**
 * Synthetic public data for the course, served by route fulfilment to the built production server.
 * Verses are invented syllables carrying real cantillation codepoints. Where a lessons.json example
 * names a verse, only that example's own edge words (already in lessons.json) are placed at its edges,
 * so the app's drift check keeps the example; every other word is invented. Audio is a generated tone
 * as 8 kHz PCM, served as the short clip; nothing here is a recording or a passage of scripture.
 */
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const CP: Record<string, string> = { mercha: "֥", munach: "֣", tipcha: "֖", etnachta: "֑", "zakef-katan": "֔", revia: "֗", tevir: "֛", darga: "֧",
  pashta: "֙", mahpach: "֤", segol: "֒", zarka: "֮", pazer: "֡", "telisha-ketana": "֩", kadma: "֨", geresh: "֜", "zakef-gadol": "֕",
  yetiv: "֚", gershayim: "֞", "telisha-gedola": "֠", "munach-legarmeh": "֣" };
const CLOSE: Record<string, string> = { etnachta: CP.etnachta, zakef: CP["zakef-katan"], revia: CP.revia, tevir: CP.tevir, segol: CP.segol, azla: CP.geresh, "telisha-ketana": CP["telisha-ketana"], pazer: CP.pazer, "zakef-gadol": CP["zakef-gadol"] };
const SYL = ["בָּ", "גַ", "דָ", "הַ", "זָ", "חַ", "טָ", "כָּ", "לַ", "מָ", "נַ", "סָ"];
const word = (accent: string, n: number) => `${SYL[n % SYL.length]}${accent}${SYL[(n + 3) % SYL.length]}`;
const ending = (n: number) => `${SYL[n % SYL.length]}ֽ${SYL[(n + 5) % SYL.length]}׃`;
/** The guided beginner examples have five invented units: mercha, tipcha, etnachta, tipcha, sof pasuk. */
const GUIDED_ENDING_REFS = new Set(["Genesis 42:26", "Numbers 33:5"]);
type Example = { ref: string; words: [number, number]; firstWord: string; lastWord: string; tropes?: string[]; phrases?: { family: string; words: [number, number] }[] };

type LookWord = { ref: string; word: number; text: string };
const TORAH_BOOKS = ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy"];
/** The look-alike words (lessons.json lookAlikes, 1.6) placed on one verse: each a single word of lessons.json, at its own place. */
function lookWords(ref: string, kind: string): LookWord[] {
  const pairs = Object.values((course as unknown as { lookAlikes: Record<string, { examples: { a: LookWord; b: LookWord }[] }> }).lookAlikes);
  const melody = (r: string) => TORAH_BOOKS.includes(r.replace(/ \d+:\d+$/, "")) ? "torah" : "haftarah";
  return pairs.flatMap(pair => pair.examples.flatMap(example => [example.a, example.b])).filter(side => side.ref === ref && melody(side.ref) === kind);
}
// Signs that lead into a closing word: the invented word after one of them closes a zakef phrase, so the verse stays well formed.
const LEADS = [CP.pashta, CP.yetiv, CP.mahpach, CP.kadma, CP.munach, CP.mercha];
const leads = (text: string | undefined) => !!text && LEADS.some(cp => text.includes(cp)) && !text.includes(CP["zakef-katan"]) && !text.includes(CP.geresh);
/** The invented text of one verse, consistent with every lessons.json example and look-alike word on it. */
export function syntheticWords(ref: string, kind: string): string[] {
  if (kind === "torah" && GUIDED_ENDING_REFS.has(ref)) return [word(CP.mercha, 0), word(CP.tipcha, 1), word(CP.etnachta, 2), word(CP.tipcha, 3), ending(4)];
  const examples = (course.lessons as unknown as { melody: string; examples: Example[] }[]).filter(l => l.melody === kind).flatMap(l => l.examples).filter(e => e.ref === ref);
  const looks = lookWords(ref, kind);
  if (!examples.length && !looks.length) return [word(CP.mercha, 0), word(CP.tipcha, 1), word(CP.mercha, 2), word(CP.etnachta, 3), word(CP.munach, 4), word(CP["zakef-katan"], 5), word(CP.mercha, 6), word(CP.tipcha, 7), ending(8)];
  const units = new Map<number, string>();
  // Keep the catalogue's edge words and supply the interior tipcha accents for the two guided verses.
  if ((ref === "Exodus 25:8" || ref === "Numbers 24:5") && kind === "torah") {
    units.set(1, word(CP.tipcha, 1));
    units.set(3, word(CP.tipcha, 3));
  }
  for (const e of examples) { units.set(e.words[0], e.firstWord); units.set(e.words[1], e.lastWord); }
  for (const l of looks) if (!units.has(l.word)) units.set(l.word, l.text);
  for (const e of examples) {
    for (let k = e.words[0] + 1; k < e.words[1]; k++) {
      if (units.has(k)) continue;
      const trope = e.tropes?.[k - e.words[0]], end = e.phrases?.find(p => p.words[1] === k);
      units.set(k, word(end ? CLOSE[end.family] ?? CP.mercha : trope && CP[trope] ? CP[trope] : CP.mercha, k));
    }
    if (e.words[0] > 0 && !units.has(e.words[0] - 1)) units.set(e.words[0] - 1, word(CP["zakef-katan"], e.words[0] - 1));
  }
  // A pashta, yetiv or mahpach look-alike word with no word after it gets a zakef to close on.
  for (const l of looks) if (leads(l.text) && !units.has(l.word + 1) && !l.text.includes(CP.kadma)) units.set(l.word + 1, word(CP["zakef-katan"], l.word + 1));
  const count = Math.max(...units.keys()) + 1, out = Array.from({ length: count }, (_, k) => units.get(k) ?? word(CP.mercha, k));
  if (!out.at(-1)!.endsWith("׃")) out.push(word(CP.tipcha, count), ending(count + 1));
  return out;
}
function hebrew(words: string[]) { const text = words.join(" ").normalize("NFC"); return { text, readingText: text, segments: [{ kind: "text" as const, text }], paragraphAfter: null }; }
const RATE = 8000, STEP = 0.4, START = 1;
/** A tone as 16-bit mono PCM WAV: decodable by the browser, a test signal only. */
function tone(frames: number, pitch: number): Buffer {
  const data = Buffer.alloc(44 + frames * 2);
  data.write("RIFF", 0); data.writeUInt32LE(36 + frames * 2, 4); data.write("WAVE", 8); data.write("fmt ", 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write("data", 36); data.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * pitch * i / RATE) * 6000), 44 + i * 2);
  return data;
}
const ASSET = "ra_" + "4".repeat(32);
export function syntheticCourseRoutes() {
  const clips = new Map<string, Buffer>(), seen: string[] = [];
  function resolution(ref: string, kind: string) {
    const h = hebrew(syntheticWords(ref, kind)), projection = projectStudyVerse(ref, h);
    if (projection.status !== "ready") throw Error("Synthetic projection refused");
    const count = projection.projection.words.length, end = START + count * STEP + 0.2;
    const first = Math.floor(START * RATE), frames = Math.ceil(end * RATE) - first, bytes = tone(frames, 300 + (sha(ref).charCodeAt(0) % 8) * 20), hash = sha(bytes);
    clips.set(`/reference-audio/short-v1/${hash}.mp3`, bytes);
    const starts = Array.from({ length: count }, (_, i) => START + i * STEP), ends = starts.map(s => s + STEP * 0.9);
    return { h, short: { schema: "reference-resolution/short-v1",
      verse: { schema: "reference-verse/v1", ref, table: kind, playback: { status: "ready", asset: ASSET, clip: { start: START, end } },
        words: { status: "ready", readingTextSha256: sha(h.readingText), starts, ends }, attribution: REFERENCE_ATTRIBUTION },
      source: { schema: "reference-short-source/v1", id: "rs_" + hash, parent: { asset: ASSET, sha256: "b".repeat(64), bytes: 1000 }, sha256: hash, bytes: bytes.length, path: `/reference-audio/short-v1/${hash}.mp3`,
        codec: "mp3", bitrate: 64000, sampleRate: RATE, channels: 1, presentationFrames: frames, origin: { firstFrame: first, parentRate: RATE }, attributionVersion: SHORT_SOURCE_ATTRIBUTION.version } } };
  }
  const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  /** A page, or a whole context (the offline browser test: a context also routes the service worker's own requests). */
  async function install(page: Pick<Page | BrowserContext, "route" | "addInitScript">, week: { date?: string; torah?: string | null } = {}) {
    // All text, timelines and native media in this fixture describe synthetic
    // PocketTorah assets. Do not mix live Shermet metadata into the same refs.
    await page.route("**/api/shermet-audio/catalog*", route => json(route, new URL(route.request().url()).searchParams.get("format") === "manifest" ? { recordings: [] } : { refs: [] }));
    await page.route("**/api/shermet-audio/timing?*", route => json(route, { timing: null }));
    await page.route("**/api/shermet-library?*", route => json(route, { items: [], nextOffset: null }));
    await page.route("**/api/public/**", async route => {
      const url = new URL(route.request().url()), q = url.searchParams; seen.push(url.pathname + url.search);
      const kind = q.get("kind") ?? "torah";
      if (url.pathname === "/api/public/manifest") return route.fulfill({ status: 200, contentType: "application/manifest+json", body: JSON.stringify({ id: "/", name: "CRC Torah", short_name: "CRC Torah", start_url: "/", scope: "/", display: "standalone", icons: [] }) });
      if (url.pathname === "/api/public/reading" && q.has("ref")) {
        // "Any reading" by ref: the passage's paging (the installed app's packer asks for it).
        const ref = q.get("ref")!, ranges = ref.split("; "), total = expandReadingRanges(ranges, kind as "torah", TANAKH_VERSE_COUNTS).length, pages = [];
        for (let offset: number | null = 0; offset !== null;) { const plan = studyRangePlan(ranges, kind as "torah", offset); pages.push({ offset, first: plan.refs[0], last: plan.refs.at(-1)! }); offset = plan.nextOffset; }
        return json(route, { ref, kind, passage: { kind, ranges, verseCount: total, pages }, listening: { pocketTorah: true } });
      }
      if (url.pathname === "/api/public/reading") {
        const date = q.get("date")!, range = week.torah === undefined ? "Genesis 12:1-8" : week.torah;
        const passage = range && { kind: "torah", ranges: [range], verseCount: expandReadingRanges([range], "torah", TANAKH_VERSE_COUNTS).length, pages: [{ offset: 0, ...(() => { const plan = studyRangePlan([range], "torah", 0); return { first: plan.refs[0], last: plan.refs.at(-1)! }; })() }] };
        return json(route, { date, parashah: "Synthetic", torah: passage, haftarah: null, fetchedAt: 0, listening: { pocketTorah: true } });
      }
      // By date (the weekly reader) the passage is this week's synthetic Torah reading; the body echoes the key that named it.
      const weekRange = week.torah === undefined ? "Genesis 12:1-8" : week.torah;
      const ref = q.get("ref") ?? (q.has("date") && kind === "torah" ? weekRange : null); if (!ref) return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      const echo = q.has("date") ? { date: q.get("date") } : { ref };
      if (url.pathname === "/api/public/word-aids" || url.pathname === "/api/public/word-details") {
        // The word card's routes: a synthetic gloss for every word, and no syllable analysis.
        const at = Number(q.get("verse")), member = expandReadingRanges(ref.split("; "), kind as "torah", TANAKH_VERSE_COUNTS)[at];
        if (!member) return route.fulfill({ status: 400, contentType: "application/json", body: "{}" });
        if (url.pathname === "/api/public/word-aids") return json(route, { kind, ...echo, verse: at, wordAids: { schema: WORD_AID_SCHEMA, ref: member, status: "unavailable", reason: "analysis-unavailable" } });
        const projection = projectStudyVerse(member, hebrew(syntheticWords(member, kind)));
        if (projection.status !== "ready") throw Error("Synthetic projection refused");
        return json(route, { kind, ...echo, verse: at, wordDetails: { schema: WORD_DETAILS_SCHEMA, ref: member, wordIndex: Number(q.get("word")), status: "ready",
          readingTextSha256: sha(projection.projection.readingText.normalize("NFC")), wordCount: projection.projection.words.length, attribution: WORD_DETAILS_ATTRIBUTION,
          occurrence: { gloss: `Synthetic gloss for word ${Number(q.get("word")) + 1}`, grammar: { status: "unavailable", reason: "unrecognized-code" } }, dictionary: [] } });
      }
      const offset = Number(q.get("offset")), ranges = ref.split("; "), plan = studyRangePlan(ranges, kind as "torah", offset), total = expandReadingRanges(ranges, kind as "torah", TANAKH_VERSE_COUNTS).length;
      const rows = plan.refs.map(r => resolution(r, kind));
      if (url.pathname === "/api/public/text") return json(route, { kind, ...echo, offset, nextOffset: plan.nextOffset, totalVerses: total, translation: { key: "jps2023", status: "unavailable" },
        verses: plan.refs.map((r, i) => ({ ref: r, english: null, hebrew: rows[i].h })),
        chapters: plan.chapters.map(c => ({ ref: c.ref, sefariaUrl: c.url, fetchedAt: 0, hash: "c".repeat(64), editions: [studyEditions.mam] })) });
      if (url.pathname === "/api/public/reference/short") return json(route, { kind, ...echo, page: { offset, nextOffset: plan.nextOffset, totalVerses: total, references: rows.map(r => r.short) } });
      return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
    });
    await page.route("**/reference-audio/short-v1/*", route => {
      const body = clips.get(new URL(route.request().url()).pathname);
      return body ? route.fulfill({ status: 200, headers: { "content-type": "audio/mpeg", "content-length": String(body.length) }, body }) : route.abort();
    });
    await page.addInitScript(() => {
      const target = window as unknown as { learnPlays: string[] }; target.learnPlays = [];
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { if (this.src.startsWith("blob:")) target.learnPlays.push(this.src); return play.call(this); };
    });
  }
  return { install, seen };
}
