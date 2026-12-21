import { renderShareCard } from "../../server/public-site/share-card";

// Share card for link previews: plain, the same for every visitor, built once and cached.
export const revalidate = 3600;
// A share card waits only on the product name, which falls back within seconds (src/server/public-site/names.ts).
export const maxDuration = 30;
export const alt = "This week’s reading";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default async function Image() {
  return renderShareCard("This week’s reading", undefined, "Torah and haftarah with text, study tools, and recordings.");
}
