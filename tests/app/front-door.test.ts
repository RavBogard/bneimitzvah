import { expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Home, { generateMetadata } from "../../src/app/page";
import HomeAtHome, { generateMetadata as homeAtHomeMetadata } from "../../src/app/home/page";
import AcceptInvitationPage from "../../src/app/invitations/accept/page";
import AccountRoute from "../../src/app/account/page";
import SignInPage from "../../src/app/sign-in/page";
import { metadata as rootMetadata } from "../../src/app/layout";
import { NOINDEX_META } from "../../src/lib/site/indexing";
import { frontDoorAccount, PortalEntry } from "../../src/components/portal/entry";
import { FrontDoor, signedInDoor, ThisWeekView } from "../../src/components/portal/front-door/front-door";
import type { PublicWeek } from "../../src/components/portal/public-reading/api";

const home = async (query: Record<string, string> = {}) => renderToStaticMarkup(await Home({ searchParams: Promise.resolve(query) }));
const week = (date: string): PublicWeek => ({ date, parashah: "Noach", fetchedAt: 0, listening: { pocketTorah: false },
  torah: { kind: "torah", ranges: ["Genesis 6:9-11:32"], verseCount: 153, pages: [] },
  haftarah: { kind: "haftarah", ranges: ["Isaiah 54:1-55:5"], verseCount: 22, pages: [] } });

test("the front door is also at /home with matching metadata apart from that route's robots policy", async () => {
  expect(HomeAtHome).toBe(Home);
  for (const query of [{}, { token: "synthetic-private" }]) {
    const [frontDoor, home] = await Promise.all([
      generateMetadata({ searchParams: Promise.resolve(query) }),
      homeAtHomeMetadata({ searchParams: Promise.resolve(query) }),
    ]);
    const { robots: frontDoorRobots, ...frontDoorMetadata } = frontDoor;
    const { robots: homeRobots, ...homeMetadata } = home;
    expect(homeMetadata).toEqual(frontDoorMetadata);
    expect(frontDoorRobots).toBeUndefined();
    expect(homeRobots).toEqual(NOINDEX_META);
  }
});

test("the home is CRC Torah's home: This Shabbat on the band, the four doors, then Learn to chant beside Find any reading and My Readings", async () => {
  const markup = await home();
  expect(markup).toContain('>CRC Torah</a>');
  expect(markup).not.toContain("CRC Beit Mitzvah");
  const band = markup.indexOf('data-testid="home-band"'), week = markup.indexOf('id="this-week-title"'), doors = markup.indexOf('data-testid="home-doors"');
  const learn = markup.indexOf('data-door="learn"'), find = markup.indexOf('data-testid="home-find"'), mine = markup.indexOf('data-door="beit-mitzvah"'), closing = markup.indexOf('data-testid="home-closing"');
  expect(band).toBeGreaterThan(-1);
  expect(week).toBeGreaterThan(band);
  expect(doors).toBeGreaterThan(week);
  expect(learn).toBeGreaterThan(doors);
  expect(find).toBeGreaterThan(learn);
  expect(mine).toBeGreaterThan(find);
  expect(closing).toBeGreaterThan(mine);
  // The four doors open the reading page on their own tabs for this Shabbat.
  for (const [id, tab] of [["door-overview", "overview"], ["door-sources", "sources"], ["door-read", "read"], ["door-chant", "chant"]]) {
    expect(markup).toMatch(new RegExp(`data-testid="${id}" href="/read\\?step=${tab}"`));
  }
  expect(markup).toMatch(/href="\/learn\/chant\?lesson=torah-sof-pasuk" data-testid="learn-first-verse"/);
  expect(markup).toContain('href="/trope-chart">Trope chart</a>');
  expect(markup).toContain('data-testid="home-verse"');
  // While access is checked My Readings says so and holds its height; the sign-in form is not on the home at all.
  expect(markup).toContain('data-door-state="loading"');
  expect(markup).not.toContain('data-testid="home-yours"');
  expect(markup).not.toContain('id="entry-title"');
  expect(markup).not.toContain('name="email"');
  // The footer is the layout's one footer, not the home's (signed-in-shell.test.ts); the home draws none of its own.
  expect(markup).not.toMatch(/<footer\b/);
  expect(markup).not.toMatch(/!<|!\s/);
  expect(markup.match(/<h1\b/g)).toHaveLength(1);
});

test("wording: the home's doors, Learn to chant and the closing line", async () => {
  const markup = await home();
  expect(markup).toContain(">What it&#x27;s about</span>");
  expect(markup).toContain(">Rashi, midrash and modern voices</span>");
  expect(markup).toContain(">Learn to chant</h2>");
  expect(markup).toContain(">Start with one real verse. Hear each phrase, sing it back, put it together.</p>");
  expect(markup).toContain(">Chant your first verse</a>");
  expect(markup).toContain(">Find any reading</h2>");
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

test("while This week loads it shows one quiet skeleton line", () => {
  const markup = renderToStaticMarkup(createElement(ThisWeekView, { state: { date: "2026-10-24", status: "loading" } }));
  expect(markup.match(/data-skeleton/g)).toHaveLength(1);
  expect(markup).toContain('<span class="sr-only">This week’s reading</span>');
  expect(markup).toContain('data-week-state="pending"');
  expect(markup).toContain('data-testid="week-all"');
  expect(markup).not.toMatch(/spinner|Loading/i);
});

test("when the reading call fails, the band says so plainly and keeps the date it knows", () => {
  for (const date of ["2026-10-24", null]) {
    const markup = renderToStaticMarkup(createElement(ThisWeekView, { state: { date, status: "failed" } }));
    expect(markup).toMatch(/<h1 [^>]*id="this-week-title"[^>]*>This week’s reading<\/h1>/);
    expect(markup).not.toContain("data-skeleton");
    expect(markup).not.toContain('data-testid="week-hebrew"');
    expect(markup.includes('<time dateTime="2026-10-24">')).toBe(date !== null);
  }
});

test("a loaded week shows the portion with its Hebrew name, the hook with its label, both ranges and next week", () => {
  const markup = renderToStaticMarkup(createElement(ThisWeekView, { state: { date: "2026-10-24", status: "ready", week: week("2026-10-24") },
    hook: { text: "A synthetic hook line.", rabbiName: "Rabbi Synthetic" }, next: { name: "Lech-Lecha", date: "2026-10-31" } }));
  expect(markup).toMatch(/<h1 [^>]*id="this-week-title"[^>]*>Noach<\/h1>/);
  expect(markup).toContain('<time dateTime="2026-10-24">October 24</time>');
  expect(markup).toMatch(/data-testid="week-hebrew"[^>]*>[\u0590-\u05FF]+</);
  expect(markup).toContain('data-testid="week-hook">A synthetic hook line.</p>');
  expect(markup).toContain('data-guide-label="claude-draft"');
  expect(markup).toContain('Torah <bdi dir="ltr">Genesis 6:9–11:32</bdi>');
  expect(markup).toContain('Haftarah <bdi dir="ltr">Isaiah 54:1–55:5</bdi>');
  expect(markup).toMatch(/href="\/read\?date=2026-10-31" data-testid="week-next">Next week: Lech-Lecha</);
  expect(markup).toContain('href="/readings#readings-torah" data-testid="week-all"');
  const holiday = renderToStaticMarkup(createElement(ThisWeekView, { state: { date: "2026-10-24", status: "ready", week: { ...week("2026-10-24"), parashah: null } } }));
  expect(holiday).toMatch(/>This week’s reading<\/h1>/);
  expect(holiday).not.toContain('data-testid="week-hook"');
});

test("the preview's sample can still name a next Shabbat", () => {
  const markup = renderToStaticMarkup(createElement(ThisWeekView, { state: { date: "2026-10-31", status: "ready", week: week("2026-10-31"), next: true } }));
  expect(markup).toContain('data-week-which="next"');
  expect(markup).toContain("Next Shabbat");
  const plain = renderToStaticMarkup(createElement(ThisWeekView, { state: { date: "2026-10-24", status: "ready", week: week("2026-10-24") } }));
  expect(plain).toContain('data-week-which="this"');
  expect(plain).not.toContain("Next Shabbat");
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
    expect(markup).not.toContain("this-week-title");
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
  expect(bar({ kind: "account", saved: false, roles: [], count: null, pinned: null })).toContain('href="/mine"');
});

test("Find any reading sits beside Learn to chant, with its chips holding their place while the calendar loads", async () => {
  const markup = await home();
  const doors = markup.indexOf('data-testid="home-doors"'), find = markup.indexOf('data-testid="find-reading"');
  expect(find).toBeGreaterThan(doors);
  expect(markup).toContain('data-place="home"');
  expect(markup).toContain('data-state="loading"');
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
  expect(student.indexOf('data-testid="home-yours"')).toBeLessThan(student.indexOf('id="this-week-title"'));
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
