"use client";
import type { ReactNode, Ref } from "react";
import { useIdentity } from "../../site/identity-context";
import { guideLabelText } from "../workspace/study/guide-card";
import styles from "./week-band.module.css";

/** The portion's one-sentence hook (2026-12-20) and the rabbi its label names: Claude's, not yet reviewed, shown at once. */
export type WeekHook = Readonly<{ text: string; rabbiName: string }>;
/** "December 26". */
export const monthDay = (date: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
/** "Saturday, January 2, 2027". */
export const fullDate = (date: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
/** The band's eyebrow: "This Shabbat · December 26" for the current week, the date alone for any other. */
export function weekEyebrow(date: string | null, today: string | null): ReactNode {
  if (!date) return null;
  return date === today ? <>This Shabbat · <time dateTime={date}>{monthDay(date)}</time></> : <time dateTime={date}>{fullDate(date)}</time>;
}

/**
 * A Shabbat's reading page header (Daniel, 2026-12-20: `/` opens the week itself): the lake band that continues the app bar, with the eyebrow, the
 * portion's name at display size and its Hebrew name beside it, the week controls on the band, and on the Overview the hook with its label.
 * `compact` (Sources, Read and Chant): the name and the Hebrew at title size on one row, no hook, so the text starts as high as it did.
 * `hookState`: while the Overview's hook is not known yet the band holds its room; a week that answers with none lets it go at once.
 */
export function WeekBand({ eyebrow, name, hebrew, hook, hookState, compact, state, controls, before, headingId = "public-reading-title", titleRef, loadingName }: {
  eyebrow: ReactNode; name: string; hebrew: string | null; hook: WeekHook | null; hookState: "shown" | "none" | "pending"; compact: boolean;
  state: "pending" | "ready" | "failed"; controls?: ReactNode; headingId?: string; titleRef?: Ref<HTMLHeadingElement>;
  /** Said to assistive technology while the name is not here yet. */ loadingName?: string;
  /** At `/`, the signed-in person's own card, on the band above the week. */ before?: ReactNode;
}) {
  const identity = useIdentity(), loading = state === "pending";
  return <div className={styles.band} data-week-band="">{before}<section className={styles.week} data-testid="this-week" data-week-state={state} data-compact={compact ? "" : undefined}
    data-hook={compact ? undefined : hookState} aria-labelledby={headingId} aria-busy={loading || undefined}>
    {/* The date, where a reading page's title line keeps it (data-reading-ranges): this Shabbat's, or another week's in full. */}
    <p className={styles.eyebrow} data-reading-ranges="">{eyebrow}</p>
    {controls && <div className={styles.controls}>{controls}</div>}
    <div className={styles.name}>
      <h1 id={headingId} ref={titleRef} tabIndex={-1} className={styles.parashah}>
        {loading ? <><span className="sr-only">{loadingName ?? name}</span><span className={styles.skeleton} aria-hidden="true" data-skeleton /></> : name}
      </h1>
      {hebrew && <span className={styles.hebrew} lang="he" dir="rtl" data-testid="week-hebrew">{hebrew}</span>}
    </div>
    {/* While the guide is out the hook's room is held, empty, so the page below does not move when it arrives. */}
    {!compact && hookState !== "none" && <div className={styles.hookBlock}>{hook && <>
      <p className={styles.hook} data-testid="week-hook">{hook.text}</p>
      <p className={styles.hookLabel} data-guide-label="claude-draft">{guideLabelText({ origin: "claude", reviewed: false, rabbiName: hook.rabbiName }, identity.shortName)}</p>
    </>}</div>}
  </section></div>;
}
