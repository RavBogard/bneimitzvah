import { MoreRedirect } from "../../../../components/portal/shell/more";
import type { Metadata } from "next";
import { signedInTitle } from "../../../../lib/site/signed-in-title";

export const metadata: Metadata = { title: signedInTitle("Settings") };

/** More is retired: its rows live in Program's Settings and Guides. The old address leads on. */
export default function MorePage() { return <MoreRedirect />; }
