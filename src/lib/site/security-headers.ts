/**
 * Every page's security headers (2026-12-21), set by the proxy (src/proxy.ts). The API, discovery and the three reviewed landing handlers
 * (honoree, e-mail and invitation links) set their own exact CSP, so the proxy leaves their CSP alone and adds only Permissions-Policy.
 *
 * Two script policies, chosen per page:
 * - A nonce (`'nonce-…' 'strict-dynamic'`), fresh per request, on every page that renders per request: the signed-in workspace and shelf,
 *   sign-in, account, the Claude consent page, the device page, invitations, printing a booklet and the home. Those pages call
 *   connection() so they render per request and Next puts the nonce on its own scripts. 'strict-dynamic' lets the scripts the page
 *   itself trusts load what they load: Next's chunks, the offline worker's registration, and Google's sign-in library, which loads only
 *   when the Claude consent page's Google button is chosen.
 * - `'self' 'unsafe-inline'` on the public pages that are prerendered or regenerated (the reader, Learn, readings, the trope chart,
 *   About, the printable reading and the offline page). A hash list cannot work there: Next writes the page's data into inline scripts
 *   that change with every hourly regeneration. Rendering them per request instead would turn every public read into a server render.
 *   These pages hold no one's data, and every other directive (no outside script, connection, frame or form origin) still holds.
 */

const GOOGLE_SIGN_IN = "https://accounts.google.com/gsi/";
const KARAITE_MEDIA = "https://karaites.org/uploads/7/4/1/3/7413835/";

/** Public pages that stay prerendered (each path and everything under it). */
const PRERENDERED = ["/read", "/learn", "/readings", "/trope-chart", "/about", "/offline"] as const;
/**
 * Exact prerendered paths whose children are not: the printable reading (a student's booklet renders per request), the /admin short
 * address (a prerendered redirect), and Next's own prerendered not-found and global-error pages when asked for by name. An unknown
 * address renders per request (app/[...missing]) and so carries the nonce.
 */
const PRERENDERED_EXACT = ["/print", "/admin", "/_not-found", "/_global-error"] as const;

/** Paths that answer with their own exact CSP, or are not pages at all. */
const OWN_POLICY = /^\/(?:api(?:\/|$)|\.well-known\/|_next\/|fonts\/|brand\/|reference-audio\/|honoree$|auth\/email$|invitations\/open$|sw\.js$|robots\.txt$|sitemap\.xml$)/;
const FILE = /\/[^/]+\.[A-Za-z0-9]{1,8}$/;
const IMAGE_ROUTE = /\/(?:opengraph|twitter)-image(?:\/|$)/;

/**
 * Pages that send no referrer, as a header as well as their meta: the device page (a code may be in its address) and accepting an
 * invitation. The honoree, e-mail and invitation-link landings already send no-referrer themselves. Sign-in is left to its own meta, which
 * chooses per step (Google's redirect step needs the origin), and every other page's meta is no-referrer already (the root layout).
 */
const NO_REFERRER = ["/device", "/invitations/accept"] as const;

/** Features no page uses; the microphone stays for the tutor's spoken recording. The QR on the device page is shown, never scanned. */
export const PERMISSIONS_POLICY = [
  "camera=()", "microphone=(self)", "geolocation=()", "payment=()", "usb=()", "serial=()", "bluetooth=()", "hid=()", "midi=()",
  "magnetometer=()", "gyroscope=()", "accelerometer=()", "display-capture=()", "browsing-topics=()",
].join(", ");

const under = (pathname: string, root: string) => pathname === root || pathname.startsWith(root + "/");

export type PagePolicy = "nonce" | "prerendered" | "own";
export function pagePolicy(pathname: string): PagePolicy {
  if (OWN_POLICY.test(pathname) || FILE.test(pathname) || IMAGE_ROUTE.test(pathname)) return "own";
  if (PRERENDERED.some(root => under(pathname, root)) || (PRERENDERED_EXACT as readonly string[]).includes(pathname.replace(/\/$/, ""))) return "prerendered";
  return "nonce";
}

/** The page's Content-Security-Policy. `development` adds what Next's dev server needs (eval for fast refresh, its socket). */
export function contentSecurityPolicy(input: { nonce: string | null; development?: boolean }): string {
  const scripts = input.nonce ? [`'self'`, `'nonce-${input.nonce}'`, `'strict-dynamic'`, `${GOOGLE_SIGN_IN}client`] : [`'self'`, `'unsafe-inline'`];
  if (input.development) scripts.push(`'unsafe-eval'`);
  return [
    `default-src 'self'`,
    `script-src ${scripts.join(" ")}`,
    // Inline style attributes (React style props) and Google's button styles.
    `style-src 'self' 'unsafe-inline' ${GOOGLE_SIGN_IN}style`,
    `img-src 'self' data: blob:`,
    `font-src 'self'`,
    // Recordings play from same-origin routes, from Blob object URLs made in the page, or, for Hazan Rotem Cohen's tracks, straight
    // from karaites.org's upload folder (lib/reference-audio/human-tracks.ts accepts no other address).
    `media-src 'self' blob: ${KARAITE_MEDIA}`,
    // blob: reads back a recording the page itself made.
    `connect-src 'self' blob: ${GOOGLE_SIGN_IN}${input.development ? " ws: wss:" : ""}`,
    `frame-src ${GOOGLE_SIGN_IN}`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    // Every form posts to the site itself; sign-in leaves for Google by a script navigation, not a form.
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join("; ");
}

/** A fresh nonce: 16 random bytes, base64. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** The response headers for a page (and the request CSP header that hands Next the nonce), or only Permissions-Policy for the rest. */
export function securityHeaders(pathname: string, development = false): { response: Record<string, string>; requestCsp: string | null } {
  const policy = pagePolicy(pathname);
  if (policy === "own") return { response: { "permissions-policy": PERMISSIONS_POLICY }, requestCsp: null };
  const nonce = policy === "nonce" ? newNonce() : null, csp = contentSecurityPolicy({ nonce, development });
  return {
    response: {
      "content-security-policy": csp,
      "referrer-policy": NO_REFERRER.some(root => under(pathname, root)) ? "no-referrer" : "strict-origin-when-cross-origin",
      "permissions-policy": PERMISSIONS_POLICY,
      "x-content-type-options": "nosniff",
    },
    requestCsp: nonce ? csp : null,
  };
}
