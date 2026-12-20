"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Sheet } from "../../ui";
import { FindReading } from "../find-reading/find-reading";
import { goToReading } from "./heading-focus";
import { ReaderTitle, type Pill } from "./reader-title";
import { WeekBand } from "./week-band";
import styles from "./public-reading.module.css";

/**
 * The "Change" sheet of the public reader (Readings for everyone B6, C1; regrouped on the one reading page, 2026-12-19). Its title is "Change
 * reading": Find a reading (a parashah, a holiday, a date or verses, and the Coming up chips), then, on a Shabbat's page, All portions. What is in
 * this reading (the Portion control, Choose verses, Go to verse) sits with the reading itself, in Read and Chant.
 */
export type MoreHost = Readonly<{
  open: boolean;
  show(): void;
  /** Closes the Sheet, then runs `then` once focus has gone back to the button that opened it, so an action that moves focus is the one that keeps it. */
  close(then?: () => void): void;
}>;
const Context = createContext<MoreHost | null>(null);
/** The page's Change sheet, or null on a page that has none. */
export const useMore = () => useContext(Context);

export function MoreScope({ initiallyOpen = false, children }: { initiallyOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen), after = useRef<(() => void) | null>(null);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback((then?: () => void) => { after.current = then ?? null; setOpen(false); }, []);
  // Effects run after the Sheet's own cleanup has given focus back, so what the action asks for is the last word.
  useEffect(() => { if (open) return; const run = after.current; after.current = null; run?.(); }, [open]);
  const value = useMemo<MoreHost>(() => ({ open, show, close }), [open, show, close]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/**
 * The reader's title block with the Change sheet (Readings for everyone C1): `after` (a Shabbat's week arrows) with Change beside it as an icon named
 * "Change reading" (2026-12-20 B), then `pills` (Edit and Share on a saved reading; Save sits at the foot of the tabs). `switcher` sits under the title: the quiet Torah | Haftarah switch of a
 * reading with two passages. With no scope above it (the page is still finding its address) Change is drawn inert.
 */
/** The Change control's accessible name, and the sheet's title. */
export const CHANGE_LABEL = "Change reading";
/** A magnifier: find another reading. */
const CHANGE_ICON = "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.2 15.2 20 20";
export function ReadHeader({ name, line, pills = [], note, loading, after, sheetExtra, switcher, band }: { name: string; line: ReactNode; pills?: readonly Pill[]; note?: ReactNode; loading?: boolean;
  /** Beside Change (a Shabbat's week arrows), and in the sheet after Find a reading (its All portions); `close` closes the sheet, then runs what follows. */
  after?: ReactNode; sheetExtra?(close: (then?: () => void) => void): ReactNode; switcher?: ReactNode;
  /** A Shabbat's page (2026-12-20): the title block is the lake band, with the week controls and Change on it; `line` and the switch sit under it. */
  band?: Omit<Parameters<typeof WeekBand>[0], "name" | "controls" | "state"> & { failed?: boolean } }) {
  const host = useMore();
  // Change is an icon beside the week arrows (spec 2026-12-20 B): the title block keeps the name, its line and what acts on a saved reading.
  const change = <button type="button" className={styles.changeIcon} data-pill="change" data-more-button="" aria-label={CHANGE_LABEL} aria-haspopup="dialog" disabled={!host} onClick={() => host?.show()}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d={CHANGE_ICON} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></button>;
  const controls = <span className={styles.afterGroup}>{after}{change}</span>;
  return <header className={styles.readHeader} data-quiet="" data-band={band ? "" : undefined}>
    {band ? <>
      <WeekBand eyebrow={band.eyebrow} hebrew={band.hebrew} hook={band.hook} hookState={band.hookState} compact={band.compact} loadingName={band.loadingName} before={band.before}
        name={name} state={loading ? "pending" : band.failed ? "failed" : "ready"} controls={controls} />
      {/* The verses where no Torah | Haftarah switch says them, and the offline pill; empty it takes no room (.titleLine[data-band-line]:empty). The
          date is the band's eyebrow, which carries data-reading-ranges. */}
      <p className={styles.titleLine} data-band-line="">{line}</p>
      {note}
    </> : <ReaderTitle name={name} line={line} pills={pills} loading={loading} note={note} after={controls} />}
    {switcher}
    {host && <Sheet open={host.open} onClose={() => host.close()} title={CHANGE_LABEL} closeLabel="Close">
      <div className={styles.moreList} data-more-sheet="">
        {/* Mounted only while the sheet is open, so the calendar is asked for when someone wants it. The sheet closes first, then the reading opens. */}
        {host.open && <FindReading place="sheet" onOpen={address => host.close(() => goToReading(address))} />}
        {host.open && sheetExtra?.(host.close)}
      </div>
    </Sheet>}
  </header>;
}

/** The quiet switch between a reading's passages (Torah | Haftarah, or a named reading's own): it changes what Read and Chant show. */
export function PassageSwitch({ labels, index, onIndex, shown }: { labels: readonly { label: string; kind: "torah" | "haftarah"; range?: string }[]; index: number; onIndex(index: number): void;
  /** The verses of the passage showing, muted at the end of the switch (the date line then carries the date alone). */ shown?: string }) {
  if (labels.length < 2) return null;
  return <div className={styles.passageSwitch} role="group" aria-label="Passage" data-testid="passage-switch">
    {labels.map((row, at) => <button key={at} type="button" className={styles.passageTab} aria-pressed={at === index} data-passage-tab={row.kind}
      onClick={() => { if (at !== index) onIndex(at); }}>{row.label}{row.range && <> <small dir="ltr">{row.range}</small></>}</button>)}
    {shown && <span className={styles.switchRange} data-passage-range=""><bdi dir="ltr">{shown}</bdi></span>}
  </div>;
}
