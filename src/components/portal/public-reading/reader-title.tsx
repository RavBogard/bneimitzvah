"use client";
import type { ReactNode, Ref } from "react";
import { ReturnSignInLink } from "../return-sign-in-link";
import styles from "./public-reading.module.css";

/**
 * The reader's one title block (Readings for everyone C1, spec 5b): the reading's name, under it one muted line (the date and the
 * ranges), and on the right the pills that act on the reading as a whole: Change, Save, and on a saved reading Edit. The public
 * reader, a member's saved reading and (later) the workspace reading panel share it, so the three read as one place.
 */
export type Pill = Readonly<{
  key: "change" | "save" | "edit" | "manage" | "share";
  label: string;
  /** Set when the visible label is not the whole name (an icon-only pill names its action here). */
  accessibleName?: string;
  icon: "chevron" | "bookmark" | "pencil" | "sliders" | "link";
  onClick(): void;
  disabled?: boolean;
  haspopup?: "dialog";
  expanded?: boolean;
  controls?: string;
  ref?: Ref<HTMLButtonElement>;
  /** A pill that is a link to sign in and come back to this reading (the way back is read when it is used). */
  signIn?: () => string | null;
}>;

const paths: Record<Pill["icon"], string> = {
  chevron: "M6 9.5l6 6 6-6",
  bookmark: "M7 4.5h10v15l-5-3.5-5 3.5z",
  pencil: "M5 19l1-4 9.5-9.5 3 3L9 18z M14 7l3 3",
  link: "M10 13.5l4-4m-6.5 6.5-1 .9a3 3 0 0 1-4.2-4.2l4.3-4.3a3 3 0 0 1 4.2 0m2.4 6.6a3 3 0 0 0 4.2 0l4.3-4.3a3 3 0 0 0-4.2-4.2l-1 .9",
  sliders: "M5 8h14M5 16h14M9 6v4M15 14v4",
};
const icon = (name: Pill["icon"]) => <svg className={styles.pillIcon} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
  <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** One pill: a button, or the way to sign in and come back. Drawn in the title block, and (Save) at the foot of a reading's tabs. */
export function PillControl({ pill, className = "" }: { pill: Pill; className?: string }) {
  return pill.signIn
    ? <ReturnSignInLink className={`button-hero-secondary ${styles.pill} ${className}`} back={pill.signIn}>{pill.label}{icon(pill.icon)}</ReturnSignInLink>
    : <button ref={pill.ref} type="button" className={`button-hero-secondary ${styles.pill} ${className}`} data-pill={pill.key} data-more-button={pill.key === "change" ? "" : undefined}
      aria-label={pill.accessibleName} aria-haspopup={pill.haspopup} aria-expanded={pill.expanded} aria-controls={pill.controls} disabled={pill.disabled} onClick={pill.onClick}>{pill.label}{icon(pill.icon)}</button>;
}

export function ReaderTitle({ name, line, pills, loading, note, headingId = "public-reading-title", level = 1, hideName = false, after }: { name: string; line: ReactNode; pills: readonly Pill[]; loading?: boolean;
  /** Drawn in the title's row: after the pills on a wide screen, beside the name on a phone (a Shabbat's week arrows). */ after?: ReactNode;
  /** The name is said elsewhere on screen (a parent's practice bar): the heading stays for screen readers and the line sits beside the pills. */ hideName?: boolean;
  /** The heading's id (the workspace reading keeps `reading-heading`), and its level: 2 on a page that already has its own h1 (the practice bar). */ headingId?: string; level?: 1 | 2;
  /** A status line under the title (In My Readings). */ note?: ReactNode }) {
  const Heading = level === 1 ? "h1" : "h2", lineNode = <p className={styles.titleLine} data-reading-ranges="">{line}</p>;
  return <div className={styles.titleBlock} aria-busy={loading || undefined}>
    <div className={styles.titleRow}>
      <Heading id={headingId} className={hideName ? "sr-only" : styles.readTitle} tabIndex={-1}>{name}</Heading>
      {hideName && lineNode}
      {after && <div className={styles.after}>{after}</div>}
      {pills.length > 0 && <div className={styles.tools}>{pills.map(pill => <PillControl key={pill.key} pill={pill} />)}</div>}
    </div>
    {!hideName && lineNode}
    {note}
  </div>;
}
