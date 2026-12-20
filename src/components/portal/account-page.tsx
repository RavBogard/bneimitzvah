"use client";
import { OwnPronounsSettings } from "./profile/pronouns";
import { AccountDisplayName } from "./profile/display-name";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseSession, PortalRequestError, requestPortal, roleNames, roleTasks, type Role, type SessionSummary } from "./api";
import { PortalEntry } from "./entry";
import { AccountRequest } from "./account-request";
import { InstallHint } from "./offline/install-hint";
import { ParentAccountDisclosure, PracticeDisclosure } from "./practice-visibility/disclosure";
import { READINGS_DISCLOSURE } from "../../lib/readings/disclosure";
import { rememberAdmin, rememberSignedIn, rememberTutor } from "./signed-in-hint";
import { signOutOfPortal } from "./sign-out";
import { homeRole, roleWorkPaths } from "./shell/role-home";
import { rememberedRole, rememberRole } from "./shell/role-memory";
import { workspaceApi } from "./workspace/api";
import { useEmailOffered } from "./workspace/email/offered";
import { programRole } from "./shell/program";
import { SiteBar } from "../site/site-bar";
import { Chip, List, ListRow, PageHeader } from "../ui";
import { parseDeviceSelf } from "./device/api";

/** A child's device: the child's name, whose device this is, and Sign out (which removes the device). Nothing that needs an address. */
export function DeviceAccountView({ name, signingOut, problem, onSignOut }: { name: string | null; signingOut: boolean; problem: string; onSignOut: () => void }) {
  return <>
    <PageHeader title="Account" description={name ?? undefined} />
    <section className="account-section" data-testid="device-account">
      {name && <p>This device is signed in for <bdi dir="auto">{name}</bdi></p>}
      {problem && <p className="request-error" role="alert">{problem}</p>}
      <button type="button" className="button-secondary" disabled={signingOut} onClick={onSignOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
    </section>
  </>;
}

/** 1.9 N23: the parent's own linked children, for the parent's practice-visibility line (asked only once the gate is open). */
const parentChildren = () => workspaceApi.students("parent");
const GUIDE = "https://www.centralreform.org/beit-mitzvah/";

/** `device`: this session is a child's device (2026-12-20), with the child's first name. */
type State = Readonly<{ kind: "loading" } | { kind: "signed-out" } | { kind: "ready"; summary: SessionSummary; device: Readonly<{ name: string | null }> | null }>;

/**
 * The signed-in Account, as a list of personal things only (2026-12-19, one menu): the name, the roles (each opening its own place), email
 * preferences while the congregation sends portal email, a tutor's Claude connections, help, Sign out. Congregation settings, the admin's Claude
 * connections, View as and link requests are Program's.
 */
export function AccountView({ summary, current, signingOut, problem, onRole, onSignOut, emailOffered = null }: { summary: SessionSummary; current: Role | null; signingOut: boolean; problem: string; onRole: (role: Role) => void; onSignOut: () => void;
  /** Whether the congregation offers this account any portal email; null until known. Email settings shows only once one is (while notifications are parked, neither the link nor an empty page). */
  emailOffered?: boolean | null }) {
  const { roles } = summary, student = roles.includes("student"), tutorOnly = programRole(roles) === "tutor";
  return <>
    <PageHeader title="Account" description="You’re signed in" />
    <AccountDisplayName key={summary.sessionBinding} sessionBinding={summary.sessionBinding} />
    {/* A one-role account has no Roles list (2026-11-16 walkthrough): the menu already leads to that role's home. */}
    {roles.length > 1 && <section className="account-section" aria-labelledby="account-roles">
      <h2 id="account-roles">Roles</h2>
      <List label="Roles" testId="account-roles">{roles.map(role => <ListRow key={role} title={roleNames[role]} meta={roleTasks[role]} href={roleWorkPaths[role]} onNavigate={() => onRole(role)} trailing={role === current ? <Chip tone="info">Current</Chip> : undefined} />)}</List>
    </section>}
    {/* A tutor's Claude connections is a personal setting (2026-12-20 review, item 11); the admin's is under Program's Settings. */}
    {(emailOffered === true || tutorOnly) && <section className="account-section">
      <List label="Your account">
        {emailOffered === true && <ListRow title="Email settings" meta="choose which portal emails you get" href="/workspace/email" />}
        {tutorOnly && <ListRow title="Claude connections" meta="the Claude apps connected as you" href="/workspace/claude" />}
      </List>
    </section>}
    <InstallHint place="account" />
    {student && <PracticeDisclosure place="account" />}
    <p className="field-help" role="note" data-readings-disclosure="account">{READINGS_DISCLOSURE}</p>
    {roles.includes("parent") && <ParentAccountDisclosure load={parentChildren} />}
    {roles.length > 0 && <section className="account-section"><List label="Help"><ListRow title="Need help?" href={GUIDE} external /></List></section>}
    {/* Never offered to a student, who already has an account (G20, 1.9 N20); an account with no role asks for one here. */}
    {roles.length === 0 && <section className="account-section" aria-labelledby="account-none"><h2 id="account-none">Your account</h2><AccountRequest level={3} />{!summary.saved && <p className="field-help">Received an invitation to a Beit Mitzvah? Open its email link while signed in.</p>}</section>}
    {roles.length > 0 && !summary.saved && !student && <section className="account-section"><AccountRequest level={3} /></section>}
    <section className="account-section">
      {problem && <p className="request-error" role="alert">{problem}</p>}
      <p className="field-help">Signing out removes your private reading and notes from this device’s screen. Use it on a shared phone or computer.</p>
      <button type="button" className="button-secondary" disabled={signingOut} onClick={onSignOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
    </section>
  </>;
}

/**
 * Account (`/account`). Signed in it is a list page, the home of roles: choosing a role remembers it (in page memory only) and opens its home.
 * Anything else, signed out or an access problem, is the sign-in form, which comes back here.
 */
export function AccountPage() {
  const [state, setState] = useState<State>({ kind: "loading" }), [signingOut, setSigningOut] = useState(false), [problem, setProblem] = useState("");
  const [current, setCurrent] = useState<Role | null>(null), controller = useRef<AbortController | null>(null), gate = useRef(false);
  // Email settings waits for the congregation to offer an email, from the same preferences read the page itself makes; a failed read keeps it hidden.
  const emailOffered = useEmailOffered(state.kind === "ready" && !state.device && state.summary.roles.length > 0);
  const check = useCallback(() => {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    void requestPortal("/api/session", undefined, request.signal).then(async value => {
      if (request.signal.aborted) return;
      const summary = parseSession(value);
      // Only a student-only account can be a child's device; asked before the page is drawn so the ordinary Account never shows first.
      const device = summary.roles.length === 1 && summary.roles[0] === "student"
        ? await requestPortal("/api/child-devices/self", undefined, request.signal).then(parseDeviceSelf).then(self => self.device ? { name: self.name } : null, () => null) : null;
      if (request.signal.aborted) return;
      rememberSignedIn(true); rememberAdmin(summary.roles.includes("admin")); rememberTutor(summary.roles.includes("tutor")); setCurrent(homeRole(summary.roles, rememberedRole())); setState({ kind: "ready", summary, device });
    }).catch(error => {
      if (request.signal.aborted) return;
      if (error instanceof PortalRequestError && error.status === 401) rememberSignedIn(false);
      setState({ kind: "signed-out" });
    });
  }, []);
  useEffect(() => {
    check();
    const visible = () => { if (document.visibilityState === "visible" && !gate.current) check(); };
    // A page restored from the back-forward cache (after signing out on a shared device) checks its session again.
    const restored = (event: PageTransitionEvent) => { if (event.persisted) check(); };
    // Returning to the window checks too (a sign-out made in another window leaves this one visible), as the sign-in page always has.
    document.addEventListener("visibilitychange", visible); window.addEventListener("focus", visible); window.addEventListener("pageshow", restored);
    return () => { controller.current?.abort(); document.removeEventListener("visibilitychange", visible); window.removeEventListener("focus", visible); window.removeEventListener("pageshow", restored); };
  }, [check]);

  if (state.kind === "signed-out") return <PortalEntry returnTo="/account" after={<InstallHint place="account" />} />;
  const roles = state.kind === "ready" ? state.summary.roles : [];
  async function signOut() {
    if (gate.current) return;
    gate.current = true; setSigningOut(true); setProblem("");
    try { await signOutOfPortal(); setState({ kind: "signed-out" }); }
    catch (error) {
      if (error instanceof PortalRequestError && error.status === 401) setState({ kind: "signed-out" });
      else setProblem("We couldn’t sign you out. Try again before leaving a shared device.");
    } finally { gate.current = false; setSigningOut(false); }
  }
  return <div className="portal-shell">
    <a className="skip-link" href="#account-main">Skip to main content</a>
    <SiteBar signedIn={state.kind === "ready" ? true : undefined} program={state.kind === "ready" ? programRole(roles) : undefined} />
    <main id="account-main" className="workspace-main account-main" aria-busy={state.kind === "loading"}>
      {state.kind === "loading" ? <><PageHeader title="Account" /><p role="status">One moment while we check your access.</p></>
        : state.device ? <DeviceAccountView name={state.device.name} signingOut={signingOut} problem={problem} onSignOut={() => void signOut()} />
        : <AccountView summary={state.summary} current={current} signingOut={signingOut} problem={problem} emailOffered={emailOffered} onRole={role => { rememberRole(role); setCurrent(role); }} onSignOut={() => void signOut()} />}
      {state.kind === "ready" && !state.device && <OwnPronounsSettings key={state.summary.sessionBinding} student={state.summary.roles.includes("student")} />}
    </main>
  </div>;
}
