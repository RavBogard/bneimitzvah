import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteBarView } from "../../src/components/site/site-bar";
import { AccountView } from "../../src/components/portal/account-page";
import type { Role, SessionSummary } from "../../src/components/portal/api";

const bar = (props: Partial<Parameters<typeof SiteBarView>[0]> = {}) => renderToStaticMarkup(createElement(SiteBarView, { signedIn: true, pathname: "/mine", ...props }));
const account = (roles: Role[]) => {
  const summary: SessionSummary = { membershipAvailable: true, roles, saved: true, approver: false, sessionBinding: "A".repeat(43) };
  return renderToStaticMarkup(createElement(AccountView, { summary, current: roles[0] ?? null, signingOut: false, problem: "", onRole: () => {}, onSignOut: () => {} }));
};

test("signed in, the site row carries the Account button to /account on a shelf page and a workspace page", () => {
  for (const pathname of ["/mine", "/workspace/tutor", "/readings"]) {
    const markup = bar({ pathname });
    expect(markup, pathname).toMatch(/<a [^>]*data-testid="account-button"[^>]*href="\/account"[^>]*aria-label="Account"/);
    expect(markup, pathname).not.toMatch(/data-testid="account-button"[^>]*aria-current/);
  }
});
test("on /account the button is the current page", () => {
  expect(bar({ pathname: "/account" })).toMatch(/data-testid="account-button"[^>]*aria-current="page"/);
});
test("signed out and in the minimal (print and shelf) bar there is no Account button", () => {
  expect(bar({ signedIn: false })).not.toContain("account-button");
  expect(bar({ mode: "minimal", pathname: "/print" })).not.toContain("account-button");
});
test("Account holds personal things only: no Congregation settings, Claude connections, View as or link requests, for any role (they are Program's)", () => {
  for (const roles of [["admin"], ["tutor"], ["parent"], ["student"], ["admin", "tutor"]] as Role[][]) {
    const markup = account(roles);
    for (const href of ["/workspace/admin/settings", "/preview", "/workspace/accounts"]) expect(markup, `${roles} ${href}`).not.toContain(`href="${href}"`);
    // A tutor alone has Claude connections on Account, since the tutor's Program is Students and Link requests only
    // (docs/superpowers/specs/2026-12-20-home-and-review-design.md, C). Every other role keeps it in Program.
    const tutorOnly = roles.length === 1 && roles[0] === "tutor";
    if (tutorOnly) expect(markup, `${roles} /workspace/claude`).toContain(`href="/workspace/claude"`);
    else expect(markup, `${roles} /workspace/claude`).not.toContain(`href="/workspace/claude"`);
  }
});
test("each role links to its own place: the tutor's to Program's Students, the admin's to Needs you", () => {
  const markup = account(["parent", "tutor", "admin"]);
  for (const href of ["/workspace/tutor", "/workspace/admin", "/mine"]) expect(markup).toContain(`href="${href}"`);
});
