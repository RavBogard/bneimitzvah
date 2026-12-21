import { dispatchRequest } from "@/server/http/dispatch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Never toward the platform's 300-second limit (gap analysis 2026-12-21): every upstream wait here has its own few-second bound.
export const maxDuration = 60;
export const GET = dispatchRequest;
export const POST = dispatchRequest;
export const PUT = dispatchRequest;
export const PATCH = dispatchRequest;
export const DELETE = dispatchRequest;
export const HEAD = dispatchRequest;
export const OPTIONS = dispatchRequest;
