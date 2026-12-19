import beshalach from "./beshalach.json";
import bo from "./bo.json";
import mishpatim from "./mishpatim.json";
import shemot from "./shemot.json";
import terumah from "./terumah.json";
import tetzaveh from "./tetzaveh.json";
import vaera from "./vaera.json";
import vayechi from "./vayechi.json";
import yitro from "./yitro.json";

/**
 * The fuller weekly guides, one reviewed file per portion (`<slug>.json`), each replacing that portion's entry in weekly-drafts.json. Imported
 * statically so they are bundled with the server like the drafts; a new file is listed here and its digest in scripts/repo-policy.mjs
 * (tests/app/weekly-sources.test.ts fails while a file in this directory is missing from either).
 */
export const WEEKLY_GUIDE_FILES: Readonly<Record<string, unknown>> = Object.freeze({ beshalach, bo, mishpatim, shemot, terumah, tetzaveh, vaera, vayechi, yitro });
