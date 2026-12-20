import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { and, eq, inArray } from "drizzle-orm";
import { sql } from "drizzle-orm";
import * as s from "../../src/server/db/index";
import { closeMcpFixtures, mcpFixture } from "./mcp-fixture";
import { handlePublicReadingRequest, type PublicRuntime } from "../../src/server/http/public-reading";
import { withTenantTransaction } from "../../src/server/db/runtime";
import { readWeeklyGuideCorrection } from "../../src/server/data/weekly-guide-correction";
import { weeklyGuideFor, weeklyGuideServed } from "../../src/server/public-reading/weekly-guide";
import { unavailableExtras } from "../helpers/translations";

afterEach(async () => { vi.restoreAllMocks(); await closeMcpFixtures(); });

// Correcting a weekly guide through Claude (Daniel 2026-12-19), migration 0068, read back through the public weekly guide route.
// The repository's own guide file is the starting point; every changed word below is synthetic.
const ORIGIN = "http://localhost:3000", ALL = "portal:read portal:study portal:roster";
const TOOLS = ["get_weekly_guide", "save_weekly_guide", "clear_weekly_guide_correction"];
const FILE = JSON.parse(readFileSync(new URL("../../src/server/guide-admin/weekly/vayera.json", import.meta.url), "utf8"));
const corrected = () => { const guide = structuredClone(FILE); guide.highlights[0].note = "A corrected synthetic note."; return guide; };

async function setup() {
  const t = await mcpFixture(true);
  await t.google("admin");
  const admin = (await t.connect("admin", { scope: ALL })).access_token as string;
  const texts: string[] = [];
  const json = async (name: string, args: Record<string, unknown>, token = admin) => { const r = await t.call(token, name, args); texts.push(r.text); return r.json(); };
  const owner = <T>(action: () => Promise<T>) => t.f.owner(action);
  const rows = () => owner(() => t.f.db.select({ tenantId: s.weeklyGuideCorrection.tenantId, readingKey: s.weeklyGuideCorrection.readingKey }).from(s.weeklyGuideCorrection));
  const audits = () => owner(() => t.f.db.select().from(s.auditEvent).where(inArray(s.auditEvent.action, ["weekly-guide.correct", "weekly-guide.clear"])));
  // The public route as the signed-out site runs it, for one congregation: its correction read in its own tenant transaction.
  const runtimeFor = (tenant: string): PublicRuntime => ({ resolveTenant: async () => undefined, reading: {} as PublicRuntime["reading"], commentary: async () => { throw new Error("unused"); }, ...unavailableExtras,
    weeklyGuideCorrection: async reading => (await withTenantTransaction(t.f.db, { tenantId: tenant }, tx => readWeeklyGuideCorrection(tx as never, tenant, reading)))?.guide ?? null });
  const served = async (reading = "vayera", tenant = "crc") => {
    const response = await handlePublicReadingRequest(new Request(`${ORIGIN}/api/public/weekly-guide?reading=${reading}`), async action => action(runtimeFor(tenant)));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toMatch(/^public/);
    expect(response.headers.get("vercel-cdn-cache-control")).toMatch(/s-maxage=\d+/);
    const text = await response.text();
    return { text, body: JSON.parse(text) };
  };
  return { t, admin, texts, json, owner, rows, audits, served };
}

describe("weekly guide corrections through Claude", () => {
  it("serves a saved correction to every caller in place of the file, unlabeled as to who saved it, audited, and clears back to the file", async () => {
    const { t, json, rows, audits, served, texts } = await setup();
    const before = await served();
    expect(Object.keys(before.body).sort()).toEqual(["guide", "rabbiName", "reading"]);
    expect(before.body.guide).toEqual(FILE);
    expect(await json("get_weekly_guide", { reading: "vayera" })).toMatchObject({ ok: true, reading: "vayera", source: "repository", guide: FILE });

    const saved = await json("save_weekly_guide", { reading: "vayera", guide: corrected() });
    expect(saved).toMatchObject({ ok: true, reading: "vayera", source: "correction", savedAt: expect.any(String) });
    expect(await rows()).toEqual([{ tenantId: "crc", readingKey: "vayera" }]);
    const after = await served();
    // The same shape as before: the reading, the rabbi's name for the "not yet reviewed by" label, and the guide alone.
    expect(Object.keys(after.body).sort()).toEqual(["guide", "rabbiName", "reading"]);
    expect(after.body.guide).toEqual(corrected());
    expect(after.body.rabbiName).toBe(before.body.rabbiName);
    for (const id of [t.f.adminMember.id, t.f.adminGrant.id, t.f.identities.admin.id]) expect(after.text).not.toContain(id);
    expect(after.text).not.toMatch(/savedBy|saved_by|savedAt|@/);
    expect(await json("get_weekly_guide", { reading: "vayera" })).toMatchObject({ ok: true, source: "correction", savedAt: saved.savedAt, guide: corrected() });
    // Saving again replaces the one row for the portion.
    const again = corrected(); again.highlights[1].title = "A corrected synthetic title.";
    expect(await json("save_weekly_guide", { reading: "vayera", guide: again })).toMatchObject({ ok: true });
    expect(await rows()).toHaveLength(1);
    expect((await served()).body.guide).toEqual(again);
    // Another portion is untouched.
    expect((await served("noach")).body.guide).toEqual(weeklyGuideFor("noach"));

    expect(await json("clear_weekly_guide_correction", { reading: "vayera" })).toMatchObject({ ok: true, source: "repository", cleared: true });
    expect(await rows()).toHaveLength(0);
    expect((await served()).body.guide).toEqual(FILE);
    expect(await json("clear_weekly_guide_correction", { reading: "vayera" })).toMatchObject({ ok: true, cleared: false });

    // Audited as the admin, in admin mode, naming the portion only.
    const audit = await audits();
    expect(audit.map(a => a.action)).toEqual(["weekly-guide.correct", "weekly-guide.correct", "weekly-guide.clear"]);
    expect(audit.every(a => a.tenantId === "crc" && a.mode === "admin" && a.actorMembershipId === t.f.adminMember.id && a.roleGrantId === t.f.adminGrant.id
      && a.targetType === "weekly_guide_correction" && a.targetId === "vayera")).toBe(true);
    for (const text of texts) expect(text).not.toContain(t.f.adminMember.id);
  });

  it("refuses a guide that fails the files' validator with a plain reason, saving nothing", async () => {
    const { json, rows, audits } = await setup();
    const variant = (change: (guide: ReturnType<typeof corrected>) => void) => { const guide = corrected(); change(guide); return guide; };
    const cases = [
      variant(g => { g.highlights = g.highlights.slice(0, 9); }),
      variant(g => { g.highlights = [...g.highlights, ...g.highlights].slice(0, 16); }),
      variant(g => { g.highlights[0].ref = "not a reference"; }),
      variant(g => { g.highlights[0].verse = "Genesis 1:1"; }),
      variant(g => { delete g.highlights[2].note; }),
      variant(g => { g.highlights.reverse(); }),
      variant(g => { g.aliyot = g.aliyot.slice(0, 6); }),
      variant(g => { g.highlights[0].kind = "Poetry"; }),
      variant(g => { g.highlights[0].reviewer = "Someone"; }),
      variant(g => { g.overview = ""; }),
      variant(g => { g.extra = true; }),
      variant(g => { g.hook = ""; }),
      variant(g => { g.hook = "x".repeat(301); }),
      variant(g => { g.hook = 7; }),
    ];
    for (const [index, guide] of cases.entries()) {
      const answer = await json("save_weekly_guide", { reading: "vayera", guide });
      expect(answer, `case ${index}`).toMatchObject({ ok: false, code: "invalid", hint: expect.stringMatching(/Nothing was saved\.$/) });
    }
    // A highlight's verse must lie in the named portion: Vayera's guide is not Noach's.
    expect(await json("save_weekly_guide", { reading: "noach", guide: corrected() })).toMatchObject({ ok: false, code: "invalid" });
    for (const reading of ["purim", "vezot-haberakhah", "no-such-portion"]) {
      expect(await json("save_weekly_guide", { reading, guide: corrected() })).toMatchObject({ ok: false, code: "not-a-weekly-portion" });
      expect(await json("get_weekly_guide", { reading })).toMatchObject({ ok: false, code: "not-a-weekly-portion" });
    }
    expect(await rows()).toHaveLength(0);
    expect(await audits()).toHaveLength(0);
  });

  it("a correction sent without a hook keeps the file's hook, and one with a hook serves that hook", async () => {
    const { json, served } = await setup();
    expect(typeof FILE.hook).toBe("string");
    const { hook: _hook, ...withoutHook } = corrected();
    expect((await json("save_weekly_guide", { reading: "vayera", guide: withoutHook })).ok).toBe(true);
    expect((await served()).body.guide).toEqual(corrected());
    const changed = { ...corrected(), hook: "A synthetic corrected hook." };
    expect((await json("save_weekly_guide", { reading: "vayera", guide: changed })).ok).toBe(true);
    expect((await served()).body.guide.hook).toBe("A synthetic corrected hook.");
    // A stored correction from before hooks still serves the file's hook.
    expect(weeklyGuideServed("vayera", withoutHook)?.guide.hook).toBe(FILE.hook);
  });

  it("refuses a valid guide too large to store or load, before the database", async () => {
    const { json, rows, audits } = await setup();
    const guide = corrected();
    while (guide.highlights.length < 15) guide.highlights.push(structuredClone(guide.highlights[guide.highlights.length - 1]));
    // Synthetic two-byte letters, each translation at the validator's 8000-character limit: valid, but over 200 KiB in all.
    for (const highlight of guide.highlights) highlight.translation = "\u05d0".repeat(8000);
    expect(await json("save_weekly_guide", { reading: "vayera", guide })).toMatchObject({ ok: false, code: "too-large", hint: expect.stringMatching(/Nothing was saved\.$/) });
    expect(await rows()).toHaveLength(0);
    expect(await audits()).toHaveLength(0);
  });

  it("serves the file when the correction lookup itself fails, so the weekly home never depends on it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const runtime: PublicRuntime = { resolveTenant: async () => undefined, reading: {} as PublicRuntime["reading"], commentary: async () => { throw new Error("unused"); }, ...unavailableExtras,
      weeklyGuideCorrection: async () => { throw new Error("Synthetic missing table"); } };
    const response = await handlePublicReadingRequest(new Request(`${ORIGIN}/api/public/weekly-guide?reading=vayera`), async action => action(runtime));
    expect(response.status).toBe(200);
    expect((await response.json()).guide).toEqual(FILE);
  });

  it("never serves a stored correction that no longer passes the validator: the file is served and get_weekly_guide says so", async () => {
    const { t, json, owner, served } = await setup();
    for (const guide of [{ overview: "Only an overview." }, { ...corrected(), highlights: corrected().highlights.slice(0, 3) }]) {
      await owner(async () => {
        await t.f.db.delete(s.weeklyGuideCorrection);
        await t.f.db.insert(s.weeklyGuideCorrection).values({ tenantId: "crc", readingKey: "vayera", guide, savedBy: t.f.adminMember.id });
      });
      expect((await served()).body.guide).toEqual(FILE);
      expect(await json("get_weekly_guide", { reading: "vayera" })).toMatchObject({ ok: true, source: "repository", guide: FILE, note: expect.any(String) });
    }
    expect(weeklyGuideServed("vayera", null)).toEqual({ guide: FILE, source: "repository" });
    expect(weeklyGuideServed("vayera", corrected())).toEqual({ guide: corrected(), source: "correction" });
    expect(weeklyGuideServed("purim", corrected())).toBeNull();
  });

  it("keeps each congregation's correction its own: another congregation's is never served here, and none can be read or written across", async () => {
    const { t, json, owner, served } = await setup();
    // The other congregation's admin, with a correction of the same portion.
    const otherMember = (await owner(() => t.f.db.select({ id: s.membership.id }).from(s.membership).where(eq(s.membership.tenantId, "other"))))[0].id;
    const otherGuide = structuredClone(FILE); otherGuide.overview = "Another congregation's synthetic overview.";
    await owner(async () => {
      await t.f.db.insert(s.roleGrant).values({ tenantId: "other", membershipId: otherMember, role: "admin" });
      await t.f.db.insert(s.weeklyGuideCorrection).values({ tenantId: "other", readingKey: "vayera", guide: otherGuide, savedBy: otherMember });
    });
    expect((await served("vayera", "crc")).body.guide).toEqual(FILE);
    expect((await served("vayera", "other")).body.guide).toEqual(otherGuide);
    expect(await json("get_weekly_guide", { reading: "vayera" })).toMatchObject({ source: "repository" });
    expect(await json("save_weekly_guide", { reading: "vayera", guide: corrected() })).toMatchObject({ ok: true });
    expect((await served("vayera", "other")).body.guide).toEqual(otherGuide);
    expect(await json("clear_weekly_guide_correction", { reading: "vayera" })).toMatchObject({ cleared: true });
    expect((await served("vayera", "other")).body.guide).toEqual(otherGuide);

    // Row security as the runtime role: a congregation sees only its own row, cannot write another's, never reads who saved it, and a
    // saver must hold a live admin grant here.
    const code = async (tenant: string, statement: string) => {
      try { await withTenantTransaction(t.f.db, { tenantId: tenant }, tx => tx.execute(sql.raw(statement))); return "accepted"; }
      catch (error) { let value = error as { code?: unknown; cause?: unknown } | undefined; for (let i = 0; value && i < 4; i++, value = value.cause as typeof value) if (typeof value.code === "string") return value.code; return "unknown"; }
    };
    expect(await withTenantTransaction(t.f.db, { tenantId: "crc" }, tx => tx.select({ readingKey: s.weeklyGuideCorrection.readingKey }).from(s.weeklyGuideCorrection))).toEqual([]);
    expect(await withTenantTransaction(t.f.db, { tenantId: "other" }, tx => tx.select({ tenantId: s.weeklyGuideCorrection.tenantId }).from(s.weeklyGuideCorrection))).toEqual([{ tenantId: "other" }]);
    expect(await code("other", "select saved_by from weekly_guide_correction")).toBe("42501");
    expect(await code("crc", `insert into weekly_guide_correction(tenant_id,reading_key,guide,saved_by) values('other','noach','{}','${otherMember}')`)).toMatch(/^(42501|23503|23514)$/);
    expect(await code("crc", "delete from weekly_guide_correction where tenant_id='other'")).toBe("accepted");
    expect(await withTenantTransaction(t.f.db, { tenantId: "other" }, tx => tx.select({ tenantId: s.weeklyGuideCorrection.tenantId }).from(s.weeklyGuideCorrection))).toHaveLength(1);
    expect(await code("crc", `insert into weekly_guide_correction(tenant_id,reading_key,guide,saved_by) values('crc','noach','{}','${t.f.multiMember.id}')`)).toBe("23514");
    expect(await code("crc", "update weekly_guide_correction set reading_key='noach'")).toBe("42501");
    const forced = await owner(() => t.f.client.query("select relrowsecurity, relforcerowsecurity from pg_class where relname='weekly_guide_correction'"));
    expect(forced.rows).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);
    const policies = await owner(() => t.f.client.query("select policyname, cmd, roles::text[] as roles from pg_policies where tablename='weekly_guide_correction'"));
    expect(policies.rows).toEqual([{ policyname: "tenant_isolation", cmd: "ALL", roles: ["portal_runtime"] }]);
  });

  it("exists only for an admin: a tutor sees none of it, a scheduled routine may read but never save or clear, and no bearer is refused", async () => {
    const { t, admin, rows } = await setup();
    const names = async (token: string) => (await t.rpc(token, "tools/list")).body.result.tools.map((x: { name: string }) => x.name) as string[];
    expect(await names(admin)).toEqual(expect.arrayContaining(TOOLS));
    await t.google("multi");
    const tutor = (await t.connect("multi", { scope: ALL })).access_token as string;
    const routine = (await t.connect("admin", { unattended: true, scope: ALL })).access_token as string;
    const args = { reading: "vayera", guide: corrected() };
    for (const name of TOOLS) {
      expect(await names(tutor)).not.toContain(name);
      expect((await t.rpc(tutor, "tools/call", { name, arguments: args })).body.error.code).toBe(-32602);
    }
    expect(await names(routine)).toContain("get_weekly_guide");
    for (const name of ["save_weekly_guide", "clear_weekly_guide_correction"]) {
      expect(await names(routine)).not.toContain(name);
      expect((await t.rpc(routine, "tools/call", { name, arguments: args })).body.error.code).toBe(-32602);
    }
    const readOnly = (await t.connect("admin", { scope: "portal:read" })).access_token as string;
    expect(await names(readOnly)).not.toContain("save_weekly_guide");
    expect((await t.rpc("not-a-token", "tools/call", { name: "save_weekly_guide", arguments: args })).status).toBe(401);
    expect(await rows()).toHaveLength(0);
    expect(await t.f.owner(() => t.f.db.select().from(s.auditEvent).where(and(eq(s.auditEvent.action, "weekly-guide.correct"))))).toHaveLength(0);
  });
});
