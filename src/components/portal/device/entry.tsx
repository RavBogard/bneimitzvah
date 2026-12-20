"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PortalRequestError, requestPortal } from "../api";
import { signOutOfPortal } from "../sign-out";
import { SiteBar } from "../../site/site-bar";

const CODE_INPUT = /[^0-9A-Za-z]/g;
const CONFIRMATION = /^[0-9]{13}\.[A-Za-z0-9_-]{43}$/;
/** What the field keeps: letters and digits, upper case, grouped as "ABCDE FGHJK" while typing. */
const shaped = (value: string) => { const raw = value.replace(CODE_INPUT, "").toUpperCase().slice(0, 10); return raw.length > 5 ? `${raw.slice(0, 5)} ${raw.slice(5)}` : raw; };
const closed = (value: unknown, keys: readonly string[]): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) throw new PortalRequestError(503);
  return value as Record<string, unknown>;
};
function parseChecked(value: unknown): Readonly<{ name: string; confirmation: string }> {
  const row = closed(value, ["ok", "name", "confirmation"]);
  if (row.ok !== true || typeof row.name !== "string" || !row.name.trim() || row.name.length > 100 || /[\x00-\x1f\x7f]/.test(row.name)
    || typeof row.confirmation !== "string" || !CONFIRMATION.test(row.confirmation)) throw new PortalRequestError(503);
  return { name: row.name, confirmation: row.confirmation };
}
function parseRedeemed(value: unknown) {
  const row = closed(value, ["ok", "next"]);
  if (row.ok !== true || row.next !== "/mine") throw new PortalRequestError(503);
}
type Pending = Readonly<{ code: string; name: string; confirmation: string }>;

/**
 * `/device`: a child's device signs in with the one-time code a parent, tutor or the rabbi made, in two steps. A scanned QR brings the
 * code in the fragment; it is read once, taken out of the address at once, and only fills the field. Checking the code says whose device
 * this becomes; only the "Sign in as {name}" press redeems it, so a link alone never signs a browser in. Success opens My Readings.
 */
export function DeviceEntry() {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  // Whether this browser may be signed in now: unknown until the session check settles; anything but a plain 401 counts as signed in.
  const [pending, setPending] = useState<Pending | null>(null), [signedIn, setSignedIn] = useState<boolean | null>(null);
  const gate = useRef(false), field = useRef<HTMLInputElement>(null), confirm = useRef<HTMLButtonElement>(null);

  const failure = (error: unknown) => {
    const status = error instanceof PortalRequestError ? error.status : 503;
    return status === 400 ? "That code didn’t work. Check it, or ask for a new one." : status === 429 ? "Too many tries. Try again in an hour." : "The code couldn’t be checked. Try again.";
  };
  async function run(task: () => Promise<void>) {
    if (gate.current) return;
    gate.current = true; setBusy(true); setProblem("");
    try { await task(); } finally { gate.current = false; setBusy(false); }
  }
  function checkCode(value: string) {
    void run(async () => {
      try {
        const checked = parseChecked(await requestPortal("/api/device/check", { code: value }));
        setPending({ code: value, ...checked });
      } catch (error) { setProblem(failure(error)); setCode(""); }
    });
  }
  function redeem() {
    if (!pending) return;
    void run(async () => {
      try {
        // A browser that is signed in already is signed out of that account first, as the page says.
        if (signedIn !== false) await signOutOfPortal();
        parseRedeemed(await requestPortal("/api/device/redeem", { code: pending.code, confirmation: pending.confirmation }));
        window.location.replace("/mine");
        await new Promise(() => {});
      } catch (error) { setPending(null); setCode(""); setProblem(failure(error)); }
    });
  }
  function cancel() { setPending(null); setCode(""); setProblem(""); }

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    // The fragment leaves the address bar and history before anything else happens; the code only fills the field.
    if (fragment) {
      window.history.replaceState(window.history.state, "", window.location.pathname);
      try { setCode(shaped(decodeURIComponent(fragment))); } catch { /* Not a code. */ }
    }
    let live = true;
    requestPortal("/api/session").then(() => { if (live) setSignedIn(true); },
      (error: unknown) => { if (live) setSignedIn(!(error instanceof PortalRequestError && error.status === 401)); });
    return () => { live = false; };
  }, []);
  // After a refused code, or Cancel, the emptied field takes focus again once it is enabled; the confirm step focuses its button.
  useEffect(() => {
    if (busy) return;
    if (pending) { if (signedIn !== null) confirm.current?.focus(); }
    else if (problem) field.current?.focus();
  }, [busy, problem, pending, signedIn]);
  function submit(event: FormEvent) { event.preventDefault(); if (code.replace(" ", "").length) checkCode(code); }

  return <div className="portal-shell">
    <a className="skip-link" href="#device-main">Skip to main content</a>
    <SiteBar />
    <main id="device-main" className="entry-layout">
      <div className="entry-introduction"><h1>Sign in with a code</h1></div>
      <section className="entry-task" data-testid="device-entry" aria-labelledby="device-title" aria-busy={busy}>
        <h2 id="device-title">Device code</h2>
        {problem && <p className="request-error" role="alert" data-testid="device-problem">{problem}</p>}
        {pending ? <div data-testid="device-confirm">
          <p>This device will be signed in for <bdi dir="auto">{pending.name}</bdi>.</p>
          {signedIn === true && <p data-testid="device-signed-in">You are signed in now. Signing in as <bdi dir="auto">{pending.name}</bdi> signs this browser out of that account first.</p>}
          <button ref={confirm} type="button" className="button-primary" data-testid="device-confirm-sign-in" disabled={busy || signedIn === null} onClick={redeem}>
            {busy ? "Signing in…" : <>Sign in as <bdi dir="auto">{pending.name}</bdi></>}</button>
          <p><a href="/device" data-testid="device-cancel" onClick={event => { event.preventDefault(); cancel(); }}>Not <bdi dir="auto">{pending.name}</bdi>? Cancel</a></p>
        </div> : <form onSubmit={submit}>
          <label htmlFor="device-code">Enter the code from a parent, tutor or the rabbi</label>
          <input ref={field} id="device-code" name="code" type="text" autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text"
            required maxLength={11} value={code} onChange={event => setCode(shaped(event.target.value))} disabled={busy} translate="no" />
          <button type="submit" className="button-primary" data-testid="device-submit" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
        </form>}
      </section>
    </main>
  </div>;
}
