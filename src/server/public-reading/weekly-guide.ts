import "server-only";
import weeklyDrafts from "../guide-admin/weekly-drafts.json";
import { WEEKLY_GUIDE_FILES } from "../guide-admin/weekly";
import { weeklyReadingSlug, weeklyStudyCatalog, type WeeklyStudyGuide } from "../../lib/readings/weekly-sources";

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
