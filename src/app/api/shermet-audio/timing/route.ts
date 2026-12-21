import { cantorRecordingsEnabled } from "../../../../lib/site/identity";
import { getPublishedShermetTiming } from "../../../../server/shermet-audio/timing-catalog";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Never toward the platform's 300-second limit (gap analysis 2026-12-21): every upstream wait here has its own few-second bound.
export const maxDuration = 30;
export async function GET(request: Request) {
  const refs = new URL(request.url).searchParams.getAll("ref");
  const rows = refs.length <= 32 && cantorRecordingsEnabled(process.env) ? await Promise.all(refs.map(getPublishedShermetTiming)) : [];
  const timings = rows.filter(row => row !== null);
  return Response.json(refs.length === 1 ? { timing: timings[0] ?? null } : { timings }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
