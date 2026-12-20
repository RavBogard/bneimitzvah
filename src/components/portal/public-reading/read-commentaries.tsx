"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SourceText } from "../workspace/study/shelf-view";
import { fetchShelf, type ShelfView } from "../workspace/study/shelf-api";
import type { ShelfWork } from "../../../lib/readings/shelf";
import styles from "./read-commentaries.module.css";

type State = Readonly<{ shelves: ReadonlyMap<string, ShelfView>; loading: ReadonlySet<string>; selected: readonly string[]; open: string | null; chooser: boolean }>;
type ReadCommentaries = Readonly<{ toolbar: ReactNode; book(ref: string): ReactNode; panel(ref: string): ReactNode }>;
const Context = createContext<ReadCommentaries | null>(null);
const commentaryWorks = (shelf: ShelfView | undefined) => shelf?.groups.find(group => group.key === "commentary")?.works ?? [];

function workAt(shelf: ShelfView | undefined, title: string): ShelfWork | undefined { return commentaryWorks(shelf).find(work => work.title === title); }
function AdditionalSources({ work }: { work: ShelfWork }) {
  const [open, setOpen] = useState(false), rest = work.items.slice(1);
  if (!rest.length && work.more === 0) return null;
  return <details onToggle={event => setOpen((event.currentTarget as HTMLDetailsElement).open)}><summary>{work.more + rest.length} more comments</summary>
    {open && <>{rest.map(item => <SourceText key={item.ref} reference={item.ref} language="he" />)}{work.more > 0 && <p>More citations are available on Sefaria.</p>}</>}
  </details>;
}

export function ReadCommentariesProvider({ refs, children }: { refs: readonly string[]; children: ReactNode }) {
  const [state, setState] = useState<State>(() => ({ shelves: new Map(), loading: new Set(), selected: ["Rashi"], open: null, chooser: false }));
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const abort = useRef<AbortController | null>(null);
  const chooserRef = useRef<HTMLElement | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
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
      const prior = result.get(work.title); result.set(work.title, { work, count: (prior?.count ?? 0) + 1 });
    }
    return [...result.values()].sort((a, b) => Number(Boolean(workAt(state.shelves.get(state.open ?? ""), b.work.title))) - Number(Boolean(workAt(state.shelves.get(state.open ?? ""), a.work.title))) || Number(b.work.title === "Rashi") - Number(a.work.title === "Rashi") || a.work.title.localeCompare(b.work.title));
  }, [refs, state.open, state.shelves]);
  const toggle = (title: string) => setState(value => ({ ...value, selected: value.selected.includes(title) ? value.selected.filter(row => row !== title) : [...value.selected, title] }));
  const setOpen = (ref: string) => {
    setState(value => ({ ...value, open: value.open === ref ? null : ref, chooser: value.selected.length === 0 ? true : value.chooser }));
  };
  const close = () => setState(value => ({ ...value, open: null }));
  const retry = (ref: string) => { setFailed(value => { const next = new Set(value); next.delete(ref); return next; }); };
  const chooser = <section ref={chooserRef} className={styles.chooser} aria-label="Choose commentaries" tabIndex={-1}>
    <div className={styles.choiceActions}><button type="button" onClick={() => setState(value => ({ ...value, selected: ["Rashi"] }))}>Just Rashi</button><button type="button" onClick={() => setState(value => ({ ...value, selected: [] }))}>Text only</button><button type="button" onClick={() => { setState(value => ({ ...value, chooser: false })); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[aria-label="Open commentaries on ${state.open ?? refs[0]}"]`)?.focus()); }}>Done</button></div>
    <label className="sr-only" htmlFor="read-commentary-search">Search commentaries</label><input id="read-commentary-search" className={styles.search} placeholder="Search English or Hebrew" value={query} onChange={event => setQuery(event.currentTarget.value)} />
    <p className={styles.progress}>{refs.some(ref => state.shelves.has(ref)) ? `${refs.filter(ref => state.shelves.has(ref)).length} of ${refs.length} verses checked` : "Finding commentaries…"}{refs.filter(ref => failed.has(ref)).length ? <> · {refs.filter(ref => failed.has(ref)).length} unavailable <button type="button" onClick={() => refs.filter(ref => failed.has(ref)).forEach(retry)}>Try again</button></> : ""}</p>
    <ul className={styles.workList}>{works.filter(row => !query || `${row.work.title} ${row.work.heTitle ?? ""}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(({ work, count }) => <li key={work.title}><button type="button" aria-pressed={state.selected.includes(work.title)} onClick={() => toggle(work.title)}><span aria-hidden="true">{state.selected.includes(work.title) ? "✓" : ""}</span><b>{work.title}</b>{work.heTitle && <bdi dir="rtl">{work.heTitle}</bdi>}<small>{count} of {refs.length} verses</small></button></li>)}</ul>
    {!works.length && !state.loading.size && <p>No matching commentaries in this passage.</p>}
  </section>;
  const api: ReadCommentaries = {
    toolbar: <div className={styles.toolbar}><button type="button" className="button-secondary" data-testid="read-commentaries" aria-expanded={state.chooser} onClick={() => setState(value => ({ ...value, chooser: !value.chooser }))}>Commentaries{state.selected.length === 1 ? ` · ${state.selected[0]}` : state.selected.length ? ` · ${state.selected[0]} + ${state.selected.length - 1}` : ""}</button>{state.chooser && chooser}</div>,
    book: ref => <button type="button" className={styles.book} aria-label={`Open commentaries on ${ref}`} aria-expanded={state.open === ref} onClick={() => setOpen(ref)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5c4-1.8 7-.8 8 1.1 1-1.9 4-2.9 8-1.1v13c-4-1.8-7-.8-8 1.1-1-1.9-4-2.9-8-1.1zM12 6.6v13" /></svg></button>,
    panel: ref => {
      if (state.open !== ref) return null;
      const shelf = state.shelves.get(ref), available = state.selected.map(title => workAt(shelf, title)).filter((value): value is ShelfWork => Boolean(value));
      return <section className={styles.panel} data-read-commentary-panel={ref}><header><b>Commentaries on <bdi dir="ltr">{ref}</bdi></b><span><button type="button" onClick={() => setState(value => ({ ...value, chooser: true }))}>Change</button><button type="button" onClick={() => { close(); requestAnimationFrame(() => document.querySelector<HTMLElement>(`[aria-label="Open commentaries on ${ref}"]`)?.focus()); }}>Close</button></span></header>
        {state.loading.has(ref) && <p role="status">Loading commentaries…</p>}
        {failed.has(ref) && <p role="status">Commentaries could not load. <button type="button" onClick={() => retry(ref)}>Try again</button></p>}
        {shelf && !state.loading.has(ref) && !failed.has(ref) && state.selected.length > 0 && available.length === 0 && <p>{state.selected.includes("Rashi") ? "No Rashi on this verse. " : "No selected commentary on this verse. "}<button type="button" onClick={() => setState(value => ({ ...value, chooser: true }))}>Browse {commentaryWorks(shelf).length || "all"} commentaries</button></p>}
        {available.map(work => <section key={work.title} className={styles.source}><h3>{work.title} {work.heTitle && <bdi dir="rtl">{work.heTitle}</bdi>}</h3><SourceText reference={work.items[0]!.ref} language="he" /><AdditionalSources work={work} /></section>)}
      </section>;
    },
  };
  return <Context.Provider value={api}>{children}</Context.Provider>;
}
export function useReadCommentaries(): ReadCommentaries { const value = useContext(Context); if (!value) throw new Error("Read commentaries provider is missing"); return value; }
