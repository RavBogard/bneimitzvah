"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { attentionCount } from "../../../lib/readings/attention";
import { aramaicText, ShelfLinksCredit, SourceText } from "../workspace/study/shelf-view";
import { fetchShelf, type ShelfView } from "../workspace/study/shelf-api";
import type { ShelfWork } from "../../../lib/readings/shelf";
import styles from "./sources-explorer.module.css";

type Kind = "all" | string;
type Work = Readonly<{ work: ShelfWork; key: string }>;
const TOP_KINDS = Object.freeze(["all", "Commentary", "Midrash", "Talmud", "Rashi", "WomensCommentary"]);
const SUBJECTS: Readonly<Record<string, string>> = Object.freeze({ "Exodus 12:2": "The first month", "Exodus 12:15": "Removing leaven", "Exodus 12:20": "Eating matzah" });

function matchesKind(work: ShelfWork, kind: Kind): boolean {
  if (kind === "all") return true;
  if (kind === "Rashi") return work.title === "Rashi";
  if (kind === "WomensCommentary") return /women.?s commentary/iu.test(work.title);
  return work.category === kind;
}
function allWorks(value: ShelfView | null, kind: Kind, search: string): Work[] {
  if (!value) return [];
  const needle = search.trim().toLocaleLowerCase();
  return value.groups.flatMap(group => group.works).filter(work => matchesKind(work, kind)
    && (!needle || `${work.title} ${work.heTitle ?? ""}`.toLocaleLowerCase().includes(needle)))
    .map(work => ({ work, key: `${work.category}|${work.title}` }));
}

/** Sefaria's public source library, kept separate from the staff-curated weekly guide. */
export function SourcesExplorer({ verses, onReadAround }: { verses: readonly string[]; onReadAround(verse: string): void }) {
  const [kind, setKind] = useState<Kind>("all"), [focus, setFocus] = useState(verses[0] ?? null), [answer, setAnswer] = useState<ShelfView | null>(null);
  const [failed, setFailed] = useState(false), [search, setSearch] = useState(""), [opened, setOpened] = useState<string | null>(null), [citation, setCitation] = useState<string | null>(null), [retry, setRetry] = useState(0);
  const results = useRef<HTMLElement | null>(null);
  const scopeKey = verses.join("\u0001");
  useEffect(() => { setFocus(verses[0] ?? null); setOpened(null); setCitation(null); setSearch(""); }, [scopeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => verses.map(verse => ({ verse, links: attentionCount(verse, kind) })), [verses, kind]);
  const leaders = useMemo(() => counts.filter(row => row.links !== null && row.links > 0).sort((a, b) => b.links! - a.links!).slice(0, 3), [counts]);
  const max = Math.max(1, ...counts.map(row => row.links ?? 0));
  useEffect(() => {
    if (!focus) return;
    const controller = new AbortController(); setAnswer(null); setFailed(false); setOpened(null); setCitation(null);
    fetchShelf(focus, controller.signal).then(value => { if (!controller.signal.aborted) setAnswer(value); }, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [focus, retry]);
  const categories = useMemo(() => answer ? [...new Set(answer.groups.flatMap(group => group.works.map(work => work.category)))].sort() : [], [answer]);
  const shown = allWorks(answer, kind, search), linked = shown.map(({ work }) => work.items.reduce((total, item) => total + item.segments, 0) + work.more), totalLinks = linked.reduce((total, value) => total + value, 0);
  const dominantAt = linked.reduce((best, value, at) => value > (linked[best] ?? -1) ? at : best, 0), dominant = shown[dominantAt], dominantLinks = linked[dominantAt] ?? 0;
  const chooseKind = (next: Kind) => { setKind(next); setOpened(null); setCitation(null); };
  const focusVerse = (verse: string) => { setFocus(verse); setOpened(null); setCitation(null); requestAnimationFrame(() => results.current?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  return <section className={styles.explorer} aria-label="Explore all sources">
    <header className={styles.head}><h2>Explore all</h2><p>Linked sources from Sefaria. Link counts help you choose where to begin. They do not measure importance.</p></header>
    {leaders.length > 0 && <section className={styles.leaders} aria-labelledby="most-discussed"><h3 id="most-discussed">Most discussed in this reading</h3><div className={styles.leaderList}>
      {leaders.map(row => <button type="button" key={row.verse} onClick={() => focusVerse(row.verse)} aria-pressed={focus === row.verse}><bdi dir="ltr">{row.verse}</bdi><span>{SUBJECTS[row.verse] ?? "Linked sources"} · {row.links} links</span></button>)}
    </div><p className={styles.countNote}>TorahHeatMap links for this reading and source kind.</p></section>}
    <div className={styles.controls}><div className={styles.kinds} role="group" aria-label="Kind of source">
      {TOP_KINDS.map(value => <button type="button" key={value} aria-pressed={kind === value} onClick={() => chooseKind(value)}>{value === "all" ? "All" : value === "WomensCommentary" ? "Women’s Commentary" : value}</button>)}
      {categories.filter(value => !TOP_KINDS.includes(value)).length > 0 && <select value={TOP_KINDS.includes(kind) ? "" : kind} onChange={event => event.target.value && chooseKind(event.target.value)} aria-label="More source kinds"><option value="">More kinds</option>{categories.filter(value => !TOP_KINDS.includes(value)).map(value => <option value={value} key={value}>{value}</option>)}</select>}
    </div></div>
    <details className={styles.mapDetails} open={verses.length <= 35}><summary>{verses.length === 1 ? "This verse" : `Map of ${verses.length} verses`}</summary><div className={styles.map} aria-label="Source attention by verse">{counts.map(row => { const value = row.links ?? 0, level = Math.round(value / max * 4); return <button type="button" key={row.verse} className={styles.verse} data-level={level} aria-label={row.verse} aria-pressed={focus === row.verse} onClick={() => focusVerse(row.verse)}><b>{row.verse.replace(/^.* /, "")}</b><span>{row.links === null ? "Choose" : `${value} links`}</span></button>; })}</div></details>
    <p className={styles.legend}>Brighter blue means more matching links. Choose a verse to see its distinct works.</p>
    <section ref={results} className={styles.results} aria-live="polite"><div className={styles.resultHead}><h3>{focus ?? "Sources"}</h3>{answer && <button type="button" className={styles.readAround} onClick={() => focus && onReadAround(focus)}>Read around this verse</button>}</div><label className="sr-only" htmlFor="source-work-search">Find a source</label><input id="source-work-search" className={styles.search} value={search} onChange={event => { setSearch(event.target.value); setOpened(null); setCitation(null); }} placeholder="Find a commentator in English or Hebrew" type="search" />
      {failed && <p className={styles.status}>This verse’s sources did not load. <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
      {!answer && !failed && <p className={styles.status}>Loading linked sources…</p>}
      {answer && <p className={styles.status}>{shown.length === 1 ? "1 distinct work" : `${shown.length} distinct works`} on this verse. {totalLinks} linked sources shown.</p>}
      {answer && dominant && shown.length > 1 && totalLinks >= 10 && dominantLinks > totalLinks / 2 && <p className={styles.status}>{dominantLinks} of {totalLinks} links come from {dominant.work.title}.</p>}
      {shown.map(({ work, key }) => <article key={key} className={styles.work}><button type="button" aria-expanded={opened === key} onClick={() => { const next = opened === key ? null : key; setOpened(next); setCitation(next && work.items[0] ? `${key}|${work.items[0].ref}` : null); }}><span><b>{work.title}</b>{work.heTitle && <bdi dir="rtl" className={styles.hebrew}>{work.heTitle}</bdi>}</span><small>{work.items.length === 1 ? "1 citation" : `${work.items.length} citations`}</small></button>
        {opened === key && <div className={styles.citations}>{work.items.map(item => <div key={item.ref}>
          <button type="button" className={styles.citation} onClick={() => setCitation(current => current === `${key}|${item.ref}` ? null : `${key}|${item.ref}`)}><bdi dir="ltr">{item.ref}</bdi></button>
          {citation === `${key}|${item.ref}` && <SourceText reference={item.ref} language={aramaicText(work.category) ? "arc" : "he"} />}
        </div>)}</div>}
      </article>)}
      {answer && !shown.length && <p className={styles.status}>No source matches this filter here.</p>}
    </section>
    {answer && <><p className={styles.status}><a href={answer.sefariaUrl} target="_blank" rel="noopener noreferrer">All linked sources on Sefaria</a></p><ShelfLinksCredit productName={answer.productName} label="Explore all" /></>}
  </section>;
}
