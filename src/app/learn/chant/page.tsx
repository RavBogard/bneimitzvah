import type { Metadata } from "next";
import { ChantCourseScreen } from "../../../components/learn/chant-course";
import { pageTitle } from "../../../lib/site/product-name";
import { NOINDEX_META } from "../../../lib/site/indexing";
import { readPublicProductName } from "../../../server/public-site/names";
import { publicMetadataBase } from "../../../lib/site/origin";

type Props = { searchParams: Promise<{ lesson?: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const productName = await readPublicProductName();
  return { title: pageTitle(productName, "Learn to chant Torah"), metadataBase: publicMetadataBase(), referrer: "no-referrer", robots: NOINDEX_META };
}

export default async function ChantPage({ searchParams }: Props) {
  const { lesson } = await searchParams;
  return <ChantCourseScreen requested={typeof lesson === "string" ? lesson : null} />;
}
