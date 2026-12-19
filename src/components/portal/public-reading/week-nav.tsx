"use client";
import { useEffect, useId, useMemo, useState } from "react";
import { allPortions } from "../../../lib/readings/all-portions";
import type { CalendarRow } from "../../../lib/readings/calendar";
import { addDays, congregationToday } from "../../../lib/readings/public-shabbat";
import { fetchCalendar } from "./calendar-api";
import { goToReading } from "./heading-focus";
import { readAddress } from "./urls";
import styles from "./week-home.module.css";

/**
 * Stepping between weeks on the weekly home (Daniel, 2026-12-19, approving the comparison's item 7; the 2026-10-27 ruling retired week arrows from
 * the general reader, and they return only here): the previous and next Shabbat beside Change, a way back to this week when the page is on another,
 * and in the Change sheet every portion, by book, opening the next Shabbat it is read.
 */
export const WEEK_NAV_STRINGS = Object.freeze({
  previous: "Previous week",
  next: "Next week",
  thisWeek: "This week",
  allPortions: "All portions",
  loading: "Loading the calendar…",
  failed: "Couldn’t load the calendar.",
  tryAgain: "Try again",
});
const shortDate = (date: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: date.slice(0, 4) === congregationToday().slice(0, 4) ? undefined : "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const chevron = (d: string) => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The two arrows, and "This week" when the page is on another Shabbat. */
export function WeekArrows({ date, today, onWeek }: { date: string; today: string | null; onWeek(date: string): void }) {
  return <span className={styles.weekNav} data-testid="week-nav">
    <span className={styles.weekArrows}>
    <button type="button" className={styles.weekArrow} aria-label={WEEK_NAV_STRINGS.previous} data-testid="week-previous" onClick={() => onWeek(addDays(date, -7))}>{chevron("M14.5 6l-6 6 6 6")}</button>
    <button type="button" className={styles.weekArrow} aria-label={WEEK_NAV_STRINGS.next} data-testid="week-next" onClick={() => onWeek(addDays(date, 7))}>{chevron("M9.5 6l6 6-6 6")}</button>
    </span>
    {today && today !== date && <a className={styles.thisWeek} href={readAddress({ mode: "week", date: null, kind: null }, { study: true })} data-testid="week-this"
      onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onWeek(today); }}>{WEEK_NAV_STRINGS.thisWeek}</a>}
  </span>;
}

/** All portions, in the Change sheet: folded until asked for; the calendar is the one Find a reading already fetched (no new request when it has). */
export function AllPortions({ today, close }: { today: string | null; close(then?: () => void): void }) {
  const id = useId(), [open, setOpen] = useState(false), [attempt, setAttempt] = useState(0);
  const [calendar, setCalendar] = useState<{ status: "loading" } | { status: "failed" } | { status: "ready"; rows: readonly CalendarRow[] }>({ status: "loading" });
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setCalendar({ status: "loading" });
    fetchCalendar(controller.signal).then(rows => { if (!controller.signal.aborted) setCalendar({ status: "ready", rows }); }, () => { if (!controller.signal.aborted) setCalendar({ status: "failed" }); });
    return () => controller.abort();
  }, [open, attempt]);
  const books = useMemo(() => allPortions(calendar.status === "ready" ? calendar.rows : [], congregationToday()), [calendar]);
  // A portion the calendar does not reach (or while it is not here) opens as a named reading, in Study as here.
  const href = (slug: string, next: string | null) => next ? readAddress({ mode: "week", date: next, kind: null }, { today, study: true }) : readAddress({ mode: "named", slug, passage: 1 }, { study: true });
  return <section className={styles.allPortions} aria-labelledby={`${id}-heading`} data-testid="week-all-portions">
    <h3 id={`${id}-heading`} className={styles.allHeading}>
      <button type="button" className={styles.allToggle} aria-expanded={open} aria-controls={`${id}-list`} data-testid="week-all-portions-toggle" onClick={() => setOpen(value => !value)}>
        {WEEK_NAV_STRINGS.allPortions}{chevron(open ? "M6 14.5l6-6 6 6" : "M6 9.5l6 6 6-6")}
      </button>
    </h3>
    <div id={`${id}-list`} hidden={!open}>
      {open && <>
        {calendar.status === "loading" && <p className={styles.loading} role="status">{WEEK_NAV_STRINGS.loading}</p>}
        {calendar.status === "failed" && <p className={styles.loading} role="status">{WEEK_NAV_STRINGS.failed} <button type="button" className={styles.inlineButton} onClick={() => setAttempt(value => value + 1)}>{WEEK_NAV_STRINGS.tryAgain}</button></p>}
        {calendar.status !== "loading" && books.map(group => <div key={group.book} className={styles.portionBook}>
          <h4 className={styles.portionBookName}>{group.book}</h4>
          <ul className={styles.portionList}>{group.portions.map(row => {
            const address = href(row.slug, row.next);
            return <li key={row.slug}><a className={styles.portionLink} href={address} data-testid="week-portion" data-portion={row.slug} data-date={row.next ?? undefined}
              onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); close(() => goToReading(address)); }}>
              <span className={styles.portionName}>{row.name}</span>
              {row.next && <span className={styles.portionDate}><time dateTime={row.next}>{shortDate(row.next)}</time>{row.readAs && <> · {row.readAs}</>}</span>}
            </a></li>;
          })}</ul>
        </div>)}
      </>}
    </div>
  </section>;
}
