"use client";
// Signed-in homes (2026-12-19, the whole-site rethink, step 3): one student page seen by role. Every role's address (/mine/reading, /mine/child/<id>,
// /workspace/tutor/<id>, /workspace/admin/students/<id>/reading) opens a short hub, a header and a card for each part, and each card opens its own
// part view on the same address (`?part=reading|lessons|service|honors|setup`) with a visible way back. The part only chooses which of the page's
// already-loaded sections is shown: it never chooses whose data loads, and nothing here reads or writes anything. Old deep links (#service-parts,
// #lessons, ?tab=honors, #student-setup) land on the matching part.
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import styles from "./student-hub.module.css";
import { WorkspaceLink } from "./provider";

export type HubPart = "reading" | "lessons" | "service" | "honors" | "setup";
export const HUB_PARTS: readonly HubPart[] = Object.freeze(["reading", "lessons", "service", "honors", "setup"]);

/** The hub's words (house voice; the lead's call): the child's name, never a pronoun. */
export const HUB_STRINGS = Object.freeze({
  reading: "Reading",
  lessons: "Lessons",
  service: "Service",
  honors: "Honors",
  setup: "Setup",
  booklet: "Print booklet",
  open: "Open",
  ownReading: "Your reading",
  readingOf: (name: string) => `${name}’s reading`,
  back: (name: string) => (name ? `Back to ${name}` : "Back"),
  /** A student's own part goes back to the student's home, My Readings (2026-12-20 review, item 8). */
  backOwn: "Back to My Readings",
  about: (name: string) => `About ${name}`,
  noReading: "No reading has been assigned yet.",
  exploring: "The full Torah portion, while the verses are chosen.",
  noLessons: "No lesson notes yet.",
  beforeNext: "Before next time",
  noService: "No service parts yet.",
  honorsLine: "Who takes part in the Beit Mitzvah.",
  setupAdmin: "Details, people and access, and the setup checklist.",
  setupTutor: "The setup checklist.",
  peopleAccess: "People and access",
  openHonors: "Open the honors form",
  familyHonors: "Family honors",
});

export const parsePart = (value: string | null | undefined): HubPart | null => value && (HUB_PARTS as readonly string[]).includes(value) ? value as HubPart : null;

/** The anchors and tab names older links carry, and the part each now opens. */
const ANCHOR_PARTS: Readonly<Record<string, HubPart>> = Object.freeze({
  "service-parts": "service", lessons: "lessons", "tutor-lesson-and-practice": "lessons", "student-setup": "setup", "family-honors": "honors",
  practice: "reading", "edit-verses": "reading",
});
const TAB_PARTS: Readonly<Record<string, HubPart>> = Object.freeze({ reading: "reading", service: "service", lessons: "lessons", honors: "honors" });

/**
 * The part an address asks for: `?part=` first, then an old `?tab=` (honors, service, lessons, reading), then an old anchor. `keepHash` is true for an
 * anchor the reading itself still acts on (#up-close…, #practice, #edit-verses), so it stays in the address for the reader to read.
 */
export function partFromLocation(search: string, hash: string): { part: HubPart | null; keepHash: boolean } {
  let params: URLSearchParams; try { params = new URLSearchParams(search); } catch { params = new URLSearchParams(); }
  const named = parsePart(params.get("part")); if (named) return { part: named, keepHash: true };
  const tab = params.get("tab"); if (tab && Object.hasOwn(TAB_PARTS, tab)) return { part: TAB_PARTS[tab], keepHash: false };
  let anchor = hash.replace(/^#/, ""); try { anchor = decodeURIComponent(anchor); } catch { /* the raw anchor */ }
  if (anchor === "up-close" || anchor.startsWith("up-close:")) return { part: "reading", keepHash: true };
  // A service lesson's "Your parts" link comes back to #service-parts?source=…&part=… (service-course/assigned-parts.ts): the anchor stays for the part's focus.
  if (anchor.startsWith("service-parts?")) return { part: "service", keepHash: true };
  if (Object.hasOwn(ANCHOR_PARTS, anchor)) return { part: ANCHOR_PARTS[anchor], keepHash: anchor === "practice" || anchor === "edit-verses" };
  return { part: null, keepHash: true };
}

/** This page's address with `part` set (or removed for the hub); an old `tab=` goes, and so does the anchor unless `hash` is given. */
export function partAddress(pathname: string, search: string, part: HubPart | null, hash = ""): string {
  let params: URLSearchParams; try { params = new URLSearchParams(search); } catch { params = new URLSearchParams(); }
  params.delete("tab"); params.delete("part");
  if (part) params.set("part", part);
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

function setAddress(address: string, push: boolean) {
  try { if (push) window.history.pushState(null, "", address); else window.history.replaceState(null, "", address); } catch { /* The address bar stays as it was; the view still changes. */ }
}

/**
 * Which part of the student page is shown, kept in the address. Opening a part pushes an address, so the browser's Back returns to the hub;
 * the visible Back link does the same in the other direction. Display state only: nothing is read when it changes.
 */
export function useHubPart(enabled: boolean) {
  // The router's address, not the window's: arriving by an in-app link (Back to student setup), the page is drawn before the address bar
  // changes. An anchor is read from the window only when the window is already at this page.
  const pathname = usePathname(), params = useSearchParams(), query = params?.toString() ?? "";
  const [part, setPart] = useState<HubPart | null>(() => {
    if (!enabled || typeof window === "undefined") return null;
    return partFromLocation(query ? `?${query}` : "", window.location.pathname === pathname ? window.location.hash : "").part;
  });
  // An old address (an anchor or ?tab=) is rewritten once to the part it named, so a reload or a shared link says the same. After the
  // router has written its own address (a passive effect runs after it).
  useEffect(() => {
    if (!enabled) return;
    const { pathname, search, hash } = window.location, asked = partFromLocation(search, hash);
    if (asked.part && parsePart(new URLSearchParams(search).get("part")) !== asked.part) setAddress(partAddress(pathname, search, asked.part, asked.keepHash ? hash : ""), false);
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const moved = () => setPart(partFromLocation(window.location.search, "").part);
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, [enabled]);
  const open = useCallback((next: HubPart | null) => {
    if (!enabled) return;
    if (partFromLocation(window.location.search, "").part !== next) setAddress(partAddress(window.location.pathname, window.location.search, next), true);
    setPart(next);
  }, [enabled]);
  return { part: enabled ? part : null, open };
}

/** The way-in and way-back marks, drawn rather than typed so every font shows them alike. */
function Chevron({ back = false }: { back?: boolean }) {
  return <svg className={back ? styles.backArrow : styles.cardArrow} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d={back ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/** A link that opens a part (or the hub) in place; a modified click opens the address in a new tab as any link would. */
export function PartLink({ part, onOpen, className, children, testId }: { part: HubPart | null; onOpen(part: HubPart | null): void; className?: string; children: ReactNode; testId?: string }) {
  const [href, setHref] = useState(part ? `?part=${part}` : "?");
  useEffect(() => { setHref(partAddress(window.location.pathname, window.location.search, part)); }, [part]);
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onOpen(part);
  };
  return <a href={href} className={className} onClick={click} data-testid={testId}>{children}</a>;
}

/** The hub's header: the name (the reading's, for the student), one line, then whatever the role adds (the staff lines, the student's next step). */
export function HubHeader({ title, line, children }: { title: ReactNode; line?: ReactNode; children?: ReactNode }) {
  return <header className={styles.header} data-testid="hub-header">
    <h1 id="hub-heading" className={styles.title} tabIndex={-1}>{title}</h1>
    {line && <p className={styles.line}>{line}</p>}
    {children}
  </header>;
}

/** The cards, in one list. */
export function HubCards({ label, children }: { label: string; children: ReactNode }) {
  return <ul className={styles.cards} aria-label={label} data-testid="hub-cards">{children}</ul>;
}

/** One card: its title opens the part; a short line from what the page already has; any actions of its own. */
export function HubCard({ part, onOpen, title, children, actions }: { part: HubPart; onOpen(part: HubPart | null): void; title: string; children?: ReactNode; actions?: ReactNode }) {
  return <li className={styles.card} data-testid={`hub-card-${part}`}>
    <h2 className={styles.cardTitle}><PartLink part={part} onOpen={onOpen} className={styles.cardLink} testId={`hub-open-${part}`}>{title}<Chevron /></PartLink></h2>
    {children && <div className={styles.cardBody}>{children}</div>}
    {actions && <div className={styles.cardActions}>{actions}</div>}
  </li>;
}

/** The slim bar over a part: the way back to the hub, and on the reading the name of whose reading it is. */
/** `home`: a page with no hub of its own (the student's) goes back to that address instead, by the guarded client link. */
export function PartBar({ back, label, onOpen, home }: { back: string; label?: ReactNode; onOpen(part: HubPart | null): void; home?: string }) {
  return <nav className={styles.bar} aria-label={typeof label === "string" ? label : back} data-testid="part-bar">
    {home ? <WorkspaceLink href={home} className={styles.back} data-testid="part-back"><Chevron back />{back}</WorkspaceLink>
      : <PartLink part={null} onOpen={onOpen} className={styles.back} testId="part-back"><Chevron back />{back}</PartLink>}
    {label && <span className={styles.barLabel}>{label}</span>}
  </nav>;
}

/** The places under the cards (Print booklet), as chips (2026-12-20 review, item 18). */
export function HubLinks({ children }: { children: ReactNode }) {
  return <div className={`chip-links ${styles.links}`}>{children}</div>;
}
