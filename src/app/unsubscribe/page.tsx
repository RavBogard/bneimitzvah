import { UnsubscribePage } from "../../components/portal/unsubscribe";
import { PerRequest } from "../../components/site/per-request";
import { signedInTitle } from "../../lib/site/signed-in-title";

// The capability travels only in the fragment; the page itself is static and keeps no referrer.
export const metadata = { title: signedInTitle("Unsubscribe"), referrer: "no-referrer" as const, robots: { index: false, follow: false } };
export default function Unsubscribe() { return <><PerRequest /><UnsubscribePage /></>; }
