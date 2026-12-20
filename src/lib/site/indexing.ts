/**
 * The one switch for search indexing (Daniel, 2026-10-23, F2). Daniel switched it on 2026-10-26 with the Beta label (MISSION amendment):
 * public reading and learning routes are indexable; CRC Torah additionally exposes its queryless public home and recordings library.
 * Signed-in pages, workspaces, the API, learn lessons and review stay noindex. Setting this single constant back to `false` makes every
 * page, header and robots.txt say noindex again. robots.ts, next.config.ts headers and each page's robots meta all read it here.
 */
import { selectedCanonicalOrigin, STUDY_ORIGIN } from "../navigation/canonical";
export const PUBLIC_INDEXING = true;

export const INDEXABLE_PATHS = Object.freeze(["/read", "/learn", "/trope-chart", "/about", "/readings"] as const);
export type IndexablePath = (typeof INDEXABLE_PATHS)[number];

/** The robots meta of a page that is never for search engines (and of every public page while indexing is off). */
export const NOINDEX_META = Object.freeze({ index: false, follow: false, nocache: true, googleBot: Object.freeze({ index: false, follow: false }) });
export const INDEXABLE_META = Object.freeze({ index: true, follow: true });

/** Robots meta for one of the four public routes: indexable only when the switch is on. */
export function publicRobots(indexing: boolean = PUBLIC_INDEXING) {
  return indexing ? INDEXABLE_META : NOINDEX_META;
}

/** The home and recordings library are CRC Torah public surfaces, never fork defaults. */
export function canonicalTorahIndexing(env: Readonly<Record<string, string | undefined>> = process.env, indexing: boolean = PUBLIC_INDEXING) {
  return indexing && selectedCanonicalOrigin(env) === STUDY_ORIGIN;
}

/**
 * The X-Robots-Tag rule next.config.ts sends on pages. Off: every path, as before. On: every path except exactly
 * the configured public routes (a trailing slash allowed; /learn/about, /learn/review and lessons keep the header).
 */
export function noindexHeaderRule(indexing: boolean = PUBLIC_INDEXING, canonicalTorah: boolean = canonicalTorahIndexing()) {
  // The home is indexed at / alone (2026-12-20); /home is now a redirect to it (next.config.ts).
  const indexable = [...INDEXABLE_PATHS, ...(canonicalTorah ? ["/recordings"] : [])];
  const routes = `(?:${indexable.map(path => path.slice(1)).join("|")})/?$`;
  const source = indexing ? `/((?!${canonicalTorah ? `${routes}|$` : routes}).*)` : "/:path*";
  return { source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] };
}

type RobotsTxt = { rules: { userAgent: string; allow?: string[]; disallow: string }; sitemap?: string };
/** /robots.txt. Off: Disallow: / alone. On: public routes and canonical-Torah share entry points are allowed; the rest stay disallowed. */
export function robotsTxt(origin: string | null, indexing: boolean = PUBLIC_INDEXING): RobotsTxt {
  if (!indexing) return { rules: { userAgent: "*", disallow: "/" } };
  const canonicalTorah = origin === STUDY_ORIGIN;
  const rules = { userAgent: "*", allow: [...INDEXABLE_PATHS, ...(canonicalTorah ? ["/$", "/recordings$", "/_next/static/", "/home/opengraph-image", "/home/twitter-image", "/recordings/opengraph-image", "/recordings/twitter-image"] : [])], disallow: "/" };
  return origin ? { rules, sitemap: `${origin}/sitemap.xml` } : { rules };
}
