import type { Metadata } from "next";
import { ReadingsIndex } from "../../components/portal/readings-index";
import { ProductNameScope } from "../../components/portal/public-reading/product-name";
import { pageTitle } from "../../lib/site/product-name";
import { publicRobots } from "../../lib/site/indexing";
import { readPublicProductName } from "../../server/public-site/names";
import { shareMetadata } from "../../lib/site/origin";

// Open to anyone, like /read. A static shell: the browser asks for the calendar, so the CDN serves this page itself and it regenerates hourly.
export const revalidate = 3600;
export async function generateMetadata(): Promise<Metadata> {
  const siteName = await readPublicProductName();
  const title = pageTitle(siteName, "Readings");
  const description = "Find a parashah, holiday or passage and see when it’s read next.";
  return {
    ...shareMetadata(siteName, title, description), referrer: "no-referrer" as const,
    robots: publicRobots(),
  };
}

export default async function ReadingsPage() {
  return <ProductNameScope name={await readPublicProductName()}><ReadingsIndex /></ProductNameScope>;
}
