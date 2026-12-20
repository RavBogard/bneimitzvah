import type { Metadata } from "next";
import { resolveIdentity } from "../lib/site/identity";
import { PortalEntry } from "../components/portal/entry";
import { publicSignInBoundary, type EntryQuery } from "../components/portal/sign-in-boundary";
import { publicMetadataBase } from "../lib/site/origin";

type Props = { searchParams: Promise<EntryQuery> };
const homeDescription = (name: string) => `Lein, learn to lein, and study the weekly Torah and haftarah at ${name}`;
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const identity = resolveIdentity();
  return { title: identity.productName, description: homeDescription(identity.name), metadataBase: publicMetadataBase(), openGraph: { title: identity.productName, description: homeDescription(identity.name), type: "website" }, twitter: { card: "summary_large_image" }, referrer: publicSignInBoundary(await searchParams, "home").referrer };
}
export default async function Home({ searchParams }: Props) {
  const boundary = publicSignInBoundary(await searchParams, "home");
  return <PortalEntry inlineGoogle={boundary.inlineGoogle} frontDoor />;
}
