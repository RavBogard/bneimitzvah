import { expect, test } from "vitest";
import { withTenantTransaction } from "../../src/server/db/runtime";
import { endPoolBounded } from "../../src/server/db/pool-end";

// The one retry when a tenant transaction never began (gap analysis 2026-12-21: "Failed query: begin ... Query read timeout"), against a fake
// client: drizzle calls the callback only after BEGIN succeeds, so a failure before it is retried once, and any failure after it never is.
type Fake = { calls: number; transaction(callback: (tx: unknown) => Promise<unknown>): Promise<unknown> };
const restrictedTx = (ran: string[]) => ({
  select: () => ({ from: () => ({ where: async () => [{ restricted: true, allowedActiveRole: true, elevatedMembership: false, unexpectedMembership: false }] }) }),
  execute: async () => { ran.push("set_config"); },
});
function fake(plan: Array<"begin-fails" | "ok">, ran: string[]): Fake {
  const db: Fake = { calls: 0, async transaction(callback) {
    const step = plan[db.calls++] ?? "ok";
    if (step === "begin-fails") throw Object.assign(new Error("Query read timeout"), { name: "Error" });
    return callback(restrictedTx(ran));
  } };
  return db;
}
const run = (db: Fake, action: () => Promise<unknown>) => withTenantTransaction(db as never, { tenantId: "crc" }, action as never);

test("a connection that fails before the transaction begins is retried once, and the action then runs once", async () => {
  const ran: string[] = [], db = fake(["begin-fails", "ok"], ran);
  let actions = 0;
  await expect(run(db, async () => { actions++; return "done"; })).resolves.toBe("done");
  expect(db.calls).toBe(2); expect(actions).toBe(1);
});

test("a second failure before the transaction begins is final: no third attempt", async () => {
  const db = fake(["begin-fails", "begin-fails", "ok"], []);
  await expect(run(db, async () => "never")).rejects.toThrow();
  expect(db.calls).toBe(2);
});

test("once any statement inside the transaction has run, a failure is never retried", async () => {
  const db = fake(["ok", "ok"], []);
  let actions = 0;
  await expect(run(db, async () => { actions++; throw new Error("statement failed"); })).rejects.toThrow("statement failed");
  expect(db.calls).toBe(1); expect(actions).toBe(1);
});

test("the restricted-role check failing inside the transaction is not retried either", async () => {
  let calls = 0;
  const db = { async transaction(callback: (tx: unknown) => Promise<unknown>) { calls++; return callback({
    select: () => ({ from: () => ({ where: async () => [{ restricted: false, allowedActiveRole: true, elevatedMembership: false, unexpectedMembership: false }] }) }),
    execute: async () => undefined }); } };
  await expect(withTenantTransaction(db as never, { tenantId: "crc" }, async () => "never")).rejects.toThrow("Restricted nonowner runtime role required");
  expect(calls).toBe(1);
});

test("an invalid tenant scope is refused before any connection", async () => {
  const db = fake(["ok"], []);
  await expect(withTenantTransaction(db as never, { tenantId: "Bad Scope" }, async () => "x")).rejects.toThrow("Invalid tenant scope");
  expect(db.calls).toBe(0);
});

test("ending a pool never waits longer than its bound, and a close failure is reported", async () => {
  const started = Date.now();
  await endPoolBounded({ end: () => new Promise<void>(() => undefined) }, () => undefined, 50);
  expect(Date.now() - started).toBeLessThan(1000);
  const seen: unknown[] = [];
  await endPoolBounded({ end: async () => { throw new Error("close failed"); } }, error => seen.push(error), 50);
  expect(seen).toHaveLength(1);
});
