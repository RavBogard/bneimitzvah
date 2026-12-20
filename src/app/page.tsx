import type { Metadata } from "next";
import { resolveIdentity } from "../lib/site/identity";
import { PortalEntry } from "../components/portal/entry";
import { publicSignInBoundary, type EntryQuery } from "../components/portal/sign-in-boundary";
import { shareMetadata } from "../lib/site/origin";

type Props = { searchParams: Promise<EntryQuery> };
const homeDescription = (name: string) => `Study the weekly Torah portion, explore commentary, and learn to chant with ${name}.`;
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const identity = resolveIdentity();
  return { ...shareMetadata(identity.productName, identity.productName, homeDescription(identity.name), true),
    referrer: publicSignInBoundary(await searchParams, "home").referrer };
}
export default async function Home({ searchParams }: Props) {
  const boundary = publicSignInBoundary(await searchParams, "home");
  return <PortalEntry inlineGoogle={boundary.inlineGoogle} frontDoor />;
}
