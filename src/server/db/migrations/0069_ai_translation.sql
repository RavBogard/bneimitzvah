CREATE TABLE ai_translation (
  tenant_id text NOT NULL REFERENCES tenant(id),
  digest text NOT NULL,
  text text,
  lease_token text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ai_translation_key PRIMARY KEY (tenant_id,digest),
  CONSTRAINT ai_translation_digest CHECK (digest ~ '^[a-f0-9]{64}$'),
  CONSTRAINT ai_translation_lease CHECK ((lease_token IS NULL) = (lease_until IS NULL) AND (lease_token IS NULL OR lease_token ~ '^[a-f0-9]{64}$'))
);
--> statement-breakpoint
CREATE TABLE ai_translation_quota (
  tenant_id text NOT NULL REFERENCES tenant(id),
  subject text NOT NULL,
  period text NOT NULL,
  bucket timestamptz NOT NULL,
  count integer NOT NULL,
  CONSTRAINT ai_translation_quota_key PRIMARY KEY (tenant_id,subject,period,bucket),
  CONSTRAINT ai_translation_quota_subject CHECK (subject = 'site' OR subject ~ '^[a-f0-9]{64}$'),
  CONSTRAINT ai_translation_quota_period CHECK (period IN ('request-minute','translation-minute','translation-day','site-day','site-month')),
  CONSTRAINT ai_translation_quota_count CHECK (count BETWEEN 1 AND 1000)
);
--> statement-breakpoint
ALTER TABLE ai_translation ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_translation FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_translation_quota ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ai_translation_quota FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON ai_translation,ai_translation_quota FROM PUBLIC,portal_runtime;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON ai_translation TO portal_runtime USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),''));
--> statement-breakpoint
CREATE POLICY tenant_isolation ON ai_translation_quota TO portal_runtime USING (tenant_id=nullif(current_setting('app.tenant_id',true),'')) WITH CHECK (tenant_id=nullif(current_setting('app.tenant_id',true),''));
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE ON ai_translation,ai_translation_quota TO portal_runtime;
