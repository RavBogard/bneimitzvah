"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { weeklyStudyGuide, type WeeklyStudyGuide } from "../../../lib/readings/weekly-sources";
import { adminHint, signedInHint, subscribeToIdentityHint } from "../signed-in-hint";
import { gatedFetch } from "../workspace/session-gate";

let lifecycleVersion = 0;
let parked = false;
const visible = () => typeof document !== "undefined" && !parked && document.visibilityState === "visible";
const snapshot = () => `${signedInHint() && adminHint() && visible() ? "1" : "0"}:${lifecycleVersion}`;
/** A hidden or bfcache-restored tab must not keep a staff-only draft in its rendered state. */
const subscribe = (notify: () => void) => {
  const change = () => { lifecycleVersion += 1; notify(); };
  const hide = () => { parked = true; change(); };
  const resume = () => { parked = false; change(); };
  const stopHint = subscribeToIdentityHint(change);
  window.addEventListener("pagehide", hide); window.addEventListener("pageshow", resume); window.addEventListener("focus", resume);
  const visibility = () => document.visibilityState === "hidden" ? hide() : resume();
  window.addEventListener("visibilitychange", visibility);
  return () => { stopHint(); window.removeEventListener("pagehide", hide); window.removeEventListener("pageshow", resume); window.removeEventListener("focus", resume); window.removeEventListener("visibilitychange", visibility); };
};
const useEligibility = () => useSyncExternalStore(subscribe, snapshot, () => "0:0");

/** Fetches an unpublished weekly-study preview only while an administrator has deliberately opened it. */
export function useWeeklyStudy(slug: string, open: boolean) {
  const eligibility = useEligibility(), eligible = eligibility.startsWith("1:"), [guide, setGuide] = useState<WeeklyStudyGuide | null>(null), [guideEligibility, setGuideEligibility] = useState(""), [loading, setLoading] = useState(false), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0), [refresh, setRefresh] = useState(0);
  const current = useRef({ guide: null as WeeklyStudyGuide | null, eligibility: "" });
  useEffect(() => {
    if (!open || !eligible) return;
    const interval = window.setInterval(() => setRefresh(value => value + 1), 5 * 60_000);
    return () => clearInterval(interval);
  }, [open, eligible]);
  useEffect(() => {
    const controller = new AbortController(); let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; controller.abort(); }, 12_000), retain = refresh > 0 && current.current.guide !== null && current.current.eligibility === eligibility;
    if (!open || !eligible) { current.current = { guide: null, eligibility: "" }; setGuide(null); setGuideEligibility(""); setLoading(false); setFailed(false); clearTimeout(timeout); return () => controller.abort(); }
    if (!retain) { current.current = { guide: null, eligibility: "" }; setGuide(null); setGuideEligibility(""); }
    setLoading(true); setFailed(false);
    void (async () => {
      try {
        const response = await gatedFetch(`/api/admin/guides/weekly?reading=${encodeURIComponent(slug)}`, { credentials: "same-origin", cache: "no-store", redirect: "error", referrerPolicy: "same-origin", signal: controller.signal,
          headers: { accept: "application/json" } });
        if (!response.ok || !response.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new Error("weekly-study-unavailable");
        const body: unknown = await response.json();
        if (!body || typeof body !== "object" || Array.isArray(body) || (body as { ok?: unknown }).ok !== true || !Object.hasOwn(body, "guide")) throw new Error("weekly-study-invalid");
        const raw = (body as { guide: unknown }).guide, next = raw === null ? null : weeklyStudyGuide(raw);
        if (next === null && raw !== null) throw new Error("weekly-study-invalid");
        if (!controller.signal.aborted && signedInHint() && adminHint() && visible()) { current.current = { guide: next, eligibility }; setGuide(next); setGuideEligibility(eligibility); }
      } catch {
        if (!controller.signal.aborted || timedOut) { current.current = { guide: null, eligibility: "" }; setGuide(null); setGuideEligibility(""); setFailed(true); }
      } finally { clearTimeout(timeout); if (!controller.signal.aborted || timedOut) setLoading(false); }
    })();
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [slug, open, eligible, eligibility, attempt, refresh]);
  const retry = useCallback(() => setAttempt(value => value + 1), []);
  // Hide synchronously on any lifecycle or identity transition; the following effect aborts and erases the old result.
  return { guide: open && eligible && guideEligibility === eligibility ? guide : null, loading: open && eligible ? loading : false, failed: open && eligible ? failed : false, retry };
}
