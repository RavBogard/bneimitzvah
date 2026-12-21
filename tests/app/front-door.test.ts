import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
// PerRequest (security headers, 2026-12-21) awaits connection() so Next renders these pages per request with the CSP nonce; that only
// changes how Next schedules the render, and renderToStaticMarkup cannot await it, so it draws nothing here as it draws nothing there.
vi.mock("../../src/components/site/per-request", () => ({ PerRequest: () => null }));
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Home, { generateMetadata } from "../../src/app/page";
import AcceptInvitationPage from "../../src/app/invitations/accept/page";
import AccountRoute from "../../src/app/account/page";
import SignInPage from "../../src/app/sign-in/page";
import { metadata as rootMetadata } from "../../src/app/layout";
import { NOINDEX_META } from "../../src/lib/site/indexing";
import { frontDoorAccount, PortalEntry } from "../../src/components/portal/entry";
import { FrontDoor, signedInDoor } from "../../src/components/portal/front-door/front-door";
import { WeekBand, weekEyebrow } from "../../src/components/portal/public-reading/week-band";
import nextConfig from "../../next.config";

const home = async (query: Record<string, string> = {}) => renderToStaticMarkup(await Home({ searchParams: Promise.resolve(query) }));

test("/home, the home's old second address, lands on / (no separate home, 2026-12-20)", async () => {
  const redirects = await nextConfig.redirects!();
  expect(redirects).toContainEqual({ source: "/home", destination: "/", permanent: false });
  expect((await generateMetadata({ searchParams: Promise.resolve({}) })).robots).toBeUndefined();
});

test("/ is this week's reading page: the band, the four tabs' place, then the foot row; no doors, no Learn to chant card, no colored verse", async () => {
  const markup = await home();
  expect(markup).toContain('>CRC Torah</a>');
  expect(markup).not.toContain("CRC Beit Mitzvah");
  const band = markup.indexOf('data-testid="this-week"'), title = markup.indexOf('id="public-reading-title"'), foot = markup.indexOf('data-testid="home-foot"'), closing = markup.indexOf('data-testid="home-closing"');
  expect(band).toBeGreaterThan(-1);
  expect(title).toBeGreaterThan(band);
  expect(foot).toBeGreaterThan(title);
  expect(closing).toBeGreaterThan(foot);
  for (const gone of ["home-doors", "door-overview", "learn-first-verse", "home-verse", "home-find", 'data-door="learn"', "/learn/chant?lesson="]) expect(markup).not.toContain(gone);
  // While access is checked there is no card and no task; the sign-in form is not on the home at all.
  expect(markup).not.toContain('data-testid="home-yours"');
  expect(markup).not.toContain('id="entry-title"');
  expect(markup).not.toContain('name="email"');
  // The footer is the layout's one footer, not the home's (signed-in-shell.test.ts); the home draws none of its own.
  expect(markup).not.toMatch(/<footer\b/);
  expect(markup).not.toMatch(/!<|!\s/);
  expect(markup.match(/<h1\b/g)).toHaveLength(1);
});

test("wording: the foot row and the closing line", async () => {
  const markup = await home();
  for (const text of [">Find a reading</a>", ">Learn to chant</a>", ">Sign in</a>"]) expect(markup).toContain(text);
  expect(markup).toContain("CRC Torah is Central Reform Congregation&#x27;s place to study the weekly portion and learn to chant it. Everything here is open to anyone.");
});

test("the home's metadata names CRC Torah and describes the three doors; every page stays noindex", async () => {
  const metadata = await generateMetadata({ searchParams: Promise.resolve({}) });
  expect(metadata.title).toBe("CRC Torah");
  expect(metadata.description).toBe("Study the weekly Torah portion, explore commentary, and learn to chant with Central Reform Congregation.");
  expect(metadata.referrer).toBe("strict-origin-when-cross-origin");
  expect((await generateMetadata({ searchParams: Promise.resolve({ token: "synthetic-private" }) })).referrer).toBe("no-referrer");
  expect(rootMetadata.title).toBe("CRC Torah");
  expect(rootMetadata.robots).toEqual({ index: false, follow: false });
});

test("while the week loads the band shows one quiet skeleton line", () => {
  const markup = renderToStaticMarkup(createElement(WeekBand, { eyebrow: weekEyebrow("2026-10-24", "2026-10-24"), name: "Loading the reading", loadingName: "Loading the reading", hebrew: null, hook: null, hookState: "pending", compact: false, state: "pending" }));
  expect(markup.match(/data-skeleton/g)).toHaveLength(1);
  expect(markup).toContain('<span class="sr-only">Loading the reading</span>');
  expect(markup).toContain('data-week-state="pending"');
  expect(markup).toContain('data-hook="pending"');
});

test("the eyebrow says This Shabbat with the day for the current week, and the full date for any other", () => {
  const eyebrow = (date: string, today: string) => renderToStaticMarkup(createElement("p", null, weekEyebrow(date, today)));
  expect(eyebrow("2026-12-26", "2026-12-26")).toBe('<p>This Shabbat · <time dateTime="2026-12-26">December 26</time></p>');
  expect(eyebrow("2027-01-02", "2026-12-26")).toBe('<p><time dateTime="2027-01-02">Saturday, January 2, 2027</time></p>');
});

test("a loaded week shows the portion with its Hebrew name and, on the Overview, the hook with its label; compact, no hook", () => {
  const band = (compact: boolean) => renderToStaticMarkup(createElement(WeekBand, { eyebrow: null, name: "Noach", hebrew: "נֹחַ", hook: { text: "A synthetic hook line.", rabbiName: "Rabbi Synthetic" }, hookState: "shown", compact, state: "ready" }));
  const full = band(false);
  expect(full).toMatch(/<h1 id="public-reading-title"[^>]*>Noach<\/h1>/);
  expect(full).toMatch(/data-testid="week-hebrew"[^>]*>[\u0590-\u05FF]+</);
  expect(full).toContain('data-testid="week-hook">A synthetic hook line.</p>');
  expect(full).toContain('data-guide-label="claude-draft"');
  const compact = band(true);
  expect(compact).toContain("data-compact");
  expect(compact).not.toContain('data-testid="week-hook"');
  expect(compact).toContain('data-testid="week-hebrew"');
});

test("invitation and sign-in entry stay plain pages with no doors, even if asked for them; Account is its own list page", async () => {
  const pages = [
    renderToStaticMarkup(createElement(AcceptInvitationPage)),
    renderToStaticMarkup(createElement(PortalEntry, { invitation: true, frontDoor: true })),
    renderToStaticMarkup(await SignInPage({ searchParams: Promise.resolve({}) })),
  ];
  for (const markup of pages) {
    expect(markup).not.toContain("data-door");
    expect(markup).not.toContain("Learn to chant");
    expect(markup).not.toContain("public-reading-title");
    expect(markup).not.toContain('lens=');
    expect(markup).toContain('<h2 id="entry-title"');
    expect(markup).toContain('>CRC Torah</a>');
  }
  expect(pages[0]).toContain("Join your congregation’s practice");
  expect(pages[0]).not.toContain('href="/read"');
  // The sign-in form is /sign-in alone: it no longer carries the reader button.
  expect(pages[1]).not.toContain("Read this week’s Torah and haftarah");
  const account = renderToStaticMarkup(createElement(AccountRoute));
  expect(account).not.toContain("data-door");
  expect(account).not.toContain('id="entry-title"');
  expect(account).toContain(">Account</h1>");
});

test("a signed-in account that is refused still gets the same site bar; the door itself offers Sign out", () => {
  expect(frontDoorAccount({ kind: "forbidden" })).toEqual({ kind: "task", signedIn: undefined });
  expect(frontDoorAccount({ kind: "unavailable" })).toEqual({ kind: "task", signedIn: false });
  expect(frontDoorAccount({ kind: "loading" })).toBeNull();
  expect(frontDoorAccount({ kind: "sign-in" })).toEqual({ kind: "sign-in" });
  expect(frontDoorAccount({ kind: "signed-in", summary: { membershipAvailable: true, roles: ["tutor"], saved: true, approver: false, sessionBinding: "A".repeat(43) } })).toEqual({ kind: "account", saved: true, roles: ["tutor"], count: null, pinned: null, child: null, nearest: null });
  const bar = (account: ReturnType<typeof frontDoorAccount>) => {
    const markup = renderToStaticMarkup(createElement(FrontDoor, { account, children: createElement("p", null, "Synthetic task") }));
    return markup.slice(markup.indexOf("<header"), markup.indexOf("</header>"));
  };
  const refused = bar(frontDoorAccount({ kind: "forbidden" }));
  expect(refused).toContain('>CRC Torah</a>');
  // The home's Sign in is a plain link to the sign-in page; there is no scroll-to-door behaviour or role-name label.
  expect(bar({ kind: "sign-in" })).toContain('href="/sign-in"');
  expect(bar({ kind: "sign-in" })).not.toContain("beit-mitzvah");
  // The refused account's task (with its Sign out) is in the foot, as a plain card.
  const refusedHome = renderToStaticMarkup(createElement(FrontDoor, { account: frontDoorAccount({ kind: "forbidden" }), children: createElement("p", null, "Synthetic task") }));
  expect(refusedHome.indexOf("Synthetic task")).toBeGreaterThan(refusedHome.indexOf('data-testid="home-foot"'));
  expect(refusedHome).toContain('data-door-state="task"');
  expect(bar({ kind: "account", saved: false, roles: [], count: null, pinned: null })).toContain('href="/mine"');
});

test("the own card names the student's reading, a parent's first child and a tutor's nearest student from the door's facts (Readings for everyone E3)", () => {
  const summary = (roles: ("student" | "parent" | "tutor")[]) => ({ membershipAvailable: true, roles, saved: true, approver: false, sessionBinding: "A".repeat(43) });
  const door = { pinned: { name: "Synthetic Learner", date: "2027-05-01", got: 9, total: 14 }, child: { name: "Synthetic Child", date: "2027-06-05" }, nearest: { name: "Synthetic Student", date: "2027-04-03" }, count: 3 };
  // The server gives a pinned reading only to a student; a tutor's door has no pinned reading, so it names the nearest student.
  const markup = (roles: ("student" | "parent" | "tutor")[]) => renderToStaticMarkup(createElement(FrontDoor, { account: frontDoorAccount({ kind: "signed-in", summary: summary(roles), door: roles.includes("student") ? door : { ...door, pinned: null } }), children: null }));
  const student = markup(["student"]);
  expect(student).toContain('data-yours-role="student"');
  expect(student).toContain("Synthetic Learner");
  expect(student).toContain("Beit Mitzvah, Sat, May 1, 2027");
  expect(student).toContain("9 of 14 verses");
  // The own card comes first in the band, above the week; My Readings is not repeated below.
  expect(student.indexOf('data-testid="home-yours"')).toBeLessThan(student.indexOf('id="public-reading-title"'));
  expect(student).not.toContain('data-door-place="mine"');
  expect(frontDoorAccount({ kind: "signed-in", summary: summary(["parent"]), door })).toMatchObject({ child: { name: "Synthetic Child", ceremony: "2027-06-05" }, nearest: { name: "Synthetic Student" }, count: 3 });
  const parent = markup(["parent"]);
  expect(parent).toContain('data-yours-role="parent"');
  expect(parent).toContain("Beit Mitzvah, Sat, Jun 5, 2027");
  expect(parent).toMatch(/data-testid="door-action" href="\/mine"/);
  expect(signedInDoor("parent", { child: { name: "Synthetic Child", ceremony: "2027-06-05" }, count: 3 }).line).toBe("Synthetic Child · Beit Mitzvah, Sat, Jun 5, 2027");
  expect(signedInDoor("tutor", { nearest: { name: "Synthetic Student", ceremony: "2027-04-03" }, count: 3 }).line).toBe("Next: Synthetic Student · Beit Mitzvah, Sat, Apr 3, 2027");
  expect(signedInDoor("tutor", { count: 3 }).line).toBeNull();
  expect(markup(["tutor"])).toContain("Next: Synthetic Student · Beit Mitzvah, Sat, Apr 3, 2027");
});
