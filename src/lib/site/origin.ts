import { selectedCanonicalOrigin } from "../navigation/canonical";

/**
 * Where relative metadata URLs (the share card) resolve: the canonical origin BETTER_AUTH_URL selects in production,
 * never an alias such as the vercel.app host. Outside production none is selected and Next's own default applies.
 */
export function publicMetadataBase(env: Readonly<Record<string, string | undefined>> = process.env): URL | undefined {
  const origin = selectedCanonicalOrigin(env);
  return origin ? new URL(origin) : undefined;
}

/** Only fixed public copy belongs in a preview. Next provides each route's own images. */
export function shareMetadata(siteName: string, title: string, description: string, homeCard = false) {
  // / and /about share the public home image. Keep file-based images out of the root layout and private routes.
  const card = homeCard ? { images: [{ url: "/home/opengraph-image", width: 1200, height: 630, alt: siteName }] } : {};
  return {
    title, description, metadataBase: publicMetadataBase(),
    openGraph: { ...card, siteName, title, description, type: "website" as const },
    twitter: { ...card, card: "summary_large_image" as const, title, description },
  };
}
