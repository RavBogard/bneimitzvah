"use client";
import type { CSSProperties, ReactNode } from "react";
import { COURSE, familyColor, lessonById, pathLessons, type Lesson, type Melody } from "../../lib/learn/course";
import { emptyProgress, isDone, isUnlocked, localDay, reviewSummary, type Progress } from "../../lib/learn/progress";
import { recommendedLesson } from "../../lib/learn/recommendation";
import { reviewLine } from "../../lib/learn/review-line";
import { preparationHref } from "../../lib/learn/passage-preparation";
import { openPractice } from "../../lib/learn/practice";
import { DRAFTED } from "./activity-copy";
import { ContourMark, icons } from "./bits";
import { firstVerseOf, ownAssigned, useOwnReading, type OwnReading } from "./own-reading";
import { LearnPracticeDisclosure } from "../portal/practice-visibility/disclosure";
import { useProgress } from "./services";
import { useVerseReview } from "./own-verses";
import { PersonalStudyLink } from "./scoped-learning";
import { useChildLearning } from "./child-practice";
import { CHANT_RETURNS, CHANT_TRACKS, chantHref, chantReturnAvailable, chantReturnTitle, chantTrackHref, nextChantLesson } from "../../lib/learn/chant-course";
import styles from "./learn.module.css";
import { signInAddress } from "../../lib/site/return-address";
import { SiteBar } from "../site/site-bar";
import { COPY as SERVICE_COPY } from "../../lib/service-course/copy";
import { useIdentity } from "../site/identity-context";

export function LearnAppBar() {
  return <SiteBar />;
}

/** 1.9 N23: a signed-in student is one whose own workspace answers with their assignment (the student API refuses everyone else). */
const isStudent = async () => (await ownAssigned()) !== null;
const selectedStudent = async () => true;

/** The unit each path's "First phrase of your verse" row follows: the endings (the haftarah path opens with them inside its first unit). */
const ENDINGS_UNIT: Record<Melody, string> = { torah: "u1-the-two-endings", haftarah: "u5-haftarah-same-phrases-new-tune" };
function PathList({ melody, progress, next, after }: { melody: Melody; progress: Progress; next: Lesson | null; after?: ReactNode }) {
  const units = COURSE.units.filter(unit => unit.melody === melody);
  return <>{units.map(unit => <div key={unit.id}>
    {!(unit.lessons.length === 1 && COURSE.lessons.find(row => row.id === unit.lessons[0])?.title === unit.title) && <h4 className={styles.unitTitle}>{unit.title}</h4>}
    <ol className={styles.path}>{unit.lessons.map(id => {
      const lesson = COURSE.lessons.find(row => row.id === id)!, done = isDone(progress, id);
      const state = done ? "done" : next?.id === id ? "next" : "later";
      const dot = <span className={styles.dot} data-state={state} data-plain={lesson.family ? undefined : ""} style={done && lesson.family ? { "--phrase-color": familyColor(lesson.family) } as CSSProperties : undefined} aria-hidden="true">{done && icons.check}</span>;
      const status = <span className="sr-only">{done ? ", done" : state === "next" ? ", next" : ""}</span>;
      const mark = lesson.family ? <span className={styles.stepMark}><ContourMark family={lesson.family} melody={melody} /></span> : <span />;
      const title = lesson.title.replace(/ in the haftarah$/, "");
      // Every lesson is a link: the order is advice (as "Best after The two endings." is), and Next still names one lesson.
      return <li key={id} className={styles.step}><a className={styles.stepLink} data-state={state} href={`/learn/${id}`}>{dot}<span>{title}{status}</span>{mark}</a></li>;
    })}</ol>
    {unit.id === ENDINGS_UNIT[melody] && after}
  </div>)}</>;
}

/**
 * 1.9 N17: a signed-in student's first phrase, a path row like Quick ten after the endings. It opens the existing passage preparation
 * on the first verse of their own assigned reading, so it adds no lesson and no progress key. Signed-out visitors and everyone
 * without an assignment see "This week's first phrase" (T3 CUR-1, Daniel 2026-10-25), which opens this week's reading on its first part;
 * nothing shows while the account answer is pending, so a student never first sees the week's row.
 */
export function FirstPhraseRow({ own, melody }: { own: OwnReading; melody: Melody }) {
  if (own.status === "none") return <a className={styles.review} href={melody === "haftarah" ? "/learn/prepare?kind=haftarah" : "/learn/prepare"} data-first-phrase={melody} data-first-phrase-source="week"><span>This week's first phrase</span>{icons.arrow}</a>;
  const reading = own.status === "ready" ? own[melody] : null;
  if (!reading) return null;
  return <a className={styles.review} href={preparationHref(firstVerseOf(reading), melody)} data-first-phrase={melody}><span>First phrase of your verse</span>{icons.arrow}</a>;
}

/** Quick ten's row, once three families are heard in a melody; with both melodies open, each row names its path. */
export function QuickTenLinks({ progress }: { progress: Progress }) {
  const open = openPractice(progress);
  if (!open.length) return null;
  return <div>{open.map(practice => <a key={practice.id} className={styles.review} href={`/learn/practice/${practice.id}`} data-practice={practice.id}>
    <span>{DRAFTED.quickTen.homeRow}</span>{open.length > 1 && <span className={styles.practiceMelody}>{practice.melody === "torah" ? "Torah" : "Haftarah"}</span>}{icons.arrow}</a>)}</div>;
}

/** The course home: four cards (Chant Torah, Prepare a reading, Learn the service, Listen and look up), then the saved note. */
export function CourseHome() {
  const child = useChildLearning(), { progress: loaded, account, until } = useProgress();
  const identity = useIdentity();
  const progress = loaded ?? emptyProgress(), ready = loaded !== null;
  const next = recommendedLesson(progress), review = ready ? reviewSummary(progress, localDay(Date.now()), until) : null;
  const haftarahOpen = isUnlocked(progress, pathLessons("haftarah")[0]);
  // 1.9 N17: a student whose own reading is a haftarah sees that path first; the order of the two paths is otherwise unchanged.
  const own = useOwnReading(), mine = own.status === "ready" ? own : null, haftarahFirst = !!mine?.haftarah && !mine.torah;
  const priorityReading = mine?.[haftarahFirst ? "haftarah" : "torah"] ?? null;
  // The chant card resumes the student's own melody first: a haftarah student starts the haftarah track. Neither track is required first.
  const chantPrimary = haftarahFirst ? "haftarah" as const : "torah" as const, chantNext = nextChantLesson(progress, chantPrimary);
  const chantFirst = chantPrimary === "haftarah" ? "haftarah-sof-pasuk" : "torah-sof-pasuk";
  const returnsReady = ready ? CHANT_RETURNS.filter(id => chantReturnAvailable(progress, Date.now(), id)) : [];
  // 1.9 N19: opening Learn brings the student's Got it and Solid verses into their own verse cards.
  useVerseReview(!!mine);
  const paths = (["torah", "haftarah"] as const).map(melody => melody === "torah"
    ? <section key="torah" aria-labelledby="path-torah"><div className={styles.pathHead}><h3 id="path-torah">Torah</h3></div><PathList melody="torah" progress={progress} next={next} after={<FirstPhraseRow own={own} melody="torah" />} /></section>
    : <section key="haftarah" aria-labelledby="path-haftarah"><div className={styles.pathHead}><h3 id="path-haftarah">Haftarah</h3>{!haftarahOpen && <span className={styles.pathNote} data-testid="path-note">Best after The two endings.</span>}</div>
      <PathList melody="haftarah" progress={progress} next={next} after={<FirstPhraseRow own={own} melody="haftarah" />} /></section>);
  if (haftarahFirst) paths.reverse();
  // Review item 16 (Daniel 2026-12-20): four equal cards, each a place, with the long lists behind a labeled button inside their card.
  return <div className={`portal-shell ${styles.shell}`}>
    <a className="skip-link" href="#learn-main">Skip to the course</a>
    <LearnAppBar />
    <main id="learn-main" className={styles.main} aria-busy={!ready}>
      <div className={styles.learnHome}>
        <div>
          <h1 className={styles.title}>Learn to chant Torah</h1>
          <p className={styles.intro} data-testid="learn-intro">Begin with a real verse, or open a reading you are preparing.</p>
        </div>
        <div className={styles.homeCards}>
          <section className={styles.homeCard} aria-labelledby="card-chant" data-card="chant">
            <h2 id="card-chant" className={styles.cardTitle}>Chant Torah</h2>
            <div className={styles.chantNext} data-chant-next={(chantNext ?? lessonById(chantFirst)!).id}>
              <h3 id="chant-next" className={styles.nextTitle}>{chantNext ? chantNext.id === chantFirst ? chantPrimary === "haftarah" ? "Chant your first haftarah verse" : "Chant your first Torah verse" : chantNext.title : "Prepare a passage"}</h3>
              <div className={styles.nextAction}><a className="button-start" href={chantNext ? chantHref(chantNext) : "/learn/prepare"} aria-describedby="chant-next">{chantNext ? "Start" : "Prepare a passage"}</a><span className={styles.minutes}>{chantNext ? "a short practice" : "keep building your reading"}</span></div>
            </div>
            {returnsReady.map(id => <a key={id} className={styles.review} href={`/learn/chant?lesson=${id}`} data-chant-return={id}><span>{chantReturnTitle(id)}</span>{icons.arrow}</a>)}
            {review && <a className={styles.review} href="/learn/review"><span>{reviewLine(review)}</span>{icons.arrow}</a>}
            {ready && <QuickTenLinks progress={progress} />}
            {account.state === "synced" && !child && <PersonalStudyLink course="learn" eligible={isStudent} />}
            <div className={`${styles.chips} ${styles.trackLinks}`} data-chant-tracks>{CHANT_TRACKS.map(track => <a key={track.id} href={chantTrackHref(track.id)} data-chant-track={track.id}>{track.title}</a>)}</div>
            <details className={styles.more} data-more="lessons"><summary>All lessons{icons.arrow}</summary>{CHANT_TRACKS.map(track => <section key={track.id} aria-labelledby={`chant-list-${track.id}`}>
              <h3 id={`chant-list-${track.id}`} className={styles.chantTrackTitle}>{track.title}</h3>
              <ul className={styles.lessonList}>{track.lessons.map(id => { const lesson = lessonById(id)!; return <li key={id}><a href={chantHref(lesson)}>{lesson.title}</a></li>; })}</ul></section>)}</details>
          </section>
          <section className={styles.homeCard} aria-labelledby="card-prepare" data-card="prepare">
            <h2 id="card-prepare" className={styles.cardTitle}>Prepare a reading</h2>
            <p className={styles.cardLine}>Work through any passage verse by verse, Torah or haftarah.</p>
            {priorityReading && <a className={styles.review} href={preparationHref(firstVerseOf(priorityReading), priorityReading.kind)} data-assigned-passage><span>Prepare my {priorityReading.kind === "haftarah" ? "haftarah" : "Torah"} reading</span>{icons.arrow}</a>}
            {/* 1.9 N19: a student with their own reading runs through it, no audio and colours off. */}
            {mine && <a className={styles.review} href="/learn/run-through" data-run-through><span>Run-through</span>{icons.arrow}</a>}
            <div className={styles.chips}>
              {mine && !child && <a href="/mine/reading?part=reading" data-testid="learn-open-reading">Open my reading</a>}
              <a href="/learn/prepare">Prepare a passage</a><a href="/learn/prepare?kind=haftarah">Prepare a haftarah</a>{mine && <a href="/mine">My Readings</a>}
            </div>
          </section>
          {/* Student gaps A1 (Daniel, 2026-11-16): the service course, the blessings and prayers a student leads. */}
          <section className={styles.homeCard} aria-labelledby="card-service" data-card="service">
            <h2 id="card-service" className={styles.cardTitle}>{SERVICE_COPY.home.title}</h2>
            <p className={styles.cardLine}>The blessings and prayers of the Shabbat service, one at a time.</p>
            <a className={`button-hero-secondary ${styles.cardAction}`} href="/learn/service" data-service-course>Open the service course</a>
          </section>
          <section className={styles.homeCard} aria-labelledby="card-listen" data-card="listen">
            <h2 id="card-listen" className={styles.cardTitle}>Listen and look up</h2>
            <p className={styles.cardLine}>Look up a trope sign, or take the full trope course at your own pace.</p>
            <div className={styles.chips}>{identity.cantorRecordings && <a href="/recordings">Recordings</a>}<a href="/trope-chart">Trope chart</a><a href="/learn/about">About</a></div>
            <details className={styles.more} data-more="reference" data-next={next?.id}><summary>Trope reference course{icons.arrow}</summary><p className={styles.muted}>Use the full course, chart and practice activities whenever you want more detail.</p>{next && <p><a href={`/learn/${next.id}`}>Continue with {next.title}</a></p>}<div className={styles.paths}>{paths}</div></details>
          </section>
        </div>
        {/* 1.9 N23: what the tutor sees of Learn, told to the student; behind the same release gate as the tutor's lines. */}
        <LearnPracticeDisclosure signedIn={account.state === "synced"} isStudent={child ? selectedStudent : isStudent} />
        {!child && account.state !== "synced" && <p className={styles.saved} data-testid="learn-saved-note">Progress is saved on this device. <a href={signInAddress("/learn")}>Sign in</a> with Google or an email code to return to your lessons on another device.</p>}
      </div>
    </main>
  </div>;
}
