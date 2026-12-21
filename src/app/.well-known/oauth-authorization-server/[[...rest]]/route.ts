import { dispatchRequest } from "@/server/http/dispatch";

// Static OAuth discovery for the portal MCP, served by the same closed dispatcher as /api.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Never toward the platform's 300-second limit (gap analysis 2026-12-21): every upstream wait here has its own few-second bound.
export const maxDuration = 30;
export const GET = dispatchRequest;
export const POST = dispatchRequest;
export const HEAD = dispatchRequest;
export const OPTIONS = dispatchRequest;
