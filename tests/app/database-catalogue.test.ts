// The database catalogue after every migration, checked in one place. This replaces the per-migration tests that read each
// migration's SQL as text: once a migration is on production its file never changes, so what matters is the schema the
// migrations build together. Behavior (CHECKs, triggers, row security as portal_runtime) is tested in the *-database tests
// beside this file and in tests/postgres; this file pins the shape every one of those relies on.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER, migratedPglite } from "../helpers/migrated-pglite";

// What portal_runtime may do on each relation: table-wide privileges, and column privileges as PRIVILEGE(columns).
// A relation missing here must grant portal_runtime nothing. Widening a grant means changing this line on purpose.
const RUNTIME_GRANTS: Record<string, string> = {
  account: "DELETE INSERT SELECT UPDATE",
  account_approver: "INSERT SELECT UPDATE(revoked_at revoked_by_membership_id)",
  account_display_name: "INSERT SELECT UPDATE(name revision)",
  account_preference: "INSERT SELECT UPDATE(preferences revision updated_at)",
  account_request: "DELETE INSERT SELECT UPDATE(notify_attempted_at notify_status)",
  ai_translation: "INSERT SELECT UPDATE",
  ai_translation_quota: "INSERT SELECT UPDATE",
  assignment: "DELETE INSERT SELECT UPDATE",
  assignment_verse: "DELETE INSERT SELECT UPDATE",
  audit_event: "INSERT SELECT",
  child_device: "INSERT(code_id issuer_membership_id label membership_id session_id student_id tenant_id token_hash) SELECT(code_id created_at id issuer_membership_id label last_used_at membership_id previous_session_id previous_token_hash previous_valid_until revoked_at session_id student_id tenant_id token_hash) UPDATE(last_used_at revoked_at session_id token_hash)",
  child_device_code: "INSERT(code_hash expires_at issuer_membership_id issuer_role student_id tenant_id) SELECT(code_hash created_at expires_at id issuer_membership_id issuer_role redeemed_at revoked_at student_id tenant_id) UPDATE(redeemed_at revoked_at)",
  course_progress: "INSERT SELECT UPDATE(progress updated_at version)",
  course_text_catalog: "SELECT",
  course_text_lifecycle: "SELECT",
  curated_discussion: "INSERT SELECT(created_at id kind mutation_id request_digest revision slug status tenant_id title updated_at) UPDATE(revision status title updated_at)",
  curated_discussion_public: "SELECT",
  curated_discussion_source: "INSERT SELECT(anchor_ref created_at discussion_id edition position ref revision selected_by_name tenant_id translation_id)",
  guardian: "DELETE INSERT SELECT UPDATE",
  hebcal_cache: "INSERT SELECT UPDATE",
  honoree_group_epoch: "INSERT SELECT UPDATE(epoch)",
  honoree_link: "INSERT SELECT UPDATE(revoked_at)",
  honoree_material_release: "SELECT UPDATE(id)",
  honoree_operation: "INSERT SELECT",
  honoree_reading_epoch: "INSERT SELECT UPDATE(epoch)",
  honors_version: "INSERT SELECT",
  invitation_throttle: "INSERT SELECT UPDATE(count)",
  invite: "DELETE INSERT SELECT UPDATE",
  learner_claim: "INSERT(learner_membership_id tenant_id tutor_grant_id tutor_link_id) SELECT UPDATE(revoked_at revoked_by revoked_by_membership_id)",
  lesson_log: "INSERT SELECT UPDATE(before_next deleted lesson_date summary version)",
  mcp_connection: "INSERT SELECT UPDATE(revoked_at)",
  mcp_token: "INSERT SELECT UPDATE(used_at)",
  membership: "DELETE INSERT SELECT UPDATE",
  notification_delivery: "INSERT SELECT UPDATE(attempted_at attempts finished_at status)",
  notification_preference: "INSERT SELECT UPDATE(enabled revision updated_at updated_via weekday)",
  portion_summary: "INSERT SELECT(approved_at approved_role created_at credit id import_credit mutation_id outline reading_key request_digest revision status summary tenant_id updated_at withdrawn_at) UPDATE(approved_at approved_by approved_grant_id approved_role credit status updated_at withdrawn_at)",
  portion_summary_public: "SELECT",
  practice_context: "DELETE INSERT SELECT UPDATE",
  practice_day: "DELETE INSERT SELECT UPDATE(practice_day)",
  practice_event: "DELETE INSERT SELECT",
  practice_sweep: "SELECT UPDATE(after_student after_tenant)",
  practice_visibility_learn: "SELECT",
  practice_visibility_marks: "SELECT",
  practice_visibility_opened: "SELECT",
  private_pronouns: "INSERT SELECT UPDATE(pronouns revision)",
  public_page_view_day: "INSERT SELECT UPDATE(views)",
  rate_limit: "DELETE INSERT SELECT UPDATE",
  reference_review_batch: "SELECT UPDATE(generation revoked_at)",
  reference_review_decision: "INSERT SELECT",
  role_grant: "DELETE INSERT SELECT UPDATE",
  saved_reading: "DELETE INSERT SELECT UPDATE(name ranges reading_date revision updated_at verse_count)",
  saved_rehearsal_mark: "DELETE INSERT SELECT UPDATE(retry version)",
  saved_verse_mark: "INSERT SELECT UPDATE(state updated_at version)",
  saved_verse_work: "INSERT SELECT UPDATE(text updated_at version)",
  scheduled_job_run: "DELETE INSERT(job tenant_id) SELECT(finished_at id job ok started_at tenant_id) UPDATE(finished_at ok)",
  sefaria_text_cache: "INSERT SELECT UPDATE(content_hash expires_at fetched_at payload)",
  service_catalog: "SELECT",
  service_catalog_lifecycle: "SELECT UPDATE(id)",
  service_ceremony: "INSERT SELECT UPDATE",
  service_course_progress: "INSERT SELECT UPDATE(progress updated_at version)",
  service_part_finished: "INSERT(lesson_id student_id tenant_id) SELECT",
  service_part_request: "INSERT SELECT UPDATE",
  session: "DELETE INSERT SELECT UPDATE",
  site_failure: "DELETE INSERT(code error_class request_id route source status tenant_id) SELECT(code error_class id occurred_at request_id route source status tenant_id)",
  source_translation: "INSERT SELECT(body created_at id mutation_id original_edition original_ref request_digest selected_by_name tenant_id)",
  starred_comment: "DELETE INSERT SELECT",
  student: "DELETE INSERT SELECT UPDATE",
  student_ceremony: "INSERT SELECT UPDATE",
  student_ceremony_done: "INSERT(set_by_grant_id student_id tenant_id) SELECT UPDATE(reversed_by_grant_id reversed_by_role)",
  student_identity: "DELETE INSERT SELECT UPDATE",
  student_learning: "INSERT SELECT UPDATE(document updated_at version)",
  student_learning_legacy: "SELECT",
  student_recording: "INSERT SELECT UPDATE(deletion_requested_at revision state submitted_at)",
  student_service_part: "INSERT SELECT UPDATE",
  student_service_plan: "INSERT SELECT UPDATE",
  student_source_identity: "INSERT SELECT UPDATE(revoked_at revoked_by_membership_id revoked_by_user_id revoked_channel revoked_mcp_connection_id revoked_role revoked_role_grant_id)",
  study_guide: "INSERT SELECT",
  study_guide_student: "INSERT SELECT",
  study_theme_read: "INSERT SELECT UPDATE(state updated_at version)",
  study_voice: "INSERT SELECT",
  tenant: "SELECT UPDATE(customs)",
  tenant_host: "SELECT",
  tenant_member: "INSERT SELECT UPDATE(revoked_at revoked_by_membership_id welcome_attempted_at welcome_status)",
  tenant_settings: "INSERT SELECT",
  translation_draft: "INSERT SELECT",
  tutor_invite_hold: "INSERT(held_by_grant_id invite_id student_id tenant_id) SELECT",
  tutor_note: "INSERT SELECT",
  tutor_spoken: "INSERT SELECT UPDATE(blob_path byte_length creator_membership_id end_verse media_type revision updated_at verse_digest)",
  tutor_spoken_cleanup: "DELETE INSERT SELECT",
  tutor_student: "DELETE INSERT SELECT UPDATE",
  user: "DELETE INSERT SELECT UPDATE",
  verification: "DELETE INSERT SELECT UPDATE",
  verse_assessment: "DELETE INSERT SELECT UPDATE(state version)",
  verse_review: "INSERT SELECT UPDATE(review updated_at version)",
  verse_self_check: "DELETE INSERT SELECT UPDATE(source_mode state version)",
  verse_source_assignment: "INSERT SELECT",
  weekly_guide_correction: "DELETE INSERT SELECT(guide reading_key saved_at tenant_id) UPDATE(guide saved_at saved_by)",
};

// Every row-security policy, by table: name and command, marked "restrictive" where it narrows the others rather than adding to
// them. All of them apply to portal_runtime only (checked below).
const POLICIES: Record<string, string> = {
  account_approver: "tenant_isolation:ALL",
  account_display_name: "tenant_isolation:ALL",
  account_preference: "owner_only:ALL",
  account_request: "tenant_isolation:ALL",
  ai_translation: "tenant_isolation:ALL",
  ai_translation_quota: "tenant_isolation:ALL",
  assignment: "tenant_isolation:ALL",
  assignment_verse: "tenant_isolation:ALL",
  audit_event: "tenant_isolation:ALL",
  child_device: "tenant_isolation:ALL",
  child_device_code: "tenant_isolation:ALL",
  course_progress: "assigned_tutor_reader:SELECT owner_only:ALL",
  course_text_catalog: "tenant_isolation:ALL",
  course_text_lifecycle: "tenant_isolation:ALL",
  curated_discussion: "tenant_isolation:ALL",
  curated_discussion_source: "tenant_isolation:ALL",
  guardian: "tenant_isolation:ALL",
  honoree_group_epoch: "tenant_isolation:ALL",
  honoree_link: "tenant_isolation:ALL",
  honoree_material_release: "tenant_isolation:ALL",
  honoree_operation: "tenant_isolation:ALL",
  honoree_reading_epoch: "tenant_isolation:ALL",
  honors_version: "tenant_isolation:ALL",
  invitation_throttle: "tenant_isolation:ALL",
  invite: "tenant_isolation:ALL",
  learner_claim: "tenant_isolation:ALL",
  lesson_log: "tenant_isolation:ALL",
  mcp_connection: "tenant_isolation:ALL",
  mcp_token: "tenant_isolation:ALL",
  membership: "tenant_isolation:ALL",
  notification_delivery: "tenant_isolation:ALL",
  notification_preference: "tenant_isolation:ALL",
  portion_summary: "tenant_isolation:ALL",
  practice_context: "tenant_isolation:ALL",
  practice_day: "tenant_isolation:ALL",
  practice_event: "tenant_isolation:ALL",
  practice_sweep: "scheduler_only:ALL",
  private_pronouns: "tenant_isolation:ALL",
  public_page_view_day: "tenant_isolation:ALL",
  reference_review_batch: "tenant_isolation:ALL",
  reference_review_decision: "tenant_isolation:ALL",
  role_grant: "tenant_isolation:ALL",
  saved_reading: "directory_read:SELECT owner_only:ALL staff_read:SELECT",
  saved_rehearsal_mark: "owner_only:ALL",
  saved_verse_mark: "owner_only:ALL staff_read:SELECT",
  saved_verse_work: "owner_only:ALL staff_read:SELECT",
  scheduled_job_run: "sweep_expiry:DELETE tenant_finish:UPDATE tenant_read:SELECT tenant_write:INSERT",
  service_catalog: "tenant_isolation:ALL",
  service_catalog_lifecycle: "tenant_isolation:ALL",
  service_ceremony: "tenant_isolation:ALL",
  service_course_progress: "owner_only:ALL",
  service_part_finished: "child_practice_writer:INSERT ruled_readers:SELECT student_writer:INSERT tenant_isolation:ALL:restrictive",
  service_part_request: "tenant_isolation:ALL",
  site_failure: "sweep_expiry:DELETE tenant_read:SELECT tenant_write:INSERT",
  source_translation: "tenant_isolation:ALL",
  starred_comment: "owner_only:ALL staff_read:SELECT",
  student: "tenant_isolation:ALL",
  student_ceremony: "tenant_isolation:ALL",
  student_ceremony_done: "admin_reverser:UPDATE admin_setter:INSERT tenant_isolation:ALL:restrictive tenant_readers:SELECT",
  student_identity: "tenant_isolation:ALL",
  student_learning: "assigned_tutor_reader:SELECT owner_only:ALL",
  student_learning_legacy: "assigned_tutor_reader:SELECT owner_only:SELECT",
  student_recording: "tenant_isolation:ALL",
  student_service_part: "tenant_isolation:ALL",
  student_service_plan: "tenant_isolation:ALL",
  student_source_identity: "tenant_isolation:ALL",
  study_guide: "tenant_isolation:ALL",
  study_guide_student: "tenant_isolation:ALL",
  study_theme_read: "tenant_isolation:ALL",
  study_voice: "tenant_isolation:ALL",
  tenant: "practice_sweep_directory:SELECT tenant_directory_scope:ALL",
  tenant_member: "tenant_isolation:ALL",
  tenant_settings: "tenant_isolation:ALL",
  translation_draft: "tenant_isolation:ALL",
  tutor_invite_hold: "admin_holder:INSERT tenant_isolation:ALL:restrictive tenant_readers:SELECT",
  tutor_note: "tenant_isolation:ALL",
  tutor_spoken: "tenant_isolation:ALL",
  tutor_spoken_cleanup: "tenant_isolation:ALL",
  tutor_student: "tenant_isolation:ALL",
  verse_assessment: "tenant_isolation:ALL",
  verse_review: "owner_only:ALL",
  verse_self_check: "tenant_isolation:ALL",
  verse_source_assignment: "tenant_isolation:ALL",
  weekly_guide_correction: "tenant_isolation:ALL",
};

// Every trigger, by table: trigger name and the function it runs. The guards behind them (immutable columns, final states,
// version counters, cascades) are tested for behavior elsewhere; this keeps one from being dropped or rewired unnoticed.
const TRIGGERS: Record<string, string> = {
  account_approver: "final_account_approver:portal_account_final_state immutable_account_approver:portal_immutable_columns",
  account_display_name: "immutable_account_display_name:portal_immutable_columns",
  account_request: "final_account_request:portal_account_final_state immutable_account_request:portal_immutable_columns",
  assignment: "honoree_assignment_epoch:portal_honoree_assignment_epoch immutable_tenant:portal_immutable_columns",
  assignment_verse: "honoree_verse_epoch:portal_honoree_verse_epoch immutable_tenant:portal_immutable_columns",
  audit_event: "immutable_audit:portal_immutable_audit",
  child_device: "child_device_guard:portal_child_device_guard child_device_session_end:portal_child_device_session_end",
  child_device_code: "child_device_code_guard:portal_child_device_code_guard",
  course_text_catalog: "immutable_course_text:portal_immutable_course_text",
  course_text_lifecycle: "course_text_lifecycle_revision:portal_service_lifecycle_revision immutable_course_text_lifecycle_identity:portal_immutable_columns",
  curated_discussion: "curated_discussion_guard:portal_curated_discussion_guard",
  curated_discussion_source: "curated_source_guard:portal_curated_source_guard immutable_curated_source:portal_immutable_audit",
  guardian: "child_device_guardian_deleted:portal_child_device_issuer_cascade child_device_guardian_revoked:portal_child_device_issuer_cascade immutable_guardian_pair:portal_immutable_columns immutable_tenant:portal_immutable_columns",
  honoree_group_epoch: "honoree_group_guard:portal_honoree_epoch_guard",
  honoree_link: "honoree_link_guard:portal_honoree_link_guard honoree_link_insert_guard:portal_honoree_link_insert_guard",
  honoree_material_release: "honoree_material_guard:portal_honoree_material_guard",
  honoree_operation: "honoree_operation_guard:portal_immutable_audit",
  honoree_reading_epoch: "honoree_reading_guard:portal_honoree_epoch_guard",
  honors_version: "honoree_group_epoch:portal_honoree_group_epoch immutable_honors_version:portal_immutable_audit",
  invitation_throttle: "immutable_throttle_identity:portal_immutable_columns",
  invite: "immutable_delivery_outcome:portal_immutable_columns immutable_invitation:portal_immutable_columns immutable_tenant:portal_immutable_columns",
  learner_claim: "immutable_learner_claim:portal_immutable_columns",
  lesson_log: "immutable_lesson_identity:portal_immutable_columns lesson_log_version:portal_lesson_log_version",
  mcp_connection: "mcp_connection_set_once:portal_mcp_set_once",
  mcp_token: "mcp_token_set_once:portal_mcp_set_once",
  membership: "child_device_issuer_disabled:portal_child_device_issuer_cascade child_device_membership_disabled:portal_child_device_cascade immutable_membership_identity:portal_immutable_columns immutable_tenant:portal_immutable_columns",
  portion_summary: "portion_summary_guard:portal_portion_summary_guard",
  practice_context: "immutable_context:portal_immutable_columns immutable_tenant:portal_immutable_columns",
  practice_day: "immutable_practice_day:portal_immutable_columns",
  practice_event: "immutable_practice_event:portal_immutable_columns",
  private_pronouns: "immutable_private_pronouns:portal_immutable_columns",
  reference_review_batch: "reference_review_batch_immutable:reference_review_batch_immutable",
  reference_review_decision: "reference_review_decision_guard:reference_review_decision_guard",
  role_grant: "child_device_issuer_grant_revoked:portal_child_device_issuer_cascade child_device_student_grant_revoked:portal_child_device_cascade immutable_grant:portal_immutable_columns immutable_tenant:portal_immutable_columns",
  scheduled_job_run: "scheduled_job_run_guard:portal_scheduled_job_run_guard",
  service_catalog: "immutable_service_catalog:portal_immutable_service_catalog",
  service_catalog_lifecycle: "honoree_catalog_withdraw:portal_honoree_catalog_withdraw immutable_service_lifecycle_identity:portal_immutable_columns service_lifecycle_revision:portal_service_lifecycle_revision",
  service_ceremony: "immutable_ceremony_identity:portal_immutable_columns preserve_ceremony_setlist:portal_preserve_ceremony_setlist",
  service_part_finished: "immutable_service_part_finished:portal_immutable_audit",
  service_part_request: "immutable_service_request_identity:portal_immutable_columns",
  session: "immutable_session_google_authenticated_at:portal_immutable_columns",
  source_translation: "immutable_source_translation:portal_immutable_audit",
  student: "child_device_student_adult:portal_child_device_issuer_cascade child_device_student_disabled:portal_child_device_cascade honoree_student_epoch:portal_honoree_student_epoch immutable_tenant:portal_immutable_columns practice_ceremony_retention:portal_practice_ceremony_change recording_ceremony_retention:portal_recording_ceremony_change",
  student_ceremony: "immutable_student_ceremony_identity:portal_immutable_columns",
  student_ceremony_done: "guard_student_ceremony_done:portal_ceremony_done_guard",
  student_identity: "child_device_identity_revoked:portal_child_device_cascade immutable_student_identity:portal_immutable_columns immutable_tenant:portal_immutable_columns",
  student_recording: "immutable_student_recording:portal_immutable_columns student_recording_transition:portal_student_recording_transition",
  student_service_part: "immutable_service_part_identity:portal_immutable_columns",
  student_service_plan: "clear_service_plan_lesson_completion:clear_service_plan_lesson_completion immutable_service_plan_identity:portal_immutable_columns",
  student_source_identity: "student_source_identity_revoke_once:portal_source_identity_revoke_once",
  study_guide: "immutable_study_version:portal_immutable_audit study_guide_copy:portal_study_guide_copy",
  study_guide_student: "immutable_study_version:portal_immutable_audit",
  study_theme_read: "immutable_theme_read_identity:portal_immutable_columns theme_read_first_version:portal_first_version theme_read_version:portal_progress_version",
  study_voice: "immutable_study_version:portal_immutable_audit",
  tenant_member: "final_tenant_member:portal_account_final_state immutable_tenant_member:portal_immutable_columns",
  tenant_settings: "immutable_settings_version:portal_immutable_audit",
  translation_draft: "immutable_work:portal_immutable_audit",
  tutor_note: "immutable_work:portal_immutable_audit",
  tutor_spoken: "immutable_tutor_spoken:portal_immutable_columns",
  tutor_student: "child_device_tutor_link_deleted:portal_child_device_issuer_cascade child_device_tutor_link_revoked:portal_child_device_issuer_cascade immutable_tenant:portal_immutable_columns immutable_tutor_pair:portal_immutable_columns tutor_student_ceremony_done:portal_tutor_after_ceremony",
  verse_assessment: "immutable_progress_identity:portal_immutable_columns progress_version:portal_progress_version",
  verse_self_check: "immutable_progress_identity:portal_immutable_columns progress_version:portal_progress_version self_check_marked:portal_self_check_marked",
  verse_source_assignment: "immutable_source_assignment:portal_immutable_audit",
  weekly_guide_correction: "weekly_guide_correction_guard:portal_weekly_guide_correction_guard",
};

// Every table with no tenant_id, by name. A new global table must be added here on purpose: anything else the runtime is granted must
// carry forced row security.
const GLOBAL_TABLES = ["account", "hebcal_cache", "practice_sweep", "rate_limit", "sefaria_text_cache", "session", "tenant", "user", "verification"];
// Tables with no tenant_id are global; these few carry a tenant_id without row security, on purpose:
// tenant_host is the host directory read before any tenant is known.
const TENANT_COLUMN_WITHOUT_RLS = ["tenant_host"];
// Tables without a tenant_id that still have forced row security.
const GLOBAL_WITH_RLS = ["practice_sweep", "tenant"];
// Permissive policies on a tenant table that do not themselves read app.tenant_id. Each reads it inside
// portal_practice_reader_sees (the reader's grant must be in app.tenant_id's congregation, and the row's tenant is passed in).
// Tables with a restrictive tenant_isolation policy are covered by it and need no entry.
const POLICIES_TENANT_IN_FUNCTION: Record<string, string> = {
  "student_learning.assigned_tutor_reader": "portal_practice_reader_sees(tenant_id, student_id)",
  "student_learning_legacy.assigned_tutor_reader": "portal_practice_reader_sees(tenant_id, student_id)",
};
// Foreign keys from a tenant table to a table that has no tenant_id (or to tenant itself) are allowed only to these.
const GLOBAL_TARGETS = ["hebcal_cache", "session", "tenant", "user"];

// Functions portal_runtime may execute explicitly (CHECK helpers and the reader function behind the practice views).
const RUNTIME_EXECUTE = [
  "portal_honoree_assignment_epoch", "portal_honoree_catalog_withdraw", "portal_honoree_epoch_guard", "portal_honoree_group_epoch", "portal_honoree_link_guard",
  "portal_honoree_link_insert_guard", "portal_honoree_material_guard", "portal_honoree_notices_valid", "portal_honoree_student_epoch", "portal_honoree_verse_epoch",
  "portal_honors_compact", "portal_honors_context_valid", "portal_honors_form_valid", "portal_honors_keys", "portal_honors_mappings_valid", "portal_honors_person",
  "portal_honors_text", "portal_portion_outline", "portal_portion_summary_credit", "portal_practice_reader_sees", "portal_settings_text", "portal_source_citations_valid",
  "portal_source_plain", "portal_study_guide_body_valid", "portal_study_markdown", "portal_tenant_settings_valid",
];
// Known gap: these older functions were created without REVOKE EXECUTE FROM PUBLIC (Postgres's default). Each is a trigger
// function or a pure date check, so PUBLIC can do nothing with it, but no new function may join the list; fix them in a
// migration and shrink the list.
const KNOWN_PUBLIC_EXECUTE = [
  "clear_service_plan_lesson_completion", "portal_account_final_state", "portal_ceremony_done_guard", "portal_first_version", "portal_immutable_audit",
  "portal_immutable_columns", "portal_immutable_course_text", "portal_immutable_service_catalog", "portal_lesson_log_version", "portal_practice_anniversary_due",
  "portal_practice_ceremony_change", "portal_preserve_ceremony_setlist", "portal_progress_version", "portal_recording_ceremony_change",
  "portal_service_lifecycle_revision", "portal_student_recording_transition", "portal_tutor_after_ceremony",
];
// Applied migrations never change: production's ledger records them by their position, and a fresh database built from an
// edited file would differ from production without anything failing. sha256 of each file (line endings normalized), first
// 16 hex digits. A new migration is added here when it is applied to production.
const APPLIED: Record<string, string> = {
  "0000_groovy_ogun": "03954174b4515130",
  "0001_loving_nick_fury": "538e7452ef912179",
  "0002_tenant_security": "81c4c9670ac9f2a8",
  "0003_tenant_lock_permission": "382874069d1374bb",
  "0004_fat_swarm": "7fe7a22101a9e50b",
  "0005_spotty_dakota_north": "82682679fa1191e4",
  "0006_public_talisman": "ff95691912d579d4",
  "0007_yellow_ghost_rider": "a2e925ebbce290ba",
  "0008_crc_vercel_production_host": "82a52d21eb90d931",
  "0009_sefaria_text_cache": "4b7fae79c1156fd1",
  "0010_messy_mesmero": "7d28c477dc92985a",
  "0011_crc_beit_production_host": "dd5a1033c68f9e36",
  "0012_student_kind_contacts": "968fbea8aa31608c",
  "0013_student_service_slot": "2817fba83ac2dab1",
  "0014_assignment_aliyah_starts": "f59726f0011cc7c8",
  "0015_service_learning_foundation": "aed6568b57906f63",
  "0016_verse_progress_foundation": "6e98e095ba56f5b8",
  "0017_lesson_log_foundation": "4270a6e375bfdbd2",
  "0018_practice_calendar_foundation": "0c92cfdb2a4aed35",
  "0019_quiet_roster_intake": "d69c412ef74cb7ea",
  "0020_student_recording_ledger": "7b53d89a4f537d7b",
  "0021_verse_source_assignments": "2677bbee5935c14b",
  "0022_honors_version": "7ce9906d244e98be",
  "0023_honoree_links": "97a98de198b52019",
  "0024_adult_self_honors": "eafcb94d7825d00f",
  "0025_service_ecosystem": "14b7b85b01d3e73e",
  "0026_finkel_private_review": "6a645d8db095c5e0",
  "0027_study_guides": "ccc90a72a5bbc5b9",
  "0028_portal_mcp": "99256ef401b1490e",
  "0029_rehearsal_dates": "65c44e627494328a",
  "0030_congregation_settings": "a8eafbbaae6140cd",
  "0031_student_source_identity": "8aecb90649a4e932",
  "0032_notifications": "9f8e0529d1b88d3d",
  "0033_source_identity_unlink": "e3e488a8d26091ee",
  "0034_crc_torah_production_host": "c3295ca5c84502e8",
  "0035_crc_torah_product_name": "4354498c8296656f",
  "0036_saved_layer": "c6f83b587275f972",
  "0037_course_progress": "a0e3cbb58b1ea185",
  "0038_account_requests": "a70cd52be9f16bbc",
  "0039_public_page_views": "93e5540da2bf7f09",
  "0040_saved_reading_ranges": "45f597750aeec254",
  "0041_account_preferences": "74e3eed7c9bae11a",
  "0042_curated_discussions": "7503d43b28960c0d",
  "0043_course_text_catalog": "af382dd083ed80e4",
  "0044_portion_summary": "034860251d905e24",
  "0045_lesson_note_before_next": "b89c5adb4c70b45b",
  "0046_service_course_progress": "5765d90aab4e8bd9",
  "0047_verse_review": "f7541690a9b17818",
  "0048_service_part_finished": "c31aa852bf9b4181",
  "0049_ceremony_done": "a67c6504769b02ed",
  "0051_invitation_copy": "87506f5d42797299",
  "0052_practice_visibility": "3e534d9ea251a679",
  "0053_tutor_invite_hold": "9c35f154889e1c6d",
  "0054_readings_for_everyone": "b4408373df20c625",
  "0055_guide_import_provenance": "537299bba16687cd",
  "0056_tenant_summary_credit": "7418e938c77eee14",
  "0057_music_card_details": "4ee5ed9a5e129192",
  "0058_guide_web_release": "87ac78af341454ac",
  "0059_multiple_learner_tutors": "ecf1953f48d3888f",
  "0060_private_tutor_spoken": "0f030aa932aa0f02",
  "0061_private_pronouns": "8b3382c219f23383",
  "0062_student_learning": "43160bed17178c48",
  "0063_saved_rehearsal_marks": "a1e45f1a831b5846",
  "0064_practice_sweep": "24fe7b9caad89793",
  "0065_service_part_lesson": "a4acb14d2fa06f6e",
  "0066_service_plan_lesson": "bd949d4677cb4feb",
  "0067_account_display_name": "d7182a3089484874",
  "0068_weekly_guide_correction": "64e05aa8da3f9a15",
  "0069_ai_translation": "b7f4c2a59e277baf",
  "0070_child_device": "41e0dcdae02e82f8",
  // Not yet on production when pinned (2026-12-21); pinned now so it cannot change once applied.
  "0071_site_health": "84974f78218b7bb7",
  "0072_function_search_paths": "96e5053a94d31c46",
};

const TENANT = "(tenant_id = NULLIF(current_setting('app.tenant_id'::text, true), ''::text))";

let client: PGlite;
const rows = async <T>(text: string) => (await client.query<T>(text)).rows;
beforeAll(async () => { client = await migratedPglite(); });
afterAll(async () => { await client?.close(); });

describe("the migrations", () => {
  it("are listed once each in the journal, in order, each stamped later than the one before, and none is left out", () => {
    const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, "meta/_journal.json"), "utf8")) as { entries: { idx: number; tag: string; when: number }[] };
    journal.entries.forEach((entry, index) => {
      expect(entry.idx).toBe(index);
      if (index > 0) expect(entry.when, entry.tag).toBeGreaterThan(journal.entries[index - 1].when);
    });
    const files = readdirSync(MIGRATIONS_FOLDER).filter(name => name.endsWith(".sql")).map(name => name.slice(0, -4)).sort();
    expect(journal.entries.map(entry => entry.tag).sort()).toEqual(files);
  });

  it("that are on production are byte for byte what production ran", () => {
    for (const [tag, hash] of Object.entries(APPLIED)) {
      const text = readFileSync(join(MIGRATIONS_FOLDER, `${tag}.sql`), "utf8").replaceAll("\r\n", "\n");
      expect(createHash("sha256").update(text).digest("hex").slice(0, 16), tag).toBe(hash);
    }
  });

  it("replay on a migrated database without changing it", async () => {
    const before = await rows("select count(*)::int as n from drizzle.__drizzle_migrations");
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
    expect(await rows("select count(*)::int as n from drizzle.__drizzle_migrations")).toEqual(before);
  });
});

describe("the catalogue", () => {
  it("forces row security on every table with a tenant_id, apart from the named exceptions", async () => {
    const tables = await rows<{ relname: string; tenant: boolean; rls: boolean; force: boolean }>(`select c.relname, c.relrowsecurity as rls, c.relforcerowsecurity as force,
      exists(select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as tenant
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
    expect(tables.filter(t => t.tenant && !(t.rls && t.force)).map(t => t.relname)).toEqual(TENANT_COLUMN_WITHOUT_RLS);
    expect(tables.filter(t => !t.tenant && (t.rls || t.force)).map(t => t.relname)).toEqual(GLOBAL_WITH_RLS);
    for (const t of tables) expect(t.rls, t.relname).toBe(t.force);
    expect(tables.filter(t => !t.tenant).map(t => t.relname)).toEqual(GLOBAL_TABLES);
  });

  it("forces row security on every table the runtime is granted, apart from the listed global tables and the named exceptions", async () => {
    const tables = await rows<{ relname: string; rls: boolean; force: boolean }>(`select c.relname, c.relrowsecurity as rls, c.relforcerowsecurity as force
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
    const granted = tables.filter(t => t.relname in RUNTIME_GRANTS && !GLOBAL_TABLES.includes(t.relname) && !TENANT_COLUMN_WITHOUT_RLS.includes(t.relname));
    expect(granted.length).toBeGreaterThan(50);
    expect(granted.filter(t => !(t.rls && t.force)).map(t => t.relname)).toEqual([]);
  });

  it("has only security-barrier, security-invoker views", async () => {
    const views = await rows<{ relname: string; options: string[] | null }>("select relname, reloptions as options from pg_class where relkind = 'v' and relnamespace = 'public'::regnamespace");
    expect(views.length).toBeGreaterThan(0);
    for (const view of views) expect([...(view.options ?? [])].sort(), view.relname).toEqual(["security_barrier=true", "security_invoker=true"]);
  });

  it("grants nothing to PUBLIC on any table, view, sequence or column, and nothing to any role but portal_runtime", async () => {
    const relations = await rows<{ relname: string; grantee: string }>(`select c.relname, coalesce(r.rolname, 'PUBLIC') as grantee
      from pg_class c cross join lateral aclexplode(c.relacl) a left join pg_roles r on r.oid = a.grantee
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S') and a.grantee <> c.relowner`);
    expect(relations.filter(r => r.grantee !== "portal_runtime")).toEqual([]);
    const columns = await rows<{ relname: string; grantee: string }>(`select c.relname, coalesce(r.rolname, 'PUBLIC') as grantee
      from pg_class c join pg_attribute att on att.attrelid = c.oid cross join lateral aclexplode(att.attacl) a left join pg_roles r on r.oid = a.grantee
      where c.relnamespace = 'public'::regnamespace and att.attacl is not null and a.grantee <> c.relowner`);
    expect(columns.filter(r => r.grantee !== "portal_runtime")).toEqual([]);
    expect(await rows("select defaclobjtype from pg_default_acl")).toEqual([]);
    const role = await rows("select rolsuper, rolbypassrls, rolcanlogin, rolcreaterole, rolcreatedb from pg_roles where rolname = 'portal_runtime'");
    expect(role).toEqual([{ rolsuper: false, rolbypassrls: false, rolcanlogin: false, rolcreaterole: false, rolcreatedb: false }]);
  });

  it("gives portal_runtime exactly the table and column grants listed, never TRUNCATE, REFERENCES or TRIGGER", async () => {
    const tables = await rows<{ relname: string; privilege: string }>(`select c.relname, a.privilege_type as privilege from pg_class c cross join lateral aclexplode(c.relacl) a
      where c.relnamespace = 'public'::regnamespace and a.grantee = 'portal_runtime'::regrole`);
    const columns = await rows<{ relname: string; privilege: string; columns: string }>(`select c.relname, a.privilege_type as privilege, string_agg(att.attname, ' ' order by att.attname) as columns
      from pg_class c join pg_attribute att on att.attrelid = c.oid cross join lateral aclexplode(att.attacl) a
      where c.relnamespace = 'public'::regnamespace and att.attacl is not null and a.grantee = 'portal_runtime'::regrole group by 1, 2`);
    const actual: Record<string, string[]> = {};
    for (const t of tables) (actual[t.relname] ??= []).push(t.privilege);
    for (const c of columns) (actual[c.relname] ??= []).push(`${c.privilege}(${c.columns})`);
    expect(Object.fromEntries(Object.entries(actual).map(([name, list]) => [name, list.sort().join(" ")]))).toEqual(RUNTIME_GRANTS);
    for (const list of Object.values(RUNTIME_GRANTS)) expect(list).not.toMatch(/TRUNCATE|REFERENCES|TRIGGER/);
  });

  it("has exactly the listed row-security policies, all for portal_runtime, and every tenant_isolation policy reads app.tenant_id", async () => {
    const policies = await rows<{ tablename: string; policyname: string; cmd: string; permissive: string; roles: string[]; qual: string | null; with_check: string | null }>(
      "select tablename, policyname, cmd, permissive, roles::text[] as roles, qual, with_check from pg_policies where schemaname = 'public' order by tablename, policyname");
    const actual: Record<string, string[]> = {};
    for (const p of policies) (actual[p.tablename] ??= []).push(`${p.policyname}:${p.cmd}${p.permissive === "RESTRICTIVE" ? ":restrictive" : ""}`);
    expect(Object.fromEntries(Object.entries(actual).map(([name, list]) => [name, list.join(" ")]))).toEqual(POLICIES);
    for (const p of policies) {
      expect(p.roles, `${p.tablename}.${p.policyname}`).toEqual(["portal_runtime"]);
      if (p.policyname !== "tenant_isolation") continue;
      expect(p.qual, p.tablename).toBe(TENANT);
      // A write check may narrow the tenant further (tenant_settings: the web channel only), never widen it.
      expect(p.with_check === TENANT || p.with_check?.startsWith(`(${TENANT} AND `), p.tablename).toBe(true);
    }
  });

  it("reads app.tenant_id in every permissive policy on a tenant table, unless a restrictive tenant_isolation policy covers the table", async () => {
    const policies = await rows<{ tablename: string; policyname: string; permissive: string; qual: string | null; with_check: string | null; tenant: boolean }>(
      `select p.tablename, p.policyname, p.permissive, p.qual, p.with_check,
        exists(select 1 from pg_attribute a where a.attrelid = format('public.%I', p.tablename)::regclass and a.attname = 'tenant_id' and not a.attisdropped) as tenant
      from pg_policies p where p.schemaname = 'public' order by 1, 2`);
    const restricted = new Set(policies.filter(p => p.permissive === "RESTRICTIVE" && p.policyname === "tenant_isolation").map(p => p.tablename));
    const lacking: Record<string, string> = {};
    for (const p of policies) {
      if (!p.tenant || p.permissive !== "PERMISSIVE" || restricted.has(p.tablename)) continue;
      const expressions = [p.qual, p.with_check].filter((e): e is string => e !== null);
      expect(expressions.length, `${p.tablename}.${p.policyname}`).toBeGreaterThan(0);
      for (const expression of expressions) {
        if (expression.includes(TENANT)) continue;
        const key = `${p.tablename}.${p.policyname}`;
        lacking[key] = POLICIES_TENANT_IN_FUNCTION[key] && expression.includes(POLICIES_TENANT_IN_FUNCTION[key]) ? POLICIES_TENANT_IN_FUNCTION[key] : expression;
      }
    }
    expect(lacking).toEqual(POLICIES_TENANT_IN_FUNCTION);
  });

  it("has exactly the listed triggers", async () => {
    const triggers = await rows<{ relation: string; list: string }>(`select replace(t.tgrelid::regclass::text, '"', '') as relation, string_agg(t.tgname || ':' || p.proname, ' ' order by t.tgname) as list
      from pg_trigger t join pg_proc p on p.oid = t.tgfoid where not t.tgisinternal group by 1`);
    expect(Object.fromEntries(triggers.map(t => [t.relation, t.list]))).toEqual(TRIGGERS);
  });

  it("carries the tenant in every foreign key between tenant tables, so no row can point into another congregation", async () => {
    const keys = await rows<{ source: string; target: string; def: string; sourceTenant: boolean; targetTenant: boolean }>(`select con.conrelid::regclass::text as source,
      con.confrelid::regclass::text as target, pg_get_constraintdef(con.oid) as def,
      exists(select 1 from pg_attribute a where a.attrelid = con.conrelid and a.attname = 'tenant_id') as "sourceTenant",
      exists(select 1 from pg_attribute a where a.attrelid = con.confrelid and a.attname = 'tenant_id') as "targetTenant"
      from pg_constraint con where con.contype = 'f' and con.connamespace = 'public'::regnamespace`);
    for (const key of keys.filter(k => k.sourceTenant && k.targetTenant)) expect(key.def, `${key.source} -> ${key.target}`).toMatch(/^FOREIGN KEY \(tenant_id, /);
    const global = [...new Set(keys.filter(k => k.sourceTenant && !k.targetTenant).map(k => k.target.replaceAll('"', "")))].sort();
    expect(global).toEqual(GLOBAL_TARGETS);
  });

  it("has no SECURITY DEFINER function, and grants EXECUTE only as listed", async () => {
    const functions = await rows<{ proname: string; definer: boolean; public: boolean; runtime: boolean; other: string[] }>(`select p.proname, p.prosecdef as definer,
      exists(select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as public,
      exists(select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 'portal_runtime'::regrole) as runtime,
      array(select r.rolname::text from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a join pg_roles r on r.oid = a.grantee where a.grantee not in (p.proowner, 'portal_runtime'::regrole)) as other
      from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`);
    expect(functions.filter(f => f.definer).map(f => f.proname)).toEqual([]);
    expect(functions.filter(f => f.public).map(f => f.proname)).toEqual(KNOWN_PUBLIC_EXECUTE);
    expect(functions.filter(f => f.runtime).map(f => f.proname)).toEqual(RUNTIME_EXECUTE);
    expect(functions.filter(f => f.other.length).map(f => f.proname)).toEqual([]);
  });

  // Migration 0072 pinned every function; a path without pg_temp would search temporary tables first, so a caller's temporary table
  // could stand in for a table the function reads.
  it("pins search_path to pg_catalog, public, pg_temp on every function in public, triggers, checks and policy helpers alike", async () => {
    const functions = await rows<{ proname: string; path: string | null }>(`select p.proname, (select c from unnest(p.proconfig) c where c like 'search_path=%') as path
      from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`);
    expect(functions.length).toBeGreaterThan(50);
    expect(functions.filter(f => f.path !== "search_path=pg_catalog, public, pg_temp").map(f => f.proname)).toEqual([]);
  });

  it("gives portal_runtime no temporary tables and no CREATE on the database or schema public", async () => {
    expect(await rows(`select has_database_privilege('portal_runtime', current_database(), 'TEMPORARY') as temp,
      has_database_privilege('portal_runtime', current_database(), 'CREATE') as "create", has_schema_privilege('portal_runtime', 'public', 'CREATE') as schema`))
      .toEqual([{ temp: false, create: false, schema: false }]);
  });
});
