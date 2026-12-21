-- Every function in public searches pg_catalog, then public, then the caller's temporary schema last (Daniel 2026-12-21, plan area B).
-- Without a pinned path, or with one that does not name pg_temp, PostgreSQL searches temporary tables first, so a temporary table named
-- like one a function reads could stand in for it: portal_practice_reader_sees (behind the tutor policies on student_learning,
-- student_learning_legacy and course_progress) could then answer yes for a student the tutor is not assigned to. Each function is named
-- with its argument types, so a function added later is never changed unseen; the catalogue test fails on any function without this path.
ALTER FUNCTION public.clear_service_plan_lesson_completion() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_account_final_state() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_ceremony_done_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_child_device_cascade() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_child_device_code_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_child_device_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_child_device_session_end() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_curated_discussion_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_curated_source_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_first_version() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_assignment_epoch() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_catalog_withdraw() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_epoch_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_group_epoch() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_link_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_link_insert_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_material_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_notices_valid(jsonb) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_student_epoch() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honoree_verse_epoch() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_compact(jsonb) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_context_valid(jsonb,text,uuid,uuid) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_form_valid(jsonb) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_keys(jsonb,text[]) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_mappings_valid(jsonb,jsonb) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_person(jsonb,text) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_honors_text(jsonb,integer,boolean) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_immutable_audit() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_immutable_columns() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_immutable_course_text() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_immutable_service_catalog() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_lesson_log_version() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_mcp_set_once() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_portion_outline(text[]) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_portion_summary_credit(text) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_portion_summary_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_practice_anniversary_due(date,timestamp with time zone) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_practice_ceremony_change() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_practice_reader_sees(text,uuid) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_preserve_ceremony_setlist() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_progress_version() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_recording_ceremony_change() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_scheduled_job_run_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_self_check_marked() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_service_lifecycle_revision() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_settings_text(text,integer,boolean) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_source_citations_valid(jsonb) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_source_identity_revoke_once() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_source_plain(text,integer) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_student_recording_transition() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_study_guide_body_valid(jsonb,boolean) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_study_guide_copy() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_study_markdown(text,integer) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_tenant_settings_valid(jsonb) SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_tutor_after_ceremony() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.portal_weekly_guide_correction_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.reference_review_batch_immutable() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
ALTER FUNCTION public.reference_review_decision_guard() SET search_path = pg_catalog, public, pg_temp;--> statement-breakpoint
-- A device child now stays signed in after the ceremony (Daniel 2026-12-21), so no end date bounds a device any more. More changes end one at
-- once, whichever path makes them: the student record changing from a child to an adult (an adult signs in with an address of their own);
-- the parent who set the device up losing that authority (the guardian link to the child revoked or deleted, the parent grant revoked, or
-- the parent's membership disabled); and the tutor who set it up losing it (that tutor's assignment to the child revoked or deleted, as on
-- unassign or hand-over, the tutor grant revoked, or the tutor's membership disabled), since someone no longer the child's parent or tutor
-- may still hold the device. Marking the ceremony done ends every tutor assignment of the child, but the ceremony no longer ends sign-in, so
-- an assignment ended while the child's ceremony is done ends no device: the tutor_student triggers are deferred to commit, when the
-- ceremony-done row written in the same transaction (after the assignments end, as 0049's policy requires) is there to see. Devices an
-- admin set up stay; the child's parents and the admins see and can remove every device.
CREATE FUNCTION portal_child_device_issuer_cascade() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  link record;
BEGIN
  IF TG_TABLE_NAME = 'student' THEN
    UPDATE child_device SET revoked_at = now() WHERE tenant_id = NEW.tenant_id AND student_id = NEW.id AND revoked_at IS NULL;
    UPDATE child_device_code SET revoked_at = now() WHERE tenant_id = NEW.tenant_id AND student_id = NEW.id AND redeemed_at IS NULL AND revoked_at IS NULL;
  ELSIF TG_TABLE_NAME = 'guardian' THEN
    IF TG_OP = 'DELETE' THEN link := OLD; ELSE link := NEW; END IF;
    UPDATE child_device d SET revoked_at = now() FROM role_grant g, child_device_code c
      WHERE g.tenant_id = link.tenant_id AND g.id = link.parent_grant_id
        AND d.tenant_id = link.tenant_id AND d.student_id = link.student_id AND d.issuer_membership_id = g.membership_id AND d.revoked_at IS NULL
        AND c.tenant_id = d.tenant_id AND c.id = d.code_id AND c.issuer_role = 'parent';
  ELSIF TG_TABLE_NAME = 'tutor_student' THEN
    IF TG_OP = 'DELETE' THEN link := OLD; ELSE link := NEW; END IF;
    UPDATE child_device d SET revoked_at = now() FROM role_grant g, child_device_code c
      WHERE g.tenant_id = link.tenant_id AND g.id = link.tutor_grant_id
        AND d.tenant_id = link.tenant_id AND d.student_id = link.student_id AND d.issuer_membership_id = g.membership_id AND d.revoked_at IS NULL
        AND c.tenant_id = d.tenant_id AND c.id = d.code_id AND c.issuer_role = 'tutor'
        AND NOT EXISTS (SELECT 1 FROM student_ceremony_done x WHERE x.tenant_id = link.tenant_id AND x.student_id = link.student_id AND x.reversed_at IS NULL);
  ELSIF TG_TABLE_NAME = 'role_grant' THEN
    UPDATE child_device d SET revoked_at = now() FROM child_device_code c
      WHERE d.tenant_id = NEW.tenant_id AND d.issuer_membership_id = NEW.membership_id AND d.revoked_at IS NULL
        AND c.tenant_id = d.tenant_id AND c.id = d.code_id AND c.issuer_role = NEW.role;
  ELSIF TG_TABLE_NAME = 'membership' THEN
    UPDATE child_device d SET revoked_at = now() FROM child_device_code c
      WHERE d.tenant_id = NEW.tenant_id AND d.issuer_membership_id = NEW.id AND d.revoked_at IS NULL
        AND c.tenant_id = d.tenant_id AND c.id = d.code_id AND c.issuer_role IN ('parent', 'tutor');
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_child_device_issuer_cascade() FROM PUBLIC;--> statement-breakpoint
CREATE TRIGGER child_device_student_adult AFTER UPDATE OF student_kind ON student FOR EACH ROW
  WHEN (OLD.student_kind = 'child' AND NEW.student_kind <> 'child') EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
CREATE TRIGGER child_device_guardian_revoked AFTER UPDATE OF revoked_at ON guardian FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
CREATE TRIGGER child_device_guardian_deleted AFTER DELETE ON guardian FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL) EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
CREATE CONSTRAINT TRIGGER child_device_tutor_link_revoked AFTER UPDATE OF revoked_at ON tutor_student DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
CREATE CONSTRAINT TRIGGER child_device_tutor_link_deleted AFTER DELETE ON tutor_student DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL) EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
CREATE TRIGGER child_device_issuer_grant_revoked AFTER UPDATE OF revoked_at ON role_grant FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL AND NEW.role IN ('parent', 'tutor')) EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
CREATE TRIGGER child_device_issuer_disabled AFTER UPDATE OF disabled_at ON membership FOR EACH ROW
  WHEN (OLD.disabled_at IS NULL AND NEW.disabled_at IS NOT NULL) EXECUTE FUNCTION portal_child_device_issuer_cascade();--> statement-breakpoint
-- The runtime needs no temporary tables and no new schemas or objects, and has them only through PUBLIC's defaults: take those away. The
-- database owner keeps its own rights as owner. On PostgreSQL 15 and later PUBLIC already lacks CREATE on schema public; revoking again is
-- harmless and covers a database first made on an older version.
DO $$ BEGIN
  EXECUTE format('REVOKE CREATE, TEMPORARY ON DATABASE %I FROM PUBLIC, portal_runtime', current_database());
END $$;--> statement-breakpoint
REVOKE CREATE ON SCHEMA public FROM PUBLIC, portal_runtime;
