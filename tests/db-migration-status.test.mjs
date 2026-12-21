import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { checkDatabase, formatCheck, formatVerify, journalEntries, main, migrationStatus, verifyDatabase } from "../scripts/db-migration-status.mjs";

// The migrate workflow's check and verify (gap analysis 2026-12-21, area A), with a fake client: what is pending, by file name; a verify that
// fails on a count mismatch or on any tenant table without forced row-level security; and output that never carries connection detail.
const entries = journalEntries();
const fake = ({ applied, tables, missingLedger = false }) => ({
  async query(text) {
    if (text.includes("__drizzle_migrations")) {
      if (missingLedger) throw Object.assign(new Error("relation does not exist"), { code: "42P01" });
      return { rows: applied.map(created_at => ({ created_at: String(created_at) })) };
    }
    if (text.includes("pg_class")) return { rows: tables };
    throw new Error("unexpected query");
  },
});
const allTables = [{ name: "student", enabled: true, forced: true }, { name: "site_failure", enabled: true, forced: true }];

test("the journal lists every migration file in order, and pending is what drizzle would still apply", async () => {
  assert.ok(entries.length >= 71);
  assert.equal(entries.at(-1).file, "0072_function_search_paths.sql");
  for (let index = 1; index < entries.length; index++) assert.ok(entries[index].file > entries[index - 1].file && entries[index].when > entries[index - 1].when);
  const all = entries.map(entry => entry.when);
  assert.deepEqual(migrationStatus(all, entries), { applied: entries.length, files: entries.length, pending: [], missing: [], stray: [] });
  assert.deepEqual(migrationStatus(all.slice(0, -2), entries).pending, entries.slice(-2).map(entry => entry.file));
  assert.deepEqual(await checkDatabase(fake({ applied: [], tables: [], missingLedger: true }), entries), { applied: 0, files: entries.length, pending: entries.map(entry => entry.file), missing: entries.map(entry => entry.file), stray: [] });
  assert.deepEqual(formatCheck(migrationStatus(all.slice(0, -1), entries)), [`Applied migrations: ${entries.length - 1} of ${entries.length} files`, "Pending: 1", "  0072_function_search_paths.sql"]);
});

test("verify passes only when every file is applied and every tenant table has row-level security enabled and forced", async () => {
  const all = entries.map(entry => entry.when);
  const good = await verifyDatabase(fake({ applied: all, tables: allTables }), entries);
  assert.equal(good.ok, true);
  assert.equal(formatVerify(good).at(-1), "Verified");
  const behind = await verifyDatabase(fake({ applied: all.slice(0, -1), tables: allTables }), entries);
  assert.equal(behind.ok, false);
  // Matched, not counted: one file swapped for a stray entry keeps the count equal and still fails, naming both.
  const swapped = await verifyDatabase(fake({ applied: [...all.slice(0, 5), ...all.slice(6), Date.UTC(2020, 0, 1)], tables: allTables }), entries);
  assert.equal(swapped.applied, swapped.files);
  assert.equal(swapped.ok, false);
  assert.deepEqual(swapped.missing, [entries[5].file]);
  assert.deepEqual(swapped.stray, ["applied entry with no file, journal instant 2020-01-01T00:00:00.000Z"]);
  const lines = formatVerify(swapped);
  assert.ok(lines.includes(`Not applied: ${entries[5].file}`));
  assert.ok(lines.includes("Stray: applied entry with no file, journal instant 2020-01-01T00:00:00.000Z"));
  const loose = await verifyDatabase(fake({ applied: all, tables: [...allTables, { name: "membership", enabled: true, forced: false }, { name: "page_view", enabled: false, forced: false }] }), entries);
  assert.equal(loose.ok, false);
  assert.deepEqual(loose.unforced, ["membership", "page_view"]);
  assert.deepEqual(formatVerify(loose).slice(-4), ["Row-level security not enabled and forced on 2:", "  membership", "  page_view", "Verification failed"]);
  // The host lookup is the one table outside row-level security by design; any other is named.
  assert.equal((await verifyDatabase(fake({ applied: all, tables: [...allTables, { name: "tenant_host", enabled: false, forced: false }] }), entries)).ok, true);
  // No tenant table at all is a wrong database, not a pass.
  assert.equal((await verifyDatabase(fake({ applied: all, tables: [] }), entries)).ok, false);
});

test("a missing, pooled or unreachable connection prints one fixed sentence and nothing of the connection", async () => {
  const lines = [];
  const write = line => lines.push(line);
  const direct = ["postgres", "://", "synthetic_role", ":", "synthetic-pass", "@127.0.0.1:1/synthetic_db"].join("");
  const pooled = ["postgres", "://", "synthetic_role", ":", "synthetic-pass", "@ep-synthetic-pooler.example.test/synthetic_db"].join("");
  assert.equal(await main("check", {}, write), 1);
  assert.equal(await main("verify", { DATABASE_MIGRATION_URL: pooled }, write), 1);
  assert.equal(await main("check", { DATABASE_MIGRATION_URL: direct }, write), 1);
  assert.equal(await main("apply", { DATABASE_MIGRATION_URL: direct }, write), 2);
  assert.deepEqual(lines, [
    "Database migration check failed; verify private configuration and database permissions",
    "Database migration verify failed; verify private configuration and database permissions",
    "Database migration check failed; verify private configuration and database permissions",
    "Usage: node scripts/db-migration-status.mjs check|verify",
  ]);
  for (const secret of ["synthetic_role", "synthetic-pass", "127.0.0.1", "synthetic_db", "pooler"]) assert.ok(!lines.join("\n").includes(secret));
});

test("the migrate workflow is hand-started on the default branch only, never overlaps, never prints the secret, and uses this script", async () => {
  const workflow = await readFile(new URL("../.github/workflows/migrate.yml", import.meta.url), "utf8");
  assert.match(workflow, /^on:\n  workflow_dispatch:\n/m);
  assert.doesNotMatch(workflow, /^\s+(push|pull_request|schedule|workflow_run):/m);
  assert.match(workflow, /concurrency:\n  group: [^\n]+\n  cancel-in-progress: false/);
  assert.match(workflow, /github\.event\.repository\.default_branch/);
  assert.match(workflow, /\n    environment: production\n/);
  assert.match(workflow, /options: \[check, apply\]/);
  assert.match(workflow, /scripts\/db-migration-status\.mjs check/);
  assert.match(workflow, /scripts\/db-migrate\.mjs/);
  assert.match(workflow, /scripts\/db-migration-status\.mjs verify/);
  assert.doesNotMatch(workflow, /set -x|echo[^\n]*DATABASE_MIGRATION_URL|::add-mask::\$/);
  // The secret reaches only the steps that connect, as an environment variable, never on a command line.
  const uses = workflow.match(/\$\{\{\s*secrets\.DATABASE_MIGRATION_URL\s*\}\}/g) ?? [];
  assert.equal(uses.length, (workflow.match(/^\s+DATABASE_MIGRATION_URL: \$\{\{ secrets\.DATABASE_MIGRATION_URL \}\}$/gm) ?? []).length);
  assert.ok(uses.length >= 2);
});
