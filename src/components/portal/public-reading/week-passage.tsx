"use client";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { StudyPage } from "../workspace/study/api";
import { StudyHebrew } from "../workspace/study/annotations";
import { StudyCredits } from "../workspace/study/credits";
import { StudyRows } from "../workspace/study/study-rows";
import type { VerseChoiceView } from "../workspace/study/verse-choice";
import { useVersePanelOpener, VersePanelScope } from "../workspace/study/verse-panel";
import { NextSection } from "../workspace/study/next-section";
import { textSizes, useReadingPrefs, useSetReadingPrefs } from "../workspace/reading-prefs";
import { useStudyLens } from "../workspace/study-lens";
import { SectionTabs } from "../../ui";
import { canonicalReadingRef } from "../../../lib/readings/reading-ref";
import { labelsIn, sectionIndexAt, type Section } from "../../../lib/readings/sections";
import { extendSelection, selectionLine, selectionRanges, selectionRef } from "../../../lib/readings/verse-selection";
import { printAddress } from "../../../lib/print/print-address";
import type { PublicSource } from "./api";
import { RATE_LIMITED_MESSAGE } from "./rate-limited";
import { readAddress } from "./urls";
import { goToReading } from "./heading-focus";
import { readWeekPassage, rememberWeekPassage } from "./week-api";
import { useRun } from "./week-text";
import styles from "./week-home.module.css";

/** A place the Reading step is asked to open at: an aliyah (from Overview) or one verse (from a source or a link). `seq` makes each ask new. */
export type ReadingRequest = Readonly<{ seq: number; section?: string; verse?: string }>;

/** The words of the Reading step (house voice, Daniel 2026-11-17: the lead decides small wording). */
export const READING_STRINGS = Object.freeze({
  instruction: "Tap a first verse, then a last verse.",
  from: (ref: string) => `From ${ref}. Tap a last verse.`,
  useAll: (label: string) => `Use all of ${label}`,
  justThis: "Just this verse",
  keep: (line: string) => `Keep ${line}`,
  change: "Change verses",
  print: "Print",
  more: "More",
  size: "Text size",
  compare: "Compare translations",
  commentaries: "Commentaries",
  lein: "Open in Lein",
});

/**
 * Reading, the third step of the weekly home: choosing a short passage (tap a first verse, then a last; the first tap holds across aliyot), then
 * the chosen verses alone, big and clean, with Print, Change verses and one quiet More. The passage is kept on this device for the week.
 * The selection is the reader's own model (verse-selection.ts, drawn through Study's VerseChoiceView), with a fixed first-then-last rule.
 */
export function WeekPassage({ date, source, allVerses, sections, fetchPage, request, initialPassage, onChosen, saveButton, commentaries, starred }: {
  date: string; source: PublicSource; allVerses: readonly string[]; sections: readonly Section[]; fetchPage(offset: number): Promise<StudyPage>;
  request: ReadingRequest | null; initialPassage: string | null;
  /** Told when a passage is chosen, so the page drops a verse or aliyah from its address. */
  onChosen(): void;
  /** The existing Save for these verses (the Choose verses bar's), drawn in More. */
  saveButton(ranges: readonly string[], line: string): ReactNode;
  /** The ordinary Study reader for these verses, with its notes and word tools. */
  commentaries(ref: string): ReactNode;
  /** The week's starred sources, drawn under the chosen verses (not while choosing). */
  starred?: ReactNode;
}) {
  const verseSet = useMemo(() => new Set(allVerses), [allVerses]);
  const inPortion = (ref: string | null) => { const canonical = ref ? canonicalReadingRef(ref, "torah") : null; return canonical && canonical.verses.every(verse => verseSet.has(verse)) ? canonical.ref : null; };
  const [passage, setPassage] = useState<string | null>(() => inPortion(initialPassage) ?? inPortion(readWeekPassage(date)));
  const [choosing, setChoosing] = useState(() => Boolean(request) || !passage);
  const sectionOf = (ref: string) => Math.max(0, sectionIndexAt(sections, allVerses.indexOf(ref)));
  const placeOf = (asked: ReadingRequest | null, kept: string | null) => {
    const at = asked?.section ? sections.findIndex(row => row.n === asked.section) : -1;
    if (at >= 0) return at;
    if (asked?.verse && verseSet.has(asked.verse)) return sectionOf(asked.verse);
    const start = kept ? canonicalReadingRef(kept, "torah")?.verses[0] : undefined;
    return start ? sectionOf(start) : 0;
  };
  const [section, setSection] = useState(() => placeOf(request, passage));
  const [first, setFirst] = useState<string | null>(() => request?.verse && verseSet.has(request.verse) ? request.verse : null);
  const scrollTo = useRef<string | null>(first);
  // A new ask (an aliyah from Overview, a source's verse) opens choosing there; the kept passage stays marked until another is chosen.
  const seen = useRef(request?.seq ?? 0);
  useEffect(() => {
    if (!request || request.seq === seen.current) return;
    seen.current = request.seq;
    setChoosing(true); setSection(placeOf(request, passage));
    const verse = request.verse && verseSet.has(request.verse) ? request.verse : null;
    setFirst(verse); scrollTo.current = verse;
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (ref: string) => {
    const canonical = inPortion(ref); if (!canonical) return;
    setPassage(canonical); rememberWeekPassage(date, canonical); setFirst(null); setChoosing(false); onChosen();
    requestAnimationFrame(() => { const heading = document.getElementById(`${id}-passage`); heading?.focus({ preventScroll: true }); heading?.scrollIntoView({ block: "start" }); });
  };
  const id = useId();
  return <div className={styles.reading} data-week-reading={choosing ? "choosing" : "chosen"}>
    {choosing || !passage
      ? <Choosing id={id} source={source} allVerses={allVerses} sections={sections} fetchPage={fetchPage} section={section} onSection={setSection} first={first} onFirst={setFirst}
        kept={passage} onChoose={choose} onKeep={() => { setFirst(null); setChoosing(false); }} scrollTo={scrollTo} />
      : <VersePanelScope><Chosen id={id} date={date} passage={passage} source={source} allVerses={allVerses} fetchPage={fetchPage}
        onChange={() => { setChoosing(true); setFirst(null); const start = canonicalReadingRef(passage, "torah")?.verses[0]; if (start) { setSection(sectionOf(start)); scrollTo.current = start; } }}
        saveButton={saveButton} commentaries={commentaries} starred={starred} /></VersePanelScope>}
  </div>;
}

function Choosing({ id, source, allVerses, sections, fetchPage, section, onSection, first, onFirst, kept, onChoose, onKeep, scrollTo }: {
  id: string; source: PublicSource; allVerses: readonly string[]; sections: readonly Section[]; fetchPage(offset: number): Promise<StudyPage>;
  section: number; onSection(index: number): void; first: string | null; onFirst(ref: string | null): void; kept: string | null;
  onChoose(ref: string): void; onKeep(): void; scrollTo: { current: string | null };
}) {
  const shown = sections[section] ?? sections[0], { run, error, retry } = useRun(source, fetchPage, shown.start, shown.end);
  const keptVerses = useMemo(() => new Set(kept ? canonicalReadingRef(kept, "torah")?.verses ?? [] : []), [kept]);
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
      <SectionTabs label="Aliyot" panelId={`${id}-section`} current={shown.n} tabs={sections.map(row => ({ id: row.n, label: row.label }))}
        onSelect={n => onSection(Math.max(0, sections.findIndex(row => row.n === n)))} />
      <p className={styles.instruction} role="status" aria-live="polite" data-testid="week-choose-line">{first ? READING_STRINGS.from(first) : READING_STRINGS.instruction}</p>
      <div className={styles.chooseActions}>
        {first ? <button type="button" className="button-secondary" data-testid="week-just-this" onClick={() => onChoose(first)}>{READING_STRINGS.justThis}</button>
          : <button type="button" className="button-secondary" data-testid="week-use-aliyah" onClick={() => onChoose(selectionRef(selectionRanges(allVerses, new Set(allVerses.slice(shown.start, shown.end)))))}>{READING_STRINGS.useAll(shown.label)}</button>}
        {kept && !first && <button type="button" className={styles.quiet} data-testid="week-keep" onClick={onKeep}>{READING_STRINGS.keep(selectionLine([kept]))}</button>}
      </div>
    </div>
    <div id={`${id}-section`} role="tabpanel" aria-label={shown.label} className={styles.chooseText}
      // A tap anywhere on a verse is the same as its number (the number stays the keyboard's way in).
      onClick={event => { const target = event.target as Element; if (target.closest("button, a")) return; const row = target.closest<HTMLElement>("[data-verse-ref]"); if (row?.dataset.verseRef) tap(row.dataset.verseRef); }}>
      {error !== null ? <LoadFailed status={error} onRetry={retry} />
        : !run ? <p role="status">Loading the text…</p>
          : <>
            <StudyRows verses={run.verses} group={`${id}-rows`} sections={labels} readingOnly showEnglish choice={view} works={noWorks} />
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

function Chosen({ id, date, passage, source, allVerses, fetchPage, onChange, saveButton, commentaries, starred }: {
  id: string; date: string; passage: string; source: PublicSource; allVerses: readonly string[]; fetchPage(offset: number): Promise<StudyPage>;
  onChange(): void; saveButton(ranges: readonly string[], line: string): ReactNode; commentaries(ref: string): ReactNode; starred?: ReactNode;
}) {
  const canonical = canonicalReadingRef(passage, "torah"), verses = canonical?.verses ?? [];
  const start = allVerses.indexOf(verses[0] ?? ""), end = start + verses.length;
  const { run, error, retry } = useRun(source, fetchPage, start, end);
  const prefs = useReadingPrefs(), setPrefs = useSetReadingPrefs(), lens = useStudyLens(), compare = useVersePanelOpener();
  const [notes, setNotes] = useState(false), menu = `${id}-more`, line = selectionLine([passage]), ranges = canonical?.segments ?? [passage];
  const hide = (element: HTMLElement) => (element.closest("[popover]") as (HTMLElement & { hidePopover?(): void }) | null)?.hidePopover?.();
  // Compare opens for the verse at the top of the screen, the one being read.
  const verseInView = () => {
    const rows = [...document.querySelectorAll<HTMLElement>(`[data-week-verses] [data-verse-ref]`)];
    return (rows.find(row => row.getBoundingClientRect().bottom > 96) ?? rows[0])?.dataset.verseRef ?? verses[0];
  };
  return <section className={styles.chosen} aria-labelledby={`${id}-passage`}>
    <div className={styles.chosenHead}>
      <h2 id={`${id}-passage`} className={styles.passageTitle} tabIndex={-1} data-testid="week-passage-title"><bdi dir="ltr">{line}</bdi></h2>
      <p className={styles.passageCount}>{verses.length === 1 ? "1 verse" : `${verses.length} verses`}</p>
      <div className={styles.actions}>
        <a className="button-secondary" href={printAddress({ mode: "ref", ref: passage, kind: "torah", readingDate: date })} data-testid="week-print">{READING_STRINGS.print}</a>
        <button type="button" className="button-secondary" data-testid="week-change-verses" onClick={onChange}>{READING_STRINGS.change}</button>
        <button type="button" className={styles.moreButton} popoverTarget={menu} data-testid="week-more" aria-haspopup="true">{READING_STRINGS.more}<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="1.75" fill="currentColor" /><circle cx="12" cy="12" r="1.75" fill="currentColor" /><circle cx="19" cy="12" r="1.75" fill="currentColor" /></svg></button>
      </div>
      <div id={menu} popover="auto" className={`toolbar-menu ${styles.moreMenu}`} data-testid="week-more-menu">
        <p className={styles.menuLabel} id={`${menu}-size`}>{READING_STRINGS.size}</p>
        <div role="group" aria-labelledby={`${menu}-size`} className={styles.sizes}>
          {textSizes.map(row => <button type="button" key={row.id} aria-pressed={prefs.size === row.id} data-size={row.id} onClick={() => setPrefs({ size: row.id })}>
            <span className="toolbar-menu-sample" lang="he" aria-hidden="true">א</span><span>{row.label}</span></button>)}
        </div>
        <div role="group" aria-label={READING_STRINGS.more} className={styles.menuActions}>
          {compare && <button type="button" data-testid="week-compare" onClick={event => { const button = document.querySelector<HTMLElement>(`[popovertarget="${menu}"]`) ?? event.currentTarget; hide(event.currentTarget); compare(verseInView(), "compare", button); }}>{READING_STRINGS.compare}</button>}
          <button type="button" aria-pressed={notes} data-testid="week-commentaries" onClick={event => { hide(event.currentTarget); setNotes(value => !value); }}>{READING_STRINGS.commentaries}</button>
          <div className={styles.menuSave} onClickCapture={event => { if ((event.target as Element).closest("button")) hide(event.currentTarget); }}>{saveButton(ranges, line)}</div>
          <button type="button" data-testid="week-lein" onClick={() => { lens.setLens("lein"); goToReading(readAddress({ mode: "ref", ref: passage, kind: "torah", readingDate: date })); }}>{READING_STRINGS.lein}</button>
        </div>
      </div>
    </div>
    {notes ? <div className={styles.notes} data-week-commentaries="">{commentaries(passage)}</div>
      : error !== null ? <LoadFailed status={error} onRetry={retry} />
        : !run ? <p role="status">Loading the text…</p>
          : <>
            <ol className={styles.verses} data-week-verses="" data-size={prefs.size}>
              {run.verses.map((verse, at) => <li key={verse.ref} className={styles.verse} data-verse-ref={verse.ref}>
                <span className={styles.verseNumber} lang="en" dir="ltr">{verse.ref.replace(/^.*:/, "")}</span>
                <StudyHebrew verse={verse} colors={null} id={`${id}-verse-${at}`} className={styles.hebrew} toolsAvailable={false} />
                <p className={styles.english} lang="en" dir="ltr">{verse.english ?? "English reference unavailable for this verse."}</p>
              </li>)}
            </ol>
            <div className="study-more"><StudyCredits chapters={run.chapters} summary="About this text" /></div>
          </>}
    {starred}
  </section>;
}
