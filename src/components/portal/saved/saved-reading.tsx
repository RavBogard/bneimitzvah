"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchPublicRefReading, refSource } from "../public-reading/api";
import { readAddress, sharePassagePath, type ReadTab } from "../public-reading/urls";
import { printAddress } from "../../../lib/print/print-address";
import { displayRange, go, longDate, PassageReading, pushAddress, RefStudy, replaceAddress, Shell, TabLens, tabInAddress, useStarter, type LabelledSource } from "../public-reading/view";
import { portionAddress, portionOf, ReadingTabs, ReadPanel, readingTabs, readSections, shownTab, TabPanel, useOpened, usePortionPlace } from "../public-reading/reading-page";
import { Overview, Sources, useAddressBack, usePortionGuide } from "../public-reading/week-home";
import type { ReadingRequest } from "../public-reading/week-passage";
import { goToReading } from "../public-reading/heading-focus";
import { usePortionSummary } from "../workspace/study/portion-summary";
import { canonicalReadingRef } from "../../../lib/readings/reading-ref";
import { pickOfSection } from "../../../lib/readings/sections";
import { TANAKH_VERSE_COUNTS } from "../../../lib/readings/catalog";
import { expandReadingRanges } from "../../../lib/readings/ranges";
import { conflictMark, fetchSavedPage, parseSavedReading, removeSavedReading, setSavedMark, updateSavedReading, type SavedMark, type SavedPage, type SavedReading } from "./api";
import { OwnLayerScope, type OwnLayer } from "../workspace/study/own-layer";
import { CHOOSE_STRINGS, type ChoosePlan, type ChosenSelection } from "../public-reading/choose-verses";
import { contextFor, positionInRef, selectionPlace, type Portion } from "../../../lib/readings/verse-selection";
import { refreshOfflinePacks } from "../offline/runtime";
import { ChangeVersesSave, CHANGE_STRINGS } from "./change-verses";
import { useSavedOwnLayer, YoursRowView, type VerseWork } from "./yours";
import { MoreScope, ReadHeader } from "../public-reading/read-header";
import type { Pill } from "../public-reading/reader-title";
import styles from "./saved.module.css";
import { SharePassage } from "./share-passage";
import { savedRehearsalHref } from "./rehearsal-address";
import { ReturnSignInLink } from "../return-sign-in-link";
import { fetchLearner, fetchLearnerPage } from "../mine/api";
import { NAMELESS_LEARNER } from "../../../lib/learner-name";

const kindName = (kind: SavedReading["kind"]) => kind === "torah" ? "Torah" : "Haftarah";
const workOf = (row: Extract<SavedPage, { state: "ready" }>["verses"][number]): VerseWork => ({ note: row.note });
const PAGE = 10;
const NO_VERSES: readonly string[] = Object.freeze([]);
type Header = Readonly<{ status: "loading" } | { status: "ready"; reading: SavedReading } | { status: "signed-out" | "not-eligible" | "missing" | "failed" }>;
type Text = Readonly<{ key: string; sources?: readonly LabelledSource[]; error?: boolean }>;
/** The reading's own verses, its whole portion with them marked, or the same with Change verses already on. */
type View = "selection" | "portion" | "change";

/** What the member's own reading says above the passage: the state that keeps it from showing, if any. */
export function SavedReadingState({ status, onRetry }: { status: "signed-out" | "not-eligible" | "missing" | "failed"; onRetry: () => void }) {
  return <div className="workspace-state" role="status" data-testid="saved-reading-state" data-saved-state={status}>
    {status === "signed-out" ? <><h2>Sign in to open this reading</h2><p>Saved readings belong to the account that saved them.</p><ReturnSignInLink className="button-secondary">Sign in</ReturnSignInLink></>
      : status === "not-eligible" ? <h2>Saving isn’t available for this account.</h2>
        : status === "missing" ? <><h2>This reading isn’t in My Readings</h2><p>It may have been removed. Everything else on this page is open to anyone.</p><a className="button-secondary" href="/read">Go to this week</a></>
          : <><h2>Your reading didn’t load</h2><p>Check your connection and try again.</p><button type="button" className="button-secondary" onClick={onRetry}>Try again</button></>}
  </div>;
}

export type EditStep = "closed" | "open" | "saving" | "confirm" | "removing";
const focusField = (node: HTMLElement | null) => { node?.focus(); };

/** Edit's top level: Change verses, Edit name and date, and Remove from My Readings with its inline confirmation. */
export function SavedReadingEditChoices({ panelId, step, notice, canChangeVerses, onVerses, onDetails, onCancel, onAskRemove, onRemove, onKeep }: {
  panelId: string; step: "choices" | "confirm" | "removing"; notice: string; canChangeVerses: boolean;
  onVerses(): void; onDetails(): void; onCancel(): void; onAskRemove(): void; onRemove(): void; onKeep(): void;
}) {
  const confirming = step === "confirm" || step === "removing";
  return <div id={panelId} className={`${styles.panel} ${styles.editChoices}`} role="group" aria-label="Edit" data-edit-step={step}
    onKeyDown={event => { if (step !== "removing" && event.key === "Escape") { event.preventDefault(); onCancel(); } }}>
    <button type="button" className="button-secondary" ref={canChangeVerses && !confirming ? focusField : undefined} disabled={!canChangeVerses || step === "removing"}
      aria-describedby={canChangeVerses ? undefined : `${panelId}-unavailable`} onClick={onVerses}>{CHOOSE_STRINGS.change}</button>
    {!canChangeVerses && <p id={`${panelId}-unavailable`} className="field-help">The verses aren’t available to edit.</p>}
    <button type="button" className="button-secondary" ref={!canChangeVerses && !confirming ? focusField : undefined} disabled={step === "removing"} onClick={onDetails}>Edit name and date</button>
    <div className={styles.remove} data-testid="saved-remove">
      {confirming ? <>
        <p className={styles.confirmLine}>Removes this reading with its marks and notes. This can’t be undone.</p>
        {notice && <p className="request-error" role="alert">{notice}</p>}
        <div className={styles.actions}>
          <button type="button" className={`button-secondary ${styles.danger}`} ref={focusField} disabled={step === "removing"} onClick={onRemove}>Remove</button>
          <button type="button" className="button-secondary" disabled={step === "removing"} onClick={onKeep}>Keep it</button>
        </div>
      </> : <button type="button" className={`button-secondary ${styles.danger}`} onClick={onAskRemove}>Remove from My Readings</button>}
    </div>
  </div>;
}

/** The name and date form. Removal is on Edit's top level. */
export function SavedReadingEdit({ step, panelId, name, date, notice, onName, onDate, onSave, onCancel }: {
  step: EditStep; panelId: string; name: string; date: string; notice: string;
  onName(value: string): void; onDate(value: string): void; onSave(): void; onCancel(): void;
}) {
  if (step === "closed" || step === "confirm" || step === "removing") return notice && step === "closed" ? <p className={styles.editNotice} role="status">{notice}</p> : null;
  const busy = step === "saving";
  return <div id={panelId} className={styles.panel} data-edit-step={step}
    onKeyDown={event => { if (!busy && event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onCancel(); } }}>
    <form className={styles.editForm} aria-label="Edit this reading" onSubmit={event => { event.preventDefault(); onSave(); }}>
      <div><label htmlFor={`${panelId}-name`}>Name</label>
        <input ref={focusField} id={`${panelId}-name`} name="name" value={name} maxLength={80} required autoComplete="off" disabled={busy} onChange={event => onName(event.target.value)} /></div>
      <div><label htmlFor={`${panelId}-date`}>Date <span className={styles.optional}>(optional)</span></label>
        <input id={`${panelId}-date`} name="date" type="date" value={date} disabled={busy} onChange={event => onDate(event.target.value)} /></div>
      {notice && <p className="request-error" role="alert">{notice}</p>}
      <div className={styles.actions}>
        <button type="submit" className="button-primary" disabled={busy}>Save changes</button>
        <button type="button" className="button-secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  </div>;
}

const check = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const markLabels = { working: "Still working", "got-it": "Got it" } as const;
/** A verse's own mark in Lein: Still working or Got it, pressed again to clear, with the progress marks' look. */
export function SavedVerseMarks({ verseRef, mark, pending, notice, onChoose, onShow }: { verseRef: string; mark: SavedMark | null | undefined; pending: boolean; notice: string;
  onChoose(state: "working" | "got-it"): void; onShow?(ref: string): void }) {
  // The verse's mark loads with its page of ten when the verse is first chosen.
  useEffect(() => { onShow?.(verseRef); }, [onShow, verseRef]);
  return <div className={styles.marksRow}>
    <div className={styles.marks} role="group" aria-label={`How ${verseRef} is going`}>
      {(["working", "got-it"] as const).map(state => <button key={state} type="button" className={styles.mark} data-state={state} aria-pressed={mark?.state === state}
        aria-disabled={pending || mark === undefined || undefined} onClick={() => { if (!pending && mark !== undefined) onChoose(state); }}>{state === "got-it" && check}{markLabels[state]}</button>)}
    </div>
    <p className={styles.markNote} role="status">{notice}</p>
  </div>;
}

/** A verse's mark as a staff viewer sees it (plan D7): the learner's Still working or Got it, read-only; nothing when unmarked. */
export function SavedVerseMarkReadOnly({ verseRef, mark }: { verseRef: string; mark: SavedMark | null | undefined }) {
  if (!mark || mark.state === "unmarked") return null;
  return <p className={styles.markNote} data-testid="learner-mark" data-state={mark.state}><span className="visually-hidden">{verseRef}: </span>{mark.state === "got-it" && check}{markLabels[mark.state]}</p>;
}

/**
 * /read?saved=<id>: a member's own saved reading. The passage comes from the account (never the address), so the
 * same text, recordings and tools open on it; above it the reading's name and date with Edit, and in Lein each
 * selected verse carries its Still working / Got it mark. In Study each verse has its closed Yours row and each inline comment its
 * star (PR 3), and stored notes show read-only under Yours. A tab coming back revalidates quietly and stays mounted.
 * With `learner` (plan D7, `&learner=<membershipId>`): the same page as the tutor who claims that learner, or the rabbi, reads it,
 * through the read-only staff routes: no Edit, no Change verses, the marks and the Yours row shown and nothing writable.
 */
export function SavedReadingPage({ id, verse, learner = null, step }: { id: string; verse: number | null; learner?: string | null; step?: ReadTab }) {
  const starter = useStarter(), editId = useId(), shareId = useId();
  // The tab (2026-12-19): a saved reading opens on Chant, where its marks are; Read, and Overview and Sources where it lies in a regular portion, beside it.
  const [asked, setAsked] = useState<ReadTab | undefined>(step), pushNext = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [header, setHeader] = useState<Header>({ status: "loading" }), [retry, setRetry] = useState(0), [linked, setLinked] = useState(verse);
  const [text, setText] = useState<Text | null>(null), [textRetry, setTextRetry] = useState(0);
  const [edit, setEdit] = useState<EditStep | "choices">("closed"), [draft, setDraft] = useState({ name: "", date: "" }), [editNotice, setEditNotice] = useState("");
  const editButton = useRef<HTMLButtonElement>(null), restoreEditFocus = useRef(false);
  const [marks, setMarks] = useState<ReadonlyMap<string, SavedMark | null>>(new Map()), [pending, setPending] = useState<string | null>(null), [markNotice, setMarkNotice] = useState<{ ref: string; text: string } | null>(null);
  const [work, setWork] = useState<ReadonlyMap<string, VerseWork>>(new Map());
  const [view, setView] = useState<View>("selection"), [frame, setFrame] = useState<Portion | null>(null), [portionText, setPortionText] = useState<Text | null>(null), [portionVerse, setPortionVerse] = useState<number | null>(null);
  const place = useRef<string | null>(null);
  const changeReturn = useRef<Exclude<View, "change">>("selection");
  const loadedPages = useRef(new Set<number>()), live = useRef<AbortController | null>(null);
  const reading = header.status === "ready" ? header.reading : null;
  // The learner view: the staff read of a learner's page, and the learner's name for the muted line.
  const viewing = learner !== null;
  const [learnerName, setLearnerName] = useState<string | null>(null);
  const loadPage = useCallback((offset: number, signal?: AbortSignal) => learner ? fetchLearnerPage(learner, id, offset, signal) : fetchSavedPage(id, offset, signal), [id, learner]);
  useEffect(() => {
    if (!learner) { setLearnerName(null); return; }
    const controller = new AbortController();
    fetchLearner(learner, controller.signal).then(row => { if (!controller.signal.aborted) setLearnerName(row?.name ?? null); }, () => undefined);
    return () => controller.abort();
  }, [learner]);

  const loadHeader = useCallback(async (quiet: boolean, signal: AbortSignal) => {
    try {
      const page = await loadPage(0, signal);
      if (signal.aborted) return;
      if (page.state !== "ready") { setHeader({ status: page.state }); return; }
      setHeader(current => current.status === "ready" && JSON.stringify(current.reading) === JSON.stringify(page.reading) ? current : { status: "ready", reading: page.reading });
      // The first page's marks come with it; later pages load when one of their verses is chosen.
      loadedPages.current = new Set([0]);
      setMarks(new Map(page.verses.map(row => [row.ref, row.mark])));
      // Merged, not replaced: a quiet revalidation must not blank the own texts of verses on later pages (an open Yours row).
      setWork(current => { const next = new Map(current); for (const row of page.verses) next.set(row.ref, workOf(row)); return next; });
    } catch { if (!signal.aborted && !quiet) setHeader({ status: "failed" }); }
  }, [loadPage]);
  useEffect(() => { const controller = new AbortController(); setHeader({ status: "loading" }); void loadHeader(false, controller.signal); return () => controller.abort(); }, [loadHeader, retry]);
  // Back to the tab: check quietly that the reading is still this member's and unchanged; the page stays mounted.
  // Restored from the back-forward cache (say, after signing out on a shared device): hide everything first, then ask again.
  useEffect(() => {
    let controller: AbortController | null = null;
    const check = (quiet: boolean) => { controller?.abort(); controller = new AbortController(); if (!quiet) { setEdit("closed"); setHeader({ status: "loading" }); } void loadHeader(quiet, controller.signal); };
    const back = () => { if (document.visibilityState === "visible") check(true); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) check(false); };
    document.addEventListener("visibilitychange", back); window.addEventListener("pageshow", restored);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("pageshow", restored); controller?.abort(); };
  }, [loadHeader]);
  // The address names the member's selection; a verse number inside the whole portion would mean something else on reload, so it is left out there.

  // The passage itself, by its canonical ref, from the same open routes as any reading.
  const textKey = reading ? JSON.stringify([reading.kind, reading.ranges]) : "";
  useEffect(() => {
    if (!reading) return;
    const controller = new AbortController(), key = JSON.stringify([reading.kind, reading.ranges]);
    setText(current => current?.key === key && current.sources ? current : { key });
    fetchPublicRefReading(reading.ranges, reading.kind, controller.signal).then(value => {
      if (!controller.signal.aborted) setText(current => current?.key === key && current.sources ? current : { key, sources: [Object.freeze({ label: kindName(reading.kind), source: refSource(value) })] });
    }, () => { if (!controller.signal.aborted) setText({ key, error: true }); });
    return () => controller.abort();
  }, [textKey, textRetry]); // eslint-disable-line react-hooks/exhaustive-deps
  const sources = text?.key === textKey ? text.sources : undefined;

  const verses = useMemo(() => { try { return reading ? expandReadingRanges(reading.ranges.split("; "), reading.kind, TANAKH_VERSE_COUNTS) : []; } catch { return []; } }, [reading?.ranges, reading?.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const inReading = useMemo(() => new Set(verses), [verses]);
  const ensureMarks = useCallback((ref: string) => {
    const at = verses.indexOf(ref); if (at < 0) return;
    const offset = Math.floor(at / PAGE) * PAGE;
    if (loadedPages.current.has(offset)) return;
    loadedPages.current.add(offset);
    loadPage(offset).then(page => {
      if (page.state !== "ready") { loadedPages.current.delete(offset); return; }
      setMarks(current => { const next = new Map(current); for (const row of page.verses) next.set(row.ref, row.mark); return next; });
      setWork(current => { const next = new Map(current); for (const row of page.verses) next.set(row.ref, workOf(row)); return next; });
    }, () => { loadedPages.current.delete(offset); });
  }, [loadPage, verses]);
  const choose = (ref: string, state: "working" | "got-it") => {
    if (!reading) return;
    const current = marks.get(ref) ?? null, next = current?.state === state ? "unmarked" : state;
    setPending(ref); setMarkNotice(null);
    setSavedMark({ readingId: reading.id, verseRef: ref, expectedVersion: current?.version ?? 0, state: next }).then(result => {
      setPending(null);
      if (result.ok) { setMarks(map => new Map(map).set(ref, result.value)); return; }
      if (result.code === "conflict") {
        const saved = conflictMark(result.current);
        if (saved !== undefined) { setMarks(map => new Map(map).set(ref, saved)); setMarkNotice({ ref, text: "This mark changed elsewhere. It shows what’s saved now." }); return; }
      }
      setMarkNotice({ ref, text: result.code === "limit" ? "This account has as many marks as it can keep." : "The mark didn’t save. Try again." });
      if (result.code === "signed-out" || result.code === "not-eligible" || result.code === "missing") setRetry(value => value + 1);
    });
  };
  const ownLayer = useSavedOwnLayer({ readingId: id, active: header.status === "ready" && !viewing, work, ensure: ensureMarks, refused: () => setRetry(value => value + 1) });
  // The learner view's Yours rows: the learner's stored texts, read-only, with no stars (the viewer's own stars are not the learner's).
  const [openYours, setOpenYours] = useState<ReadonlySet<string>>(new Set());
  const viewerLayer = useMemo<OwnLayer>(() => ({ stars: null, yours: verse => <YoursRowView key={verse.ref} verseRef={verse.ref} open={openYours.has(verse.ref)}
    onToggle={() => { ensureMarks(verse.ref); setOpenYours(current => { const next = new Set(current); if (next.has(verse.ref)) next.delete(verse.ref); else next.add(verse.ref); return next; }); }}
    note={work.get(verse.ref)?.note?.text} starred={null} /> }), [openYours, work, ensureMarks]);
  const own = viewing ? viewerLayer : ownLayer;
  const verseExtra = (ref: string): ReactNode => viewing
    ? <SavedVerseMarkReadOnly key={ref} verseRef={ref} mark={marks.has(ref) ? marks.get(ref) : undefined} />
    : <SavedVerseMarks key={ref} onShow={ensureMarks} verseRef={ref} mark={marks.has(ref) ? marks.get(ref) : undefined} pending={pending === ref} notice={markNotice?.ref === ref ? markNotice.text : ""} onChoose={state => choose(ref, state)} />;

  const begin = () => { live.current?.abort(); const controller = new AbortController(); live.current = controller; return controller; };

  // The whole portion that holds the selection, or the chapters it spans: where verses can be added as well as dropped.
  const context = useMemo(() => reading ? contextFor(reading.kind, verses) : null, [reading?.kind, verses]); // eslint-disable-line react-hooks/exhaustive-deps
  // The regular portion the saved verses lie in, for Overview and Sources; the guide's own page for the rest of it.
  const portion = useMemo(() => reading ? portionOf(reading.kind, verses) : null, [reading?.kind, verses]); // eslint-disable-line react-hooks/exhaustive-deps
  const portionPlace = usePortionPlace(portion);
  const guide = usePortionGuide(portionPlace?.slug ?? null, portionPlace?.date ?? null, portionPlace?.verses ?? NO_VERSES, portionPlace?.rows ?? null);
  const summary = usePortionSummary(portionPlace?.slug ?? null, Boolean(portionPlace));
  const tabs = readingTabs(Boolean(portionPlace), guide.hasSources), tab = shownTab(asked, tabs, "chant"), opened = useOpened(reading ? tab : null);
  const shownVerse = view === "selection" && tab === "chant" ? linked : null, stepNow = tabInAddress(tab, "chant", false);
  useEffect(() => {
    const address = readAddress({ mode: "saved", id, ...learner ? { learner } : {} }, { verse: shownVerse, step: stepNow });
    if (pushNext.current) { pushNext.current = false; pushAddress(address); } else replaceAddress(address);
  }, [id, learner, shownVerse, stepNow]);
  useAddressBack(parsed => { if (parsed.target?.mode === "saved") setAsked(parsed.step); });
  const toTab = (next: ReadTab) => { if (next !== tab) { pushNext.current = true; setAsked(next); } };
  const [readAsk, setReadAsk] = useState<ReadingRequest | null>(null);
  const part = Boolean(portion && reading && canonicalReadingRef(reading.ranges, reading.kind)?.ref !== portion.ref);
  const toAliyah = (n: string, which: "read" | "chant") => { if (portionPlace) goToReading(portionAddress(portionPlace, which, { pick: pickOfSection("full", n) })); };
  const toVerse = (ref: string) => {
    if (!portionPlace) return;
    if (!inReading.has(ref)) { goToReading(portionAddress(portionPlace, "read", { verse: ref })); return; }
    pushNext.current = true; setAsked("read"); setReadAsk(current => ({ seq: (current?.seq ?? 1) + 1, verse: ref }));
  };
  const enter = (next: Exclude<View, "change">) => {
    if (!reading) return;
    if (next === "selection") { setLinked(frame ? selectionPlace(reading.ranges, frame.ref, reading.kind, place.current) : null); setView("selection"); return; }
    if (!context) return;
    setFrame(context); setPortionVerse(positionInRef(context.ref, context.kind, place.current)); setView(next);
  };
  const changeVerses = () => {
    if (!reading || !verses.length || view === "change") return;
    // Cross-book selections or long chapter spans can still be narrowed to their saved verses.
    const passage = context ?? { ref: reading.ranges, kind: reading.kind, name: null, whole: false };
    changeReturn.current = view;
    // Changing the verses is done in Chant, where the marks are.
    pushNext.current = true; setAsked("chant");
    setFrame(passage);
    setPortionVerse(positionInRef(passage.ref, passage.kind, place.current));
    setEdit("closed");
    setView("change");
  };
  const cancelChange = () => {
    restoreEditFocus.current = true;
    if (changeReturn.current === "portion" && frame) {
      setPortionVerse(positionInRef(frame.ref, frame.kind, place.current));
      setView("portion");
    } else enter("selection");
  };
  useEffect(() => {
    if (view === "change" || !restoreEditFocus.current) return;
    restoreEditFocus.current = false;
    editButton.current?.focus({ preventScroll: true });
  }, [view]);
  useEffect(() => {
    if (view === "selection" || !frame) return;
    const controller = new AbortController(), key = JSON.stringify([frame.kind, frame.ref]);
    setPortionText(current => current?.key === key && current.sources ? current : { key });
    fetchPublicRefReading(frame.ref, frame.kind, controller.signal).then(value => {
      if (!controller.signal.aborted) setPortionText(current => current?.key === key && current.sources ? current : { key, sources: [Object.freeze({ label: kindName(frame.kind), source: refSource(value) })] });
    }, () => { if (!controller.signal.aborted) setPortionText({ key, error: true }); });
    return () => controller.abort();
  }, [frame, view === "selection", textRetry]); // eslint-disable-line react-hooks/exhaustive-deps
  const portionSources = frame && portionText?.key === JSON.stringify([frame.kind, frame.ref]) ? portionText.sources : undefined;
  /** Save in Change verses: the chosen groups with the reading's current revision. A refusal answers with its message and changes nothing on screen. */
  const revise = async (selection: ChosenSelection): Promise<string | null> => {
    if (!reading) return CHANGE_STRINGS.failed;
    const controller = begin();
    const result = await updateSavedReading({ id: reading.id, revision: reading.revision, name: reading.name, date: reading.date, ranges: selection.ranges.join("; ") }, controller.signal);
    if (controller.signal.aborted) return null;
    if (result.ok) {
      restoreEditFocus.current = true;
      setHeader({ status: "ready", reading: result.value }); setEditNotice("Saved."); setView("selection"); setLinked(frame ? selectionPlace(result.value.ranges, frame.ref, result.value.kind, place.current) : null);
      // The installed app's own pack of this reading is by its ranges: the old one goes and the revised one is kept.
      refreshOfflinePacks();
      return null;
    }
    if (result.code === "conflict") {
      const saved = parseSavedReading(result.current);
      if (saved) setHeader({ status: "ready", reading: saved });
      return CHANGE_STRINGS.conflict;
    }
    if (result.code === "signed-out" || result.code === "not-eligible" || result.code === "missing") { setView("selection"); setHeader({ status: result.code }); return null; }
    return result.code === "invalid" ? CHANGE_STRINGS.invalid : CHANGE_STRINGS.failed;
  };
  const savedChoice = (selection: ChosenSelection) => <ChangeVersesSave selection={selection} revise={revise} />;
  const ownRanges = reading ? reading.ranges.split("; ") : [];
  // A staff viewer never changes the learner's verses: no Choose verses plan at all.
  const plan: ChoosePlan | undefined = !reading || viewing ? undefined : {
    label: CHOOSE_STRINGS.change, start: ownRanges, hideButton: true, marked: view === "selection" ? undefined : ownRanges,
    readingDate: reading.date ?? undefined, save: savedChoice, onPlace: ref => { place.current = ref; },
    autoStart: view === "change", onClose: view === "change" ? cancelChange : undefined,
    extra: view === "portion" ? <button type="button" className="button-secondary" onClick={() => enter("selection")}>{CHOOSE_STRINGS.backToSelection}</button>
      : view === "selection" && context?.whole ? <button type="button" className="button-secondary" onClick={() => enter("portion")}>{CHOOSE_STRINGS.wholePortion}</button> : null,
  };
  // In the whole portion only the selection's own verses are the reading's: marks and Yours belong to them alone.
  const portionOwn = useMemo<OwnLayer>(() => ({ stars: own.stars, yours: (verse, works) => inReading.has(verse.ref) ? own.yours(verse, works) : null }), [own, inReading]);
  const dismissEdit = () => {
    setEdit("closed"); setEditNotice("");
    editButton.current?.focus();
  };
  const openDetails = () => {
    if (!reading) return;
    setDraft({ name: reading.name, date: reading.date ?? "" }); setEditNotice(""); setEdit("open");
  };
  const conflictWith = (current: unknown) => {
    const saved = parseSavedReading(current);
    if (saved) { setHeader({ status: "ready", reading: saved }); setDraft({ name: saved.name, date: saved.date ?? "" }); }
    setEditNotice("This reading changed elsewhere. The form shows what’s saved now."); setEdit("open");
  };
  const save = () => {
    if (!reading) return;
    const name = draft.name.trim(), length = Array.from(name).length;
    if (length < 1 || length > 80 || (draft.date && !/^\d{4}-\d{2}-\d{2}$/.test(draft.date))) { setEditNotice("Use a name of 1 to 80 characters and a real date, or leave the date empty."); return; }
    const controller = begin(); setEdit("saving"); setEditNotice("");
    updateSavedReading({ id: reading.id, revision: reading.revision, name, date: draft.date || null }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.ok) { setHeader({ status: "ready", reading: result.value }); setEdit("closed"); setEditNotice("Saved."); editButton.current?.focus(); return; }
      if (result.code === "conflict") { conflictWith(result.current); return; }
      if (result.code === "signed-out" || result.code === "not-eligible" || result.code === "missing") { setEdit("closed"); setHeader({ status: result.code }); return; }
      setEdit("open"); setEditNotice(result.code === "invalid" ? "Use a name of 1 to 80 characters and a real date, or leave the date empty." : "The change didn’t save. Try again.");
    });
  };
  const remove = () => {
    if (!reading) return;
    const controller = begin(); setEdit("removing");
    removeSavedReading({ id: reading.id, revision: reading.revision }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.ok) { go("/mine"); return; }
      if (result.code === "conflict") { conflictWith(result.current); return; }
      if (result.code === "signed-out" || result.code === "not-eligible" || result.code === "missing") { setEdit("closed"); setHeader({ status: result.code }); return; }
      setEdit("confirm"); setEditNotice("The reading wasn’t removed. Try again.");
    });
  };
  useEffect(() => () => live.current?.abort(), []);

  // A staff viewer (plan D7) gets no Edit pill: the learner's reading is read-only to them.
  const editPill: Pill | null = reading && !viewing ? { key: "edit", label: "Edit", icon: "pencil", ref: editButton,
    disabled: view === "change", expanded: edit !== "closed", controls: edit !== "closed" ? editId : undefined,
    onClick: () => { if (edit === "closed") { setEditNotice(""); setEdit("choices"); } else dismissEdit(); } } : null;
  const canShare = reading && !viewing && sharePassagePath(reading.ranges, reading.kind) !== null;
  const sharePill: Pill | null = canShare ? { key: "share", label: "Share passage", icon: "link", expanded: sharing,
    controls: sharing ? shareId : undefined, onClick: () => setSharing(value => !value) } : null;
  const pills = [editPill, sharePill].filter((pill): pill is Pill => pill !== null);
  // The private name stays on the page; the tab title (and so browser history) only ever says "My reading", or "A learner's reading" for a staff viewer; the header line says whose it is.
  return <MoreScope><Shell title={viewing ? "A student’s reading" : "My reading"} signedIn={header.status === "ready"}>
    <ReadHeader name={reading ? reading.name : header.status === "loading" ? (viewing ? "Loading the reading" : "Loading your reading") : "Reading unavailable"} loading={header.status === "loading"} pills={pills}
      note={reading?.date && !viewing && <a className={styles.rehearsalLink} href={savedRehearsalHref(reading.id)}>Run-through</a>}
      line={reading ? <>{viewing && <>{learnerName && learnerName !== NAMELESS_LEARNER ? <><bdi dir="auto">{learnerName}</bdi>’s</> : "A student’s"} reading · </>}{reading.date ? <time dateTime={reading.date}>{longDate(reading.date)}</time> : "No date"} · {kindName(reading.kind)} <bdi dir="ltr">{displayRange([reading.ranges])}</bdi></> : ""} />
    {reading && canShare && sharing && <SharePassage key={JSON.stringify([reading.kind, reading.ranges, reading.date])}
      id={shareId} kind={reading.kind} ranges={reading.ranges} date={reading.date} />}
    {reading && !viewing && (edit === "choices" || edit === "confirm" || edit === "removing"
      ? <SavedReadingEditChoices panelId={editId} step={edit} notice={editNotice} canChangeVerses={verses.length > 0} onVerses={changeVerses} onDetails={openDetails} onCancel={dismissEdit}
        onAskRemove={() => { setEditNotice(""); setEdit("confirm"); }} onRemove={remove} onKeep={() => { setEditNotice(""); setEdit("choices"); }} />
      : <SavedReadingEdit step={edit} panelId={editId} name={draft.name} date={draft.date} notice={editNotice}
        onName={value => setDraft(current => ({ ...current, name: value }))} onDate={value => setDraft(current => ({ ...current, date: value }))}
        onSave={save} onCancel={dismissEdit} />)}
    {header.status !== "loading" && header.status !== "ready" && <SavedReadingState status={header.status} onRetry={() => setRetry(value => value + 1)} />}
    {reading && text?.key === textKey && text.error && <div className="workspace-state" role="status"><h2>The text didn’t load</h2><p>Check your connection and try again.</p>
      <button type="button" className="button-secondary" onClick={() => setTextRetry(value => value + 1)}>Try again</button></div>}
    {reading && sources && <ReadingTabs tabs={tabs} tab={tab} onTab={toTab} />}
    {reading && sources && <TabLens chant={false}>
      {portionPlace && <TabPanel which="overview" tab={tab} opened={opened}>
        <Overview summary={summary} guide={guide.guide} rows={portionPlace.rows} sections={guide.sections} slug={portionPlace.slug} picks={guide.picks} allVerses={portionPlace.verses} onAliyah={toAliyah} />
      </TabPanel>}
      {portionPlace && <TabPanel which="sources" tab={tab} opened={opened}>
        <Sources allVerses={portionPlace.verses} scopes={part ? undefined : guide.sections.map(({ label, start, end }) => ({ label, verses: portionPlace.verses.slice(start, end) }))} guide={guide.guide} picks={guide.picks} stars={guide.stars} onVerse={toVerse}
          part={part ? { name: portionPlace.name, href: portionAddress(portionPlace, "sources"), verses: inReading } : undefined} />
      </TabPanel>}
      <TabPanel which="read" tab={tab} opened={opened}>
        {/* The saved verses, opened whole; their Commentaries carry the member's own notes and stars (Yours), as Study did. */}
        <ReadPanel key={textKey} kind={reading.kind} storeDate={null} readingDate={reading.date ?? undefined} scope={`saved:${reading.id}`} whole={canonicalReadingRef(reading.ranges, reading.kind)?.ref ?? null}
          source={sources[0].source} allVerses={verses} sections={readSections(verses, [], displayRange([reading.ranges]))} request={readAsk} initialPassage={null} onChosen={() => {}}
          // The verses alone: the reading's name and date stay with the account (Share passage is where a member chooses to share the date).
          linkFor={passage => readAddress({ mode: "ref", ref: passage, kind: reading.kind }, { step: "read" })}
          saveButton={() => null} commentaries={ref => <OwnLayerScope value={portionOwn}><RefStudy passage={ref} kind={reading.kind} date={reading.date ?? undefined} /></OwnLayerScope>}
          {...portionPlace && reading.kind === "torah" ? { starredRefs: guide.starredRefs, starred: guide.starred } : {}} />
      </TabPanel>
    </TabLens>}
    {reading && tab === "chant" && <TabLens chant><TabPanel which="chant" tab={tab} opened={opened}>
    {reading && view === "selection" && sources && <OwnLayerScope value={own}><PassageReading key={textKey} sources={sources} index={0} verse={linked} onVerseLeft={() => setLinked(null)}
      registerStart={starter.register} retry={textRetry} onRetry={() => setTextRetry(value => value + 1)} verseExtra={verseExtra} choose={plan} print={printAddress({ mode: "saved", id })} /></OwnLayerScope>}
    {reading && view !== "selection" && frame && portionSources && <OwnLayerScope value={portionOwn}><PassageReading key={`portion:${view}:${frame.ref}`} sources={portionSources} index={0} verse={portionVerse} onVerseLeft={() => setPortionVerse(null)}
      registerStart={starter.register} retry={textRetry} onRetry={() => setTextRetry(value => value + 1)} verseExtra={ref => inReading.has(ref) ? verseExtra(ref) : null} choose={plan} print={printAddress({ mode: "saved", id })} /></OwnLayerScope>}
    {reading && view !== "selection" && frame && !portionSources && (portionText?.key === JSON.stringify([frame.kind, frame.ref]) && portionText.error
      ? <div className="workspace-state" role="status"><h2>The text didn’t load</h2><p>Check your connection and try again.</p>
        <div className="hero-actions"><button type="button" className="button-secondary" onClick={() => setTextRetry(value => value + 1)}>Try again</button>
          <button type="button" className="button-secondary" onClick={view === "change" ? cancelChange : () => enter("selection")}>{view === "change" ? CHOOSE_STRINGS.cancel : CHOOSE_STRINGS.backToSelection}</button></div></div>
      : <div><p role="status">Loading the text…</p>
        {view === "change" && <button type="button" className="button-secondary" onClick={cancelChange}>{CHOOSE_STRINGS.cancel}</button>}</div>)}
    </TabPanel></TabLens>}
  </Shell></MoreScope>;
}
