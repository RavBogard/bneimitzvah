"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { attentionCount } from "../../../lib/readings/attention";
import { matchesWork } from "../../../lib/readings/work-search";
import { aramaicText, ShelfLinksCredit, SourceText } from "../workspace/study/shelf-view";
import { fetchShelf, type ShelfView } from "../workspace/study/shelf-api";
import type { ShelfWork } from "../../../lib/readings/shelf";
import styles from "./sources-explorer.module.css";

type Kind = "all" | string;
type Work = Readonly<{ work: ShelfWork; key: string }>;
const TOP_KINDS = Object.freeze(["all", "Commentary", "Midrash", "Talmud", "Rashi", "WomensCommentary"]);
const MORE_KINDS = Object.freeze(["Halakhah", "Kabbalah", "Musar", "Chasidut"]);
const CITATIONS_PAGE = 8;
const SUBJECTS: Readonly<Record<string, string>> = Object.freeze({ "Exodus 12:2": "The first month", "Exodus 12:15": "Removing leaven", "Exodus 12:20": "Eating matzah" });

function matchesKind(work: ShelfWork, kind: Kind): boolean {
  if (kind === "all") return true;
  if (kind === "Rashi") return work.title === "Rashi";
  if (kind === "WomensCommentary") return /women.?s commentary/iu.test(work.title);
  if (kind === "Chasidut") return work.category === "Chasidut" || work.category === "Hasidut";
  return work.category === kind;
}
function allWorks(value: ShelfView | null, kind: Kind, search: string): Work[] {
  if (!value) return [];
  return value.groups.flatMap(group => group.works).filter(work => matchesKind(work, kind)
    && matchesWork(work.title, work.heTitle, search))
    .map(work => ({ work, key: `${work.category}|${work.title}` }));
}

/** Sefaria's public source library, kept separate from the staff-curated weekly guide. */
export function SourcesExplorer({ verses, scopes = [], onReadAround }: { verses: readonly string[]; scopes?: readonly { label: string; verses: readonly string[] }[]; onReadAround(verse: string): void }) {
  const [scope, setScope] = useState("whole"), [kind, setKind] = useState<Kind>("all"), [focus, setFocus] = useState(verses[0] ?? null), [answer, setAnswer] = useState<ShelfView | null>(null);
  const [failed, setFailed] = useState(false), [search, setSearch] = useState(""), [opened, setOpened] = useState<string | null>(null), [citation, setCitation] = useState<string | null>(null), [retry, setRetry] = useState(0), [searchRun, setSearchRun] = useState(0), [selectedWork, setSelectedWork] = useState<string | null>(null), [citationLimits, setCitationLimits] = useState<Readonly<Record<string, number>>>({});
  const [discovery, setDiscovery] = useState<Readonly<{ checked: number; failed: number; matches: readonly string[]; running: boolean }> | null>(null), [allMatches, setAllMatches] = useState(false);
  const results = useRef<HTMLElement | null>(null);
  const options = useMemo(() => [{ value: "whole", label: "Whole reading", verses }, ...scopes.filter(option => option.verses.length).map((option, at) => ({ ...option, value: `scope-${at}` }))], [scopes, verses]);
  const chosenScope = options.find(option => option.value === scope) ?? options[0]!;
  const visibleVerses = chosenScope.verses;
  const scopeKey = visibleVerses.join("\u0001");
  useEffect(() => { setFocus(visibleVerses[0] ?? null); setOpened(null); setCitation(null); setDiscovery(null); setSelectedWork(null); setCitationLimits({}); setAllMatches(false); }, [scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => visibleVerses.map(verse => ({ verse, links: attentionCount(verse, kind) })), [visibleVerses, kind]);
  const leaders = useMemo(() => counts.filter(row => row.links !== null && row.links > 0).sort((a, b) => b.links! - a.links!).slice(0, 3), [counts]);
  const max = Math.max(1, ...counts.map(row => row.links ?? 0));
  useEffect(() => {
    if (!focus) return;
    const controller = new AbortController(); setAnswer(null); setFailed(false); setOpened(null); setCitation(null);
    fetchShelf(focus, controller.signal).then(value => { if (!controller.signal.aborted) { setAnswer(value); if (selectedWork) { const work = value.groups.flatMap(group => group.works).find(row => row.title === selectedWork); if (work) { const key = `${work.category}|${work.title}`; setOpened(key); setCitation(work.items[0] ? `${key}|${work.items[0].ref}` : null); } } } }, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [focus, retry, selectedWork]);
  const categories = useMemo(() => answer ? [...new Set(answer.groups.flatMap(group => group.works.map(work => work.category === "Hasidut" ? "Chasidut" : work.category)))].sort() : [], [answer]);
  const moreKinds = useMemo(() => [...new Set([...MORE_KINDS, ...categories, kind])].filter(value => value !== "all" && !TOP_KINDS.includes(value)).sort(), [categories, kind]);
  const shown = allWorks(answer, kind, search), linked = shown.map(({ work }) => work.items.reduce((total, item) => total + item.segments, 0) + work.more), totalLinks = linked.reduce((total, value) => total + value, 0);
  const dominantAt = linked.reduce((best, value, at) => value > (linked[best] ?? -1) ? at : best, 0), dominant = shown[dominantAt], dominantLinks = linked[dominantAt] ?? 0;
  const chooseKind = (next: Kind) => { setKind(next); setOpened(null); setCitation(null); setSearchRun(0); setDiscovery(null); setSelectedWork(null); setAllMatches(false); };
  const focusVerse = (verse: string) => { setFocus(verse); if (!selectedWork) { setOpened(null); setCitation(null); } requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })); };
  useEffect(() => {
    if (!searchRun || !search.trim() || !visibleVerses.length) return;
    const controller = new AbortController(); let next = 0, checked = 0, failures = 0; const matches = new Set<string>();
    setDiscovery({ checked: 0, failed: 0, matches: [], running: true });
    const worker = async () => {
      while (!controller.signal.aborted) {
        const at = next++; if (at >= visibleVerses.length) return;
        const verse = visibleVerses[at]!;
        try {
          const shelf = await fetchShelf(verse, controller.signal);
          if (allWorks(shelf, kind, search).some(row => !selectedWork || row.work.title === selectedWork)) matches.add(verse);
        } catch { if (!controller.signal.aborted) failures++; }
        checked++;
        if (!controller.signal.aborted) setDiscovery({ checked, failed: failures, matches: [...matches].sort((a, b) => visibleVerses.indexOf(a) - visibleVerses.indexOf(b)), running: checked < visibleVerses.length });
      }
    };
    void Promise.all([worker(), worker()]).then(() => { if (!controller.signal.aborted) setDiscovery({ checked, failed: failures, matches: [...matches].sort((a, b) => visibleVerses.indexOf(a) - visibleVerses.indexOf(b)), running: false }); });
    return () => controller.abort();
  }, [kind, scopeKey, search, searchRun, selectedWork, visibleVerses]);
  const scopedMatches = discovery?.matches ?? [];
  const moveMatch = (direction: -1 | 1) => {
    if (!scopedMatches.length) return;
    const at = scopedMatches.indexOf(focus ?? ""), next = scopedMatches[(at + direction + scopedMatches.length) % scopedMatches.length]!;
    focusVerse(next);
  };
  return <section className={styles.explorer} aria-label="Everything linked">
    <header className={styles.head}><h2>Everything linked</h2><p>Linked sources from Sefaria. Link counts help you choose where to begin. They do not measure importance.</p></header>
    {options.length > 1 && <label className={styles.scope}>Show <select value={chosenScope.value} onChange={event => { setScope(event.target.value); setSearchRun(0); setAllMatches(false); }}>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
    {leaders.length > 0 && <section className={styles.leaders} aria-labelledby="most-discussed"><h3 id="most-discussed">Most discussed in {chosenScope.label.toLocaleLowerCase()}</h3><div className={styles.leaderList} role="group" aria-label="Most discussed verses">
      {leaders.map(row => <button type="button" key={row.verse} onClick={() => focusVerse(row.verse)} aria-pressed={focus === row.verse}><bdi dir="ltr">{row.verse}</bdi><span>{SUBJECTS[row.verse] ?? "Linked sources"} · {row.links} links</span></button>)}
    </div><p className={styles.countNote}>TorahHeatMap links for this reading and source kind.</p></section>}
    <div className={styles.controls}><div className={styles.kinds} role="group" aria-label="Kind of source">
      {TOP_KINDS.map(value => <button type="button" key={value} aria-pressed={kind === value} onClick={() => chooseKind(value)}>{value === "all" ? "All" : value === "WomensCommentary" ? "Women’s Commentary" : value}</button>)}
      <select value={TOP_KINDS.includes(kind) ? "" : kind} onChange={event => event.target.value && chooseKind(event.target.value)} aria-label="More source kinds"><option value="">More kinds</option>{moreKinds.map(value => <option value={value} key={value}>{value === "WomensCommentary" ? "Women’s Commentary" : value}</option>)}</select>
    </div></div>
    <details className={styles.mapDetails} open={visibleVerses.length <= 35}><summary>{visibleVerses.length === 1 ? "This verse" : `Map of ${visibleVerses.length} verses`}</summary><div className={styles.map} aria-label="Source attention by verse">{counts.map((row, at) => { const value = row.links ?? 0, level = Math.round(value / max * 4), count = row.links === null ? "source kind not indexed" : `${value} links`, matches = scopedMatches.includes(row.verse), chapter = row.verse.replace(/^.* /, "").split(":")[0], previous = at ? counts[at - 1]!.verse.replace(/^.* /, "").split(":")[0] : null; return <button type="button" key={row.verse} className={styles.verse} data-level={level} data-match={matches || undefined} data-chapter-start={previous !== chapter || undefined} aria-label={`${row.verse}, ${count}${matches ? ", matches selected work" : ""}`} aria-pressed={focus === row.verse} onClick={() => focusVerse(row.verse)}><b>{row.verse.replace(/^.* /, "")}</b><span>{row.links === null ? "Choose" : `${value} links`}</span></button>; })}</div></details>
    <p className={styles.legend}>Brighter blue means more matching links. Choose a verse to see its distinct works.</p>
    <section ref={results} className={styles.results} aria-live="polite"><div className={styles.resultHead}><h3>{focus ?? "Sources"}</h3>{answer && <button type="button" className={styles.readAround} onClick={() => focus && onReadAround(focus)}>Read around this verse</button>}</div><label className="sr-only" htmlFor="source-work-search">Find a source</label><div className={styles.searchRow}><input id="source-work-search" className={styles.search} value={search} onChange={event => { setSearch(event.target.value); setSearchRun(0); setOpened(null); setCitation(null); setDiscovery(null); setSelectedWork(null); setAllMatches(false); }} placeholder="Find a commentator in English or Hebrew" type="search" /><button type="button" className={styles.searchReading} disabled={!search.trim()} onClick={() => setSearchRun(value => value + 1)}>Search this reading</button></div>
      {discovery && <div className={styles.discovery} role="status"><p>{discovery.running ? `Checking ${discovery.checked} of ${visibleVerses.length} verses…` : `Checked ${discovery.checked} of ${visibleVerses.length} verses.`}{discovery.failed ? ` ${discovery.failed} unavailable; results may be incomplete.` : ""}</p>{discovery.matches.length > 0 && <div role="group" aria-label="Verses matching this source"><span>{selectedWork ? `${selectedWork} appears on ${discovery.matches.length} verses.` : `${discovery.matches.length} matching verses.`}</span>{selectedWork && <><button type="button" disabled={discovery.matches.length < 2} onClick={() => moveMatch(-1)}>Previous</button><button type="button" disabled={discovery.matches.length < 2} onClick={() => moveMatch(1)}>Next</button></>}{discovery.matches.slice(0, allMatches ? undefined : 4).map(verse => <button type="button" key={verse} onClick={() => focusVerse(verse)}>{verse}</button>)}{discovery.matches.length > 4 && <button type="button" onClick={() => setAllMatches(value => !value)}>{allMatches ? "Show fewer matches" : `Show all ${discovery.matches.length} matches`}</button>}<button type="button" onClick={() => { setSelectedWork(null); setDiscovery(null); setSearchRun(0); setSearch(""); setAllMatches(false); setOpened(null); setCitation(null); }}>Clear work</button></div>}{!discovery.running && !discovery.matches.length && <p>{discovery.failed ? "No matching works were found in the verses that answered." : "No matching works found in this scope."}</p>}</div>}
      {failed && <p className={styles.status}>This verse’s sources did not load. <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
      {!answer && !failed && <p className={styles.status}>Loading linked sources…</p>}
      {answer && <p className={styles.status}>{shown.length === 1 ? "1 distinct work" : `${shown.length} distinct works`} on this verse. {totalLinks} linked sources shown.</p>}
      {answer && dominant && shown.length > 1 && totalLinks >= 10 && dominantLinks > totalLinks / 2 && <p className={styles.status}>{dominantLinks} of {totalLinks} links come from {dominant.work.title}.</p>}
      {shown.map(({ work, key }) => <article key={key} className={styles.work}><button type="button" aria-expanded={opened === key} onClick={() => { const next = opened === key ? null : key; setOpened(next); setCitation(next && work.items.length <= CITATIONS_PAGE && work.items[0] ? `${key}|${work.items[0].ref}` : null); }}><span><b>{work.title}</b>{work.heTitle && <bdi dir="rtl" className={styles.hebrew}>{work.heTitle}</bdi>}</span><small>{work.items.length + work.more === 1 ? "1 citation" : `${work.items.length + work.more} citations`}</small></button>
        {opened === key && <div className={styles.citations}><button type="button" className={styles.findWork} aria-pressed={selectedWork === work.title} onClick={() => { setSelectedWork(work.title); setSearch(work.title); setSearchRun(value => value + 1); setAllMatches(false); }}>Find this work in {chosenScope.label.toLocaleLowerCase()}</button>{work.items.slice(0, citationLimits[key] ?? CITATIONS_PAGE).map(item => <div key={item.ref}>
          <button type="button" className={styles.citation} onClick={() => setCitation(current => current === `${key}|${item.ref}` ? null : `${key}|${item.ref}`)}><bdi dir="ltr">{item.ref}</bdi></button>
          {citation === `${key}|${item.ref}` && <SourceText reference={item.ref} language={aramaicText(work.category) ? "arc" : "he"} />}
        </div>)}{(citationLimits[key] ?? CITATIONS_PAGE) < work.items.length && <div className={styles.citationActions}><button type="button" className={styles.loadMore} onClick={() => setCitationLimits(value => ({ ...value, [key]: Math.min(work.items.length, (value[key] ?? CITATIONS_PAGE) + CITATIONS_PAGE) }))}>Load more citations ({Math.min(CITATIONS_PAGE, work.items.length - (citationLimits[key] ?? CITATIONS_PAGE))})</button>{work.items.length > CITATIONS_PAGE * 2 && <button type="button" className={styles.loadMore} onClick={() => setCitationLimits(value => ({ ...value, [key]: work.items.length }))}>Show all {work.items.length} citations</button>}</div>}{work.more > 0 && <p className={styles.status}>This response is partial. More citations are available on Sefaria.</p>}</div>}
      </article>)}
      {answer && !shown.length && <p className={styles.status}>No source matches this filter here.</p>}
    </section>
    {answer && <><p className={styles.status}><a href={answer.sefariaUrl} target="_blank" rel="noopener noreferrer">All linked sources on Sefaria</a></p><ShelfLinksCredit productName={answer.productName} label="Everything linked" /></>}
  </section>;
}
