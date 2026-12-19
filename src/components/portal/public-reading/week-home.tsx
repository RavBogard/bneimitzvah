"use client";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ApprovedPortionSummary } from "../../../lib/portion-summary/credit";
import { TANAKH_VERSE_COUNTS } from "../../../lib/readings/catalog";
import { expandReadingRanges } from "../../../lib/readings/ranges";
import { sectionOfPick, sectionsOf, type SectionRow } from "../../../lib/readings/sections";
import { WEEKLY_SOURCE_KINDS, type WeeklySourceKind, type WeeklyStudyHighlight } from "../../../lib/readings/weekly-sources";
import { useIdentity } from "../../site/identity-context";
import { guideLabelState, guideLabelText } from "../workspace/study/guide-card";
import { MarkdownLite } from "../workspace/study/markdown-lite";
import { ShelfLinksCredit, SourceText } from "../workspace/study/shelf-view";
import type { PublicSource } from "./api";
import { ReadHeader } from "./read-header";
import { parseReadAddress, type HomeStep, type ReadAddress } from "./urls";
import { starKey, useWeeklyGuide, useWeekStars, type WeeklyGuideState, type WeekStar } from "./week-api";
import { WeekPassage, type ReadingRequest, type VerseSources } from "./week-passage";
import { AllPortions, WeekArrows } from "./week-nav";
import { sourcesLabelText, translationLabelText } from "./week-labels";
import { usePageCache } from "./week-text";
import { WeeklySources } from "./weekly-sources";
import styles from "./week-home.module.css";

/**
 * "This week" (Daniel, 2026-12-19): the weekly Torah portion in Study opens as a home in three steps along the top. Overview is the summary and the
 * seven aliyot; Sources is the week's picks, read on the page; Reading is choosing a short passage and reading it big and clean. Claude's text is
 * shown to everyone, labeled as not yet reviewed; an approved portion summary takes precedence. The step is in the address (`step=`).
 */
export type WeekStep = HomeStep;
export const WEEK_STEPS: readonly { id: WeekStep; label: string }[] = Object.freeze([{ id: "overview", label: "Overview" }, { id: "sources", label: "Sources" }, { id: "reading", label: "Reading" }]);
export const isWeekStep = (value: unknown): value is WeekStep => value === "overview" || value === "sources" || value === "reading";

/** The step an address opens: the one it names, else Reading for a verse, an aliyah, a passage link or a selection, else Overview. */
export const homeStepOf = (address: Pick<ReadAddress, "step" | "verse" | "pick" | "passage">, choosing = false): WeekStep =>
  address.step ?? (address.verse !== null || sectionOfPick(address.pick) !== null || Boolean(address.passage) || choosing ? "reading" : "overview");
/** Back and Forward between steps: the week's address is read again for the step and the place it names. */
export function useAddressBack(onBack: (address: ReadAddress) => void) {
  const latest = useRef(onBack);
  useEffect(() => { latest.current = onBack; });
  useEffect(() => {
    const back = () => { const parsed = parseReadAddress(window.location.search); if (parsed.target?.mode === "week") latest.current(parsed); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
}

/** The words of the home that are not the Reading step's (house voice; the lead's call). */
export const HOME_STRINGS = Object.freeze({
  steps: "This week",
  aliyot: "Seven aliyot",
  readAround: "Read around this verse",
  sourcesLoading: "Loading sources…",
  sourcesFailed: "The sources didn’t load.",
  sourcesNone: "No sources are chosen for this portion yet.",
  tryAgain: "Try again",
  sourceTexts: "Source texts",
  sourceKinds: "Kinds of sources",
  allKinds: "All",
  starredKind: "Starred",
  starredSources: "Starred sources",
  star: (title: string) => `Star ${title}`,
  unstar: (title: string) => `Remove star from ${title}`,
  /** After an aliyah's verse count on the Overview, when the guide has sources in it. */
  aliyahSources: (n: number) => n === 1 ? "1 source" : `${n} sources`,
});
/** The filter chips appear only from this many sources. */
export const SOURCE_FILTER_FROM = 6;
export { sourcesLabelText, translationLabelText };

export function WeekHome({ name, line, note, loading, slug, date, today, onWeek, summary, source, sectionRows, step, onStep, place, onRequest, initialPassage, onChosen, onPassage, saveButton, commentaries }: {
  name: string; line: ReactNode; note?: ReactNode; loading: boolean; slug: string; date: string;
  /** This Shabbat (null until the page knows it), and the way to another Shabbat in the same step. */
  today: string | null; onWeek(date: string): void;
  summary: ApprovedPortionSummary | null; source: PublicSource | null;
  /** The full portion's aliyot and maftir; null while the calendar has not answered. */
  sectionRows: readonly SectionRow[] | null;
  step: WeekStep; onStep(step: WeekStep): void;
  /** Where Reading is asked to open, as the address names it: a verse by its position in the portion (`verse=`) or an aliyah (`pick=`); `seq` counts each ask. */
  place: { seq: number; verse: number | null; section: string | null }; onRequest(place: { section: string } | { verse: number }): void;
  initialPassage: string | null; onChosen(): void; onPassage(passage: string | null): void;
  saveButton(ranges: readonly string[], line: string): ReactNode; commentaries(ref: string): ReactNode;
}) {
  const id = useId(), guide = useWeeklyGuide(slug), stars = useWeekStars(date, slug);
  // Sources and Reading are drawn the first time they are opened and then kept, so a first verse or an open source survives a look at another step.
  const [opened, setOpened] = useState<ReadonlySet<WeekStep>>(() => new Set([step]));
  useEffect(() => { setOpened(current => current.has(step) ? current : new Set([...current, step])); }, [step]);
  const allVerses = useMemo(() => { try { return source ? expandReadingRanges(source.passage.ranges, "torah", TANAKH_VERSE_COUNTS) : []; } catch { return []; } }, [source]);
  const sections = useMemo(() => sectionRows ? sectionsOf(sectionRows, allVerses) : [], [sectionRows, allVerses]);
  // In portion order: by the verse each source is read with.
  const picks = useMemo(() => (guide.answer?.guide.highlights ?? []).filter(item => allVerses.includes(item.verse))
    .map((item, at) => ({ item, at })).sort((a, b) => allVerses.indexOf(a.item.verse) - allVerses.indexOf(b.item.verse) || a.at - b.at).map(row => row.item), [guide.answer, allVerses]);
  const asked = place.verse !== null ? allVerses[place.verse - 1] ?? null : null;
  const request = useMemo<ReadingRequest | null>(() => asked ? { seq: place.seq, verse: asked } : place.section ? { seq: place.seq, section: place.section } : null, [place.seq, place.section, asked]);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = WEEK_STEPS.findIndex(row => row.id === step);
    const to = event.key === "ArrowRight" ? (at + 1) % 3 : event.key === "ArrowLeft" ? (at + 2) % 3 : event.key === "Home" ? 0 : event.key === "End" ? 2 : null;
    if (to === null || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); onStep(WEEK_STEPS[to].id); requestAnimationFrame(() => document.getElementById(`${id}-tab-${WEEK_STEPS[to].id}`)?.focus());
  };
  const panel = (which: WeekStep, children: ReactNode) => opened.has(which) || which === step
    ? <div role="tabpanel" id={`${id}-panel-${which}`} aria-labelledby={`${id}-tab-${which}`} hidden={which !== step} className={styles.panel} data-week-panel={which}>{children}</div> : null;
  const ready = source && sectionRows;
  // The guide's sources at their verses (Reading, 2026-12-19): the same compact cards as Starred sources, under the verse that opens them.
  const verseSources = useMemo<VerseSources | null>(() => {
    const answer = guide.answer; if (!answer || !picks.length) return null;
    const at = new Map<string, WeeklyStudyHighlight[]>();
    for (const item of picks) at.set(item.verse, [...at.get(item.verse) ?? [], item]);
    return { count: verse => at.get(verse)?.length ?? 0,
      render: verse => <VerseSourceCards items={at.get(verse) ?? []} stars={stars} rabbiName={answer.rabbiName} /> };
  }, [guide.answer, picks, stars]);
  // The starred sources' refs in portion order, for Print with starred sources.
  const starredRefs = useMemo(() => [...new Set(picks.filter(item => isStarred(stars, item)).map(item => item.ref))], [picks, stars]);
  return <div className={styles.home} data-week-home="">
    <ReadHeader name={name} line={line} loading={loading} note={note} quiet after={<WeekArrows date={date} today={today} onWeek={onWeek} />}
      sheetExtra={close => <AllPortions today={today} close={close} />} />
    <div role="tablist" aria-label={HOME_STRINGS.steps} className={styles.steps} onKeyDown={keys}>
      {WEEK_STEPS.map((row, at) => <button key={row.id} type="button" role="tab" id={`${id}-tab-${row.id}`} aria-controls={`${id}-panel-${row.id}`} aria-selected={row.id === step}
        tabIndex={row.id === step ? 0 : -1} className={styles.step} data-testid={`week-step-${row.id}`} onClick={() => onStep(row.id)}>
        <span className={styles.stepNumber} aria-hidden="true">{at + 1}</span><span>{row.label}</span></button>)}
    </div>
    {!ready ? <p role="status" className={styles.loading}>Loading the reading…</p> : <>
      {panel("overview", <Overview summary={summary} guide={guide} rows={sectionRows} sections={sections} slug={slug} picks={picks} allVerses={allVerses} onAliyah={n => onRequest({ section: n })} />)}
      {panel("sources", <Sources guide={guide} picks={picks} stars={stars} onVerse={verse => onRequest({ verse: allVerses.indexOf(verse) + 1 })} />)}
      {panel("reading", <Reading key={date} date={date} source={source} allVerses={allVerses} sections={sections} request={request} initialPassage={initialPassage}
        onChosen={onChosen} onPassage={onPassage} saveButton={saveButton} commentaries={commentaries} verseSources={verseSources} starredRefs={starredRefs}
        starred={guide.answer && <StarredSources picks={picks} stars={stars} rabbiName={guide.answer.rabbiName} />} />)}
    </>}
  </div>;
}

function Reading(props: Omit<Parameters<typeof WeekPassage>[0], "fetchPage">) {
  const fetchPage = usePageCache(props.source);
  return props.sections.length ? <WeekPassage {...props} fetchPage={fetchPage} /> : <p role="status">Loading the reading…</p>;
}

function Overview({ summary, guide, rows, sections, slug, picks, allVerses, onAliyah }: {
  summary: ApprovedPortionSummary | null; guide: WeeklyGuideState; rows: readonly SectionRow[]; sections: ReturnType<typeof sectionsOf>; slug: string;
  picks: readonly WeeklyStudyHighlight[]; allVerses: readonly string[]; onAliyah(n: string): void;
}) {
  const shortName = useIdentity().shortName, draft = summary ? null : guide.answer;
  const label = draft ? { origin: "claude" as const, reviewed: false, rabbiName: draft.rabbiName } : null;
  const prose = summary?.summary ?? draft?.guide.overview ?? null;
  const aliyot = sections.filter(row => row.n !== "M").map(row => ({
    n: row.n, ref: (rows.find(item => item.n === row.n)?.ref ?? "").replace(/(\d)-(\d)/g, "$1–$2"), count: row.end - row.start,
    line: summary ? summary.outline.find(item => String(item.aliyah) === row.n)?.line ?? null : draft?.guide.aliyot[Number(row.n) - 1] ?? null,
    sources: picks.filter(item => { const at = allVerses.indexOf(item.verse); return at >= row.start && at < row.end; }).length,
  }));
  return <div className={styles.overview}>
    {prose && <div className={styles.summary} data-week-summary={summary ? "approved" : "draft"}>
      <MarkdownLite text={prose} className={styles.prose} />
      {summary ? <p className={styles.label} data-portion-summary-credit="">{summary.credit}</p>
        : label && <p className={styles.label} data-guide-label={guideLabelState(label)}>{guideLabelText(label, shortName)}</p>}
    </div>}
    <h2 className={styles.sectionHeading}>{HOME_STRINGS.aliyot}</h2>
    <ol className={styles.aliyot}>
      {aliyot.map(row => <li key={row.n}>
        <button type="button" className={styles.aliyah} data-testid="week-aliyah" data-aliyah={row.n} onClick={() => onAliyah(row.n)}>
          <span className={styles.aliyahNumber} aria-hidden="true">{row.n}</span>
          <span className={styles.aliyahBody}>
            <span className={styles.aliyahMeta}><span className="sr-only">Aliyah {row.n}, </span><bdi dir="ltr">{row.ref}</bdi><span className={styles.aliyahCount}> · {row.count === 1 ? "1 verse" : `${row.count} verses`}</span>
              {row.sources > 0 && <span className={styles.aliyahCount} data-testid="week-aliyah-sources" data-count={row.sources}> · {HOME_STRINGS.aliyahSources(row.sources)}</span>}</span>
            {row.line && <span className={styles.aliyahLine}>{row.line}</span>}
          </span>
          <svg className={styles.chevron} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </li>)}
    </ol>
    <WeeklySources slug={slug} />
  </div>;
}

type Stars = ReturnType<typeof useWeekStars>;
type SourceFilter = WeeklySourceKind | "starred" | null;
const isStarred = (stars: Stars, item: WeeklyStudyHighlight) => stars.starred.has(starKey(item));

function Sources({ guide, picks, stars, onVerse }: { guide: WeeklyGuideState; picks: readonly WeeklyStudyHighlight[]; stars: Stars; onVerse(verse: string): void }) {
  const identity = useIdentity(), answer = guide.answer, [kind, setKind] = useState<SourceFilter>(null);
  const kinds = useMemo(() => WEEKLY_SOURCE_KINDS.filter(value => picks.some(item => item.kind === value)), [picks]);
  if (guide.failed) return <p role="status" className={styles.loading}>{HOME_STRINGS.sourcesFailed} <button type="button" className={styles.inlineButton} onClick={guide.retry}>{HOME_STRINGS.tryAgain}</button></p>;
  if (guide.loading) return <p role="status" className={styles.loading}>{HOME_STRINGS.sourcesLoading}</p>;
  if (!answer || picks.length === 0) return <p className={styles.loading}>{HOME_STRINGS.sourcesNone}</p>;
  // Starred is a chip whenever something is starred, however few the sources; the kinds only from six sources of two or more kinds.
  const anyStarred = picks.some(item => isStarred(stars, item)), filtering = picks.length >= SOURCE_FILTER_FROM && kinds.length > 1;
  const shown: SourceFilter = kind === "starred" ? (anyStarred ? kind : null) : filtering && kind && kinds.includes(kind) ? kind : null;
  const chips: SourceFilter[] = [null, ...anyStarred ? ["starred" as const] : [], ...filtering ? kinds : []];
  return <div className={styles.sources}>
    <p className={styles.label} data-guide-label="claude-draft">{sourcesLabelText(identity.shortName, answer.rabbiName)}</p>
    {chips.length > 1 && <div className={styles.kindChips} role="group" aria-label={HOME_STRINGS.sourceKinds} data-testid="week-source-kinds">
      {chips.map(value => <button key={value ?? "all"} type="button" className={styles.kindChip} aria-pressed={value === shown} data-kind={value ?? "all"}
        onClick={() => setKind(value)}>{value === null ? HOME_STRINGS.allKinds : value === "starred" ? HOME_STRINGS.starredKind : value}</button>)}
    </div>}
    {/* A card filtered out is hidden rather than dropped, so a text already loaded stays loaded. */}
    {picks.map(item => <SourceCard key={starKey(item)} item={item} hidden={shown === "starred" ? !isStarred(stars, item) : shown !== null && item.kind !== shown} rabbiName={answer.rabbiName}
      starred={isStarred(stars, item)} onStar={stars.toggle} onVerse={onVerse} />)}
    <ShelfLinksCredit productName={identity.productName} label={HOME_STRINGS.sourceTexts} />
  </div>;
}

/** Reading, once verses are chosen: the starred sources gathered under them, in portion order (nothing when none are starred). */
function StarredSources({ picks, stars, rabbiName }: { picks: readonly WeeklyStudyHighlight[]; stars: Stars; rabbiName: string }) {
  const id = useId(), productName = useIdentity().productName, starred = picks.filter(item => isStarred(stars, item));
  if (!starred.length) return null;
  return <section className={styles.starred} aria-labelledby={`${id}-starred`} data-testid="week-starred">
    <h3 id={`${id}-starred`} className={styles.starredHeading}>{HOME_STRINGS.starredSources}</h3>
    {starred.map(item => <SourceCard key={starKey(item)} item={item} hidden={false} rabbiName={rabbiName} starred onStar={stars.toggle} compact />)}
    <ShelfLinksCredit productName={productName} label={HOME_STRINGS.sourceTexts} />
  </section>;
}

/** One verse's sources, opened under it in Reading: the guide's label once, then the compact cards with their stars. */
function VerseSourceCards({ items, stars, rabbiName }: { items: readonly WeeklyStudyHighlight[]; stars: Stars; rabbiName: string }) {
  const identity = useIdentity();
  return <>
    <p className={styles.label} data-guide-label="claude-draft">{sourcesLabelText(identity.shortName, rabbiName)}</p>
    {items.map(item => <SourceCard key={starKey(item)} item={item} hidden={false} rabbiName={rabbiName} starred={isStarred(stars, item)} onStar={stars.toggle} compact />)}
    <ShelfLinksCredit productName={identity.productName} label={HOME_STRINGS.sourceTexts} />
  </>;
}

/** The star on a source: a private bookmark on this device, filled when on. */
function StarButton({ title, starred, onToggle }: { title: string; starred: boolean; onToggle(): void }) {
  return <button type="button" className={styles.star} aria-pressed={starred} aria-label={starred ? HOME_STRINGS.unstar(title) : HOME_STRINGS.star(title)} data-testid="week-source-star" onClick={onToggle}>
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M12 3.6l2.55 5.2 5.7.83-4.13 4.03.98 5.68L12 16.66l-5.1 2.68.98-5.68-4.13-4.03 5.7-.83z" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" /></svg>
  </button>;
}

/**
 * One source: what it is, its title and what it says, then its text on the page in Hebrew and English together (Daniel, 2026-12-19: "Hebrew and
 * English right there"; asked for only as the card nears the screen), and one way to its verse. A source Sefaria has no English for shows
 * Claude's own translation under the Hebrew, labeled.
 */
function SourceCard({ item, hidden, rabbiName, starred, onStar, onVerse, compact = false }: {
  item: WeeklyStudyHighlight; hidden: boolean; rabbiName: string; starred: boolean; onStar(star: WeekStar): void;
  /** The way to the source's verse; the compact card under the chosen verses has none. */
  onVerse?(verse: string): void; compact?: boolean;
}) {
  const card = useRef<HTMLElement | null>(null), [near, setNear] = useState(false), id = useId(), shortName = useIdentity().shortName;
  useEffect(() => {
    const node = card.current; if (!node || near || hidden) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect(); } }, { rootMargin: "600px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [near, hidden]);
  const translation = useMemo(() => item.translation ? { text: item.translation,
    label: <p className={styles.translationLabel} data-guide-label="claude-translation">{translationLabelText(shortName, rabbiName)}</p> } : undefined, [item.translation, shortName, rabbiName]);
  const Title = compact ? "h4" : "h3";
  return <article ref={card} className={compact ? `${styles.card} ${styles.compactCard}` : styles.card} hidden={hidden} data-source-translated={item.translation ? "" : undefined} aria-labelledby={`${id}-title`} data-testid={compact ? "week-starred-source" : "week-source"} data-source-verse={item.verse} data-source-kind={item.kind}>
    <div className={styles.cardHead}>
      <div className={styles.cardHeadText}>
        <p className={styles.cardMeta}><span>{item.kind}</span> · <bdi dir="ltr">{item.ref}</bdi></p>
        <Title id={`${id}-title`} className={styles.cardTitle}>{item.title}</Title>
      </div>
      <StarButton title={item.title} starred={starred} onToggle={() => onStar(item)} />
    </div>
    {item.note && <MarkdownLite text={item.note} className={styles.cardNote} heClass={styles.hebrewRun} />}
    <div className={styles.cardText} data-source-text={near ? "" : undefined}>
      {near ? <SourceText reference={item.ref} language={item.kind === "Talmud" ? "arc" : "he"} bilingual translation={translation} /> : <div className={styles.cardPlaceholder} aria-hidden="true" />}
    </div>
    {onVerse && <button type="button" className={styles.readAround} data-testid="week-source-read" onClick={() => onVerse(item.verse)}>
      {HOME_STRINGS.readAround}<span className={styles.readAroundRef}> · <bdi dir="ltr">{item.verse}</bdi></span>
    </button>}
  </article>;
}
