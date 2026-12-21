import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { createShermetAudio, runtimeShermetAudio } from "../../src/server/shermet-audio/service";
import { HOLIDAY_RECORDINGS, holidayKey, holidayRecordingIndex } from "../../src/server/shermet-audio/holiday";
import { createShermetPlayback } from "../../src/components/portal/workspace/study/shermet-playback";
import { createPreferredReadingPlayback } from "../../src/components/portal/workspace/study/preferred-reading-playback";
import type { ReadingPlaybackState, ReadingSelection } from "../../src/components/portal/workspace/study/main-playback";
import { holidayAudioPath, holidayMelodyFor, holidayRecordingFor, occasionSlug, parseHolidayRecordings, HOLIDAY_MELODY_LABEL } from "../../src/lib/reference-audio/holiday-melody";
import { packAssetAllowed } from "../../src/lib/offline/policy";
import { parseOwnerAnswer } from "../../src/lib/offline/packer";
import { parseShermetHolidayManifest } from "../../src/lib/reference-audio/shermet-manifest";
import { parseRecordingCoverage } from "../../src/components/portal/workspace/reading-recording-coverage";
import type { ReferenceAudioElement } from "../../src/lib/reference-audio/playback";

// Synthetic bytes only: no human recording is used by a repository test.
const bytes = Buffer.from("synthetic holiday recording bytes"), sha256 = createHash("sha256").update(bytes).digest("hex");
const synthetic = new Map([[holidayKey("high-holiday", "Genesis 22:1"), { melody: "high-holiday" as const, kind: "torah" as const, ref: "Genesis 22:1", itemId: "sr_" + "a".repeat(32), sourceId: 77, sha256, bytes: bytes.length, mimeType: "audio/mpeg" as const }]]);
const audioRequest = (query: Record<string, string>) => new Request(`http://localhost/api/shermet-audio?${new URLSearchParams(query)}`);
const recordings = parseHolidayRecordings([{ melody: "high-holiday", ref: "Genesis 22:1" }, { melody: "megillah-esther", ref: "Esther 1:1" }]);

describe("the occasion decides the melody", () => {
  it("plays Genesis 22 in the High Holiday melody on Rosh Hashanah and in the ordinary one in Vayera", () => {
    expect(occasionSlug("Rosh Hashana II")).toBe("rosh-hashana-ii");
    expect(holidayRecordingFor("rosh-hashana-ii", "Genesis 22:1", recordings)).toBe("high-holiday");
    for (const occasion of ["vayera", null, undefined, "simchat-torah"]) expect(holidayRecordingFor(occasion, "Genesis 22:1", recordings)).toBeNull();
    // A Rosh Hashanah verse no holiday recording covers keeps the ordinary recording.
    expect(holidayRecordingFor("rosh-hashana-ii", "Genesis 22:20", recordings)).toBeNull();
    // A Megillah is its own melody on any occasion; it has no ordinary recording to fall back to.
    expect(holidayMelodyFor(null, "Esther 1:1")).toBe("megillah-esther");
    expect(holidayMelodyFor(null, "Lamentations 1:1")).toBe("eicha");
    expect(new Set(Object.values(HOLIDAY_MELODY_LABEL)).size).toBe(3);
  });
  it("maps the library's High Holiday Torah verses and every Megillah verse at verse level", () => {
    const melodies = (melody: string) => [...HOLIDAY_RECORDINGS.values()].filter(row => row.melody === melody);
    expect(melodies("high-holiday").map(row => row.ref)).toEqual(expect.arrayContaining(["Genesis 22:1", "Genesis 22:19", "Genesis 1:1", "Deuteronomy 30:20"]));
    expect(melodies("high-holiday").every(row => row.kind === "torah")).toBe(true);
    expect(melodies("megillah-esther")).toHaveLength(167);
    expect(melodies("eicha")).toHaveLength(154);
    // An item id that does not name the same verse in the library grants nothing.
    const [row] = melodies("high-holiday");
    expect(holidayRecordingIndex({ version: 1, items: [{ itemId: row.itemId, melody: "high-holiday", kind: "torah", ref: "Genesis 22:2" }] }, []).size).toBe(0);
    expect(parseHolidayRecordings([{ melody: "festival", ref: "Genesis 22:1" }]).size).toBe(0);
  });
});

describe("holiday audio on the server", () => {
  it("serves exactly one allow-listed verse and melody, digest-checked, and nothing else", async () => {
    const calls: string[] = [];
    const fetcher: typeof fetch = async url => { calls.push(String(url)); return new Response(bytes); };
    const api = createShermetAudio(undefined, true, fetcher, synthetic);
    const ok = await api.audio(audioRequest({ ref: "Genesis 22:1", melody: "high-holiday" }));
    expect(ok.status).toBe(200); expect(calls).toEqual(["https://images.shulcloud.com/14396/77.mp3"]);
    for (const query of [{ ref: "Genesis 22:2", melody: "high-holiday" }, { ref: "Genesis 22:1", melody: "festival" }, { ref: "Genesis 22:1", melody: "megillah-esther" }])
      expect((await api.audio(audioRequest(query))).status).toBe(404);
    expect((await api.audio(new Request("http://localhost/api/shermet-audio?ref=Genesis+22%3A1&melody=high-holiday&melody=high-holiday"))).status).toBe(404);
    expect((await api.audio(new Request("http://localhost/api/shermet-audio?ref=Genesis+22%3A1&melody=high-holiday&extra=1"))).status).toBe(404);
    expect(await (await api.catalog(new Request("http://localhost/catalog"))).json()).toMatchObject({ holiday: [{ melody: "high-holiday", ref: "Genesis 22:1" }] });
    const manifest = await (await api.catalog(new Request("http://localhost/catalog?format=manifest"))).json();
    expect(parseShermetHolidayManifest(manifest)).toEqual([{ melody: "high-holiday", kind: "torah", ref: "Genesis 22:1", sha256, bytes: bytes.length, mimeType: "audio/mpeg" }]);
    // Changed bytes upstream are refused.
    const changed = createShermetAudio(undefined, true, async () => new Response("other bytes"), synthetic);
    expect((await changed.audio(audioRequest({ ref: "Genesis 22:1", melody: "high-holiday" }))).status).toBe(404);
  });
  it("follows the copy switch: CANTOR_RECORDINGS=false offers no holiday melody", async () => {
    const off = runtimeShermetAudio({ BETTER_AUTH_URL: "https://other.example.test", CANTOR_RECORDINGS: "false" });
    expect((await (await off.catalog(new Request("http://localhost/catalog"))).json()).holiday).toEqual([]);
    expect((await off.audio(audioRequest({ ref: "Genesis 22:1", melody: "high-holiday" }))).status).toBe(404);
    expect(off.holidayMelodies("rosh-hashana-ii", ["Genesis 22:1"]).size).toBe(0);
    const fork = runtimeShermetAudio({ BETTER_AUTH_URL: "https://other.example.test" });
    expect((await (await fork.catalog(new Request("http://localhost/catalog"))).json()).holiday.length).toBe(HOLIDAY_RECORDINGS.size);
    expect([...fork.holidayMelodies("rosh-hashana-ii", ["Genesis 22:1", "Genesis 22:24"])]).toEqual([["Genesis 22:1", "high-holiday"]]);
    expect(fork.holidayMelodies("vayera", ["Genesis 22:1"]).size).toBe(0);
  });
});

function fakeAudio(fail = false, played: string[] = []) {
  const events = new Map<string, EventListener>();
  const audio = { src: "", preload: "", duration: 4, currentTime: 0, ended: false, playbackRate: 1, preservesPitch: true,
    play: async () => { played.push(audio.src); if (fail) (events.get("error") as EventListener | undefined)?.(new Event("error")); }, pause() {}, load() {}, removeAttribute() { audio.src = ""; },
    addEventListener: (name: string, listener: EventListener) => { events.set(name, listener); }, removeEventListener: (name: string) => { events.delete(name); },
  } as unknown as ReferenceAudioElement & { ended: boolean; src: string };
  return audio;
}

describe("the reader's fallback order", () => {
  it("plays the holiday melody first, the ordinary recording for a word drill, and the ordinary recording when the holiday one fails", async () => {
    const sources: string[] = [], timing: string[] = [];
    const made = [fakeAudio(true, sources), fakeAudio(false, sources)];
    const player = createShermetPlayback({ verses: [{ ref: "Genesis 22:1" }], available: new Set(["Genesis 22:1"]), canContinue: () => true,
      holiday: ref => holidayRecordingFor("rosh-hashana-ii", ref, recordings), onState() {}, onActiveWord() {},
      timed: { timing: async () => { timing.push("timing"); return null; }, clip: async () => null },
      audio: () => made.shift()! });
    await player.select(0); await new Promise(resolve => setTimeout(resolve, 0));
    // The holiday file failed before it sounded: the ordinary recording took over, and only it asks for word timing.
    expect(sources).toEqual([holidayAudioPath("Genesis 22:1", "high-holiday"), "/api/shermet-audio?ref=Genesis+22%3A1"]);
    expect(player.state.melody).toBeUndefined(); expect(player.state.playback.status).toBe("playing");
    expect(timing).toEqual(["timing"]);
    const fresh = createShermetPlayback({ verses: [{ ref: "Genesis 22:1" }], available: new Set(["Genesis 22:1"]), canContinue: () => true,
      holiday: ref => holidayRecordingFor("rosh-hashana-ii", ref, recordings), onState() {}, onActiveWord() {}, audio: () => fakeAudio() });
    await fresh.select(0);
    expect(fresh.state.melody).toBe("high-holiday"); expect(fresh.state.playback.status).toBe("playing"); expect(fresh.state.playback.wordsReady).toBe(false);
    await fresh.select(0, 0); expect(fresh.state.melody).toBeUndefined();
    player.dispose(); fresh.dispose();
  });
  it("gives a Megillah verse, which has no ordinary recording, the cantor's recording before PocketTorah", async () => {
    const initial: ReadingPlaybackState = { verse: null, selection: "verse", suspended: false, timingHeld: false, playback: { status: "idle", selection: "verse", repeat: false, speed: 1, speedSupported: true, wordsReady: false, wordCount: 0, retryPlay: false } };
    const factory = () => (input: { onState(state: ReadingPlaybackState): void }) => {
      let state = initial;
      return { get state() { return state; }, async select(index: number, selection: ReadingSelection = "verse") { state = { ...initial, verse: index, selection }; input.onState(state); }, async play() {}, pause() {}, suspend() {}, setRepeat() {}, setSpeed() {}, dispose() {} };
    };
    const make = (holiday?: (ref: string) => ReturnType<typeof holidayRecordingFor>) => createPreferredReadingPlayback({ preference: "shermet", verses: [{ ref: "Esther 1:1", readingText: "", wordCount: 2 }],
      available: () => new Set(), holiday, canContinue: () => true, load: async () => { throw new Error("Unused"); }, onState() {}, onActiveWord() {} }, { pockettorah: factory(), shermet: factory() });
    const gains = make(ref => holidayRecordingFor(null, ref, recordings));
    await gains.select(0); expect(gains.state.source).toBe("shermet"); expect(gains.state.fallback).toBeUndefined();
    await gains.select(0, 1); expect(gains.state.source).toBe("pockettorah");
    const before = make();
    await before.select(0); expect(before.state.source).toBe("pockettorah"); expect(before.state.fallback).toBe("missing");
    gains.dispose(); before.dispose();
  });
});

describe("offline and tutor boundaries", () => {
  it("lets a pack hold a holiday verse only by its exact address", () => {
    expect(packAssetAllowed(holidayAudioPath("Genesis 22:1", "high-holiday"))).toBe(true);
    for (const asset of ["/api/shermet-audio?ref=Genesis+22%3A1&melody=festival", "/api/shermet-audio?melody=high-holiday&ref=Genesis+22%3A1",
      "/api/shermet-audio?ref=Genesis+22%3A1&melody=high-holiday&melody=eicha", "/api/shermet-audio/timing?ref=Genesis+22%3A1&melody=high-holiday",
      "/api/shermet-audio?ref=Genesis+22%3A1-2&melody=high-holiday", "/api/shermet-audio?melody=high-holiday"]) expect(packAssetAllowed(asset)).toBe(false);
  });
  it("takes an owner pack's occasion only when it chooses a holiday melody", () => {
    const owner = "A".repeat(43), body = (extra: Record<string, unknown>) => ({ owner, packs: [{ kind: "torah", ref: "Genesis 22:1-19", name: null, ...extra }] });
    expect(parseOwnerAnswer(200, body({ occasion: "rosh-hashana-ii" }))).toMatchObject({ state: "owner", packs: [{ occasion: "rosh-hashana-ii" }] });
    for (const occasion of ["vayera", "", 1, null]) expect(parseOwnerAnswer(200, body({ occasion }))).toEqual({ state: "unknown" });
  });
  it("reads a tutor's coverage row that names its melody", () => {
    const row = { ref: "Genesis 22:1", verse: "shermet", word: "shermet" };
    expect(parseRecordingCoverage({ status: "checked", verses: [{ ...row, melody: "high-holiday" }] }, ["Genesis 22:1"])).toEqual({ status: "checked", verses: [{ ...row, melody: "high-holiday" }] });
    expect(() => parseRecordingCoverage({ status: "checked", verses: [{ ...row, melody: "festival" }] }, ["Genesis 22:1"])).toThrow();
    expect(() => parseRecordingCoverage({ status: "checked", verses: [{ ...row, verse: "pockettorah", melody: "high-holiday" }] }, ["Genesis 22:1"])).toThrow();
  });
});
