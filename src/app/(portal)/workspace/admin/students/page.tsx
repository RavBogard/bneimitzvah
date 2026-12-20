import { AdminStudentsWorkspace } from "../../../../../components/portal/workspace/admin-students";
import type { Metadata } from "next";
import { signedInTitle } from "../../../../../lib/site/signed-in-title";

export const metadata: Metadata = { title: signedInTitle("Students") };

/** Program's Students for the admin: the roster, then (from My Readings) the admin's own students when also a tutor, and Find a learner. `?tab=students` still opens here. */
export default function AdminStudentsPage() { return <AdminStudentsWorkspace />; }
