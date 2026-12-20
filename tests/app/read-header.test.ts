import { expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MoreScope, ReadHeader } from "../../src/components/portal/public-reading/read-header";

// B6: the reader's More sheet is the Change sheet. The button says Change, the dialog is named Change reading, and its contents run
// Find a reading first, then "In this reading" over the passage's own controls, and nothing else: C1 and C3 moved the actions out.
const render = (open: boolean) => renderToStaticMarkup(createElement(MoreScope, { initiallyOpen: open, children: createElement(ReadHeader, { name: "Vayera", line: "Torah" }) }));

test("Change is an icon named Change reading, the sheet is Change reading, and nothing says More", () => {
  // 2026-12-20 B: Change left the title block's pills for an icon beside the week arrows.
  const markup = render(false);
  expect(markup).toMatch(/<button[^>]*data-more-button=""[^>]*aria-label="Change reading"[^>]*><svg/);
  expect(markup).toContain(">Change reading</h");
  expect(markup).not.toContain(">More<");
  expect(markup).toContain('aria-haspopup="dialog"');
});

test("Find a reading comes first while the sheet is open, then the sheet's own extra; closed, the calendar is not asked for", () => {
  const open = renderToStaticMarkup(createElement(MoreScope, { initiallyOpen: true, children: createElement(ReadHeader, { name: "Vayera", line: "Torah", sheetExtra: () => createElement("p", { "data-testid": "sheet-extra" }) }) }));
  const find = open.indexOf('data-testid="find-reading"'), extra = open.indexOf('data-testid="sheet-extra"');
  expect(find).toBeGreaterThan(-1);
  expect(extra).toBeGreaterThan(find);
  expect(open).toContain('data-place="sheet"');
  expect(render(false)).not.toContain('data-testid="find-reading"');
});
