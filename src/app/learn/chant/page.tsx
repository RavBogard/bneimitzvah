import type { Metadata } from "next";
import { Suspense } from "react";
import { ChantCourseScreen } from "../../../components/learn/chant-course";
import { pageTitle } from "../../../lib/site/product-name";
import { NOINDEX_META } from "../../../lib/site/indexing";
import { readPublicProductName } from "../../../server/public-site/names";
import { publicMetadataBase } from "../../../lib/site/origin";

export async function generateMetadata(): Promise<Metadata> {
  const productName = await readPublicProductName();
  return { title: pageTitle(productName, "Learn to chant Torah"), metadataBase: publicMetadataBase(), referrer: "no-referrer", robots: NOINDEX_META };
}

export default function ChantPage() { return <Suspense fallback={<p role="status">Loading Learn…</p>}><ChantCourseScreen /></Suspense>; }
