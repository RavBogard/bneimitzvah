"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { statusOf, useWorkspace, WorkspaceLink } from "../provider";
import { Button, PageHeader } from "../../../ui";
import { DocumentTitle } from "../document-title";
import { accountsApi, type AccountRequest, type ApproverMode, type ApproversView, type Person, type PersonRole, type StudentOption } from "./api";
import { linkRequestLine } from "../staff/model";
import { DisplayNameEditor, EditNameButton, useInlineNameEdit } from "../../profile/display-name";

/** Daniel's approved approver help line (F1, wording approved 2026-10-23). */
export const APPROVER_HELP_LINE = "Anyone who asks in good faith can have an account, member or not. Decline only spam or abuse.";
/** Daniel's approved approver line (G13, TP-06): an account is never a parent's access; the office sends a parent invitation. */
export const APPROVER_PARENT_LINE = "Asking about a child? Approve, then ask the office to send a parent invitation.";
/** Proposed wording, not yet approved by Daniel: a designated tutor approving someone an admin ended (Decided here, 2026-10-23). */
export const ADMIN_REAPPROVAL_LINE = "An admin ended this person’s membership, so only an admin can approve them again. The request is kept.";
/** Proposed wording, not yet approved by Daniel: an approver's own request is approved by another approver (Decided here, 2026-10-23). */
export const OWN_REQUEST_LINE = "This is your own request, so another approver needs to approve it. You can decline it yourself.";
/** Lead's wording (plan D6), listed as gaps: the two link refusals, and the lines after linking. */
export const IDENTITY_TAKEN_LINE = "That student record is already linked to another account. The request is kept.";
export const ALREADY_LINKED_LINE = "This account is already linked to a student record. The request is kept.";
/** People with access (2026-11-03 spec, lead's wording): the card, its chips and the Make tutor lines. */
export const PEOPLE_HEADING = "People with access";
/** A person who has signed in and holds no role or Member row yet (lead, 2026-11-03). */
export const SIGNED_IN_CHIP = "Signed in";
export const PEOPLE_INTRO = "Everyone with an account here. Make someone a tutor to give them the tutor view, then assign their students on each student’s page.";
export const PEOPLE_EMPTY = "No one has an account here yet.";
const ROLE_CHIPS: Record<PersonRole, string> = { member: "Member", tutor: "Tutor", admin: "Admin", parent: "Parent", student: "Student" };
const madeTutorLine = (name: string) => `${name} is now a tutor. Assign their students on each student’s page.`;
const alreadyTutorLine = (name: string) => `${name} is already a tutor. The list has been reloaded.`;
const MAKE_TUTOR_SIGN_IN = "For your security, sign in again, then make the tutor.";
/** Remove tutor (SPEC-2.md, Daniel's wording). The sign-in line follows Make tutor's (lead, 2026-11-03). */
const removedTutorLine = (name: string) => `${name} is no longer a tutor. Their students keep everything they’ve done.`;
const notTutorLine = (name: string) => `${name} isn’t a tutor any more. The list has been reloaded.`;
const SELF_TUTOR_LINE = "You can’t remove your own tutor role. Ask another admin.";
const REMOVE_TUTOR_SIGN_IN = "For your security, sign in again, then remove the tutor.";
const studentLabel = (student: Pick<StudentOption, "firstName" | "lastName">) => `${student.firstName} ${student.lastName}`;
/** "Sat, Nov 14, 2026" for a calendar date (never the ISO form). */
const longDay = (date: string) => { const [year, month, day] = date.split("-").map(Number); return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(Date.UTC(year, month - 1, day)); };
const initial = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "A";
const day = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
type Message = { text: string; tone: "status" | "alert"; signIn?: boolean } | null;
const failure = (status: number, action: string): Message => status === 401 ? { text: `You’re signed out. Sign in again, then ${action}.`, tone: "alert", signIn: true }
  : status === 403 ? { text: "This account can’t do that right now. Reload to check your access.", tone: "alert" }
  : status === 404 ? { text: "That isn’t there any more. The list has been reloaded.", tone: "alert" }
  : { text: "We couldn’t confirm the change. Reload to check.", tone: "alert" };

/** Link requests for the people who approve them (release 1.4 account requests, repurposed by plan D6): admins, and tutors an admin designated. */
export function AccountsWorkspace() {
  const { summary } = useWorkspace();
  const admin = summary.roles.includes("admin");
  if (!summary.approver) return <section className="workspace-state" data-testid="role-unavailable"><h1>Role unavailable</h1><p>Link requests are for administrators and the tutors they choose to approve them.</p><a href="/workspace">Go to your home page</a></section>;
  return <AccountsPage key={admin ? "admin" : "tutor"} mode={admin ? "admin" : "tutor"} />;
}

function AccountsPage({ mode }: { mode: ApproverMode }) {
  const { registerReload, summary, refresh, serviceAuthorityFailed } = useWorkspace();
  const { id: editing, open: openName, close: closeName } = useInlineNameEdit();
  const admin = mode === "admin";
  // A refused write keeps its own message (a 403 here is often a sign-in older than 15 minutes) and re-reads the session, as the roster
  // does: a sign-out or a changed role clears the page. A refused read goes to the central handler at once.
  const refusedWrite = useCallback((status: number) => { if ([401, 403, 404].includes(status)) refresh(); }, [refresh]);
  const [requests, setRequests] = useState<readonly AccountRequest[] | null>(null), [productName, setProductName] = useState<string | null>(null), [people, setPeople] = useState<readonly Person[] | null>(null), [approvers, setApprovers] = useState<ApproversView | null>(null);
  // The students an approver may link to, and the one chosen per request (the request's own named student first).
  const [students, setStudents] = useState<readonly StudentOption[]>([]), [chosen, setChosen] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true), [broken, setBroken] = useState(false), [pending, setPending] = useState(false), [message, setMessage] = useState<Message>(null);
  const [confirming, setConfirming] = useState<string | null>(null), [candidate, setCandidate] = useState("");
  const request = useRef<AbortController | null>(null), alive = useRef(true), gate = useRef(false), selectId = useId();
  const load = useCallback(async () => {
    request.current?.abort(); const controller = new AbortController(); request.current = controller;
    setLoading(true); setBroken(false);
    try {
      const [queue, everyone, chooser, options] = await Promise.all([accountsApi.requests(mode, controller.signal), admin ? accountsApi.people(controller.signal) : null, admin ? accountsApi.approvers(controller.signal) : null,
        accountsApi.students(mode, controller.signal).catch((): readonly StudentOption[] => [])]);
      if (controller.signal.aborted) return;
      setRequests(queue.requests); setProductName(queue.productName); setPeople(everyone); setApprovers(chooser); setStudents(options);
      setChosen(current => Object.fromEntries(queue.requests.map(row => [row.id, options.some(option => option.id === current[row.id]) ? current[row.id] : options.some(option => option.id === row.student?.id) ? row.student!.id : ""])));
      setCandidate(current => chooser?.candidates.some(row => row.tutorGrantId === current) ? current : chooser?.candidates[0]?.tutorGrantId ?? "");
    } catch (error) { if (!controller.signal.aborted) { setRequests(null); setBroken(true); serviceAuthorityFailed(statusOf(error)); } }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [mode, admin, serviceAuthorityFailed]);
  useEffect(() => registerReload(async () => { setConfirming(null); await load(); }), [registerReload, load]);
  useEffect(() => { alive.current = true; void load(); return () => { alive.current = false; request.current?.abort(); }; }, [load]);
  useEffect(() => { if (editing && (broken || !people?.some(row => row.id === editing))) closeName(); }, [editing, closeName, people, broken]);

  async function act(run: () => Promise<Message>, action: string) {
    if (gate.current) return;
    gate.current = true; setPending(true); setMessage(null);
    try { const next = await run(); if (alive.current) { setConfirming(null); setMessage(next); await load(); } }
    catch (error) { if (!alive.current) return; const status = statusOf(error); setConfirming(null); setMessage(failure(status, action)); refusedWrite(status); if (status === 404) await load(); }
    finally { gate.current = false; if (alive.current) setPending(false); }
  }
  const approve = (row: AccountRequest, studentId?: string) => act(async () => {
    const result = await accountsApi.approve(mode, row.id, studentId);
    const student = studentId ? students.find(option => option.id === studentId) : undefined;
    return result.ok ? { text: student ? `${row.name} is now linked to ${studentLabel(student)}. They’ll get one email saying so.` : `${row.name} now has an account. They’ll get one email saying so.`, tone: "status" }
      : { text: result.code === "admin-only" ? ADMIN_REAPPROVAL_LINE : result.code === "own-request" ? OWN_REQUEST_LINE : result.code === "identity-taken" ? IDENTITY_TAKEN_LINE : result.code === "already-linked" ? ALREADY_LINKED_LINE
        : "That person’s account is turned off here, so it can’t be approved. The request is kept.", tone: "alert" };
  }, "approve the request");
  const decline = (row: AccountRequest) => act(async () => { await accountsApi.decline(mode, row.id); return { text: "Request declined. Nothing was sent.", tone: "status" }; }, "decline the request");
  const end = (row: Person) => act(async () => { if (!row.memberId) return null; await accountsApi.endMember(row.memberId); return { text: `${row.name}’s membership has ended.`, tone: "status" }; }, "end the membership");
  /** Make tutor and Remove tutor: both need a fresh sign-in, so a 403 asks for one. */
  async function tutorAct(run: () => Promise<Message>, signIn: string, action: string) {
    if (gate.current) return;
    gate.current = true; setPending(true); setMessage(null);
    try {
      const next = await run();
      if (!alive.current) return;
      setConfirming(null); setMessage(next);
      await load();
    } catch (error) {
      if (!alive.current) return;
      const status = statusOf(error);
      setConfirming(null);
      setMessage(status === 403 ? { text: signIn, tone: "alert", signIn: true } : failure(status, action));
      refusedWrite(status);
      if (status === 404) await load();
    } finally { gate.current = false; if (alive.current) setPending(false); }
  }
  const makeTutor = (row: Person) => tutorAct(async () => {
    const result = await accountsApi.makeTutor(row.id);
    return result.ok ? { text: madeTutorLine(row.name), tone: "status" } : { text: alreadyTutorLine(row.name), tone: "alert" };
  }, MAKE_TUTOR_SIGN_IN, "make the tutor");
  const removeTutor = (row: Person) => tutorAct(async () => {
    const result = await accountsApi.removeTutor(row.id);
    return result.ok ? { text: removedTutorLine(row.name), tone: "status" } : { text: result.code === "self" ? SELF_TUTOR_LINE : notTutorLine(row.name), tone: "alert" };
  }, REMOVE_TUTOR_SIGN_IN, "remove the tutor");
  const remove = (id: string, name: string) => act(async () => { await accountsApi.removeApprover(id); return { text: `${name} no longer approves account requests.`, tone: "status" }; }, "remove the approver");
  async function add() {
    if (!candidate) return;
    if (gate.current) return;
    gate.current = true; setPending(true); setMessage(null);
    try {
      const result = await accountsApi.addApprover(candidate);
      if (!alive.current) return;
      setMessage(result.ok ? { text: "Approver added.", tone: "status" } : { text: result.code === "admin" ? "Admins already approve requests." : "That tutor already approves requests.", tone: "alert" });
      await load();
    } catch (error) {
      if (!alive.current) return;
      const status = statusOf(error);
      setMessage(status === 403 ? { text: "Sign in again to change approvers.", tone: "alert", signIn: true } : failure(status, "add the approver"));
      refusedWrite(status);
    } finally { gate.current = false; if (alive.current) setPending(false); }
  }

  // The student chooser reads soonest ceremony first.
  const byDate = [...students].sort((a, b) => a.ceremonyDate.localeCompare(b.ceremonyDate) || studentLabel(a).localeCompare(studentLabel(b)) || a.id.localeCompare(b.id));
  return <section className="role-workspace admin-workspace accounts-workspace">
    <PageHeader title={admin ? "Accounts" : "Link requests"} />{!admin && <DocumentTitle heading="Link requests" />}
    {productName && <p className="people-note">An account keeps a person’s saved readings, place in Learn to chant, preferred commentaries and settings. Everything else on <bdi dir="auto">{productName}</bdi> is open without one.</p>}
    {message && <p className={message.tone === "alert" ? "request-error roster-message" : "workspace-notice roster-message"} role={message.tone}>{message.text}</p>}
    {message?.signIn && <p><WorkspaceLink href="/account">Check account and sign in again</WorkspaceLink></p>}
    {loading && !requests ? <p role="status">Loading link requests…</p>
      : broken || !requests ? <div className="admin-state" role="alert"><p>Link requests couldn’t be loaded.</p><Button onClick={() => void load()}>Reload</Button></div>
      : <>
        <section className="people-card" {...(admin ? { "aria-labelledby": "accounts-requests" } : { "aria-label": "Link requests" })}><div className="people-card-head">{admin && <h2 id="accounts-requests">Link requests</h2>}
          <p>Approving links this person’s account to the student you choose. They’ll get one email saying so. Declining removes the request and sends nothing.</p>
          <p>{APPROVER_HELP_LINE}</p>
          <p data-testid="approver-parent-line">{APPROVER_PARENT_LINE}</p></div>
          {requests.length ? <ul className="people-list">{requests.map(row => <li key={row.id} className="people-row account-request-row">
            <span className="people-avatar" aria-hidden="true">{initial(row.name)}</span>
            <div className="people-body">
              <h3><bdi dir="auto">{row.name}</bdi></h3>
              {row.purpose && <p className="people-status"><bdi dir="auto">{row.purpose}</bdi></p>}
              <p className="people-status">{row.email && <><bdi dir="ltr">{row.email}</bdi> · </>}asked <time dateTime={row.requestedAt}>{day(row.requestedAt)}</time>{row.student && <> · asked for <bdi dir="auto">{studentLabel(row.student)}</bdi></>}</p>
            </div>
            <div className="people-actions">
              {confirming === `decline:${row.id}` ? <>
                <p className="field-help">Decline removes this request and sends nothing.</p>
                <button type="button" className="roster-action roster-danger" aria-label={`Decline request: ${row.name}`} disabled={pending} onClick={() => void decline(row)}>Decline request</button>
                <button type="button" className="roster-action" aria-label={`Keep request: ${row.name}`} disabled={pending} onClick={() => setConfirming(null)}>Keep</button>
              </> : <>
                {students.length > 0 && <label className="accounts-link-target"><span className="field-help">Student</span>
                  <select aria-label={`Student for: ${row.name}`} value={chosen[row.id] ?? ""} disabled={pending || confirming !== null} onChange={event => setChosen(current => ({ ...current, [row.id]: event.target.value }))}>
                    <option value="">Choose a student</option>
                    {byDate.map(option => <option key={option.id} value={option.id}>{studentLabel(option)} · {longDay(option.ceremonyDate)}</option>)}
                  </select></label>}
                <button type="button" className="roster-action" aria-label={`Approve and link: ${row.name}`} disabled={pending || confirming !== null || !chosen[row.id]} onClick={() => void approve(row, chosen[row.id])}>Approve and link</button>
                <button type="button" className="roster-action" aria-label={`Approve without linking: ${row.name}`} disabled={pending || confirming !== null} onClick={() => void approve(row)}>Approve without linking</button>
                <button type="button" className="roster-action people-danger" aria-label={`Decline: ${row.name}`} disabled={pending || confirming !== null} onClick={() => { setMessage(null); setConfirming(`decline:${row.id}`); }}>Decline</button>
              </>}
            </div>
          </li>)}</ul> : <p className="people-empty">No link requests are waiting.</p>}
        </section>
        {admin && people && <PeopleWithAccessCard people={people} confirming={confirming} pending={pending} sessionBinding={summary.sessionBinding} editing={editing} onNameOpen={openName} onNameClose={closeName}
          onConfirming={next => { setMessage(null); setConfirming(next); }} onMakeTutor={row => void makeTutor(row)} onRemoveTutor={row => void removeTutor(row)} onEnd={row => void end(row)}
          onNameSave={(id, name) => {
            closeName();
            setPeople(current => current?.map(person => person.id === id ? { ...person, name } : person) ?? null);
            setMessage({ text: "Name saved.", tone: "status" }); void load();
          }} />}
        {admin && approvers && <section className="people-card" aria-labelledby="accounts-approvers"><div className="people-card-head"><h2 id="accounts-approvers">Approvers</h2>
          <p>Admins approve requests. You can also choose tutors to approve them.</p></div>
          {approvers.designated.length ? <ul className="people-list">{approvers.designated.map(row => <li key={row.id} className="people-row">
            <span className="people-avatar" aria-hidden="true">{initial(row.name)}</span>
            <div className="people-body"><h3><bdi dir="auto">{row.name}</bdi></h3><p className="people-status">Tutor · approves account requests</p></div>
            <div className="people-actions"><button type="button" className="roster-action people-danger" aria-label={`Remove approver: ${row.name}`} disabled={pending} onClick={() => void remove(row.id, row.name)}>Remove</button></div>
          </li>)}</ul> : <p className="people-empty">No tutor approves requests yet.</p>}
          {approvers.candidates.length > 0 && <form className="accounts-add" onSubmit={event => { event.preventDefault(); void add(); }}>
            <label htmlFor={selectId}>Add an approver</label>
            <div className="accounts-add-row">
              <select id={selectId} value={candidate} disabled={pending} onChange={event => setCandidate(event.target.value)}>
                {approvers.candidates.map(row => <option key={row.tutorGrantId} value={row.tutorGrantId}>{row.name}</option>)}
              </select>
              <Button type="submit" disabled={pending || !candidate}>Add</Button>
            </div>
          </form>}
        </section>}
      </>}
  </section>;
}

type PeopleCardProps = Readonly<{ people: readonly Person[]; confirming: string | null; pending: boolean; sessionBinding: string; editing: string | null;
  onConfirming: (next: string | null) => void; onMakeTutor: (row: Person) => void; onRemoveTutor: (row: Person) => void; onEnd: (row: Person) => void;
  onNameOpen: (id: string, trigger: HTMLButtonElement) => void; onNameClose: () => void; onNameSave: (id: string, name: string) => void }>;
/**
 * People with access (2026-11-03 spec), admins only: everyone signed in here (a membership is made at first sign-in), their chips and since when. Make
 * tutor takes two steps, as End membership does, and is offered to anyone with a verified address who is not a tutor (a student may be
 * one too, SPEC-2.md). Remove tutor takes the same two steps on every row with the Tutor chip.
 */
export function PeopleWithAccessCard({ people, confirming, pending, sessionBinding, editing, onConfirming, onMakeTutor, onRemoveTutor, onEnd, onNameOpen, onNameClose, onNameSave }: PeopleCardProps) {
  return <section className="people-card" aria-labelledby="accounts-people" data-testid="people-with-access"><div className="people-card-head"><h2 id="accounts-people">{PEOPLE_HEADING}</h2>
    <p>{PEOPLE_INTRO}</p></div>
    {people.length ? <ul className="people-list">{people.map(row => <li key={row.id} className="people-row" data-testid="person-row">
      <span className="people-avatar" aria-hidden="true">{initial(row.name)}</span>
      <div className="people-body"><h3><bdi dir="auto">{row.name}</bdi></h3>
        <p className="people-status">{row.roles.length ? row.roles.map(role => <span key={role} className="roster-chip" data-role-chip={role}>{ROLE_CHIPS[role]}</span>) : <span className="roster-chip" data-role-chip="none">{SIGNED_IN_CHIP}</span>} {row.email && <><bdi dir="ltr" data-testid="person-email">{row.email}</bdi> · </>}{row.device && <><span data-testid="person-device">Signs in by device code</span> · </>}Since <time dateTime={row.since}>{day(row.since)}</time></p></div>
      <div className="people-actions">
        {confirming === `tutor:${row.id}` ? <>
          <button type="button" className="roster-action" aria-label={`Make tutor now: ${row.name}, ${row.email}`} disabled={pending} onClick={() => onMakeTutor(row)}>Make tutor now: {row.email}</button>
          <button type="button" className="roster-action" aria-label={`Keep as is: ${row.name}`} disabled={pending} onClick={() => onConfirming(null)}>Cancel</button>
        </> : confirming === `untutor:${row.id}` ? <>
          <button type="button" className="roster-action roster-danger" aria-label={row.email ? `Remove tutor now: ${row.name}, ${row.email}` : `Remove tutor now: ${row.name}`} disabled={pending} onClick={() => onRemoveTutor(row)}>Remove tutor now: {row.email ?? row.name}</button>
          <button type="button" className="roster-action" aria-label={`Keep as tutor: ${row.name}`} disabled={pending} onClick={() => onConfirming(null)}>Cancel</button>
        </> : confirming === `end:${row.id}` ? <>
          <button type="button" className="roster-action roster-danger" aria-label={`End membership now: ${row.name}`} disabled={pending} onClick={() => onEnd(row)}>End membership</button>
          <button type="button" className="roster-action" aria-label={`Keep membership: ${row.name}`} disabled={pending} onClick={() => onConfirming(null)}>Keep</button>
        </> : <>
          <EditNameButton name={row.name} expanded={editing === row.id} disabled={pending || confirming !== null || (editing !== null && editing !== row.id)} onOpen={trigger => onNameOpen(row.id, trigger)} />
          {row.email && !row.roles.includes("tutor") && <button type="button" className="roster-action" aria-label={`Make tutor: ${row.name}`} disabled={pending || confirming !== null} onClick={() => onConfirming(`tutor:${row.id}`)}>Make tutor</button>}
          {row.roles.includes("tutor") && <button type="button" className="roster-action people-danger" aria-label={`Remove tutor: ${row.name}`} disabled={pending || confirming !== null} onClick={() => onConfirming(`untutor:${row.id}`)}>Remove tutor</button>}
          {row.memberId && <button type="button" className="roster-action people-danger" aria-label={`End membership: ${row.name}`} disabled={pending || confirming !== null} onClick={() => onConfirming(`end:${row.id}`)}>End membership</button>}
        </>}
      </div>
      {editing === row.id && <DisplayNameEditor target={{ membershipId: row.id }} sessionBinding={sessionBinding} onCancel={onNameClose} onSave={next => onNameSave(row.id, next.name)} />}
    </li>)}</ul> : <p className="people-empty">{PEOPLE_EMPTY}</p>}
  </section>;
}

/** "3 link requests waiting · Review" for approvers, only while some wait. Quiet when none do or when it can't tell. */
export function AccountRequestsLine({ mode }: { mode: ApproverMode }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    accountsApi.summary(mode, controller.signal).then(value => { if (!controller.signal.aborted) setCount(value); }, () => { if (!controller.signal.aborted) setCount(0); });
    return () => controller.abort();
  }, [mode]);
  return count > 0 ? <p className="accounts-line"><WorkspaceLink href="/workspace/accounts">{linkRequestLine(count)} · Review</WorkspaceLink></p> : null;
}
