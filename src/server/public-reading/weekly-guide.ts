import "server-only";
import weeklyDrafts from "../guide-admin/weekly-drafts.json";
import { WEEKLY_GUIDE_FILES } from "../guide-admin/weekly";
import { weeklyReadingSlug, weeklyStudyCatalog, weeklyStudyFullGuide, type WeeklyStudyGuide } from "../../lib/readings/weekly-sources";

/**
 * The weekly home's guide (Daniel, 2026-12-19: Claude's summaries and source picks show to everyone, labeled as not yet reviewed). The drafts are
 * a reviewed file in the repository (scripts/repo-policy.mjs pins its digest), checked once when the server starts; nothing here is per caller.
 * A fuller file in guide-admin/weekly/ (pinned the same way) replaces its portion's thin entry.
 */
const CATALOG = weeklyStudyCatalog(weeklyDrafts, WEEKLY_GUIDE_FILES);

/** The draft for one regular weekly portion, or null for any other slug. Throws when the catalog itself is malformed, so a bad deploy is a 503, never a partial guide. */
export function weeklyGuideFor(slug: string): WeeklyStudyGuide | null {
  if (!weeklyReadingSlug(slug)) return null;
  if (!CATALOG) throw new Error("Invalid weekly study catalog");
  return CATALOG[slug] ?? null;
}

/**
 * The guide the weekly home serves for one portion: a congregation's saved correction (migration 0068, saved through Claude) when there is
 * one and it still passes the repository files' own validator, otherwise the repository's guide. An invalid stored correction is never served.
 * A correction without a hook shows the repository's hook.
 */
export function weeklyGuideServed(slug: string, correction: unknown): Readonly<{ guide: WeeklyStudyGuide; source: "correction" | "repository" }> | null {
  const repository = weeklyGuideFor(slug);
  if (!repository) return null;
  const corrected = correction === null || correction === undefined ? null : weeklyStudyFullGuide(slug, correction);
  return corrected ? Object.freeze({ guide: withHook(corrected, repository), source: "correction" as const }) : Object.freeze({ guide: repository, source: "repository" as const });
}

/** A correction with no hook of its own (saved before hooks, or left out) keeps the repository file's hook; one that sets a hook keeps its own. */
export function withHook(guide: WeeklyStudyGuide, repository: WeeklyStudyGuide | null): WeeklyStudyGuide {
  return guide.hook !== undefined || repository?.hook === undefined ? guide : Object.freeze({ hook: repository.hook, ...guide });
}
