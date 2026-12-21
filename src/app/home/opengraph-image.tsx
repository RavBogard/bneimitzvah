import { renderShareCard } from "../../server/public-site/share-card";
// A share card waits only on the product name, which falls back within seconds (src/server/public-site/names.ts).
export const maxDuration = 30;
export const alt = "Torah study and chanting";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default function Image() { return renderShareCard("Study Torah", undefined, "Explore the weekly portion, read commentary, and learn to chant."); }
