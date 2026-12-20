import { AdminWorkspace } from "../../../../components/portal/workspace/roster";
import type { Metadata } from "next";
import { signedInTitle } from "../../../../lib/site/signed-in-title";

export const metadata: Metadata = { title: signedInTitle("Needs you") };

/** Program's first page for the admin: Needs you (it was the admin's "This week", at /workspace/admin/students). */
export default function NeedsYouPage() { return <AdminWorkspace view="needs-you" />; }
