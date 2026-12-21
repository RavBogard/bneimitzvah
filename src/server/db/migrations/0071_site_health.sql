CREATE TABLE "scheduled_job_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" text NOT NULL,
	"job" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	CONSTRAINT "scheduled_job_run_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "scheduled_job_run_job" CHECK ("scheduled_job_run"."job" in ('service-ecosystem-drain', 'notifications-run', 'practice-calendar-sweep')),
	CONSTRAINT "scheduled_job_run_end" CHECK (("scheduled_job_run"."finished_at" is null) = ("scheduled_job_run"."ok" is null))
);
--> statement-breakpoint
CREATE TABLE "site_failure" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text NOT NULL,
	"route" text NOT NULL,
	"error_class" text NOT NULL,
	"code" text,
	"status" smallint,
	"request_id" uuid,
	CONSTRAINT "site_failure_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "site_failure_source" CHECK ("site_failure"."source" in ('server', 'browser', 'job')),
	CONSTRAINT "site_failure_route" CHECK (octet_length("site_failure"."route") <= 200 and ("site_failure"."route" ~ '^(/[a-z0-9:._\[\]-]{0,64}){1,12}(/\.\.\.)?$' or "site_failure"."route" in ('[no-request]', '[unreadable]'))),
	CONSTRAINT "site_failure_class" CHECK ("site_failure"."error_class" ~ '^[A-Za-z_$][A-Za-z0-9_$ ]{0,63}$'),
	CONSTRAINT "site_failure_code" CHECK ("site_failure"."code" is null or "site_failure"."code" ~ '^[0-9A-Z]{5}$'),
	CONSTRAINT "site_failure_status" CHECK ("site_failure"."status" is null or "site_failure"."status" between 100 and 599)
);
--> statement-breakpoint
ALTER TABLE "scheduled_job_run" ADD CONSTRAINT "scheduled_job_run_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_failure" ADD CONSTRAINT "site_failure_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduled_job_run_recent" ON "scheduled_job_run" USING btree ("tenant_id","job","started_at");--> statement-breakpoint
CREATE INDEX "site_failure_recent" ON "site_failure" USING btree ("tenant_id","occurred_at");--> statement-breakpoint
-- Site health (Daniel 2026-12-21: failures are recorded and shown to the admin; nothing is sent). Two tenant tables, forced under row
-- security, PUBLIC granted nothing, column grants to the runtime only; no existing row changes. Reversible by dropping the two tables and the
-- function below: see scripts/sql/0071_site_health_down.sql.
ALTER TABLE site_failure ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE site_failure FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE scheduled_job_run ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE scheduled_job_run FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON site_failure, scheduled_job_run FROM PUBLIC, portal_runtime;
--> statement-breakpoint
-- One policy per command, each bound to the transaction's congregation. A row is deleted only past 30 days and only from inside the daily
-- practice-history sweep (app.practice_sweep), so no request path can clear the record. Nothing ever updates a failure.
CREATE POLICY tenant_read ON site_failure FOR SELECT TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE POLICY tenant_write ON site_failure FOR INSERT TO portal_runtime
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE POLICY sweep_expiry ON site_failure FOR DELETE TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '') AND current_setting('app.practice_sweep', true) = 'retention'
    AND occurred_at < now() - interval '30 days');
--> statement-breakpoint
CREATE POLICY tenant_read ON scheduled_job_run FOR SELECT TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE POLICY tenant_write ON scheduled_job_run FOR INSERT TO portal_runtime
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE POLICY tenant_finish ON scheduled_job_run FOR UPDATE TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), ''))
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), ''));
--> statement-breakpoint
CREATE POLICY sweep_expiry ON scheduled_job_run FOR DELETE TO portal_runtime
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '') AND current_setting('app.practice_sweep', true) = 'retention'
    AND started_at < now() - interval '30 days');
--> statement-breakpoint
-- A failure is inserted with these columns only (its id and instant are the database's) and read back whole; it is never updated.
GRANT SELECT (id, tenant_id, occurred_at, source, route, error_class, code, status, request_id) ON site_failure TO portal_runtime;
--> statement-breakpoint
GRANT INSERT (tenant_id, source, route, error_class, code, status, request_id) ON site_failure TO portal_runtime;
--> statement-breakpoint
GRANT DELETE ON site_failure TO portal_runtime;
--> statement-breakpoint
-- A run is inserted when it starts and finished once; the guard below sets the instants.
GRANT SELECT (id, tenant_id, job, started_at, finished_at, ok) ON scheduled_job_run TO portal_runtime;
--> statement-breakpoint
GRANT INSERT (tenant_id, job) ON scheduled_job_run TO portal_runtime;
--> statement-breakpoint
GRANT UPDATE (finished_at, ok) ON scheduled_job_run TO portal_runtime;
--> statement-breakpoint
GRANT DELETE ON scheduled_job_run TO portal_runtime;
--> statement-breakpoint
-- The database sets when a run started and when it finished; a run is finished once, and nothing else about it changes.
CREATE FUNCTION portal_scheduled_job_run_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.id, NEW.tenant_id, NEW.job, NEW.started_at) IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.job, OLD.started_at) THEN
      RAISE EXCEPTION 'A job run never changes what it was' USING ERRCODE = '23514';
    END IF;
    IF OLD.finished_at IS NOT NULL THEN
      RAISE EXCEPTION 'A finished job run never changes' USING ERRCODE = '23514';
    END IF;
    NEW.finished_at := CASE WHEN NEW.ok IS NULL THEN NULL ELSE now() END;
    RETURN NEW;
  END IF;
  NEW.started_at := now();
  NEW.finished_at := NULL;
  NEW.ok := NULL;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER scheduled_job_run_guard BEFORE INSERT OR UPDATE ON scheduled_job_run FOR EACH ROW EXECUTE FUNCTION portal_scheduled_job_run_guard();
--> statement-breakpoint
REVOKE ALL ON FUNCTION portal_scheduled_job_run_guard() FROM PUBLIC;
