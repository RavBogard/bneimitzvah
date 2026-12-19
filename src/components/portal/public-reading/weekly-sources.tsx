"use client";

import { useSyncExternalStore } from "react";
import { weeklySource } from "../../../lib/readings/weekly-sources";
import { adminHint, signedInHint } from "../signed-in-hint";
import styles from "./weekly-sources.module.css";

const subscribeToHint = (notify: () => void) => { window.addEventListener("storage", notify); return () => window.removeEventListener("storage", notify); };
const useSignedInHint = () => useSyncExternalStore(subscribeToHint, signedInHint, () => false);
const useAdminHint = () => useSyncExternalStore(subscribeToHint, adminHint, () => false);

function ExternalSource({ href, children }: { href: string; children: string }) {
  return <a href={href} target="_blank" rel="noreferrer" referrerPolicy="no-referrer">{children}<span className={styles.srOnly}> (opens in a new tab)</span></a>;
}

/** Small, local-only pointers to the week's independently maintained background material. */
export function WeeklySources({ slug }: { slug: string }) {
  const source = weeklySource(slug), signedIn = useSignedInHint(), admin = useAdminHint();
  if (!source) return null;
  return <nav className={styles.sources} aria-label="Weekly sources">
    <span className={styles.label}>On Chabad.org</span>
    <ExternalSource href={source.nutshell}>In a nutshell</ExternalSource>
    <ExternalSource href={source.aliyah}>Aliyah summary</ExternalSource>
    {signedIn && admin && <a className={styles.review} href={`/workspace/admin/guides?reading=${encodeURIComponent(slug)}`}>Review summary</a>}
  </nav>;
}
