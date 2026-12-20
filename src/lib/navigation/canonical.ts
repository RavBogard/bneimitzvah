import { CRC_ALIAS_HOSTS, configuredAliases, configuredOrigin } from "../site/identity";
// Navigation policy only: this module grants no session, tenant or API authority.
// Exactly two hard-coded CRC origins can be canonical, plus the one a fork configures (CANONICAL_ORIGIN).
// Production configuration (BETTER_AUTH_URL) selects one; the other becomes a navigation alias like the
// rest. Navigation can never point anywhere but one of these origins. A fork's ORIGIN_ALIASES are navigation
// aliases only: they redirect GET/HEAD pages to the canonical origin and grant nothing else.
export const CANONICAL_ORIGINS = Object.freeze(["https://beitmitzvah.centralreform.org", "https://torah.centralreform.org"] as const);
export type CanonicalOrigin = string;
const crcAliases: ReadonlySet<string> = new Set([
  ...CRC_ALIAS_HOSTS,
  // Whichever canonical is not selected is an alias; the selected one is excluded per request.
  ...CANONICAL_ORIGINS.map(origin => new URL(origin).host),
]);
type Environment = Readonly<Record<string, string | undefined>>;
// Exact string match against the hard-coded list: a trailing slash, other case
// or any other value selects nothing, and navigation stays inert.
export function selectedCanonicalOrigin(env: Environment): CanonicalOrigin | null {
  const value = env.BETTER_AUTH_URL;
  if (env.PORTAL_ENVIRONMENT !== "production" || env.PORTAL_DEPLOYMENT !== "production" || typeof value !== "string") return null;
  const found = CANONICAL_ORIGINS.find(origin => origin === value);
  if (found) return found;
  const configured = configuredOrigin(env.CANONICAL_ORIGIN);
  return configured !== null && configured === value ? configured : null;
}
export function canonicalNavigationEnabled(env: Environment) {
  return selectedCanonicalOrigin(env) !== null;
}
/**
 * Arriving at the torah host's root opens this week's reading in Study, for everyone (Daniel 2026-11-25: "Only when they go to Torah.
 * Not when they go to beitmitzvah."). The rule follows the host the request arrived on, so it holds whichever of the two is canonical:
 * torah's root redirects to Study, and every other CRC host keeps the front door (at /, or at /home once torah is canonical and its
 * root means Study). Both destinations are these fixed strings on the selected origin, never anything from the request.
 */
export const STUDY_ORIGIN = CANONICAL_ORIGINS[1];
const STUDY_HOST = new URL(STUDY_ORIGIN).host;
export const STUDY_REDIRECT = "/read?lens=study#home";
export const FRONT_DOOR_REDIRECT = "/home#home";
const privateHeaders = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
const denied = () => new Response(null, { status: 404, headers: privateHeaders });
// Legacy social crawlers hold these old Beit Mitzvah URLs. This accepts exact pathnames only:
// a crawler's query, fragment, and any near miss never become redirect input.
const LEGACY_CARD_DESTINATIONS = new Map([
  "/read/opengraph-image", "/read/twitter-image", "/home/opengraph-image", "/home/twitter-image",
  "/readings/opengraph-image", "/readings/twitter-image", "/recordings/opengraph-image", "/recordings/twitter-image",
  "/learn/opengraph-image", "/learn/twitter-image", "/trope-chart/opengraph-image", "/trope-chart/twitter-image", "/robots.txt",
].map(path => [path, `${STUDY_ORIGIN}${path}#card`]));

export function canonicalNavigation(request: Pick<Request, "url" | "headers" | "method">, env: Environment): Response | null {
  const origin = selectedCanonicalOrigin(env);
  if (origin === null) return null;
  const canonicalHost = new URL(origin).host;
  // CRC's canonical origins keep CRC's alias list; a fork's canonical origin has only the aliases it configured.
  const aliases: ReadonlySet<string> = (CANONICAL_ORIGINS as readonly string[]).includes(origin) ? crcAliases : new Set(configuredAliases(env.ORIGIN_ALIASES));
  // The wire Host identifies only a known navigation alias. Next may reconstruct
  // Request.url using an internal listening address; never promote Host to auth.
  // The selected canonical's own host is never an alias (it would redirect to itself).
  const host = request.headers.get("host");
  const crc = (CANONICAL_ORIGINS as readonly string[]).includes(origin);
  // The torah host as the canonical origin: its root alone, read only, answers with Study; everything else there is served as usual.
  if (crc && host !== null && host === canonicalHost && host === STUDY_HOST && ["GET", "HEAD"].includes(request.method)) {
    let pathname: string;
    try { pathname = new URL(request.url).pathname; } catch { return null; }
    return pathname === "/" ? new Response(null, { status: 307, headers: { ...privateHeaders, location: `${origin}${STUDY_REDIRECT}` } }) : null;
  }
  if (!host || host === canonicalHost || !aliases.has(host)) return null;
  let url: URL;
  try { url = new URL(request.url); } catch { return denied(); }
  if ((url.hostname === canonicalHost || aliases.has(url.hostname)) && url.host !== host) return denied();
  const forwardedHost = request.headers.get("x-forwarded-host");
  const proto = request.headers.get("x-forwarded-proto"), port = request.headers.get("x-forwarded-port");
  if ((forwardedHost !== null && forwardedHost !== host) || (proto !== null && proto !== "https") || (port !== null && port !== "443")) return denied();
  const requestOrigin = request.headers.get("origin");
  if (requestOrigin !== null && requestOrigin !== `https://${host}`) return denied();
  // The service worker script, exactly that path and only to read it: an alias serves its own /sw.js, which is then the tombstone
  // (worker-source.ts names only the selected canonical origin), so a worker installed there before a cutover updates, clears its
  // caches and unregisters. A redirected /sw.js would fail the browser's update check and leave the old worker serving its packs.
  if (url.pathname === "/sw.js" && ["GET", "HEAD"].includes(request.method)) return null;
  if (!["GET", "HEAD"].includes(request.method) || /^\/api(?:\/|$)/i.test(url.pathname)) return denied();
  // After all alias trust checks: repair only the former Beit Mitzvah host's fixed public cards while Torah is canonical.
  const legacyCardDestination = LEGACY_CARD_DESTINATIONS.get(url.pathname);
  if (crc && origin === STUDY_ORIGIN && host === new URL(CANONICAL_ORIGINS[0]).host && legacyCardDestination) {
    return new Response(null, { status: 302, headers: { ...privateHeaders, location: legacyCardDestination } });
  }
  // A fixed nonempty harmless fragment replaces any incoming browser fragment.
  // Next's redirect parse/format pipeline strips a literal empty '#'.
  // Never reuse incoming path/query/fragment or query-preserving redirects.
  // The destination is one of three fixed paths, chosen only by the arrival host and whether the path was exactly the root.
  const landing = crc && host === STUDY_HOST && url.pathname === "/" ? STUDY_REDIRECT : crc && canonicalHost === STUDY_HOST ? FRONT_DOOR_REDIRECT : "/#home";
  return new Response(null, { status: 303, headers: { ...privateHeaders, location: `${origin}${landing}` } });
}
