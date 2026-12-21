import { notFound } from "next/navigation";
import { connection } from "next/server";

// Any address no other route answers (security headers, 2026-12-21). Without this, Next answers it with the not-found page it prerendered
// at build, whose scripts carry no nonce, so the per-request policy the proxy sends for an unknown path would block them. Rendering it
// here, per request, gives the not-found page (the root one, or Next's default) the request's nonce like every other page.
export default async function Missing(): Promise<never> {
  await connection();
  notFound();
}
