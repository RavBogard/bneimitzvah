import { NextResponse, type NextRequest } from "next/server";
import { canonicalNavigation } from "./lib/navigation/canonical";
import { resolveIdentity } from "./lib/site/identity";
import { securityHeaders } from "./lib/site/security-headers";

export function proxy(request: NextRequest) {
  // Siona Benjamin's floor (public/brand) is licensed to CRC alone: off CRC's origins its files answer 404, whatever the logo setting says.
  if (request.nextUrl.pathname.startsWith("/brand/") && !resolveIdentity().crc) return new NextResponse(null, { status: 404 });
  const redirected = canonicalNavigation(request, {
    PORTAL_ENVIRONMENT: process.env.PORTAL_ENVIRONMENT,
    PORTAL_DEPLOYMENT: process.env.PORTAL_DEPLOYMENT,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    CANONICAL_ORIGIN: process.env.CANONICAL_ORIGIN,
    ORIGIN_ALIASES: process.env.ORIGIN_ALIASES,
  });
  if (redirected) return redirected;
  // Security headers (src/lib/site/security-headers.ts). A page rendered per request gets a fresh nonce, handed to Next through the
  // request's own CSP header, which Next reads to put the nonce on its scripts.
  const headers = securityHeaders(request.nextUrl.pathname, process.env.NODE_ENV === "development");
  let response: NextResponse;
  if (headers.requestCsp) {
    const forwarded = new Headers(request.headers);
    forwarded.set("content-security-policy", headers.requestCsp);
    response = NextResponse.next({ request: { headers: forwarded } });
  } else response = NextResponse.next();
  for (const [name, value] of Object.entries(headers.response)) response.headers.set(name, value);
  return response;
}
