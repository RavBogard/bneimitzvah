# Plan: from public beta to a finished product, code only

2026-12-21. Follows [the gap analysis](REPORT.md). Daniel: "Code only, no human testing yet." Nothing here contacts a person, and the hand walk, the family pilot and the Beta label are outside it.

## Settled decisions (Daniel, 2026-12-21, binding)

1. Migration 0070: the lead checks, applies and verifies it on production.
2. No privacy page, account deletion or data download for now.
3. A child signed in by device code stays signed in after the ceremony like every other student, until the device is removed. Replaces "until the ceremony plus 30 days" (2026-12-20).
4. Holiday trope in the reader is in. A reviewed mark for weekly guides, a web editor for per-student notes and a calendar file for families are not.
5. Reminders and the weekly digest stay parked, unchanged.
6. Failures are recorded and shown to the admin. No alert is sent to anyone.
7. Simplification goes all the way: tests, the duplicated stores and sync engines, and the hand-written validators.
8. Other congregations: the export trims, the time zone becomes a setting, and a copy can choose its calendar.

## Step 0: migration 0070

Done before this plan (Daniel 2026-12-21). Checked from outside the same day: an invalid device code sent to production was refused in the ordinary way, which happens only after the device tables are written and read. This session has no production database access, so migrations 0071 and 0072 below need a session that has the operator file, each applied before its code reaches `main`.

## The work, in three waves

Two or three builders at a time. Each area is one builder, one set of commits, one review, one fix round. CI by hand on the working branch, then `main`.

### Wave 1

**A. It holds up unattended.** (Opus)
- `error.tsx`, `not-found.tsx` and `global-error.tsx` in the house voice, with a way back to This week.
- A health address that answers without a sign-in and says only "ok" or not.
- Migration **0071**: a small failure record (time, route, class, request id; no person, no address, no message text), under forced tenant isolation, cleared after 30 days by the existing daily job. `server.failure` writes to it as well as to the log.
- Browser errors: one same-origin address the pages post to (error class and page only, capped per device and per minute, redacted by the same rules as the server log), written to the same record.
- Each scheduled job records that it ran. Needs you gains one card: failures in the last day, and any scheduled job that missed its run. Nothing is sent.
- The 300-second hangs on `/read`, `/learn` and the share image: find what they wait on and give it a timeout and a degraded answer.
- The three database "begin" timeouts: one retry on a connection that fails before the transaction starts.
- CI gates production: the full suite runs on a push to `main`, and Vercel's production build waits for it (through Vercel's deployment checks; if those are not available on the current plan, `main` stops deploying by itself and the green CI run calls a deploy hook).
- A restore runbook in `DEPLOYING.md`, rehearsed against a local Postgres in a test. A rehearsal on Neon itself needs the database access in step 0.

**C. Holiday trope in the reader.** (Opus)
- Map Cantor Shermet's holiday and Megillah recordings (601 library items) to their verses, with the same provenance checks as the main collection.
- A reading that the calendar marks as High Holiday, festival or Megillah plays the matching holiday recording first, the ordinary recording second, with its credit. Applies to the public reader, an assigned reading, a saved reading and the offline pack.
- The reader says which melody is playing when it is not the ordinary one.
- The four Karaite tracks with no passages get their boundaries or leave the list.
- Human recordings only. The chant gate is untouched; its tests stay as they are.

**E1. Tests.** (Opus; the mechanical sweep may go to Sonnet per file group)
- Move the roughly 830 wording locators in `e2e/` and `tests/http-browser/` to roles and test ids.
- Fix the four named flakes (reading exploration, chant playback, practice calendar, service-learning-ui).
- One catalogue test in place of the 51 tests that read migration text; drop the 19 that read source as text where a behavior test already covers them.
- Runs first within the wave where it can, since A and C add tests in the new style.

### Wave 2

**B. Security.** (Opus, with an adversarial review: sign-in and sessions)
- A content security policy, referrer policy and permissions policy on every page.
- `better-auth` and `next` to current; the ordinary audit fixes; the `@vercel/blob` major upgrade if its tests pass, which closes the zod advisory.
- Migration **0072**: pin `search_path` on the 13 older trigger functions, and whatever the device change needs.
- Rate limits on signed-in writes, the Claude connection and the honoree route.
- The device child stays signed in after the ceremony (decision 3). The device list, Remove, Disable and the cascade on a removed student keep ending it. Named attacks for the review: a device that outlives a disabled or removed student, a removed guardian's issued device, token rotation after the old expiry is gone.
- Small leftovers from STATE: the `account_approver` row left live on a revoked tutor grant, admin pages routed to the workspace refresh on a refusal.

**D. Other congregations.** (Opus)
- The guide export trims to fit 4 MB and says what it left out.
- Time zone as a congregation setting, replacing Chicago in nine files. CRC's stays Chicago.
- Calendar as a congregation setting: Israel or diaspora, annual or triennial. CRC's stays diaspora and annual, with two-day holidays. `DEPLOYING.md` updated.
- Tenant-bound defaults, so a short adversarial pass on the settings read only.

**G. Learn: haftarah and rare signs.** (Opus; approved by Daniel 2026-12-21)
- Haftarah lessons join the new chant path at `/learn/chant`, in the same shape as its eleven Torah lessons, using verses that have word timing.
- Lessons for the rare signs (shalshelet, telisha gedola, karnei farah, geresh and gershayim, legarmeh, mercha kefula, yerach ben yomo) and for the aliyah and book endings, each on a real verse with a recording.
- Lesson text is Claude's and live at once, as ruled for Learn (2026-10-22).

**F. Records.** (lead, or Sonnet for the string sweeps)
- Version in `package.json`, a tag, and a short `CHANGELOG.md` kept from here on.
- README and PRODUCT.md brought up to date.
- The system wording that reaches families in honors and save recovery.
- The places in Learn and the service course that still say "lein" in a visible label say "chant", as the rest of the site does.
- The unused settings fields and signing purpose removed; the stale retention line in RULINGS corrected once a run is confirmed.
- Remote branches older than December 1 may be deleted (Daniel 2026-12-21); this session's GitHub access refuses it, so it waits on a session that can.

### Wave 3

**E3. Validators.** (Opus, one server area per set of commits)
- One small shared set of checks (identifier, date, bounded text, byte cap) in place of the hand-written copies: the identifier pattern written 128 times, 23 client byte caps. No new dependency unless the shared set proves larger than a library; that would be logged in "Decided here".

**E2. Duplicates.** (Opus, after E3 in the same files)
- One per-member document store behind course progress, verse review and service learning; one client sync engine.
- One `longDate`; `set_student_service` folded into `update_student` with the old tool name kept as an alias.
- Learn is included: its redo is finished and on `main` (Daniel 2026-12-21; `/learn/chant` and the four-card front page), so `learn/progress-sync.ts` moves onto the shared engine with the other two.
- Offline saved work passes through these files, so the offline and replay browser suites are the acceptance check, on all three device projects.

## Not in this plan

Declined today: the privacy page, account deletion, data download, a reviewed mark for weekly guides, a web editor for per-student notes, a calendar file for families. Parked: notifications. Needs a GPU run, not code: word timing for the remaining 37% of verses. Needs people: the hand walk, the pilot, a printed booklet, whether Learn teaches. Daniel's call later: the Beta label. Roadmap: prayer recordings (2.1), generated chant (2.5).

## Decided here

- Failures go into a table and onto Needs you (decision 6); a paid monitor is not added, so there is no new cost.
- Migration numbers reserved: 0071 (A), 0072 (B).
- Holiday recordings fall back to the ordinary recording, then to "unavailable", never to anything generated.
- E1 goes before E2 and E3 so the simplification is checked by tests that no longer break on wording.

## Open items that wait on Daniel

1. Production database access for 0071 and 0072: run them from a session that has the operator file, or say how this session should get it.
2. Old remote branches may be deleted (Daniel 2026-12-21), but this session's GitHub access refuses branch deletion.
