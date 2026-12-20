import { afterEach, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const native = vi.hoisted(() => ({ context: vi.fn<() => { headers?: Record<string, string> }>(() => ({ headers: {} })) }));
vi.mock("@vercel/oidc", () => ({ getContext: native.context }));

import { createTranslationGateway } from "../../src/server/study/translation-gateway";

const encoder = new TextEncoder();
const answer = (content = "A translation with é.", finish = "stop", extra: Record<string, unknown> = {}) => JSON.stringify({ choices: [{ finish_reason: finish, message: { content }, ...extra }] });
function splitResponse(value: string) {
  const bytes = encoder.encode(value), point = bytes.indexOf(0xc3) + 1;
  return new Response(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes.slice(0, point)); controller.enqueue(bytes.slice(point)); controller.close(); } }), { status: 200, headers: { "content-type": "application/json" } });
}
afterEach(() => { native.context.mockReset().mockReturnValue({ headers: {} }); });

test("uses only native OIDC and sends quoted inert source data to the fixed gateway", async () => {
  native.context.mockReturnValue({ headers: { "x-vercel-oidc-token": "synthetic.oidc" } });
  const fetch = vi.fn<typeof globalThis.fetch>(async () => splitResponse(answer()));
  const text = await createTranslationGateway(fetch)("בָּרָא", new AbortController().signal);
  expect(text).toBe("A translation with é.");
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
  expect(init).toMatchObject({ method: "POST", redirect: "error", credentials: "omit", cache: "no-store" });
  expect((init?.headers as Record<string, string>).authorization).toBe("Bearer synthetic.oidc");
  const body = JSON.parse(String(init?.body));
  expect(body.model).toBe("openai/gpt-4.1-mini"); expect(body.tools).toBeUndefined();
  expect(body.messages[1].content).toBe("<source>\nבָּרָא\n</source>");
});

test("fails closed for missing native OIDC and malformed, refused, tool, or truncated responses", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => splitResponse(answer()));
  const gateway = createTranslationGateway(fetch), signal = new AbortController().signal;
  await expect(gateway("בָּרָא", signal)).rejects.toThrow(); expect(fetch).not.toHaveBeenCalled();
  native.context.mockReturnValue({ headers: { "x-vercel-oidc-token": "synthetic.oidc" } });
  for (const response of [answer("", "length"), answer("No", "stop", { tool_calls: [{}] }), JSON.stringify({ error: { message: "refused" } }), "{"]) {
    await expect(createTranslationGateway(async () => splitResponse(response))("בָּרָא", signal)).rejects.toThrow();
  }
});
