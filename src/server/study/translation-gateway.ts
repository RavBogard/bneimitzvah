import "server-only";
import { Unavailable } from "../logging/failure";

const endpoint = "https://ai-gateway.vercel.sh/v1/chat/completions";

function validText(value: unknown): value is string {
  return typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= 12_000
    && value.isWellFormed() && !/[<>\u0000-\u001f\u007f]/.test(value);
}

/** Native Vercel OIDC only: no bearer secret, request metadata, source ref, or identity leaves this boundary. */
export function createTranslationGateway(fetchImpl: typeof fetch) {
  return async (hebrew: string, signal: AbortSignal): Promise<string> => {
    if (!validText(hebrew) || Buffer.byteLength(hebrew) > 3000) throw new Unavailable("translation/input");
    const { getContext } = await import("@vercel/oidc");
    const token = getContext().headers?.["x-vercel-oidc-token"];
    if (typeof token !== "string" || !token || token.length > 16384 || token.trim() !== token || /[\s\u0000-\u001f\u007f]/.test(token)) throw new Unavailable("translation/oidc");
    const timeout = AbortSignal.timeout(15_000), combined = AbortSignal.any([signal, timeout]);
    let response: Response;
    try {
      response = await fetchImpl(endpoint, { method: "POST", redirect: "error", signal: combined, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ model: "openai/gpt-4.1-mini", max_tokens: 1000, temperature: 0, messages: [{ role: "system", content: "Translate the supplied Hebrew or Aramaic literally into plain English. Return only the translation, no notes, labels, quotation marks, markdown, or interpretation." }, { role: "user", content: hebrew }] }) });
    } catch { throw new Unavailable("translation/gateway"); }
    if (!response.ok || Number(response.headers.get("content-length") ?? "0") > 32_000) throw new Unavailable("translation/gateway");
    let body: unknown; try { const reader=response.body?.getReader(); if(!reader) throw new Error(); let bytes=0,text=""; for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>32_000)throw new Error();text+=new TextDecoder("utf-8",{fatal:true}).decode(value,{stream:true});} body=JSON.parse(text); } catch { throw new Unavailable("translation/json"); }
    const choice = body && typeof body === "object" && Array.isArray((body as { choices?: unknown }).choices) ? (body as { choices: unknown[] }).choices[0] : undefined;
    const text = choice && typeof choice === "object" && (choice as { finish_reason?: unknown }).finish_reason === "stop" && (choice as { message?: { content?: unknown } }).message?.content;
    if (!validText(text)) throw new Unavailable("translation/response");
    return text;
  };
}
