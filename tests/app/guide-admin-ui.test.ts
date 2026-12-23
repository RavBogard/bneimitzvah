import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { arrange, GuidesView, holdDescription, releaseDescription, type Actions } from "../../src/components/portal/workspace/guide-admin/workspace";
import { parseOverview, type Overview } from "../../src/components/portal/workspace/guide-admin/api";

// The admin's Guides page (gap A6). Invented rows only. Ordering and actions are asserted by test ids and data attributes;
// one test pins the page's wording deliberately.
const at = "2026-11-17T12:00:00.000Z";
const version = (n: number, extra: Record<string, unknown> = {}) => ({ version: n, origin: "claude", reviewed: false, changedAt: at, ...extra });
const answer = {
  ok: true, rabbiName: "Rabbi Synthetic", truncated: false,
  guides: [
    { kind: "torah", readingKey: "vayera", reading: { slug: "vayera", name: "Vayera", order: 3 }, state: "reviewed", current: version(1, { origin: "rabbi", reviewed: true }), visible: version(1, { origin: "rabbi", reviewed: true }), afterHold: null, href: "/read?reading=vayera&lens=study" },
    { kind: "torah", readingKey: "pekudei", reading: { slug: "pekudei", name: "Pekudei", order: 22 }, state: "held", current: version(2), visible: version(1, { reviewed: true }), href: "/read?reading=pekudei&lens=study" },
    { kind: "torah", readingKey: "noach", reading: { slug: "noach", name: "Noach", order: 1 }, state: "draft", current: version(3), visible: version(3), afterHold: version(1), href: "/read?reading=noach&lens=study" },
  ],
  discussions: [{ slug: "why-this-verse", title: "Why this verse", kind: "torah", status: "published", revision: 1, sourceCount: 2, reading: { slug: "noach", name: "Noach", order: 1 }, changedAt: at, href: "/read?reading=noach&lens=study" }],
  summaries: [
    { reading: "vayera", readingPlace: { slug: "vayera", name: "Vayera", order: 3 }, revision: 2, status: "draft", summary: "A synthetic draft.", outline: [1, 2, 3, 4, 5, 6, 7].map(aliyah => ({ aliyah, line: `Line ${aliyah}` })), changedAt: at, href: null },
    { reading: "noach", readingPlace: { slug: "noach", name: "Noach", order: 1 }, revision: 1, status: "approved", summary: "A synthetic approved summary.", outline: [1, 2, 3, 4, 5, 6, 7].map(aliyah => ({ aliyah, line: `Line ${aliyah}` })), credit: "Rabbi Synthetic", changedAt: at, href: "/read?reading=noach&lens=study" },
  ],
};
const actions: Actions = { releaseGuide: async () => {}, holdGuide: async () => {}, withdrawDiscussion: async () => {}, approveSummary: async () => {}, withdrawSummary: async () => {} };
const render = (overview: Overview) => renderToStaticMarkup(createElement(GuidesView, { overview, actions }));

test("held guide drafts and unapproved summaries come first, under their own heading, before the readings in calendar order", () => {
  const overview = parseOverview(answer), { waiting, groups } = arrange(overview);
  expect(waiting.map(item => item.type === "guide" ? `guide:${item.row.readingKey}` : item.type === "summary" ? `summary:${item.row.reading}:${item.row.status}` : "discussion"))
    .toEqual(["summary:vayera:draft", "guide:pekudei"]);
  expect(groups.map(group => group.key)).toEqual(["noach", "vayera"]);
  expect(groups[0].items.map(item => item.type)).toEqual(["guide", "summary", "discussion"]);
  const markup = render(overview);
  const waitingAt = markup.indexOf('data-testid="guide-admin-waiting"'), readingsAt = markup.indexOf('data-testid="guide-admin-readings"');
  expect(waitingAt).toBeGreaterThan(-1);
  expect(waitingAt).toBeLessThan(readingsAt);
  expect(markup.indexOf('data-state="held"')).toBeGreaterThan(waitingAt);
  expect(markup.indexOf('data-state="held"')).toBeLessThan(readingsAt);
  // Release sits only on a held guide, Hold only on a released one (Daniel 2026-11-17); neither offers a review.
  expect(markup.match(/data-testid="guide-admin-release"/g)).toHaveLength(1);
  expect(markup.match(/data-testid="guide-admin-hold"/g)).toHaveLength(2);
  const held = markup.slice(markup.indexOf('data-state="held"'), markup.indexOf("</li>", markup.indexOf('data-state="held"')));
  expect(held).toContain('data-testid="guide-admin-release"');
  expect(held).not.toContain('data-testid="guide-admin-hold"');
  expect(markup).not.toMatch(/data-testid="guide-admin-review/);
  // Approval sits only on a draft, under its text; withdrawal on a published discussion and a non-withdrawn summary.
  expect(markup.match(/data-testid="guide-admin-approve"/g)).toHaveLength(1);
  expect(markup.match(/data-testid="guide-admin-withdraw-summary"/g)).toHaveLength(2);
  expect(markup.match(/data-testid="guide-admin-withdraw-discussion"/g)).toHaveLength(1);
  expect(markup.indexOf('data-testid="guide-admin-approve"')).toBeGreaterThan(markup.indexOf('data-testid="guide-admin-summary-text"'));
  // Reader addresses are only ever /read pages.
  for (const match of markup.matchAll(/data-testid="guide-admin-open"[^>]*href="([^"]+)"|href="([^"]+)"[^>]*data-testid="guide-admin-open"/g)) expect(match[1] ?? match[2]).toMatch(/^\/read\?/);
});

test("an empty congregation shows the empty state, and an address that is not a /read page is refused", () => {
  const empty = render(parseOverview({ ...answer, guides: [], discussions: [], summaries: [] }));
  expect(empty).not.toContain("guide-admin-waiting");
  expect(empty).not.toContain("guide-admin-readings");
  expect(() => parseOverview({ ...answer, discussions: [{ ...answer.discussions[0], href: "https://evil.example/" }] })).toThrow();
  expect(() => parseOverview({ ...answer, guides: [{ ...answer.guides[0], state: "published" }] })).toThrow();
  expect(() => parseOverview({ ...answer, guides: [{ ...answer.guides[0], afterHold: { version: "1" } }] })).toThrow();
});

test("reading and status filters apply to both sections, and the catalog offers later results in bounded pages", () => {
  const overview = parseOverview(answer);
  const { waiting, groups } = arrange(overview, { query: "  NÓACH ", status: "published" });
  expect(waiting).toHaveLength(0);
  expect(groups.map(group => [group.key, group.items.map(item => item.type)])).toEqual([["noach", ["discussion"]]]);
  expect(arrange(overview, { query: "Vayera", status: "draft" }).waiting.map(item => item.type)).toEqual(["summary"]);
  const discussions = Array.from({ length: 13 }, (_, index) => ({ ...overview.discussions[0], slug: `synthetic-${index}` }));
  const markup = render({ ...overview, discussions });
  expect(markup).toContain('type="search"');
  expect(markup).toContain('data-testid="guide-admin-count"');
  expect(markup).toContain('aria-label="Reading results pages"');
  expect((markup.match(/data-testid="guide-admin-(guide|summary|discussion)"/g) ?? []).length).toBe(12);
});

test("the page's wording, pinned once", () => {
  const markup = render(parseOverview(answer));
  expect(markup).toContain("Waiting for Rabbi Synthetic");
  expect(markup).toContain("Hidden study guides, and portion summaries that need approval. Readers do not see these yet.");
  expect(markup).toContain("Readers see version 1 until version 2 is published.");
  expect(markup).not.toContain("Release it through Claude");
  expect(markup).toContain("By reading");
  expect(markup).toContain("Approve revision 2");
  expect(markup).toContain("Open the study page");
  expect(render(parseOverview({ ...answer, guides: [], discussions: [], summaries: [] }))).toContain("No study content yet");
  expect(markup).not.toMatch(/[A-Za-z.]!|practise/);
  // The release and hold confirmations say what readers will then see: version, writer, review state and label, or no guide.
  const [vayera, pekudei, noach] = parseOverview(answer).guides;
  expect(releaseDescription(pekudei, "Rabbi Synthetic", "CRC")).toBe('Readers then see version 2, written by Claude, not reviewed. Its label reads "Written by Claude for CRC · not yet reviewed by Rabbi Synthetic." It takes the place of version 1.');
  expect(holdDescription(noach, "Rabbi Synthetic", "CRC")).toBe('Readers then see version 1, written by Claude, not reviewed. Its label reads "Written by Claude for CRC · not yet reviewed by Rabbi Synthetic." Version 3 stays hidden until it is published again.');
  expect(holdDescription(vayera, "Rabbi Synthetic", "CRC")).toBe("Readers then see no guide for this reading until version 1 is published again.");
});
