CREATE TABLE "weekly_guide_correction" (
	"tenant_id" text NOT NULL,
	"reading_key" text NOT NULL,
	"guide" jsonb NOT NULL,
	"saved_by" uuid NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_guide_correction_key" PRIMARY KEY("tenant_id","reading_key"),
	CONSTRAINT "weekly_guide_correction_reading_key" CHECK (octet_length("weekly_guide_correction"."reading_key") <= 80 and "weekly_guide_correction"."reading_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "weekly_guide_correction_guide" CHECK (jsonb_typeof("weekly_guide_correction"."guide") = 'object' and octet_length("weekly_guide_correction"."guide"::text) <= 262144),
	CONSTRAINT "weekly_guide_correction_instant" CHECK (isfinite("weekly_guide_correction"."saved_at"))
);
--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_action_known";--> statement-breakpoint
ALTER TABLE "weekly_guide_correction" ADD CONSTRAINT "weekly_guide_correction_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_guide_correction" ADD CONSTRAINT "weekly_guide_correction_saver_fk" FOREIGN KEY ("tenant_id","saved_by") REFERENCES "public"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_action_known" CHECK ("audit_event"."action" in ('student.create','student.update','student.import','grant.issue','grant.revoke','guardian.link','guardian.revoke','guardian.practice-set','tutor.cantor-set','tutor.assign','tutor.revoke','invite.issue','invite.accept','invite.revoke','invite.delivery-sent','invite.delivery-failed','context.enter','context.exit','reading.set','identity.link','identity.revoke','draft.append','note.append','service-plan.set','progress.self-check.set','progress.assessment.set','lesson-log.create','lesson-log.edit','lesson-log.delete','recording.create','recording.submit','recording.delete-request','source-assignment.set','honors.set','honoree.issue','honoree.revoke','honoree.reissue','study-voice.set','study-guide.set','study-guide.publish','study-guide.import','study-guide-student.set','study-theme.read','tenant-settings.set','notification-preference.set','notification.unsubscribe','mcp-connection.revoke','source-identity.revoke','account-request.approve','account-request.decline','member.revoke','approver.designate','approver.revoke','service-part.finish','ceremony-done.set','ceremony-done.reverse','invite.copy','learner.claim','learner.unclaim','weekly-guide.correct','weekly-guide.clear'));--> statement-breakpoint
-- A correction of one weekly portion's guide (Daniel 2026-12-19: "a Claude tool to correct a weekly guide's notes and sources"). Written only
-- by the admin MCP tools; read by the public weekly guide route, which serves the guide alone. Forced under the tenant_isolation policy.
-- The runtime may SELECT every column except saved_by (a membership id, written but never read back), INSERT, UPDATE the guide and its
-- saver and instant, and DELETE (clearing a correction serves the repository file again).
ALTER TABLE weekly_guide_correction ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE weekly_guide_correction FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON weekly_guide_correction FROM PUBLIC, portal_runtime;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON weekly_guide_correction TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
GRANT INSERT, DELETE ON weekly_guide_correction TO portal_runtime;
--> statement-breakpoint
GRANT SELECT (tenant_id, reading_key, guide, saved_at) ON weekly_guide_correction TO portal_runtime;
--> statement-breakpoint
GRANT UPDATE (guide, saved_by, saved_at) ON weekly_guide_correction TO portal_runtime;
--> statement-breakpoint
-- Saved only under a live admin grant of a live membership of the same congregation, stamped when it is saved; the congregation and the
-- portion of a row never change.
CREATE FUNCTION portal_weekly_guide_correction_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.reading_key) IS DISTINCT FROM (OLD.tenant_id, OLD.reading_key) THEN
    RAISE EXCEPTION 'A correction''s congregation and portion never change' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM role_grant g JOIN membership m ON m.tenant_id = g.tenant_id AND m.id = g.membership_id
    WHERE g.tenant_id = NEW.tenant_id AND g.membership_id = NEW.saved_by AND g.role = 'admin' AND g.revoked_at IS NULL AND m.disabled_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the rabbi or an administrator, under a live admin grant, corrects a weekly guide' USING ERRCODE = '23514';
  END IF;
  NEW.saved_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER weekly_guide_correction_guard BEFORE INSERT OR UPDATE ON weekly_guide_correction FOR EACH ROW EXECUTE FUNCTION portal_weekly_guide_correction_guard();
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_weekly_guide_correction_guard() FROM PUBLIC;
