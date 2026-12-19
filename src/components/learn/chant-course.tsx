"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { lessonById } from "../../lib/learn/course";
import { completeLesson, emptyProgress } from "../../lib/learn/progress";
import { buildChantLesson, CHANT_SESSION_EXTRA_REFS, chantHref, chantLessonById, nextChantLesson } from "../../lib/learn/chant-course";
import { useCourseVerses } from "./course-data";
import { LoadFailure } from "./bits";
import { LearnServices, useProgress } from "./services";
import { ChantSession } from "./chant-session";
import styles from "./learn.module.css";
import { SiteBar } from "../site/site-bar";
import { usePracticeCompleted } from "../portal/offline/practice-completion";

const currentLesson = (requested: string | null, fallback: string | null) => chantLessonById(requested) ?? chantLessonById(fallback) ?? lessonById("torah-sof-pasuk")!;

/** The guided route owns loading and completion. ChantSession stays focused on the visible score and playback. */
export function ChantCourseScreen({ requested }: { requested: string | null }) {
  return <LearnServices><ChantCourseFlow requested={requested} /></LearnServices>;
}

function ChantCourseFlow({ requested }: { requested: string | null }) {
  const { progress: loaded } = useProgress();
  const [selected, setSelected] = useState<string | null>(() => chantLessonById(requested)?.id ?? null);
  useEffect(() => { if (selected === null && loaded !== null) setSelected(currentLesson(requested, nextChantLesson(loaded)?.id ?? null).id); }, [selected, loaded, requested]);
  const lesson = chantLessonById(selected);
  if (!lesson) return <ChantShell><p role="status">Choosing a short Torah phrase…</p></ChantShell>;
  return <ChantLessonFlow key={lesson.id} lesson={lesson} />;
}

function ChantLessonFlow({ lesson }: { lesson: NonNullable<ReturnType<typeof chantLessonById>> }) {
  const { progress: loaded, update, until } = useProgress(), progress = loaded ?? emptyProgress(), completeDay = usePracticeCompleted();
  const [retry, setRetry] = useState(0), [finished, setFinished] = useState(false);
  const data = useCourseVerses([lesson], retry, CHANT_SESSION_EXTRA_REFS.map(ref => ({ kind: "torah" as const, ref })));
  const session = useMemo(() => data.status === "ready" ? buildChantLesson(lesson, data.verses) : null, [data, lesson]);
  const finish = () => { update(value => completeLesson(value, lesson, Date.now(), until)); completeDay(); setFinished(true); };
  const next = nextChantLesson(completeLesson(progress, lesson, Date.now(), until));
  if (finished) return <ChantShell><section className={styles.next} data-testid="chant-finished" aria-labelledby="chant-finished-title">
    <h2 id="chant-finished-title">A verse practiced</h2>
    <p>You practiced words, a phrase and a complete verse. Return to a difficult word whenever you need it.</p>
    <div className={styles.nextAction}>{next ? <a className="button-start" href={chantHref(next)}>Continue with {next.title}</a> : <a className="button-start" href="/learn/prepare">Prepare a passage</a>}</div>
    <p><a href="/learn/prepare">Prepare a passage</a> or <a href="/learn">open the trope reference course</a>.</p>
  </section></ChantShell>;
  if (data.status === "loading") return <ChantShell><p role="status">Loading the Hebrew and its recording…</p></ChantShell>;
  if (data.status === "error") return <ChantShell><LoadFailure rateLimited={data.rateLimited} onRetry={() => setRetry(value => value + 1)} /></ChantShell>;
  if (!session) return <ChantShell><section className={styles.next} aria-labelledby="chant-unavailable-title"><h2 id="chant-unavailable-title">This practice is not ready</h2><p>The word-timed recording for this example is unavailable. You can prepare a passage or use the trope reference course.</p><p><a href="/learn/prepare">Prepare a passage</a> · <a href={`/learn/${lesson.id}`}>Open {lesson.title}</a></p></section></ChantShell>;
  return <ChantShell lesson={lesson.title}><ChantSession session={session} onFinish={finish} /></ChantShell>;
}

function ChantShell({ children, lesson }: { children: ReactNode; lesson?: string }) {
  return <div className={`portal-shell ${styles.shell}`}><a className="skip-link" href="#chant-main">Skip to chanting</a><SiteBar />
    <main id="chant-main" className={styles.main} data-testid="chant-main"><div className={styles.homeLead}><p className={styles.nextLabel}>Learn to chant Torah</p><h1>{lesson ?? "Learn to chant Torah"}</h1>{children}</div></main>
  </div>;
}
