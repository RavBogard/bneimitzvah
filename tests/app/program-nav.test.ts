import { describe, expect, it } from "vitest";
import { programNav, programPage, programRole } from "../../src/components/portal/shell/program";

// Program's one sub-navigation (2026-12-19, one menu). Where links live, not who may open a page. Browser checks are in e2e/one-menu.spec.ts.
const keys = (role: "admin" | "tutor", pathname: string, extra: { approver?: boolean; emailOffered?: boolean } = {}) => {
  const model = programNav({ role, pathname, approver: extra.approver ?? false, emailOffered: extra.emailOffered ?? false });
  return model && { primary: model.primary.map(link => link.key), current: model.primary.filter(link => link.current).map(link => link.key), secondary: model.secondary?.links.map(link => link.key) ?? null, sub: model.secondary?.links.filter(link => link.current).map(link => link.key) ?? [] };
};

describe("the admin's Program", () => {
  it("is Needs you, Students, People, Guides and Settings, with one current on each Program page", () => {
    expect(keys("admin", "/workspace/admin")).toEqual({ primary: ["needs-you", "students", "people", "guides", "settings"], current: ["needs-you"], secondary: null, sub: [] });
    for (const path of ["/workspace/admin/students", "/workspace/admin/students/x/reading", "/workspace/admin/students/x/access"]) expect(keys("admin", path)?.current, path).toEqual(["students"]);
    expect(keys("admin", "/workspace/admin/invitations")).toMatchObject({ current: ["people"], secondary: ["invitations", "tutors", "accounts"], sub: ["invitations"] });
    expect(keys("admin", "/workspace/accounts")).toMatchObject({ current: ["people"], sub: ["accounts"] });
    expect(keys("admin", "/workspace/admin/guide-sharing")).toMatchObject({ current: ["guides"], secondary: ["guides", "share"], sub: ["share"] });
    expect(keys("admin", "/workspace/admin/settings")).toMatchObject({ current: ["settings"], secondary: ["congregation", "claude", "view-as"], sub: ["congregation"] });
    expect(keys("admin", "/workspace/claude")?.sub).toEqual(["claude"]);
  });
  it("offers Email in Settings only while the congregation sends portal email", () => {
    expect(keys("admin", "/workspace/email", { emailOffered: true })).toMatchObject({ current: ["settings"], secondary: ["congregation", "email", "claude", "view-as"], sub: ["email"] });
    expect(keys("admin", "/workspace/email")?.secondary).not.toContain("email");
  });
  it("is absent from pages that are not Program's", () => {
    for (const path of ["/mine", "/mine/reading", "/account", "/read", "/workspace/practice/x"]) expect(keys("admin", path), path).toBeNull();
  });
});

describe("the tutor's Program", () => {
  it("is Students, with Link requests for a tutor who approves them; Claude connections is on Account (2026-12-20 review, item 11)", () => {
    expect(keys("tutor", "/workspace/tutor")).toEqual({ primary: ["students"], current: ["students"], secondary: null, sub: [] });
    expect(keys("tutor", "/workspace/tutor/x")?.current).toEqual(["students"]);
    expect(keys("tutor", "/mine/learner/x")?.current).toEqual(["students"]);
    expect(keys("tutor", "/workspace/accounts", { approver: true })).toMatchObject({ primary: ["students", "requests"], current: ["requests"] });
    for (const path of ["/mine", "/workspace/email", "/workspace/admin/settings", "/workspace/claude"]) expect(keys("tutor", path), path).toBeNull();
  });
  it("belongs to the admin first, then the tutor; a student or parent has none", () => {
    expect(programRole(["admin", "tutor"])).toBe("admin");
    expect(programRole(["tutor", "parent"])).toBe("tutor");
    expect(programRole(["student", "parent"])).toBeNull();
    expect(programNav({ role: null, pathname: "/workspace/admin", approver: false, emailOffered: false })).toBeNull();
    expect(programPage("tutor", "/workspace/admin/settings")).toBe(false);
  });
});
