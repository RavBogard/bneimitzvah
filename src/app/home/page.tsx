// The home at a second address: since 2026-12-20 the home is at / on every host, and /home keeps working for old links. It is not indexed.
import type { Metadata } from "next";
import Home, { generateMetadata as entryMetadata } from "../page";
import { NOINDEX_META } from "../../lib/site/indexing";

export default Home;
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const metadata = await entryMetadata({ searchParams });
  return { ...metadata, robots: NOINDEX_META };
}
