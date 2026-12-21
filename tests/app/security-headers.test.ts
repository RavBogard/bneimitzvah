import { expect, it } from "vitest";
import { contentSecurityPolicy, pagePolicy, securityHeaders } from "../../src/lib/site/security-headers";

// Which policy each address gets (2026-12-21): a nonce wherever a page renders per request (anything not listed as prerendered, so a new
// page fails closed), the fixed policy on the prerendered public pages, and nothing but Permissions-Policy where a handler sets its own.
it("classifies pages, prerendered public pages and handlers with their own policy", () => {
  for (const path of ["/", "/mine", "/mine/reading", "/workspace/admin/tutors", "/sign-in", "/account", "/connect", "/device", "/invitations/accept", "/print/booklet/x", "/some-new-page", "/readingsx", "/admin/x", "/workspace/admin"])
    expect(pagePolicy(path), path).toBe("nonce");
  for (const path of ["/read", "/learn", "/learn/service/f1", "/readings", "/trope-chart", "/about", "/print", "/print/", "/offline", "/admin", "/_not-found", "/_global-error"])
    expect(pagePolicy(path), path).toBe("prerendered");
  for (const path of ["/api/session", "/api", "/.well-known/oauth-authorization-server", "/_next/static/x.js", "/honoree", "/auth/email", "/invitations/open", "/sw.js", "/robots.txt",
    "/fonts/a.woff2", "/brand/favicon.ico", "/read/opengraph-image", "/reference-audio/short-v1/x"]) expect(pagePolicy(path), path).toBe("own");
});

it("hands Next a fresh nonce only for a page rendered per request", () => {
  const a = securityHeaders("/mine"), b = securityHeaders("/mine");
  expect(a.requestCsp).toBe(a.response["content-security-policy"]);
  expect(a.requestCsp).not.toBe(b.requestCsp);
  expect(securityHeaders("/read").requestCsp).toBeNull();
  expect(Object.keys(securityHeaders("/api/session").response)).toEqual(["permissions-policy"]);
  expect(securityHeaders("/device").response["referrer-policy"]).toBe("no-referrer");
});

it("never allows inline script beside a nonce, nor eval outside development", () => {
  const strict = contentSecurityPolicy({ nonce: "AAAA" }), fixed = contentSecurityPolicy({ nonce: null });
  expect(strict).toContain("script-src 'self' 'nonce-AAAA' 'strict-dynamic'");
  for (const policy of [strict, fixed]) {
    expect(policy).not.toContain("unsafe-eval");
    for (const part of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) expect(policy).toContain(part);
  }
  expect(strict).not.toContain("unsafe-inline' 'strict");
  expect(contentSecurityPolicy({ nonce: "AAAA", development: true })).toContain("'unsafe-eval'");
});
