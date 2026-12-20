"use client";

import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { InstallHint } from "../offline/install-hint";
import { SavedLine } from "../offline/status";
import { startAccountPreferences } from "../workspace/account-preferences";
import { BeforeNext } from "../workspace/lessons/panel";
import { fetchLessons } from "../workspace/lessons/api";
import styles from "./front-door.module.css";
import { useIdentity } from "../../site/identity-context";
import type { Role } from "../api";
import { homeRole, rolePaths } from "../shell/role-home";
import { TUTOR_STUDENTS_HREF } from "../../site/places";
import { rememberedRole } from "../shell/role-memory";
import { signedInHint, subscribeToIdentityHint } from "../signed-in-hint";
import { ownAssigned } from "../../learn/own-reading";
import { fetchProgress, type ProgressRows } from "../workspace/progress/api";
import type { Reading } from "../workspace/api";
import type { ProgressVerse } from "../../../lib/progress/types";
import { NEXT_STEP, nextStep, runThroughHref, UP_CLOSE_HREF, type NextStep } from "../workspace/today/model";
import { HomeWeek } from "../public-reading/view";
import { useMore } from "../public-reading/read-header";

/**
 * What the home knows of the visitor: nothing while access is being checked, signed out,
 * a signed-in account with its roles, or `task`: the foot shows the entry task itself (a refused account, which is signed in and so has
 * no Sign in; or sign-in that is unavailable, which keeps its Try again). `signedIn` is what the site bar shows for it, left undefined
 * when this browser's hint decides. `saved`: the account keeps saved readings, so My Readings has a shelf.
 */
export type FrontDoorAccount = null | Readonly<{ kind: "sign-in" }> | Readonly<{ kind: "account"; saved: boolean; roles: readonly Role[]; count: number | null; pinned: DoorFacts["pinned"]; child?: DoorFacts["child"]; nearest?: DoorFacts["nearest"] }> | Readonly<{ kind: "task"; signedIn: boolean | undefined }>;

/** What a signed-in person's card says, from GET /api/session/door: names and dates only. */
export type DoorFacts = Readonly<{
  /** The pinned reading's student, the ceremony date and how many verses are got it. */
  pinned?: Readonly<{ name: string; ceremony: string; done: number; total: number }> | null;
  /** A parent's first child by ceremony, and a tutor's nearest student: a name and the ceremony date. */
  child?: Readonly<{ name: string; ceremony: string }> | null;
  nearest?: Readonly<{ name: string; ceremony: string }> | null;
  /** How many readings the person keeps. */
  count?: number | null;
}>;
export type SignedInDoor = Readonly<{ title: string; line: string | null; action: string }>;
/** "Sat, May 1, 2027". */
const shortDate = (date: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
/** The card of a signed-in person: My Readings for every role but the admin and the tutor (decisions 12 and 22), whose cards are Program's: Needs you and Students. */
export function signedInDoor(role: Role, facts: DoorFacts = {}): SignedInDoor {
  if (role === "admin") return { title: "Needs you", line: "Ceremonies, rehearsals and what is left to set up.", action: "Open Needs you" };
  if (role === "tutor") return { title: "Students", line: facts.nearest ? `Next: ${facts.nearest.name} · Beit Mitzvah, ${shortDate(facts.nearest.ceremony)}` : null, action: "Open Students" };
  const line = facts.pinned ? `${facts.pinned.name} · Beit Mitzvah, ${shortDate(facts.pinned.ceremony)} · ${facts.pinned.done} of ${facts.pinned.total} verses`
    : role === "parent" && facts.child ? `${facts.child.name} · Beit Mitzvah, ${shortDate(facts.child.ceremony)}`
      : facts.count ? `${facts.count} ${facts.count === 1 ? "reading" : "readings"} kept` : null;
  return { title: "My Readings", line, action: "Open My Readings" };
}
/** Where a role's card opens: the tutor's goes to Program's Students. */
export const doorHref = (role: Role) => role === "tutor" ? TUTOR_STUDENTS_HREF : rolePaths[role];
/** A child's first name, for "Open {name}'s page" (the door carries the whole name). */
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const displayRange = (ranges: readonly string[]) => ranges.join("; ").replace(/(\d)-(\d)/g, "$1–$2");

type StudentFacts = Readonly<{ step: NextStep | null; ranges: string | null; ask: string | null }>;
/**
 * The student's own reading, read the way Learn and My Readings read it (the student's own workspace reads: the reading, its Got it marks and the newest
 * lesson note). Nothing new is asked of the server. Until those answer, or if they fail, the card shows what the door already said.
 */
function useStudentFacts(): StudentFacts {
  const [facts, setFacts] = useState<StudentFacts>({ step: null, ranges: null, ask: null });
  useEffect(() => {
    const controller = new AbortController(), signal = controller.signal;
    void (async () => {
      const assigned = await ownAssigned(); if (!assigned || signal.aborted) return;
      const ranges = assigned.readings.map(reading => `${reading.kind === "torah" ? "Torah" : "Haftarah"} ${displayRange(reading.ranges)}`).join(" · ") || null;
      setFacts(current => ({ ...current, ranges }));
      void fetchLessons(assigned.mode, assigned.student.id, { type: "page" }, signal).then(page => {
        const latest = "entries" in page ? page.entries[0] : undefined;
        if (!signal.aborted && latest?.beforeNext) setFacts(current => ({ ...current, ask: latest.beforeNext ?? null }));
      }, () => undefined);
      const marks = new Map<Reading["kind"], ProgressVerse[]>();
      for (const reading of assigned.readings) {
        const verses: ProgressVerse[] = [];
        for (let offset: number | null = 0, pages = 0; offset !== null && pages < 12; pages++) {
          const page = await fetchProgress(assigned, reading.kind, { type: "page", offset }, signal) as ProgressRows;
          verses.push(...page.verses); offset = page.nextOffset;
        }
        marks.set(reading.kind, verses);
      }
      if (!signal.aborted) { const step = nextStep(assigned.readings, marks); setFacts(current => ({ ...current, step })); }
    })().catch(() => undefined);
    return () => controller.abort();
  }, []);
  return facts;
}

/** A signed-in student's own reading: the next step, My Readings, the progress line and the newest "Before your next lesson". */
function StudentCard({ pinned }: { pinned: NonNullable<DoorFacts["pinned"]> }) {
  const { step, ranges, ask } = useStudentFacts();
  const all = pinned.total > 0 && pinned.done >= pinned.total;
  const href = step?.href ?? (all ? runThroughHref([]) : UP_CLOSE_HREF), label = step?.label ?? (all ? NEXT_STEP.runThrough : NEXT_STEP.upClose);
  const share = pinned.total ? Math.round(pinned.done * 100 / pinned.total) : 0;
  return <>
    <p className={styles.yoursEyebrow}>Your reading</p>
    <h2 id="beit-mitzvah-title" className={styles.yoursTitle}><bdi dir="auto">{pinned.name}</bdi></h2>
    <p className={styles.yoursLine}>{`Beit Mitzvah, ${shortDate(pinned.ceremony)}`}{ranges && <> · <bdi dir="ltr">{ranges}</bdi></>}</p>
    <div className={styles.yoursActions}>
      <a className={`button-start ${styles.yoursAction}`} data-testid="door-next" data-step={step?.kind ?? (all ? "run-through" : "up-close")} href={href}>{label}</a>
      <a className={`button-hero-secondary ${styles.yoursAction}`} data-testid="door-action" href={doorHref("student")} aria-describedby="beit-mitzvah-title">Open My Readings</a>
    </div>
    <div className={styles.progress} data-testid="yours-progress">
      <div className={styles.bar} aria-hidden="true"><span style={{ inlineSize: `${share}%` }} /></div>
      <p className={styles.progressLine}>{`${pinned.done} of ${pinned.total} verses`}</p>
    </div>
    {ask && <div className={styles.ask} data-testid="yours-before-next"><BeforeNext text={ask} own /></div>}
  </>;
}

/**
 * The signed-in person's own card, inside the band above the week (2026-12-20): a student's assigned reading, a parent's first child, a tutor's Students
 * with the nearest student, the admin's Needs you, or My Readings with its count. Built from what the door already reads.
 */
function YoursCard({ account }: { account: Extract<FrontDoorAccount, { kind: "account" }> }) {
  const role = homeRole(account.roles, rememberedRole());
  if (!role && !(account.count ?? 0)) return null;
  const pinned = role === "student" ? account.pinned ?? null : null, child = role === "parent" ? account.child ?? null : null;
  const door = role ? signedInDoor(role, { pinned: account.pinned, child: account.child, nearest: account.nearest, count: account.count }) : signedInDoor("student", { count: account.count });
  const href = role ? doorHref(role) : rolePaths.student, titleId = role ? "beit-mitzvah-title" : "yours-title";
  // An account with no role but saved readings gets My Readings here; its card below keeps the entry task, so this one is not the Beit Mitzvah door.
  return <section className={`${styles.card} ${styles.yours}`} aria-labelledby={titleId} data-testid="home-yours" data-yours-role={role ?? "member"}
    {...role ? { "data-door": "beit-mitzvah", "data-door-place": "first", "data-door-state": "role", "data-door-role": role } : {}}>
    {pinned ? <StudentCard pinned={pinned} />
      : child ? <>
        <p className={styles.yoursEyebrow}>Your child</p>
        <h2 id={titleId} className={styles.yoursTitle}><bdi dir="auto">{child.name}</bdi></h2>
        <p className={styles.yoursLine}>{`Beit Mitzvah, ${shortDate(child.ceremony)}`}</p>
        <div className={styles.yoursActions}><a className={`button-start ${styles.yoursAction}`} data-testid="door-action" href={href}>Open <bdi dir="auto">{firstName(child.name)}</bdi>'s page</a></div>
      </> : <>
        <h2 id={titleId} className={styles.yoursTitle}>{door.title}</h2>
        {door.line && <p className={styles.yoursLine}>{door.line}</p>}
        <div className={styles.yoursActions}><a className={`button-start ${styles.yoursAction}`} data-testid="door-action" href={href} aria-describedby={titleId}>{door.action}</a></div>
      </>}
  </section>;
}

/** The foot row's words (Daniel, 2026-12-20: Learn to chant is one quiet link on the opening page, not a feature). */
export const HOME_FOOT = Object.freeze({ find: "Find a reading", learn: "Learn to chant", signIn: "Sign in", label: "More" });
const DOOR_LINE = "For students, families and tutors preparing a Beit Mitzvah.";

/** The foot's third link: Sign in signed out, else the person's own place (My Readings; a tutor's Students; the admin's Needs you). */
export function footPlace(account: FrontDoorAccount, role: Role | null, hinted: boolean): Readonly<{ label: string; href: string }> {
  const signedIn = account === null ? hinted : account.kind === "task" ? account.signedIn ?? true : account.kind === "account";
  if (!signedIn) return { label: HOME_FOOT.signIn, href: "/sign-in" };
  if (!role) return { label: "My Readings", href: rolePaths.student };
  return { label: signedInDoor(role).title, href: doorHref(role) };
}

/**
 * The home's foot, after the Overview: one quiet row of three links (Find a reading opens the page's own Change reading sheet, or /readings without
 * it), then the entry task where the page cannot say who is there or the account has no role (a refused account's Sign out, a role request, Try
 * again), the installed app's saved line and hint, and what the site is.
 */
function HomeFoot({ account, role, children }: { account: FrontDoorAccount; role: Role | null; children: ReactNode }) {
  const identity = useIdentity(), more = useMore();
  const hinted = useSyncExternalStore(subscribeToIdentityHint, signedInHint, () => false);
  const place = footPlace(account, role, hinted);
  const find = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!more || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); more.show();
  };
  return <div className={styles.foot}>
    <nav className={styles.footRow} aria-label={HOME_FOOT.label} data-testid="home-foot" data-foot-state={account === null ? "loading" : children ? "task" : "ready"}>
      <a href="/readings" onClick={find} aria-haspopup={more ? "dialog" : undefined} data-foot="find">{HOME_FOOT.find}</a>
      <a href="/learn" data-foot="learn">{HOME_FOOT.learn}</a>
      <a href={place.href} data-foot="mine">{place.label}</a>
    </nav>
    {children && <section id="beit-mitzvah" className={`${styles.card} ${styles.taskCard}`} aria-labelledby="beit-mitzvah-title" data-door="beit-mitzvah" data-door-place="mine" data-door-state="task">
      <h2 id="beit-mitzvah-title" className={styles.cardTitle}>Beit Mitzvah</h2>
      <p className={styles.cardLine}>{DOOR_LINE}</p>
      <div className={styles.task}>{children}</div>
    </section>}
    <SavedLine />
    <InstallHint place="front-door" />
    <p className={styles.closing} data-testid="home-closing">{`${identity.productName} is ${identity.name}'s place to study the weekly portion and learn to chant it. Everything here is open to anyone.`} <a href="/about">About</a></p>
  </div>;
}

/**
 * `/` is this week's reading page itself (Daniel, 2026-12-20: "confusing and unsuccessful" of the separate home, so no separate home): the person's own
 * card first on the band, then the week under its band with the four tabs, Overview first, and the foot row after it. `children` is the entry task
 * (PortalEntry keeps every entry state and behaviour), shown in the foot only when the account has no role or the page cannot say who is there.
 */
export function FrontDoor({ account, children }: { account: FrontDoorAccount; children: ReactNode }) {
  const keeps = account?.kind === "account" && account.saved;
  const role = account?.kind === "account" ? homeRole(account.roles, rememberedRole()) : null;
  // An account that keeps saved readings keeps this browser's preferred commentaries and reading settings too (release 1.7 M3b).
  useEffect(() => { if (keeps) startAccountPreferences(true); }, [keeps]);
  const task = account?.kind === "task" || account?.kind === "account" && !role;
  return <HomeWeek home={{ signedIn: account === null ? undefined : account.kind === "task" ? account.signedIn : account.kind === "account",
    before: account?.kind === "account" ? <YoursCard account={account} /> : null,
    foot: <HomeFoot account={account} role={role}>{task ? children : null}</HomeFoot> }} />;
}
