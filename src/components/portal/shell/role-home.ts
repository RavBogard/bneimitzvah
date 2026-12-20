// Where each role lives, and which role a page that belongs to no one role (the front door, /workspace) takes the person to. Pure.
import type { Role } from "../api";
import { NEEDS_YOU_HREF, TUTOR_STUDENTS_HREF } from "../../site/places";

/** The shelf: the home of every non-admin role. */
export const MINE_HREF = "/mine";
/** Where a role's home is: My Readings for everyone but the admin, whose home is Program's first page, Needs you. */
export const rolePaths = { student: MINE_HREF, parent: MINE_HREF, tutor: MINE_HREF, admin: NEEDS_YOU_HREF } as const satisfies Record<Role, string>;
/** Where a role's own work is, for the Account page's list of roles: a tutor's is Program's Students. */
export const roleWorkPaths = { ...rolePaths, tutor: TUTOR_STUDENTS_HREF } as const satisfies Record<Role, string>;

/** Highest authority first: the role a page that belongs to no one role leads with, absent a remembered role. */
const priority: readonly Role[] = ["admin", "tutor", "parent", "student"];
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The role a page names for itself, so it can be remembered; null for a shared page. */
export function roleOfPath(pathname: string): Role | null {
  return under(pathname, "/workspace/student") ? "student" : under(pathname, "/workspace/parent") || under(pathname, "/workspace/practice") ? "parent"
    : under(pathname, "/workspace/tutor") ? "tutor" : under(pathname, "/workspace/admin") ? "admin" : null;
}

/** The role a page shows: a page that is one role's own names it; the rest keep the role the person was last in, else the highest. */
export function shellRole(pathname: string, roles: readonly Role[], remembered: Role | null): Role | null {
  if (!roles.length) return null;
  const named = roleOfPath(pathname);
  if (named && roles.includes(named)) return named;
  if (remembered && roles.includes(remembered)) return remembered;
  return priority.find(role => roles.includes(role)) ?? null;
}

/**
 * The role the front door and /workspace lead with: the role the person was last in (kept in page memory only), else the highest of
 * admin, tutor, parent, student. Null for an account with no role.
 */
export function homeRole(roles: readonly Role[], remembered: Role | null): Role | null {
  return shellRole("/", roles, remembered);
}

/** Where /workspace sends a person: the admin's Needs you when they are an admin, else My Readings (an account with no role too). */
export function workspaceDestination(roles: readonly Role[]): string {
  return roles.includes("admin") ? rolePaths.admin : MINE_HREF;
}
