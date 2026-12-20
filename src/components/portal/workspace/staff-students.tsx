"use client";

import { useState } from "react";
import { YourStudents } from "../mine/your-students";
import { FindALearner } from "../mine/find-a-learner";
import { useWorkspace } from "./provider";

/**
 * The tutor's students and Find a learner (the same components My Readings carried until 2026-12-19): Your students for a tutor, then Find a
 * learner for a tutor or an admin. A claim or removal in Find a learner refreshes Your students (tutor walk 2026-10-28, finding 6).
 */
export function StaffStudentSections() {
  const { summary } = useWorkspace(), [round, setRound] = useState(0);
  const tutor = summary.roles.includes("tutor"), admin = summary.roles.includes("admin");
  return <>
    {tutor && <YourStudents round={round} />}
    {(tutor || admin) && <FindALearner roles={summary.roles} onChange={() => setRound(value => value + 1)} />}
  </>;
}
