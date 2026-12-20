"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ApprovedPortionSummary } from "../../../lib/portion-summary/credit";
import { sectionsOf, type Section, type SectionRow } from "../../../lib/readings/sections";
import { WEEKLY_SOURCE_KINDS, type WeeklySourceKind, type WeeklyStudyHighlight } from "../../../lib/readings/weekly-sources";
import { useIdentity } from "../../site/identity-context";
import { guideLabelState, guideLabelText } from "../workspace/study/guide-card";
import { MarkdownLite } from "../workspace/study/markdown-lite";
import { ShelfLinksCredit, SourceText } from "../workspace/study/shelf-view";
import { parseReadAddress, type ReadAddress } from "./urls";
import { starKey, useWeeklyGuide, useWeekStars, type WeeklyGuideState, type WeekStar } from "./week-api";
import { sourcesLabelText, translationLabelText } from "./week-labels";
import { WeeklySources } from "./weekly-sources";
import { SourcesExplorer } from "./sources-explorer";
import styles from "./week-home.module.css";

/**
 * The weekly guide on the one reading page (Daniel, 2026-12-19; the whole-site rethink): Overview is the portion's summary and its seven aliyot;
 * Sources is the guide's picks, read on the page. Any reading that is, or lies within, a regular weekly portion shows them. Claude's text is shown
 * to everyone, labeled as not yet reviewed; an approved portion summary takes precedence. The tab is in the address (`step=`).
 */

/** Back and Forward between tabs: the reading's address is read again for the tab and the place it names. */
export function useAddressBack(onBack: (address: ReadAddress) => void) {
  const latest = useRef(onBack);
  useEffect(() => { latest.current = onBack; });
  useEffect(() => {
    const back = () => latest.current(parseReadAddress(window.location.search));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
}

/** The words of Overview and Sources (house voice; the lead's call). */
export const HOME_STRINGS = Object.freeze({
  aliyot: "Seven aliyot",
  readAround: "Read around this verse",
  sourcesLoading: "Loading sources…",
  sourcesFailed: "The sources didn’t load.",
  sourcesNone: "No sources are chosen for this portion yet.",
  /** A reading that is part of a portion, when none of the guide's sources is on its verses. */
  sourcesNoneHere: "None of this portion’s sources is on these verses.",
  /** The one link from a part of a portion to all of the portion's sources. */
  allSources: (portion: string) => `All sources for ${portion}`,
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
  /** The second way into an aliyah from the Overview: its Chant tab. */
  chant: "Chant",
  chantAliyah: (n: string) => n === "M" ? "Chant the maftir" : `Chant aliyah ${n}`,
  /** The summary's closing paragraph, the threads a teacher might take up, in its own block (2026-12-20 B). */
  threads: "Threads to take up",
  /** Sources' two ways in (2026-12-20 B, review item 15). */
  picked: "Picked for this portion",
  everything: "Everything linked",
});

/** The guide's one-sentence hook, when the answer carries one (read as optional: a guide without it shows no lede). */
export function guideHook(answer: { guide: unknown } | null | undefined): string | null {
  const guide = answer?.guide, value = guide && typeof guide === "object" ? (guide as Record<string, unknown>).hook : undefined;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
/** The summary split at its closing paragraph when that paragraph is about what teachers take up ("A teacher might take up several threads…"). */
export function splitThreads(text: string): { body: string; threads: string | null } {
  const blocks = text.replace(/\r\n?/g, "\n").split(/\n{2,}/).map(block => block.trim()).filter(Boolean);
  const last = blocks.at(-1);
  if (blocks.length < 2 || !last || !/\bteachers?\b/i.test(last)) return { body: text, threads: null };
  return { body: blocks.slice(0, -1).join("\n\n"), threads: last };
}
/** The filter chips appear only from this many sources. */
export const SOURCE_FILTER_FROM = 6;
export { sourcesLabelText, translationLabelText };

/**
 * A portion's guide, as the reading page uses it: the guide itself, the stars kept on this device for the portion's Shabbat, the guide's sources in
 * portion order, the aliyot as sections of the portion, and the sources at their verses for Read. `date` is the Shabbat the stars belong to
 * (null when the calendar does not reach the portion: the stars then last only this visit).
 */
export function usePortionGuide(slug: string | null, date: string | null, allVerses: readonly string[], rows: readonly SectionRow[] | null) {
  const guide = useWeeklyGuide(slug), stars = useWeekStars(date ?? "", slug ?? "");
  const sections = useMemo(() => rows ? sectionsOf(rows, allVerses) : [], [rows, allVerses]);
  // In portion order: by the verse each source is read with.
  const picks = useMemo(() => (guide.answer?.guide.highlights ?? []).filter(item => allVerses.includes(item.verse))
    .map((item, at) => ({ item, at })).sort((a, b) => allVerses.indexOf(a.item.verse) - allVerses.indexOf(b.item.verse) || a.at - b.at).map(row => row.item), [guide.answer, allVerses]);
  // The starred sources' refs in portion order, for Print with starred sources.
  const starredRefs = useMemo(() => [...new Set(picks.filter(item => isStarred(stars, item)).map(item => item.ref))], [picks, stars]);
  const starred = guide.answer ? <StarredSources picks={picks} stars={stars} rabbiName={guide.answer.rabbiName} /> : null;
  /** Whether the Sources tab has anything to show: while the guide is still loading it is assumed to. */
  const hasSources = guide.loading || guide.failed || picks.length > 0;
  return { guide, stars, sections, picks, starredRefs, starred, hasSources };
}
export type PortionGuide = ReturnType<typeof usePortionGuide>;

/**
 * Overview: the summary (an approved one, else the guide's labeled draft), "Threads to take up", then the seven aliyot at full width under them (Daniel,
 * 2026-12-20: never a side column), each opening Read there and offering Chant there. `hookInBand`: a Shabbat's page carries the hook on its band,
 * so the body does not say it again.
 */
export function Overview({ summary, guide, rows, sections, slug, picks, allVerses, onAliyah, hookInBand = false }: {
  summary: ApprovedPortionSummary | null; guide: WeeklyGuideState; rows: readonly SectionRow[] | null; sections: readonly Section[]; slug: string;
  picks: readonly WeeklyStudyHighlight[]; allVerses: readonly string[]; onAliyah(n: string, tab: "read" | "chant"): void; hookInBand?: boolean;
}) {
  const shortName = useIdentity().shortName, draft = summary ? null : guide.answer;
  const label = draft ? { origin: "claude" as const, reviewed: false, rabbiName: draft.rabbiName } : null;
  const prose = summary?.summary ?? draft?.guide.overview ?? null;
  const lines = summary ? summary.outline.map(item => item.line) : draft?.guide.aliyot ?? [];
  const aliyot = sections.filter(row => row.n !== "M").map(row => ({
    n: row.n, ref: (rows?.find(item => item.n === row.n)?.ref ?? "").replace(/(\d)-(\d)/g, "$1–$2"), count: row.end - row.start,
    line: summary ? summary.outline.find(item => String(item.aliyah) === row.n)?.line ?? null : draft?.guide.aliyot[Number(row.n) - 1] ?? null,
    sources: picks.filter(item => { const at = allVerses.indexOf(item.verse); return at >= row.start && at < row.end; }).length,
  }));
  const hook = hookInBand ? null : guideHook(guide.answer), split = prose ? splitThreads(prose) : null, id = useId();
  const draftLabel = guide.answer ? <p className={styles.label} data-guide-label="claude-draft">{guideLabelText({ origin: "claude", reviewed: false, rabbiName: guide.answer.rabbiName }, shortName)}</p> : null;
  return <div className={styles.overview}>
    <div className={styles.overviewMain}>
    {/* The hook: one sentence in larger type, with the guide's label beneath it (Claude wrote it, and it is not yet reviewed). */}
    {hook && <div className={styles.ledeBlock}><p className={styles.lede} data-testid="week-hook">{hook}</p>{draftLabel}</div>}
    {prose && split && <div className={styles.summary} data-week-summary={summary ? "approved" : "draft"}>
      <MarkdownLite text={split.body} className={styles.prose} />
      {split.threads && <section className={styles.threads} aria-labelledby={`${id}-threads`} data-testid="week-threads">
        <h2 id={`${id}-threads`} className={styles.threadsHeading}>{HOME_STRINGS.threads}</h2>
        <MarkdownLite text={split.threads} className={styles.prose} />
      </section>}
      {summary ? <p className={styles.label} data-portion-summary-credit="">{summary.credit}</p>
        : label && !hook && <p className={styles.label} data-guide-label={guideLabelState(label)}>{guideLabelText(label, shortName)}</p>}
    </div>}
    {guide.loading && !prose && <p role="status" className={styles.loading}>{HOME_STRINGS.sourcesLoading}</p>}
    </div>
    {/* The aliyot wait for the guide (or its failure), so the story arriving above them never pushes them down the page. */}
    {guide.loading && !prose ? null : aliyot.length > 0 ? <div className={styles.overviewAliyot}>
    <h2 className={styles.sectionHeading}>{HOME_STRINGS.aliyot}</h2>
    <ol className={styles.aliyot}>
      {aliyot.map(row => <li key={row.n} className={styles.aliyahRow}>
        <button type="button" className={styles.aliyah} data-testid="week-aliyah" data-aliyah={row.n} onClick={() => onAliyah(row.n, "read")}>
          <span className={styles.aliyahNumber} aria-hidden="true">{row.n}</span>
          <span className={styles.aliyahBody}>
            <span className={styles.aliyahMeta}><span className="sr-only">Aliyah {row.n}, </span><bdi dir="ltr">{row.ref}</bdi><span className={styles.aliyahCount}> · {row.count === 1 ? "1 verse" : `${row.count} verses`}</span>
              {row.sources > 0 && <span className={styles.aliyahCount} data-testid="week-aliyah-sources" data-count={row.sources}> · {HOME_STRINGS.aliyahSources(row.sources)}</span>}</span>
            {row.line && <span className={styles.aliyahLine}>{row.line}</span>}
          </span>
          <svg className={styles.chevron} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        <button type="button" className={styles.aliyahChant} data-testid="week-aliyah-chant" data-aliyah={row.n} aria-label={HOME_STRINGS.chantAliyah(row.n)} onClick={() => onAliyah(row.n, "chant")}>
          {noteIcon}<span>{HOME_STRINGS.chant}</span></button>
      </li>)}
    </ol></div> : lines.length > 0 && <div className={styles.overviewAliyot}>
    {/* The calendar gave no aliyot for this portion (it does not reach it, or reads it as half of a double): the guide's lines alone. */}
    <h2 className={styles.sectionHeading}>{HOME_STRINGS.aliyot}</h2>
    <ol className={styles.aliyot} data-testid="week-aliyah-lines">
      {lines.map((line, at) => <li key={at} className={styles.aliyahPlain}><span className={styles.aliyahNumber} aria-hidden="true">{at + 1}</span>
        <span className={styles.aliyahBody}><span className="sr-only">Aliyah {at + 1}, </span><span className={styles.aliyahLine}>{line}</span></span></li>)}
    </ol></div>}
    <div className={styles.overviewMore}><WeeklySources slug={slug} /></div>
  </div>;
}

const noteIcon = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M9 17.5V5.5l10-2v12M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" /></svg>;
type Stars = ReturnType<typeof useWeekStars>;
type SourceFilter = WeeklySourceKind | "starred" | null;
const isStarred = (stars: Stars, item: WeeklyStudyHighlight) => stars.starred.has(starKey(item));

/** Sources: the guide's picks, each read on the page. `part`: the reading is part of the portion, so only the sources on its verses are shown, with
 * one link to all of them. */
export function Sources({ guide, picks, stars, onVerse, part, allVerses = [], scopes }: { guide: WeeklyGuideState; picks: readonly WeeklyStudyHighlight[]; stars: Stars; onVerse(verse: string): void;
  part?: Readonly<{ name: string; href: string; verses: ReadonlySet<string> }>; allVerses?: readonly string[]; scopes?: readonly { label: string; verses: readonly string[] }[] }) {
  const identity = useIdentity(), answer = guide.answer, [kind, setKind] = useState<SourceFilter>(null), [view, setView] = useState<"hits" | "explore">("hits");
  const explorerVerses = part ? [...part.verses] : allVerses;
  const kinds = useMemo(() => WEEKLY_SOURCE_KINDS.filter(value => picks.some(item => item.kind === value)), [picks]);
  const greatest = part && answer ? <PartSources answer={answer} picks={picks.filter(item => part.verses.has(item.verse))} stars={stars} onVerse={onVerse} part={part} /> : guide.failed ? <p role="status" className={styles.loading}>{HOME_STRINGS.sourcesFailed} <button type="button" className={styles.inlineButton} onClick={guide.retry}>{HOME_STRINGS.tryAgain}</button></p>
    : guide.loading ? <p role="status" className={styles.loading}>{HOME_STRINGS.sourcesLoading}</p>
      : !answer || picks.length === 0 ? <p className={styles.loading}>{HOME_STRINGS.sourcesNone}</p>
        : <GreatestHits identity={identity} answer={answer} picks={picks} stars={stars} onVerse={onVerse} kind={kind} onKind={setKind} kinds={kinds} />;
  if (!explorerVerses.length) return greatest;
  return <div className={styles.sourcePaths}>
    <div className={styles.sourcePathTabs} role="group" aria-label="Sources"><button type="button" aria-pressed={view === "hits"} onClick={() => setView("hits")}>{HOME_STRINGS.picked}</button><button type="button" aria-pressed={view === "explore"} onClick={() => setView("explore")}>{HOME_STRINGS.everything}</button></div>
    {view === "hits" ? greatest : <SourcesExplorer key={explorerVerses.join("\u0001")} verses={explorerVerses} scopes={scopes} onReadAround={onVerse} />}
  </div>;
}

function GreatestHits({ identity, answer, picks, stars, onVerse, kind, onKind, kinds }: { identity: ReturnType<typeof useIdentity>; answer: NonNullable<WeeklyGuideState["answer"]>; picks: readonly WeeklyStudyHighlight[]; stars: Stars; onVerse(verse: string): void; kind: SourceFilter; onKind(value: SourceFilter): void; kinds: readonly WeeklySourceKind[] }) {
  // Starred is a chip whenever something is starred, however few the sources; the kinds only from six sources of two or more kinds.
  const anyStarred = picks.some(item => isStarred(stars, item)), filtering = picks.length >= SOURCE_FILTER_FROM && kinds.length > 1;
  const shown: SourceFilter = kind === "starred" ? (anyStarred ? kind : null) : filtering && kind && kinds.includes(kind) ? kind : null;
  const chips: SourceFilter[] = [null, ...anyStarred ? ["starred" as const] : [], ...filtering ? kinds : []];
  return <div className={styles.sources}>
    <p className={styles.label} data-guide-label="claude-draft">{sourcesLabelText(identity.shortName, answer.rabbiName)}</p>
    {chips.length > 1 && <div className={styles.kindChips} role="group" aria-label={HOME_STRINGS.sourceKinds} data-testid="week-source-kinds">
      {chips.map(value => <button key={value ?? "all"} type="button" className={styles.kindChip} aria-pressed={value === shown} data-kind={value ?? "all"}
        onClick={() => onKind(value)}>{value === null ? HOME_STRINGS.allKinds : value === "starred" ? HOME_STRINGS.starredKind : value}</button>)}
    </div>}
    {/* A card filtered out is hidden rather than dropped, so a text already loaded stays loaded. */}
    {picks.map(item => <SourceCard key={starKey(item)} item={item} hidden={shown === "starred" ? !isStarred(stars, item) : shown !== null && item.kind !== shown} rabbiName={answer.rabbiName}
      starred={isStarred(stars, item)} onStar={stars.toggle} onVerse={onVerse} />)}
    <ShelfLinksCredit productName={identity.productName} label={HOME_STRINGS.sourceTexts} />
  </div>;
}

/** The sources on a part of the portion: no filter chips (a part has few), then the one link to all of the portion's sources. */
function PartSources({ answer, picks, stars, onVerse, part }: { answer: NonNullable<WeeklyGuideState["answer"]>; picks: readonly WeeklyStudyHighlight[]; stars: Stars; onVerse(verse: string): void;
  part: Readonly<{ name: string; href: string }> }) {
  const identity = useIdentity();
  return <div className={styles.sources}>
    {picks.length > 0 ? <p className={styles.label} data-guide-label="claude-draft">{sourcesLabelText(identity.shortName, answer.rabbiName)}</p>
      : <p className={styles.loading} data-testid="week-sources-none-here">{HOME_STRINGS.sourcesNoneHere}</p>}
    {picks.map(item => <SourceCard key={starKey(item)} item={item} hidden={false} rabbiName={answer.rabbiName} starred={isStarred(stars, item)} onStar={stars.toggle} onVerse={onVerse} />)}
    <p><a className={styles.allSourcesLink} href={part.href} data-testid="week-all-sources">{HOME_STRINGS.allSources(part.name)}</a></p>
    {picks.length > 0 && <ShelfLinksCredit productName={identity.productName} label={HOME_STRINGS.sourceTexts} />}
  </div>;
}

/** Read, once verses are chosen: the starred sources gathered under them, in portion order (nothing when none are starred). */
function StarredSources({ picks, stars, rabbiName }: { picks: readonly WeeklyStudyHighlight[]; stars: Stars; rabbiName: string }) {
  const id = useId(), productName = useIdentity().productName, starred = picks.filter(item => isStarred(stars, item));
  if (!starred.length) return null;
  return <section className={styles.starred} aria-labelledby={`${id}-starred`} data-testid="week-starred">
    <h3 id={`${id}-starred`} className={styles.starredHeading}>{HOME_STRINGS.starredSources}</h3>
    {starred.map(item => <SourceCard key={starKey(item)} item={item} hidden={false} rabbiName={rabbiName} starred onStar={stars.toggle} compact />)}
    <ShelfLinksCredit productName={productName} label={HOME_STRINGS.sourceTexts} />
  </section>;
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
