# Gap analysis: from public beta to a finished product

2026-12-21, reviewed at `467012b3` (the working branch and `main` are the same commit). Three reviewers read the code against the rulings: one on what each audience can do, one on engineering and operations, one on content, recordings and the course. I checked production's error log myself. Counts marked "from docs" were not re-measured.

"2.0" is read here as leaving beta: real families, tutors and other rabbis depend on the site, and it holds up without the lead watching it. The version number itself passed 2.0 in October.

Items Daniel has declined or parked are listed once, in section 7, and are not proposed again.

## Bottom line

- **The features are mostly there.** Every November gap for students and tutors that Daniel approved is closed. What a family needs in week one exists: invitation, sign-in (now including a child with no email), the assigned reading with Cantor Shermet's recordings, practice, lessons, the parent view, honors and the booklet.
- **The largest gap is that no real person has used it.** Five week-one paths have never been walked by hand, two sign-in methods were not exercised after the move to torah.centralreform.org, and the Learn method has never been tried with a learner.
- **Nothing tells anyone when the site breaks.** There is no uptime check, no alert, no report of browser errors, no branded error page and no documented way to restore the database.
- **Four decisions are Daniel's and block inviting families:** a privacy page, account deletion and data download, whether reminders stay off, and when the Beta label comes down.
- **Content is complete in coverage and unreviewed in substance.** All 60 weekly guides and 168 base guides are Claude's, none marked reviewed, and the weekly guides have no way to be marked.

## 1. Check first

Resolved 2026-12-21: Daniel had applied 0070, and an invalid device code sent to production was refused in the ordinary way, which needs the tables. The paragraph below is the finding as first written.

**Migration 0070 (child device sign-in) is not recorded as applied to production, and its code is live.** `main` deployed to production at 01:40 UTC today with the device pages. STATE says production is verified through 0069, and the spec lists applying 0070 under what waits on Daniel. Production's error log shows no failure from the device tables in three days, but no real parent has opened those pages, so that proves nothing. If 0070 is missing, a parent's page for a child and the `/device` page fail. This is the "never relaxed" rule (check, apply, verify before the code merges), so either apply and verify it or roll the device pages back.

## 2. Before the first real family

| Gap | What is there now | Size | Whose |
|---|---|---|---|
| A hand walk of week one | Never hand-checked: sign-in, practice with a child, the honors form, Run-through, the recordings list. Mobile Google and email sign-in not exercised since the address change. | Small | Daniel runs the session; lead fixes what it finds |
| Privacy page and terms | None exists. Accounts are open to children under 13 with no age gate. | Small to build | Daniel's wording |
| Account deletion and data download | No code. Better Auth's delete is switched off. | One area | Daniel's decision ("left for later") |
| Reminders and the weekly digest | Fully built (parent digest, student practice reminder, unsubscribe, daily job) and switched off. No tutor email exists. | Switch only | Daniel (messages to real people) |
| Error pages | No `error.tsx`, `not-found.tsx` or `global-error.tsx`. A bad link or a crash shows the framework's default page. | Small | Lead |
| System wording that reaches families | "Send the same request again", "Check what saved" in honors and save recovery. | Small | Lead |
| Dates for families | No calendar file for lessons, rehearsal or the ceremony. Never ruled on. | Small | Daniel to say if wanted |
| Device sign-in after the ceremony | A device child loses sign-in 30 days after the ceremony; every other student keeps sign-in, Learn and Study. | Small | Daniel (the two rulings disagree) |
| Holiday and maftir calendar | Whether CRC reads the traditional two-day list was never confirmed; maftirs that change by year are left out of the catalog. | Small | Daniel to confirm |

## 3. So it holds up unattended

Production's log for the last three days, read today: nine requests on public pages (`/read`, `/learn`, a share image) ran to the 300-second limit, and three requests failed with a database connection timeout. Nobody was told.

| Gap | Detail | Size |
|---|---|---|
| Uptime check and alerts | No health address. Failures and the three scheduled jobs are found only by searching Vercel's log by hand. Two "verify the next run" reminders in STATE are still open. | Small |
| Browser error reports | None. A page that breaks on a child's phone is invisible. | Small |
| The 300-second hangs | Public requests that never answer. Cause not yet known; needs a timeout on whatever they wait for. | Small to find |
| Database restore | Nothing written down, no restore ever rehearsed. Down scripts exist only for 0070. | Small |
| CI does not gate production | Vercel deploys every push to `main`; green is the lead's habit, not a rule. 7 of 18 runs failed on December 20. | Small |
| Security headers | Pages send only `X-Frame-Options`. No content security policy, referrer or permissions policy. | One area |
| Dependencies | `better-auth` and `next` are behind; 7 audit findings, three with ordinary fixes; the zod one needs a breaking `@vercel/blob` upgrade. | Small |
| 13 trigger functions | Still without a pinned `search_path`. Needs a production migration. | Small |
| Rate limits | Present on sign-in, device codes, translation and `/api/public/`. Not on signed-in writes, the Claude connection or the honoree route. | Small |
| Accessibility check | Good groundwork (labels, keyboard tests, reduced motion, Hebrew contrast) but no automated accessibility pass in CI. | Small |

## 4. Recordings, the course and content

| Gap | Detail | Status |
|---|---|---|
| Holiday trope in the reader | A student assigned a High Holiday reading hears ordinary trope verse by verse. Shermet's holiday and Megillah recordings (601 items) play only in the Recordings library. | Open; one area |
| Word timing | 63% of baseline verses have it (from docs). Elsewhere word taps and Learn's exercises are unavailable. | Open; a further timing pass |
| Verses with no Shermet recording | 160, filled by PocketTorah where it exists (from docs). | Open; small |
| Learn to chant | The redo is finished and on `main` (Daniel 2026-12-21). The new path is Torah only, 11 lessons. Haftarah is in the older course. Rare signs, aliyah and book endings, maftir and reading from the scroll have no lessons. | Open; Daniel to say if wanted |
| Whether Learn teaches | Never tried with a learner. The comparison protocol is written and waits for the pilot. | Daniel |
| Service course audio | 22 lessons play Shermet. Evening and Havdalah have none. Daniel's own recordings are the 2.1 plan. | Roadmap 2.1 |
| Weekly guides | 60 guides, 787 sources, none reviewed and no reviewed mark exists. Corrections go through Claude one portion at a time. A Guides-page review was declined, so the open question is only whether a reviewed mark is wanted. | Daniel |
| Base guides | Six flagged as sensitive are still unread. | Daniel |
| Per-student notes | Editable only through Claude. If the connection is down the rabbi cannot write them. | Daniel ("left for later") |
| The booklet on paper | Never printed and checked. | Small; Daniel or a tutor |
| Generated chant | Nothing can serve it, and tests enforce that. The engine makes scores; there is no voice. | Roadmap 2.5 |

## 5. Other congregations

A copy works today, by hand: about 28 settings, a database set up step by step, each migration applied by the forking rabbi. Still open: the calendar and time zone are CRC's (Chicago is written into nine files, and Israel's calendar exists in the code with no way to choose it), the guide export fails outright above 4 MB, and Cantor Finkel's tracks have no kit. A scripted setup would be several pieces of work and is worth it only when a second rabbi after Kol Emeth asks.

## 6. Code and process

- **Simplification from the November review, still open:** the hand-written validators (the same identifier pattern is written 128 times), three copies each of the progress store and the sync engine, 51 tests that read migration text, 19 tests that read source as text. The code is about 75,000 lines, up from 64,000.
- **Tests that find wording** (about 830 locators) break on every copy change, which is most of December 20's red runs. The four named flakes are still listed.
- **Records:** `package.json` says 0.0.0, the last tag is v2.2.0 from October, there is no change list, README and PRODUCT.md describe the product of two months ago, and 141 remote branches are older than December.
- **Leftovers:** the change history is written in 23 places and nobody can read it; two unused settings fields; two Vercel variables Daniel was to delete.
- **Stale ruling line:** RULINGS says the practice-history clean-up is not run by any job. It has been scheduled since November 21. The line and "Unclear" item 7 should be corrected once a run is confirmed.

## 7. Already decided, not proposed here

Declined: word and topic search; a page for other rabbis; a Guides-page review of weekly guides; keeping stars and chosen verses with the account; streaks, scores and leaderboards; student recordings and a microphone; a cross-student practice list, a Claude status tool, a tutor's private line and a dated timeline; weekly verse assignment; bulk invitations; haftarah and festival guides on the reading page; a translation picker; visible transliteration.

Parked: notifications. Roadmap: Daniel's prayer recordings (2.1); voice work and generated chant (2.5).

## 8. Suggested order

1. Settle migration 0070 today.
2. One piece of work for "it tells us when it breaks": error pages, browser error reports, an uptime check with alerts, the 300-second hangs, CI gating production, a rehearsed restore.
3. Daniel's four decisions (section 2), then build what he chooses: the privacy page, deletion and download, reminders on or off.
4. The hand walk with synthetic accounts, then the family pilot when Daniel says.
5. Holiday trope in the reader and the remaining word timing.
6. Security headers, dependencies and the trigger migration as one piece.
7. The Beta label comes down when 1 to 4 are done and the pilot has run. That is Daniel's call.
8. Simplification and test locators, one area at a time, alongside the rest.

## Open items that wait on Daniel

1. Is "2.0" leaving beta, as read here, or something larger?
2. Privacy page wording, and whether accounts get deletion and data download before families arrive.
3. Reminders and the weekly digest: on for the pilot, or still parked?
4. A device child after the ceremony: keep sign-in like other students, or end at 30 days?
5. A reviewed mark for weekly guides, and a web editor for per-student notes.
6. A calendar file for families.
7. The two-day holiday list and year-varying maftirs.
