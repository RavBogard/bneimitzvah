"use client";

import { useEffect, useState } from "react";
import { browserProgressStore, courseDone, emptyProgress, type Progress } from "../../../lib/learn/progress";
import { recommendedLesson } from "../../../lib/learn/recommendation";
import { ButtonLink, List, ListRow, PageHeader } from "../../ui";
import { useIdentity } from "../../site/identity-context";
import { ChildrenSection } from "./children";
import { AccountRequest } from "../account-request";
import { useWorkspace } from "../workspace/provider";
import { PINNED_HREF, pinnedOf, PinnedReadingCard, useStudentToday, type TodaySlices } from "../workspace/today/today";
import { shelfModel, type LearnRowState, type PinnedState, type ShelfSection } from "./model";
import { OwnReadings, useOwnReadings } from "./own-readings";
import { MyTutorLine } from "./my-tutor";
import { FirstVisitLine } from "./first-visit";
import styles from "./shelf.module.css";

/** My Readings (decision 7): the one place every non-admin role lands. Area D adds its sections as components beside these, each drawn from `shelfModel`'s list. */
export const SHELF_STRINGS = Object.freeze({
  title: "My Readings",
  add: "Add",
  /** A student's quiet link under the pinned card: it adds a reading beside the assigned one, so it says so (2026-11-16 walkthrough). */
  addAnother: "Add another reading",
  foot: "Tutors and the rabbi can see the readings you keep.",
  records: "What the site records about you",
  recordsHref: "/about#accounts",
  emptyHeading: "Add your first reading",
  thisShabbat: "This week",
  find: "Find a reading",
  linkTitle: (shortName: string) => `Preparing a Beit Mitzvah at ${shortName}?`,
  learnTitle: "Learn to chant",
  learnStart: "Start the course",
  account: "Account",
  /** Beside the Account chip (was " · roles, email, sign out" after a text link). */
  accountMeta: "Roles, email, sign out",
});

/** The student's pinned reading, first on the shelf (E1). */
export function PinnedSection({ slices }: { slices: TodaySlices }) {
  return <section className={styles.section} aria-label="Your reading" data-testid="mine-pinned"><PinnedReadingCard slices={slices} /></section>;
}

/** The Learn row: the course, with where the person is in it. */
export function LearnSection({ learn }: { learn: LearnRowState }) {
  return <section className={styles.section} aria-label={SHELF_STRINGS.learnTitle} data-testid="mine-learn">
    <List><ListRow title={SHELF_STRINGS.learnTitle} meta={learn.meta ?? undefined} href="/learn" /></List>
  </section>;
}

/** The muted way to Account, which no longer has a place in the bar. */
export function AccountSection() {
  return <p className={styles.account}><a href="/account" className="chip-link" data-testid="mine-account">{SHELF_STRINGS.account}</a><span>{SHELF_STRINGS.accountMeta}</span></p>;
}

/** The first sign-in: how to add a reading, and, for an account with no role, how to ask to be linked to a Beit Mitzvah. */
export function EmptyShelf({ line, linkable }: { line: string | null; linkable: boolean }) {
  const identity = useIdentity();
  return <section className={styles.empty} aria-labelledby="shelf-empty-title" data-testid="mine-empty">
    {line && <p className={styles.emptyLine} data-testid="mine-empty-line">{line}</p>}
    <h2 id="shelf-empty-title" className={styles.emptyTitle}>{SHELF_STRINGS.emptyHeading}</h2>
    {/* Until the calendar of Task B1 exists the chips are the two fixed ones; B4 names this Shabbat's and the next two parashiyot. */}
    <div className={styles.chips}>
      <ButtonLink href="/read">{SHELF_STRINGS.thisShabbat}</ButtonLink>
      <ButtonLink href="/readings">{SHELF_STRINGS.find}</ButtonLink>
    </div>
    {linkable && <section className={styles.card} aria-labelledby="shelf-link-title">
      <h3 id="shelf-link-title" className={styles.cardTitle}>{SHELF_STRINGS.linkTitle(identity.shortName)}</h3>
      <AccountRequest level={4} />
    </section>}
  </section>;
}

/** The foot line (decision 9), with the way to what the site records (plan D8, decision 16). */
export function ShelfFoot() { return <p className={styles.foot}>{SHELF_STRINGS.foot} <a href={SHELF_STRINGS.recordsHref}>{SHELF_STRINGS.records}</a></p>; }

/** Where the person is in the course, read from this browser's stored progress only: the shelf never syncs or writes Learn progress. */
function useLearnRow(): LearnRowState {
  const [loaded, setLoaded] = useState<Progress | null>(null);
  useEffect(() => { try { setLoaded(browserProgressStore().load()); } catch { setLoaded(null); } }, []);
  const progress = loaded ?? emptyProgress();
  if (courseDone(progress)) return { meta: null };
  const next = recommendedLesson(progress), started = Object.keys(progress.lessons).length > 0;
  return { meta: started && next ? next.title : SHELF_STRINGS.learnStart };
}

export function Shelf() {
  const { summary } = useWorkspace(), { state: own, retry } = useOwnReadings(), learn = useLearnRow();
  const slices = useStudentToday(summary.roles.includes("student")), found = pinnedOf(slices);
  const pinned: PinnedState | null = found && { name: found.name, ceremony: found.ceremony, done: found.done, total: found.total, href: PINNED_HREF };
  const student = summary.roles.includes("student");
  const view = shelfModel({ summary, own, pinned, learn });
  const [firstChild, setFirstChild] = useState<string | null | undefined>(undefined);
  const part = (section: ShelfSection) => section === "pinned" ? <PinnedSection key={section} slices={slices} />
    : section === "children" ? <ChildrenSection key={section} onFirst={setFirstChild} />
    : section === "own" ? <OwnReadings key={section} state={own} onRetry={retry} />
      : section === "learn" ? <LearnSection key={section} learn={learn} /> : <AccountSection key={section} />;
  return <section className="role-workspace" data-testid="shelf" aria-busy={own.status === "loading"}>
    <PageHeader title={SHELF_STRINGS.title} actions={student ? undefined : <ButtonLink href="/readings?add=1">{SHELF_STRINGS.add}</ButtonLink>} />
    <FirstVisitLine roles={summary.roles} childName={firstChild} />
    {/* Students live in Program now, so My Readings is the person's own for staff too: the first-reading prompt shows for anyone with nothing kept. */}
    {view.empty && <EmptyShelf line={view.empty.line} linkable={summary.roles.length === 0} />}
    {view.sections.map(part)}
    <MyTutorLine />
    {student && <p className={styles.addQuiet}><a href="/readings?add=1" className="chip-link" data-testid="mine-add-another">{SHELF_STRINGS.addAnother}</a></p>}
    <ShelfFoot />
  </section>;
}
