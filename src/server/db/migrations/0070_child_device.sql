CREATE TABLE "child_device" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" text NOT NULL,
	"student_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"code_id" uuid NOT NULL,
	"issuer_membership_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"session_id" text,
	"previous_token_hash" text,
	"previous_session_id" text,
	"previous_valid_until" timestamp with time zone,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "child_device_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "child_device_token_key" UNIQUE("tenant_id","token_hash"),
	CONSTRAINT "child_device_token_shape" CHECK ("child_device"."token_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "child_device_label_known" CHECK ("child_device"."label" in ('iPhone', 'iPad', 'Android phone', 'Android tablet', 'Mac', 'Windows computer', 'Chromebook', 'Linux computer', 'Device')),
	CONSTRAINT "child_device_session_shape" CHECK ("child_device"."session_id" is null or "child_device"."session_id" ~ '^[A-Za-z0-9]{32}$'),
	CONSTRAINT "child_device_previous_shape" CHECK (("child_device"."previous_token_hash" is null and "child_device"."previous_session_id" is null and "child_device"."previous_valid_until" is null)
    or ("child_device"."previous_token_hash" ~ '^[a-f0-9]{64}$' and "child_device"."previous_valid_until" is not null and ("child_device"."previous_session_id" is null or "child_device"."previous_session_id" ~ '^[A-Za-z0-9]{32}$')))
);
--> statement-breakpoint
CREATE TABLE "child_device_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" text NOT NULL,
	"student_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"issuer_membership_id" uuid NOT NULL,
	"issuer_role" "portal_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"redeemed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "child_device_code_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "child_device_code_hash_key" UNIQUE("tenant_id","code_hash"),
	CONSTRAINT "child_device_code_hash_shape" CHECK ("child_device_code"."code_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "child_device_code_issuer_role" CHECK ("child_device_code"."issuer_role" in ('admin', 'parent', 'tutor')),
	CONSTRAINT "child_device_code_lifetime" CHECK ("child_device_code"."expires_at" > "child_device_code"."created_at" and "child_device_code"."expires_at" <= "child_device_code"."created_at" + interval '15 minutes'),
	CONSTRAINT "child_device_code_one_end" CHECK ("child_device_code"."redeemed_at" is null or "child_device_code"."revoked_at" is null)
);
--> statement-breakpoint
ALTER TABLE "audit_event" DROP CONSTRAINT "audit_action_known";--> statement-breakpoint
ALTER TABLE "child_device" ADD CONSTRAINT "child_device_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device" ADD CONSTRAINT "child_device_student_fk" FOREIGN KEY ("tenant_id","student_id") REFERENCES "public"."student"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device" ADD CONSTRAINT "child_device_membership_fk" FOREIGN KEY ("tenant_id","membership_id") REFERENCES "public"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device" ADD CONSTRAINT "child_device_issuer_fk" FOREIGN KEY ("tenant_id","issuer_membership_id") REFERENCES "public"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device" ADD CONSTRAINT "child_device_code_fk" FOREIGN KEY ("tenant_id","code_id") REFERENCES "public"."child_device_code"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device_code" ADD CONSTRAINT "child_device_code_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device_code" ADD CONSTRAINT "child_device_code_student_fk" FOREIGN KEY ("tenant_id","student_id") REFERENCES "public"."student"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "child_device_code" ADD CONSTRAINT "child_device_code_issuer_fk" FOREIGN KEY ("tenant_id","issuer_membership_id") REFERENCES "public"."membership"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "child_device_code_once_key" ON "child_device" USING btree ("tenant_id","code_id");--> statement-breakpoint
CREATE UNIQUE INDEX "child_device_previous_token_key" ON "child_device" USING btree ("tenant_id","previous_token_hash") WHERE "child_device"."previous_token_hash" is not null;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_action_known" CHECK ("audit_event"."action" in ('student.create','student.update','student.import','grant.issue','grant.revoke','guardian.link','guardian.revoke','guardian.practice-set','tutor.cantor-set','tutor.assign','tutor.revoke','invite.issue','invite.accept','invite.revoke','invite.delivery-sent','invite.delivery-failed','context.enter','context.exit','reading.set','identity.link','identity.revoke','draft.append','note.append','service-plan.set','progress.self-check.set','progress.assessment.set','lesson-log.create','lesson-log.edit','lesson-log.delete','recording.create','recording.submit','recording.delete-request','source-assignment.set','honors.set','honoree.issue','honoree.revoke','honoree.reissue','study-voice.set','study-guide.set','study-guide.publish','study-guide.import','study-guide-student.set','study-theme.read','tenant-settings.set','notification-preference.set','notification.unsubscribe','mcp-connection.revoke','source-identity.revoke','account-request.approve','account-request.decline','member.revoke','approver.designate','approver.revoke','service-part.finish','ceremony-done.set','ceremony-done.reverse','invite.copy','learner.claim','learner.unclaim','weekly-guide.correct','weekly-guide.clear','device.issue','device.redeem','device.resume-refused','device.remove'));--> statement-breakpoint
-- A child's device sign-in (Daniel 2026-12-20; docs/superpowers/specs/2026-12-20-child-device-sign-in-design.md). Two tenant tables, forced
-- under the tenant_isolation policy, nothing to PUBLIC, column grants to the runtime only; no existing row changes. Reversible by dropping the
-- two tables, the four cascade triggers on student, student_identity, membership and role_grant, and the functions below: see
-- scripts/sql/0070_child_device_down.sql (dropping the two tables alone would break disabling a student or revoking an identity).
ALTER TABLE child_device_code ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE child_device_code FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE child_device ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE child_device FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON child_device_code, child_device FROM PUBLIC, portal_runtime;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON child_device_code TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE POLICY tenant_isolation ON child_device TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
-- A code is inserted, then redeemed or revoked once; nothing else about it changes and it is never deleted.
GRANT SELECT (id, tenant_id, student_id, code_hash, issuer_membership_id, issuer_role, created_at, expires_at, redeemed_at, revoked_at) ON child_device_code TO portal_runtime;
--> statement-breakpoint
GRANT INSERT (tenant_id, student_id, code_hash, issuer_membership_id, issuer_role, expires_at) ON child_device_code TO portal_runtime;
--> statement-breakpoint
GRANT UPDATE (redeemed_at, revoked_at) ON child_device_code TO portal_runtime;
--> statement-breakpoint
-- A device is inserted by a redemption; a resume rotates its token and session and marks it used; removing it sets revoked_at. Never deleted.
-- The previous token, session and grace end are written only by the guard below when the token rotates, so the runtime reads them but never sets them.
GRANT SELECT (id, tenant_id, student_id, membership_id, code_id, issuer_membership_id, token_hash, session_id, previous_token_hash, previous_session_id, previous_valid_until, label, created_at, last_used_at, revoked_at) ON child_device TO portal_runtime;
--> statement-breakpoint
GRANT INSERT (tenant_id, student_id, membership_id, code_id, issuer_membership_id, token_hash, session_id, label) ON child_device TO portal_runtime;
--> statement-breakpoint
GRANT UPDATE (token_hash, session_id, last_used_at, revoked_at) ON child_device TO portal_runtime;
--> statement-breakpoint
-- A code is issued only for an enabled child student, by a live membership under a live grant of the role it names: an admin, a parent with
-- a live guardian link to that student, or a tutor with a live tutor link to that student. The database sets when it was made and when it
-- expires (15 minutes). Afterwards only one ending is ever written, once: redeemed (before it expires) or revoked.
CREATE FUNCTION portal_child_device_code_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.id, NEW.tenant_id, NEW.student_id, NEW.code_hash, NEW.issuer_membership_id, NEW.issuer_role, NEW.created_at, NEW.expires_at)
      IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.student_id, OLD.code_hash, OLD.issuer_membership_id, OLD.issuer_role, OLD.created_at, OLD.expires_at) THEN
      RAISE EXCEPTION 'A device code never changes' USING ERRCODE = '23514';
    END IF;
    IF (OLD.redeemed_at IS NOT NULL OR OLD.revoked_at IS NOT NULL) AND (NEW.redeemed_at, NEW.revoked_at) IS DISTINCT FROM (OLD.redeemed_at, OLD.revoked_at) THEN
      RAISE EXCEPTION 'A used or revoked device code never changes' USING ERRCODE = '23514';
    END IF;
    IF NEW.redeemed_at IS NOT NULL AND OLD.expires_at <= now() THEN
      RAISE EXCEPTION 'An expired device code is never redeemed' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  NEW.created_at := now();
  NEW.expires_at := now() + interval '15 minutes';
  NEW.redeemed_at := NULL;
  NEW.revoked_at := NULL;
  PERFORM 1 FROM student st WHERE st.tenant_id = NEW.tenant_id AND st.id = NEW.student_id AND st.disabled_at IS NULL AND st.student_kind = 'child';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A device code is only for an enabled child student' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM role_grant g JOIN membership m ON m.tenant_id = g.tenant_id AND m.id = g.membership_id
    WHERE g.tenant_id = NEW.tenant_id AND g.membership_id = NEW.issuer_membership_id AND g.role = NEW.issuer_role AND g.revoked_at IS NULL AND m.disabled_at IS NULL
      AND (g.role = 'admin'
        OR (g.role = 'parent' AND EXISTS (SELECT 1 FROM guardian x WHERE x.tenant_id = g.tenant_id AND x.parent_grant_id = g.id AND x.student_id = NEW.student_id AND x.revoked_at IS NULL))
        OR (g.role = 'tutor' AND EXISTS (SELECT 1 FROM tutor_student x WHERE x.tenant_id = g.tenant_id AND x.tutor_grant_id = g.id AND x.student_id = NEW.student_id AND x.revoked_at IS NULL)));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an admin, the child''s parent or the child''s tutor issues a device code' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER child_device_code_guard BEFORE INSERT OR UPDATE ON child_device_code FOR EACH ROW EXECUTE FUNCTION portal_child_device_code_guard();
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_child_device_code_guard() FROM PUBLIC;
--> statement-breakpoint
-- A device row is made only from a code redeemed for the same student and issuer, for a membership that holds that student's live identity
-- under a live student grant. Its student, membership, code, issuer, label and creation never change, and a removed device never changes again.
-- When a resume rotates the token, the token and session it replaced are kept as the previous ones for 60 seconds (a second tab whose resume
-- raced the first is answered with the current session); at no other time do the previous columns change.
CREATE FUNCTION portal_child_device_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'A removed device never changes' USING ERRCODE = '23514';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.student_id, NEW.membership_id, NEW.code_id, NEW.issuer_membership_id, NEW.label, NEW.created_at)
      IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.student_id, OLD.membership_id, OLD.code_id, OLD.issuer_membership_id, OLD.label, OLD.created_at) THEN
      RAISE EXCEPTION 'A device''s identity never changes' USING ERRCODE = '23514';
    END IF;
    IF NEW.token_hash IS DISTINCT FROM OLD.token_hash THEN
      NEW.previous_token_hash := OLD.token_hash;
      NEW.previous_session_id := OLD.session_id;
      NEW.previous_valid_until := now() + interval '60 seconds';
    ELSE
      NEW.previous_token_hash := OLD.previous_token_hash;
      NEW.previous_session_id := OLD.previous_session_id;
      NEW.previous_valid_until := OLD.previous_valid_until;
    END IF;
    RETURN NEW;
  END IF;
  NEW.created_at := now();
  NEW.last_used_at := now();
  NEW.revoked_at := NULL;
  NEW.previous_token_hash := NULL;
  NEW.previous_session_id := NULL;
  NEW.previous_valid_until := NULL;
  PERFORM 1 FROM child_device_code c WHERE c.tenant_id = NEW.tenant_id AND c.id = NEW.code_id AND c.student_id = NEW.student_id
    AND c.issuer_membership_id = NEW.issuer_membership_id AND c.redeemed_at IS NOT NULL AND c.revoked_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A device is made only from a redeemed code for its student' USING ERRCODE = '23514';
  END IF;
  PERFORM 1 FROM student_identity si
    JOIN role_grant g ON g.tenant_id = si.tenant_id AND g.id = si.role_grant_id
    JOIN membership m ON m.tenant_id = g.tenant_id AND m.id = g.membership_id
    WHERE si.tenant_id = NEW.tenant_id AND si.student_id = NEW.student_id AND si.revoked_at IS NULL AND g.revoked_at IS NULL
      AND g.membership_id = NEW.membership_id AND m.disabled_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A device signs in only as the student''s own live identity' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER child_device_guard BEFORE INSERT OR UPDATE ON child_device FOR EACH ROW EXECUTE FUNCTION portal_child_device_guard();
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_child_device_guard() FROM PUBLIC;
--> statement-breakpoint
-- A device's sessions end with it: removing the device deletes the session it holds and the one it held before, in the same transaction.
-- A resume that replaces the session leaves the replaced one only until the 60-second grace ends (so requests that raced the resume are not
-- refused) and deletes the one replaced before that. Only sessions of the child's own account are touched.
CREATE FUNCTION portal_child_device_session_end() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL THEN
    DELETE FROM "session" s USING membership m
      WHERE s.id IN (OLD.session_id, OLD.previous_session_id, NEW.session_id, NEW.previous_session_id)
        AND m.tenant_id = OLD.tenant_id AND m.id = OLD.membership_id AND s.user_id = m.user_id;
  ELSIF NEW.session_id IS DISTINCT FROM OLD.session_id THEN
    DELETE FROM "session" s USING membership m
      WHERE s.id = OLD.previous_session_id AND s.id IS DISTINCT FROM NEW.session_id AND s.id IS DISTINCT FROM NEW.previous_session_id
        AND m.tenant_id = OLD.tenant_id AND m.id = OLD.membership_id AND s.user_id = m.user_id;
    UPDATE "session" s SET expires_at = least(s.expires_at, NEW.previous_valid_until) FROM membership m
      WHERE s.id = NEW.previous_session_id AND NEW.previous_valid_until IS NOT NULL
        AND m.tenant_id = OLD.tenant_id AND m.id = OLD.membership_id AND s.user_id = m.user_id;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER child_device_session_end AFTER UPDATE OF revoked_at, session_id ON child_device FOR EACH ROW EXECUTE FUNCTION portal_child_device_session_end();
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_child_device_session_end() FROM PUBLIC;
--> statement-breakpoint
-- Disabling the student, revoking the student's identity or its student grant, or disabling the child's membership removes every device that
-- relied on it (and so deletes their sessions), whichever path made the change: the portal, Claude or a maintenance script running as the runtime.
CREATE FUNCTION portal_child_device_cascade() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_TABLE_NAME = 'student' THEN
    UPDATE child_device SET revoked_at = now() WHERE tenant_id = NEW.tenant_id AND student_id = NEW.id AND revoked_at IS NULL;
    UPDATE child_device_code SET revoked_at = now() WHERE tenant_id = NEW.tenant_id AND student_id = NEW.id AND redeemed_at IS NULL AND revoked_at IS NULL;
  ELSIF TG_TABLE_NAME = 'student_identity' THEN
    UPDATE child_device d SET revoked_at = now() FROM role_grant g
      WHERE g.tenant_id = NEW.tenant_id AND g.id = NEW.role_grant_id AND d.tenant_id = NEW.tenant_id AND d.student_id = NEW.student_id
        AND d.membership_id = g.membership_id AND d.revoked_at IS NULL;
  ELSIF TG_TABLE_NAME = 'membership' THEN
    UPDATE child_device SET revoked_at = now() WHERE tenant_id = NEW.tenant_id AND membership_id = NEW.id AND revoked_at IS NULL;
  ELSIF TG_TABLE_NAME = 'role_grant' THEN
    UPDATE child_device SET revoked_at = now() WHERE tenant_id = NEW.tenant_id AND membership_id = NEW.membership_id AND revoked_at IS NULL;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER child_device_student_disabled AFTER UPDATE OF disabled_at ON student FOR EACH ROW
  WHEN (OLD.disabled_at IS NULL AND NEW.disabled_at IS NOT NULL) EXECUTE FUNCTION portal_child_device_cascade();
--> statement-breakpoint
CREATE TRIGGER child_device_identity_revoked AFTER UPDATE OF revoked_at ON student_identity FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) EXECUTE FUNCTION portal_child_device_cascade();
--> statement-breakpoint
CREATE TRIGGER child_device_membership_disabled AFTER UPDATE OF disabled_at ON membership FOR EACH ROW
  WHEN (OLD.disabled_at IS NULL AND NEW.disabled_at IS NOT NULL) EXECUTE FUNCTION portal_child_device_cascade();
--> statement-breakpoint
CREATE TRIGGER child_device_student_grant_revoked AFTER UPDATE OF revoked_at ON role_grant FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL AND NEW.role = 'student') EXECUTE FUNCTION portal_child_device_cascade();
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_child_device_cascade() FROM PUBLIC;
