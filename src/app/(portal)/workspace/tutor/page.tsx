import { TutorStudentsWorkspace } from "../../../../components/portal/workspace/tutor-students";
import type { Metadata } from "next";
import { signedInTitle } from "../../../../lib/site/signed-in-title";

export const metadata: Metadata = { title: signedInTitle("Students") };

/** Program's Students for a tutor: the tutor's students and Find a learner, moved here from My Readings. A student's own page, /workspace/tutor/<id>, stays. */
export default function TutorStudentsPage() { return <TutorStudentsWorkspace />; }
