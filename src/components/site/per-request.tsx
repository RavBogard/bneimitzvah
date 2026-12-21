import { connection } from "next/server";

/**
 * Opts the page into per-request rendering. A fork's identity comes from runtime settings; without this its static pages (the signed-in shell,
 * page titles) would bake in whatever the build saw. The signed-in and sign-in pages use it too, so each carries its own CSP nonce
 * (src/lib/site/security-headers.ts).
 */
export async function PerRequest() { await connection(); return null; }
