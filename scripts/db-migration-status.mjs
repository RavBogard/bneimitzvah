import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

// The check and verify halves of .github/workflows/migrate.yml (gap analysis 2026-12-21, area A), and of the restore steps in DEPLOYING.md.
//
//   node scripts/db-migration-status.mjs check    how many migrations are applied, and which files are still pending, by file name
//   node scripts/db-migration-status.mjs verify   every file in the journal is applied and every applied entry is a file (any missing or
//                                                 stray entry is named), and every table with tenant_id has row-level
//                                                 security enabled and forced (any that fail are listed by table name; tenant_host, the
//                                                 host lookup, is the one exemption); exit 1 otherwise
//
// It reads DATABASE_MIGRATION_URL, a direct (not pooled) owner connection, exactly like scripts/db-migrate.mjs. It prints counts, migration
// file names and table names only: never the connection string, host, role, password, a driver message or any row of data. Any failure
// prints one fixed sentence.

export const migrationsFolder = fileURLToPath(new URL("../src/server/db/migrations", import.meta.url));

/** The migration files in the order drizzle applies them: tag (file name without .sql) and its journal instant. */
export function journalEntries(folder = migrationsFolder) {
  const journal = JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8"));
  if (!Array.isArray(journal.entries)) throw new Error("Migration journal unreadable");
  return journal.entries.map(entry => {
    if (typeof entry.tag !== "string" || !/^\d{4}_[a-z0-9_]+$/.test(entry.tag) || !Number.isSafeInteger(entry.when)) throw new Error("Migration journal unreadable");
    return Object.freeze({ file: `${entry.tag}.sql`, when: entry.when });
  });
}

/**
 * Applied and pending, the way drizzle's migrator decides: a file is pending when its journal instant is later than the last applied one.
 * `applied` is the instants recorded in drizzle.__drizzle_migrations.
 */
export function migrationStatus(applied, entries) {
  const last = applied.length ? Math.max(...applied) : -Infinity;
  const recorded = new Set(applied), known = new Set(entries.map(entry => entry.when));
  return Object.freeze({ applied: applied.length, files: entries.length, pending: entries.filter(entry => entry.when > last).map(entry => entry.file),
    // Matched, not counted: a journal file with no applied entry, and an applied entry that is no file in the journal (named by its instant).
    missing: entries.filter(entry => !recorded.has(entry.when)).map(entry => entry.file),
    stray: [...new Set(applied.filter(when => !known.has(when)))].sort((a, b) => a - b).map(when => Number.isSafeInteger(when) ? `applied entry with no file, journal instant ${new Date(when).toISOString()}` : "applied entry with no file") });
}

async function appliedInstants(client) {
  try {
    const result = await client.query("SELECT created_at FROM drizzle.__drizzle_migrations");
    return result.rows.map(row => Number(row.created_at));
  } catch (error) {
    // A database no migration has touched yet has no ledger: nothing applied.
    if (error?.code === "42P01" || error?.code === "3F000") return [];
    throw error;
  }
}

/** Every ordinary or partitioned table in public with a tenant_id column, and whether its row-level security is enabled and forced. */
const TENANT_TABLES = `
  SELECT c.relname AS name, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
     AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped)
   ORDER BY c.relname`;

/**
 * The one table with tenant_id that is deliberately not under row-level security: tenant_host maps a request's host to its congregation, so
 * the runtime reads it (SELECT only, migration 0002) before any congregation is bound. It holds host names, nothing about a person.
 */
export const RLS_EXEMPT = Object.freeze(["tenant_host"]);

export async function checkDatabase(client, entries = journalEntries()) {
  return migrationStatus(await appliedInstants(client), entries);
}

export async function verifyDatabase(client, entries = journalEntries()) {
  const status = migrationStatus(await appliedInstants(client), entries);
  const tables = (await client.query(TENANT_TABLES)).rows;
  const unforced = tables.filter(row => !RLS_EXEMPT.includes(String(row.name)) && (row.enabled !== true || row.forced !== true)).map(row => String(row.name));
  return Object.freeze({ ...status, tables: tables.length, unforced, ok: status.applied === status.files && status.pending.length === 0 && status.missing.length === 0 && status.stray.length === 0 && tables.length > 0 && unforced.length === 0 });
}

const SAFE_NAME = /^[a-z0-9_]{1,63}(\.sql)?$/;
const safe = name => (SAFE_NAME.test(name) ? name : "[unprintable name]");

export function formatCheck(status) {
  const lines = [`Applied migrations: ${status.applied} of ${status.files} files`];
  if (status.pending.length === 0) lines.push("Pending: none");
  else { lines.push(`Pending: ${status.pending.length}`); for (const file of status.pending) lines.push(`  ${safe(file)}`); }
  return lines;
}

export function formatVerify(result) {
  const lines = formatCheck(result);
  if (result.missing.length === 0 && result.stray.length === 0) lines.push("Every file is applied and every applied entry is a file");
  for (const file of result.missing) lines.push(`Not applied: ${safe(file)}`);
  for (const entry of result.stray) lines.push(`Stray: ${entry}`);
  lines.push(`Tables with tenant_id: ${result.tables}`);
  if (result.unforced.length === 0) lines.push(`Row-level security enabled and forced on every one but ${RLS_EXEMPT.join(", ")} (the host lookup, by design)`);
  else { lines.push(`Row-level security not enabled and forced on ${result.unforced.length}:`); for (const name of result.unforced) lines.push(`  ${safe(name)}`); }
  lines.push(result.ok ? "Verified" : "Verification failed");
  return lines;
}

/** The connection string, refused unless it is a direct postgres URL (the same rule as db-migrate.mjs). Never printed. */
export function migrationClientConfig(value) {
  if (!value) throw new Error("Missing migration configuration");
  let url;
  try { url = new URL(value); } catch { throw new Error("A direct migration connection is required"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname.includes("-pooler")) throw new Error("A direct migration connection is required");
  return { url, config: { connectionString: value, connectionTimeoutMillis: 10_000, statement_timeout: 30_000, query_timeout: 35_000 } };
}

/** In GitHub Actions, masks each part of the connection on its own (the secret as a whole is masked already). Prints nothing visible. */
function maskParts(url) {
  if (process.env.GITHUB_ACTIONS !== "true") return;
  for (const part of [url.hostname, url.username, decodeURIComponent(url.password), url.pathname.slice(1)]) if (part && part.length >= 3) process.stdout.write(`::add-mask::${part}\n`);
}

export async function main(mode, env = process.env, write = line => console.log(line)) {
  if (mode !== "check" && mode !== "verify") { write("Usage: node scripts/db-migration-status.mjs check|verify"); return 2; }
  let client;
  try {
    const { url, config } = migrationClientConfig(env.DATABASE_MIGRATION_URL);
    maskParts(url);
    client = new pg.Client(config);
    client.on("error", () => undefined);
    await client.connect();
    if (mode === "check") { for (const line of formatCheck(await checkDatabase(client))) write(line); return 0; }
    const result = await verifyDatabase(client);
    for (const line of formatVerify(result)) write(line);
    return result.ok ? 0 : 1;
  } catch {
    // Neither driver errors nor connection configuration are safe to print.
    write(`Database migration ${mode} failed; verify private configuration and database permissions`);
    return 1;
  } finally {
    if (client) await Promise.race([client.end().catch(() => undefined), new Promise(done => setTimeout(done, 2000).unref())]);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv[2]);
}
