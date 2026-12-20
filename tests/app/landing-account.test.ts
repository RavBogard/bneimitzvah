import { afterAll, describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { signedInDestination } from "../../src/components/portal/entry";
import { FrontDoor, signedInDoor } from "../../src/components/portal/front-door/front-door";
import { AccountView } from "../../src/components/portal/account-page";
import { homeRole, workspaceDestination } from "../../src/components/portal/shell/role-home";
import { rememberedRole, rememberRole } from "../../src/components/portal/shell/role-memory";
import type { Role, SessionSummary } from "../../src/components/portal/api";

const summary = (roles: Role[], extra: Partial<SessionSummary> = {}): SessionSummary => ({ membershipAvailable: roles.length > 0, roles, saved: roles.length > 0, approver: false, sessionBinding: "A".repeat(43), ...extra });
type Pinned = NonNullable<NonNullable<Parameters<typeof signedInDoor>[1]>["pinned"]>;
const door = (roles: Role[] | "signed-out" | "loading", count: number | null = null, pinned: Pinned | null = null) => {
  const account = roles === "loading" ? null : roles === "signed-out" ? { kind: "sign-in" } as const : { kind: "account", saved: roles.length > 0, roles, count, pinned } as const;
  const markup = renderToStaticMarkup(createElement(FrontDoor, { account, children: createElement("p", null, "Synthetic task") }));
  const start = markup.lastIndexOf("<section", markup.indexOf('data-door="beit-mitzvah"'));
  return markup.slice(start, markup.indexOf("</section>", start));
};
afterAll(() => { rememberRole("student"); });

describe("the landing role rule: the remembered role, else the highest of admin, tutor, parent, student", () => {
  test("with nothing remembered the highest role leads", () => {
    expect(homeRole(["student", "parent", "tutor", "admin"], null)).toBe("admin");
    expect(homeRole(["student", "parent"], null)).toBe("parent");
    expect(homeRole(["student", "tutor"], null)).toBe("tutor");
    expect(homeRole(["student"], null)).toBe("student");
    expect(homeRole([], null)).toBeNull();
  });
  test("the role last in wins when the account still has it, and is ignored when it does not", () => {
    expect(homeRole(["student", "tutor"], "student")).toBe("student");
    expect(homeRole(["parent", "admin"], "parent")).toBe("parent");
    expect(homeRole(["parent", "admin"], "student")).toBe("admin");
    expect(homeRole([], "admin")).toBeNull();
  });
  test("/workspace leads to My Readings, and an admin to Needs you", () => {
    expect(workspaceDestination(["student", "tutor"])).toBe("/mine");
    expect(workspaceDestination(["admin"])).toBe("/workspace/admin");
    expect(workspaceDestination([])).toBe("/mine");
    expect(workspaceDestination(["admin", "tutor"])).toBe("/workspace/admin");
  });
  test("the page memory is per page load: nothing is written to the device", () => {
    rememberRole("tutor");
    expect(rememberedRole()).toBe("tutor");
  });
});

describe("the root never leaves for the workspace", () => {
  test("on the front door a signed-in person stays, whatever the return address", () => {
    for (const back of [null, "/read", "/account", "/"]) expect(signedInDestination(true, back)).toBeNull();
  });
  test("only the sign-in form leaves: back to the page the person left, else My Readings", () => {
    expect(signedInDestination(false, "/read?date=2026-10-31")).toBe("/read?date=2026-10-31");
    expect(signedInDestination(false, "/account")).toBe("/account");
    expect(signedInDestination(false, null)).toBe("/mine");
    // An admin has no shelf to land on: Needs you, unless a return address says otherwise.
    expect(signedInDestination(false, null, ["admin"])).toBe("/workspace/admin");
    expect(signedInDestination(false, "/account", ["admin"])).toBe("/account");
    expect(signedInDestination(false, null, ["tutor", "parent"])).toBe("/mine");
    expect(signedInDestination(true, null, ["admin"])).toBeNull();
  });
});

describe("the signed-in door", () => {
  test("a student or parent has My Readings; the tutor's door is Program's Students and the admin's Needs you (2026-12-19, one menu)", () => {
    for (const role of ["student", "parent"] as const) expect(signedInDoor(role)).toEqual({ title: "My Readings", line: null, action: "Open My Readings" });
    expect(signedInDoor("tutor")).toEqual({ title: "Students", line: null, action: "Open Students" });
    expect(signedInDoor("admin")).toEqual({ title: "Needs you", line: "Ceremonies, rehearsals and what is left to set up.", action: "Open Needs you" });
  });
  test("the line is the pinned reading when there is one, else how many are saved, else nothing", () => {
    expect(signedInDoor("student", { pinned: { name: "Noa", ceremony: "2027-05-01", done: 3, total: 12 } }).line).toBe("Noa · Beit Mitzvah, Sat, May 1, 2027 · 3 of 12 verses");
    expect(signedInDoor("tutor", { count: 3 }).line).toBeNull();
    expect(signedInDoor("tutor", { count: 0 }).line).toBeNull();
    expect(signedInDoor("parent", { count: null }).line).toBeNull();
  });
  test("a role's own card leads the home inside the band, above this Shabbat; a member with kept readings gets My Readings there and keeps the task below", () => {
    const markup = renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "account", saved: true, roles: ["tutor"], count: 3, pinned: null }, children: null }));
    expect(/data-door-place="(\w+)"/.exec(markup)![1]).toBe("first");
    expect(markup.indexOf('data-testid="home-yours"')).toBeLessThan(markup.indexOf('id="this-week-title"'));
    expect(markup.match(/data-door="beit-mitzvah"/g)).toHaveLength(1);
    expect(/data-door-place="(\w+)"/.exec(renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "sign-in" }, children: null })))![1]).toBe("mine");
    const member = renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "account", saved: true, roles: [], count: 2, pinned: null }, children: createElement("p", null, "Synthetic task") }));
    expect(member).toContain('data-yours-role="member"');
    expect(member).toContain("2 readings kept");
    expect(member).toContain('data-door-state="task"');
    expect(member.match(/id="beit-mitzvah-title"/g)).toHaveLength(1);
    const none = renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "account", saved: true, roles: [], count: 0, pinned: null }, children: null }));
    expect(none).not.toContain('data-testid="home-yours"');
  });
  // Student gaps A4 (2026-11-16): a signed-in student with an assigned reading sees it first, with its next step, then this Shabbat.
  test("a student's own reading comes first, above this Shabbat, with the next step; a student with none, and every other role, get no next step", () => {
    rememberRole("student");
    const pinned = { name: "Noa", ceremony: "2027-05-01", done: 0, total: 4 };
    const markup = renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "account", saved: true, roles: ["student"], count: 0, pinned }, children: null }));
    expect(/data-door-place="(\w+)"/.exec(markup)![1]).toBe("first");
    expect(markup.indexOf('data-door="beit-mitzvah"')).toBeLessThan(markup.indexOf('id="this-week-title"'));
    expect(markup.match(/data-door="beit-mitzvah"/g)).toHaveLength(1);
    expect(markup).toMatch(/class="button-start[^"]*"[^>]*data-testid="door-next"[^>]*href="\/mine\/reading#up-close"/);
    expect(markup).toContain('data-testid="yours-progress"');
    const done = renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "account", saved: true, roles: ["student"], count: 0, pinned: { ...pinned, done: 4 } }, children: null }));
    expect(done).toMatch(/data-testid="door-next"[^>]*data-step="run-through"[^>]*href="\/learn\/run-through"/);
    for (const account of [{ kind: "account", saved: true, roles: ["student"], count: 0, pinned: null }, { kind: "account", saved: true, roles: ["tutor"], count: 3, pinned: null }] as const) {
      const other = renderToStaticMarkup(createElement(FrontDoor, { account, children: null }));
      expect(other).not.toContain("door-next");
      expect(other.indexOf('data-door="beit-mitzvah"')).toBeLessThan(other.indexOf('id="this-week-title"'));
    }
    rememberRole("tutor");
    const tutorStudent = renderToStaticMarkup(createElement(FrontDoor, { account: { kind: "account", saved: true, roles: ["tutor", "student"], count: 0, pinned }, children: null }));
    expect(tutorStudent).not.toContain("door-next");
    rememberRole("student");
  });
  test("it replaces the Beit Mitzvah door and leads with the role's home", () => {
    rememberRole("student");
    const student = door(["student"]);
    expect(student).toContain(">My Readings</h2>");
    expect(student).toMatch(/href="\/mine"[^>]*>Open My Readings<\/a>/);
    expect(student).not.toContain(">Beit Mitzvah</h2>");
    // No remembered role among these: the highest leads.
    const both = door(["parent", "admin"]);
    expect(both).toContain(">Needs you</h2>");
    expect(both).toMatch(/data-testid="door-action" href="\/workspace\/admin"/);
    expect(both).not.toContain("Sign in");
    // The role last in leads: a parent who is also an admin, last in as a parent, gets the readings door.
    rememberRole("parent");
    expect(door(["parent", "admin"])).toContain(">My Readings</h2>");
    rememberRole("student");
  });
  test("an account with no role keeps the request and Sign out in the door", () => {
    const none = door([]);
    expect(none).toContain(">Beit Mitzvah</h2>");
    expect(none).toContain("Synthetic task");
    expect(none).not.toContain("Open My Readings");
  });
});

describe("the signed-out door and the page's one lake pill", () => {
  test("Sign in goes to /sign-in, Ask for an account is gone, and the form is not here", () => {
    const out = door("signed-out");
    expect(out).toContain(">My Readings</h2>");
    expect(out).toMatch(/href="\/sign-in"[^>]*>Sign in<\/a>/);
    expect(out).not.toContain("Ask for an account");
    for (const form of ["<form", "Continue with Google", "name=\"email\"", "Synthetic task"]) expect(out).not.toContain(form);
  });
  test("while access is checked the door says so and keeps its height", () => {
    const wait = door("loading");
    expect(wait).toContain('data-door-state="loading"');
    expect(wait).toContain('aria-busy="true"');
  });
  test("signed out, Chant your first verse is the page's one lake pill; Sign in is the white secondary pill", () => {
    for (const account of [null, { kind: "sign-in" } as const]) {
      const markup = renderToStaticMarkup(createElement(FrontDoor, { account, children: null }));
      expect(markup.match(/button-start/g)).toHaveLength(1);
      expect(markup).toMatch(/<a class="button-start[^"]*" href="\/learn\/chant\?lesson=torah-sof-pasuk" data-testid="learn-first-verse">/);
    }
    expect(door("signed-out")).toMatch(/class="button-hero-secondary[^"]*" href="\/sign-in"/);
  });
});

describe("Account is a list: who is signed in, Roles with the current one marked, the account's rows, then Sign out", () => {
  const view = (roles: Role[], current: Role | null, extra: Partial<SessionSummary> = {}, emailOffered: boolean | null = true) => renderToStaticMarkup(createElement(AccountView, { summary: summary(roles, extra), current, signingOut: false, problem: "", onRole: () => undefined, onSignOut: () => undefined, emailOffered }));
  // One menu (2026-12-19): Account holds only personal things. A one-role account has no Roles list (2026-11-16 walkthrough); Email settings waits for an offered email, for every role.
  test("Roles shows only with two or more roles; Email settings waits for an offered email, for every role", () => {
    for (const role of ["student", "parent", "tutor", "admin"] as const) expect(view([role], role)).not.toContain('data-testid="account-roles"');
    expect(view(["parent", "tutor"], "tutor")).toContain('data-testid="account-roles"');
    for (const role of ["student", "parent", "tutor", "admin"] as const) for (const offered of [false, null]) expect(view([role], role, {}, offered)).not.toContain('href="/workspace/email"');
    for (const role of ["student", "parent", "tutor", "admin"] as const) expect(view([role], role, {}, true)).toContain('href="/workspace/email"');
  });
  test("one row per role, each to its home, the current one marked", () => {
    const markup = view(["student", "tutor", "admin"], "tutor");
    for (const path of ["/mine", "/workspace/tutor", "/workspace/admin"]) expect(markup).toContain(`href="${path}"`);
    expect(markup.match(/data-tone="info"/g)).toHaveLength(1);
    expect(markup.indexOf('data-testid="account-roles"')).toBeLessThan(markup.indexOf('href="/workspace/email"'));
  });
  test("Account carries no Program pages: no View as, settings or account requests, for any role; Claude connections only for a tutor who is not the admin", () => {
    for (const roles of [["admin"], ["admin", "tutor"], ["tutor"], ["student"], ["parent"]] as Role[][]) {
      const markup = view(roles, roles[0], { approver: true });
      for (const href of ["/preview", "/workspace/settings", "/workspace/accounts", "/workspace/more"]) expect(markup).not.toContain(`href="${href}`);
      expect(markup).toContain('href="https://www.centralreform.org/beit-mitzvah/"');
      // A tutor's Claude connections is a personal setting (2026-12-20 review, item 11); the admin's stays under Program's Settings.
      expect(markup.includes('href="/workspace/claude"'), roles.join("+")).toBe(roles.length === 1 && roles[0] === "tutor");
    }
    expect(view(["tutor"], "tutor", {}, false)).toContain('href="/workspace/claude"');
  });
  test("an account with no role asks for one here; a role's account does not unless it has no saved layer", () => {
    expect(view([], null)).toContain("account-request");
    expect(view(["tutor"], "tutor")).not.toContain("account-request");
  });
});

// The one deliberate wording test for the landing doors and the one for Account: the visible words, in order.
const words = (markup: string) => markup.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "|").split("|").map(part => part.replace(/&#x27;/g, "'").trim()).filter(Boolean);
describe("wording", () => {
  test("the landing doors", () => {
    const out = "Sign in to save readings and keep your marks. Beit Mitzvah students and families find their assigned reading here.";
    expect(words(door("signed-out"))).toEqual(["My Readings", out, "Sign in"]);
    expect(words(door("loading"))).toEqual(["My Readings", out, "One moment while we check your access."]);
    rememberRole("tutor");
    expect(words(door(["tutor", "student"]))).toEqual(["Students", "Open Students"]);
    expect(words(door(["tutor"], 3))).toEqual(["Students", "Open Students"]);
    rememberRole("student");
    expect(words(door(["student"], null, { name: "Noa", ceremony: "2027-05-01", done: 3, total: 12 }))).toEqual(["Your reading", "Noa", "Beit Mitzvah, Sat, May 1, 2027", "Practice", "Open My Readings", "3 of 12 verses"]);
    expect(words(door(["parent"]))).toEqual(["My Readings", "Open My Readings"]);
    rememberRole("admin");
    expect(words(door(["admin"]))).toEqual(["Needs you", "Ceremonies, rehearsals and what is left to set up.", "Open Needs you"]);
    rememberRole("student");
    const learn = renderToStaticMarkup(createElement(FrontDoor, { account: null, children: null }));
    const learnCard = learn.slice(learn.indexOf('<h2 id="learn-title"'), learn.indexOf("</section>", learn.indexOf('<h2 id="learn-title"')));
    expect(words(learnCard.replace(/<p[^>]*data-testid="home-verse"[\s\S]*?<\/p>/, ""))).toEqual(["Learn to chant", "Start with one real verse. Hear each phrase, sing it back, put it together.", "Chant your first verse", "The course", "Learn the service", "Trope chart", "Recordings"]);
  });
  test("Account", () => {
    const markup = renderToStaticMarkup(createElement(AccountView, { summary: summary(["tutor"], { approver: true }), current: "tutor", signingOut: false, problem: "", onRole: () => undefined, onSignOut: () => undefined }));
    expect(words(markup)).toEqual(["Account", "You’re signed in", "Display name", "Loading name…",
      // Readings for everyone, decision 16 (plan D8): the one sentence under the N23 line.
      "Claude connections", "the Claude apps connected as you",
      "Readings you keep, with their marks and notes, can be seen by tutors and the rabbi.", "Need help?",
      "Signing out removes your private reading and notes from this device’s screen. Use it on a shared phone or computer.", "Sign out"]);
  });
});
