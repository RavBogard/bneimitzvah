"use client";
import { useEffect, useState } from "react";
import { emailApi } from "./api";

/**
 * Whether the congregation sends this account any portal email (Email settings is offered only then; while notifications are parked neither the
 * link nor an empty page appears). Null until the preferences read answers; a failed read counts as not offered. Asked only when `enabled`.
 */
export function useEmailOffered(enabled: boolean): boolean | null {
  const [offered, setOffered] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    emailApi.read(request.signal).then(options => { if (!request.signal.aborted) setOffered(options.some(option => option.offered)); }, () => { if (!request.signal.aborted) setOffered(false); });
    return () => request.abort();
  }, [enabled]);
  return offered;
}
