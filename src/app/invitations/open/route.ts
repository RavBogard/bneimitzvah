import { fragmentLanding } from "@/server/http/fragment-landing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Never toward the platform's 300-second limit (gap analysis 2026-12-21): every upstream wait here has its own few-second bound.
export const maxDuration = 30;
const respond = (request: Request) => fragmentLanding(request, "invitation");
export const GET = respond;
export const POST = respond;
export const PUT = respond;
export const PATCH = respond;
export const DELETE = respond;
export const HEAD = respond;
export const OPTIONS = respond;
