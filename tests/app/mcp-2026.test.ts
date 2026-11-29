import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eq } from "drizzle-orm";
import * as s from "../../src/server/db/index";
import { ORIGIN, closeMcpFixtures, mcpFixture as fixture } from "./mcp-fixture";
import { classifyRequest, decodeHeaderValue } from "../../src/server/mcp/era";

afterEach(async () => { vi.restoreAllMocks(); await closeMcpFixtures(); });

// MCP revision 2026-07-28 beside the 2025 revisions on the same /api/mcp (src/server/mcp/era.ts). No initialize and no
// session; the request's version and the client's capabilities ride in params._meta, mirrored into headers that must agree.
// Conformance first, then the proof that the new path goes through the same authentication, role filter and isolation.
const VERSION = "2026-07-28";
type Fixture = Awaited<ReturnType<typeof fixture>>;
const meta = (version = VERSION) => ({ "io.modelcontextprotocol/protocolVersion": version, "io.modelcontextprotocol/clientInfo": { name: "synthetic-client", version: "1.0.0" }, "io.modelcontextprotocol/clientCapabilities": {} });
let nextId = 0;
/** A conforming 2026-07-28 POST: body _meta and the three headers, each overridable (null drops a header). */
async function modern(t: Fixture, token: string | null, method: string, params: Record<string, unknown> = {}, headers: Record<string, string | null> = {}, init: { host?: string; rawBody?: string } = {}) {
  const id = ++nextId;
  const all: Record<string, string | null> = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": VERSION, "mcp-method": method,
    ...(method === "tools/call" && typeof params.name === "string" ? { "mcp-name": params.name } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers };
  const sent = Object.fromEntries(Object.entries(all).filter((entry): entry is [string, string] => entry[1] !== null));
  const body = init.rawBody ?? JSON.stringify({ jsonrpc: "2.0", id, method, params: { _meta: meta(), ...params } });
  // The declared length, as every HTTP client sends it for a fixed body (a signed-out discover needs it).
  if (!Object.hasOwn(headers, "content-length")) sent["content-length"] = String(Buffer.byteLength(body));
  const response = await t.dispatch(new Request(`${init.host ?? ORIGIN}/api/mcp`, { method: "POST", headers: sent, body }));
  const text = await response.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { id, status: response.status, headers: response.headers, body: (text ? JSON.parse(text) : null) as Record<string, any> | null };
}
const names = (body: Record<string, unknown> | null) => ((body?.result as { tools: { name: string }[] }).tools.map(x => x.name)).sort();
const voiceVersion = async (t: Fixture, token: string) => (await t.call(token, "get_study_voice")).json().version as number;

describe("MCP 2026-07-28: conformance", () => {
  it("answers server/discover without a token with the server's name, versions, capabilities and instructions only, the same for everyone", async () => {
    const t = await fixture();
    await t.google("admin"); await t.google("multi");
    const open = await modern(t, null, "server/discover");
    expect(open.status).toBe(200);
    expect(open.headers.get("www-authenticate")).toBeNull();
    expect(open.body!.id).toBe(open.id);
    const result = open.body!.result;
    expect(Object.keys(result).sort()).toEqual(["_meta", "cacheScope", "capabilities", "instructions", "resultType", "supportedVersions", "ttlMs"]);
    expect(result).toMatchObject({ resultType: "complete", cacheScope: "public", capabilities: { tools: {} }, instructions: expect.any(String) });
    expect(Object.keys(result.capabilities)).toEqual(["tools"]);
    expect(Object.keys(result._meta)).toEqual(["io.modelcontextprotocol/serverInfo"]);
    expect(Object.keys(result._meta["io.modelcontextprotocol/serverInfo"]).sort()).toEqual(["name", "version"]);
    expect(result.supportedVersions).toEqual(expect.arrayContaining([VERSION, "2025-11-25", "2025-06-18", "2025-03-26"]));
    expect(Number.isInteger(result.ttlMs) && result.ttlMs >= 0).toBe(true);
    // An admin, a tutor and a bearer that is no token at all get the very same answer.
    const admin = (await t.connect("admin")).access_token, tutor = (await t.connect("multi", { scope: "portal:read" })).access_token;
    for (const token of [admin, tutor, "x".repeat(43)]) expect((await modern(t, token, "server/discover")).body!.result).toEqual(result);
  });

  it("challenges every other 2026-07-28 request without a valid token, and reads no body unless the headers name server/discover", async () => {
    const t = await fixture();
    for (const [method, params] of [["tools/list", {}], ["tools/call", { name: "list_students", arguments: {} }], ["ping", {}], ["initialize", {}]] as const) {
      const refused = await modern(t, null, method, params);
      expect(refused.status).toBe(401);
      expect(refused.headers.get("www-authenticate")).toContain("resource_metadata=");
    }
    // An expired or unknown bearer is no bearer.
    expect((await modern(t, "y".repeat(43), "tools/list")).status).toBe(401);
    // Unread, or unreadable: a signed-out caller sees discover or the challenge, never a parse error.
    expect((await modern(t, null, "tools/list", {}, {}, { rawBody: "{not json" })).status).toBe(401);
    expect((await modern(t, null, "server/discover", {}, {}, { rawBody: "{not json" })).status).toBe(401);
    // A 2025 body behind a discover header is still a 2025 request: the challenge.
    expect((await modern(t, null, "server/discover", {}, {}, { rawBody: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover" }) })).status).toBe(401);
    // A discover notification (no id) answers nothing open.
    expect((await modern(t, null, "server/discover", {}, {}, { rawBody: JSON.stringify({ jsonrpc: "2.0", method: "server/discover", params: { _meta: meta() } }) })).status).toBe(401);
    // The open read needs a declared length of at most 8 KiB: absent, unparseable or larger, the challenge, body unread.
    expect((await modern(t, null, "server/discover", {}, { "content-length": null })).status).toBe(401);
    expect((await modern(t, null, "server/discover", {}, { "content-length": "1e3" })).status).toBe(401);
    const padded = { padding: "p".repeat(9 * 1024) };
    expect((await modern(t, null, "server/discover", padded)).status).toBe(401);
    // A declared length the body does not match is unreadable: the challenge.
    expect((await modern(t, null, "server/discover", {}, { "content-length": "100" })).status).toBe(401);
    // The same oversized body with a valid bearer is read whole.
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    expect((await modern(t, admin, "server/discover", padded)).status).toBe(200);
  });

  it("gives a signed-out discover body one second to arrive, then the challenge", async () => {
    const t = await fixture();
    const text = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: meta() } });
    // Part of the body, then nothing: the stream never ends.
    const stalled = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode(text.slice(0, 20))); } });
    const started = Date.now();
    const response = await t.dispatch(new Request(`${ORIGIN}/api/mcp`, { method: "POST", body: stalled, duplex: "half",
      headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)), "mcp-protocol-version": VERSION, "mcp-method": "server/discover" } } as RequestInit));
    const elapsed = Date.now() - started;
    expect(response.status).toBe(401);
    expect(elapsed).toBeGreaterThanOrEqual(900); expect(elapsed).toBeLessThan(4000);
  });

  it("never runs a tool for a caller without a token, whatever the headers claim", async () => {
    const t = await fixture();
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    const write = { name: "save_study_voice", arguments: { expectedVersion: 0, body: "# Synthetic voice", mutationId: randomUUID() } };
    // The headers say discover, the body says tools/call: the mismatch is refused before anything is dispatched.
    const lying = await modern(t, null, "tools/call", write, { "mcp-method": "server/discover" });
    expect(lying.status).toBe(400); expect(lying.body!.error.code).toBe(-32020);
    // Headers and body agree on tools/call, no token: the challenge.
    expect((await modern(t, null, "tools/call", write)).status).toBe(401);
    // Headers and body agree on server/discover but the body carries tool arguments too: discover, and nothing else.
    const decoy = await modern(t, null, "server/discover", write);
    expect(decoy.status).toBe(200); expect(decoy.body!.result.resultType).toBe("complete");
    expect(await voiceVersion(t, admin)).toBe(0);
  });

  it("refuses with 400 and -32020 a missing or disagreeing MCP-Protocol-Version, Mcp-Method or Mcp-Name", async () => {
    const t = await fixture();
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    const call = { name: "list_students", arguments: {} };
    const cases: [string, Record<string, unknown>, Record<string, string | null>][] = [
      ["tools/list", {}, { "mcp-protocol-version": null }],
      ["tools/list", {}, { "mcp-protocol-version": "2025-11-25" }],
      ["tools/list", {}, { "mcp-method": null }],
      ["tools/list", {}, { "mcp-method": "tools/call" }],
      ["tools/list", {}, { "mcp-method": "Tools/List" }],
      ["tools/call", call, { "mcp-method": "tools/list" }],
      ["tools/call", call, { "mcp-name": null }],
      ["tools/call", call, { "mcp-name": "get_student" }],
      ["tools/call", call, { "mcp-name": "=?base64?not base64?=" }],
      ["tools/call", call, { "mcp-name": `=?base64?${Buffer.from("get_student").toString("base64")}?=` }],
      ["server/discover", {}, { "mcp-method": "tools/list" }],
    ];
    for (const [method, params, headers] of cases) {
      const refused = await modern(t, admin, method, params, headers);
      expect(refused.status, JSON.stringify(headers)).toBe(400);
      expect(refused.body!.error.code).toBe(-32020);
      expect(refused.body!.id).toBe(refused.id);
    }
    // The Base64 sentinel is decoded before the comparison.
    const encoded = await modern(t, admin, "tools/call", call, { "mcp-name": `=?base64?${Buffer.from("list_students").toString("base64")}?=` });
    expect(encoded.status).toBe(200); expect(encoded.body!.result.isError).toBeUndefined();
  });

  it("refuses an unsupported version with 400 and -32022 listing the supported ones, signed in or not", async () => {
    const t = await fixture();
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    for (const [token, method, version] of [[admin, "tools/list", "2027-01-01"], [null, "server/discover", "2027-01-01"], [admin, "tools/list", "2025-11-25"], [admin, "tools/list", "1900-01-01"]] as const) {
      const refused = await modern(t, token, method, {}, { "mcp-protocol-version": version }, { rawBody: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params: { _meta: meta(version) } }) });
      expect(refused.status).toBe(400);
      expect(refused.body!.error).toMatchObject({ code: -32022, data: { requested: version, supported: expect.arrayContaining([VERSION, "2025-11-25"]) } });
      expect(refused.body!.id).toBe(7);
    }
  });

  it("refuses with 400 and -32602 a request missing the _meta fields 2026-07-28 requires", async () => {
    const t = await fixture();
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    const send = (params: unknown) => modern(t, admin, "tools/list", {}, {}, { rawBody: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list", params }) });
    for (const params of [
      { _meta: { "io.modelcontextprotocol/protocolVersion": VERSION } },
      { _meta: { "io.modelcontextprotocol/protocolVersion": VERSION, "io.modelcontextprotocol/clientCapabilities": "all" } },
      { _meta: { ...meta(), "io.modelcontextprotocol/protocolVersion": 20260728 } },
    ]) {
      const refused = await send(params);
      expect(refused.status).toBe(400); expect(refused.body!.error.code).toBe(-32602);
    }
  });

  it("refuses with 400 and -32021 a request needing a client capability it did not declare (no method served here needs one yet)", () => {
    const body = { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_students", _meta: meta() } };
    const headers = new Headers({ "mcp-protocol-version": VERSION, "mcp-method": "tools/call", "mcp-name": "list_students" });
    const required = () => ({ elicitation: {} });
    const refused = classifyRequest(headers, body, { required });
    expect("refusal" in refused && refused.refusal).toEqual({ status: 400, body: { jsonrpc: "2.0", id: 3, error: { code: -32021, message: expect.any(String), data: { requiredCapabilities: { elicitation: {} } } } } });
    const declared = { ...body, params: { ...body.params, _meta: { ...meta(), "io.modelcontextprotocol/clientCapabilities": { elicitation: {} } } } };
    expect(classifyRequest(headers, declared, { required })).toMatchObject({ era: "modern", method: "tools/call" });
    expect(classifyRequest(headers, body)).toMatchObject({ era: "modern" });
    // The sentinel decoder: plain visible ASCII passes, controls and broken Base64 do not.
    expect(decodeHeaderValue("list_students")).toBe("list_students");
    expect(decodeHeaderValue(`=?base64?${Buffer.from("שלום").toString("base64")}?=`)).toBe("שלום");
    // Non-canonical Base64 ("YR==" also decodes to "a"), a NUL, broken UTF-8, controls, non-ASCII: malformed. A byte-order mark is kept.
    for (const bad of ["a\u0001b", "=?base64?abc?=", "=?base64?YQ==", "caf\u00e9", "=?base64?YR==?=", "=?base64?AA==?=", `=?base64?${Buffer.from("a\u0000b").toString("base64")}?=`, "=?base64?/w==?="]) expect(decodeHeaderValue(bad)).toBeNull();
    expect(decodeHeaderValue("=?base64?YQ==?=")).toBe("a");
    expect(decodeHeaderValue(`=?base64?${Buffer.from("\ufeffa").toString("base64")}?=`)).toBe("\ufeffa");
  });

  it("does not serve initialize, ping or any other unserved method on 2026-07-28: 404 with -32601", async () => {
    const t = await fixture();
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    for (const method of ["initialize", "ping", "resources/list", "prompts/list", "subscriptions/listen"]) {
      const refused = await modern(t, admin, method, method === "initialize" ? { protocolVersion: VERSION } : {});
      expect(refused.status).toBe(404); expect(refused.body!.error.code).toBe(-32601); expect(refused.body!.id).toBe(refused.id);
    }
  });

  it("marks tools/list private for five minutes and every result complete, and leaves the 2025 answers as they were", async () => {
    const t = await fixture();
    await t.google("admin");
    const admin = (await t.connect("admin")).access_token;
    const list = await modern(t, admin, "tools/list");
    expect(list.status).toBe(200);
    expect(list.body!.result).toMatchObject({ resultType: "complete", cacheScope: "private", ttlMs: 300_000 });
    const legacy = await t.rpc(admin, "tools/list");
    expect(list.body!.result.tools).toEqual(legacy.body.result.tools);
    expect(Object.keys(legacy.body.result)).toEqual(["tools"]);
    const called = await modern(t, admin, "tools/call", { name: "list_students", arguments: {} });
    expect(called.body!.result.resultType).toBe("complete");
    const legacyCall = (await t.rpc(admin, "tools/call", { name: "list_students", arguments: {} })).body.result;
    expect(called.body!.result.content).toEqual(legacyCall.content);
    expect(Object.keys(legacyCall)).toEqual(["content"]);
    // A tool error is still a complete result, flagged as an error.
    const failed = await modern(t, admin, "tools/call", { name: "get_student", arguments: { studentId: randomUUID() } });
    expect(failed.body!.result).toMatchObject({ resultType: "complete", isError: true });
  });

  it("checks the Origin before anything else on 2026-07-28 too", async () => {
    const t = await fixture();
    const refused = await modern(t, null, "server/discover", {}, { origin: "https://evil.example" });
    expect(refused.status).toBe(403); expect(refused.headers.get("www-authenticate")).toBeNull();
    expect((await modern(t, null, "server/discover", {}, { origin: "https://claude.ai" })).status).toBe(200);
  });

  it("logs a 2026-07-28 discover in the closed request line", async () => {
    const t = await fixture();
    const lines: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((line: unknown) => { lines.push(String(line)); });
    await modern(t, null, "server/discover");
    await modern(t, null, "tools/list");
    spy.mockRestore();
    expect(lines.filter(line => line.includes("mcp.request")).map(line => JSON.parse(line))).toEqual([
      { event: "mcp.request", originPresent: false, origin: "absent", protocolVersion: VERSION, method: "server/discover" },
      { event: "mcp.request", originPresent: false, origin: "absent", protocolVersion: VERSION, method: "unread" },
    ]);
  });
});

describe("MCP 2026-07-28: the same authentication, roles and isolation as 2025", () => {
  it("gives a tutor exactly the 2025 tools and students: not another family's child, not the tutor's own unassigned child, no hidden tool", async () => {
    const t = await fixture();
    await t.google("multi");
    const tutor = (await t.connect("multi", { scope: "portal:read portal:study" })).access_token;
    const list = await modern(t, tutor, "tools/list");
    expect(names(list.body)).toEqual(names((await t.rpc(tutor, "tools/list")).body));
    expect(names(list.body)).not.toContain("save_guide");
    const students = await modern(t, tutor, "tools/call", { name: "list_students", arguments: {} });
    expect(JSON.parse(students.body!.result.content[0].text).students.map((x: { id: string }) => x.id)).toEqual([t.f.students[0].id]);
    // The same account is the parent of Sibling B (students[1]); as a tutor connection it reaches only its tutee. Unrelated is
    // another family; students[3] is another congregation's. Each answers exactly as an id that does not exist.
    const unknown = await modern(t, tutor, "tools/call", { name: "get_student", arguments: { studentId: randomUUID() } });
    for (const student of [t.f.students[1], t.f.students[2], t.f.students[3]]) {
      const refused = await modern(t, tutor, "tools/call", { name: "get_student", arguments: { studentId: student.id } });
      expect(refused.body!.result.isError).toBe(true);
      expect(refused.body!.result.content).toEqual(unknown.body!.result.content);
    }
    // A tool outside the tutor's role, named consistently in header and body, does not exist for this connection.
    const hidden = await modern(t, tutor, "tools/call", { name: "save_guide", arguments: {} });
    expect(hidden.body!.error.code).toBe(-32602);
  });

  it("keeps a person's saved readings their own on 2026-07-28", async () => {
    const t = await fixture();
    const [reading] = await t.f.owner(() => t.f.db.insert(s.savedReading).values({ tenantId: "crc", membershipId: t.f.adminMember.id, userId: t.f.identities.admin.id, name: "Admin's own", kind: "torah", ranges: "Genesis 1:1-3", verseCount: 3 }).returning());
    await t.google("admin"); await t.google("multi");
    const admin = (await t.connect("admin")).access_token, tutor = (await t.connect("multi")).access_token;
    const mine = await modern(t, admin, "tools/call", { name: "open_saved_reading", arguments: { id: reading.id } });
    expect(JSON.parse(mine.body!.result.content[0].text).ok).toBe(true);
    const theirs = await modern(t, tutor, "tools/call", { name: "open_saved_reading", arguments: { id: reading.id } });
    expect(theirs.body!.result.isError ?? !JSON.parse(theirs.body!.result.content[0].text).ok).toBe(true);
    const listed = JSON.parse((await modern(t, tutor, "tools/call", { name: "list_saved_readings", arguments: {} })).body!.result.content[0].text);
    expect(listed.readings.map((x: { id: string }) => x.id)).not.toContain(reading.id);
  });

  it("hides attended-only tools from a scheduled routine on 2026-07-28 exactly as on 2025", async () => {
    const t = await fixture();
    await t.google("admin");
    const routine = (await t.connect("admin", { unattended: true })).access_token;
    const list = await modern(t, routine, "tools/list");
    expect(names(list.body)).toEqual(names((await t.rpc(routine, "tools/list")).body));
    expect(names(list.body)).not.toContain("approve_portion_summary");
    expect((await modern(t, routine, "tools/call", { name: "approve_portion_summary", arguments: {} })).body!.error.code).toBe(-32602);
  });

  it("ends a 2026-07-28 connection on revocation and refuses a token on another congregation's host, leaving only discover open", async () => {
    const t = await fixture();
    await t.google("multi");
    const tutor = (await t.connect("multi", { scope: "portal:read" })).access_token;
    expect((await modern(t, tutor, "tools/list")).status).toBe(200);
    // The token belongs to this congregation: on another one's host it is no token.
    expect((await modern(t, tutor, "tools/list", {}, {}, { host: "http://localhost:3101" })).status).toBe(401);
    expect((await modern(t, null, "server/discover", {}, {}, { host: "http://localhost:3101" })).status).toBe(200);
    await t.f.owner(async () => { await t.f.db.update(s.roleGrant).set({ revokedAt: new Date() }).where(eq(s.roleGrant.id, t.f.tutorGrant.id)); });
    expect((await modern(t, tutor, "tools/list")).status).toBe(401);
    expect((await modern(t, tutor, "tools/call", { name: "list_students", arguments: {} })).status).toBe(401);
    expect((await modern(t, tutor, "server/discover")).status).toBe(200);
  });
});
