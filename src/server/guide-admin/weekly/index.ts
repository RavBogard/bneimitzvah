import achreiMot from "./achrei-mot.json";
import achreiMotKedoshim from "./achrei-mot-kedoshim.json";
import balak from "./balak.json";
import bamidbar from "./bamidbar.json";
import bechukotai from "./bechukotai.json";
import behaalotcha from "./behaalotcha.json";
import behar from "./behar.json";
import beharBechukotai from "./behar-bechukotai.json";
import bereshit from "./bereshit.json";
import beshalach from "./beshalach.json";
import bo from "./bo.json";
import chayeiSara from "./chayei-sara.json";
import chukat from "./chukat.json";
import chukatBalak from "./chukat-balak.json";
import devarim from "./devarim.json";
import eikev from "./eikev.json";
import emor from "./emor.json";
import haazinu from "./haazinu.json";
import kedoshim from "./kedoshim.json";
import kiTavo from "./ki-tavo.json";
import kiTeitzei from "./ki-teitzei.json";
import kiTisa from "./ki-tisa.json";
import korach from "./korach.json";
import lechLecha from "./lech-lecha.json";
import masei from "./masei.json";
import matot from "./matot.json";
import matotMasei from "./matot-masei.json";
import metzora from "./metzora.json";
import miketz from "./miketz.json";
import mishpatim from "./mishpatim.json";
import nasso from "./nasso.json";
import nitzavim from "./nitzavim.json";
import nitzavimVayeilech from "./nitzavim-vayeilech.json";
import noach from "./noach.json";
import pekudei from "./pekudei.json";
import pinchas from "./pinchas.json";
import reeh from "./reeh.json";
import shemot from "./shemot.json";
import shlach from "./shlach.json";
import shmini from "./shmini.json";
import shoftim from "./shoftim.json";
import tazria from "./tazria.json";
import tazriaMetzora from "./tazria-metzora.json";
import terumah from "./terumah.json";
import tetzaveh from "./tetzaveh.json";
import toldot from "./toldot.json";
import tzav from "./tzav.json";
import vaera from "./vaera.json";
import vaetchanan from "./vaetchanan.json";
import vayakhel from "./vayakhel.json";
import vayakhelPekudei from "./vayakhel-pekudei.json";
import vayechi from "./vayechi.json";
import vayeilech from "./vayeilech.json";
import vayera from "./vayera.json";
import vayeshev from "./vayeshev.json";
import vayetzei from "./vayetzei.json";
import vayigash from "./vayigash.json";
import vayikra from "./vayikra.json";
import vayishlach from "./vayishlach.json";
import yitro from "./yitro.json";

/**
 * The fuller weekly guides, one reviewed file per portion (`<slug>.json`), each replacing that portion's entry in weekly-drafts.json. Imported
 * statically so they are bundled with the server like the drafts; a new file is listed here and its digest in scripts/repo-policy.mjs
 * (tests/app/weekly-sources.test.ts fails while a file in this directory is missing from either).
 */
export const WEEKLY_GUIDE_FILES: Readonly<Record<string, unknown>> = Object.freeze({ "achrei-mot": achreiMot, "achrei-mot-kedoshim": achreiMotKedoshim, balak, bamidbar, bechukotai, behaalotcha, behar, "behar-bechukotai": beharBechukotai, bereshit, beshalach, bo, "chayei-sara": chayeiSara, chukat, "chukat-balak": chukatBalak, devarim, eikev, emor, haazinu, kedoshim, "ki-tavo": kiTavo, "ki-teitzei": kiTeitzei, "ki-tisa": kiTisa, korach, "lech-lecha": lechLecha, masei, matot, "matot-masei": matotMasei, metzora, miketz, mishpatim, nasso, nitzavim, "nitzavim-vayeilech": nitzavimVayeilech, noach, pekudei, pinchas, reeh, shemot, shlach, shmini, shoftim, tazria, "tazria-metzora": tazriaMetzora, terumah, tetzaveh, toldot, tzav, vaera, vaetchanan, vayakhel, "vayakhel-pekudei": vayakhelPekudei, vayechi, vayeilech, vayera, vayeshev, vayetzei, vayigash, vayikra, vayishlach, yitro });
