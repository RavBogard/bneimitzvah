"use client";

import { Suspense, useEffect, useLayoutEffect, useState, useSyncExternalStore, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BetaMark } from "./beta-mark";
import { markImage, useIdentity } from "./identity-context";
import { ReturnSignInLink } from "../portal/return-sign-in-link";
import { adminHint, signedInHint, subscribeToIdentityHint, tutorHint } from "../portal/signed-in-hint";
import { isTextField, keyboardIsOpen, placesFor, placesHidden, type Place, type PlaceItem, type ProgramRole } from "./places";

/**
 * The site row and the one menu (2026-12-19, the whole-site rethink): every page, signed in or out, carries the same places in the same
 * position: This week, Readings, Learn, My Readings or Sign in, and Program for staff and tutors. From 1000px they sit in this bar, labels
 * always shown, then the account icon. Below 1000px the bar keeps the brand, Beta and the account icon, and the places move to a bottom
 * bar, an icon above each label. One list (`placesFor`) drives both.
 *
 * `minimal` mode (an invitation, Connect Claude, unsubscribe, the print sheet and booklet, the offline shelf): the brand and Beta only,
 * with no places; a print page adds a visible Back link (`backLink`).
 */
export type SiteBarMode = "site" | "minimal";
export type { Place, ProgramRole };

/**
 * The brand mark: Siona Benjamin's CRC floor as a 28px disc (DESIGN.md, Brand mark). Decoration, so the brand link keeps the name
 * "CRC Torah"; the width and height are set so the bar does not shift while it loads. The 2x file serves dense screens.
 */
export function BrandMark() {
  // The mark is CRC's floor only on CRC's origins; a fork shows its own file or no mark at all.
  const image = markImage(useIdentity().logo, "small");
  if (!image) return null;
  // eslint-disable-next-line @next/next/no-img-element -- a 28px disc from public/brand; next/image would add a resizing hop for two fixed files
  return <img className="site-bar-mark" src={image.src} srcSet={image.srcSet} width={28} height={28} alt="" decoding="async" />;
}

const draw = (children: ReactElement) => <svg className="site-place-icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">{children}</svg>;
/** The bookmark icon My Readings draws (decoration; the place is named "My Readings"). */
export function BookmarkIcon() { return draw(<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4.5L6 21V4.5a1 1 0 0 1 1-1z" />); }
/** Each place's icon: decoration beside its label. */
const PLACE_ICONS: Readonly<Record<Place, ReactElement>> = {
  week: draw(<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
  readings: draw(<path d="M3.5 5.5c3-1 5.8-.7 8.5 1.2 2.7-1.9 5.5-2.2 8.5-1.2v13c-3-1-5.8-.7-8.5 1.2-2.7-1.9-5.5-2.2-8.5-1.2zM12 6.7v13" />),
  learn: draw(<><path d="M9 17.5V5.5l10-2v12" /><circle cx="6.5" cy="17.5" r="2.5" /><circle cx="16.5" cy="15.5" r="2.5" /></>),
  mine: <BookmarkIcon />,
  "sign-in": draw(<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l4-4-4-4M14 12H3.5" />),
  program: draw(<><circle cx="8.5" cy="8" r="3" /><circle cx="16" cy="9" r="2.5" /><path d="M2.5 19c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5M15 14.8c2.7-.2 4.6 1.2 5.5 4.2" /></>),
};

/** The person icon the Account control draws (decoration; the control is named "Account"). The session carries no name, so there is no initial to show. */
export function PersonIcon() {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4.5 20.5c.8-4 3.6-6 7.5-6s6.7 2 7.5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

/** This browser's "last seen signed in" hints (the same ones the reader's Save uses). The server and the first client render say signed out; the hint replaces it after hydration. */
const useSignedInHint = () => useSyncExternalStore(subscribeToIdentityHint, signedInHint, () => false);
const useProgramHint = (): ProgramRole | null => useSyncExternalStore(subscribeToIdentityHint, () => adminHint() ? "admin" : tutorHint() ? "tutor" : null, () => null);

export type SiteBarProps = Readonly<{
  mode?: SiteBarMode;
  /** Known signed-in state, when the page has checked it. Left out, the browser's hint decides. */
  signedIn?: boolean;
  /** Known Program (admin or tutor, or null for neither), when the page has checked it. Left out, the browser's hint decides. Only shown signed in. */
  program?: ProgramRole | null;
  /** The way back from Sign in, read when the link is used (the reader's own place). Left out, the address bar. */
  back?: () => string | null;
  /** A page that guards leaving (the workspace) takes over a link's click. */
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
  /** The tenant's product name on a page that shows one; otherwise "CRC Torah". */
  productName?: string | null;
  className?: string;
  /** For a test; a page leaves it out and the address decides. */
  pathname?: string | null;
  /** A minimal page's way back (the print sheet and the booklet): the page it came from, else this address. */
  backLink?: string;
}>;

function SiteBarWithSearch(props: SiteBarProps & { signedIn: boolean; program: ProgramRole | null }) {
  const search = useSearchParams();
  return <SiteBarView {...props} search={search.toString()} />;
}

export function SiteBar(props: SiteBarProps) {
  const path = usePathname(), hint = useSignedInHint(), programHint = useProgramHint();
  const resolved = { ...props, pathname: props.pathname !== undefined ? props.pathname : path, signedIn: props.signedIn ?? hint, program: props.program !== undefined ? props.program : programHint };
  // The query decides only whether /read shows this week; a statically rendered page reads it in the browser, and until then the bar is drawn without it.
  return <Suspense fallback={<SiteBarView {...resolved} search={null} />}><SiteBarWithSearch {...resolved} /></Suspense>;
}

type PreviewLinks = Readonly<{ href: string; navigate(destination: string): void }>;

export function SiteBarView({ mode = "site", signedIn = false, program = null, back, onNavigate, productName, className, pathname, previewLinks, search = null, backLink }: SiteBarProps & { signedIn: boolean; previewLinks?: PreviewLinks; search?: string | null }) {
  const identity = useIdentity(), name = productName ?? identity.productName;
  const destination = (href: string) => ({
    href: previewLinks?.href ?? href,
    onClick: previewLinks ? (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      previewLinks.navigate(href);
    } : onNavigate ? (event: MouseEvent<HTMLAnchorElement>) => onNavigate(event, href) : undefined,
  });
  const places = mode === "site" ? placesFor({ signedIn, program, pathname, search }) : [];
  const place = (item: PlaceItem, where: "top" | "bottom") => {
    // The bottom bar's short label (Mine) keeps the place's full name for assistive technology.
    const short = where === "bottom" && item.short ? item.short : null;
    const inner = <>{where === "bottom" && PLACE_ICONS[item.key]}<span className="site-place-label" aria-hidden={short ? true : undefined}>{short ?? item.label}</span></>;
    const common = { className: "site-place", "aria-current": item.current ? "page" as const : undefined, ...short ? { "aria-label": item.label } : {} };
    return <li key={item.key} className="site-place-item" data-place={item.key}>
      {item.key === "sign-in" && !previewLinks ? <ReturnSignInLink {...common} back={back}>{inner}</ReturnSignInLink> : <a {...common} {...destination(item.href)}>{inner}</a>}
    </li>;
  };
  return <>
    <header className={`portal-header app-bar site-bar${className ? ` ${className}` : ""}`} data-site-bar={mode}>
      <div className="portal-brand-group"><a className="portal-brand" data-testid="site-brand" {...destination("/")}><BrandMark />{mode === "site" && signedIn ? <span className="site-bar-name">{name}</span> : name}</a><BetaMark /></div>
      {mode === "minimal" && backLink && <BackLink fallback={backLink} />}
      {mode === "site" && <div className="site-bar-end" data-signed-in={signedIn ? "" : undefined}>
        <nav className="site-places site-places-top" aria-label="Site" data-site-places="top"><ul className="site-places-list">{places.map(item => place(item, "top"))}</ul></nav>
        {/* The Account control: a round person button at the right of every signed-in page (the session has no name to take an initial from). */}
        {signedIn && <a className="site-bar-account" data-testid="account-button" {...destination("/account")} aria-label="Account" aria-current={pathname === "/account" ? "page" : undefined}><PersonIcon /></a>}
      </div>}
    </header>
    {mode === "site" && <BottomPlaces>{places.map(item => place(item, "bottom"))}</BottomPlaces>}
  </>;
}

/** True while the on-screen keyboard is open: the bottom bar steps out of the way of a field being typed in, and only then. */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    const check = () => setOpen(keyboardIsOpen({ layoutHeight: window.innerHeight, visibleHeight: viewport?.height ?? window.innerHeight, textFieldFocused: isTextField(document.activeElement) }));
    // The viewport settles a moment after focus moves, so a focus change is checked again once it has.
    const soon = () => { check(); window.setTimeout(check, 250); };
    check();
    viewport?.addEventListener("resize", check); window.addEventListener("focusin", soon); window.addEventListener("focusout", soon);
    return () => { viewport?.removeEventListener("resize", check); window.removeEventListener("focusin", soon); window.removeEventListener("focusout", soon); };
  }, []);
  return open;
}

/** A page with the reader's docked tools (the passage toolbar), which the bottom bar makes room for. */
const dockShown = () => document.querySelector(".reading-passage-layout > .reading-toolbar:not([data-hidden]), [data-testid='reading-tabs']") !== null;

/**
 * The bottom bar below 1000px. It measures itself: `--site-places-h` is the room the page keeps at its foot, and `--shell-bar-h` is where the
 * reader's dock sits (directly above the bar while it shows). On a page with the dock the bar steps away while the reader scrolls down and
 * returns on a scroll up, so the two never stack into a wall; it slides only where motion is welcome. It hides while the keyboard is open.
 */
function BottomPlaces({ children }: { children: ReactNode }) {
  const keyboard = useKeyboardOpen(), [hidden, setHidden] = useState(false), [bar, setBar] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let last = window.scrollY, state = false;
    const onScroll = () => {
      const y = window.scrollY, delta = y - last;
      if (Math.abs(delta) < 12 && y >= 64) return;
      last = y;
      const atFoot = window.innerHeight + y >= document.documentElement.scrollHeight - 8;
      const next = dockShown() && window.matchMedia("(max-width: 999.98px)").matches ? placesHidden({ hidden: state, delta, scrollY: y, atFoot }) : false;
      if (next !== state) { state = next; setHidden(next); }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const away = hidden || keyboard;
  useLayoutEffect(() => {
    if (!bar) return;
    const root = document.documentElement;
    const measure = () => {
      const height = bar.offsetHeight;
      if (height) { root.style.setProperty("--site-places-h", `${height}px`); root.style.setProperty("--shell-bar-h", away ? "0px" : `${height}px`); }
      else { root.style.removeProperty("--site-places-h"); root.style.removeProperty("--shell-bar-h"); }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return () => { root.style.removeProperty("--site-places-h"); root.style.removeProperty("--shell-bar-h"); };
    const observer = new ResizeObserver(measure); observer.observe(bar);
    return () => { observer.disconnect(); root.style.removeProperty("--site-places-h"); root.style.removeProperty("--shell-bar-h"); };
  }, [bar, away]);
  return <nav ref={setBar} className="site-places site-places-bottom" aria-label="Site" data-site-places="bottom" data-away={away ? "" : undefined} data-testid="bottom-bar">
    <ul className="site-places-list">{children}</ul>
  </nav>;
}

/**
 * The print sheet's and the booklet's way back. It goes back in this tab when the person came from a page of this site, else to `fallback`;
 * a modified click opens `fallback` as any link does.
 */
function BackLink({ fallback }: { fallback: string }) {
  return <a className="site-bar-back" data-testid="site-back" href={fallback} onClick={event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    let within = false;
    try { within = window.history.length > 1 && !!document.referrer && new URL(document.referrer).origin === window.location.origin; } catch { within = false; }
    if (!within) return;
    event.preventDefault(); window.history.back();
  }}>Back</a>;
}
