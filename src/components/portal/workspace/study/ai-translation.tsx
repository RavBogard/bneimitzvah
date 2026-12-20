"use client";
import { useState } from "react";
import { useIdentity } from "../../../site/identity-context";
type Request = Readonly<{ ref: string; index: number; edition: string }>;
const enabled = process.env.NEXT_PUBLIC_AI_TRANSLATION_ENABLED === "true";
export function AiTranslation({ request, eligible }: { request: Request; eligible: boolean }) {
  const identity = useIdentity(), [busy, setBusy] = useState(false), [text, setText] = useState<string | null>(null), [status, setStatus] = useState<number | null>(null);
  if (!enabled || !identity.crc || !eligible) return null;
  const send = async () => { if (busy || text) return; setBusy(true); try { const response = await fetch("/api/study/translate", { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify(request) }); const value = response.ok ? await response.json() as { text?: unknown } : null; if (typeof value?.text === "string") setText(value.text); else setStatus(response.status); } catch { setStatus(503); } finally { setBusy(false); } };
  if (text) return <p data-ai-translation="">AI translation, unreviewed and may contain errors: {text}</p>;
  return <p><button type="button" onClick={() => void send()} disabled={busy}>{busy ? "Translating…" : "Translate with AI"}</button>{status === 401 ? " Sign in to translate." : status === 404 || status === 422 ? " Translation is not available for this text." : status === 409 ? " A translation is already in progress." : status === 429 ? " Translation limit reached." : status ? " Translation is unavailable right now." : ""}</p>;
}
