import { expect, test } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteBarView } from "../../src/components/site/site-bar";
import { currentPlace, placesFor, placesHidden, PLACE_LABELS } from "../../src/components/site/places";
import { SiteFooter } from "../../src/components/site/site-footer";

// One menu for everyone (2026-12-19). The bar draws the places twice: in the row (shown from 1000px) and in the bottom bar (below it).
const bar = (props: Partial<Parameters<typeof SiteBarView>[0]> = {}) => renderToStaticMarkup(createElement(SiteBarView, { signedIn: false, pathname: "/", ...props }));
const links = (markup: string) => [...markup.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map(match => [match[1], match[2].replace(/<[^>]+>/g, "")] as const);
const nav = (markup: string, where: "top" | "bottom") => new RegExp(`<nav[^>]*data-site-places="${where}"[^>]*>(.*?)</nav>`, "s").exec(markup)?.[1] ?? "";
const places = (markup: string, where: "top" | "bottom" = "top") => [...nav(markup, where).matchAll(/data-place="([^"]+)"/g)].map(match => match[1]);
const TODAY = "2026-12-19";

test("signed out: the brand, Beta, then This week, Readings, Learn and Sign in, in the row and in the bottom bar alike", () => {
  const markup = bar();
  expect(markup.match(/data-beta-mark/g)).toHaveLength(1);
  expect(markup).toContain('data-site-bar="site"');
  for (const where of ["top", "bottom"] as const) expect(places(markup, where), where).toEqual(["week", "readings", "learn", "sign-in"]);
  expect(links(nav(markup, "top"))).toEqual([["/", "This week"], ["/readings", "Readings"], ["/learn", "Learn"], ["/sign-in", "Sign in"]]);
  expect(markup).not.toContain("account-button");
});

test("every role gets the same four places; Program is a fifth for the admin and the tutor only", () => {
  expect(places(bar({ signedIn: true }))).toEqual(["week", "readings", "learn", "mine"]);
  expect(places(bar({ signedIn: true, program: "admin" }))).toEqual(["week", "readings", "learn", "mine", "program"]);
  expect(places(bar({ signedIn: true, program: "tutor" }))).toEqual(["week", "readings", "learn", "mine", "program"]);
  expect(links(nav(bar({ signedIn: true, program: "admin" }), "top")).at(-1)).toEqual(["/workspace/admin", "Program"]);
  expect(links(nav(bar({ signedIn: true, program: "tutor" }), "top")).at(-1)).toEqual(["/workspace/tutor", "Program"]);
  // Program never shows signed out, whatever a hint says.
  expect(places(bar({ signedIn: false, program: "admin" }))).toEqual(["week", "readings", "learn", "sign-in"]);
});

test("the bottom bar shows an icon and a label for every place, never an icon alone; the row shows labels", () => {
  const bottom = nav(bar({ signedIn: true, program: "admin" }), "bottom");
  const items = [...bottom.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map(match => match[1]);
  expect(items).toHaveLength(5);
  for (const item of items) { expect(item).toMatch(/<svg[^>]*aria-hidden="true"/); expect(item).toMatch(/class="site-place-label"( aria-hidden="true")?>[^<]+</); }
  expect(nav(bar({ signedIn: true }), "top")).not.toContain("<svg");
  const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
  expect(css).toMatch(/@media \(min-width: 1000px\) \{[^}]*\.site-places-top \{ display: block; \}[^}]*\.site-places-bottom \{ display: none; \}/);
});

test("with Program's five places the bottom bar says Mine, keeping My Readings as the name; everyone else, and the row, say My Readings", () => {
  // 2026-12-20 review, item 10 ("Mine" approved): five places each fit one line at 360px.
  for (const program of ["admin", "tutor"] as const) {
    const markup = nav(bar({ signedIn: true, program }), "bottom");
    expect(markup).toContain('data-place="mine"');
    expect(markup).toMatch(/<a [^>]*aria-label="My Readings"[^>]*>.*?<span class="site-place-label" aria-hidden="true">Mine<\/span>/);
    expect(nav(bar({ signedIn: true, program }), "top")).toContain('site-place-label">My Readings');
  }
  expect(nav(bar({ signedIn: true }), "bottom")).toContain('site-place-label">My Readings');
  expect(nav(bar({ signedIn: true }), "bottom")).not.toContain('aria-label="My Readings"');
  expect(nav(bar({ signedIn: true, program: "admin" }), "bottom")).not.toContain("Saved");
  const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
  expect(css).toMatch(/\.site-places-bottom \.site-place \{[^}]*min-height: 4rem[^}]*white-space: normal/);
});

test("the brand link carries Siona Benjamin's disc at 28px with an empty alt, before the name, in both modes, and is still named CRC Torah", () => {
  for (const mode of ["site", "minimal"] as const) {
    const markup = bar({ mode });
    const brand = /<a class="portal-brand"[^>]*>(.*?)<\/a>/s.exec(markup)![1];
    expect(brand, mode).toMatch(/^<img [^>]*src="\/brand\/mural-64\.webp"[^>]*srcSet="\/brand\/mural-64\.webp 1x, \/brand\/mural-128\.webp 2x"[^>]*\/>CRC Torah$/);
    expect(brand, mode).toContain('alt=""');
    expect(brand, mode).toContain('width="28"');
    expect(brand, mode).toContain('height="28"');
    expect(links(markup)[0], mode).toEqual(["/", "CRC Torah"]);
  }
});

test("minimal mode: the brand and Beta only, no places and no bottom bar; a print page adds Back", () => {
  const markup = bar({ mode: "minimal" });
  expect(markup).toContain('data-site-bar="minimal"');
  expect(markup).not.toContain("<nav");
  expect(links(markup)).toEqual([["/", "CRC Torah"]]);
  expect(markup.match(/data-beta-mark/g)).toHaveLength(1);
  expect(bar({ mode: "minimal", backLink: "/read" })).toMatch(/<a [^>]*data-testid="site-back"[^>]*href="\/read"/);
});

test("signed in, the row ends with the Account icon; the bottom bar holds the places only", () => {
  const markup = bar({ signedIn: true });
  expect(markup).toMatch(/<a [^>]*data-testid="account-button"[^>]*href="\/account"[^>]*aria-label="Account"/);
  expect(nav(markup, "bottom")).not.toContain("account-button");
  expect(markup).not.toContain("Sign in");
});

test("which place is current", () => {
  const cases: [string, string | null, string | null][] = [
    ["/read", null, "week"], ["/read", "step=chant", "week"], ["/read", `date=${TODAY}`, "week"], ["/read", "date=2027-01-02", "readings"], ["/read", "kind=haftarah", "readings"],
    ["/read", "reading=rosh-hashanah-1", "readings"], ["/read", "ref=Genesis+1%3A1-5&kind=torah", "readings"], ["/read", "saved=00000000-0000-4000-8000-000000000000", "mine"],
    ["/readings", null, "readings"], ["/recordings", null, "readings"], ["/learn", null, "learn"], ["/learn/review", null, "learn"], ["/trope-chart", null, "learn"],
    ["/mine", null, "mine"], ["/mine/reading", null, "mine"], ["/mine/child/x", null, "mine"], ["/workspace/practice/x", null, "mine"],
    ["/account", null, null], ["/", null, "week"], ["/minefield", null, null], ["/reading-list", null, null], ["/learned", null, null], ["/sign-in", null, "sign-in"],
  ];
  for (const [path, search, expected] of cases) expect(currentPlace(path, search, null, TODAY), `${path}?${search ?? ""}`).toBe(expected);
  for (const path of ["/workspace/admin", "/workspace/admin/students", "/workspace/admin/students/x/reading", "/workspace/admin/invitations", "/workspace/accounts", "/workspace/admin/settings", "/workspace/claude", "/workspace/email", "/workspace/admin/guides"]) {
    expect(currentPlace(path, null, "admin"), path).toBe("program");
  }
  for (const path of ["/workspace/tutor", "/workspace/tutor/x", "/mine/learner/x"]) expect(currentPlace(path, null, "tutor"), path).toBe("program");
  // A tutor's Claude connections is on Account (2026-12-20 review, item 11): no place is current there.
  expect(currentPlace("/workspace/claude", null, "tutor")).toBeNull();
  // Email settings is personal for everyone but the admin.
  expect(currentPlace("/workspace/email", null, "tutor")).toBeNull();
  expect(currentPlace("/workspace/email", null, null)).toBeNull();
  // One place at most is current, in each bar.
  for (const [pathname, search] of [["/learn/review", null], ["/workspace/admin", null], ["/read", "date=2027-01-02"]] as const) {
    const items = placesFor({ signedIn: true, program: "admin", pathname, search, today: TODAY });
    expect(items.filter(item => item.current), pathname).toHaveLength(1);
  }
  const markup = bar({ signedIn: true, pathname: "/learn/review" });
  expect(nav(markup, "top").match(/aria-current="page"/g)).toHaveLength(1);
  expect(nav(markup, "bottom").match(/aria-current="page"/g)).toHaveLength(1);
  // `/` is this week's reading page (Daniel 2026-12-20), so This week is current there.
  expect(nav(bar({ pathname: "/" }), "top").match(/aria-current="page"[^>]*href="\/"/g)).toHaveLength(1);
});

test("the menu's words are the approved words and nothing else", () => {
  expect(Object.values(PLACE_LABELS)).toEqual(["This week", "Readings", "Learn", "My Readings", "Sign in", "Program"]);
  expect(renderToStaticMarkup(createElement(SiteFooter))).toBe('<footer class="site-footer"><p>Central Reform Congregation · <a href="/about">About</a> · Your account stays private.</p><p>A project of <a href="https://danielbogard.com" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Rabbi Daniel Bogard</a></p></footer>');
});

test("on a page with the reader's dock, the bottom bar steps away scrolling down and returns scrolling up, near the top or at the foot", () => {
  expect(placesHidden({ hidden: false, delta: 40, scrollY: 400, atFoot: false })).toBe(true);
  expect(placesHidden({ hidden: true, delta: -40, scrollY: 360, atFoot: false })).toBe(false);
  expect(placesHidden({ hidden: true, delta: 40, scrollY: 30, atFoot: false })).toBe(false);
  expect(placesHidden({ hidden: true, delta: 40, scrollY: 4000, atFoot: true })).toBe(false);
  expect(placesHidden({ hidden: true, delta: 4, scrollY: 400, atFoot: false })).toBe(true);
  // No slide under reduced motion.
  expect(readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8")).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \.site-places-bottom, \.site-places-bottom\[data-away\] \{ transition: none; \} \}/);
});

const sourceFiles = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith(".tsx") ? [path] : [];
});

test("no page draws its own header row or footer: the site bar and the one site footer are the only ones", () => {
  for (const path of sourceFiles("src")) {
    if (path.endsWith("site-bar.tsx") || path.endsWith("site-footer.tsx")) continue;
    const text = readFileSync(path, "utf8");
    expect(text, path).not.toMatch(/className="portal-brand"|className=\{?["`][^"`]*portal-header|portal-footer|site-credit|app-bar-account|app-bar-learn/);
  }
});
