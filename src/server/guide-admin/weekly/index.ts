import behar from "./behar.json";
import beshalach from "./beshalach.json";
import bo from "./bo.json";
import emor from "./emor.json";
import kedoshim from "./kedoshim.json";
import kiTisa from "./ki-tisa.json";
import mishpatim from "./mishpatim.json";
import pekudei from "./pekudei.json";
import shemot from "./shemot.json";
import shmini from "./shmini.json";
import terumah from "./terumah.json";
import tetzaveh from "./tetzaveh.json";
import tzav from "./tzav.json";
import vaera from "./vaera.json";
import vayakhel from "./vayakhel.json";
import vayechi from "./vayechi.json";
import vayikra from "./vayikra.json";
import yitro from "./yitro.json";

/**
 * The fuller weekly guides, one reviewed file per portion (`<slug>.json`), each replacing that portion's entry in weekly-drafts.json. Imported
 * statically so they are bundled with the server like the drafts; a new file is listed here and its digest in scripts/repo-policy.mjs
 * (tests/app/weekly-sources.test.ts fails while a file in this directory is missing from either).
 */
export const WEEKLY_GUIDE_FILES: Readonly<Record<string, unknown>> = Object.freeze({ behar, beshalach, bo, emor, kedoshim, "ki-tisa": kiTisa, mishpatim, pekudei, shemot, shmini, terumah, tetzaveh, tzav, vaera, vayakhel, vayechi, vayikra, yitro });
