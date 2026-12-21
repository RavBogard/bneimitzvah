import { ConnectClaude } from "../../components/portal/connect";
import { PerRequest } from "../../components/site/per-request";
import { signedInTitle } from "../../lib/site/signed-in-title";

export const metadata = { title: signedInTitle("Connect Claude"), referrer: "no-referrer", robots: { index: false, follow: false } };
export default function ConnectPage() { return <><PerRequest /><ConnectClaude /></>; }
