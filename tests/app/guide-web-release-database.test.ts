import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { migratedPglite } from "../helpers/migrated-pglite";

// Release and hold on the web Guides page, migration 0058 (Daniel 2026-11-17): additive. One nullable column on study_guide; a web row is
// an import, as before, or an exact copy of the version just before it that releases or holds it; the import index covers imports only.
// Rows written the old way (no column) are checked exactly as before, so the code running in production keeps working once it is applied.
const TAG = "0058_guide_web_release";
const BODY = JSON.stringify({ overview: "An invented overview.", themes: [] });
const OTHER = JSON.stringify({ overview: "A different invented overview.", themes: [] });
const DIGEST = "a".repeat(64);

test("a web row is an import or an exact copy of the version just before it that releases or holds it, the deployed code's writes still work, and a temporary table cannot stand in", async () => {
  const client = await migratedPglite();
  try {
    const member = randomUUID(), grant = randomUUID();
    await client.query("insert into \"user\"(id,name,email,email_verified) values('release-admin','Synthetic admin',$1,true)", [["release-admin", "example.test"].join("@")]);
    await client.query("insert into membership(id,tenant_id,user_id) values($1,'crc','release-admin')", [member]);
    await client.query("insert into role_grant(id,tenant_id,membership_id,role) values($1,'crc',$2,'admin')", [grant, member]);
    type Row = { key: string; version: number; channel?: string; origin?: string; reviewed?: boolean; hold?: boolean; body?: string; credit?: string | null; importKey?: string | null };
    const columns = "tenant_id,kind,reading_key,version,base_version,previous_version,origin,reviewed,hold,body,actor_user_id,actor_membership_id,role_grant_id,role,mode,channel,mutation_id,request_digest,import_credit,import_key";
    const params = (r: Row) => [r.key, r.version, r.version - 1, r.version === 1 ? null : r.version - 1, r.origin ?? "claude", r.reviewed ?? false, r.hold ?? false, r.body ?? BODY, member, grant,
      r.channel ?? "mcp", randomUUID(), DIGEST, r.credit ?? null, r.importKey ?? null];
    const values = "'crc','torah',$1,$2,$3,$4,$5,$6,$7,$8,'release-admin',$9,$10,'admin','admin',$11,$12,$13,$14,$15";
    // The insert the deployed code makes: no copy column at all.
    const old = (r: Row) => client.query(`insert into public.study_guide(${columns}) values(${values})`, params(r));
    const copy = (r: Row & { copyOf: number | null }) => client.query(`insert into public.study_guide(${columns},copy_of_version) values(${values},$16)`, [...params(r), r.copyOf]);

    // To begin: a released guide, a held draft over it, and an import.
    await old({ key: "pekudei", version: 1, reviewed: true });
    await old({ key: "pekudei", version: 2, hold: true, body: OTHER });
    await old({ key: "vayera", version: 1, channel: "web", hold: true, origin: "rabbi", credit: "Rabbi Synthetic", importKey: "b".repeat(64) });

    // The deployed code's writes are unchanged: a Claude save, a publish, an import, and an import of the same content refused as before.
    await old({ key: "pekudei", version: 3, body: OTHER });
    await old({ key: "noach", version: 1, channel: "web", hold: true, credit: "Rabbi Synthetic", importKey: "c".repeat(64) });
    await expect(old({ key: "vayera", version: 2, channel: "web", hold: true, credit: "Rabbi Synthetic", importKey: "b".repeat(64) })).rejects.toThrow();
    await expect(old({ key: "toldot", version: 1, channel: "web", hold: false, credit: "Rabbi Synthetic", importKey: "d".repeat(64) })).rejects.toThrow();
    await expect(old({ key: "toldot", version: 1, channel: "web" })).rejects.toThrow();

    // A web hold of the released version 3, then a web release of that hold: exact copies of the version before.
    await copy({ key: "pekudei", version: 4, channel: "web", hold: true, body: OTHER, copyOf: 3 });
    await copy({ key: "pekudei", version: 5, channel: "web", hold: false, body: OTHER, copyOf: 4 });
    // Releasing an import from the web carries its credit and key forward; the import index covers imports only.
    await copy({ key: "vayera", version: 2, channel: "web", hold: false, origin: "rabbi", credit: "Rabbi Synthetic", importKey: "b".repeat(64), copyOf: 1 });

    // Everything else a web row might try is refused.
    const refused: [string, Row & { copyOf: number | null }][] = [
      ["new text", { key: "pekudei", version: 6, channel: "web", hold: true, body: BODY, copyOf: 5 }],
      ["marked reviewed", { key: "pekudei", version: 6, channel: "web", hold: true, body: OTHER, reviewed: true, copyOf: 5 }],
      ["relabeled", { key: "pekudei", version: 6, channel: "web", hold: true, body: OTHER, origin: "rabbi", copyOf: 5 }],
      ["neither release nor hold", { key: "pekudei", version: 6, channel: "web", hold: false, body: OTHER, copyOf: 5 }],
      ["a copy of an older version", { key: "pekudei", version: 6, channel: "web", hold: true, body: OTHER, copyOf: 3 }],
      ["provenance added", { key: "pekudei", version: 6, channel: "web", hold: true, body: OTHER, credit: "Rabbi Synthetic", importKey: "e".repeat(64), copyOf: 5 }],
      ["provenance dropped", { key: "vayera", version: 3, channel: "web", hold: true, origin: "rabbi", copyOf: 2 }],
      ["a web save with no copy", { key: "pekudei", version: 6, channel: "web", hold: false, body: BODY, copyOf: null }],
      ["a copy on the MCP channel", { key: "pekudei", version: 6, channel: "mcp", hold: true, body: OTHER, copyOf: 5 }],
      ["a copy on the operator channel", { key: "pekudei", version: 6, channel: "operator", hold: true, body: OTHER, copyOf: 5 }],
      ["a copy of nothing", { key: "toldot", version: 1, channel: "web", hold: true, copyOf: 0 }],
    ];
    for (const [label, row] of refused) await expect(copy(row), label).rejects.toThrow();
    // A version-one web row naming a copy has no version before it: the check refuses it on its own, with the trigger switched off.
    await client.query("begin"); await client.query("alter table study_guide disable trigger study_guide_copy");
    await expect(copy({ key: "toldot", version: 1, channel: "web", hold: true, copyOf: 1 }), "a version one copy").rejects.toThrow();
    await client.query("rollback");
    // A temporary table called study_guide cannot stand in for the real one: the trigger reads public.study_guide only.
    await client.query("create temp table study_guide as select * from public.study_guide where false");
    await client.query("insert into pg_temp.study_guide (tenant_id,kind,reading_key,version,body,origin,reviewed,hold) values ('crc','torah','pekudei',5,$1,'rabbi',true,false)", [BODY]);
    await expect(copy({ key: "pekudei", version: 6, channel: "web", hold: true, body: BODY, origin: "rabbi", reviewed: true, copyOf: 5 }), "a shadowed source").rejects.toThrow();
    await client.query("drop table pg_temp.study_guide");
    expect((await client.query("select count(*)::int as n from study_guide")).rows).toEqual([{ n: 8 }]);
  } finally { await client.close(); }
}, 90_000);
