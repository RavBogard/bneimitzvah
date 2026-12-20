"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CommentaryCredits, CommentaryEntry, useWorkCommentary } from "../workspace/study/commentary-view";
import { ShelfLinksCredit, SourceText } from "../workspace/study/shelf-view";
import { fetchShelf, type ShelfView } from "../workspace/study/shelf-api";
import { useStudyLens } from "../workspace/study-lens";
import { COMMENTARY_WORKS } from "../../../lib/readings/commentary";
import { attentionCount } from "../../../lib/readings/attention";
import { matchesWork } from "../../../lib/readings/work-search";
import { canTranslateSegment } from "../../../lib/readings/ai-translation";
import type { ShelfWork } from "../../../lib/readings/shelf";
import styles from "./read-commentaries.module.css";

type State = Readonly<{ shelves: ReadonlyMap<string, ShelfView>; loading: ReadonlySet<string>; selected: readonly string[]; open: string | null; chooser: boolean }>;
type ReadCommentaries = Readonly<{ toolbar: ReactNode; book(ref: string): ReactNode; panel(ref: string): ReactNode }>;
const Context = createContext<ReadCommentaries | null>(null);
const commentaryWorks = (shelf: ShelfView | undefined) => shelf?.groups.find(group => group.key === "commentary")?.works ?? [];
const canonicalTitle = (title: string) => title === "The Torah; A Women's Commentary" ? COMMENTARY_WORKS.womens!.title : title;
const registryKeyForTitle = (title: string) => Object.values(COMMENTARY_WORKS).find(work => work.title === canonicalTitle(title))?.key;
const titleForRegistryKey = (key: string) => COMMENTARY_WORKS[key]?.title ?? key;
function translationFor(work: string, verse: string, index: number, comment: Parameters<typeof CommentaryEntry>[0]["comment"], editions: readonly { language: "he" | "en"; title: string; license: string }[]) {
  const edition = editions.find(item => item.language === "he");
  return edition ? { request: { work, verse, index, edition: edition.title }, eligible: canTranslateSegment(comment.hebrew, comment.english, edition.license) } : undefined;
}

function workAt(shelf: ShelfView | undefined, title: string): ShelfWork | undefined { return commentaryWorks(shelf).find(work => canonicalTitle(work.title) === canonicalTitle(title)); }
function AdditionalSources({ work }: { work: ShelfWork }) {
  const [open, setOpen] = useState(false), [shown, setShown] = useState(5), [citation, setCitation] = useState<string | null>(null), rest = work.items.slice(1);
  if (!rest.length && work.more === 0) return null;
  return <details onToggle={event => setOpen((event.currentTarget as HTMLDetailsElement).open)}><summary>{work.more + rest.length} more comments</summary>
    {open && <>{rest.slice(0, shown).map(item => <div key={item.ref}><button type="button" className={styles.citation} onClick={() => setCitation(current => current === item.ref ? null : item.ref)}><bdi dir="ltr">{item.ref}</bdi></button>{citation === item.ref && <SourceText reference={item.ref} language="he" />}</div>)}
      {shown < rest.length && <button type="button" onClick={() => setShown(value => Math.min(rest.length, value + 5))}>Show more</button>}{work.more > 0 && <p>More citations are available on Sefaria.</p>}</>}
  </details>;
}

function PreviewSource({ work, ref, onClose }: { work: ShelfWork; ref: string; onClose(): void }) {
  const key = registryKeyForTitle(work.title), registered = useWorkCommentary(key ?? "rashi", [ref], Boolean(key)), verse = registered.lookup.forVerse(ref);
  return <section className={styles.preview} aria-label={`Preview ${work.title}`}><header><b>Preview: {work.title}</b><button type="button" onClick={onClose}>Close preview</button></header>
    {verse.status === "ready" && verse.comments.length ? <><p className={styles.previewRef}><bdi dir="ltr">{ref}</bdi></p>{verse.comments.slice(0, 1).map((comment, index) => <CommentaryEntry key={index} comment={comment} words={[]} verseRef={ref} aiTranslation={key ? translationFor(key, ref, index, comment, verse.editions) : undefined} />)}<CommentaryCredits works={[registered]} refs={[ref]} /></>
      : key && verse.status === "loading" ? <p role="status">Loading {work.title}…</p>
      : work.items[0] ? <><p className={styles.previewRef}><bdi dir="ltr">{work.items[0].ref}</bdi></p><SourceText reference={work.items[0].ref} language="he" /></> : <p>This commentary has no citation here.</p>}
  </section>;
}

/** Load each selected work only when expanded. */
function SelectedWorkRow({ title, ref, fallback, initial }: { title: string; ref: string; fallback: ShelfWork; initial: boolean }) {
  const key = registryKeyForTitle(title), [expanded, setExpanded] = useState(initial), registered = useWorkCommentary(key ?? "rashi", [ref], Boolean(key) && expanded), verse = registered.lookup.forVerse(ref);
  return <section className={styles.selectedWork}><button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}><span aria-hidden="true">{expanded ? "−" : "+"}</span><b>{title}</b>{fallback.heTitle && <bdi dir="rtl">{fallback.heTitle}</bdi>}</button>
    {expanded && <div>{key && verse.status === "ready" && verse.comments.length ? <>{verse.comments.map((comment, index) => <CommentaryEntry key={index} comment={comment} words={[]} verseRef={ref} aiTranslation={translationFor(key, ref, index, comment, verse.editions)} />)}<CommentaryCredits works={[registered]} refs={[ref]} /></>
      : key && verse.status === "loading" ? <p role="status">Loading {title}…</p>
        : <><SourceText reference={fallback.items[0]!.ref} language="he" /><AdditionalSources work={fallback} /></>}</div>}
  </section>;
}

/** Registered works use our pinned, licensed editions. The public shelf remains the fallback for every other work. */
function RegisteredSource({ work, ref, refs, fallback, browseCount, onBrowse }: { work: string; ref: string; refs: readonly string[]; fallback?: ShelfWork; browseCount: number; onBrowse(): void }) {
  const source = useWorkCommentary(work, refs, true), verse = source.lookup.forVerse(ref);
  if (verse.status === "ready" && verse.comments.length) return <section className={styles.source}><h3>{COMMENTARY_WORKS[work]?.title ?? work}</h3>
    {verse.comments.map((comment, index) => <CommentaryEntry key={index} comment={comment} words={[]} verseRef={ref} aiTranslation={translationFor(work, ref, index, comment, verse.editions)} />)}
    <CommentaryCredits works={[source]} refs={[ref]} />
  </section>;
  if (verse.status === "loading") return <p role="status">Loading {COMMENTARY_WORKS[work]?.title ?? work}…</p>;
  if (fallback) return <section className={styles.source}><h3>{fallback.title} {fallback.heTitle && <bdi dir="rtl">{fallback.heTitle}</bdi>}</h3>
    <SourceText reference={fallback.items[0]!.ref} language="he" /><AdditionalSources work={fallback} />
  </section>;
  if (verse.status === "failed") return <p role="status">{COMMENTARY_WORKS[work]?.title ?? work} could not load. <button type="button" onClick={source.retry}>Try again</button></p>;
  if (verse.status === "ready" || verse.status === "none") return <p>{work === "rashi" ? "No Rashi on this verse. " : `No ${COMMENTARY_WORKS[work]?.title ?? work} on this verse. `}<button type="button" onClick={onBrowse}>Browse {browseCount || "all"} commentaries</button></p>;
  return null;
}

export function ReadCommentariesProvider({ refs, children }: { refs: readonly string[]; children: ReactNode }) {
  const lens = useStudyLens();
  const [state, setState] = useState<State>(() => ({ shelves: new Map(), loading: new Set(), selected: ["Rashi"], open: null, chooser: false }));
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<Readonly<{ title: string; ref: string }> | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const abort = useRef<AbortController | null>(null);
  const chooserRef = useRef<HTMLElement | null>(null);
  const choicesTouched = useRef(false);
  useEffect(() => () => abort.current?.abort(), []);
  // Read the existing Study preference but deliberately never write it from public Read.
  useEffect(() => {
    if (choicesTouched.current || !lens.works.length) return;
    setState(value => ({ ...value, selected: lens.works.map(titleForRegistryKey) }));
  }, [lens.works]);
  const load = useCallback((ref: string) => {
    if (state.shelves.has(ref) || state.loading.has(ref) || failed.has(ref) || state.loading.size >= 2) return;
    const controller = abort.current ?? new AbortController(); abort.current = controller;
    setState(value => ({ ...value, loading: new Set([...value.loading, ref]) }));
    void fetchShelf(ref, controller.signal).then(answer => setState(value => {
      const shelves = new Map(value.shelves); shelves.set(ref, answer); const loading = new Set(value.loading); loading.delete(ref); return { ...value, shelves, loading };
    }), () => { setFailed(value => new Set([...value, ref])); setState(value => { const loading = new Set(value.loading); loading.delete(ref); return { ...value, loading }; }); });
  }, [failed, state.loading, state.shelves]);
  const scopeKey = refs.join("\u0000");
  useEffect(() => {
    if (!state.chooser && !state.open || state.loading.size >= 2) return;
    const pending = [state.open, ...(state.chooser ? refs : [])].filter((ref): ref is string => Boolean(ref) && !state.shelves.has(ref!) && !state.loading.has(ref!) && !failed.has(ref!));
    for (const ref of [...new Set(pending)].slice(0, 2 - state.loading.size)) load(ref);
  }, [failed, load, refs, scopeKey, state.chooser, state.loading, state.open, state.shelves]);
  useEffect(() => {
    if (!state.chooser) return;
    chooserRef.current?.scrollIntoView({ block: "nearest" });
    chooserRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [state.chooser]);
  const works = useMemo(() => {
    const result = new Map<string, { work: ShelfWork; count: number }>();
    for (const ref of refs) for (const work of commentaryWorks(state.shelves.get(ref))) {
      const title = canonicalTitle(work.title), prior = result.get(title); result.set(title, { work: { ...work, title }, count: (prior?.count ?? 0) + 1 });
    }
    return [...result.values()].sort((a, b) => Number(Boolean(workAt(state.shelves.get(state.open ?? ""), b.work.title))) - Number(Boolean(workAt(state.shelves.get(state.open ?? ""), a.work.title))) || Number(b.work.title === "Rashi") - Number(a.work.title === "Rashi") || a.work.title.localeCompare(b.work.title));
  }, [refs, state.open, state.shelves]);
  const toggle = (title: string) => { choicesTouched.current = true; setPreview(null); setState(value => ({ ...value, selected: value.selected.includes(title) ? value.selected.filter(row => row !== title) : [...value.selected, title] })); };
  const setOpen = (ref: string) => {
    setState(value => ({ ...value, open: value.open === ref ? null : ref, chooser: value.selected.length === 0 ? true : value.chooser }));
  };
  const close = () => setState(value => ({ ...value, open: null }));
  const retry = (ref: string) => { setFailed(value => { const next = new Set(value); next.delete(ref); return next; }); };
  const finishChooser = () => {
    const returnTo = state.open ?? refs[0];
    setPreview(null);
    setState(value => ({ ...value, chooser: false, ...value.selected.length === 0 ? { open: null } : {} }));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[aria-label="Open commentaries on ${returnTo}"]`)?.focus());
  };
  const filteredWorks = works.filter(row => matchesWork(row.work.title, row.work.heTitle, query));
  const previewWork = preview ? workAt(state.shelves.get(preview.ref), preview.title) : undefined;
  useEffect(() => { if (previewWork) requestAnimationFrame(() => document.querySelector<HTMLElement>(`.${styles.preview}`)?.scrollIntoView({ block: "nearest" })); }, [previewWork]);
  const chooser = <section ref={chooserRef} className={styles.chooser} aria-label="Choose commentaries" tabIndex={-1}>
    <div className={styles.choiceActions}><button type="button" onClick={() => { choicesTouched.current = true; setPreview(null); setState(value => ({ ...value, selected: ["Rashi"] })); }}>Just Rashi</button><button type="button" onClick={() => { choicesTouched.current = true; setPreview(null); setState(value => ({ ...value, selected: [] })); }}>Text only</button><button type="button" onClick={finishChooser}>Done</button></div>
    <label className="sr-only" htmlFor="read-commentary-search">Search commentaries</label><input id="read-commentary-search" className={styles.search} placeholder="Search English or Hebrew" value={query} onChange={event => { setQuery(event.currentTarget.value); setPreview(null); }} />
    <p className={styles.progress}>{refs.some(ref => state.shelves.has(ref)) ? `${refs.filter(ref => state.shelves.has(ref)).length} of ${refs.length} verses checked` : "Finding commentaries…"}{refs.filter(ref => failed.has(ref)).length ? <> · {refs.filter(ref => failed.has(ref)).length} unavailable <button type="button" onClick={() => refs.filter(ref => failed.has(ref)).forEach(retry)}>Try again</button></> : ""}</p>
    <ul className={styles.workList}>{filteredWorks.map(({ work, count }) => <li key={work.title}><div><button type="button" aria-pressed={state.selected.includes(work.title)} onClick={() => toggle(work.title)}><span aria-hidden="true">{state.selected.includes(work.title) ? "✓" : ""}</span><b>{work.title}</b>{work.heTitle && <bdi dir="rtl">{work.heTitle}</bdi>}<small>{count} of {refs.length} verses</small></button><button type="button" className={styles.previewButton} data-preview-title={work.title} onClick={() => { const ref = state.open && workAt(state.shelves.get(state.open), work.title) ? state.open : refs.find(candidate => workAt(state.shelves.get(candidate), work.title)); if (ref) setPreview({ title: work.title, ref }); }}>Preview</button></div></li>)}</ul>
    {!filteredWorks.length && !state.loading.size && <p>{query ? "No commentaries match this search." : "No matching commentaries in this passage."}</p>}
    {previewWork && preview && <PreviewSource key={`${preview.ref}|${preview.title}`} work={previewWork} ref={preview.ref} onClose={() => { const title = preview.title; setPreview(null); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-preview-title="${CSS.escape(title)}"]`)?.focus()); }} />}
    {works.length > 0 && <ShelfLinksCredit productName={state.shelves.values().next().value!.productName} label="Commentaries" />}
  </section>;
  const api: ReadCommentaries = {
    toolbar: <div className={styles.toolbar}><button type="button" className="button-secondary" data-testid="read-commentaries" aria-expanded={state.chooser} onClick={() => { setPreview(null); setState(value => ({ ...value, chooser: !value.chooser })); }}>Commentaries{state.selected.length === 1 ? ` · ${state.selected[0]}` : state.selected.length ? ` · ${state.selected[0]} + ${state.selected.length - 1}` : ""}</button>{state.chooser && chooser}</div>,
    book: ref => <button type="button" className={styles.book} aria-label={`Open commentaries on ${ref}`} aria-expanded={state.open === ref} onClick={() => setOpen(ref)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5c4-1.8 7-.8 8 1.1 1-1.9 4-2.9 8-1.1v13c-4-1.8-7-.8-8 1.1-1-1.9-4-2.9-8-1.1zM12 6.6v13" /></svg></button>,
    panel: ref => {
      if (state.open !== ref) return null;
      const shelf = state.shelves.get(ref), available = state.selected.map(title => workAt(shelf, title)).filter((value): value is ShelfWork => Boolean(value));
      const nextRashi = state.selected.includes("Rashi") ? refs.slice(Math.max(0, refs.indexOf(ref) + 1)).find(next => state.shelves.has(next) ? workAt(state.shelves.get(next), "Rashi") : (attentionCount(next, "Rashi") ?? 0) > 0) : undefined;
      const multi = state.selected.length > 1, mixed = state.selected.map(title => ({ title, work: workAt(shelf, title) })).filter((row): row is { title: string; work: ShelfWork } => Boolean(row.work));
      return <section className={styles.panel} data-read-commentary-panel={ref}><header><b>Commentaries on <bdi dir="ltr">{ref}</bdi></b><span><button type="button" onClick={() => { setPreview(null); setState(value => ({ ...value, chooser: true })); }}>Change</button><button type="button" onClick={() => { close(); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[aria-label="Open commentaries on ${ref}"]`)?.focus()); }}>Close</button></span></header>
        {state.loading.has(ref) && <p role="status">Loading commentaries…</p>}
        {failed.has(ref) && <p role="status">Commentaries could not load. <button type="button" onClick={() => retry(ref)}>Try again</button></p>}
        {shelf && !state.loading.has(ref) && !failed.has(ref) && state.selected.length > 0 && available.length === 0 && (multi || !state.selected.some(registryKeyForTitle)) && <p>No selected commentary on this verse. <button type="button" onClick={() => setState(value => ({ ...value, chooser: true }))}>Browse {commentaryWorks(shelf).length || "all"} commentaries</button></p>}
        {!multi && state.selected.map(title => { const key = registryKeyForTitle(title); return key ? <RegisteredSource key={key} work={key} ref={ref} refs={[ref]} fallback={workAt(shelf, title)} browseCount={commentaryWorks(shelf).length} onBrowse={() => setState(value => ({ ...value, chooser: true }))} /> : null; })}
        {!multi && available.filter(work => !registryKeyForTitle(work.title)).map(work => <section key={work.title} className={styles.source}><h3>{work.title} {work.heTitle && <bdi dir="rtl">{work.heTitle}</bdi>}</h3><SourceText reference={work.items[0]!.ref} language="he" /><AdditionalSources work={work} /></section>)}
        {multi && mixed.map(({ title, work }, index) => <SelectedWorkRow key={title} title={title} ref={ref} fallback={work} initial={index === 0} />)}
        {nextRashi && <p><button type="button" onClick={() => { setOpen(nextRashi); requestAnimationFrame(() => { const book = document.querySelector<HTMLElement>(`[aria-label="Open commentaries on ${nextRashi}"]`); book?.scrollIntoView({ block: "center" }); book?.focus(); }); }}>Next Rashi · {nextRashi.split(" ").at(-1)}</button></p>}
        {shelf && <ShelfLinksCredit productName={shelf.productName} label="Commentaries" />}
      </section>;
    },
  };
  return <Context.Provider value={api}>{children}</Context.Provider>;
}
export function useReadCommentaries(): ReadCommentaries { const value = useContext(Context); if (!value) throw new Error("Read commentaries provider is missing"); return value; }
