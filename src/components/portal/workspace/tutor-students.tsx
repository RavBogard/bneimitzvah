"use client";

import { PageHeader } from "../../ui";
import { RedirectTo } from "../shell/redirect-to";
import { AccountRequestsLine } from "./accounts/workspace";
import { RequireRole, useWorkspace } from "./provider";
import { StaffStudentSections } from "./staff-students";
import { ADMIN_STUDENTS_HREF } from "../../site/places";

/**
 * Program's Students for a tutor (2026-12-19): waiting link requests for a tutor who approves them, the tutor's students and Find a learner.
 * An admin who is not a tutor is taken to the admin's Students; anyone else sees "Role unavailable", as on every role's page.
 */
export function TutorStudentsWorkspace() {
  const { summary } = useWorkspace();
  if (!summary.roles.includes("tutor") && summary.roles.includes("admin")) return <RedirectTo href={ADMIN_STUDENTS_HREF} />;
  return <RequireRole role="tutor">
    <section className="role-workspace" data-testid="tutor-students">
      <PageHeader title="Students" />
      {summary.approver && !summary.roles.includes("admin") && <AccountRequestsLine mode="tutor" />}
      <StaffStudentSections />
    </section>
  </RequireRole>;
}
