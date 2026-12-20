import { renderShareCard } from "../server/public-site/share-card";
export const revalidate = 3600;
export const alt = "CRC Torah";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default function Image() { return renderShareCard("Torah reading, in practice", undefined, "Read, learn to lein, and study alongside the weekly portion."); }
