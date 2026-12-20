"use client";

import { useEffect, useRef, useState } from "react";
import type { AiTranslationRequest } from "../../../../lib/readings/ai-translation";
import { ReturnSignInLink } from "../../return-sign-in-link";
import { useIdentity } from "../../../site/identity-context";
import styles from "./commentary.module.css";

const enabled = process.env.NEXT_PUBLIC_AI_TRANSLATION_ENABLED === "true";

export function AiTranslation({ request, eligible }: { request: AiTranslationRequest; eligible: boolean }) {
  const identity = useIdentity();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);
  const turn = useRef(0);
  const inFlight = useRef(false);
  const key = JSON.stringify(request);
  const currentKey = useRef(key);
  currentKey.current = key;

  useEffect(() => {
    turn.current++;
    inFlight.current = false;
    setBusy(false);
    setText(null);
    setStatus(null);
  }, [key]);

  if (!enabled || !identity.crc || !eligible) return null;

  const send = async () => {
    if (busy || text || inFlight.current) return;
    const mine = ++turn.current;
    const requestKey = key;
    inFlight.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/study/translate", {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { "content-type": "application/json" }, body: JSON.stringify(request),
      });
      const value = response.ok ? await response.json() as { text?: unknown } : null;
      if (mine !== turn.current || requestKey !== currentKey.current) return;
      if (typeof value?.text === "string") setText(value.text);
      else setStatus(response.status);
    } catch {
      if (mine === turn.current && requestKey === currentKey.current) setStatus(503);
    } finally {
      if (mine === turn.current && requestKey === currentKey.current) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  };

  if (text) return <section className={styles.aiTranslation} aria-label="AI translation">
    <p role="status" className={styles.aiTranslationLabel}>AI translation · Unreviewed and may contain errors</p>
    <p>{text}</p>
  </section>;

  return <div className={styles.aiTranslation}>
    <button type="button" className={styles.aiTranslationButton} onClick={() => void send()} disabled={busy}>
      {busy ? "Translating…" : "Translate with AI"}
    </button>
    {status !== null && <p className={styles.aiTranslationStatus} role="status">
      {status === 401 ? <><ReturnSignInLink>Sign in</ReturnSignInLink> to translate.</>
        : status === 404 || status === 422 ? "Translation is not available for this text."
          : status === 409 ? "A translation is already in progress."
            : status === 429 ? "Translation limit reached. You can still read the original and open other sources."
              : <>Translation is unavailable right now. <button type="button" onClick={() => void send()}>Try again</button></>}
    </p>}
  </div>;
}
