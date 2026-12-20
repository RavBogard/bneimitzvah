import { expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { guideHook, HOME_STRINGS, Overview, splitThreads } from "../../src/components/portal/public-reading/week-home";
import type { WeeklyGuideState } from "../../src/components/portal/public-reading/week-api";

// Spec 2026-12-20 B: Overview leads with the guide's hook when it has one and gives the closing "threads" paragraph its own block; the aliyot follow
// at full width under them (Daniel 2026-12-20: "Under the story, full width"), never a side column. Synthetic text only.
const overview = "A synthetic first paragraph.\n\nA synthetic second paragraph.\n\nA teacher might take up several threads: one, two and three.";
const state = (guide: Record<string, unknown>): WeeklyGuideState => ({ answer: { guide: guide as never, rabbiName: "Rabbi Synthetic" }, loading: false, failed: false, retry: () => {} });
const draw = (guide: Record<string, unknown>, hookInBand = false) => renderToStaticMarkup(createElement(Overview, { summary: null, guide: state(guide), rows: null, sections: [], slug: "vayera", picks: [], allVerses: [], onAliyah: () => {}, hookInBand }));
const aliyot = Array.from({ length: 7 }, (_, at) => `Synthetic line ${at + 1}.`);

test("the closing paragraph about what teachers take up is split off; any other summary is left whole", () => {
  expect(splitThreads(overview)).toEqual({ body: "A synthetic first paragraph.\n\nA synthetic second paragraph.", threads: "A teacher might take up several threads: one, two and three." });
  expect(splitThreads("Teachers return to the synthetic question.")).toEqual({ body: "Teachers return to the synthetic question.", threads: null });
  expect(splitThreads("One.\n\nTwo.")).toEqual({ body: "One.\n\nTwo.", threads: null });
});

test("the hook is optional: a string is the lede, anything else is none", () => {
  expect(guideHook({ guide: { hook: "  A synthetic hook.  " } })).toBe("A synthetic hook.");
  for (const guide of [{}, { hook: "" }, { hook: 3 }, null]) expect(guideHook({ guide })).toBeNull();
  expect(guideHook(null)).toBeNull();
});

test("with a hook, the lede comes first with the guide's label beneath it, then the summary, then the threads under their own heading", () => {
  const markup = draw({ overview, aliyot, highlights: [], hook: "A synthetic hook sentence." });
  const label = markup.indexOf('data-guide-label="claude-draft"'), hook = markup.indexOf('data-testid="week-hook"'), first = markup.indexOf("A synthetic first paragraph"), threads = markup.indexOf('data-testid="week-threads"');
  expect(label).toBeGreaterThan(-1);
  expect(hook).toBeGreaterThan(-1);
  expect(label).toBeGreaterThan(hook);
  expect(first).toBeGreaterThan(label);
  expect(threads).toBeGreaterThan(first);
  expect(markup).toContain(`>${HOME_STRINGS.threads}</h2>`);
  expect(markup.match(/data-guide-label=/g)).toHaveLength(1);
  expect(markup).not.toContain("data-has-aliyot");
  expect(markup.indexOf('data-testid="week-aliyah-lines"')).toBeGreaterThan(threads);
});

test("when the week band carries the hook, Overview shows no lede of its own and keeps the guide's label after the summary", () => {
  const markup = draw({ overview, aliyot, highlights: [], hook: "A synthetic hook sentence." }, true);
  expect(markup).not.toContain('data-testid="week-hook"');
  expect(markup.match(/data-guide-label=/g)).toHaveLength(1);
  expect(markup.indexOf('data-guide-label="claude-draft"')).toBeGreaterThan(markup.indexOf('data-testid="week-threads"'));
});

test("without a hook there is no lede and the label stays after the summary", () => {
  const markup = draw({ overview, aliyot, highlights: [] });
  expect(markup).not.toContain('data-testid="week-hook"');
  expect(markup.indexOf('data-guide-label="claude-draft"')).toBeGreaterThan(markup.indexOf('data-testid="week-threads"'));
});
