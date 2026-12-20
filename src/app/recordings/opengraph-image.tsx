import { renderShareCard } from "../../server/public-site/share-card";
export const revalidate = 3600; export const alt = "Recordings"; export const size = { width: 1200, height: 630 }; export const contentType = "image/png";
export default function Image() { return renderShareCard("Recordings", undefined, "Torah, haftarah, blessings, and trope lessons in one library."); }
