import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { checkDatabase, journalEntries, verifyDatabase } from "../../scripts/db-migration-status.mjs";
import { migrateDatabase } from "../../scripts/db-migrate.mjs";
import { disposableConfig, query } from "./disposable.mjs";

// The migrate workflow's check and verify against real PostgreSQL (gap analysis 2026-12-21, area A): an empty database has every file
// pending; after scripts/db-migrate.mjs nothing is pending, and every table with tenant_id has row-level security enabled and forced; a
// table whose forcing is dropped is named. Its own database, opt-in only.
test("real PostgreSQL: check lists pending files, and verify passes on a fresh migration and names a table that is not forced", { timeout: 120000 }, async () => {
  const config = disposableConfig();
  const database = `portal_status_${randomBytes(6).toString("hex")}`;
  const anchor = new pg.Client(config);
  let owner, created = false;
  try {
    try { await anchor.connect(); } catch { throw new Error("Postgres gate connection failed"); }
    await query(anchor, `CREATE DATABASE "${database}"`); created = true;
    owner = new pg.Client({ ...config, database });
    await owner.connect();
    const entries = journalEntries();
    const before = await checkDatabase(owner, entries);
    assert.equal(before.applied, 0);
    assert.equal(before.pending.length, entries.length);
    try { await migrateDatabase(owner); } catch { throw new Error("Postgres gate migration failed; raw details withheld"); }
    const after = await verifyDatabase(owner, entries);
    assert.deepEqual(after.unforced, []);
    assert.equal(after.applied, entries.length);
    assert.deepEqual(after.pending, []);
    assert.ok(after.tables >= 20);
    assert.equal(after.ok, true);
    await query(owner, "ALTER TABLE site_failure NO FORCE ROW LEVEL SECURITY");
    const loose = await verifyDatabase(owner, entries);
    assert.equal(loose.ok, false);
    assert.deepEqual(loose.unforced, ["site_failure"]);
  } finally {
    await owner?.end().catch(() => undefined);
    if (created) await query(anchor, `DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`).catch(() => undefined);
    await anchor.end().catch(() => undefined);
  }
});
