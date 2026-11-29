import "server-only";

// Which MCP revision a request speaks, decided per request with no session, and the request's own refusal when
// its headers and body do not agree. Two eras share /api/mcp:
// - 2025 (legacy): initialize, then requests carrying at most an MCP-Protocol-Version header. Unchanged.
// - 2026-07-28 (modern): no initialize and no session; every request carries its version, and the client's
//   capabilities, in params._meta, and mirrors the version, the method and (for tools/call) the tool's name in
//   headers that must agree with the body (specification 2026-07-28, basic/transports/streamable-http,
//   "Request Metadata" and "Server Validation"; basic/index, "_meta"; basic/versioning).
// A request is modern exactly when its body makes the claim (params._meta carries a protocol version), as the
// MCP TypeScript SDK's isLegacyRequest decides it. Deciding the era grants nothing: authentication, the role
// and scope filter and every tool's own checks are the same on both paths.

export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
export const MODERN_VERSIONS = ["2026-07-28"] as const;
/** Every version this server speaks, newest first: what server/discover and an unsupported-version refusal list. */
export const SUPPORTED_VERSIONS: readonly string[] = Object.freeze([...MODERN_VERSIONS, ...LEGACY_VERSIONS]);
/** A protocol version's shape: a calendar date, YYYY-MM-DD. */
export const VERSION_SHAPE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const NEWEST_LEGACY = [...LEGACY_VERSIONS].sort().at(-1)!;

export const META_PROTOCOL_VERSION = "io.modelcontextprotocol/protocolVersion";
export const META_CLIENT_CAPABILITIES = "io.modelcontextprotocol/clientCapabilities";
export const META_SERVER_INFO = "io.modelcontextprotocol/serverInfo";

/** The 2026-07-28 JSON-RPC codes this server sends (basic/index, "Error Codes"). */
export const HEADER_MISMATCH = -32020, MISSING_CLIENT_CAPABILITY = -32021, UNSUPPORTED_VERSION = -32022, INVALID_PARAMS = -32602;
/** The 2025 refusal of an MCP-Protocol-Version header, as before this revision (code and shape unchanged). */
const LEGACY_HEADER_REFUSAL = -32000;

type RpcId = string | number | null;
export type EraRefusal = Readonly<{ status: 400; body: Readonly<{ jsonrpc: "2.0"; id: RpcId; error: Readonly<{ code: number; message: string; data?: unknown }> }> }>;
export type Era =
  | Readonly<{ era: "legacy" }>
  | Readonly<{ era: "modern"; version: string; method: string; clientCapabilities: Readonly<Record<string, unknown>> }>
  | Readonly<{ refusal: EraRefusal }>;
/** The client capabilities a method needs from this client, or null. None of the methods served here needs one today. */
export type CapabilityRequirement = (method: string, params: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>> | null;
const NOTHING_REQUIRED: CapabilityRequirement = () => null;

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const validId = (id: unknown): id is string | number => (typeof id === "string" && id.length <= 200) || (typeof id === "number" && Number.isSafeInteger(id));
const idOf = (body: unknown): RpcId => plain(body) && validId(body.id) ? body.id : null;
const refuse = (body: unknown, code: number, message: string, data?: unknown): Readonly<{ refusal: EraRefusal }> =>
  ({ refusal: { status: 400, body: { jsonrpc: "2.0", id: idOf(body), error: data === undefined ? { code, message } : { code, message, data } } } });
const unsupported = (body: unknown, requested: string) =>
  refuse(body, UNSUPPORTED_VERSION, "Unsupported protocol version", { supported: [...SUPPORTED_VERSIONS], requested: requested.slice(0, 64) });

/** params._meta, when the body carries one as an object. */
function metaOf(body: unknown): Record<string, unknown> | null {
  if (!plain(body) || !plain(body.params)) return null;
  const meta = body.params._meta;
  return plain(meta) ? meta : null;
}
/** Whether a body claims the modern era: params._meta carries a protocol version (whatever its value). */
export function hasModernClaim(body: unknown): boolean {
  const meta = metaOf(body);
  return !!meta && Object.hasOwn(meta, META_PROTOCOL_VERSION);
}

/**
 * A mirrored header's value as the client meant it (streamable-http, "Value Encoding"): the Base64 sentinel
 * `=?base64?…?=` decoded as UTF-8, or a plain value of visible ASCII, space and tab. Null when malformed: Base64
 * that is not canonical (it would not re-encode to the same text), bytes that are not UTF-8, or a NUL. The decoder
 * keeps a byte-order mark, so the comparison with the body is exact.
 */
export function decodeHeaderValue(raw: string): string | null {
  if (raw.startsWith("=?base64?")) {
    const match = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(raw);
    if (!match || match[1].length % 4 !== 0) return null;
    const bytes = Buffer.from(match[1], "base64");
    if (bytes.toString("base64") !== match[1]) return null;
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return null; }
    return text.includes("\u0000") ? null : text;
  }
  return /^[\x20-\x7e\t]*$/.test(raw) ? raw : null;
}

/**
 * The 2025 rule for an MCP-Protocol-Version header on a request that makes no modern claim, exactly as before
 * 2026-07-28 was served: a body without params._meta is a 2025 request whatever its header says. Absent, a 2025
 * version, or a well-formed date later than the newest 2025 version (a client that negotiated 2025 but stamps a
 * newer header keeps the connector, served as 2025) passes; malformed values, versions older than the oldest and
 * unknown dates between 2025 versions are refused. The 2026 codes are kept for bodies that claim the 2026 era.
 */
function legacy(headers: Headers, body: unknown): Era {
  const version = headers.get("mcp-protocol-version");
  // initialize negotiates its version in the body, whatever header it carries (as in the MCP TypeScript SDK).
  if (version === null || (plain(body) && body.method === "initialize")) return { era: "legacy" };
  if ((LEGACY_VERSIONS as readonly string[]).includes(version) || (VERSION_SHAPE.test(version) && version > NEWEST_LEGACY)) return { era: "legacy" };
  // The 2025 refusal keeps its old shape exactly: code -32000, a null id and the old message.
  return refuse(null, LEGACY_HEADER_REFUSAL, `Bad Request: unsupported MCP-Protocol-Version (supported: ${LEGACY_VERSIONS.join(", ")} or later).`);
}

/** The modern era's checks, in the specification's order; the first that fails is the answer. */
function modern(headers: Headers, body: Record<string, unknown>, meta: Record<string, unknown>, required: CapabilityRequirement): Era {
  const claimed = meta[META_PROTOCOL_VERSION];
  if (typeof claimed !== "string") return refuse(body, INVALID_PARAMS, `Invalid params: params._meta["${META_PROTOCOL_VERSION}"] must be a string.`);
  const header = headers.get("mcp-protocol-version");
  if (header === null) return refuse(body, HEADER_MISMATCH, "Header mismatch: the MCP-Protocol-Version header is required.");
  if (header !== claimed) return refuse(body, HEADER_MISMATCH, "Header mismatch: the MCP-Protocol-Version header does not match params._meta.");
  if (!(MODERN_VERSIONS as readonly string[]).includes(claimed)) return unsupported(body, claimed);
  const capabilities = meta[META_CLIENT_CAPABILITIES];
  if (!plain(capabilities)) return refuse(body, INVALID_PARAMS, `Invalid params: params._meta["${META_CLIENT_CAPABILITIES}"] is required.`);
  const method = headers.get("mcp-method");
  if (method === null) return refuse(body, HEADER_MISMATCH, "Header mismatch: the Mcp-Method header is required.");
  if (typeof body.method !== "string" || method !== body.method) return refuse(body, HEADER_MISMATCH, "Header mismatch: the Mcp-Method header does not match the body's method.");
  const params = body.params as Record<string, unknown>;
  if (body.method === "tools/call") {
    const raw = headers.get("mcp-name");
    if (raw === null) return refuse(body, HEADER_MISMATCH, "Header mismatch: the Mcp-Name header is required for tools/call.");
    const name = decodeHeaderValue(raw);
    if (name === null) return refuse(body, HEADER_MISMATCH, "Header mismatch: the Mcp-Name header is malformed.");
    if (typeof params.name !== "string" || name !== params.name) return refuse(body, HEADER_MISMATCH, "Header mismatch: the Mcp-Name header does not match params.name.");
  }
  const needs = required(body.method, params);
  if (needs) {
    const missing = Object.fromEntries(Object.entries(needs).filter(([key]) => !Object.hasOwn(capabilities, key)));
    if (Object.keys(missing).length)
      return refuse(body, MISSING_CLIENT_CAPABILITY, "This request needs a client capability the request did not declare.", { requiredCapabilities: missing });
  }
  return { era: "modern", version: claimed, method: body.method, clientCapabilities: Object.freeze({ ...capabilities }) };
}

/** Classify a parsed /api/mcp body with its headers: the era it is served in, or the 400 that answers it. */
export function classifyRequest(headers: Headers, body: unknown, options: { required?: CapabilityRequirement } = {}): Era {
  const meta = metaOf(body);
  if (!meta || !Object.hasOwn(meta, META_PROTOCOL_VERSION)) return legacy(headers, body);
  return modern(headers, body as Record<string, unknown>, meta, options.required ?? NOTHING_REQUIRED);
}
