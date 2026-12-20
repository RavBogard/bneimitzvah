// One menu for everyone (2026-12-19, the whole-site rethink): the places every page carries, where each goes and which one is current.
// Pure, so it is unit-tested without a browser. The site bar draws this one list twice: in the bar from 1000px, in the bottom bar below it.
import { isSaturday, shabbatOnOrAfter, thisShabbat } from "../../lib/readings/public-shabbat";

export type Place = "week" | "readings" | "learn" | "mine" | "sign-in" | "program";
/** Who has a Program, and which one: the admin's opens on Needs you, the tutor's on Students. */
export type ProgramRole = "admin" | "tutor";
/** `short`: the bottom bar's label where the full one would take two lines (the place keeps `label` as its accessible name). */
export type PlaceItem = Readonly<{ key: Place; label: string; href: string; current: boolean; short?: string }>;

export const NEEDS_YOU_HREF = "/workspace/admin";
export const ADMIN_STUDENTS_HREF = "/workspace/admin/students";
export const TUTOR_STUDENTS_HREF = "/workspace/tutor";
export const PROGRAM_HREF: Readonly<Record<ProgramRole, string>> = Object.freeze({ admin: NEEDS_YOU_HREF, tutor: TUTOR_STUDENTS_HREF });

export const PLACE_LABELS: Readonly<Record<Place, string>> = Object.freeze({
  week: "This week", readings: "Readings", learn: "Learn", mine: "My Readings", "sign-in": "Sign in", program: "Program",
});
/** With Program the bottom bar has five places, and "My Readings" would wrap at 360px: there it says "Mine" (2026-12-20 review, item 10; approved). */
export const MINE_SHORT = "Mine";

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/** The pages of Program: the admin console, People, Settings and the tutor's students. */
export function programPath(pathname: string): boolean {
  return under(pathname, "/workspace/admin") || under(pathname, "/workspace/accounts") || under(pathname, "/workspace/claude") || under(pathname, "/workspace/more")
    || under(pathname, "/workspace/tutor") || under(pathname, "/mine/learner");
}

/**
 * Which place a page belongs to. `/` is This week (2026-12-20: it is this week's reading page). `/read` is This week only while it shows the current week's portion; another week, a holiday or chosen verses is
 * Readings, and a saved reading is My Readings. `search` is the address's query when it is known (null before the browser has it: plain This week).
 * Email settings is personal for everyone but the admin, for whom it is one of Program's settings. Account has no place: its icon marks it.
 */
export function currentPlace(pathname: string | null | undefined, search: string | null, program: ProgramRole | null = null, today: string | null = null): Place | null {
  const path = pathname ?? "";
  if (path === "/") return "week";
  if (path === "/read") {
    if (!search) return "week";
    let params: URLSearchParams;
    try { params = new URLSearchParams(search); } catch { return "readings"; }
    // The reader's own address rules (public-reading/urls.ts), read only as far as this needs: a saved reading, a named reading, verses, or a week.
    if (params.has("saved")) return "mine";
    if (params.has("reading") || params.has("ref") || params.get("kind") === "haftarah") return "readings";
    const date = params.get("date");
    if (date === null) return "week";
    let shown: string | null = null, current: string | null = today;
    try { shown = /^\d{4}-\d{2}-\d{2}$/.test(date) ? isSaturday(date) ? date : shabbatOnOrAfter(date) : null; } catch { shown = null; }
    if (!current) { try { current = thisShabbat(); } catch { current = null; } }
    return shown === null || shown === current ? "week" : "readings";
  }
  if (under(path, "/readings") || under(path, "/recordings")) return "readings";
  if (under(path, "/learn") || under(path, "/trope-chart")) return "learn";
  // Claude connections is Program's for the admin and a tutor's own setting on Account (2026-12-20 review, item 11).
  if (under(path, "/workspace/claude")) return program === "admin" ? "program" : null;
  if (programPath(path)) return program ? "program" : under(path, "/mine") ? "mine" : null;
  if (under(path, "/workspace/email")) return program === "admin" ? "program" : null;
  if (under(path, "/mine") || under(path, "/workspace/student") || under(path, "/workspace/parent") || under(path, "/workspace/practice")) return "mine";
  if (under(path, "/sign-in")) return "sign-in";
  return null;
}

/** The places, in order: This week, Readings, Learn, My Readings or Sign in, then Program for staff and tutors. */
export function placesFor({ signedIn, program, pathname, search, today = null }: { signedIn: boolean; program: ProgramRole | null; pathname: string | null | undefined; search: string | null; today?: string | null }): PlaceItem[] {
  const staff = signedIn ? program : null, current = currentPlace(pathname, search, staff, today);
  const item = (key: Place, href: string): PlaceItem => ({ key, label: PLACE_LABELS[key], href, current: current === key, ...key === "mine" && staff ? { short: MINE_SHORT } : {} });
  return [
    item("week", "/"), item("readings", "/readings"), item("learn", "/learn"),
    signedIn ? item("mine", "/mine") : item("sign-in", "/sign-in"),
    ...staff ? [item("program", PROGRAM_HREF[staff])] : [],
  ];
}

/**
 * Whether the on-screen keyboard is open: a text field has focus and the visible viewport has lost a large part of the
 * window's height. Either alone is not enough (a short window, or a field focused with a hardware keyboard).
 */
export function keyboardIsOpen({ layoutHeight, visibleHeight, textFieldFocused }: { layoutHeight: number; visibleHeight: number; textFieldFocused: boolean }): boolean {
  if (!textFieldFocused || !(layoutHeight > 0) || !(visibleHeight > 0)) return false;
  return layoutHeight - visibleHeight > Math.max(120, layoutHeight * 0.15);
}
const NON_TEXT_INPUTS = new Set(["button", "checkbox", "radio", "range", "color", "file", "image", "reset", "submit", "hidden"]);
/** A field a person types into (so one that raises a keyboard). */
export function isTextField(node: Element | null): boolean {
  if (!node) return false;
  if (node instanceof HTMLTextAreaElement) return !node.readOnly && !node.disabled;
  if (node instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(node.type) && !node.readOnly && !node.disabled;
  return node instanceof HTMLElement && node.isContentEditable;
}

/**
 * The bottom bar on a page with the reader's dock: it steps away while the reader scrolls down the text and comes back on any scroll up, near the
 * top, or at the foot of the page. `delta` is the scroll since the last decision; small movements change nothing.
 */
export function placesHidden({ hidden, delta, scrollY, atFoot }: { hidden: boolean; delta: number; scrollY: number; atFoot: boolean }): boolean {
  if (scrollY < 64 || atFoot) return false;
  if (delta > 12) return true;
  if (delta < -12) return false;
  return hidden;
}
