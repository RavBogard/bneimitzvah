import { eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { withTenantTransaction } from "../../src/server/db/runtime";
import { aiTranslation, aiTranslationQuota } from "../../src/server/db";
import { handleTranslationRequest } from "../../src/server/http/translation";
import type { HttpRuntime } from "../../src/server/runtime/composition";
import { createTranslationService } from "../../src/server/study/translation-service";
import type { SourceTextReader } from "../../src/server/study/source-text";
import { postgresAccessFixture } from "./access-fixture";

vi.mock("server-only", () => ({}));
const fixtures: Awaited<ReturnType<typeof postgresAccessFixture>>[] = [];
afterEach(async () => { for (const f of fixtures.splice(0)) await f.close(); });

it("reserves across separate database sessions, shares results, and prevents a capped reader spending the site budget", async () => {
  const f = await postgresAccessFixture();
  fixtures.push(f);
  const origin = "http://localhost:3000";
  const edition = "Synthetic", body = { ref: "Sample 1:1", index: 0, edition };
  const source: SourceTextReader = vi.fn(async (ref: string) => ({
    ref, sefariaUrl: "", segments: [{ hebrew: [{ text: "דוגמה " + ref.slice(-1) }], english: ref.endsWith("9") ? [{ text: "Existing" }] : null }],
    editions: [{ language: "he" as const, title: edition, license: "CC0", credit: "", licenseLabel: "", url: "" }],
  }));
  const waiting = Promise.withResolvers<void>(), generating = Promise.withResolvers<void>();
  const gateway = vi.fn(async () => { generating.resolve(); await waiting.promise; return "Example"; });
  const call = async (who: "admin" | "tutor", data = body, headers: Record<string, string> = {}) => {
    const req = new Request(origin + "/api/study/translate", {
      method: "POST", headers: { "content-type": "application/json", origin, cookie: f.request(who).headers.get("cookie")!, ...headers },
      body: JSON.stringify(data),
    });
    const translation = createTranslationService({
      access: who === "admin" ? f.a : f.b, enabled: true, source, commentary: vi.fn(),
      subject: id => createHash("sha256").update(id).digest("hex"), gateway,
    });
    return (await handleTranslationRequest(req, { origin, translation } as HttpRuntime))!;
  };
  expect((await call("admin", body, { cookie: "" })).status).toBe(401);
  expect((await call("admin", body, { origin: "https://other.example" })).status).toBe(403);
  expect((await call("admin", body, { "X-Practice-Context": "synthetic" })).status).toBe(403);
  expect(source).not.toHaveBeenCalled();
  expect((await call("admin", { ...body, ref: "Sample 1:9" })).status).toBe(422);
  expect((await call("tutor", { ...body, edition: "Wrong" })).status).toBe(422);
  const extra = { ...body, text: "Arbitrary client text" };
  expect((await call("tutor", extra)).status).toBe(422);
  expect(gateway).not.toHaveBeenCalled();
  const first = call("admin");
  try {
    await Promise.race([generating.promise, first.then(r => { throw Error("Gateway was never reached, HTTP " + r.status); })]);
    expect((await call("tutor")).status).toBe(409);
  } finally { waiting.resolve(); }
  const response = await first;
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await (await call("tutor")).json()).toMatchObject({ text: "Example" });
  expect(gateway).toHaveBeenCalledTimes(1);
  const readQuota = () => withTenantTransaction(f.aDb, { tenantId: "crc" }, tx => tx.select().from(aiTranslationQuota));
  const next = (n: number) => ({ ...body, ref: "Sample 1:" + n });
  // Set this user's daily quota directly to keep the test independent of minute rollovers.
  const setLimit = (period: string, count: number) => withTenantTransaction(f.aDb, { tenantId: "crc" }, tx =>
    tx.update(aiTranslationQuota).set({ count }).where(eq(aiTranslationQuota.period, period)));
  await setLimit("translation-day", 15);
  expect((await call("admin", next(5))).status).toBe(429);
  expect((await readQuota()).find(q => q.period === "site-month")?.count).toBe(1);
  expect((await call("tutor", next(5))).status).toBe(200);
  expect(gateway).toHaveBeenCalledTimes(2);
  gateway.mockRejectedValueOnce(new Error("Synthetic disconnect"));
  expect((await call("tutor", next(7))).status).toBe(503);
  expect((await call("admin", next(7))).status).toBe(409);
  expect((await readQuota()).find(q => q.period === "site-day")?.count).toBe(3);
  await setLimit("site-month", 500);
  expect((await call("tutor", next(6))).status).toBe(429);
  expect((await call("tutor", body)).status).toBe(200);
  expect((await readQuota()).find(q => q.period === "site-day")?.count).toBe(3);
  expect(gateway).toHaveBeenCalledTimes(3);
  await withTenantTransaction(f.aDb, { tenantId: "other" }, async tx => {
    expect(await tx.select().from(aiTranslation)).toHaveLength(0);
    expect(await tx.select().from(aiTranslationQuota)).toHaveLength(0);
  });
});
