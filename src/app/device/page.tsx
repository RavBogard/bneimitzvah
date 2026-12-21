import type { Metadata } from "next";
import { DeviceEntry } from "../../components/portal/device/entry";
import { PerRequest } from "../../components/site/per-request";
import { signedInTitle } from "../../lib/site/signed-in-title";

// A child's device signs in here with a one-time code (2026-12-20). The code arrives typed or in the link's fragment, which never reaches
// the server, a log or a referrer; the page itself sends no referrer and is never indexed.
export const metadata: Metadata = { title: signedInTitle("Sign in with a code"), referrer: "no-referrer", robots: { index: false, follow: false, nocache: true } };
export default function DeviceRoute() { return <><PerRequest /><DeviceEntry /></>; }
