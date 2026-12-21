import { runtimeShermetAudio } from "../../../server/shermet-audio/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Never toward the platform's 300-second limit (gap analysis 2026-12-21): every upstream wait here has its own few-second bound.
export const maxDuration = 30;
export const GET = (request: Request) => runtimeShermetAudio().audio(request);
export const HEAD = GET;
