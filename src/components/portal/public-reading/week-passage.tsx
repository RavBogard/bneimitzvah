"use client";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { StudyPage } from "../workspace/study/api";
import { firstWordKey, StudyHebrew } from "../workspace/study/annotations";
import { WordGroup } from "../workspace/study/word-group";
import { tapWord } from "../workspace/study/word-nav";
import type { WordPanelHost } from "../workspace/study/word-panel";
import { StudyCredits } from "../workspace/study/credits";
import { StudyRows } from "../workspace/study/study-rows";
import type { VerseChoiceView } from "../workspace/study/verse-choice";
import { useVersePanelOpener, useWordCardOpener, VersePanelScope, WordPanelSource } from "../workspace/study/verse-panel";
import { NextSection } from "../workspace/study/next-section";
import { textSizes, useReadingPrefs, useSetReadingPrefs } from "../workspace/reading-prefs";
import { SectionTabs, Sheet } from "../../ui";
import { canonicalReadingRef } from "../../../lib/readings/reading-ref";
import { labelsIn, sectionIndexAt, type Section } from "../../../lib/readings/sections";
import { extendSelection, selectionLine, selectionRanges, selectionRef } from "../../../lib/readings/verse-selection";
import { printAddress } from "../../../lib/print/print-address";
import { fetchPublicWordAids, fetchPublicWordDetails, type PublicSource } from "./api";
import { RATE_LIMITED_MESSAGE } from "./rate-limited";
import { readWeekPassage, rememberWeekPassage } from "./week-api";
import { useRun } from "./week-text";
import { ReadCommentariesProvider, useReadCommentaries } from "./read-commentaries";
import styles from "./week-home.module.css";

/** A place the Reading step is asked to open at: an aliyah (from Overview) or one verse (from a source or a link). `seq` makes each ask new. */
export type ReadingRequest = Readonly<{ seq: number; section?: string; verse?: string; mode?: "section" | "choose" }>;

/** The words of the Reading step (house voice, Daniel 2026-11-17: the lead decides small wording). */
export const READING_STRINGS = Object.freeze({
  instruction: "Optional: tap a first verse, then a last verse, to focus your practice.",
  choosingHelp: "The full reading is still here when you are done.",
  from: (ref: string) => `From ${ref}. Tap a last verse.`,
  useAll: (label: string) => `Use all of ${label}`,
  justThis: "Just this verse",
  keep: (line: string) => `Keep ${line}`,
  change: "Choose verses",
  print: "Print",
  /** The one button beside the aliyah stepper (2026-12-20 B): its sheet holds Commentaries, Print, Choose verses, Text size and the rest. */
  options: "Options",
  size: "Text size",
  compare: "Compare translations",
  commentaries: "Commentaries",
  printPassage: "Print passage",
  printStarred: "Print with starred sources",
  copyLink: "Copy link to this passage",
  copied: "Link copied",
  linkField: "Link to this passage",
  /** The marker beside a verse with sources in the guide, and its open list's Close. */
  sourcesOn: (n: number, ref: string) => `${n === 1 ? "1 source" : `${n} sources`} on ${ref}`,
  sourcesTitle: "Sources on",
  close: "Close",
});

/** The guide's sources by verse, from the home: how many a verse has, and its cards (drawn under the verse while open). */
export type VerseSources = Readonly<{ count(verse: string): number; render(verse: string): ReactNode }>;

/**
 * Read, on the one reading page (2026-12-19): the first natural section opens first; choosing a short focus (tap a first verse, then a last; the first tap holds across sections) is optional.
 * The chosen verses stay big and clean, with the aliyah stepper and one Options button (Commentaries, Print, Choose verses, Text size and the rest). A Shabbat's portion keeps the passage on this device for
 * the week (`storeDate`); a reading that is a fixed range (`whole`: a haftarah, a holiday's passage, chosen verses, a saved reading) opens with
 * its own verses already chosen. The selection is the reader's own model (verse-selection.ts, drawn through Study's VerseChoiceView), with a fixed
 * first-then-last rule.
 */
export function WeekPassage({ kind = "torah", storeDate, readingDate, scope, whole = null, source, allVerses, sections, fetchPage, request, initialPassage, onChosen, onSectionShown, onPassage, linkFor, picker, saveButton, commentaries, starred, starredRefs = [] }: {
  kind?: "torah" | "haftarah";
  /** The Shabbat whose chosen verses are kept on this device (a week's Torah only); null keeps nothing. */
  storeDate: string | null;
  /** The preparation date print and links carry, if any. */ readingDate?: string;
  /** A key for this reading's word cards. */ scope: string;
  /** The passage shown chosen when nothing else is (the reading's own verses, when it is a fixed range). */ whole?: string | null;
  /** The address of a chosen passage, for Copy link. */ linkFor(passage: string): string;
  /** The Portion control (a Shabbat's Torah), drawn in the choosing bar. */ picker?: ReactNode;
  source: PublicSource; allVerses: readonly string[]; sections: readonly Section[]; fetchPage(offset: number): Promise<StudyPage>;
  /** `initialPassage` is a passage link's (or the way back from sign-in's): it wins over the passage kept on this device, and becomes the kept one. */
  request: ReadingRequest | null; initialPassage: string | null;
  /** Told when a passage is chosen, so the page drops a verse or aliyah from its address. */
  onChosen(): void;
  onSectionShown?(section: string): void;
  /** Told the passage shown chosen (null while choosing), so the address can carry it. */
  onPassage?(passage: string | null): void;
  /** The guide's sources at their verses, in both states; null while the guide has none (or has not answered). */
  /** The starred sources' citations, in portion order: with any, Print offers the passage with them. */
  starredRefs?: readonly string[];
  /** The existing Save for these verses (the Choose verses bar's), drawn in Options. */
  saveButton(ranges: readonly string[], line: string): ReactNode;
  /** The ordinary Study reader for these verses, with its notes and word tools. */
  commentaries(ref: string): ReactNode;
  /** The week's starred sources, drawn under the chosen verses (not while choosing). */
  starred?: ReactNode;
}) {
  const verseSet = useMemo(() => new Set(allVerses), [allVerses]);
  const inPortion = (ref: string | null) => { const canonical = ref ? canonicalReadingRef(ref, kind) : null; return canonical && canonical.verses.every(verse => verseSet.has(verse)) ? canonical.ref : null; };
  const requestedSection = request?.section ? sections.findIndex(row => row.n === request.section) : -1;
  const validRequest = Boolean(request && ((requestedSection >= 0 && request.section) || (request.verse && verseSet.has(request.verse))));
  const sectionPassage = (index: number) => {
    const row = sections[index];
    if (!row) return null;
    return inPortion(selectionRef(selectionRanges(allVerses, new Set(allVerses.slice(row.start, row.end)))));
  };
  const firstSectionPassage = useMemo(() => {
    const firstSection = sections[0];
    const firstVerses = firstSection ? allVerses.slice(firstSection.start, firstSection.end) : allVerses;
    return firstVerses.length ? inPortion(selectionRef(selectionRanges(allVerses, new Set(firstVerses)))) : null;
  }, [allVerses, sections]);
  const [initial] = useState(() => {
    const linked = inPortion(initialPassage), requested = request?.mode === "section" ? sectionPassage(requestedSection) : null;
    const saved = storeDate ? inPortion(readWeekPassage(storeDate)) : null, fixed = inPortion(whole);
    return { passage: linked ?? requested ?? saved ?? fixed ?? firstSectionPassage, explicit: Boolean(linked || (!requested && (saved || fixed))) };
  });
  const [passage, setPassage] = useState<string | null>(() => initial.passage);
  const [explicitPassage, setExplicitPassage] = useState(() => initial.explicit);
  const [choosing, setChoosing] = useState(() => Boolean(validRequest && request?.mode !== "section") || !passage);
  // A link's passage becomes the one kept on this device for its week.
  useEffect(() => { const linked = inPortion(initialPassage); if (linked && storeDate) rememberWeekPassage(storeDate, linked); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = choosing ? null : passage, told = useRef(onPassage); told.current = onPassage;
  useEffect(() => { told.current?.(shown && explicitPassage ? shown : null); }, [shown, explicitPassage]);
  // One verse's sources open at a time, in either state; a second verse's closes the first.
  const sourcesAt: SourcesAt = () => null;
  const sectionOf = (ref: string) => Math.max(0, sectionIndexAt(sections, allVerses.indexOf(ref)));
  const placeOf = (asked: ReadingRequest | null, kept: string | null) => {
    const at = asked?.section ? sections.findIndex(row => row.n === asked.section) : -1;
    if (at >= 0) return at;
    if (asked?.verse && verseSet.has(asked.verse)) return sectionOf(asked.verse);
    const start = kept ? canonicalReadingRef(kept, kind)?.verses[0] : undefined;
    return start ? sectionOf(start) : 0;
  };
  const [section, setSection] = useState(() => placeOf(request, passage));
  const [first, setFirst] = useState<string | null>(() => request?.verse && verseSet.has(request.verse) ? request.verse : null);
  const scrollTo = useRef<string | null>(first);
  // A new section request opens that section directly; a verse request opens optional range selection there.
  const seen = useRef(request?.seq ?? 0);
  useEffect(() => {
    if (!request || !validRequest || request.seq === seen.current) return;
    seen.current = request.seq;
    const askedSection = request.section ? sections.findIndex(row => row.n === request.section) : -1;
    if (request.mode === "section" && askedSection >= 0) {
      const next = sectionPassage(askedSection);
      if (next) { setPassage(next); setExplicitPassage(false); setSection(askedSection); setFirst(null); setChoosing(false); onChosen(); }
      return;
    }
    setChoosing(true); setSection(placeOf(request, passage));
    const verse = request.verse && verseSet.has(request.verse) ? request.verse : null;
    setFirst(verse); scrollTo.current = verse;
  }, [request, validRequest, sections, allVerses]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (ref: string) => {
    const canonical = inPortion(ref); if (!canonical) return;
    setPassage(canonical); setExplicitPassage(true); if (storeDate) rememberWeekPassage(storeDate, canonical); setFirst(null); setChoosing(false); onChosen();
    requestAnimationFrame(() => { const heading = document.getElementById(`${id}-passage`); heading?.focus({ preventScroll: true }); heading?.scrollIntoView({ block: "start" }); });
  };
  const id = useId();
  const commentaryRefs = choosing ? allVerses.slice((sections[section] ?? sections[0])?.start ?? 0, (sections[section] ?? sections[0])?.end ?? allVerses.length)
    : canonicalReadingRef(passage ?? "", kind)?.verses ?? allVerses;
  return <ReadCommentariesProvider refs={commentaryRefs}><div className={styles.reading} data-week-reading={choosing ? "choosing" : "chosen"}>
    {choosing || !passage
      ? <Choosing id={id} kind={kind} source={source} allVerses={allVerses} sections={sections} fetchPage={fetchPage} section={section} onSection={setSection} first={first} onFirst={setFirst}
        kept={passage} onChoose={choose} onKeep={() => { setFirst(null); setChoosing(false); }} scrollTo={scrollTo} sourcesAt={sourcesAt} picker={picker} />
      : <VersePanelScope><Chosen id={id} kind={kind} scope={scope} readingDate={readingDate} linkFor={linkFor} passage={passage} source={source} allVerses={allVerses} fetchPage={fetchPage} sourcesAt={sourcesAt} starredRefs={starredRefs} sections={sections}
        onChange={() => { setChoosing(true); setFirst(null); const start = canonicalReadingRef(passage, kind)?.verses[0]; if (start) { setSection(sectionOf(start)); scrollTo.current = start; } }}
        onSectionMove={next => { const ref = sectionPassage(next), row = sections[next]; if (!ref || !row) return; setPassage(ref); setExplicitPassage(false); setSection(next); setFirst(null); onSectionShown?.(row.n); requestAnimationFrame(() => { const heading = document.getElementById(`${id}-passage`); heading?.focus({ preventScroll: true }); heading?.scrollIntoView({ block: "start" }); }); }}
        saveButton={saveButton} commentaries={commentaries} starred={starred} /></VersePanelScope>}
  </div></ReadCommentariesProvider>;
}

/** What a verse adds for its sources: the marker beside its number and, while open, the sources under it; null for a verse with none. */
type SourcesAt = (verse: string) => { marker: ReactNode; after: ReactNode } | null;
function useSourcesAt(sources: VerseSources | null, open: string | null, setOpen: (verse: string | null) => void): SourcesAt {
  const id = useId();
  return (verse: string) => {
    const count = sources?.count(verse) ?? 0;
    if (!sources || count === 0) return null;
    const panel = `${id}-${verse.replace(/[^A-Za-z0-9]+/g, "-")}`, expanded = open === verse;
    const close = () => { setOpen(null); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(panel)}"]`)?.focus()); };
    return {
      marker: <button type="button" className={styles.sourcesMarker} aria-expanded={expanded} aria-controls={panel} aria-label={READING_STRINGS.sourcesOn(count, verse)}
        data-testid="week-verse-sources-marker" data-verse={verse} onClick={() => setOpen(expanded ? null : verse)}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M4.5 5.5c2.6-.9 5.1-.6 7.5 1 2.4-1.6 4.9-1.9 7.5-1v12.5c-2.6-.9-5.1-.6-7.5 1-2.4-1.6-4.9-1.9-7.5-1zM12 6.5v12.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" /></svg>
        {count > 1 && <span aria-hidden="true">{count}</span>}
      </button>,
      after: expanded ? <div id={panel} className={styles.verseSources} role="region" aria-label={READING_STRINGS.sourcesOn(count, verse)} data-week-verse-sources={verse} data-testid="week-verse-sources">
        <div className={styles.verseSourcesHead}>
          <p className={styles.verseSourcesTitle}>{READING_STRINGS.sourcesTitle} <bdi dir="ltr">{verse}</bdi></p>
          <button type="button" className={styles.quiet} data-testid="week-verse-sources-close" onClick={close}>{READING_STRINGS.close}</button>
        </div>
        {sources.render(verse)}
      </div> : null,
    };
  };
}

function Choosing({ id, kind, source, allVerses, sections, fetchPage, section, onSection, first, onFirst, kept, onChoose, onKeep, scrollTo, sourcesAt, picker }: {
  id: string; kind: "torah" | "haftarah"; source: PublicSource; picker?: ReactNode; allVerses: readonly string[]; sections: readonly Section[]; fetchPage(offset: number): Promise<StudyPage>;
  section: number; onSection(index: number): void; first: string | null; onFirst(ref: string | null): void; kept: string | null;
  onChoose(ref: string): void; onKeep(): void; scrollTo: { current: string | null }; sourcesAt: SourcesAt;
}) {
  const read = useReadCommentaries();
  const shown = sections[section] ?? sections[0] ?? { n: "", label: "", start: 0, end: 0 }, { run, error, retry } = useRun(source, fetchPage, shown.start, shown.end);
  const keptVerses = useMemo(() => new Set(kept ? canonicalReadingRef(kept, kind)?.verses ?? [] : []), [kept, kind]);
  // The first tap is held here, above the aliyah tabs, so moving to another aliyah keeps it; the second tap, either side of it, makes the passage.
  const tap = (ref: string) => {
    if (first === null) { onFirst(ref); return; }
    if (ref === first) { onFirst(null); return; }
    onChoose(selectionRef(selectionRanges(allVerses, extendSelection(allVerses, new Set([first]), first, ref))));
  };
  const view: VerseChoiceView = { choosing: true, selected: first ? new Set([first]) : keptVerses, marked: keptVerses, onToggle: ref => tap(ref) };
  const labels = useMemo(() => run ? labelsIn(sections, section, shown.start, shown.end) : [], [run, sections, section, shown]);
  // A verse asked for (a source's, a link's) is scrolled to once its aliyah is on screen.
  useEffect(() => {
    const ref = scrollTo.current; if (!run || !ref || !run.verses.some(verse => verse.ref === ref)) return;
    scrollTo.current = null;
    try { document.querySelector(`[data-week-choose] [data-verse-ref="${CSS.escape(ref)}"]`)?.scrollIntoView({ block: "center" }); } catch { /* Stay where the page is. */ }
  }, [run, scrollTo]);
  const next = section + 1 < sections.length ? section + 1 : null;
  const go = (index: number) => { onSection(index); requestAnimationFrame(() => document.getElementById(`${id}-tabs`)?.scrollIntoView({ block: "start" })); };
  return <section className={styles.choosing} aria-label="Choose verses" data-week-choose="">
    <div className={styles.chooseBar} id={`${id}-tabs`}>
      {picker}
      {read.toolbar}
      {/* One section is the whole passage: nothing to switch between. */}
      {sections.length > 1 && <SectionTabs label={sections[0].n === "1" ? "Aliyot" : "Sections"} panelId={`${id}-section`} current={shown.n} tabs={sections.map(row => ({ id: row.n, label: row.label }))}
        onSelect={n => onSection(Math.max(0, sections.findIndex(row => row.n === n)))} />}
      <p className={styles.instruction} role="status" aria-live="polite" data-testid="week-choose-line">{first ? READING_STRINGS.from(first) : READING_STRINGS.instruction}</p>
      {!first && <p className={styles.choiceHelp}>{READING_STRINGS.choosingHelp}</p>}
      <div className={styles.chooseActions}>
        {first ? <button type="button" className="button-secondary" data-testid="week-just-this" onClick={() => onChoose(first)}>{READING_STRINGS.justThis}</button>
          : <button type="button" className="button-secondary" data-testid="week-use-aliyah" onClick={() => onChoose(selectionRef(selectionRanges(allVerses, new Set(allVerses.slice(shown.start, shown.end)))))}>{READING_STRINGS.useAll(shown.label)}</button>}
        {kept && !first && <button type="button" className={styles.quiet} data-testid="week-keep" onClick={onKeep}>{READING_STRINGS.keep(selectionLine([kept]))}</button>}
      </div>
    </div>
    <div id={`${id}-section`} role={sections.length > 1 ? "tabpanel" : "region"} aria-label={shown.label || "Verses"} className={styles.chooseText}
      // A tap anywhere on a verse is the same as its number (the number stays the keyboard's way in).
      // A verse's open sources are not part of the verse: a tap in them chooses nothing.
      onClick={event => { const target = event.target as Element; if (target.closest("button, a, [data-week-verse-sources], [data-read-commentary-panel]")) return; const row = target.closest<HTMLElement>("[data-verse-ref]"); if (row?.dataset.verseRef) tap(row.dataset.verseRef); }}>
      {!sections.length ? <p role="status">Preparing the reading…</p>
        : error !== null ? <LoadFailed status={error} onRetry={retry} />
        : !run ? <p role="status">Loading the text…</p>
          : <>
            <StudyRows verses={run.verses} group={`${id}-rows`} sections={labels} readingOnly showEnglish choice={view} works={noWorks} aside={ref => { const guide = sourcesAt(ref); return { marker: <>{guide?.marker}{read.book(ref)}</>, after: read.panel(ref) ?? guide?.after }; }} />
            {next !== null && <NextSection onNext={() => go(next)} preview={null} />}
            <div className="study-more"><StudyCredits chapters={run.chapters} summary="About this text" /></div>
          </>}
    </div>
  </section>;
}
const noWorks = () => [];
/** Verses that did not load, and a way to ask again. */
export function LoadFailed({ status, onRetry }: { status: number; onRetry(): void }) {
  return <div role="status"><p>{status === 429 ? RATE_LIMITED_MESSAGE : "The verses didn’t load. Check your connection and try again."}</p><button type="button" className="button-secondary" onClick={onRetry}>Try again</button></div>;
}

function Chosen({ id, kind, scope, readingDate, linkFor, passage, source, allVerses, fetchPage, onChange, onSectionMove, sections, saveButton, commentaries, starred, sourcesAt, starredRefs }: {
  id: string; kind: "torah" | "haftarah"; scope: string; readingDate?: string; linkFor(passage: string): string; passage: string; source: PublicSource; allVerses: readonly string[]; fetchPage(offset: number): Promise<StudyPage>;
  onChange(): void; onSectionMove(index: number): void; sections: readonly Section[]; saveButton(ranges: readonly string[], line: string): ReactNode; commentaries(ref: string): ReactNode; starred?: ReactNode;
  sourcesAt: SourcesAt; starredRefs: readonly string[];
}) {
  const read = useReadCommentaries();
  const canonical = canonicalReadingRef(passage, kind), verses = canonical?.verses ?? [];
  const section = sections.findIndex(row => row.start === allVerses.indexOf(verses[0] ?? "") && row.end === allVerses.indexOf(verses.at(-1) ?? "") + 1);
  const start = allVerses.indexOf(verses[0] ?? ""), end = start + verses.length;
  const { run, error, retry } = useRun(source, fetchPage, start, end);
  const prefs = useReadingPrefs(), setPrefs = useSetReadingPrefs(), compare = useVersePanelOpener();
  const [notes, setNotes] = useState(false), menu = `${id}-options`, line = selectionLine([passage]), ranges = canonical?.segments ?? [passage];
  // Options closes first, then runs what was asked (focus is back on Options by then, so an action that moves focus keeps it).
  const [options, setOptions] = useState(false), afterOptions = useRef<(() => void) | null>(null), optionsButton = useRef<HTMLButtonElement | null>(null);
  const closeOptions = (then?: () => void) => { afterOptions.current = then ?? null; setOptions(false); };
  useEffect(() => { if (options) return; const run = afterOptions.current; afterOptions.current = null; run?.(); }, [options]);
  // A tap on a word opens its card (Daniel, 2026-12-19), the Study reader's own, in the sheet; nothing plays. A selection being made for copying opens nothing (StudyHebrew).
  const card = useWordCardOpener();
  const host = useMemo<WordPanelHost | null>(() => run ? { scopeKey: `${scope}:${passage}`, verses: run.verses,
    readAids: (at, signal) => fetchPublicWordAids(source, allVerses.indexOf(run.verses[at].ref), run.verses[at], signal),
    readDetails: (at, word, signal) => fetchPublicWordDetails(source, allVerses.indexOf(run.verses[at].ref), run.verses[at], word, signal) } : null, [run, scope, passage, source, allVerses]);
  const firstWord = useMemo(() => run ? firstWordKey(run.verses) : null, [run]);
  // A link to this passage: for a Shabbat's Torah its week and verses on Read, always naming the date (so it stays this passage after the week turns); else the verses themselves.
  const [copy, setCopy] = useState<{ state: "idle" } | { state: "copied" } | { state: "manual"; link: string }>({ state: "idle" });
  useEffect(() => { if (copy.state !== "copied") return; const timer = window.setTimeout(() => setCopy({ state: "idle" }), 4000); return () => window.clearTimeout(timer); }, [copy]);
  const copyLink = async () => {
    const link = new URL(linkFor(passage), window.location.origin).href;
    try { if (!navigator.clipboard?.writeText) throw new Error("No clipboard"); await navigator.clipboard.writeText(link); setCopy({ state: "copied" }); }
    catch { setCopy({ state: "manual", link }); }
  };
  const field = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (copy.state === "manual") { field.current?.focus(); field.current?.select(); } }, [copy]);
  useEffect(() => { setCopy({ state: "idle" }); }, [passage]);
  // Print: the passage, or (with stars) a choice of the passage alone or with the starred sources after it.
  const printTarget = { mode: "ref" as const, ref: passage, kind, readingDate };
  // Compare opens for the verse at the top of the screen, the one being read.
  const verseInView = () => {
    const rows = [...document.querySelectorAll<HTMLElement>(`[data-week-verses] [data-verse-ref]`)];
    return (rows.find(row => row.getBoundingClientRect().bottom > 96) ?? rows[0])?.dataset.verseRef ?? verses[0];
  };
  const sectionLabel = section >= 0 ? sections[section].label : null;
  return <section className={styles.chosen} aria-labelledby={`${id}-passage`}>
    <div className={styles.chosenHead}>
      <h2 id={`${id}-passage`} className={styles.passageTitle} tabIndex={-1} data-testid="week-passage-title"><bdi dir="ltr">{line}</bdi></h2>
      <p className={`${styles.passageCount}${sectionLabel ? ` ${styles.compactCount}` : ""}`}>{verses.length === 1 ? "1 verse" : `${verses.length} verses`}</p>
      {/* One row of controls (2026-12-20 B): the aliyah stepper and Options. */}
      <div className={styles.controlRow}>
        {sectionLabel && sections.length > 1 && <div className={styles.sectionNav} role="group" aria-label="Reading sections" data-testid="week-section-navigation">
          <button type="button" aria-label={section > 0 ? `Previous ${sections[section - 1].label}` : "Previous section"} disabled={section === 0} onClick={() => onSectionMove(section - 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7" /></svg></button>
          <span data-current-section={sectionLabel}>{sectionLabel}</span>
          <button type="button" aria-label={section + 1 < sections.length ? `Next ${sections[section + 1].label}` : "Next section"} disabled={section + 1 >= sections.length} onClick={() => onSectionMove(section + 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7" /></svg></button>
        </div>}
        <button ref={optionsButton} type="button" className={styles.moreButton} data-testid="week-options" aria-haspopup="dialog" aria-expanded={options} onClick={() => setOptions(true)}>{READING_STRINGS.options}<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M5 8h14M5 16h14M9 6v4M15 14v4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
      </div>
      <p className={styles.copyStatus} role="status" data-testid="week-copy-status">{copy.state === "copied" ? READING_STRINGS.copied : ""}</p>
      {copy.state === "manual" && <label className={styles.copyField}><span>{READING_STRINGS.linkField}</span>
        <input ref={field} type="url" readOnly value={copy.link} data-testid="week-copy-field" onFocus={event => event.currentTarget.select()} /></label>}
      <Sheet open={options} onClose={() => closeOptions()} title={READING_STRINGS.options} closeLabel={READING_STRINGS.close} returnFocusTo={() => optionsButton.current}>
        {options && <div id={menu} className={styles.options} data-testid="week-options-sheet">
          {!notes && <div className={styles.optionsCommentaries}>{read.toolbar}</div>}
          <div className={styles.optionsRow}>
            {starredRefs.length ? <div className={styles.optionsPrint} role="group" aria-label={READING_STRINGS.print} data-testid="week-print-menu">
              <a className="button-secondary" href={printAddress(printTarget)} data-testid="week-print-passage">{READING_STRINGS.printPassage}</a>
              <a className="button-secondary" href={printAddress(printTarget, undefined, { stars: starredRefs })} data-testid="week-print-starred">{READING_STRINGS.printStarred}</a>
            </div> : <a className="button-secondary" href={printAddress(printTarget)} data-testid="week-print">{READING_STRINGS.print}</a>}
            <button type="button" className="button-secondary" data-testid="week-change-verses" onClick={() => closeOptions(onChange)}>{READING_STRINGS.change}</button>
          </div>
          <p className={styles.menuLabel} id={`${menu}-size`}>{READING_STRINGS.size}</p>
          <div role="group" aria-labelledby={`${menu}-size`} className={styles.sizes}>
            {textSizes.map(row => <button type="button" key={row.id} aria-pressed={prefs.size === row.id} data-size={row.id} onClick={() => setPrefs({ size: row.id })}>
              <span className="toolbar-menu-sample" lang="he" aria-hidden="true">א</span><span>{row.label}</span></button>)}
          </div>
          <div role="group" aria-label={READING_STRINGS.options} className={styles.menuActions}>
            {compare && <button type="button" data-testid="week-compare" onClick={() => closeOptions(() => { const button = optionsButton.current; if (button) compare(verseInView(), "compare", button); })}>{READING_STRINGS.compare}</button>}
            <button type="button" aria-pressed={notes} data-testid="week-commentaries" onClick={() => closeOptions(() => setNotes(value => !value))}>Show commentaries</button>
            <div className={styles.menuSave} onClickCapture={event => { if ((event.target as Element).closest("button")) closeOptions(); }}>{saveButton(ranges, line)}</div>
            <button type="button" data-testid="week-copy-link" onClick={() => closeOptions(() => void copyLink())}>{READING_STRINGS.copyLink}</button>
          </div>
        </div>}
      </Sheet>
    </div>
    {notes ? <div className={styles.notes} data-week-commentaries="">{commentaries(passage)}</div>
      : error !== null ? <LoadFailed status={error} onRetry={retry} />
        : !run ? <p role="status">Loading the text…</p>
          : <>
            <WordPanelSource host={host} />
            <WordGroup scope={`${scope}:${passage}`} first={firstWord}>
            <ol className={styles.verses} data-week-verses="" data-size={prefs.size}>
              {run.verses.map((verse, at) => { const extra = sourcesAt(verse.ref); return <li key={verse.ref} className={styles.verse} data-verse-ref={verse.ref}>
                <span className={styles.verseSide}><span className={styles.verseNumber} lang="en" dir="ltr">{verse.ref.replace(/^.*:/, "")}</span>{read.book(verse.ref)}{extra?.marker}</span>
                <StudyHebrew verse={verse} colors={null} id={`${id}-verse-${at}`} className={styles.hebrew}
                  onWordSelect={card ? (word, element) => tapWord({ openCard: card, play: () => undefined }, verse.ref, word, element ?? null) : undefined}
                  wordAction={card ? "card" : "tools"} toolsAvailable={Boolean(card)} />
                <p className={styles.english} lang="en" dir="ltr">{verse.english ?? "English reference unavailable for this verse."}</p>
                {(extra?.after || read.panel(verse.ref)) && <div className={styles.verseAfter}>{read.panel(verse.ref)}{extra?.after}</div>}
              </li>; })}
            </ol>
            </WordGroup>
            <div className="study-more"><StudyCredits chapters={run.chapters} summary="About this text" /></div>
          </>}
    {starred}
  </section>;
}
