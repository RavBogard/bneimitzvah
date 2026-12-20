"use client";

import { RequireRole } from "./provider";
import { AdminWorkspace } from "./roster";
import { StaffStudentSections } from "./staff-students";

/** Program's Students for the admin: the roster, then the admin's own students (when also a tutor) and Find a learner. */
export function AdminStudentsWorkspace() {
  return <>
    <AdminWorkspace view="students" />
    <RequireRole role="admin"><section className="role-workspace" aria-label="Learners" data-testid="admin-learners"><StaffStudentSections /></section></RequireRole>
  </>;
}
