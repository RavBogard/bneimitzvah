// The front door at a second address (Daniel 2026-11-25): on the torah host / opens the week in Study, and an alias arrival at / is sent here when torah is canonical.
import type { Metadata } from "next";
import Home, { generateMetadata as entryMetadata } from "../page";
import { canonicalTorahIndexing, NOINDEX_META, publicRobots } from "../../lib/site/indexing";

export default Home;
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const query = await searchParams;
  const metadata = await entryMetadata({ searchParams: Promise.resolve(query) });
  return { ...metadata, robots: canonicalTorahIndexing() && Object.keys(query).length === 0 ? publicRobots() : NOINDEX_META };
}
