"use client";

import { useSyncExternalStore } from "react";
import { adminHint, signedInHint, subscribeToIdentityHint } from "../signed-in-hint";
import styles from "./weekly-sources.module.css";

const useSignedInHint = () => useSyncExternalStore(subscribeToIdentityHint, signedInHint, () => false);
export const useAdminHint = () => useSyncExternalStore(subscribeToIdentityHint, adminHint, () => false);

/** The only weekly-source control is an authenticated admin's route to review generated material. */
export function WeeklySources({ slug }: { slug: string }) {
  const signedIn = useSignedInHint(), admin = useAdminHint();
  if (!signedIn || !admin) return null;
  return <nav className={styles.sources} aria-label="Weekly summaries"><a className={styles.review} href={`/workspace/admin/guides?reading=${encodeURIComponent(slug)}`}>Manage summaries</a></nav>;
}
