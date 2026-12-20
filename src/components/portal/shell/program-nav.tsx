"use client";

import { usePathname } from "next/navigation";
import type { SessionSummary } from "../api";
import { WorkspaceLink } from "../workspace/provider";
import { useEmailOffered } from "../workspace/email/offered";
import { programNav, programRole, type ProgramLink } from "./program";
import styles from "./program-nav.module.css";

/**
 * Program's one sub-navigation, at the top of every Program page (admin: Needs you, Students, People, Guides, Settings; tutor: Students). A row of
 * links that scrolls sideways on a narrow screen rather than wrapping into a wall; People, Guides and Settings add a second, smaller row. Links only:
 * every page keeps its own guard.
 */
export function ProgramNav({ summary }: { summary: SessionSummary }) {
  const pathname = usePathname(), role = programRole(summary.roles);
  const settings = role === "admin" && (pathname.startsWith("/workspace/admin/settings") || pathname.startsWith("/workspace/email") || pathname.startsWith("/workspace/claude"));
  const emailOffered = useEmailOffered(settings) === true;
  const model = programNav({ role, pathname, approver: summary.approver, emailOffered });
  if (!model) return null;
  const row = (links: readonly ProgramLink[], className: string) => <ul className={className}>{links.map(link => <li key={link.key}>
    <WorkspaceLink href={link.href} className={styles.link} fullDocument={link.fullDocument} aria-current={link.current ? "page" : undefined} data-program-link={link.key}>{link.label}</WorkspaceLink>
  </li>)}</ul>;
  return <nav className={styles.nav} aria-label="Program" data-program-nav={model.role} data-testid="program-nav">
    {row(model.primary, styles.primary)}
    {model.secondary && <div className={styles.secondaryWrap} role="group" aria-label={model.secondary.label}>{row(model.secondary.links, styles.secondary)}</div>}
  </nav>;
}
