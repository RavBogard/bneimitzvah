"use client";

import { useEffect, useState, type ReactNode, type Ref } from "react";
import { thisShabbat } from "../../../lib/readings/public-shabbat";
import { parashahSlug } from "../../../lib/portion-summary/reading";
import { parashahHebrew } from "../../../lib/readings/parashah-hebrew";
import type { CalendarRow } from "../../../lib/readings/calendar";
import { fetchPublicWeek, type PublicWeek } from "../public-reading/api";
import { fetchCalendar } from "../public-reading/calendar-api";
import { fetchWeeklyGuide } from "../public-reading/week-api";
import { readAddress, type ReadTab } from "../public-reading/urls";
import { InstallHint } from "../offline/install-hint";
import { FindReading } from "../find-reading/find-reading";
import { SavedLine } from "../offline/status";
import { startAccountPreferences } from "../workspace/account-preferences";
import { guideLabelText } from "../workspace/study/guide-card";
import { BeforeNext } from "../workspace/lessons/panel";
import { fetchLessons } from "../workspace/lessons/api";
import styles from "./front-door.module.css";
import { SiteBar } from "../../site/site-bar";
import { useIdentity } from "../../site/identity-context";
import type { Role } from "../api";
import { homeRole, rolePaths } from "../shell/role-home";
import { TUTOR_STUDENTS_HREF } from "../../site/places";
import { rememberedRole } from "../shell/role-memory";
import { ownAssigned } from "../../learn/own-reading";
import { fetchProgress, type ProgressRows } from "../workspace/progress/api";
import type { Reading } from "../workspace/api";
import type { ProgressVerse } from "../../../lib/progress/types";
import { NEXT_STEP, nextStep, runThroughHref, UP_CLOSE_HREF, type NextStep } from "../workspace/today/model";
import { HomeVerse } from "./home-verse";
import { DOOR_ICONS } from "./home-icons";

/**
 * What the home knows of the visitor: nothing while access is being checked (the My Readings card holds its height), signed out,
 * a signed-in account with its roles, or `task`: the card shows the entry task itself (a refused account, which is signed in and so has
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
/** "December 26". */
const monthDay = (date: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const FALLBACK_TITLE = "This week’s reading";

/**
 * What the band shows: nothing known yet (loading), the week, or a failure. On Shabbat itself it is that day's portion, the same rule the reading
 * page and the menu's This week use. `next` is kept for the role preview's sample, which names its own label.
 */
export type ThisWeekState = Readonly<{ date: string | null; status: "loading" } | { date: string; status: "ready"; week: PublicWeek } | { date: string | null; status: "failed" }> & Readonly<{ next?: boolean }>;
/** The portion's one-sentence hook (2026-12-20) and the rabbi its label names: Claude's, not yet reviewed, shown at once. */
export type WeekHook = Readonly<{ text: string; rabbiName: string }>;
/** The week after: its name (or null) and date. */
export type NextWeek = Readonly<{ name: string | null; date: string }>;

/**
 * This Shabbat on a full-width lake band: the eyebrow with its date, the portion's name at display size with its Hebrew name beside it, the hook,
 * the Torah and haftarah references, and the way to next week and every portion. The section keeps one minimum height with the references and links
 * at its foot, so the name, the Hebrew and the hook arriving (or a week with no hook) do not move them or the doors below.
 */
export function ThisWeekView({ state, label, titleRef, actions, hook = null, hookSettled = false, next = null, before }: { state: ThisWeekState;
  /** The role preview supplies its own label and navigation within the sample. */
  label?: string; titleRef?: Ref<HTMLHeadingElement>; actions?: ReactNode;
  hook?: WeekHook | null; next?: NextWeek | null;
  /** True once the week has answered and its guide has said whether there is a hook: with none, the band lets go of the room it held for one. */
  hookSettled?: boolean;
  /** The signed-in person's own card, above the week inside the band. */
  before?: ReactNode }) {
  const identity = useIdentity();
  const week = state.status === "ready" ? state.week : null, loading = state.status === "loading";
  const hebrew = parashahHebrew(parashahSlug(week?.parashah ?? null));
  return <div className={styles.band} data-testid="home-band">
    {before}
    <section className={styles.week} data-testid="this-week" data-week-state={loading ? "pending" : state.status} data-week-which={state.next ? "next" : "this"} aria-labelledby="this-week-title" aria-busy={loading} data-hook={hook ? "shown" : hookSettled && !loading ? "none" : "pending"}>
      <p className={styles.eyebrow}>{label ?? <>{state.next ? "Next Shabbat" : "This Shabbat"}{state.date && <> · <time dateTime={state.date}>{monthDay(state.date)}</time></>}</>}</p>
      <div className={styles.name}>
        <h1 id="this-week-title" ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={styles.parashah}>
          {loading ? <><span className="sr-only">{FALLBACK_TITLE}</span><span className={styles.skeleton} aria-hidden="true" data-skeleton /></> : week?.parashah ?? FALLBACK_TITLE}
        </h1>
        {hebrew && <span className={styles.hebrew} lang="he" dir="rtl" data-testid="week-hebrew">{hebrew}</span>}
      </div>
      {hook && <div className={styles.hookBlock}>
        <p className={styles.hook} data-testid="week-hook">{hook.text}</p>
        <p className={styles.hookLabel} data-guide-label="claude-draft">{guideLabelText({ origin: "claude", reviewed: false, rabbiName: hook.rabbiName }, identity.shortName)}</p>
      </div>}
      <p className={styles.meta} data-testid="week-ranges" aria-hidden={!week || undefined}>
        {week?.torah && <>Torah <bdi dir="ltr">{displayRange(week.torah.ranges)}</bdi></>}
        {week?.torah && week.haftarah && " · "}
        {week?.haftarah && <>Haftarah <bdi dir="ltr">{displayRange(week.haftarah.ranges)}</bdi></>}</p>
      <p className={styles.weekNav}>{actions ?? <>
        {next && <a href={readAddress({ mode: "week", date: next.date, kind: null })} data-testid="week-next">{`Next week: ${next.name ?? monthDay(next.date)}`}</a>}
        <a href="/readings#readings-torah" data-testid="week-all">All portions</a>
      </>}</p>
    </section>
  </div>;
}

/** This Shabbat from the same signed-out endpoint as /read, its hook from the weekly guide and next week from the calendar, all fetched in the browser. Nothing blocks the page. */
function useThisWeek() {
  const [state, setState] = useState<ThisWeekState>({ date: null, status: "loading" });
  const [hook, setHook] = useState<WeekHook | null>(null);
  const [next, setNext] = useState<NextWeek | null>(null);
  const [hookSettled, setHookSettled] = useState(false);
  useEffect(() => {
    const controller = new AbortController(), signal = controller.signal;
    let date: string;
    try { date = thisShabbat(); } catch { setState({ date: null, status: "failed" }); setHook(null); return; }
    setState({ date, status: "loading" });
    fetchPublicWeek(date, signal).then(week => {
      if (signal.aborted) return;
      setState({ date, status: "ready", week });
      const slug = parashahSlug(week.parashah);
      // No hook, no line: a festival week, a portion with no guide or a failed guide leaves the band without one. Only a week that has answered
      // with no hook (no portion, or a guide with none) lets go of the room; a failure keeps it, as before.
      if (!slug) { setHook(null); setHookSettled(true); return; }
      fetchWeeklyGuide(slug, signal).then(answer => { if (!signal.aborted) { setHook(answer?.guide.hook ? { text: answer.guide.hook, rabbiName: answer.rabbiName } : null); setHookSettled(true); } },
        () => { if (!signal.aborted) setHook(null); });
    }, () => { if (!signal.aborted) { setState({ date, status: "failed" }); setHook(null); } });
    fetchCalendar(signal).then((rows: CalendarRow[]) => { if (signal.aborted) return; const row = rows.find(item => item.date > date); setNext(row ? { name: row.name, date: row.date } : null); }, () => undefined);
    return () => controller.abort();
  }, []);
  return { state, hook, hookSettled, next };
}

/** The four tabs of the reading page as doors (2026-12-20): each opens /read on that tab for this Shabbat. */
type Door = Readonly<{ tab: ReadTab; title: string; line: string; testId: string }>;
export const homeDoors = (cantorRecordings: boolean): readonly Door[] => [
  { tab: "overview", title: "What it's about", line: "The story, aliyah by aliyah", testId: "door-overview" },
  { tab: "sources", title: "Sources", line: "Rashi, midrash and modern voices", testId: "door-sources" },
  { tab: "read", title: "Read it", line: "Hebrew and English, with commentary", testId: "door-read" },
  // Cantor Shermet is named only where this congregation's copy plays her recordings.
  { tab: "chant", title: "Chant it", line: cantorRecordings ? "Trope colors and Cantor Shermet's recording" : "Trope colors and a cantor's recording", testId: "door-chant" },
];
export function HomeDoors({ onOpen }: { onOpen?(tab: ReadTab): void }) {
  const identity = useIdentity();
  return <nav className={styles.doors} aria-label="This week's portion" data-testid="home-doors">
    {homeDoors(identity.cantorRecordings).map(door => <a key={door.tab} className={styles.door} data-door-tab={door.tab} data-testid={door.testId} href={`/read?step=${door.tab}`}
      onClick={onOpen ? event => { event.preventDefault(); onOpen(door.tab); } : undefined}>
      <span className={styles.doorIcon} aria-hidden="true">{DOOR_ICONS[door.tab]}</span>
      <span className={styles.doorTitle}>{door.title}</span>
      <span className={styles.doorLine}>{door.line}</span>
    </a>)}
  </nav>;
}

/** Learn to chant: the course's first verse in the engine's phrase colors, the one line, the way in, and the other ways to learn. */
export const LEARN_LINE = "Start with one real verse. Hear each phrase, sing it back, put it together.";
export const FIRST_VERSE_HREF = "/learn/chant?lesson=torah-sof-pasuk";
function LearnToChant() {
  const identity = useIdentity();
  return <section className={styles.card} aria-labelledby="learn-title" data-door="learn">
    <h2 id="learn-title" className={styles.cardTitle}>Learn to chant</h2>
    <HomeVerse />
    <p className={styles.cardLine} data-testid="learn-door-line">{LEARN_LINE}</p>
    <a className={`button-start ${styles.cardAction}`} href={FIRST_VERSE_HREF} data-testid="learn-first-verse">Chant your first verse</a>
    <ul className={styles.chips} aria-label="More ways to learn">
      <li><a className={styles.chip} href="/learn">The course</a></li>
      <li><a className={styles.chip} href="/learn/service">Learn the service</a></li>
      <li><a className={styles.chip} href="/trope-chart">Trope chart</a></li>
      {identity.cantorRecordings && <li><a className={styles.chip} href="/recordings">Recordings</a></li>}
    </ul>
  </section>;
}

const DOOR_LINE = "For students, families and tutors preparing a Beit Mitzvah.";
export const SIGNED_OUT_LINE = "Sign in to save readings and keep your marks. Beit Mitzvah students and families find their assigned reading here.";

/**
 * The My Readings card where the person is not known as one of the roles: signed out, Sign in (the form lives on /sign-in alone); while access is
 * checked it holds the height it takes afterwards. An account with no role, a refused account or an unavailable sign-in keeps the entry task,
 * passed in whole (request a role, Sign out, Try again).
 */
function MyReadingsCard({ account, children }: { account: FrontDoorAccount; children: ReactNode }) {
  const task = account?.kind === "task" || account?.kind === "account";
  const state = account === null ? "loading" : task ? "task" : "sign-in";
  return <section id="beit-mitzvah" className={`${styles.card} ${styles.mine}`} aria-labelledby="beit-mitzvah-title" data-door="beit-mitzvah" data-door-place="mine" data-door-state={state} aria-busy={account === null}>
    <h2 id="beit-mitzvah-title" className={styles.cardTitle}>{task ? "Beit Mitzvah" : "My Readings"}</h2>
    <p className={styles.cardLine}>{task ? DOOR_LINE : SIGNED_OUT_LINE}</p>
    {account === null && <p className={styles.wait} role="status">One moment while we check your access.</p>}
    {account?.kind === "sign-in" && <a className={`button-hero-secondary ${styles.cardAction}`} href="/sign-in" aria-describedby="beit-mitzvah-title">Sign in</a>}
    {task && <div className={styles.task}>{children}</div>}
  </section>;
}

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

/**
 * The CRC Torah home (2026-12-20), top to bottom: the person's own card and This Shabbat on the lake band, the four doors into the week's reading,
 * Learn to chant, Find any reading, My Readings while signed out, the install hint and what the site is. `children` is the entry task (PortalEntry keeps
 * every entry state and behaviour), shown in the My Readings card only when the account has no role or the page cannot say who is there.
 */
export function FrontDoor({ account, children }: { account: FrontDoorAccount; children: ReactNode }) {
  const identity = useIdentity();
  const { state, hook, hookSettled, next } = useThisWeek();
  const keeps = account?.kind === "account" && account.saved;
  const role = account?.kind === "account" ? homeRole(account.roles, rememberedRole()) : null;
  // An account that keeps saved readings keeps this browser's preferred commentaries and reading settings too (release 1.7 M3b).
  useEffect(() => { if (keeps) startAccountPreferences(true); }, [keeps]);
  return <div className="portal-shell">
    <a className="skip-link" href="#front-door-main">Skip to main content</a>
    <SiteBar signedIn={account === null ? undefined : account.kind === "task" ? account.signedIn : account.kind === "account"} />
    <main id="front-door-main" className={styles.main}>
      <ThisWeekView state={state} hook={hook} hookSettled={hookSettled} next={next} before={account?.kind === "account" ? <YoursCard account={account} /> : null} />
      <HomeDoors />
      <SavedLine />
      <div className={styles.columns}>
        <LearnToChant />
        <div className={styles.side}>
          <section className={styles.find} aria-labelledby="find-title" data-testid="home-find">
            <h2 id="find-title" className={styles.sectionTitle}>Find any reading</h2>
            <FindReading place="home" />
          </section>
          {!role && <MyReadingsCard account={account}>{children}</MyReadingsCard>}
        </div>
      </div>
      <InstallHint place="front-door" />
      <p className={styles.closing} data-testid="home-closing">{`${identity.productName} is ${identity.name}'s place to study the weekly portion and learn to chant it. Everything here is open to anyone.`} <a href="/about">About</a></p>
    </main>
  </div>;
}
