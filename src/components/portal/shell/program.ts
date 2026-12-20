// Program (2026-12-19, the whole-site rethink): the one sub-navigation at the top of every Program page. Where links live, not who may open a page:
// each page keeps its own guard and the server its own checks. Pure, so it is unit-tested without a browser.
import { ADMIN_STUDENTS_HREF, NEEDS_YOU_HREF, TUTOR_STUDENTS_HREF, type ProgramRole } from "../../site/places";
import { SETTINGS_PATH } from "../workspace/settings/navigation";

export type ProgramLink = Readonly<{ key: string; label: string; href: string; current: boolean; fullDocument?: boolean }>;
export type ProgramNavModel = Readonly<{ role: ProgramRole; primary: readonly ProgramLink[]; secondary: Readonly<{ label: string; links: readonly ProgramLink[] }> | null }>;

export const INVITATIONS_HREF = "/workspace/admin/invitations";
export const TUTORS_HREF = "/workspace/admin/tutors";
export const ACCOUNTS_HREF = "/workspace/accounts";
export const GUIDES_HREF = "/workspace/admin/guides";
export const SHARE_GUIDES_HREF = "/workspace/admin/guide-sharing";
export const EMAIL_HREF = "/workspace/email";
export const CLAUDE_HREF = "/workspace/claude";
export const VIEW_AS_HREF = "/preview";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
const isPeople = (path: string) => [INVITATIONS_HREF, TUTORS_HREF, ACCOUNTS_HREF].some(base => under(path, base));
const isGuides = (path: string) => under(path, GUIDES_HREF) || under(path, SHARE_GUIDES_HREF);
const isSettings = (path: string) => under(path, SETTINGS_PATH) || under(path, EMAIL_HREF) || under(path, CLAUDE_HREF) || under(path, "/workspace/more");
const isStudents = (path: string) => under(path, ADMIN_STUDENTS_HREF) || under(path, TUTOR_STUDENTS_HREF) || under(path, "/mine/learner");

/** The Program a person has: the admin's when they are an admin, else the tutor's, else none. */
export function programRole(roles: readonly string[]): ProgramRole | null {
  return roles.includes("admin") ? "admin" : roles.includes("tutor") ? "tutor" : null;
}

/** Whether a page is one of Program's, for this Program (Email settings is Program's only for the admin). */
export function programPage(role: ProgramRole, pathname: string): boolean {
  if (role === "admin") return pathname === NEEDS_YOU_HREF || under(pathname, "/workspace/admin") || isPeople(pathname) || isSettings(pathname) || isStudents(pathname);
  // Claude connections is a tutor's own setting, reached from Account (2026-12-20 review, item 11); it is Program's only for the admin, under Settings.
  return isStudents(pathname) || under(pathname, ACCOUNTS_HREF);
}

/**
 * The sub-navigation for a Program page, or null on any other page. Admin: Needs you, Students, People, Guides, Settings, with a second row inside
 * People, Guides and Settings. Tutor: Students, then Link requests for a tutor who approves them (a tutor's Claude connections is on Account,
 * 2026-12-20 review, item 11). `emailOffered`: Email shows in Settings only while the congregation sends portal email.
 */
export function programNav({ role, pathname, approver, emailOffered }: { role: ProgramRole | null; pathname: string; approver: boolean; emailOffered: boolean }): ProgramNavModel | null {
  if (!role || !programPage(role, pathname)) return null;
  const link = (key: string, label: string, href: string, current: boolean, fullDocument?: boolean): ProgramLink => ({ key, label, href, current, ...fullDocument ? { fullDocument } : {} });
  if (role === "tutor") return { role, secondary: null, primary: [
    link("students", "Students", TUTOR_STUDENTS_HREF, isStudents(pathname)),
    ...approver ? [link("requests", "Link requests", ACCOUNTS_HREF, under(pathname, ACCOUNTS_HREF))] : [],
  ] };
  const primary = [
    link("needs-you", "Needs you", NEEDS_YOU_HREF, pathname === NEEDS_YOU_HREF),
    link("students", "Students", ADMIN_STUDENTS_HREF, isStudents(pathname)),
    link("people", "People", INVITATIONS_HREF, isPeople(pathname)),
    link("guides", "Guides", GUIDES_HREF, isGuides(pathname)),
    // The congregation settings page asks for a whole document (it guards unsaved changes on leaving).
    link("settings", "Settings", SETTINGS_PATH, isSettings(pathname), true),
  ];
  const secondary = isPeople(pathname) ? { label: "People", links: [
    link("invitations", "Invitations", INVITATIONS_HREF, under(pathname, INVITATIONS_HREF)),
    link("tutors", "Tutors", TUTORS_HREF, under(pathname, TUTORS_HREF)),
    link("accounts", "Accounts", ACCOUNTS_HREF, under(pathname, ACCOUNTS_HREF)),
  ] } : isGuides(pathname) ? { label: "Guides", links: [
    link("guides", "Guides", GUIDES_HREF, under(pathname, GUIDES_HREF)),
    link("share", "Share guides", SHARE_GUIDES_HREF, under(pathname, SHARE_GUIDES_HREF)),
  ] } : isSettings(pathname) ? { label: "Settings", links: [
    link("congregation", "Congregation", SETTINGS_PATH, under(pathname, SETTINGS_PATH), true),
    ...emailOffered ? [link("email", "Email", EMAIL_HREF, under(pathname, EMAIL_HREF))] : [],
    link("claude", "Claude connections", CLAUDE_HREF, under(pathname, CLAUDE_HREF)),
    link("view-as", "View as", VIEW_AS_HREF, false, true),
  ] } : null;
  return { role, primary, secondary };
}
