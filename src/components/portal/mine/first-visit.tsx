"use client";
// One first-visit line per role at the top of My Readings (2026-12-19, approved small gap; signed-in homes): plain and dismissible, and remembered on this
// device only. Nothing about the person is kept: the stored value is the role whose line was dismissed.
import { useEffect, useState } from "react";
import type { SessionSummary } from "../api";
import styles from "./shelf.module.css";

export const FIRST_VISIT_KEY = "crc-torah:first-visit/v1";
export type FirstVisitRole = "student" | "parent" | "tutor" | "member";

/** The words (house voice; the lead's call for the dismiss control, the lines are the plan's). */
export const FIRST_VISIT_STRINGS = Object.freeze({
  student: "Start with your reading. Each verse you mark Got it moves you along.",
  parent: (name: string) => `Open ${name}’s card to see this week and to practice together.`,
  parentNoName: "Open your child’s card to see this week and to practice together.",
  tutor: "Your students are under Program. Open one to add a lesson note.",
  member: "Find any reading and add it here to keep working on it.",
  dismiss: "Dismiss",
});

/** The role whose line shows: the student's own reading first, then a parent's, then a tutor's; an account with no role is a member. An admin alone has none (Needs you is home). */
export function firstVisitRole(roles: SessionSummary["roles"]): FirstVisitRole | null {
  if (roles.includes("student")) return "student";
  if (roles.includes("parent")) return "parent";
  if (roles.includes("tutor")) return "tutor";
  return roles.length === 0 ? "member" : null;
}

export function firstVisitLine(role: FirstVisitRole, childName: string | null): string {
  return role === "parent" ? childName ? FIRST_VISIT_STRINGS.parent(childName) : FIRST_VISIT_STRINGS.parentNoName : FIRST_VISIT_STRINGS[role];
}

function dismissedRole(): string | null { try { return window.localStorage.getItem(FIRST_VISIT_KEY); } catch { return null; } }

/** `childName`: a parent's first child (nearest ceremony) once the children are known; null or undefined (still loading) say "your child". */
export function FirstVisitLine({ roles, childName }: { roles: SessionSummary["roles"]; childName?: string | null }) {
  const role = firstVisitRole(roles);
  // My Readings is drawn in the browser only, once the session is known, so the device is asked on the first render: the line is there from the start and
  // nothing below it moves when it appears. A parent's line names the child once the children have answered.
  const [hidden, setHidden] = useState(() => typeof window === "undefined" || role === null || dismissedRole() === role);
  useEffect(() => { setHidden(role === null || dismissedRole() === role); }, [role]);
  if (!role || hidden) return null;
  const dismiss = () => { try { window.localStorage.setItem(FIRST_VISIT_KEY, role); } catch { /* It goes for this visit. */ } setHidden(true); };
  return <div className={styles.firstVisit} data-testid="first-visit" data-first-visit-role={role}>
    <p>{firstVisitLine(role, childName ?? null)}</p>
    <button type="button" className="button-text" onClick={dismiss} data-testid="first-visit-dismiss">{FIRST_VISIT_STRINGS.dismiss}</button>
  </div>;
}
