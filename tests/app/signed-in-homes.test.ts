import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HUB_PARTS, HUB_STRINGS, HubCard, HubCards, HubHeader, PartBar, parsePart, partAddress, partFromLocation } from "../../src/components/portal/workspace/student-hub";
import { FIRST_VISIT_KEY, FIRST_VISIT_STRINGS, FirstVisitLine, firstVisitLine, firstVisitRole } from "../../src/components/portal/mine/first-visit";
import { PREVIEW_STRINGS } from "../../src/components/portal/role-preview/preview";
import { setupWorkspaceHref } from "../../src/components/portal/workspace/staff/student-setup-address";

const ID = "00000000-0000-4000-8000-0000000000b1";

describe("the student hub's parts", () => {
  it("reads only the five part names", () => {
    for (const part of HUB_PARTS) expect(parsePart(part)).toBe(part);
    for (const other of [null, undefined, "", "Reading", "student", "../setup", "setup "]) expect(parsePart(other)).toBeNull();
  });

  it("lands every old deep link on its matching part", () => {
    const cases: Array<[string, string, string | null, boolean]> = [
      ["?part=lessons", "", "lessons", true],
      ["?part=setup", "#up-close:Genesis%201%3A1", "setup", true],
      ["", "#service-parts", "service", false],
      ["", "#service-parts?source=music&part=synthetic-closing", "service", true],
      ["", "#lessons", "lessons", false],
      ["", "#tutor-lesson-and-practice", "lessons", false],
      ["", "#student-setup", "setup", false],
      ["", "#family-honors", "honors", false],
      ["?tab=honors", "", "honors", false],
      ["?tab=service", "", "service", false],
      ["?tab=lessons", "", "lessons", false],
      ["?tab=reading", "", "reading", false],
      ["", "#practice", "reading", true],
      ["", "#edit-verses", "reading", true],
      ["", "#up-close", "reading", true],
      ["", "#up-close:Genesis%201%3A1", "reading", true],
      ["", "", null, true],
      ["?tab=nothing", "#nowhere", null, true],
      ["?part=bogus", "", null, true],
    ];
    for (const [search, hash, part, keepHash] of cases) expect(partFromLocation(search, hash), `${search}${hash}`).toEqual({ part, keepHash });
  });

  it("writes the part into the same address and nothing else about it", () => {
    expect(partAddress(`/workspace/tutor/${ID}`, "", "lessons")).toBe(`/workspace/tutor/${ID}?part=lessons`);
    expect(partAddress(`/mine/child/${ID}`, "?tab=honors", "honors")).toBe(`/mine/child/${ID}?part=honors`);
    expect(partAddress("/mine/reading", "?part=service&from=today", null)).toBe("/mine/reading?from=today");
    expect(partAddress("/mine/reading", "?part=service", "reading", "#practice")).toBe("/mine/reading?part=reading#practice");
    // The path is the page's own: a part never chooses whose page it is.
    for (const part of HUB_PARTS) expect(partAddress(`/workspace/admin/students/${ID}/reading`, `?part=${part}`, part).startsWith(`/workspace/admin/students/${ID}/reading?`)).toBe(true);
  });

  it("sends the setup crumbs to the Setup part of the admin's student page", () => {
    expect(setupWorkspaceHref(ID)).toBe(`/workspace/admin/students/${ID}/reading?part=setup`);
  });

  it("renders a header, a card per part with its own open link, and a way back", () => {
    const open = () => {};
    const hub = renderToStaticMarkup(createElement("div", null,
      createElement(HubHeader, { title: "Synthetic Learner", line: "Bereshit" }),
      createElement(HubCards, { label: HUB_STRINGS.readingOf("Synthetic"), children: HUB_PARTS.map(part => createElement(HubCard, { key: part, part, onOpen: open, title: HUB_STRINGS[part] })) })));
    expect(hub).toContain('data-testid="hub-header"');
    expect(hub).toContain('id="hub-heading"');
    for (const part of HUB_PARTS) {
      expect(hub).toContain(`data-testid="hub-card-${part}"`);
      expect(hub).toContain(`data-testid="hub-open-${part}"`);
    }
    const bar = renderToStaticMarkup(createElement(PartBar, { back: HUB_STRINGS.back("Synthetic"), onOpen: open }));
    expect(bar).toContain('data-testid="part-bar"');
    expect(bar).toContain('data-testid="part-back"');
  });

  it("names the child and never uses a pronoun", () => {
    const words = [...Object.values(HUB_STRINGS).map(value => typeof value === "function" ? value("Synthetic") : value),
      ...Object.values(FIRST_VISIT_STRINGS).map(value => typeof value === "function" ? value("Synthetic") : value), PREVIEW_STRINGS.back,
      ...(["admin", "tutor", "student", "parent", "public"] as const).map(PREVIEW_STRINGS.viewing)];
    for (const text of words) {
      expect(text).not.toMatch(/\b(he|she|him|her|his|hers|they|them|their)\b/i);
      expect(text).not.toContain("!");
    }
  });
});

describe("the first-visit line", () => {
  it("picks one role, in order, and none for an admin alone", () => {
    expect(firstVisitRole(["student", "parent", "tutor"])).toBe("student");
    expect(firstVisitRole(["parent", "tutor", "admin"])).toBe("parent");
    expect(firstVisitRole(["tutor", "admin"])).toBe("tutor");
    expect(firstVisitRole([])).toBe("member");
    expect(firstVisitRole(["admin"])).toBeNull();
  });

  it("names the first child for a parent", () => {
    expect(firstVisitLine("parent", "Synthetic")).toBe(FIRST_VISIT_STRINGS.parent("Synthetic"));
    expect(firstVisitLine("parent", null)).toBe(FIRST_VISIT_STRINGS.parentNoName);
    expect(firstVisitLine("member", null)).toBe(FIRST_VISIT_STRINGS.member);
  });

  it("shows nothing before the device has been asked, and keeps only the role on the device", () => {
    expect(renderToStaticMarkup(createElement(FirstVisitLine, { roles: ["student"] }))).toBe("");
    expect(FIRST_VISIT_KEY).toBe("crc-torah:first-visit/v1");
  });
});
