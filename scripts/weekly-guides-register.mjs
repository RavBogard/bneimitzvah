// Regenerates the list of fuller weekly guides in weekly/index.ts and their reviewed digests in repo-policy.mjs after a file is added or changed.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

const dir = new URL("../src/server/guide-admin/weekly/", import.meta.url);
const slugs = (await readdir(dir)).filter(name => name.endsWith(".json")).map(name => name.slice(0, -5)).sort();
const name = slug => slug.replace(/-(.)/g, (_, c) => c.toUpperCase());
const index = new URL("index.ts", dir), source = await readFile(index, "utf8");
const comment = source.slice(source.indexOf("/**"), source.indexOf("*/") + 2);
await writeFile(index, `${slugs.map(slug => `import ${name(slug)} from "./${slug}.json";`).join("\n")}\n\n${comment}\nexport const WEEKLY_GUIDE_FILES: Readonly<Record<string, unknown>> = Object.freeze({ ${slugs.map(slug => name(slug) === slug ? slug : `"${slug}": ${name(slug)}`).join(", ")} });\n`);
const policy = new URL("repo-policy.mjs", import.meta.url), text = await readFile(policy, "utf8");
const rows = await Promise.all(slugs.map(async slug => `  ["${slug}", "${createHash("sha256").update((await readFile(new URL(`${slug}.json`, dir), "utf8")).replaceAll("\r\n", "\n")).digest("hex")}"],`));
await writeFile(policy, text.replace(/(const WEEKLY_GUIDE_DIGESTS = new Map\(\[\n)[\s\S]*?(\]\);)/, `$1${rows.join("\n")}\n$2`));
console.log(`${slugs.length} weekly guides registered`);
