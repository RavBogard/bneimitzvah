import { renderShareCard } from "../../../server/public-site/share-card";
import { referenceLessonById } from "../../../lib/learn/course";

// Share card for link previews: plain, the same for every visitor, built once and cached.
export const revalidate = 3600;
// A share card waits only on the product name, which falls back within seconds (src/server/public-site/names.ts).
export const maxDuration = 30;
export const alt = "Learn to chant lesson";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default async function Image({ params }: { params: Promise<{ lesson: string }> }) {
  return renderShareCard((referenceLessonById((await params).lesson)?.title ?? "Learn to chant"));
}
