import { humanTrackMedia } from "../../../../server/human-tracks/runtime-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A recording streams for up to 120 seconds (src/server/human-tracks/media.ts); never toward the platform's 300-second limit.
export const maxDuration = 150;
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  return humanTrackMedia(request, (await params).id);
}
export const HEAD = GET;
