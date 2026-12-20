import { renderShareCard } from "../../server/public-site/share-card";
export const revalidate = 3600;
export const alt = "Torah study and chanting";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default function Image() { return renderShareCard("Study Torah", undefined, "Explore the weekly portion, read commentary, and learn to chant."); }
