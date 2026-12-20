"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PortalRequestError, requestPortal } from "../api";
import { SiteBar } from "../../site/site-bar";

const CODE_INPUT = /[^0-9A-Za-z]/g;
/** What the field keeps: letters and digits, upper case, grouped as "ABCDE FGHJK" while typing. */
const shaped = (value: string) => { const raw = value.replace(CODE_INPUT, "").toUpperCase().slice(0, 10); return raw.length > 5 ? `${raw.slice(0, 5)} ${raw.slice(5)}` : raw; };
function parseRedeemed(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2 || (value as { ok?: unknown }).ok !== true || (value as { next?: unknown }).next !== "/mine")
    throw new PortalRequestError(503);
}

/**
 * `/device`: a child's device signs in with the one-time code a parent, tutor or the rabbi made. A scanned QR brings the code in the fragment;
 * it is read once, taken out of the address at once, and sent only in the POST body. Success opens My Readings.
 */
export function DeviceEntry() {
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const gate = useRef(false), field = useRef<HTMLInputElement>(null);

  async function redeem(value: string) {
    if (gate.current) return;
    gate.current = true; setBusy(true); setProblem("");
    try {
      parseRedeemed(await requestPortal("/api/device/redeem", { code: value }));
      window.location.replace("/mine");
      return;
    } catch (error) {
      const status = error instanceof PortalRequestError ? error.status : 503;
      setProblem(status === 400 ? "That code didn’t work. Check it, or ask for a new one." : status === 429 ? "Too many tries. Try again in an hour." : "The code couldn’t be checked. Try again.");
      setCode("");
    }
    gate.current = false; setBusy(false);
  }
  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (!fragment) return;
    // The fragment leaves the address bar and history before anything else happens.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    let value = "";
    try { value = shaped(decodeURIComponent(fragment)); } catch { return; }
    if (value.replace(" ", "").length === 10) void redeem(value);
    // Runs once, on arrival: redeem only reads refs and setters.
  }, []);
  // After a refused code the emptied field takes focus again, once it is enabled.
  useEffect(() => { if (!busy && problem) field.current?.focus(); }, [busy, problem]);
  function submit(event: FormEvent) { event.preventDefault(); if (code.replace(" ", "").length) void redeem(code); }

  return <div className="portal-shell">
    <a className="skip-link" href="#device-main">Skip to main content</a>
    <SiteBar />
    <main id="device-main" className="entry-layout">
      <div className="entry-introduction"><h1>Sign in with a code</h1></div>
      <section className="entry-task" data-testid="device-entry" aria-labelledby="device-title" aria-busy={busy}>
        <h2 id="device-title">Device code</h2>
        {problem && <p className="request-error" role="alert" data-testid="device-problem">{problem}</p>}
        <form onSubmit={submit}>
          <label htmlFor="device-code">Enter the code from a parent, tutor or the rabbi</label>
          <input ref={field} id="device-code" name="code" type="text" autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} inputMode="text"
            required maxLength={11} value={code} onChange={event => setCode(shaped(event.target.value))} disabled={busy} translate="no" />
          <button type="submit" className="button-primary" data-testid="device-submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
      </section>
    </main>
  </div>;
}
