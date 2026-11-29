import "server-only";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import { AccessDenied } from "../access/errors";
import { recordIfUnexpected } from "../http/responses";
import { errorResult, textResult, validateInput, type Tool, type ToolContext, type ToolResult } from "./tools";
import { LEGACY_VERSIONS, META_SERVER_INFO, SUPPORTED_VERSIONS } from "./era";
import type { McpActor } from "./service";

// The MCP Streamable HTTP transport, stateless and JSON-only, as in the haftarah connector: every
// JSON-RPC request arrives by POST and is answered in one JSON body. No SSE stream, no batch, no
// server-initiated message, so nothing private can leave after the authorization checks. Two protocol eras
// share it (era.ts): the 2025 revisions, which open with initialize, and 2026-07-28, which has no initialize
// and no session. Both reach the same tool filter, the same callTool and the same result guard.
export { SUPPORTED_VERSIONS } from "./era";
export const DEFAULT_VERSION = "2025-06-18";
/** How long a 2026-07-28 client may keep a list (server/utilities/caching), in milliseconds. */
export const LIST_TTL_MS = 300_000;
export const MAX_RESULT_CHARS = 200_000;
const DEFAULT_DEADLINE_MS = 25_000;

type Rpc = Readonly<{ jsonrpc: "2.0"; id: string | number | null } & ({ result: unknown } | { error: { code: number; message: string } })>;
const rpcError = (id: unknown, code: number, message: string): Rpc => ({ jsonrpc: "2.0", id: validId(id) ? id : null, error: { code, message } });
const rpcResult = (id: string | number, result: unknown): Rpc => ({ jsonrpc: "2.0", id, result });
const validId = (id: unknown): id is string | number => (typeof id === "string" && id.length <= 200) || (typeof id === "number" && Number.isSafeInteger(id));
// A last guard on every result: no bearer-shaped secret or e-mail address leaves the server.
const LEAK = /\bBearer\s+[A-Za-z0-9_-]{20,}|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|postgres(?:ql)?:\/\//i;

function finish(result: ToolResult): ToolResult {
  const text = result.content.map(c => c.text).join("");
  if (text.length > MAX_RESULT_CHARS) return errorResult(`The result is too large (${text.length} characters); narrow the request or follow the page offset.`);
  if (LEAK.test(text)) return errorResult("A result would have included private contact or credential data; it was withheld.");
  return result;
}
function message(error: unknown): string {
  if (error instanceof AccessDenied) return error.status === 401 ? "This connection has ended or expired; reconnect from Claude's settings." : "Not found, or not available to this connection.";
  return "The portal could not complete this request just now; try again.";
}

async function callTool<Q extends PgQueryResultHKT>(tool: Tool<Q>, args: unknown, ctx: Omit<ToolContext<Q>, "signal">, outer: AbortSignal): Promise<ToolResult> {
  const input = args && typeof args === "object" && !Array.isArray(args) ? args as Record<string, unknown> : {};
  const problems = validateInput(tool.inputSchema, input);
  if (problems.length) return errorResult(problems.join("; "));
  const deadline = tool.deadlineMs ?? DEFAULT_DEADLINE_MS, controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deadline);
  const relay = () => controller.abort();
  outer.addEventListener("abort", relay, { once: true });
  let late: (() => void) | undefined;
  const expired = new Promise<"timeout">(resolve => { late = () => resolve("timeout"); controller.signal.addEventListener("abort", late, { once: true }); });
  try {
    const value = await Promise.race([tool.handler(input, { ...ctx, signal: controller.signal }), expired]);
    if (value === "timeout") return errorResult(`${tool.name} took too long; nothing more is reported for this call. Saves are idempotent by mutationId, so read again before resending.`);
    return textResult(value);
  } catch (error) {
    // Written server-side when unexpected (a refusal is not); the site is the tool's own static name, never its arguments.
    recordIfUnexpected(error, `mcp-tool/${tool.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
    return errorResult(message(error));
  }
  finally { clearTimeout(timer); outer.removeEventListener("abort", relay); if (late) controller.signal.removeEventListener("abort", late); }
}

/** The tools that exist for this connection: its role, its scopes and its attendance; nothing else is listed or callable. */
export function visibleTools<T extends Readonly<{ roles: readonly string[]; scope: string; attendedOnly?: boolean }>>(tools: readonly T[], actor: McpActor): T[] {
  return tools.filter(t => t.roles.includes(actor.role) && actor.scopes.has(t.scope) && !(t.attendedOnly && actor.unattended));
}

type ServerInfo = Readonly<{ name: string; version: string }>;
/**
 * server/discover (2026-07-28): the server's name, versions, capabilities and instructions, and nothing else. It
 * is the same for every caller, signed in or not, so a client may share it (cacheScope "public").
 */
export function discoverResult(input: { instructions: string; serverInfo: ServerInfo }) {
  return { resultType: "complete", supportedVersions: [...SUPPORTED_VERSIONS], capabilities: { tools: {} }, instructions: input.instructions,
    _meta: { [META_SERVER_INFO]: { name: input.serverInfo.name, version: input.serverInfo.version } }, ttlMs: LIST_TTL_MS, cacheScope: "public" };
}
/**
 * The only answer given to a caller without a valid bearer: a server/discover request (one with an id), already
 * classified as modern with its headers checked. Anything else is null and the caller gets the 401 challenge.
 */
export function answerOpenDiscover(body: unknown, input: { instructions: string; serverInfo: ServerInfo }): Rpc | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const msg = body as Record<string, unknown>;
  if (msg.jsonrpc !== "2.0" || msg.method !== "server/discover" || !Object.hasOwn(msg, "id") || !validId(msg.id)) return null;
  return rpcResult(msg.id, discoverResult(input));
}

export type RpcAnswer = Readonly<{ status: 200 | 404; body: Rpc }>;
export async function answerRpc<Q extends PgQueryResultHKT>(body: unknown, input: {
  era: "legacy" | "modern"; tools: readonly Tool<Q>[]; instructions: string; serverInfo: ServerInfo; ctx: Omit<ToolContext<Q>, "signal">; signal: AbortSignal;
}): Promise<RpcAnswer | null> {
  const ok = (rpc: Rpc): RpcAnswer => ({ status: 200, body: rpc });
  if (Array.isArray(body)) return ok(rpcError(null, -32600, "Batches are not accepted; send one request at a time."));
  // A client's response to a server request (this server sends none): accepted, nothing to answer.
  if (body && typeof body === "object" && (body as Record<string, unknown>).jsonrpc === "2.0" && !Object.hasOwn(body, "method")
    && (Object.hasOwn(body, "result") || Object.hasOwn(body, "error"))) return null;
  if (!body || typeof body !== "object" || (body as Record<string, unknown>).jsonrpc !== "2.0" || typeof (body as Record<string, unknown>).method !== "string") return ok(rpcError((body as Record<string, unknown> | null)?.id, -32600, "Invalid Request"));
  const msg = body as Record<string, unknown>;
  if (!Object.hasOwn(msg, "id")) return null; // A notification: nothing to answer.
  if (!validId(msg.id)) return ok(rpcError(null, -32600, "Invalid Request"));
  const id = msg.id, p = msg.params && typeof msg.params === "object" && !Array.isArray(msg.params) ? msg.params as Record<string, unknown> : {};
  // Only the tools this connection's role, scopes and attendance allow exist for it, in either era.
  const visible = visibleTools(input.tools, input.ctx.actor);
  const list = () => visible.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }));
  const call = async () => {
    const tool = visible.find(t => t.name === p.name);
    return tool ? finish(await callTool(tool, p.arguments, input.ctx, input.signal)) : null;
  };
  try {
    if (input.era === "modern") {
      const meta = { [META_SERVER_INFO]: { name: input.serverInfo.name, version: input.serverInfo.version } };
      switch (msg.method) {
        case "server/discover": return ok(rpcResult(id, discoverResult(input)));
        // The list differs per person and role, so no cache may share it across authorization contexts.
        case "tools/list": return ok(rpcResult(id, { resultType: "complete", tools: list(), ttlMs: LIST_TTL_MS, cacheScope: "private", _meta: meta }));
        case "tools/call": {
          const result = await call();
          return ok(result ? rpcResult(id, { ...result, resultType: "complete", _meta: meta }) : rpcError(id, -32602, "Unknown tool"));
        }
        // initialize and ping belong to the 2025 revisions; 2026-07-28 answers an unserved method with HTTP 404.
        default: return { status: 404, body: rpcError(id, -32601, `Method not found (versions served: ${SUPPORTED_VERSIONS.join(", ")}; initialize only for ${LEGACY_VERSIONS.join(", ")}).`) };
      }
    }
    switch (msg.method) {
      case "initialize": {
        const asked = p.protocolVersion;
        return ok(rpcResult(id, { protocolVersion: typeof asked === "string" && (LEGACY_VERSIONS as readonly string[]).includes(asked) ? asked : DEFAULT_VERSION,
          capabilities: { tools: { listChanged: false } }, serverInfo: input.serverInfo, instructions: input.instructions }));
      }
      case "ping": return ok(rpcResult(id, {}));
      case "tools/list": return ok(rpcResult(id, { tools: list() }));
      case "tools/call": {
        const result = await call();
        return ok(result ? rpcResult(id, result) : rpcError(id, -32602, "Unknown tool"));
      }
      default: return ok(rpcError(id, -32601, "Method not found"));
    }
  } catch (error) { recordIfUnexpected(error, "mcp/rpc"); return ok(rpcError(id, -32603, "Internal error")); }
}
