"use client";
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { TANAKH_VERSE_COUNTS } from "../../../lib/readings/catalog";
import { normalizeName } from "../../../lib/readings/find-reading";
import { NAMED_READINGS, namedReading } from "../../../lib/readings/named-readings";
import { congregationToday } from "../../../lib/readings/public-shabbat";
import { expandReadingRanges } from "../../../lib/readings/ranges";
import { wholePortionFor } from "../../../lib/readings/verse-selection";
import { weeklyReadingSlug } from "../../../lib/readings/weekly-sources";
import { readingChapters } from "../workspace/study/reading-place-model";
import type { Section, SectionRow } from "../../../lib/readings/sections";
import { standalonePortionAliyot } from "../../../lib/readings/standalone-portion-aliyot";
import { fetchPublicAliyot } from "../print/api";
import { fetchCalendar } from "./calendar-api";
import { readAddress, type ReadTab } from "./urls";
import type { PortionPick } from "../../../lib/print/portions";
import { WeekPassage } from "./week-passage";
import { usePageCache } from "./week-text";
import styles from "./week-home.module.css";

/**
 * The one reading page (Daniel, 2026-12-19, the whole-site rethink): every reading opens with the tabs Overview, Sources, Read and Chant, and a tab
 * with nothing to show does not appear. Overview and Sources are the weekly guide of the portion the reading is, or lies within; Read is the plain
 * pointed Hebrew with English; Chant is the reader with trope colors, recordings, the tikkun and practice. The tab is in the address (`step=`).
 */
export const TAB_LABELS: Readonly<Record<ReadTab, string>> = Object.freeze({ overview: "Overview", sources: "Sources", read: "Read", chant: "Chant" });
const TAB_HELP: Readonly<Record<ReadTab, string>> = Object.freeze({
  overview: "Start with the story, then explore each section, or aliyah.",
  sources: "Browse the guide’s picks or explore all sources by verse.",
  read: "Tap a Hebrew word for help or the book beside a verse for commentary.",
  chant: "Try “Hear verse” when available.",
});
export const TABS_LABEL = "Reading";
const tabId = (tab: ReadTab) => `reading-tab-${tab}`, panelId = (tab: ReadTab) => `reading-panel-${tab}`;

/** The tabs a reading has: Overview and Sources only with a guide (Sources only with a source in it), Read and Chant always. */
export function readingTabs(guide: boolean, sources: boolean): readonly ReadTab[] {
  return [...guide ? ["overview" as const] : [], ...guide && sources ? ["sources" as const] : [], "read", "chant"];
}
/** The tab an address asks for, if the reading has it; else the reading's own first tab (`fallback`): Overview where there is one, else Read. */
export const shownTab = (asked: ReadTab | undefined, tabs: readonly ReadTab[], fallback: ReadTab): ReadTab =>
  asked && tabs.includes(asked) ? asked : tabs.includes(fallback) ? fallback : tabs.includes("overview") ? "overview" : "read";

/** The row of tabs, as one tablist: arrow keys, Home and End move along it; the selected tab is the one tab stop. */
export function ReadingTabs({ tabs, tab, onTab }: { tabs: readonly ReadTab[]; tab: ReadTab; onTab(tab: ReadTab): void }) {
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(tab), count = tabs.length;
    const to = event.key === "ArrowRight" ? (at + 1) % count : event.key === "ArrowLeft" ? (at + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (to === null || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); onTab(tabs[to]); requestAnimationFrame(() => document.getElementById(tabId(tabs[to]))?.focus());
  };
  return <div role="tablist" aria-label={TABS_LABEL} className={styles.tabs} style={{ ["--tab-count" as string]: tabs.length }} onKeyDown={keys} data-testid="reading-tabs">
    {tabs.map(row => <button key={row} type="button" role="tab" id={tabId(row)} aria-controls={panelId(row)} aria-selected={row === tab} tabIndex={row === tab ? 0 : -1}
      className={styles.tab} data-testid={`reading-tab-${row}`} onClick={() => onTab(row)}>{TAB_LABELS[row]}</button>)}
  </div>;
}

/** One quiet orientation line makes the four reading modes legible without an onboarding layer. */
export function ReadingTabHelp({ tab }: { tab: ReadTab }) {
  return <p className={styles.tabHelp} data-tab={tab} data-testid="reading-tab-help">{TAB_HELP[tab]}</p>;
}

/** One tab's panel; Overview, Sources and Read carry the weekly home's mark, so they print as the light page (week-scheme.css). `keep`: once opened it stays drawn (hidden) while another tab is shown, so a chosen verse or an open source survives a look elsewhere. */
export function TabPanel({ which, tab, opened, children }: { which: ReadTab; tab: ReadTab; opened: ReadonlySet<ReadTab>; children: ReactNode }) {
  if (which !== tab && !opened.has(which)) return null;
  return <div role="tabpanel" id={panelId(which)} aria-labelledby={tabId(which)} hidden={which !== tab} className={styles.panel} data-reading-panel={which}
    data-week-home={which === "chant" ? undefined : ""}>{children}</div>;
}
/** The tabs opened so far (Overview, Sources and Read are kept once drawn; Chant is drawn only while it is shown, so its audio stops when left). */
export function useOpened(tab: ReadTab | null) {
  const [opened, setOpened] = useState<ReadonlySet<ReadTab>>(() => new Set(tab === null || tab === "chant" ? [] : [tab]));
  useEffect(() => { if (tab !== null && tab !== "chant") setOpened(current => current.has(tab) ? current : new Set([...current, tab])); }, [tab]);
  return opened;
}

/**
 * The regular weekly portion a passage is, or lies within, with its guide: its slug and name, its verses, and (from the calendar) the Shabbat it is
 * next read on and that Shabbat's aliyot. `known`: the page already has them (a Shabbat's own reading). Null for a passage in no regular portion.
 */
export type PortionPlace = Readonly<{ slug: string; name: string; ref: string; verses: readonly string[]; date: string | null; rows: readonly SectionRow[] | null; settled: boolean }>;
export function portionOf(kind: "torah" | "haftarah", verses: readonly string[]): { slug: string; name: string; ref: string } | null {
  if (kind !== "torah" || !verses.length) return null;
  const found = wholePortionFor("torah", verses);
  const reading = found ? NAMED_READINGS.find(row => row.group === "parashah" && weeklyReadingSlug(row.slug) && row.passages.some(item => item.kind === "torah" && item.ref === found.ref)) : undefined;
  return reading && found ? { slug: reading.slug, name: reading.name, ref: found.ref } : null;
}
/** A regular portion by its slug (a named reading, or a Shabbat's parashah). */
export function portionBySlug(slug: string | null): { slug: string; name: string; ref: string } | null {
  const reading = slug && weeklyReadingSlug(slug) ? namedReading(slug) : null, ref = reading?.passages.find(row => row.kind === "torah")?.ref;
  return reading && ref ? { slug: reading.slug, name: reading.name, ref } : null;
}

export function usePortionPlace(portion: { slug: string; name: string; ref: string } | null, known?: { date: string; rows: readonly SectionRow[] | null; settled: boolean; verses?: readonly string[] } | null): PortionPlace | null {
  const slug = portion?.slug ?? null, ref = portion?.ref ?? null;
  const verses = useMemo(() => { if (known?.verses) return known.verses; try { return ref ? expandReadingRanges(ref.split("; "), "torah", TANAKH_VERSE_COUNTS) : []; } catch { return []; } }, [ref, known?.verses]);
  const [found, setFound] = useState<{ slug: string; date: string | null; rows: readonly SectionRow[] | null } | null>(null);
  const lookup = slug !== null && !known;
  useEffect(() => {
    if (!lookup || !slug || !portion) return;
    const controller = new AbortController(), today = congregationToday(), name = normalizeName(portion.name);
    setFound(null);
    // The next Shabbat this portion is read on its own: its aliyot are this portion's sections. A double, or a portion past the calendar, has none.
    fetchCalendar(controller.signal).then(rows => {
      const date = rows.find(row => row.date >= today && row.name !== null && normalizeName(row.name) === name)?.date ?? null;
      if (controller.signal.aborted) return;
      if (!date) { setFound({ slug, date: null, rows: standalonePortionAliyot(slug) }); return; }
      return fetchPublicAliyot(date, controller.signal).then(value => { if (!controller.signal.aborted) setFound({ slug, date, rows: value?.full ?? null }); });
    }).catch(() => { if (!controller.signal.aborted) setFound({ slug, date: null, rows: null }); });
    return () => controller.abort();
  }, [lookup, slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!portion) return null;
  if (known) return { ...portion, verses, date: known.date, rows: known.rows, settled: known.settled };
  const mine = found?.slug === portion.slug ? found : null;
  return { ...portion, verses, date: mine?.date ?? null, rows: mine?.rows ?? null, settled: Boolean(mine) };
}
/** The portion's own page: the Shabbat it is next read on when the calendar knows it, else the named reading. */
export const portionAddress = (place: PortionPlace, step?: ReadTab, options: { pick?: PortionPick; verse?: string } = {}) => {
  const verse = options.verse ? place.verses.indexOf(options.verse) + 1 || null : null;
  return place.date ? readAddress({ mode: "week", date: place.date, kind: null }, { step, pick: options.pick, verse })
    : readAddress({ mode: "named", slug: place.slug, passage: 1 }, { step, verse });
};

/** Read's verses, drawn for one source: the chosen-verse reader with this source's own page cache. */
export function ReadPanel(props: Omit<Parameters<typeof WeekPassage>[0], "fetchPage">) {
  const fetchPage = usePageCache(props.source);
  return props.sections.length ? <WeekPassage {...props} fetchPage={fetchPage} /> : <p role="status">Loading the reading…</p>;
}

/**
 * The sections Read chooses in: the aliyot where the calendar gives them; otherwise the passage whole when it is short, or by chapter.
 * `label` names a whole passage ("Isaiah 40:27–41:16").
 */
const WHOLE_UP_TO = 60;
export function readSections(verses: readonly string[], aliyot: readonly Section[], label: string): readonly Section[] {
  if (aliyot.length) return aliyot;
  if (!verses.length) return [];
  if (verses.length <= WHOLE_UP_TO) return [{ n: "all", label, start: 0, end: verses.length }];
  const chapters = readingChapters(verses);
  return chapters.map((row, at) => {
    const start = verses.indexOf(row.first), end = at + 1 < chapters.length ? verses.indexOf(chapters[at + 1].first) : verses.length;
    return { n: `c${at + 1}`, label: row.label, start, end };
  });
}
