"use client";

import { useEffect } from "react";
import { useWorkspace } from "../workspace/provider";
import { SETTINGS_PATH } from "../workspace/settings/navigation";
import { RedirectTo } from "./redirect-to";
import { MINE_HREF } from "./role-home";

/**
 * The retired More page (its rows are in Program's Settings and Guides now): an admin goes on to Settings, anyone else to My Readings, as before.
 * Settings is opened as a whole document, as every link to it is.
 */
export function MoreRedirect() {
  const { summary } = useWorkspace(), admin = summary.roles.includes("admin");
  useEffect(() => { if (admin) window.location.replace(SETTINGS_PATH); }, [admin]);
  return admin ? <section className="workspace-state" aria-busy="true"><p role="status">One moment.</p></section> : <RedirectTo href={MINE_HREF} />;
}
