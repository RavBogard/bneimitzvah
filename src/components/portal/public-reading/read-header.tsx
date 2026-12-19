"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Sheet } from "../../ui";
import { FindReading } from "../find-reading/find-reading";
import { goToReading } from "./heading-focus";
import { ReaderTitle, type Pill } from "./reader-title";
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
 * The reader's title block with the Change sheet (Readings for everyone C1): Change is one quiet control beside the name, then `pills` (Save, or
 * Edit and Share on a saved reading) and `after` (a Shabbat's week arrows). `switcher` sits under the title: the quiet Torah | Haftarah switch of a
 * reading with two passages. With no scope above it (the page is still finding its address) Change is drawn inert.
 */
export function ReadHeader({ name, line, pills = [], note, loading, after, sheetExtra, switcher }: { name: string; line: ReactNode; pills?: readonly Pill[]; note?: ReactNode; loading?: boolean;
  /** Beside Change (a Shabbat's week arrows), and in the sheet after Find a reading (its All portions); `close` closes the sheet, then runs what follows. */
  after?: ReactNode; sheetExtra?(close: (then?: () => void) => void): ReactNode; switcher?: ReactNode }) {
  const host = useMore();
  const change: Pill = { key: "change", label: "Change", accessibleName: "Change reading", icon: "chevron", haspopup: "dialog", disabled: !host, onClick: () => host?.show() };
  return <header className={styles.readHeader} data-quiet="">
    <ReaderTitle name={name} line={line} pills={[change, ...pills]} loading={loading} note={note} after={after} />
    {switcher}
    {host && <Sheet open={host.open} onClose={() => host.close()} title="Change reading" closeLabel="Close">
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
