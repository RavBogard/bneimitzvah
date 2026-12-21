import { publicShortRequest } from "../../../../server/reference-audio/runtime-short";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Its own deadline is 30 seconds (src/server/reference-audio/public-short.ts); never toward the platform's 300-second limit.
export const maxDuration = 45;
export const GET = publicShortRequest;
export const HEAD = publicShortRequest;
export const POST = publicShortRequest;
export const PUT = publicShortRequest;
export const PATCH = publicShortRequest;
export const DELETE = publicShortRequest;
export const OPTIONS = publicShortRequest;
