import shemot from "./shemot.json";
import vaera from "./vaera.json";
import vayechi from "./vayechi.json";

/**
 * The fuller weekly guides, one reviewed file per portion (`<slug>.json`), each replacing that portion's entry in weekly-drafts.json. Imported
 * statically so they are bundled with the server like the drafts; a new file is listed here and its digest in scripts/repo-policy.mjs
 * (tests/app/weekly-sources.test.ts fails while a file in this directory is missing from either).
 */
export const WEEKLY_GUIDE_FILES: Readonly<Record<string, unknown>> = Object.freeze({ shemot, vaera, vayechi });
