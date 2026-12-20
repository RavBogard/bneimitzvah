import "server-only";
import type { HttpRuntime } from "../runtime/composition";
import { AccessDenied } from "../access/errors";
import type { ActiveMode } from "../access/types";
import { readJsonBody } from "./body";
import { closedObject, uniqueQuery } from "./query";
import { errorResponse, HttpBoundaryError, privateJson } from "./responses";

/**
 * A child's device sign-in (Daniel 2026-12-20). Two groups of routes:
 * - /api/device/check, /api/device/redeem, /api/device/resume and /api/device/forget are the child's device's own. They are the only routes the device cookie
 *   (Path=/api/device) ever reaches; each is a same-origin POST on the canonical origin, and none needs a session.
 * - /api/child-devices (list), /api/child-devices/issue and /api/child-devices/remove are for an admin, the child's parent and the child's
 *   tutor, under the student capability; /api/child-devices/self tells the Account page whether this session is a child's device.
 * Codes and tokens travel only in request bodies and cookies, never in a path, query, log line or error.
 */
const methods: Record<string, readonly string[]> = {
  "/api/device/check": ["POST"], "/api/device/redeem": ["POST"], "/api/device/resume": ["POST"], "/api/device/forget": ["POST"],
  "/api/child-devices": ["GET"], "/api/child-devices/issue": ["POST"], "/api/child-devices/remove": ["POST"], "/api/child-devices/self": ["GET"],
};
export function deviceRouteMethods(pathname: string): readonly string[] | null {
  return Object.hasOwn(methods, pathname) ? methods[pathname] : null;
}
const modes = new Set<string>(["admin", "parent", "tutor"]);
function staffMode(value: unknown): ActiveMode {
  if (typeof value !== "string" || !modes.has(value)) throw new HttpBoundaryError();
  return value as ActiveMode;
}
function withCookies(response: Response, cookies: readonly string[]): Response {
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

export async function handleDeviceRequest(request: Request, runtime: HttpRuntime): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!deviceRouteMethods(path)) return null;
  if (request.headers.has("X-Practice-Context")) throw new AccessDenied(403);
  try {
    if (path === "/api/child-devices" || path === "/api/child-devices/self") {
      if (path === "/api/child-devices/self") { uniqueQuery(request.url, []); return privateJson(await runtime.devices.self(request)); }
      const query = uniqueQuery(request.url, ["mode", "studentId"]);
      const studentId = query.get("studentId");
      if (!studentId) throw new HttpBoundaryError();
      return privateJson(await runtime.devices.list(request, { mode: staffMode(query.get("mode")), studentId }));
    }
    uniqueQuery(request.url, []);
    const raw = await readJsonBody(request);
    if (path === "/api/child-devices/issue") {
      const body = closedObject(raw, ["mode", "studentId"]);
      if (typeof body.studentId !== "string") throw new HttpBoundaryError();
      const result = await runtime.devices.issue(request, { mode: staffMode(body.mode), studentId: body.studentId });
      return result.ok ? privateJson({ ok: true, code: result.code, expiresAt: result.expiresAt }) : privateJson({ error: result.reason }, result.reason === "rate-limited" ? 429 : 409);
    }
    if (path === "/api/child-devices/remove") {
      const body = closedObject(raw, ["mode", "studentId", "deviceId"]);
      if (typeof body.studentId !== "string" || typeof body.deviceId !== "string") throw new HttpBoundaryError();
      return privateJson(await runtime.devices.remove(request, { mode: staffMode(body.mode), studentId: body.studentId, deviceId: body.deviceId }));
    }
    if (path === "/api/device/check") {
      const body = closedObject(raw, ["code"]);
      const result = await runtime.devices.check(request, body.code);
      // One answer for every failed code, whatever the reason; it names nobody.
      if (!result.ok) return result.reason === "rate-limited" ? privateJson({ error: "rate-limited" }, 429) : privateJson({ error: "code" }, 400);
      return privateJson({ ok: true, name: result.name, confirmation: result.confirmation });
    }
    if (path === "/api/device/redeem") {
      const body = closedObject(raw, ["code"], ["confirmation"]);
      const result = await runtime.devices.redeem(request, body.code, body.confirmation, request.headers.get("user-agent"));
      // One answer for every failed code, whatever the reason.
      if (!result.ok) return result.reason === "rate-limited" ? privateJson({ error: "rate-limited" }, 429) : privateJson({ error: "code" }, 400);
      return withCookies(privateJson({ ok: true, next: "/mine" }), result.cookies);
    }
    closedObject(raw, []);
    if (path === "/api/device/resume") {
      const result = await runtime.devices.resume(request);
      if (!result.ok && result.limited) return privateJson({ error: "rate-limited" }, 429);
      return withCookies(result.ok ? privateJson({ ok: true }) : errorResponse(new AccessDenied(401)), result.cookies);
    }
    return withCookies(privateJson({ ok: true }), await runtime.devices.forget(request));
  } catch (error) { return errorResponse(error); }
}
