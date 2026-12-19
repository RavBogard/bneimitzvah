"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { lessonById } from "../../lib/learn/course";
import { completeLesson, emptyProgress, type Progress } from "../../lib/learn/progress";
import { buildChantLesson, buildChantReturn, CHANT_EXTRA_REFS, CHANT_SESSION_EXTRA_REFS, chantHref, chantLessonById, chantReturnAvailable, nextChantLesson } from "../../lib/learn/chant-course";
import { useCourseVerses } from "./course-data";
import { LoadFailure } from "./bits";
import { LearnServices, useProgress } from "./services";
import { ChantSession } from "./chant-session";
import styles from "./learn.module.css";
import { SiteBar } from "../site/site-bar";
import { usePracticeCompleted } from "../portal/offline/practice-completion";

const currentLesson = (requested: string | null, fallback: string | null) => chantLessonById(requested) ?? chantLessonById(fallback) ?? lessonById("torah-sof-pasuk")!;
const selectedChantRoute = (requested: string | null, progress: Progress, now: number) =>
  requested === "return" && chantReturnAvailable(progress, now) ? "return" : currentLesson(requested, nextChantLesson(progress)?.id ?? null).id;

/** The guided route owns loading and completion. ChantSession stays focused on the visible score and playback. */
export function ChantCourseScreen() {
  const requested = useSearchParams().get("lesson");
  return <LearnServices><ChantCourseFlow key={requested ?? "resume"} requested={requested} /></LearnServices>;
}

function ChantCourseFlow({ requested }: { requested: string | null }) {
  const { progress: loaded } = useProgress();
  // The held-out ending is only a return practice after the learner has had time away.
  // Do not load it merely because somebody typed its route before progress is available.
  const [selected, setSelected] = useState<string | null>(() => chantLessonById(requested)?.id ?? null);
  useEffect(() => {
    if (loaded === null || selected !== null) return;
    setSelected(selectedChantRoute(requested, loaded, Date.now()));
  }, [selected, loaded, requested]);
  const isReturn = selected === "return", lesson = chantLessonById(selected);
  if (!lesson && !isReturn) return <ChantShell><p role="status">Choosing a short Torah phrase…</p></ChantShell>;
  return <ChantLessonFlow key={selected} lesson={lesson} returning={isReturn} />;
}

function ChantLessonFlow({ lesson, returning }: { lesson: NonNullable<ReturnType<typeof chantLessonById>> | null; returning: boolean }) {
  const { progress: loaded, update, until } = useProgress(), progress = loaded ?? emptyProgress(), completeDay = usePracticeCompleted();
  const [retry, setRetry] = useState(0), [finished, setFinished] = useState(false);
  const source = lesson ?? lessonById("torah-sof-pasuk")!;
  const data = useCourseVerses([source], retry, (returning ? CHANT_EXTRA_REFS : CHANT_SESSION_EXTRA_REFS).map(ref => ({ kind: "torah" as const, ref })));
  const session = useMemo(() => data.status === "ready" ? returning ? buildChantReturn(data.verses) : buildChantLesson(source, data.verses) : null, [data, source, returning]);
  const finish = () => { if (!returning) update(value => completeLesson(value, source, Date.now(), until)); completeDay(); setFinished(true); };
  const next = returning ? null : nextChantLesson(completeLesson(progress, source, Date.now(), until));
  if (finished) return <ChantShell><section className={styles.next} data-testid="chant-finished" aria-labelledby="chant-finished-title">
    <h2 id="chant-finished-title">A phrase practiced</h2>
    <p>You practiced a phrase. Return to a difficult word whenever you need it.</p>
    <div className={styles.nextAction}>{next ? <a className="button-start" href={chantHref(next)}>Continue with {next.title}</a> : <a className="button-start" href="/learn/prepare">Prepare a passage</a>}</div>
    {next ? <p><a href="/learn/prepare">Prepare a passage</a> or <a href="/learn">open the trope reference course</a>.</p> : <p><a href="/learn">Open the trope reference course</a>.</p>}
  </section></ChantShell>;
  if (data.status === "loading") return <ChantShell><p role="status">Loading the Hebrew and its recording…</p></ChantShell>;
  if (data.status === "error") return <ChantShell><LoadFailure rateLimited={data.rateLimited} onRetry={() => setRetry(value => value + 1)} /></ChantShell>;
  if (!session) return <ChantShell><section className={styles.next} aria-labelledby="chant-unavailable-title"><h2 id="chant-unavailable-title">This practice is not ready</h2><p>The word-timed recording for this example is unavailable. You can prepare a passage or use the trope reference course.</p><p><a href="/learn/prepare">Prepare a passage</a> · {!returning && <a href={`/learn/${source.id}`}>Open {source.title}</a>}</p></section></ChantShell>;
  return <ChantShell lesson={session.title}><ChantSession session={session} onFinish={finish} /></ChantShell>;
}

function ChantShell({ children, lesson }: { children: ReactNode; lesson?: string }) {
  return <div className={`portal-shell ${styles.shell}`}><a className="skip-link" href="#chant-main">Skip to chanting</a><SiteBar />
    <main id="chant-main" className={styles.main} data-testid="chant-main"><div className={styles.homeLead}><h1>{lesson ?? "Learn to chant Torah"}</h1>{children}</div></main>
  </div>;
}
