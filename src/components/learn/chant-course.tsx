"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { lessonById, referenceLessonById } from "../../lib/learn/course";
import { completeLesson, emptyProgress, isDone, type Progress } from "../../lib/learn/progress";
import { buildChantLesson, buildChantReturn, CHANT_SIGN_NAMES, CHANT_TRACKS, chantHref, chantLessonById, chantReturnAvailable, chantReturnVerses, chantSessionVerses, chantTrack, chantTrackOf,
  isChantReturn, isChantTrack, nextChantLesson, type ChantReturnId, type ChantTrackId } from "../../lib/learn/chant-course";
import { useCourseVerses } from "./course-data";
import { icons, LoadFailure } from "./bits";
import { LearnServices, useProgress } from "./services";
import { ChantSession } from "./chant-session";
import styles from "./learn.module.css";
import { SiteBar } from "../site/site-bar";
import { usePracticeCompleted } from "../portal/offline/practice-completion";

const firstOf = (track: ChantTrackId) => lessonById(chantTrack(track).lessons[0])!;
const currentLesson = (requested: string | null, fallback: string | null, track: ChantTrackId) => chantLessonById(requested) ?? chantLessonById(fallback) ?? firstOf(track);
const selectedChantRoute = (requested: string | null, track: ChantTrackId, progress: Progress, now: number): string =>
  isChantReturn(requested) && chantReturnAvailable(progress, now, requested) ? requested : currentLesson(requested, nextChantLesson(progress, track)?.id ?? null, track).id;

/** The guided route owns loading and completion. ChantSession stays focused on the visible score and playback. */
export function ChantCourseScreen() {
  const params = useSearchParams(), requested = params.get("lesson"), track = params.get("track");
  const chosen: ChantTrackId = isChantTrack(track) ? track : "torah";
  return <LearnServices><ChantCourseFlow key={`${requested ?? "resume"}:${chosen}`} requested={requested} track={chosen} /></LearnServices>;
}

function ChantCourseFlow({ requested, track }: { requested: string | null; track: ChantTrackId }) {
  const { progress: loaded } = useProgress();
  // The held-out ending is only a return practice after the learner has had time away.
  // Do not load it merely because somebody typed its route before progress is available.
  const [selected, setSelected] = useState<string | null>(() => chantLessonById(requested)?.id ?? null);
  useEffect(() => {
    if (loaded === null || selected !== null) return;
    setSelected(selectedChantRoute(requested, track, loaded, Date.now()));
  }, [selected, loaded, requested, track]);
  const returning = isChantReturn(selected) ? selected : null, lesson = chantLessonById(selected);
  if (!lesson && !returning) return <ChantShell><p role="status">{track === "haftarah" ? "Choosing a short haftarah phrase…" : "Choosing a short Torah phrase…"}</p></ChantShell>;
  return <ChantLessonFlow key={selected} lesson={lesson} returning={returning} />;
}

function ChantLessonFlow({ lesson, returning }: { lesson: NonNullable<ReturnType<typeof chantLessonById>> | null; returning: ChantReturnId | null }) {
  const { progress: loaded, update, until } = useProgress(), progress = loaded ?? emptyProgress(), completeDay = usePracticeCompleted();
  const [retry, setRetry] = useState(0), [finished, setFinished] = useState(false);
  const source = lesson ?? lessonById(returning === "return-haftarah" ? "haftarah-sof-pasuk" : "torah-sof-pasuk")!;
  const track = chantTrackOf(source.id) ?? "torah";
  const data = useCourseVerses([source], retry, returning ? chantReturnVerses(returning) : chantSessionVerses(source));
  const session = useMemo(() => data.status === "ready" ? returning ? buildChantReturn(data.verses, returning) : buildChantLesson(source, data.verses) : null, [data, source, returning]);
  const finish = () => { if (!returning) update(value => completeLesson(value, source, Date.now(), until)); completeDay(); setFinished(true); };
  const next = returning ? null : nextChantLesson(completeLesson(progress, source, Date.now(), until), track);
  // A lesson outside the reference course (a rare sign, an ending) has no page of its own; the trope chart is its reference.
  const reference = referenceLessonById(source.id) ? { href: `/learn/${source.id}`, label: `Open ${source.title}` } : { href: "/trope-chart", label: "Open the trope chart" };
  if (finished) return <ChantShell current={source.id}><section className={styles.next} data-testid="chant-finished" aria-labelledby="chant-finished-title">
    <h2 id="chant-finished-title">A phrase practiced</h2>
    <p>You practiced a phrase. Return to a difficult word whenever you need it.</p>
    <div className={styles.nextAction}>{next ? <a className="button-start" href={chantHref(next)}>Continue with {next.title}</a> : <a className="button-start" href="/learn/prepare">Prepare a passage</a>}</div>
    {next ? <p><a href="/learn/prepare">Prepare a passage</a> or <a href="/learn">open the trope reference course</a>.</p> : <p><a href="/learn">Open the trope reference course</a>.</p>}
  </section></ChantShell>;
  if (data.status === "loading") return <ChantShell current={source.id}><p role="status">Loading the Hebrew and its recording…</p></ChantShell>;
  if (data.status === "error") return <ChantShell current={source.id}><LoadFailure rateLimited={data.rateLimited} onRetry={() => setRetry(value => value + 1)} /></ChantShell>;
  if (!session) return <ChantShell current={source.id}><section className={styles.next} aria-labelledby="chant-unavailable-title"><h2 id="chant-unavailable-title">This practice is not ready</h2><p>The word-timed recording for this example is unavailable. You can prepare a passage or use the trope reference course.</p><p><a href="/learn/prepare">Prepare a passage</a> · {!returning && <a href={reference.href}>{reference.label}</a>}</p></section></ChantShell>;
  return <ChantShell lesson={session.title} sign={returning ? undefined : CHANT_SIGN_NAMES[source.id]} current={source.id}><ChantSession session={session} onFinish={finish} /></ChantShell>;
}

function ChantShell({ children, lesson, sign, current }: { children: ReactNode; lesson?: string; sign?: string; current?: string }) {
  return <div className={`portal-shell ${styles.shell}`}><a className="skip-link" href="#chant-main">Skip to chanting</a><SiteBar />
    <main id="chant-main" className={styles.main} data-testid="chant-main"><div className={styles.homeLead}><h1>{lesson ?? "Learn to chant Torah"}</h1>
      {sign && <p className={styles.signName} lang="he" dir="rtl" data-testid="chant-sign-name">{sign}</p>}
      {children}<ChantTracks current={current} /></div></main>
  </div>;
}

/** The chant path's own navigation: the four tracks and their lessons. A learner picks Torah or haftarah; neither is required first. */
function ChantTracks({ current }: { current?: string }) {
  const { progress } = useProgress();
  return <nav className={styles.chantTracks} aria-label="Chant lessons" data-testid="chant-tracks">
    <details className={styles.more} data-more="chant-lessons"><summary>All chant lessons{icons.arrow}</summary>
      {CHANT_TRACKS.map(track => <section key={track.id} aria-labelledby={`chant-track-${track.id}`} data-chant-track={track.id}>
        <h2 id={`chant-track-${track.id}`} className={styles.chantTrackTitle}>{track.title}</h2>
        {track.id === "haftarah" && <p className={styles.muted}>This goes faster after the Torah track.</p>}
        <ul className={styles.lessonList}>{track.lessons.map(id => <li key={id}><a href={chantHref(id)} aria-current={id === current ? "page" : undefined} data-done={progress && isDone(progress, id) ? "" : undefined}>{lessonById(id)!.title}</a></li>)}</ul>
      </section>)}
    </details>
  </nav>;
}
