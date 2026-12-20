import type { Metadata } from "next";
import { resolveIdentity } from "../lib/site/identity";
import { PortalEntry } from "../components/portal/entry";
import { publicSignInBoundary, type EntryQuery } from "../components/portal/sign-in-boundary";
import { shareMetadata } from "../lib/site/origin";
import { canonicalTorahIndexing, publicRobots } from "../lib/site/indexing";

type Props = { searchParams: Promise<EntryQuery> };
const homeDescription = (name: string) => `Study the weekly Torah portion, explore commentary, and learn to chant with ${name}.`;
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const identity = resolveIdentity(), query = await searchParams;
  // The home is indexed at / on canonical CRC Torah, without a query (2026-12-20: /home before); elsewhere the layout's noindex stands.
  const indexed = canonicalTorahIndexing() && Object.keys(query).length === 0;
  return { ...shareMetadata(identity.productName, identity.productName, homeDescription(identity.name), true),
    referrer: publicSignInBoundary(query, "home").referrer, ...indexed ? { robots: publicRobots() } : {} };
}
export default async function Home({ searchParams }: Props) {
  const boundary = publicSignInBoundary(await searchParams, "home");
  return <PortalEntry inlineGoogle={boundary.inlineGoogle} frontDoor />;
}
