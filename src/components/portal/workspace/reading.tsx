"use client";
import { usePracticeCompleted } from "../offline/practice-completion";

import styles from "./reading-practice.module.css";
import { PronounsEditor } from "../profile/pronouns";
import { AssignedPracticeOffline } from "../offline/assigned-practice";
import { useIdentity } from "../../site/identity-context";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { type Assigned, type Reading, type ReadingMode, type Student } from "./api";
import { PrepareVerseLink, StudentFootLinks, useUpCloseAddress } from "./student-reading-links";
import { statusOf, useWorkspace, useWorkspaceModal, WorkspaceLink } from "./provider";
import { printAddress, refFromVerses } from "../../../lib/print/print-address";
import type { DeparturePurpose } from "./departure-guards";
import { icons } from "./study/lift";
import { ReadingEditor } from "./reading-editor";
import { TutorSpoken } from "./study/tutor-spoken";
import { AssignedStudyText, type StudyReload } from "./study/view";
import { ProposedTorahText } from "./study/exploration-view";
import { createReadingAudioCoordinator } from "./study/reading-audio-coordinator";
import type { StudyKind } from "./study/api";
import { WorkCoordinator } from "./work/coordinator";
import { VerseTools } from "./work/verse-tools";
import { DepartureReview } from "./work/departure-review";
import { ServiceLearningPanel, type ServiceReload } from "./service-learning/panel";
import { ReadingToolbar } from "./reading-toolbar";
import { PracticeSheet } from "./study/practice-sheet";
import { ReadingPrefsScope } from "./reading-prefs";
import { LENS_STORAGE, StudyLensScope } from "./study-lens";
import { VersePanelScope } from "./study/verse-panel";
import { LensOnly } from "./lens-switch";
import { ProgressStore } from "./progress/store";
import { GuideStore } from "./study/guide-store";
import { GuideCard, GuideVerseNotes } from "./study/guide-card";
import { AboutCard } from "./study/about-card";
import { GuideStatusLine } from "./study/guide-status";
import type { StudyVerse } from "./study/api";
import { isGotIt, LiftProgress, useProgressSummary, VerseMark } from "./progress/marks";
import { BeforeNext, LessonLog, lessonDay, type LessonReload } from "./lessons/panel";
import { AliyotBlock, LessonSince, StaffNextSteps } from "./staff/lesson-prep";
import { CHIP_TEXT } from "./staff/model";
import { ChildPracticeDisclosure } from "../practice-visibility/disclosure";
import { PracticeCalendar } from "./practice-calendar/store";
import { PracticeDays, StaffPracticeDays } from "./practice-calendar/view";
import { useCongregation } from "./settings/links";
import type { ServiceSettings } from "./settings/api";
import { ParentStudySummary, ParentSummaryStore } from "./parent-summary";
import type { PracticeDates } from "./practice-calendar/api";
import { serviceSlotName, serviceSlotTime } from "./service-slot";
import { StaffStudentLines } from "./staff/student-lines";
import { StudentSetupChecklist } from "./staff/student-setup";
import { ChildDevices } from "../device/devices";
import { STUDENT_SETUP_ID } from "./staff/student-setup-address";
import { NeedsWork } from "./staff/needs-work";
import { TutorPracticeDays, TutorPracticeScope } from "./staff/practice";
import { LiftNote } from "./staff/lift-note";
import { MANAGE_STRINGS, ManageSheet } from "./staff/manage-sheet";
import { ReaderTitle, type Pill } from "../public-reading/reader-title";
import { ReadingFoot } from "../public-reading/reading-foot";
import { readingChapters } from "./study/reading-place-model";
import { Chip, Sheet } from "../../ui";
import { learnerTitle, titleName, titlePillKeys, titleReading } from "./reading-title";
import { HUB_STRINGS, HubCard, HubCards, HubHeader, HubLinks, PartBar, PartLink, useHubPart, type HubPart } from "./student-hub";
import hubStyles from "./student-hub.module.css";
import { AssignedReadingTabs, type PublicPassage } from "./assigned-tabs";
import { HonorsSheet } from "./honors/sheet";
import { bookletHref } from "../print/booklet-href";
import { calendarMarks, NEXT_STEP, parashahName, PRACTICE_DAYS_CAPTION } from "./today/model";
import { dayOrdinal } from "./practice-calendar/api";
import { setupDetailsHref } from "./staff/student-setup-address";

const dayMs = 86_400_000;
/** "Sat, Jan 2, 2027" and whole days until it, computed on the calendar date only. */
export function ceremonyCountdown(date: string, now = new Date()) {
  const [year, month, day] = date.split("-").map(Number), ceremony = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()), days = Math.round((ceremony - today) / dayMs);
  const label = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(ceremony);
  return { label, days, phrase: days > 1 ? `${days} days to go` : days === 1 ? "Tomorrow" : days === 0 ? "Today" : null };
}
/** How near a date has to be before the tutor's views lead with it as a chip (tutor walk 2026-10-28, finding 2). */
export const NEXT_DATE_CHIP_DAYS = 14;
/**
 * The student's next date, rehearsal or Beit Mitzvah, whichever comes first from today (a rehearsal first on the same day), with its
 * chip ("Rehearsal tomorrow", "Beit Mitzvah in 9 days") when it is two weeks away or less; null when every date has passed.
 */
export function nextDate(student: Pick<Student, "ceremonyDate" | "rehearsal1" | "rehearsal2">, now = new Date()) {
  const dates = [...[student.rehearsal1, student.rehearsal2].filter((value): value is string => !!value).map(date => ({ kind: "rehearsal" as const, date })), { kind: "ceremony" as const, date: student.ceremonyDate }]
    .map(row => ({ ...row, ...ceremonyCountdown(row.date, now) })).filter(row => row.days >= 0).sort((a, b) => a.days - b.days || (a.kind === "rehearsal" ? -1 : 1));
  const first = dates[0];
  if (!first) return null;
  const name = first.kind === "rehearsal" ? "Rehearsal" : "Beit Mitzvah";
  const chip = first.days > NEXT_DATE_CHIP_DAYS ? null : first.days === 0 ? `${name} today` : first.days === 1 ? `${name} tomorrow` : `${name} in ${first.days} days`;
  return { kind: first.kind, date: first.date, label: first.label, days: first.days, chip };
}
function controlInView(node?: HTMLElement | null): boolean {
  if (!node?.isConnected || node.closest("[hidden], [inert]")) return false;
  const box = node.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth;
}
/** The next date as the lesson card says it: the chip within two weeks, else the kind, the date and the days to go. */
function NextDateLine({ student }: { student: Pick<Student, "ceremonyDate" | "rehearsal1" | "rehearsal2"> }) {
  const next = nextDate(student);
  if (!next) return null;
  const phrase = ceremonyCountdown(next.date).phrase;
  return <p className="lesson-prep-next" data-testid="lesson-next-date" data-next-kind={next.kind}>
    {next.chip ? <><Chip tone="attention">{next.chip}</Chip> <time dateTime={next.date}>{next.label}</time></>
      : <>{next.kind === "rehearsal" ? "Rehearsal" : "Beit Mitzvah"} · <time dateTime={next.date}>{next.label}</time>{phrase && ` · ${phrase}`}</>}
  </p>;
}
/**
 * The lesson card (tutor walk 2026-10-28, finding 4 and the whole-screen rethink): what a tutor needs before and after a lesson, at the top
 * of the rail beside the text (or under the title on a narrower screen): the next date, Needs work, the last "Before next time" and Add
 * lesson note. On the wide rail the Lessons list follows right under it, with its own Add lesson note, so the card has none there.
 */
// Project review 2026-11-16: "Since your last lesson" (the last note's date, days practiced since, the tutor's own newly marked verses and the
// note's "Before next time") replaces "Last time" at the top, and the Aliyot block follows Needs work.
function LessonCard({ baseline, latest, ready, addButton, onAdd, calendar, onMarked }: { baseline: Assigned; latest: { lessonDate: string; beforeNext: string | null } | null; ready: boolean; addButton: boolean;
  onAdd(origin: HTMLElement): void; calendar: PracticeCalendar; onMarked(): void }) {
  const mode = baseline.mode === "admin" ? "admin" : "tutor";
  return <section className="lesson-prep" aria-labelledby="lesson-prep-heading" data-testid="lesson-prep">
    <h2 id="lesson-prep-heading">Lesson</h2>
    <NextDateLine student={baseline.student} />
    <LessonSince mode={mode} lesson={latest} calendar={calendar} />
    <NeedsWork baseline={baseline} level={3} />
    <AliyotBlock baseline={baseline} onMarked={onMarked} />
    {addButton && <button type="button" className="button-primary lesson-prep-add" data-testid="lesson-prep-add" disabled={!ready} onClick={event => onAdd(event.currentTarget)}>Add lesson note</button>}
  </section>;
}
/** The saved rehearsals in order, labelled like the ceremony date. Nothing when none is set. */
export function RehearsalDates({ student }: { student: Pick<Student, "rehearsal1" | "rehearsal2"> }) {
  const dates = [student.rehearsal1, student.rehearsal2].filter((value): value is string => !!value);
  if (!dates.length) return null;
  return <p className="hero-rehearsals" data-testid="hero-rehearsals">{dates.length === 1 ? "Rehearsal" : "Rehearsals"}: {dates.map((value, index) => <span key={index}>{index > 0 && " and "}<time dateTime={value}>{ceremonyCountdown(value).label}</time></span>)}</p>;
}
/**
 * The confirmed service, named as the honors sheet names it: the congregation's name for it when set.
 * It sits on the name line, which has room on a phone, so the date line never wraps; the start time
 * shows beside it on wider screens only, so the phone header keeps its height. Nothing when the slot is unknown.
 */
export function ServiceSlotName({ student, services }: { student: Pick<Student, "serviceSlot">; services?: ServiceSettings }) {
  const name = serviceSlotName(student.serviceSlot, services), time = serviceSlotTime(student.serviceSlot, services);
  return name ? <span className="hero-slot">{name}{time && <span className="hero-slot-time">{" "}·{" "}{time}</span>}</span> : null;
}
const displayRange = (ranges: string[]) => ranges.join("; ").replace(/(\d)-(\d)/g, "$1\u2013$2");

/** A parent's practice note: two lines at a narrow phone, with Read all to open the rest (re-walk 2026-10-28); full length everywhere else. */
function ClampedAsk({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return <div className={`practice-ask${open ? "" : " practice-ask-clamped"}`} data-testid="practice-ask"><BeforeNext text={text} own={false} />
    <button type="button" className="button-text practice-ask-toggle" data-testid="practice-ask-toggle" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? "Show less" : "Read all"}</button></div>;
}
export function AssignedReadingSummaries({ readings, selectedKind, marked }: { readings: readonly Reading[]; selectedKind: StudyKind; marked?: string | null }) {
  return <div className="hero-reading-summaries" role="group" aria-label="Assigned readings">{readings.map(row => <div key={row.id} className="hero-reading-summary" data-reading-kind={row.kind} data-verse-count={row.verses.length} aria-current={row.kind === selectedKind ? "true" : undefined}>
    <h3>{row.kind === "torah" ? "Torah" : "Haftarah"} <bdi dir="ltr">{displayRange(row.ranges)}</bdi></h3>
    <p>{row.verses.length} {row.verses.length === 1 ? "verse" : "verses"}{row.kind === selectedKind && <> <span className="reading-summary-current">Current reading</span>{marked && <span className="hero-marked"> · {marked}</span>}</>}</p>
  </div>)}</div>;
}

function AssignmentContext({ row, current = false, staff }: { row: Reading; current?: boolean; staff: boolean }) {
  return <article className={`confirmed-reading${current ? " reading-current-assignment" : ""}`}>
    <h3>{row.kind === "torah" ? "Torah" : "Haftarah"}</h3>
    <p className="reading-reference">{row.ranges.join("; ")}</p>
    <p className={row.needsReview ? "reading-review status-chip status-chip-attention" : "field-help status-chip"} data-testid="reading-assignment-chip" data-needs-review={String(row.needsReview)} data-revision={row.revision}>{row.needsReview ? staff ? CHIP_TEXT["reading-review"] : "Needs review with your tutor or rabbi" : "Confirmed assignment"}</p>
    <details><summary>Assigned verse references ({row.verses.length})</summary><ol className="verse-references">{row.verses.map((verse, index) => <li key={`${index}:${verse}`}>{verse}</li>)}</ol>
      <p className="field-help">Calendar source: {row.source.attribution ? <a href={row.source.attribution.url} target="_blank" rel="noopener noreferrer">{row.source.attribution.name}</a> : "not recorded"}. {row.source.status === "unavailable" ? "The calendar couldn’t be checked when this reading was confirmed." : row.source.status === "unknown" ? "Whether the calendar was checked isn’t recorded." : "The calendar was checked when this reading was confirmed."}</p>
      {row.confirmationDate && <p className="field-help">Beit Mitzvah date at confirmation: {row.confirmationDate}</p>}
    </details>
  </article>;
}

/** The anchors the foot, the pinned card and the old tab addresses name: Service parts and Lessons follow the text on one page (Readings for everyone E2). */
export const SECTION_IDS = Object.freeze({ service: "service-parts", lessons: "lessons", tutorLesson: "tutor-lesson-and-practice" });
const sectionIds: readonly string[] = [...Object.values(SECTION_IDS), STUDENT_SETUP_ID];
/** The sentence that says listening is not released yet: under the reading for staff and parents, and on a student's disabled Listen. */
const LISTENING_OFF = "Listening isn’t available yet. You can still read, use word tools, and practice.";
/** The parent's page has no Up close (practice is its own mode), so its line names only what the page offers (finding 15). */
const LISTENING_OFF_PARENT = "Listening isn’t available yet. You can read and use word tools.";

/**
 * honors: the Honors part's own entry, from the page's list (a parent's honors row, 1.9 N13; an adult student's own); nothing for other modes.
 * serviceNote: a line the Service part ends with (a child student's note on family honors).
 * firstName: the child's first name from the parent's list, for the parent's words before the reading has loaded (or when it fails to).
 *
 * The student, parent, tutor and admin pages are one short hub with a part for each section (signed-in homes, 2026-12-19). Every part stays mounted
 * whichever is shown, so the loads, access checks and unsent work below are exactly the one long page's: the address's `part` only chooses what is drawn.
 */
export function ReadingPanel({ mode, studentId, onStudentReload, honors, serviceNote, firstName }: { mode: ReadingMode; studentId: string; onStudentReload?(student: Student): void; honors?: ReactNode; serviceNote?: ReactNode; firstName?: string }) {
  const { read, readWork, readProgress, readGuide, readPracticeCalendar, summary, epoch, busy, selectChild, registerReload, registerWork, registerDeparture, guardDeparture, serviceAuthorityFailed, refresh: refreshSession } = useWorkspace();
  const identity = useIdentity();
  const completeDay = usePracticeCompleted({ mode, studentId });
  const key = `${mode}:${studentId}:${epoch}`;
  const parentScope = JSON.stringify([summary.sessionBinding, epoch, mode, studentId]);
  const serviceId = useId();
  const audioRef = useRef<ReturnType<typeof createReadingAudioCoordinator> | null>(null);
  if (!audioRef.current) audioRef.current = createReadingAudioCoordinator();
  const audio = audioRef.current;
  // StrictMode reuses this scope after effect cleanup: stop, never permanently close it.
  useLayoutEffect(() => { const unregister = registerWork({ pause: audio.stopAll, clear: audio.stopAll, settle: async () => {}, hasUnsaved: () => false, reveal() {} });
    return () => { unregister(); audio.stopAll(); }; }, [audio, registerWork, key]);
  useEffect(() => { const background = () => { if (document.visibilityState !== "visible") audio.stopAll(); }, leave = () => audio.stopAll();
    document.addEventListener("visibilitychange", background); window.addEventListener("pagehide", leave);
    return () => { audio.stopAll(); document.removeEventListener("visibilitychange", background); window.removeEventListener("pagehide", leave); };
  }, [audio]);
  const [result, setResult] = useState<{ key: string; value?: Assigned; error?: number; loading?: boolean }>({ key: "" }), [retry, setRetry] = useState(0);
  const [selectedKind, setSelectedKind] = useState<StudyKind>("torah");
  const abort = useRef<AbortController | null>(null), sequence = useRef(0);
  const study = useRef<StudyReload | null>(null);
  const service = useRef<ServiceReload | null>(null);
  const registerService = useCallback((value: ServiceReload) => { service.current = value; return () => { if (service.current === value) service.current = null; }; }, []);
  const lessons = useRef<LessonReload | null>(null);
  const registerLessons = useCallback((value: LessonReload) => { lessons.current = value; return () => { if (lessons.current === value) lessons.current = null; }; }, []);
  const registerStudy = useCallback((value: StudyReload) => { study.current = value; return () => { if (study.current === value) study.current = null; }; }, []);
  /**
   * A refusal (401/403/404) of any read or write of this student's reading ends the whole student view, not just the text: the
   * service parts, lessons and honors on this page are the same student's, so the central handler unmounts them all at once.
   * A child-practice refusal instead ends the sitting (workspace-reads.ts `practiceRefused`).
   */
  const viewRefused = useCallback((status: number) => { if ([401, 403, 404].includes(status) && mode !== "child-practice") serviceAuthorityFailed(status); }, [mode, serviceAuthorityFailed]);
  const studyDenied = useCallback((status: number) => { audio.stopAll(); setResult({ key, error: status }); viewRefused(status); }, [audio, key, viewRefused]);
  const environment = useRef({ read, readWork, readProgress, readGuide, readPracticeCalendar, mode, studentId, studyDenied, reload: () => undefined as unknown }); environment.current = { read, readWork, readProgress, readGuide, readPracticeCalendar, mode, studentId, studyDenied, reload: () => load().catch(() => undefined) };
  const workRef = useRef<WorkCoordinator | null>(null);
  if (!workRef.current) workRef.current = new WorkCoordinator((...args) => environment.current.readWork(...args), signal => environment.current.read(environment.current.mode, environment.current.studentId, signal), status => environment.current.studyDenied(status));
  const work = workRef.current;
  const progressRef = useRef<ProgressStore | null>(null);
  if (!progressRef.current) progressRef.current = new ProgressStore((...args) => environment.current.readProgress(...args), () => environment.current.reload(), status => { work.clear(); progressRef.current?.configure(null); environment.current.studyDenied(status); });
  const progress = progressRef.current;
  // The study guide for the shown reading; ticks are the learner's own. Parents and staff only read it.
  const guideRef = useRef<GuideStore | null>(null);
  if (!guideRef.current) guideRef.current = new GuideStore((baseline, kind, operation, signal) => environment.current.readGuide(baseline, kind, operation, signal), status => { guideRef.current?.configure(null); environment.current.studyDenied(status); });
  const guide = guideRef.current;
  const verseLookup = useRef<((ref: string) => StudyVerse | null) | null>(null);
  // Dates practiced, for the student and an explicitly selected child practice only. It forgets everything whenever the page is hidden or reloads.
  const calendarRef = useRef<PracticeCalendar | null>(null);
  if (!calendarRef.current) calendarRef.current = new PracticeCalendar((...args) => environment.current.readPracticeCalendar(...args), () => environment.current.reload());
  const calendar = calendarRef.current;
  const parentEnvironment = useRef({ scope: parentScope, readPracticeCalendar, denied: (status: number) => { studyDenied(status); serviceAuthorityFailed(status); } }); parentEnvironment.current = { scope: parentScope, readPracticeCalendar, denied: (status: number) => { studyDenied(status); serviceAuthorityFailed(status); } };
  const parentRef = useRef<ParentSummaryStore | null>(null);
  if (!parentRef.current) parentRef.current = new ParentSummaryStore((...args) => parentEnvironment.current.readPracticeCalendar(...args) as Promise<PracticeDates>, scope => parentEnvironment.current.scope === scope, status => parentEnvironment.current.denied(status));
  const parentSummary = parentRef.current;
  useLayoutEffect(() => { if (mode !== "parent") return; const unregister = registerWork({ pause: parentSummary.pause, clear: parentSummary.clear, settle: async () => {}, hasUnsaved: () => false, reveal() {} });
    return () => { unregister(); parentSummary.clear(); }; }, [mode, key, parentSummary, registerWork]);
  useLayoutEffect(() => { const unregister = registerWork({ pause: () => calendar.clear(), clear: () => calendar.configure(null), settle: async () => {}, hasUnsaved: () => false, reveal: () => {} }); return () => { unregister(); calendar.configure(null); }; }, [registerWork, calendar, key]);
  useSyncExternalStore(work.subscribe, work.snapshot, work.snapshot);
  const needsUnload = work.hasUnsaved();
  useLayoutEffect(() => { const unregister = registerWork(work), unregisterDeparture = registerDeparture(work.guard); return () => { unregister(); unregisterDeparture(); work.clear(); }; }, [registerWork, registerDeparture, work, key]);
  useEffect(() => {
    if (!needsUnload) return;
    const unload = (event: BeforeUnloadEvent) => { if (work.hasUnsaved()) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", unload); return () => window.removeEventListener("beforeunload", unload);
  }, [work, needsUnload]);
  const load = useCallback(async () => {
    abort.current?.abort(); const request = new AbortController(), turn = ++sequence.current; abort.current = request;
    audio.stopAll(); work.pause(); study.current?.clear(); service.current?.clear(); lessons.current?.clear(); calendar.clear(); parentSummary.pause();
    let lifecycle = work.lifecycle;
    setResult(previous => previous.key === key ? { ...previous, loading: true } : { key, loading: true });
    try {
      await work.settle();
      if (request.signal.aborted || turn !== sequence.current || lifecycle !== work.lifecycle) throw new Error("Reading request replaced");
      const value = await read(mode, studentId, request.signal);
      if (request.signal.aborted || turn !== sequence.current || lifecycle !== work.lifecycle) throw new Error("Reading request replaced");
      onStudentReload?.(value.student); work.configure(value, true); progress.configure(value); guide.configure(value); calendar.configure(value);
      parentSummary.configure(value, parentScope);
      // The calendar loads beside the reading and never holds it back.
      void calendar.load(request.signal); lifecycle = work.lifecycle; setResult({ key, value, loading: true });
      const kind = value.readings.some(row => row.kind === selectedKindRef.current) ? selectedKindRef.current : value.readings[0]?.kind;
      await Promise.all([study.current?.reload(value, request.signal), kind ? work.reload(request.signal, kind) : undefined, service.current?.reload(value, request.signal), lessons.current?.reload(value, request.signal)]);
      if (request.signal.aborted || turn !== sequence.current || lifecycle !== work.lifecycle) throw new Error("Reading request replaced");
      work.accept(lifecycle); work.reveal();
      setResult({ key, value });
      return value;
    }
    catch (error) { if (!request.signal.aborted && turn === sequence.current) { if ([401, 403, 404].includes(statusOf(error))) { work.clear(); progress.configure(null); guide.configure(null); calendar.configure(null); parentSummary.clear(); } setResult({ key, error: statusOf(error) }); viewRefused(statusOf(error)); } throw error; }
  }, [read, mode, studentId, key, onStudentReload, work, progress, guide, calendar, audio, parentSummary, parentScope, viewRefused]);
  const selectedKindRef = useRef(selectedKind); selectedKindRef.current = selectedKind;
  useEffect(() => registerReload(async () => { await load(); }), [registerReload, load]);
  const authorizedReading = result.key === key && !result.loading ? result.value : undefined;
  // A parent's sitting shows the tutor's newest "Before next time" once, right under the practice bar (parent walk 2026-10-28, finding 2), from the
  // lesson notes this page already reads for the plan; nothing is asked for it.
  const [ask, setAsk] = useState<{ key: string; text: string } | null>(null);
  useLayoutEffect(() => {
    if (mode !== "child-practice" || !authorizedReading) return;
    lessons.current?.snapshot?.(value => {
      if (value.baseline !== authorizedReading) return;
      setAsk(value.lesson.status === "ready" && value.lesson.latest?.beforeNext ? { key, text: value.lesson.latest.beforeNext } : null);
    });
  }, [mode, authorizedReading, key]);
  const shownAsk = mode === "child-practice" && ask?.key === key ? ask.text : null;
  // The tutor's lesson card reads the same snapshot: the newest "Before next time", and whether the list is ready for a new note.
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [planChoice, setPlanChoice] = useState<{ studentId: string; open: boolean } | null>(null);
  const staffView = mode === "tutor" || mode === "admin";
  // Which part of the hub is drawn (signed-in homes): the address's `part`, the reading while the practice overlay is open, else the hub itself.
  // A parent's sitting with a child (child-practice) is its own mode and always the reading.
  const hubbed = mode === "student" || mode === "parent" || mode === "tutor" || mode === "admin";
  const hub = useHubPart(hubbed), openPart = hub.open;
  const shown: HubPart | "hub" = !hubbed || practiceOpen ? "reading" : hub.part ?? "hub";
  // The student's hub reads the same snapshot for its Lessons card (the parent's comes from the This week store, which holds the only other receiver).
  const lessonReceiver = staffView || mode === "student";
  const [lessonCard, setLessonCard] = useState<{ key: string; ready: boolean; latest: { lessonDate: string; beforeNext: string | null; summary: string } | null } | null>(null);
  useLayoutEffect(() => {
    if (!lessonReceiver || !authorizedReading || practiceOpen) return;
    lessons.current?.snapshot?.(value => {
      if (value.baseline !== authorizedReading) return;
      const latest = value.lesson.status === "ready" ? value.lesson.latest : null;
      setLessonCard({ key, ready: value.lesson.status === "ready", latest: latest ? { lessonDate: latest.lessonDate, beforeNext: latest.beforeNext ?? null, summary: latest.summary } : null });
    });
  }, [lessonReceiver, authorizedReading, key, practiceOpen]);
  const congregation = useCongregation(Boolean(authorizedReading)), links = congregation.links;
  useLayoutEffect(() => {
    if (mode !== "parent" || !authorizedReading || !parentSummary.matches(authorizedReading, parentScope)) return;
    // Provider reveal precedes its visible render; start only after that render is authorized.
    lessons.current?.snapshot?.(parentSummary.receiver()); void parentSummary.loadDates();
  }, [mode, authorizedReading, parentSummary, parentScope]);
  useEffect(() => { void load().catch(() => undefined); return () => { sequence.current++; abort.current?.abort(); }; }, [load, retry]);
  const current = result.key === key ? result : null;
  const [editorBusy, setEditorBusy] = useState(false);
  const student = current?.value?.student, readings = current?.value?.readings ?? [];
  const exploring = Boolean(student) && mode !== "parent" && !readings.some(row => row.kind === "torah");
  const selectedReading = readings.find(row => row.kind === selectedKind) ?? readings[0];
  const otherReadings = readings.filter(row => row.id !== selectedReading?.id);
  const learner = mode === "student" || mode === "child-practice" || mode === "parent";
  // The student practicing alone on a phone (and a parent's sitting with a child): Hebrew first (2026-10-28 walk). The title is one line, the dock is the practice
  // bar, and the plan (rehearsals, service, service parts, lesson notes) waits in "Your plan" at the foot. A portion still being explored keeps its own page.
  const practicingMode = mode === "student" || mode === "child-practice", practicing = practicingMode && Boolean(student) && readings.length > 0 && !exploring;
  // Tutors and admins teach from the same Song session reading, and keep the staff assignment details.
  const staff = mode === "tutor" || mode === "admin", song = learner || staff, editorId = `${serviceId}-editor`;
  const restoreStaffPanels = useRef<Assigned | null>(null);
  const practiceClose = useRef<HTMLButtonElement>(null);
  const practiceOrigin = useRef<{ element: HTMLElement | null; target: "dock" | "hero" | "verse" }>({ element: null, target: "verse" });
  const enterPractice = () => {
    const expected = authorizedReading;
    const element = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    practiceOrigin.current = { element, target: element?.matches('[data-testid="dock-up-close"]') ? "dock" : element?.matches(".reading-practice-action") ? "hero" : "verse" };
    void guardDeparture().then(leave => {
      if (leave && expected && actionScope.current.reading === expected) { setManageOpen(false); setSheetOpen(false); setChangeOpen(false); setPracticeOpen(true); }
    });
  };
  const closePractice = () => {
    const passage = readingPanel.current?.querySelector<HTMLElement>("[data-practice-ref]")?.dataset.practiceRef;
    restoreStaffPanels.current = staff ? authorizedReading ?? null : null;
    setPracticeOpen(false);
    requestAnimationFrame(() => {
      const verse = passage ? readingPanel.current?.querySelector<HTMLElement>(`[data-verse-ref="${CSS.escape(passage)}"]`) : null;
      verse?.scrollIntoView({ block: "center" });
      const origin = practiceOrigin.current;
      // The dock unmounts in Practice. Restore its intent to the new, scoped
      // control rather than retaining a disconnected DOM node.
      const trigger = origin.target === "dock" ? readingPanel.current?.querySelector<HTMLElement>('[data-testid="dock-up-close"]')
        : origin.target === "hero" && origin.element?.isConnected ? origin.element : null;
      const verseAction = verse?.querySelector<HTMLElement>('button[data-verse-number], [role="button"][data-word-index]');
      const target = controlInView(trigger) ? trigger : verseAction ?? trigger ?? (origin.element?.isConnected ? origin.element : null);
      if (!controlInView(target)) target?.scrollIntoView({ block: "center", inline: "nearest" });
      target?.focus({ preventScroll: true });
    });
  };
  useLayoutEffect(() => {
    if (!practiceOpen) return;
    const close = practiceClose.current;
    if (!controlInView(close)) close?.scrollIntoView({ block: "nearest", inline: "nearest" });
    close?.focus({ preventScroll: true });
  }, [practiceOpen]);
  useEffect(() => {
    if (practiceOpen || !restoreStaffPanels.current) return;
    const expected = restoreStaffPanels.current;
    if (expected !== authorizedReading) { restoreStaffPanels.current = null; return; }
    const request = new AbortController();
    // Wait for the newly mounted panels' layout registrations and cleanup to settle.
    const frame = requestAnimationFrame(() => {
      if (request.signal.aborted || actionScope.current.reading !== expected) return;
      restoreStaffPanels.current = null;
      void Promise.all([
        service.current?.reload(expected, request.signal),
        lessons.current?.reload(expected, request.signal),
      ]).catch(error => {
        if (!request.signal.aborted && actionScope.current.reading === expected) {
          request.abort(); studyDenied(statusOf(error));
        }
      });
    });
    return () => { cancelAnimationFrame(frame); request.abort(); };
  }, [practiceOpen, authorizedReading, studyDenied]);
  useEffect(() => { if (!authorizedReading || (current?.error !== undefined && [401, 403, 404].includes(current.error))) setPracticeOpen(false); }, [authorizedReading, current?.error]);
  useEffect(() => {
    if (!practiceOpen) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector("dialog[open], [popover]:popover-open")) { event.preventDefault(); closePractice(); }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [practiceOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const lift = useRef<((index: number) => void) | null>(null);
  const textStart = useRef<(() => void) | null>(null);
  const practice = useRef<((index: number | ((refs: readonly string[]) => number)) => void) | null>(null), readingPanel = useRef<HTMLDivElement | null>(null);
  const [hearReady, setHearReady] = useState(false), [practiceReady, setPracticeReady] = useState(false), [proposedReady, setProposedReady] = useState(false), [proposedHearReady, setProposedHearReady] = useState(false);
  const listeningEnabled = authorizedReading?.referenceListeningEnabled === true;
  const actionScope = useRef({ reading: authorizedReading }); actionScope.current = { reading: authorizedReading };
  const proposedHear = useRef<((index: number) => void) | null>(null);
  // Staff change verses in a sheet over the reading instead of a form below it.
  const [sheetOpen, setSheetOpen] = useState(false), [serviceDepartureActive, setServiceDepartureActive] = useState(false), sheet = useRef<HTMLDialogElement>(null), sheetOrigin = useRef<HTMLElement | null>(null);
  // A refused reading (401/403/404 from any of its reads or writes) unmounts the verse editor with its draft: no private sheet stays open.
  const refusedView = current?.error !== undefined && [401, 403, 404].includes(current.error);
  useEffect(() => { if (refusedView) setSheetOpen(false); }, [refusedView]);
  const editorDenied = (status: number) => { work.clear(); progress.configure(null); calendar.configure(null); studyDenied(status); };
  const editor = (mode === "admin" || mode === "tutor") && !refusedView ? <ReadingEditor key={`${mode}:${studentId}`} mode={mode} baseline={current?.loading ? null : current?.value ?? null} reload={load} onBusy={setEditorBusy} active={sheetOpen && !work.departure && !serviceDepartureActive} denied={editorDenied} /> : null;
  // Keep the editor draft mounted, but give departure review the sole modal
  // layer. This also makes access-check resume independent of effect ordering.
  useWorkspaceModal(sheet, sheetOpen && !work.departure && !serviceDepartureActive);
  // closedby is not available in every browser. Disabled controls can leave
  // focus outside the sheet, so capture Escape at document level only while
  // this visible editor is the actual active modal and has pending work.
  useLayoutEffect(() => {
    if (!editorBusy) return;
    const blockEscape = (event: KeyboardEvent) => {
      const node = sheet.current;
      if (event.key === "Escape" && node?.open && node.matches(":modal") && !node.closest("[hidden], [inert]")) event.preventDefault();
    };
    document.addEventListener("keydown", blockEscape, true);
    return () => document.removeEventListener("keydown", blockEscape, true);
  }, [editorBusy]);
  // The sheet stays open while a review or confirmation is in flight, so its outcome is seen.
  const closeSheet = () => { if (!editorBusy) setSheetOpen(false); };
  useEffect(() => {
    if (sheetOpen || !sheetOrigin.current) return;
    // The confirmed reading uses the editor action in Manage reading.
    const origin = sheetOrigin.current.isConnected ? sheetOrigin.current : document.querySelector<HTMLElement>("[data-pill=\"manage\"]");
    origin?.focus(); sheetOrigin.current = null;
  }, [sheetOpen]);
  // The Manage sheet's rows open the editor; the sheet has closed by then, so focus returns to the Manage pill when the editor does.
  const [manageOpen, setManageOpen] = useState(false), [changeOpen, setChangeOpen] = useState(false);
  const openSheet = (event: { currentTarget: HTMLElement }) => { sheetOrigin.current = event.currentTarget; setSheetOpen(true); };
  const openEditor = () => { sheetOrigin.current = document.querySelector<HTMLElement>("[data-pill=\"manage\"]"); setSheetOpen(true); };
  // Service parts and Lessons follow the text on one page, each under its own heading (Readings for everyone E2); the tabs retired. Every part stays
  // mounted, so reloads, access checks and unsent work behave exactly as on one long page. An address that names a section (the pinned card's
  // "Lessons", the foot, an old ?tab= link the redirect kept as a hash) brings it into view once the reading has loaded.
  // On a hub the section's part is opened first (display only; every part is already mounted and loaded).
  const toSection = useCallback((id: string) => {
    const part: HubPart | null = id === SECTION_IDS.service ? "service" : id === SECTION_IDS.lessons || id === SECTION_IDS.tutorLesson ? "lessons" : id === STUDENT_SETUP_ID ? "setup" : null;
    const bring = () => {
      const heading = document.getElementById(id); if (!heading?.isConnected) return;
      const folded = heading.closest<HTMLDetailsElement>("details[data-reading-plan], details[data-section-fold], details[data-tutor-lesson-fold]"); if (folded) folded.open = true;
      heading.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); heading.focus({ preventScroll: true });
    };
    if (hubbed && part) { openPart(part); requestAnimationFrame(bring); } else bring();
  }, [hubbed, openPart]);
  const hashed = useRef<string | null>(null);
  // A student's plan folds into one disclosure at the foot; the parts stay mounted inside it either way, so reloads and unsent work behave the same.
  // It wraps for the whole life of a student page (never only once the reading loads), so nothing inside remounts; it starts folded only once there is a
  // reading to practice (a student with only service parts, or a portion still being explored, sees them open).
  // Folding is only the starting state: once the person opens or closes the plan (or a link brings a section inside it into view), that choice holds
  // for this student, so readings arriving later never snap shut a plan someone has just opened (2026-12-21).
  const planOpen = planChoice?.studentId === studentId ? planChoice.open : !practicing;
  const plan = (children: ReactNode) => mode === "child-practice" ? <details className="reading-plan" data-reading-plan="" data-testid="reading-plan" data-plan-chosen={planChoice?.studentId === studentId ? "" : undefined} open={planOpen}
    onToggle={event => { const open = event.currentTarget.open; if (open !== planOpen) setPlanChoice({ studentId, open }); }}><summary>Your plan</summary>{children}</details> : children;
  // These two links are CRC's own resources: off CRC's origins they are hidden, never relabelled.
  const guideLink = !identity.crc ? null : <p className="field-help"><a href="https://www.centralreform.org/beit-mitzvah/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">CRC preparation guide</a></p>;
  const tabPanel = (value: "reading" | "service" | "lessons", children: ReactNode) => value === "reading" ? children : <div className="reading-section" data-section={value}>{children}</div>;
  // Reading actions leave the page's other work through the departure review.
  const guardReading = guardDeparture;
  const startReading = () => {
    const target = exploring ? proposedHear.current : lift.current;
    if (listeningEnabled) { target?.(0); return; }
    if (!exploring) textStart.current?.();
    // Wait a frame so the reading panel is displayed before scrolling to it.
    const expected = authorizedReading;
    requestAnimationFrame(() => {
      if (!expected || actionScope.current.reading !== expected) return;
      const section = readingPanel.current?.querySelector(exploring ? '[aria-label="Proposed Torah portion"]' : '[aria-label="Assigned text"]');
      const text = section?.querySelector<HTMLElement>(".study-verses");
      if (!text?.isConnected || text.closest("[hidden], [inert]")) return;
      text.focus({ preventScroll: true }); text.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };
  // A student's Up close opens at the first verse on the page not yet marked Got it (the first when every one is).
  // From the hub (the student's next step), the reading is opened under the overlay, so Done returns to it.
  const openPractice = () => { const kind = selectedReading?.kind;
    if (hubbed && hub.part !== "reading") openPart("reading");
    practice.current?.(practicing && kind ? refs => Math.max(0, refs.findIndex(ref => !isGotIt(progress, kind, ref))) : 0); };
  // The pinned card's next step (/mine/reading#up-close…) opens Up close at the verse it names (student gaps A3).
  const upClose = useRef<((kind: StudyKind, ref: string) => boolean) | null>(null);
  useUpCloseAddress(mode === "student" && practicing && practiceReady && !current?.loading, upClose, openPractice);
  const initialIntentHandled = useRef(false);
  useEffect(() => {
    if (initialIntentHandled.current || !practiceReady || current?.loading) return;
    initialIntentHandled.current = true;
    if (window.location.hash === "#practice") openPractice();
    if (window.location.hash === "#edit-verses" && staff) openEditor();
  }, [practiceReady, current?.loading]); // eslint-disable-line react-hooks/exhaustive-deps
  // The printable practice sheet reads through the same authorized study loader as the page.
  const [printing, setPrinting] = useState(false);
  useLayoutEffect(() => { if (!authorizedReading) setPrinting(false); }, [authorizedReading]);
  const openPrint = () => { audio.stopAll(); setPrinting(true); }, printDisabled = !authorizedReading || Boolean(current?.loading);
  // The reader's print sheet of the same verses (Daniel, 2026-10-23: a way in from wherever a person works on a reading). The link names
  // only the verses, never the student; the sheet loads them from the public routes. Leaving goes through the departure review.
  const printSheetRef = selectedReading ? refFromVerses(selectedReading.verses, selectedReading.kind) : null;
  const printSheetHref = printSheetRef && selectedReading ? printAddress({ mode: "ref", ref: printSheetRef, kind: selectedReading.kind }) : null;
  // Curated discussions are public, asked for by the passage's own canonical ref and nothing about the reader (the same as the print link above).
  const discussionPassage = student && authorizedReading && !exploring && selectedReading && printSheetRef ? { ref: printSheetRef, kind: selectedReading.kind } : null;
  const practiceAction = mode !== "parent" && readings.length > 0 && <button type="button" className="button-hero-secondary reading-practice-action" disabled={!practiceReady || current?.loading} onClick={openPractice}>{exploring ? "Practice assigned Haftarah" : "Practice"}</button>;
  const countdown = student ? ceremonyCountdown(student.ceremonyDate) : null, marked = useProgressSummary(progress, selectedReading?.kind);
  // Staff see a rehearsal or Beit Mitzvah two weeks away or less first on the title line (tutor walk 2026-10-28, finding 2).
  const staffNext = staff && student ? nextDate(student) : null, staffChip = staffNext?.chip ? <><Chip tone="attention">{staffNext.chip}</Chip> </> : null;
  // The title block (Readings for everyone E2): the name, one muted line, and the pills that act on the reading as a whole. A learner has Go to verse;
  // staff have Go to verse and Manage, where every other action went.
  const titleRange = titleReading(readings, exploring, selectedReading?.kind);
  const brief = student ? learnerTitle(student.ceremonyDate) : null;
  // A parent's page opens on what's next: the name and one date line, no ranges or counts (This week has the count, the reading has the ranges).
  const titleLine = practicing && student && brief ? <>{mode === "child-practice" ? null : <>{brief.label} · </>}<span className="hero-date" data-testid="hero-date"><time dateTime={student.ceremonyDate}>{brief.date}</time></span>{brief.countdown && ` · ${brief.countdown}`}</>
    : mode === "parent" && student && countdown ? <>Beit Mitzvah · <span className="hero-date" data-testid="hero-date"><time dateTime={student.ceremonyDate}>{countdown.label}</time></span></>
    : student && countdown ? <>{staffChip}Beit Mitzvah · <span className="hero-date" data-testid="hero-date"><time dateTime={student.ceremonyDate}>{countdown.label}</time></span>{titleRange && ` · ${titleRange}`}{marked && <span className="hero-marked"> · {marked}</span>}</> : null;
  const slotLine = student && congregation.ready ? serviceSlotName(student.serviceSlot, congregation.services) : null;
  // The parent's service sits on its own line with no leading dot (finding 14); This week says the next rehearsal, so the dates are not repeated (finding 3).
  // Its start time shows beside it on wider screens only, as on every reading header.
  const slotTime = student && congregation.ready ? serviceSlotTime(student.serviceSlot, congregation.services) : null;
  const titleNote = student && !practicing && (mode === "parent" ? slotLine && <p className="hero-who" data-testid="hero-slot"><span className="hero-slot">{slotLine}{slotTime && <span className="hero-slot-time"> · {slotTime}</span>}</span></p>
    : <>{slotLine && <p className="hero-who"><ServiceSlotName student={student} services={congregation.services} /></p>}<RehearsalDates student={student} /></>);
  // The sheet only moves to a verse (it never changes the assignment), so everyone's pill and sheet say so (project review 2026-11-16).
  const pillByKey = { change: { key: "change", label: "Go to verse", icon: "chevron", haspopup: "dialog", expanded: changeOpen, onClick: () => setChangeOpen(true) },
    manage: { key: "manage", label: MANAGE_STRINGS.title, icon: "sliders", haspopup: "dialog", expanded: manageOpen, onClick: () => setManageOpen(true) } } satisfies Record<"change" | "manage", Pill>;
  // The parent's reading is its own part now (signed-in homes), so a parent has Go to verse too.
  const pills: Pill[] = titlePillKeys(staff).map(key => pillByKey[key]);
  const childName = student?.firstName ?? firstName ?? "";
  const practiceWith = mode === "parent" && student ? <button type="button" className="button-primary parent-practice" disabled={busy} onClick={() => void selectChild(student.id)}>{busy ? "Opening practice…" : <span>Practice with <bdi dir="auto">{student.firstName}</bdi></span>}</button> : null;
  const StateHeading = mode === "child-practice" ? "h2" : "h1";
  const chapters = selectedReading ? readingChapters(selectedReading.verses) : [];
  const goToVerse = (ref: string) => { setChangeOpen(false); requestAnimationFrame(() => {
    const target = document.querySelector<HTMLElement>(`[data-verse-ref="${CSS.escape(ref)}"]`); if (!target) return;
    target.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); target.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }); };
  const refresh = () => {
    const target = studyDenied, turn = sequence.current;
    // Explicit reload retains unsent notes; only Sources must settle before their owners are replaced.
    void guardDeparture("sources").then(leave => { if (leave && environment.current.studyDenied === target && sequence.current === turn && !abort.current?.signal.aborted) setRetry(value => value + 1); });
  };
  const writeNote = () => { toSection(SECTION_IDS.lessons); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>("[data-lesson-add]")?.click()); };
  // Arriving at /mine/reading#lessons (or an old ?tab= address the redirect turned into a hash): once the reading is shown, bring that section forward, once.
  // On a hub the address's part (an old anchor included) already chose the view (student-hub.tsx `partFromLocation`).
  useEffect(() => {
    if (hubbed || hashed.current === key || !authorizedReading) return;
    const id = decodeURIComponent(window.location.hash.slice(1).split("?", 1)[0]); hashed.current = key;
    if (sectionIds.includes(id)) requestAnimationFrame(() => toSection(id));
  }, [hubbed, authorizedReading, key, toSection]);
  // The Service card names the assigned parts from the panel's own read (no new read).
  const [serviceUnits, setServiceUnits] = useState<{ key: string; names: readonly string[] | null } | null>(null);
  const unitsShown = useCallback((names: readonly string[] | null) => setServiceUnits({ key, names }), [key]);
  const serviceBlock = tabPanel("service", <><ServiceLearningPanel id={serviceId} headingId={SECTION_IDS.service} mode={mode} studentId={studentId} baseline={current?.loading ? null : current?.value ?? null} register={registerService} reloadReading={load} onDepartureActive={setServiceDepartureActive} onVisit={(plan, unitId) => { calendar.visitUnit(plan, unitId); completeDay(); }} onUnits={unitsShown} />
      {identity.crc && authorizedReading && <p className="field-help"><a href={links.siddurUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">CRC digital siddur collection</a>{links.musicUrl && <> · <a href={links.musicUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Service music</a></>}</p>}
      {hubbed && serviceNote}</>);
  const lessonLog = <LessonLog mode={mode} studentId={studentId} register={registerLessons} tabbed={false} headingId={SECTION_IDS.lessons} firstName={student?.firstName ?? firstName} />;
  // A parent's sitting with a child keeps the one long page's order inside "Your plan": the practice record, then the notes.
  const lessonsBlock = tabPanel("lessons", <>{staff && student && authorizedReading && <TutorPracticeDays />}{staff && student && authorizedReading && <StaffPracticeDays calendar={calendar} firstName={student.firstName} />}{lessonLog}</>);
  // 1.9 N23: the assigned tutor's read of this student's practice is held by the scope itself, so its answer re-renders only the lines
  // that use it, never this panel (and never its playback). Nothing is asked for anyone else, or while the gate is closed.
  const card = !practiceOpen && staff && student && authorizedReading ? <LessonCard baseline={authorizedReading} latest={lessonCard?.key === key ? lessonCard.latest : null} ready={lessonCard?.key === key && lessonCard.ready}
    addButton={false} onAdd={origin => lessons.current?.add?.(origin)} calendar={calendar} onMarked={() => progress.refresh()} /> : null;
  // The Lessons part (signed-in homes): the notes first, so a tutor's or an admin's "Add lesson note" is the first control, then the lesson card and the
  // practice record; a student's own practice days follow the notes. Every part is one already mounted, so nothing here asks for anything new.
  const lessonsPart = tabPanel("lessons", staff ? <>{lessonLog}{card}{student && authorizedReading && <TutorPracticeDays />}{student && authorizedReading && <StaffPracticeDays calendar={calendar} firstName={student.firstName} />}</>
    // The student's practice days and calendar live here (2026-12-20 review, item 9), with the rehearsals and the ceremony marked as the pinned card marked them.
    : mode === "student" ? <>{lessonLog}{student && authorizedReading && <PracticeDays calendar={calendar} marks={calendarMarks(student)} lastDay={dayOrdinal(student.ceremonyDate)} caption={PRACTICE_DAYS_CAPTION} />}</> : lessonLog);
  const leaveTo = (href: string) => { void guardDeparture().then(leave => { if (leave) window.location.assign(href); }); };
  // Overview, Sources and Read are given the passage's canonical reference and kind only (never the student): the same public reads a visitor's page makes.
  const publicPassage: PublicPassage | null = hubbed && student && authorizedReading && !exploring && selectedReading && printSheetRef ? { kind: selectedReading.kind, ref: printSheetRef } : null;
  const readingContent = <>{!practiceOpen && student && authorizedReading && !exploring && selectedReading && mode === "admin" && <GuideStatusLine kind={selectedReading.kind} readingKey={selectedReading.readingKey ?? null} />}{!practiceOpen && student && authorizedReading && !exploring && selectedReading && <LensOnly lens="lein"><div className={`guide-place guide-place-wide`}><GuideCard store={guide} kind={selectedReading.kind} firstName={student.firstName} learner={learner} /></div></LensOnly>}<VersePanelScope passage={discussionPassage}><div className="reading-passage-layout" ref={readingPanel}>{!practiceOpen && student && song && <ReadingToolbar practice={practicing ? { onUpClose: practiceReady && !current?.loading ? openPractice : undefined, listenReason: LISTENING_OFF } : undefined} listeningEnabled={listeningEnabled} tikkunAvailable={exploring || selectedReading?.kind === "torah"} worksCorpus={exploring || selectedReading?.kind !== "haftarah" ? "torah" : "neviim"} onHear={(exploring ? proposedHearReady : hearReady) && !current?.loading ? startReading : undefined} />}
        {authorizedReading && !listeningEnabled && (!practicing || mode === "student") && <p className="field-help">{readings.length ? mode === "parent" ? LISTENING_OFF_PARENT : LISTENING_OFF : "Listening isn’t available yet. You can keep reading the Torah portion."}</p>}
        <div hidden={practiceOpen}><ProposedTorahText audio={audio} hearHandle={proposedHear} onReadingReady={setProposedReady} onHearReady={setProposedHearReady} baseline={current?.loading ? null : current?.value ?? null} reloadMetadata={load} authorityFailed={status => { work.clear(); progress.configure(null); calendar.configure(null); studyDenied(status); }} /></div>
        {!practiceOpen && exploring && readings.length > 0 && <header><h3 data-testid="assigned-haftarah-heading">Assigned Haftarah</h3><p className="reading-reference">{displayRange(readings[0].ranges)}</p>
          {listeningEnabled && <LensOnly lens="lein"><button type="button" className="button-secondary" disabled={!hearReady || current?.loading} onClick={() => lift.current?.(0)}>Hear Haftarah</button></LensOnly>}</header>}
        <AssignedStudyText onOpenPractice={enterPractice} practiceSurface={practiceOpen} audio={audio} stopAudio={audio.stopAll} baseline={current?.value ?? null} register={registerStudy} reloadMetadata={load} authorityFailed={status => { work.clear(); progress.configure(null); calendar.configure(null); studyDenied(status); }} onKindChange={setSelectedKind}
        guardDeparture={guardReading} renderGuide={practiceOpen ? undefined : (kind, verseRef) => <GuideVerseNotes store={guide} kind={kind} verseRef={verseRef} />} guide={guide}
        renderSectionControls={section => section.kind === "torah" && (section.mode === "student" || section.mode === "tutor" || section.mode === "admin") ? <TutorSpoken key={`${section.assignmentId}:${section.startVerse}:${section.practiceSurface}`} studentId={section.studentId} mode={section.mode} assignmentId={section.assignmentId} assignmentRevision={section.assignmentRevision} startVerse={section.startVerse} audio={audio} allowManagement={!section.practiceSurface && staff} /> : null}
        renderIntro={kind => <AboutCard store={student && authorizedReading && !exploring ? guide : undefined} kind={kind} readingKey={readings.find(row => row.kind === kind)?.readingKey} />} renderWork={practiceOpen ? undefined : (kind, verseRef) => <VerseTools coordinator={work} kind={kind} verseRef={verseRef} />} renderActiveWork={practiceOpen ? undefined : () => work.active && <VerseTools coordinator={work} kind={work.active.kind} verseRef={work.active.ref} />}
        onPage={async (kind, offset, signal) => { await work.loadPage(kind, offset, signal); }} onPrint={learner && !printDisabled ? openPrint : undefined} printSheetHref={learner ? printSheetHref ?? undefined : undefined} learner={learner || practiceOpen} practicing={practicing} gotIt={practicing ? (kind, verseRef) => isGotIt(progress, kind, verseRef) : undefined} songSession={song} liftHandle={lift} practiceHandle={practice} upCloseHandle={upClose} textStartHandle={textStart} verseLookupHandle={verseLookup} onPracticeReady={setPracticeReady} onHearReady={setHearReady} onService={practiceOpen ? undefined : () => toSection(SECTION_IDS.service)}
        onShown={(kind, offset, length) => progress.ensure(kind, offset, length)} renderMark={(kind, verseRef) => <VerseMark store={progress} kind={kind} verseRef={verseRef} />} renderLiftControls={(kind, verseRef) => <><LiftProgress store={progress} kind={kind} verseRef={verseRef} listening={listeningEnabled} childName={mode === "child-practice" ? student?.firstName : undefined} />{mode === "student" && <PrepareVerseLink kind={kind} verseRef={verseRef} />}{!practiceOpen && staff && student && <LiftNote key={`${kind}:${verseRef}`} coordinator={work} kind={kind} verseRef={verseRef} firstName={student.firstName} />}</>} onVisit={(kind, verseRef) => { calendar.visitVerse(kind, verseRef); completeDay(); }} /></div></VersePanelScope>
      {/* A parent's sitting keeps the week's dots, the feedback for the sitting, right after the text, so the Hebrew comes first (finding 1). */}
      {practiceOpen && mode === "student" && selectedReading && <AssignedPracticeOffline key={`${selectedReading.kind}:${selectedReading.id}:${selectedReading.revision}`} reading={selectedReading} onOpen={completeDay} />}
      {!practiceOpen && mode === "child-practice" && <PracticeDays calendar={calendar} />}
      {!practiceOpen && student && authorizedReading && !exploring && selectedReading && <LensOnly lens="lein"><div className={`guide-place guide-place-narrow`}><GuideCard store={guide} kind={selectedReading.kind} firstName={student.firstName} learner={learner} /></div></LensOnly>}
      {!practiceOpen && work.notice && <p className="field-help" role="status">{work.notice}</p>}
      {!practiceOpen && authorizedReading && !practicingMode && guideLink}
      {!practiceOpen && !learner && otherReadings.length > 0 && <details className="reading-other-assignments"><summary>Other confirmed reading details</summary>{otherReadings.map(row => <AssignmentContext key={row.id} row={row} staff={staff} />)}</details>}
      {/* The parent's text already ends in Trope chart and Print practice sheet: one foot row, not two (finding 16). */}
      {!practiceOpen && student && song && authorizedReading && mode !== "parent" && <ReadingFoot printLast print={printSheetHref ?? undefined} lead={practicingMode ? undefined : <><PartLink part="service" onOpen={openPart}>{learner ? "Your parts" : <><bdi dir="auto">{student.firstName}</bdi>’s parts</>}</PartLink><PartLink part="lessons" onOpen={openPart}>Lessons</PartLink></>} more={mode === "student" ? <StudentFootLinks readings={readings} /> : undefined} />}</>;
  const stateBlock = <div className={`workspace-state${current?.error ? "" : " reading-loading-space"}`} aria-live="polite"><StateHeading>{current?.error ? "Reading unavailable" : "Loading the assigned reading"}</StateHeading>
        <p>{current?.error === 404 || current?.error === 403 ? "This reading is no longer available in the selected role. Choose another available student." : current?.error && mode === "parent" && childName ? <><bdi dir="auto">{childName}</bdi>’s reading didn’t load.</> : current?.error ? "We couldn’t load the confirmed assignment. No previous student’s reading is being shown." : "Checking the selected student and confirmed references."}</p>
        {current?.error && <button className="button-secondary" onClick={() => setRetry(value => value + 1)}>{mode === "parent" ? "Try again" : "Reload reading"}</button>}</div>;
  const body = <>
    {/* 1.9 N16 re-measure (CLS): while the reading loads it keeps a screen of room, so what follows it never jumps into view and out again. */}
    {current?.loading && <div className="reading-loading-space reading-loading" data-testid="reading-loading"><p role="status">{learner ? "Loading the reading…" : "Checking the current assignment, text and saved work…"}</p>
      <div className="reading-skeleton" aria-hidden="true"><span /><span /><span /><span /><span /></div></div>}<div className="reading-workspace reading-with-work" data-testid="reading-workspace" data-assigned-practice={practiceOpen ? "" : undefined} hidden={Boolean(current?.loading)} inert={Boolean(current?.loading)}>
    <section aria-label="Assigned reading">
      {/* The overlay keeps the full screen with a labeled Done (signed-in homes), not a bare X. */}
      {practiceOpen && <header className={styles.header}><h1>Practice</h1><button ref={practiceClose} type="button" className={`button-hero-secondary ${styles.done}`} data-testid="close-assigned-practice" onClick={closePractice}>Done</button></header>}
      {!student ? stateBlock : <>
      {song ? <><header hidden={practiceOpen} className={`reading-hero${learner ? " reading-current-assignment" : ""}`} aria-labelledby="reading-heading">
        {/* A parent's sitting mirrors the student's Hebrew-first page (parent walk 2026-10-28, finding 1): under the one-line bar, the tutor's ask, then one
            line of what the tutor sees, then the date and Go to verse (the child's name is the bar's, so its heading here is for screen readers only). */}
        {shownAsk && <ClampedAsk text={shownAsk} />}
        {mode === "child-practice" && <ChildPracticeDisclosure name={student.firstName} place="child-practice" />}
        {/* In a learner's Reading part the hub's header and the bar above already name the reading, so the title is for screen readers and the text starts higher. */}
        <ReaderTitle name={titleName(student)} headingId="reading-heading" level={mode === "child-practice" ? 2 : 1} line={titleLine} pills={pills} note={titleNote} hideName={mode === "child-practice" || (hubbed && learner)} />
        {exploring || readings.length === 0 ? staff ? <StaffNextSteps mode={mode === "admin" ? "admin" : "tutor"} student={student} torahOnly={readings.length > 0} onAssign={openSheet} practiceAction={practiceAction} />
          : <div className="reading-empty"><h2 className="hero-reference hero-reference-empty">{exploring ? "Explore the full Torah portion" : "No reading has been assigned yet"}</h2><p className="hero-meta">{exploring ? "Read the portion while you and your tutor choose your verses." : "Your tutor or rabbi will add your verses here."}</p>
          {practiceAction && <div className="hero-actions">{practiceAction}</div>}</div> : <>
          {/* A student's switch under the title names the reading, and Up close is in the dock (Hebrew first). A parent's ranges are in the reading itself. */}
          {!practicing && mode !== "parent" && !staff && readings.length > 1 && <AssignedReadingSummaries readings={readings} selectedKind={selectedReading.kind} />}
          {!practicing && practiceAction && <div className="hero-actions">{practiceAction}</div>}</>}
        {/* A parent reading the text can start practicing together from here too, as from the hub's Reading card. */}
        {!practicing && practiceWith && <div className="hero-actions">{practiceWith}</div>}
      </header>
      {!practiceOpen && !learner && readings.length > 0 && <AssignmentContext row={selectedReading} current staff={staff} />}
      </> : <>
      <h2 id="reading-heading"><bdi dir="auto">{student.firstName} {student.lastName}</bdi></h2>
      <div className="reading-student-context"><p className="reading-date">Beit Mitzvah date: <time dateTime={student.ceremonyDate}>{student.ceremonyDate}</time></p>
      <button className="button-text" aria-label="Refresh reading" onClick={() => setRetry(value => value + 1)}>Refresh</button>
</div>
      {current?.loading && <p role="status">Checking the current assignment…</p>}
      {readings.length === 0 ? <div className="reading-empty"><h3>No reading has been assigned yet</h3><p>Your tutor or rabbi will confirm the verses here.</p></div>
        : <AssignmentContext row={selectedReading} current staff={staff} />}</>}</>}
      {/* The reading page's tab row (2026-12-19): Chant is this reader; Overview, Sources and Read are the public page's, for these verses. */}
      <AssignedReadingTabs passage={publicPassage} chantOnly={practiceOpen} leave={leaveTo}>{tabPanel("reading", readingContent)}</AssignedReadingTabs>
    </section>
    {student && !song && <aside className="reading-tools" aria-labelledby="tools-heading"><h2 id="tools-heading">Practice tools</h2>
      <p>The confirmed assignment appears here. Use the review form below to propose and confirm changes.</p>
      <p>{listeningEnabled ? "Click a word or verse control to listen. Translation and notes stay beside the reading." : "Translation, word tools and notes stay beside the reading."}</p>
      <p><WorkspaceLink href="/trope-chart">Open the printable trope chart</WorkspaceLink></p>
      <p className="field-help">Work you haven’t saved stays only in this tab. Before you switch students or roles, you’ll be asked what to do with it.</p>
    </aside>}
  </div>
  </>;

  // The hub (signed-in homes): a header and one card for each part, drawn from what this page has already read; each card opens its part in place.
  const ownPage = mode === "student";
  const backLabel = ownPage ? HUB_STRINGS.backOwn : HUB_STRINGS.back(childName);
  const parentState = useSyncExternalStore(parentSummary.subscribe, parentSummary.snapshot, parentSummary.snapshot);
  const latestLesson = mode === "parent" ? (authorizedReading && parentState.lesson.status === "ready" ? parentState.lesson.latest : null) : lessonCard?.key === key ? lessonCard.latest : null;
  const lessonsSettled = mode === "parent" ? Boolean(authorizedReading) && parentState.lesson.status === "ready" : lessonCard?.key === key && lessonCard.ready;
  const units = serviceUnits?.key === key ? serviceUnits.names : undefined;
  const readingName = parashahName(readings.find(row => row.kind === "torah"));
  const hubTitle = !student ? "" : ownPage ? readingName ?? HUB_STRINGS.ownReading : titleName(student);
  const hubLine = student && countdown ? <>{staffChip}Beit Mitzvah · <time dateTime={student.ceremonyDate}>{countdown.label}</time>{countdown.phrase && ` · ${countdown.phrase}`}{!ownPage && readingName && ` · ${readingName}`}{slotLine && ` · ${slotLine}`}</> : null;
  const showHonors = mode === "parent" || mode === "admin" || (mode === "student" && Boolean(honors));
  // A student's own page has no hub (2026-12-20 review, item 8): the pinned card on /mine is the student's home and opens each part directly.
  const hubView = hubbed && !ownPage && <div className={hubStyles.hub} hidden={shown !== "hub"} data-hub-view="hub" data-testid="student-hub" data-hub-role={mode}>
    {!student ? stateBlock : <>
      <HubHeader title={<bdi dir="auto">{hubTitle}</bdi>} line={hubLine}>
        {mode !== "parent" && <RehearsalDates student={student} />}
        {staff && authorizedReading && <StaffStudentLines mode={mode === "admin" ? "admin" : "tutor"} baseline={authorizedReading} />}
        {ownPage && readings.length > 0 && !exploring && <div className={hubStyles.next}><button type="button" className="button-primary" data-testid="hub-next" disabled={!practiceReady || current?.loading} onClick={openPractice}>{NEXT_STEP.upClose}</button></div>}
      </HubHeader>
      {mode === "parent" && <ParentStudySummary store={parentSummary} baseline={authorizedReading ?? null} scope={parentScope} notice={congregation.consentNotice} readProgress={readProgress} refused={refreshSession}
        retryLesson={baseline => lessons.current?.retry?.(baseline)} />}
      <HubCards label={ownPage ? HUB_STRINGS.ownReading : HUB_STRINGS.readingOf(childName)}>
        <HubCard part="reading" title={HUB_STRINGS.reading} onOpen={openPart} actions={practiceWith}>
          {readings.length === 0 ? <p>{HUB_STRINGS.noReading}</p> : exploring ? <p>{HUB_STRINGS.exploring}</p> : <>
            <p>{readings.map(row => `${row.kind === "torah" ? "Torah" : "Haftarah"} ${displayRange(row.ranges)}`).join(" · ")}</p>
            {marked && <p>{marked}</p>}</>}
        </HubCard>
        <HubCard part="lessons" title={HUB_STRINGS.lessons} onOpen={openPart}>
          {latestLesson ? <><p className={hubStyles.label}><time dateTime={latestLesson.lessonDate}>{lessonDay(latestLesson.lessonDate)}</time>{latestLesson.beforeNext ? ` · ${HUB_STRINGS.beforeNext}` : ""}</p>
            <p className={hubStyles.clamp} dir="auto">{latestLesson.beforeNext ?? latestLesson.summary}</p></> : lessonsSettled ? <p>{HUB_STRINGS.noLessons}</p> : null}
        </HubCard>
        <HubCard part="service" title={HUB_STRINGS.service} onOpen={openPart}>
          {units === null ? <p>{HUB_STRINGS.noService}</p> : units && units.length > 0 ? <p className={hubStyles.clamp}>{units.join(" · ")}</p> : null}
        </HubCard>
        {showHonors && <HubCard part="honors" title={HUB_STRINGS.honors} onOpen={openPart}><p>{HUB_STRINGS.honorsLine}</p></HubCard>}
        {staff && <HubCard part="setup" title={HUB_STRINGS.setup} onOpen={openPart}><p>{mode === "admin" ? HUB_STRINGS.setupAdmin : HUB_STRINGS.setupTutor}</p></HubCard>}
      </HubCards>
      <HubLinks><a className="chip-link" href={bookletHref(student.id)} data-testid="print-booklet">{HUB_STRINGS.booklet}</a></HubLinks>
      {mode === "parent" && <ChildDevices key={student.id} mode="parent" studentId={student.id} name={student.firstName} />}
      {/* "About {Name}" (the pronouns form) ends a parent's hub, never second. */}
      {mode === "parent" && <section className={hubStyles.about} aria-label={HUB_STRINGS.about(childName)} data-testid="hub-about">
        <PronounsEditor key={student.id} subject={{ type: "student", mode: "parent", studentId: student.id }} name={student.firstName} /></section>}
    </>}
  </div>;
  const partView = (part: HubPart, children: ReactNode, label?: string) => <div className={hubStyles.part} hidden={shown !== part} data-hub-view={part} data-testid={`part-${part}`}>
    {hubbed && !(part === "reading" && practiceOpen) && <PartBar back={backLabel} label={label} onOpen={openPart} home={ownPage ? "/mine" : undefined} />}{children}</div>;
  // A new part is drawn from the top, with focus on its heading (and back on the hub, on the card it came from); the overlay keeps its own focus.
  const hubRoot = useRef<HTMLDivElement>(null), shownBefore = useRef(shown);
  useEffect(() => {
    const previous = shownBefore.current; if (previous === shown) return; shownBefore.current = shown;
    if (!hubbed || practiceOpen) return;
    window.scrollTo({ top: 0 });
    const frame = requestAnimationFrame(() => {
      const view = hubRoot.current?.querySelector<HTMLElement>(`[data-hub-view="${shown}"]`);
      const target = shown === "hub" ? view?.querySelector<HTMLElement>(`[data-testid="hub-open-${previous}"]`) ?? view?.querySelector<HTMLElement>("h1") : view?.querySelector<HTMLElement>("h1[tabindex], h2[tabindex]");
      target?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [shown, hubbed, practiceOpen]);
  const adminHonors = mode === "admin" && student ? <AdminHonors key={student.id} studentId={student.id} name={titleName(student)} /> : null;
  const setupPart = staff && <>{mode === "admin" && <p className={hubStyles.links}><WorkspaceLink href={setupDetailsHref(studentId)}>Edit details</WorkspaceLink><WorkspaceLink href={`/workspace/admin/students/${encodeURIComponent(studentId)}/access`}>{HUB_STRINGS.peopleAccess}</WorkspaceLink></p>}
    {authorizedReading && <StudentSetupChecklist mode={mode === "admin" ? "admin" : "tutor"} baseline={authorizedReading} openReading={openSheet} />}
    {student && <ChildDevices key={student.id} mode={mode === "admin" ? "admin" : "tutor"} studentId={student.id} name={student.firstName} />}</>;
  return <TutorPracticeScope mode={mode} studentId={studentId}><ReadingPrefsScope studentId={studentId} englishOnWide={!staff}><StudyLensScope storageKey={staff ? LENS_STORAGE.staff : null} fixed={learner && hubbed ? "lein" : undefined} noSwitch={learner && hubbed}><DepartureReview coordinator={work} />
    <div ref={hubRoot} className="student-page" data-testid="student-page" data-shown={shown}>
      {hubView}
      {partView("reading", <div className={staff ? `staff-main${practiceOpen ? ` ${styles.focused}` : ""}` : undefined}>{body}</div>, ownPage ? undefined : HUB_STRINGS.readingOf(childName))}
      {hubbed && partView("lessons", lessonsPart)}
      {hubbed && partView("service", serviceBlock)}
      {hubbed && showHonors && partView("honors", mode === "admin" ? adminHonors : honors)}
      {hubbed && staff && partView("setup", setupPart)}
    </div>
    {!practiceOpen && editor && (staff ? <dialog ref={sheet} id={editorId} className="editor-sheet" aria-labelledby="reading-editor-title" closedby={editorBusy ? "none" : "closerequest"} onCancel={event => { event.preventDefault(); closeSheet(); }}>
      <div className="sheet-bar"><button type="button" className="sheet-close" aria-label="Close verse editor" disabled={editorBusy} onClick={closeSheet}>{icons.close}</button></div>{editor}
    </dialog> : <div id={editorId} className="reading-editor-anchor">{editor}</div>)}
    {/* A parent's sitting with a child keeps "Your plan" at the foot: the service, rehearsals, service parts and lesson notes. */}
    {!practiceOpen && !hubbed && plan(<>{student && authorizedReading && <div className="reading-plan-dates">{slotLine && <p className="hero-slot" data-testid="plan-service">{slotLine}</p>}<RehearsalDates student={student} />{guideLink}</div>}
    {serviceBlock}{lessonsBlock}</>)}
    {student && song && <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="Go to verse" closeLabel="Close">
      <div data-change-sheet="">{chapters.length > 0 && <label className="reading-go-to"><span>Go to verse</span>
        <select aria-label="Go to verse" value="" onChange={event => { const next = chapters.find(row => row.key === event.target.value); if (next) goToVerse(next.first); }}>
          <option value="" disabled>Choose</option>{chapters.map(row => <option key={row.key} value={row.key}>{row.label}</option>)}</select></label>}</div>
    </Sheet>}
    {!practiceOpen && student && staff && (mode === "tutor" || mode === "admin") && <ManageSheet mode={mode} student={student} baseline={authorizedReading ?? null}
      actions={{ open: manageOpen, onClose: () => setManageOpen(false), editVerses: openEditor, printPractice: openPrint, printDisabled: printDisabled || readings.length === 0,
        printWholeHref: printSheetHref, writeNote, refresh, reload: load }} />}
    {printing && authorizedReading && selectedReading && <PracticeSheet baseline={authorizedReading} initialKind={selectedReading.kind} onClose={() => setPrinting(false)}
      authorityFailed={status => { work.clear(); progress.configure(null); calendar.configure(null); studyDenied(status); }} />}
  </StudyLensScope></ReadingPrefsScope></TutorPracticeScope>;
}

/** The admin's Honors part: the same honors form the admin opens from the roster, opened here on request. Nothing is read until it is opened. */
function AdminHonors({ studentId, name }: { studentId: string; name: string }) {
  const [open, setOpen] = useState(false), origin = useRef<HTMLButtonElement>(null);
  return <section className={hubStyles.adminHonors} aria-labelledby="admin-honors-heading" data-testid="admin-honors">
    <h2 id="admin-honors-heading" tabIndex={-1}>{HUB_STRINGS.familyHonors}</h2>
    <button ref={origin} type="button" className="button-secondary" onClick={() => setOpen(true)}>{HUB_STRINGS.openHonors}</button>
    {open && <HonorsSheet studentId={studentId} name={name} mode="admin" onClose={() => { setOpen(false); origin.current?.focus(); }} />}
  </section>;
}
