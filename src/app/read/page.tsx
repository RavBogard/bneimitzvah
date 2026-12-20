import type { Metadata } from "next";
import { PublicReading } from "../../components/portal/public-reading/view";
import { ProductNameScope } from "../../components/portal/public-reading/product-name";
import { pageTitle } from "../../lib/site/product-name";
import { canonicalTorahIndexing, publicRobots } from "../../lib/site/indexing";
import { readPublicProductName } from "../../server/public-site/names";
import { shareMetadata } from "../../lib/site/origin";

// Open to anyone (Daniel, 2026-10-22). Search engines only once PUBLIC_INDEXING is on (Daniel decides when).
// A static shell: the browser picks the Shabbat, so the CDN serves this page itself. It regenerates hourly so the product name stays current.
export const revalidate = 3600;
export async function generateMetadata(): Promise<Metadata> {
  const siteName = await readPublicProductName();
  const title = pageTitle(siteName, "This week’s reading");
  const description = "Read this week’s Torah portion and haftarah, explore commentaries, and listen to the chanting.";
  return {
    ...shareMetadata(siteName, title, description), referrer: "no-referrer" as const,
    robots: publicRobots(),
  };
}

export default async function ReadPage() {
  // This week is `/` itself (2026-12-20): plain /read names it as the canonical address where `/` is indexed.
  return <ProductNameScope name={await readPublicProductName()}><PublicReading homeCanonical={canonicalTorahIndexing()} /></ProductNameScope>;
}
