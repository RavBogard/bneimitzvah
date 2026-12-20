import type { Metadata } from "next";
import { CourseHome } from "../../components/learn/home";
import { pageTitle } from "../../lib/site/product-name";
import { publicRobots } from "../../lib/site/indexing";
import { readPublicProductName } from "../../server/public-site/names";
import { shareMetadata } from "../../lib/site/origin";

// Open to anyone and signed out first, like /read; search engines only once PUBLIC_INDEXING is on (Daniel decides when).
export const revalidate = 3600;
export async function generateMetadata(): Promise<Metadata> {
  const siteName = await readPublicProductName();
  const title = pageTitle(siteName, "Learn to chant");
  const description = "Hear the phrases, then chant a verse of this week’s reading.";
  return {
    ...shareMetadata(siteName, title, description), referrer: "no-referrer" as const,
    robots: publicRobots(),
  };
}
export default function LearnPage() { return <CourseHome />; }
