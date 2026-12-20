/**
 * Each weekly portion's Hebrew name, pointed, by its slug in named-readings.ts: the home shows it beside the portion's name in the reading face
 * (2026-12-20, the home). Names only, as every printed Humash heads its portions; a combined portion joins its two names with a maqaf.
 */
export const PARASHAH_HEBREW: Readonly<Record<string, string>> = Object.freeze({
  bereshit: "בְּרֵאשִׁית", noach: "נֹחַ", "lech-lecha": "לֶךְ־לְךָ", vayera: "וַיֵּרָא", "chayei-sara": "חַיֵּי שָׂרָה", toldot: "תּוֹלְדֹת",
  vayetzei: "וַיֵּצֵא", vayishlach: "וַיִּשְׁלַח", vayeshev: "וַיֵּשֶׁב", miketz: "מִקֵּץ", vayigash: "וַיִּגַּשׁ", vayechi: "וַיְחִי",
  shemot: "שְׁמוֹת", vaera: "וָאֵרָא", bo: "בֹּא", beshalach: "בְּשַׁלַּח", yitro: "יִתְרוֹ", mishpatim: "מִשְׁפָּטִים", terumah: "תְּרוּמָה",
  tetzaveh: "תְּצַוֶּה", "ki-tisa": "כִּי תִשָּׂא", vayakhel: "וַיַּקְהֵל", pekudei: "פְּקוּדֵי", "vayakhel-pekudei": "וַיַּקְהֵל־פְּקוּדֵי",
  vayikra: "וַיִּקְרָא", tzav: "צַו", shmini: "שְׁמִינִי", tazria: "תַּזְרִיעַ", metzora: "מְצֹרָע", "tazria-metzora": "תַּזְרִיעַ־מְצֹרָע",
  "achrei-mot": "אַחֲרֵי מוֹת", kedoshim: "קְדֹשִׁים", "achrei-mot-kedoshim": "אַחֲרֵי מוֹת־קְדֹשִׁים", emor: "אֱמֹר", behar: "בְּהַר",
  bechukotai: "בְּחֻקֹּתַי", "behar-bechukotai": "בְּהַר־בְּחֻקֹּתַי", bamidbar: "בְּמִדְבַּר", nasso: "נָשֹׂא", behaalotcha: "בְּהַעֲלֹתְךָ",
  shlach: "שְׁלַח־לְךָ", korach: "קֹרַח", chukat: "חֻקַּת", balak: "בָּלָק", "chukat-balak": "חֻקַּת־בָּלָק", pinchas: "פִּינְחָס", matot: "מַטּוֹת",
  masei: "מַסְעֵי", "matot-masei": "מַטּוֹת־מַסְעֵי", devarim: "דְּבָרִים", vaetchanan: "וָאֶתְחַנַּן", eikev: "עֵקֶב", reeh: "רְאֵה",
  shoftim: "שֹׁפְטִים", "ki-teitzei": "כִּי תֵצֵא", "ki-tavo": "כִּי תָבוֹא", nitzavim: "נִצָּבִים", vayeilech: "וַיֵּלֶךְ",
  "nitzavim-vayeilech": "נִצָּבִים־וַיֵּלֶךְ", haazinu: "הַאֲזִינוּ", "vezot-haberakhah": "וְזֹאת הַבְּרָכָה",
});

/** The pointed Hebrew name of a weekly portion by slug, or null for any other reading. */
export const parashahHebrew = (slug: string | null): string | null => slug !== null && Object.hasOwn(PARASHAH_HEBREW, slug) ? PARASHAH_HEBREW[slug] : null;
