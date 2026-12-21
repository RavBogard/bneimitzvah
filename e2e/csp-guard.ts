import { test as base, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export * from "@playwright/test";

/**
 * Every browser test fails on a Content Security Policy violation (2026-12-21): each page of the test's context reports any violation it
 * sees (the securitypolicyviolation event, and the browser's own "Refused to …" console line), and the test fails after it runs. Specs
 * import `test` and `expect` from here instead of from @playwright/test.
 */
export const test = base.extend<{ cspGuard: void }>({
  cspGuard: [async ({ context }, use) => {
    const violations: string[] = [];
    const watch = (page: Page) => page.on("console", message => {
      const text = message.text();
      if (text.startsWith("CSP-VIOLATION ") || /violates the following Content Security Policy/.test(text)) violations.push(`${page.url()} ${text}`.slice(0, 500));
    });
    context.pages().forEach(watch); context.on("page", watch);
    await context.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", event =>
        console.error(`CSP-VIOLATION ${event.effectiveDirective} ${event.blockedURI || "inline"} ${event.sourceFile}:${event.lineNumber}`));
    });
    await use();
    expect(violations, "Content Security Policy violations").toEqual([]);
  }, { auto: true }],
});
