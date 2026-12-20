import "server-only";
import type { HttpRuntime } from "../runtime/composition";
import { readJsonBody } from "./body";
import { errorResponse, privateHeaders, privateJson, type JsonValue } from "./responses";
import { requireCookieMutation } from "./mutations";
import { uniqueQuery } from "./query";

const path = "/api/study/translate";
export function translationRouteMethods(pathname: string): readonly string[] | null { return pathname === path ? ["POST"] : null; }
export async function handleTranslationRequest(request: Request, runtime: HttpRuntime): Promise<Response | null> {
  if (new URL(request.url).pathname !== path) return null;
  try {
    uniqueQuery(request.url, []);
    requireCookieMutation(request, runtime.origin);
    const result = runtime.translation ? await runtime.translation.translate(request, await readJsonBody(request)) : { ok: false as const, error: "unavailable" as const };
    const status = result.ok ? 200 : result.error === "in-progress" ? 409 : result.error === "exhausted" ? 429 : result.error === "unavailable" ? 503 : 422;
    if (status === 200 || status === 409 || status === 429) return privateJson(result as JsonValue, status);
    const headers = privateHeaders();
    headers.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify(result), { status, headers });
  } catch (error) { return errorResponse(error); }
}
