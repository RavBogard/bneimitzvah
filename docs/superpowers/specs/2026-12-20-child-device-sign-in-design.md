# A child's device sign-in

## Settled decisions (Daniel, binding)

December 20, 2026, in session (`RULINGS.md`, "Decided 2026-12-20 (the full review)"):

- A child with no email of their own signs in with a one-time device code: a short code or QR that works once, within 15 minutes.
- The device then stays signed in as the child until the ceremony plus 30 days. Each device is listed and can be removed.
- The child's linked parent, an admin and the child's assigned tutor may issue a code.
- No password and no PIN.
- Already in force: accounts have no age gate (2026-10-27); anything about a student is visible only to that family and staff; no messages to real people beyond the four kinds of mail already sent.

High-stakes work (sign-in, sessions, cross-family isolation): an adversarial pass by a second agent before it is reported done, and migration 0070 applied to production by check, apply and verify before the code that needs it lands on `main`.

## What exists

Better Auth's `user` needs a unique, non-null email, and every request requires `emailVerified` (`src/server/access/identity.ts`). Sessions last 7 days and are never extended. A student row has no user; it is tied to an account only through `student_identity` → `role_grant` → `membership` → `user`, one live identity per student. Progress is keyed by student, so any way of acting as the student lands on the same marks. A parent can already practice with a child selected (`practice_context`); that stays as it is.

## Design

**The child's account.** The first code issued for a student creates, in one transaction, a user with a reserved address that cannot receive mail (`child-<random>@device.invalid`, `emailVerified` true, name from the student's first name), a membership, a student role grant and the `student_identity`. It is refused when the student is an adult, is disabled, or already has a live identity ("{name} already signs in with an account of {name}'s own"). The reserved domain is refused everywhere an address is accepted or mailed: email sign-in and codes, Google account linking, invitations, account requests, role requests, the mail sender itself (one guard in the sender, tested), and People shows "Signs in by device code" in place of an address.

**The code.** Ten characters from an alphabet without look-alikes (no 0, O, 1, I, L), shown in two groups of five, with a QR of `/device#<code>` (the code rides in the fragment, never in a path, query, log or referrer). Stored as a SHA-256 hash with the tenant, student, issuer's membership and role, `expires_at` (15 minutes) and `redeemed_at`. Issuing a new code for a student revokes that student's unredeemed codes. At most 5 codes an hour per student.

**Who may issue.** The same checks as acting on the student today: an admin; a parent with a live guardian link; a tutor with a live `tutor_student` link that passes the existing tutor rules (`lockStudentRelationship`). No fresh-sign-in requirement, consistent with invitations (2026-11-16). Each issue is an audit entry.

**Redeeming.** `/device` is a public page: "Enter the code from a parent, tutor or the rabbi", one field, no account needed. `POST /api/device/redeem` takes the code in the body, on the canonical origin only. On success, in one transaction: mark the code redeemed, create a `child_device` row (tenant, student, the child's membership, a hash of a new 32-byte device token, label, `created_at`, `last_used_at`, issuer), create a Better Auth session for the child's user, and set two cookies: the normal session cookie, and the device token (HttpOnly, Secure, SameSite=Lax, path limited to `/api/device`). Failures all return the same answer and the same timing class whether the code is unknown, used, expired or for another congregation. Attempts are capped per network bucket (the existing auth bucket, 10 failures an hour) and per tenant (200 failures an hour, after which redemption pauses for that hour and is logged as a warning).

**Staying signed in.** When the 7-day session ends, the page's existing session re-check gets a 401; for a browser that holds a device cookie it then calls `POST /api/device/resume`, which gives a new session if and only if: the device row is live, the student is not disabled, the student identity and grant are live, the membership is not disabled, and today is on or before the student's current ceremony date plus 30 days (computed at each resume, so a moved date moves the end). Resume rotates the device token. Any failure clears both cookies and shows the ordinary signed-out page with "Ask a parent, tutor or the rabbi for a new code."

**Removing.** Where codes are issued, the page lists the student's devices ("{label} · added {date} by {issuer's display name} · last used {date}") with Remove. Removing sets `revoked_at` and deletes that device's sessions in the same transaction. Disabling the student, revoking the identity or disabling the membership does the same for all of the student's devices. Sign out on the device removes that device.

**What the child's account can do.** Exactly what a student's account does today, and nothing that needs an address: no email sign-in, no account or role requests, no Claude connections, no email settings, no invitations. Account shows the child's name, "This device is signed in for {name}" and Sign out. If the family later wants the child on an email account, an admin revokes the device identity and invites the student as today; progress stays, since it is the student's.

**Where it lives in the pages.** A "Devices" block in the student's Setup part (admin, tutor) and on the parent's child page: "Set up a device for {name}" opens a sheet with the code, the QR, "Works once, for 15 minutes" and the device list. The sign-in page gains one link, "Have a device code?", to `/device`.

**Storage.** Migration 0070: `child_device_code` and `child_device`, tenant tables with forced row-level security, composite keys on (tenant_id, id), column grants to the runtime role, nothing to PUBLIC, the new audit actions (issue, redeem, resume-refused, remove), and a pinned `search_path` on any trigger function. No existing row changes. It also adds four cascade triggers on `student`, `student_identity`, `membership` and `role_grant`, so dropping the two tables alone would break disabling a student or revoking an identity: undo it with `scripts/sql/0070_child_device_down.sql` (DEPLOYING.md section 3.2).

## Attacks the review must try

Guessing or replaying a code; redeeming on another congregation's origin; a tutor issuing for a student no longer theirs, a parent for another family's child, a member with no link; issuing for an adult or a student with a real account; using the reserved address to sign in by email, by Google, by invitation or to receive any mail; a removed device resuming or keeping a live session; resume after the ceremony window, after disable, after the identity is revoked; device-token theft through any path other than `/api/device`; the code or token appearing in a log, URL, referrer or error; a child session reaching anything beyond student mode for that one student; cross-site requests to redeem and resume; the service worker caching either answer.

## Tests

Unit and Postgres tests for each rule above, an RLS test for both tables, an http-browser test of issue, redeem, resume, remove and the refusals, and one e2e of the `/device` page and the Setup sheet with synthetic data. Roles and test ids, not wording.

## Open items that wait on Daniel

- Migration 0070 on production: check, apply, verify, before the code lands on `main`.
- Whether the site should tell a parent, on the child page, each time a tutor sets up a device (the list already shows who added each one). Default: the list only.
