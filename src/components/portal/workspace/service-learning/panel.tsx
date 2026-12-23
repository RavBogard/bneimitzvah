"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Assigned, ReadingMode } from "../api";
import { statusOf, useWorkspace, WorkspaceLink } from "../provider";
import { ServiceUnitView } from "../../service-learning/unit-view";
import type { ServiceUnitMaterial } from "../../../../lib/service-learning/types";
import { servicePlanKey, type ServiceMetadata, type ServicePlan } from "./api";
import { ServicePlanEditor } from "./editor";
import { MyServicePanel } from "./my-service";
import { FinishedParts } from "./finished";
import { useCongregation } from "../settings/links";
import { SiddurPageLink } from "../../siddur-link";
import { assignedLessonHref } from "../../../../lib/service-course/assigned-parts";
import { CRC_TENANT, lessonById, lessonForUnit, lessonOpen } from "../../../../lib/service-course/course";
import { LessonRecording } from "../../../shermet-library/lesson-recording";
import { useIdentity } from "../../../site/identity-context";
import styles from "./my-service.module.css";
import { useAssignedPartReturn } from "./part-return";

export type ServiceReload = { clear(): void; reload(baseline: Assigned, signal: AbortSignal): Promise<void> };
export function ServiceLearningPanel({ id, headingId, mode, studentId, baseline, register, reloadReading, onDepartureActive, onVisit, onUnits }: {
  id: string; /** The heading's id, when a link names it (#service-parts). */ headingId?: string; mode: ReadingMode; studentId: string; baseline: Assigned | null;
  register(value: ServiceReload): () => void; reloadReading(): Promise<Assigned>; onDepartureActive(active: boolean): void;
  /** Called only when the reader chooses a part and it opens; a reload that restores the choice is not a visit. */
  onVisit?(plan: ServicePlan, unitId: string): void;
  /** Told the assigned parts' names once this panel's own read answers (null when none are assigned), for the hub's Service card. Nothing more is read for it. */
  onUnits?(names: readonly string[] | null): void;
}) {
  const { summary, epoch, readServiceMetadata, readServiceUnit, registerWork } = useWorkspace();
  const scope = JSON.stringify([summary.sessionBinding, epoch, mode, studentId]), scopeRef = useRef(scope); scopeRef.current = scope;
  const [state, setState] = useState<{ scope: string; metadata?: ServiceMetadata; material?: ServiceUnitMaterial; selected?: string; loading?: boolean; unitLoading?: boolean; error?: number }>({ scope });
  const metadata = useRef<ServiceMetadata | null>(null), choice = useRef<string | null>(null), generation = useRef(0), request = useRef<AbortController | null>(null);
  const congregation = useCongregation(Boolean(baseline));
  const [connection, setConnection] = useState<{ scope: string; connected: boolean; checked: boolean }>();
  const connected = connection?.scope === scope && connection.connected;
  const connectionChanged = useCallback((connected: boolean, checked: boolean) => setConnection({ scope, connected, checked }), [scope]);
  const learner = mode === "student" || mode === "child-practice", identity = useIdentity();
  const clear = useCallback(() => { generation.current++; request.current?.abort(); request.current = null; metadata.current = null; setState({ scope: scopeRef.current, loading: true }); }, []);
  const read = useRef({ readServiceMetadata, readServiceUnit }); read.current = { readServiceMetadata, readServiceUnit };
  const reload = useCallback(async (value: Assigned, signal: AbortSignal) => {
    clear(); const turn = generation.current, selectedScope = scopeRef.current;
    try {
      const next = await read.current.readServiceMetadata(value.mode, value.student.id, signal);
      if (signal.aborted || turn !== generation.current || selectedScope !== scopeRef.current) return;
      metadata.current = next;
      const selected = next.state === "assigned" && next.units.some(unit => unit.id === choice.current) ? choice.current! : undefined;
      if (!selected) choice.current = null;
      setState({ scope: selectedScope, metadata: next, selected, unitLoading: Boolean(selected) });
      if (next.state === "assigned" && selected) {
        const unit = await read.current.readServiceUnit(value.mode, value.student.id, next.plan, selected, signal);
        if (signal.aborted || turn !== generation.current || selectedScope !== scopeRef.current) return;
        if (unit.state === "withdrawn") { choice.current = null; metadata.current = unit; setState({ scope: selectedScope, metadata: unit }); }
        else setState({ scope: selectedScope, metadata: next, selected, material: unit.material });
      }
    } catch (error) {
      if (signal.aborted || turn !== generation.current || selectedScope !== scopeRef.current) return;
      metadata.current = null; setState({ scope: selectedScope, error: statusOf(error) });
      // Provider failures are local. An authority failure must not reveal retained data.
      if ([401, 403, 404].includes(statusOf(error))) throw error;
    }
  }, [clear]);
  useLayoutEffect(() => register({ clear, reload }), [register, clear, reload]);
  useLayoutEffect(() => registerWork({ pause: clear, clear: () => { choice.current = null; clear(); }, settle: async () => {}, hasUnsaved: () => false, reveal: () => {} }), [registerWork, clear]);
  useLayoutEffect(() => { clear(); return clear; }, [scope, clear]);
  async function select(unitId: string) {
    const current = metadata.current; if (current?.state !== "assigned" || !current.units.some(unit => unit.id === unitId)) return;
    request.current?.abort(); const controller = new AbortController(), turn = ++generation.current, selectedScope = scopeRef.current; request.current = controller;
    choice.current = unitId; setState({ scope: selectedScope, metadata: current, selected: unitId, unitLoading: true });
    try {
      const result = await readServiceUnit(mode, studentId, current.plan, unitId, controller.signal);
      if (controller.signal.aborted || turn !== generation.current || selectedScope !== scopeRef.current) return;
      if (result.state === "withdrawn") { metadata.current = result; choice.current = null; setState({ scope: selectedScope, metadata: result }); }
      else { setState({ scope: selectedScope, metadata: current, selected: unitId, material: result.material }); onVisit?.(result.plan, unitId); }
    } catch (error) { if (!controller.signal.aborted && turn === generation.current && selectedScope === scopeRef.current) { metadata.current = null; setState({ scope: selectedScope, error: statusOf(error) }); } }
  }
  const current = state.scope === scope ? state : null, assigned = current?.metadata;
  const unitNames = !current || current.loading || current.error ? undefined : assigned?.state === "assigned" ? assigned.units.map(unit => unit.name).join("\n") : assigned ? "" : undefined;
  const toldUnits = useRef(onUnits); toldUnits.current = onUnits;
  useEffect(() => { if (unitNames !== undefined) toldUnits.current?.(unitNames ? unitNames.split("\n") : null); }, [unitNames]);
  const learnerPlan = learner && connection?.scope === scope && connection.checked && !connected;
  const planList = useRef<HTMLDivElement>(null);
  useAssignedPartReturn(planList, Boolean(learnerPlan && current && !current.loading), "plan");
  function lessonLink(unitId: string, plan: ServicePlan) {
    if (!identity.crc || plan.needsReview) return null;
    const id = lessonForUnit(CRC_TENANT, unitId), lesson = id ? lessonById(id) : null;
    if (!lesson || !lessonOpen(lesson)) return null;
    return { id: lesson.id, href: assignedLessonHref(lesson.id, { studentId, source: "plan", planId: plan.id, revision: plan.revision,
      catalogIdentity: plan.catalogIdentity, unitId }, mode === "child-practice") };
  }
  async function confirmed() { await reloadReading(); if (!metadata.current) throw new Error("Service plan reload unavailable"); return metadata.current; }
  const unavailable = !current || current.loading ? <p role="status">Checking assigned service parts…</p> : current.error ? <div role="status"><p>{current.error === 409 ? "The service plan changed. Reload it before choosing a part." : [401, 403, 404].includes(current.error) ? "Service parts are no longer available in this view." : "Service parts are unavailable. Your scripture reading is separate."}</p><button className="button-secondary" onClick={() => void reloadReading().catch(() => undefined)}>Reload service parts</button></div> : null;
  return <section id={id} className="service-learning-panel" aria-labelledby={headingId ?? `${id}-heading`}>
    <h2 id={headingId ?? `${id}-heading`} tabIndex={-1}>{learner || !baseline ? "Your parts" : <><bdi dir="auto">{baseline.student.firstName}</bdi>’s parts</>}</h2>
    {assigned?.state === "assigned" && <SiddurPageLink siddurUrl={congregation.links.siddurUrl} page={assigned.serviceStart} block>Your whole service in the siddur, from page {assigned.serviceStart}</SiddurPageLink>}
    <MyServicePanel mode={mode} studentId={studentId} baseline={baseline} onConnected={connectionChanged} />
    {(mode === "admin" || mode === "tutor") && baseline && current && !current.loading && !current.error && assigned && <FinishedParts key={`${scope}|${servicePlanKey(assigned)}`} mode={mode} studentId={studentId} firstName={baseline.student.firstName} />}
    {learnerPlan && <div ref={planList}>
      <h3 data-assigned-parts-heading tabIndex={-1}>Parts you lead</h3>
      {unavailable ?? (assigned?.state === "assigned" ? <>
        {assigned.plan.needsReview && <p className="reading-review">Service parts need review with your tutor or rabbi.</p>}
        <ol className={styles.parts}>{assigned.units.map(unit => {
          const lesson = lessonLink(unit.id, assigned.plan);
          return <li key={unit.id} className={styles.part} data-service-row={unit.id}>
            <h4 tabIndex={-1}>{unit.name}</h4>
            <div className={styles.actions}>
              <button type="button" className="button-secondary" aria-pressed={current?.selected === unit.id} onClick={() => void select(unit.id)}>{unit.name}</button>
              {lesson && <WorkspaceLink className="button-secondary" href={lesson.href}>Open lesson</WorkspaceLink>}
              <SiddurPageLink siddurUrl={congregation.links.siddurUrl} page={unit.page}>Open in the siddur, page {unit.page}</SiddurPageLink>
            </div>
            {lesson ? <LessonRecording lesson={lesson.id} morning={!unit.id.endsWith("@bm-maariv")} showAvailability />
              : <p className={styles.note}>No practice recording is available for this part.</p>}
            {lesson && unit.finished && <p className={styles.note}>Lesson finished.</p>}
            {current?.selected === unit.id && (current?.unitLoading ? <p role="status">Loading the selected service part…</p>
              : current.material && <ServiceUnitView material={current.material} />)}
          </li>;
        })}</ol>
      </> : assigned?.state === "withdrawn" ? <p>The assigned service material has been withdrawn. Ask your tutor or rabbi about a replacement.</p>
        : <p>No service parts have been assigned yet.</p>)}
    </div>}
    {!learner && <details className="service-additional-practice" open={!connected}><summary>{connected?"Additional practice":"Assigned service material"}</summary>
    {unavailable ?? (assigned && <>
      {assigned.state === "no-plan" && <p>{mode === "admin" || mode === "tutor" ? "No service parts have been assigned yet." : mode === "parent" && baseline ? <><bdi dir="auto">{baseline.student.firstName}</bdi> has no service parts yet.</> : "Your service parts will show up here soon. Nothing you've practiced is lost."}</p>}
      {assigned.state === "cleared" && <p>The service plan was explicitly cleared. No service parts are assigned.</p>}
      {assigned.state === "withdrawn" && <p>The assigned service material has been withdrawn. Ask your tutor or rabbi about a replacement.</p>}
      {assigned.state !== "no-plan" && assigned.plan.needsReview && <p className="reading-review">Service parts need review with your tutor or rabbi. The Beit Mitzvah date or service may have changed.</p>}
      {assigned.state === "assigned" && <>
        <p>Choose an assigned part to read. Only the chosen part opens here.</p>
        <ul className="service-part-choices">{assigned.units.map(unit => <li key={unit.id}><button type="button" className="button-secondary" aria-pressed={current.selected === unit.id} onClick={() => void select(unit.id)}>{unit.name}</button><SiddurPageLink siddurUrl={congregation.links.siddurUrl} page={unit.page}>Open in the siddur, page {unit.page}</SiddurPageLink></li>)}</ul>
        {current.unitLoading && <p role="status">Loading the selected service part…</p>}
        {current.material && <ServiceUnitView key={JSON.stringify([scope, assigned.plan.id, assigned.plan.revision, assigned.plan.catalogIdentity, current.selected])} material={current.material} />}
      </>}
    </>)}
    {(mode === "admin" || mode === "tutor") && <ServicePlanEditor key={scope} mode={mode} studentId={studentId} baseline={baseline} metadata={assigned ?? null} onConfirmed={confirmed} reloadReading={reloadReading} onDepartureActive={onDepartureActive} />}
    </details>}
  </section>;
}
