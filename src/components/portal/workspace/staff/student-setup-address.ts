import { ADMIN_STUDENTS_HREF } from "../../../site/places";

export const STUDENT_SETUP_ID = "student-setup";
/** The admin student page's Setup part (signed-in homes; the old #student-setup anchor still lands there). */
export const setupWorkspaceHref = (studentId: string) => `/workspace/admin/students/${encodeURIComponent(studentId)}/reading?part=setup`;
export const setupDetailsHref = (studentId: string) => `${ADMIN_STUDENTS_HREF}?edit=${encodeURIComponent(studentId)}&from=setup`;
export const setupInviteHref = (studentId: string, role: "parent" | "student") =>
  `/workspace/admin/invitations?${new URLSearchParams({ student: studentId, role, from: "setup" })}`;
