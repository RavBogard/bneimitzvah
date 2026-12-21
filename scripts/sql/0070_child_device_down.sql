-- Undo migration 0070 (a child's device sign-in) by hand, as the database owner, in one transaction:
--   psql "$OWNER_URL" --single-transaction -v ON_ERROR_STOP=1 -f scripts/sql/0070_child_device_down.sql
-- Dropping the two tables alone is not enough: 0070 also adds four triggers on student, student_identity, membership and role_grant whose
-- function updates child_device, so those go first. Every device session ends with its rows (the child accounts themselves stay, unused).
-- The wider audit-action check stays when any device.* audit row exists, so no audit history is ever rewritten.
-- Migration 0072 added seven more triggers (a child record made adult, and the ending of the parent or tutor who set a device up) whose
-- function also updates child_device; they go first when 0072 is applied.
DROP TRIGGER IF EXISTS child_device_student_adult ON student;
DROP TRIGGER IF EXISTS child_device_guardian_revoked ON guardian;
DROP TRIGGER IF EXISTS child_device_guardian_deleted ON guardian;
DROP TRIGGER IF EXISTS child_device_tutor_link_revoked ON tutor_student;
DROP TRIGGER IF EXISTS child_device_tutor_link_deleted ON tutor_student;
DROP TRIGGER IF EXISTS child_device_issuer_grant_revoked ON role_grant;
DROP TRIGGER IF EXISTS child_device_issuer_disabled ON membership;
DROP FUNCTION IF EXISTS portal_child_device_issuer_cascade();
DROP TRIGGER IF EXISTS child_device_student_disabled ON student;
DROP TRIGGER IF EXISTS child_device_identity_revoked ON student_identity;
DROP TRIGGER IF EXISTS child_device_membership_disabled ON membership;
DROP TRIGGER IF EXISTS child_device_student_grant_revoked ON role_grant;
DROP FUNCTION IF EXISTS portal_child_device_cascade();
-- By the child accounts' own address shape (the one src/server/auth/device-address.ts makes), not through the forced-RLS tables, which an
-- owner without BYPASSRLS would see as empty.
DELETE FROM "session" WHERE user_id IN (SELECT id FROM "user" WHERE email ~ '^child-[a-f0-9]{32}@device\.invalid$');
DROP TABLE IF EXISTS child_device;
DROP TABLE IF EXISTS child_device_code;
DROP FUNCTION IF EXISTS portal_child_device_session_end();
DROP FUNCTION IF EXISTS portal_child_device_guard();
DROP FUNCTION IF EXISTS portal_child_device_code_guard();
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM audit_event WHERE action LIKE 'device.%') THEN
    ALTER TABLE audit_event DROP CONSTRAINT audit_action_known;
    ALTER TABLE audit_event ADD CONSTRAINT audit_action_known CHECK (action in ('student.create','student.update','student.import','grant.issue','grant.revoke','guardian.link','guardian.revoke','guardian.practice-set','tutor.cantor-set','tutor.assign','tutor.revoke','invite.issue','invite.accept','invite.revoke','invite.delivery-sent','invite.delivery-failed','context.enter','context.exit','reading.set','identity.link','identity.revoke','draft.append','note.append','service-plan.set','progress.self-check.set','progress.assessment.set','lesson-log.create','lesson-log.edit','lesson-log.delete','recording.create','recording.submit','recording.delete-request','source-assignment.set','honors.set','honoree.issue','honoree.revoke','honoree.reissue','study-voice.set','study-guide.set','study-guide.publish','study-guide.import','study-guide-student.set','study-theme.read','tenant-settings.set','notification-preference.set','notification.unsubscribe','mcp-connection.revoke','source-identity.revoke','account-request.approve','account-request.decline','member.revoke','approver.designate','approver.revoke','service-part.finish','ceremony-done.set','ceremony-done.reverse','invite.copy','learner.claim','learner.unclaim','weekly-guide.correct','weekly-guide.clear'));
  END IF;
END $$;
-- Forget that 0070 was applied, so a later deploy applies it again (drizzle records each migration by its journal time).
DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1797788348223;
