import { renderShareCard } from "../../server/public-site/share-card";
// A share card waits only on the product name, which falls back within seconds (src/server/public-site/names.ts).
export const maxDuration = 30;
export const alt = "Recordings"; export const size = { width: 1200, height: 630 }; export const contentType = "image/png";
export default function Image() { return renderShareCard("Recordings", undefined, "Torah, haftarah, blessings, and trope lessons in one library."); }
