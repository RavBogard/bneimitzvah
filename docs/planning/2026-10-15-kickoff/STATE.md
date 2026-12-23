# State — CRC Torah

Updated 2026-12-23. This file is replaced, not appended: it says where the work stands today, in about a hundred lines. The full log up to 2026-11-16 (gate lines, merges, migrations, walk findings) is unchanged at `docs/archive/STATE-through-2026-11-16.md`. Daniel's binding rulings are indexed in `docs/planning/RULINGS.md`; `MISSION.md` beside this file is still the authority. Historical plans, returns and reviews are under `docs/archive/` with their old folder layout.

## Wording pass, December 23

Daniel renamed the Sources toggle "Picked for this portion" to "Highlights", approved a shortlist from a read of every visible label, then asked for the leftovers too. Live on main at f507e02e ([CI](https://github.com/RavBogard/bneimitzvah/actions/runs/51261503494) green). Wording only; no behavior, data or migration.

- **Reading page:** Highlights · All sources (was "Everything linked"); "Themes" (was "Threads to take up"); "Aliyot"; "Read this verse in context"; "Most discussed verses"; "Show commentaries" (was "Study notes"); "Practice this verse" (was "View … up close"); the player's menu is "Verse or word" (was "Practice"); "Practice translating" / "Done"; "Whole portion"; "Letters only" in the tikkun menu; "Extra line spacing" on the print sheet; "Hasidic" in both source views.
- **Signed-in pages:** "student" for "learner"; "link request" everywhere, the approver email included; "Reading needs review" and "Review the reading"; "No service time yet"; "Verses {name} knows"; Run-through marks are "Got it" / "Still working"; a student's parts are "Your parts" / "{Name}'s parts", with "Parts you lead" inside; "Remove tutor"; "the site" or "this page" for "portal" and "workspace"; the messages that read like code (child practice, reading editor, honors groups, service card, word card, honoree page) rewritten in the house voice.
- **Beit Mitzvah:** every line a student, parent or honoree guest can see says "Beit Mitzvah" where it said "ceremony" (parent week line, emails, honors form and printout, practice calendar marker, reading and service status lines). Pages only staff see keep "ceremony", the tutor's reading editor and student setup included.
- **Guides page:** one vocabulary by what readers can see. Study guide: Published · reviewed, Published · not yet reviewed, Hidden; buttons Publish and Hide. Portion summary: Published, Needs approval, Hidden; Approve stays, a published one has Hide and an unapproved one has Discard. Discussion: Published, Hidden. The import page says "hidden until you publish them". Stored values and the MCP's words are unchanged. The staff guide line ends "· edit through Claude".

Decided here (lead): "link request" is the term, not "account request", because everyone who signs in already has an account. The TorahHeatMap line stays as its only credit ("Link counts from TorahHeatMap."). The tutor's search is "Find someone to tutor", because "Find a student" is the roster search on the same admin page. "Show commentaries" rather than "Commentaries", which is the chooser beside it. "Verse or word" rather than "Play" for the player's menu, which sits beside the play button. The word card's CC BY change note reads "Adapted to show details for the chosen word." New test ids `sources-all`, `practice-verse`, `translate-drill-toggle` and `drill-end` replace wording locators.

Open: whether tutors should read "Beit Mitzvah" too on the pages they share with admins.

## Gap analysis and plan, December 21

[Report](../2026-12-21-gap-analysis/REPORT.md) and [plan](../2026-12-21-gap-analysis/PLAN.md). Daniel's answers are in `RULINGS.md`, "Decided 2026-12-21": code only, no human testing yet; build every wave and deploy at will.

**Live on main at 133cc28a** ([CI](https://github.com/RavBogard/bneimitzvah/actions/runs/50745783817) green; production checked: pages answer with the new headers, an unknown address is a 404, no runtime errors in the hour after):
- Holiday melody: a reading whose occasion is a High Holiday plays Cantor Shermet's holiday recording with "High Holiday melody" beside the credit. Reachable today only on Rosh Hashanah's second-day reading (Genesis 22:1-19). 592 holiday and Megillah verses are mapped; the Reform passages (Genesis 1, Deuteronomy 29-30) are not in the reading list and the reader cannot open the Megillot yet. Four Karaite tracks without boundaries were removed.
- Learn: a haftarah track (12 lessons and a return verse) and seven rare-sign lessons on the chant path. "The end of an aliyah" and "The end of a book" are in the repo with `"held": true` in `lessons.json` until someone listens to Genesis 11:32, 25:18, 50:26 and Exodus 25:8 for a closing cadence.
- The 300-second hangs: a failed BEGIN never returned its connection and the pool close waited forever. Pools close within 2 seconds, a failed BEGIN is retried once, every route has a `maxDuration`.
- Security headers on every page (nonce policy on signed-in pages, `'unsafe-inline'` on the prerendered public pages), `better-auth` 1.7.31, `next` 16.5.3, the audit fixes that needed no major upgrade, rate limits (600 writes per account per 10 minutes, MCP 300 a minute per connection, honoree guests 120 per 10 minutes per network).
- "Your plan" on a child's page stays as the person left it when readings arrive late. Plain wording in honors, blessing links and pronouns. `account_approver` ends with the tutor grant.
- Tests: one database catalogue test in place of 42 migration-text tests; six flaky browser tests fixed. CI also runs on every push to main.
- Version 2.3.0 in `package.json`, `CHANGELOG.md`, README and PRODUCT.md rewritten. No tag made yet.

**Built and reviewed, waiting on production migrations.** Migrations run from the hand-started "Migrate production" workflow (`.github/workflows/migrate.yml`, `scripts/db-migration-status.mjs`), which reads `DATABASE_MIGRATION_URL` from a GitHub Environment named `production`. On December 21 its check found the secret empty; Daniel has been asked to add it. Order, each checked, applied and verified before the next merges (applying 0073 before 0072 would make the migrator skip 0072 for good):
1. 0071 (file on main). Then merge `build/reliability` minus what is already on main: failure record, Site health card on Needs you, error and not-found pages, browser error reports, `GET /api/health`, cron run records.
2. 0072 (file on main). Then cherry-pick 813dbbb8 and 43ac1558 from `build/security`: a device child stays signed in after the ceremony, 180-day idle limit, tutor-made devices end with that tutor's assignment. Then two small follow-ups from the delta review: reversing "ceremony done" ends the devices of tutors with no live link, and the browser stops retrying a refused device token.
3. 0073 on `build/congregation-settings` (time zone, calendar and cycle as settings on a copy, hidden and refused on CRC; export trimming). Before merging: add `pg_temp` to `portal_tenant_settings_valid`'s search path in 0073 (line 5) and set its journal idx to 72.

**Not started:** wave 3 (validators, then the duplicated stores and sync engines), held until the three parked branches land because it touches the same files.

**Known follow-ups:** `goChild` in `tests/http-browser/reading-nav.ts` asks for the shelf up to three times because a navigation after Done can bounce the page back to the child; find the bounce and remove the retry. About 800 wording locators remain in the browser suites, most of them fixture data. `@vercel/blob` stays at 2.8.2 (two audited scripts pin it), so the zod advisory is open. What in `better-auth` 1.7.31 delays the student page's reads is not known. No Postgres 18 `pg_dump` here, so the restore in `DEPLOYING.md` section 8.2 is unrehearsed. Old remote branches may be deleted (Daniel) but this session's GitHub access refuses it.

**Decided here (lead):** no deploy hook (it builds the branch head, not the tested commit); tutor-made devices end with the assignment; the two endings lessons are held; CRC does not see the calendar and time zone settings.

## First visits and production checks, December 20

Daniel approved the first-use work through deployment. See the [two independent assessments](../../../.impeccable/critique/2026-12-20T15-58-28Z__src-components-portal-public-reading-view-tsx.md). Keep the four reading tabs. Make reading possible before choosing a range and explain the action on each tab. Use My Readings at all widths. Separate learning resources from passage preparation. Use one setup link for a new student so adult learners are never told they need a parent invitation.

[Family trial](../2026-12-20-first-visit/PILOT.md). Synthetic accounts only for software checks. Daniel runs the real session. No family contacted.

The public morning service returned 503 with no active text. Imported only the pinned public Shabbat Shacharit feed edfef85 through scripts/import-course-text.mjs. Verified one active build and all 21 requested units with nonempty lines. No prayer text in the repository.

Schedule preview, December 20. Vercel called the deployment hostname and was rejected before authorization. Only approved scheduled job paths may use that production authority with scheduler credentials. Notifications are disabled with no pending deliveries. No eligible practice events or days through the next sweep. Of 20 upcoming linked ceremonies, 15 matched the stored details and five would send for the first time. Daniel reviewed the preview and approved restoring the existing music sync for those five and future eligible ceremonies. All three jobs stay on their normal schedules. Verify the next scheduled runs in Vercel.

## Read and Sources, December 20

Daniel approved the [commentary design and release](../../superpowers/specs/2026-12-19-verse-commentaries-design.md). In `public-reading`, Read opens selected Sefaria works beside each verse and keeps extra choices in session. Guide picks and their editorial attribution belong in Greatest hits. Sources also has Explore all. Its starting points use the numeric TorahHeatMap snapshot in `lib/readings/attention.ts`. Current citations and credits come through the public shelf. No account schema, Chant or tenant changes.

The first release passed all 15 checks and live checks on Bo. All 70,152 counts matched the pinned import. The [follow-up](https://github.com/RavBogard/bneimitzvah/actions/workflows/ci.yml?query=branch%3Acodex%2Ffinish-deploy-1220) adds preview without selection, bilingual name matching, finding one work across a passage, and progressive access to long citation lists. Check Exodus 12:20 in Midrash for 216 citations from a single work. The public response still enforces metadata limits. The spec records how to refresh the snapshot.

Calendar check on December 20 found only paired readings in the next 66 Shabbatot. For the separate named portions, the annual divisions in `lib/readings/standalone-portion-aliyot.ts` match Hebcal for [Matot](https://www.hebcal.com/sedrot/matot), [Masei](https://www.hebcal.com/sedrot/masei), [Nitzavim](https://www.hebcal.com/sedrot/nitzavim) and [Vayeilech](https://www.hebcal.com/sedrot/vayeilech). The rows carry no date. A calendar match still takes precedence.

## Learn to chant Torah, December 19

[Research](../../superpowers/research/2026-12-19-torah-chanting.md) and [plan, listening notes and comparison protocol](../../superpowers/plans/2026-12-19-torah-chanting.md). Daniel asked for the full implementation. The public /learn/chant path uses eleven existing Torah course IDs. Start with Exodus 25:8, try the ending in Genesis 42:26, then return to new words in Numbers 33:5 after three days. Word replay, letters only and passage preparation support independent attempts. Reference courses and progress remain available. No microphone, new score or generated audio.

Integrated on codex/torah-chant-research-1219 with the December 19 site work. Checked all 35 guided steps and both return steps against live text and timing metadata. Confirmed timed human playback and Hebrew highlighting in a local browser. Software checks do not establish learning. Next educational check is a live, equal-time comparison with simple replay when Daniel starts the family pilot.

## The whole-site rethink, December 20

[Plan](../2026-12-19-whole-site-rethink/PLAN.md); rulings in `RULINGS.md`, "Decided 2026-12-19 (the whole-site rethink)". Specs: one reading page, one menu, signed-in homes (`docs/superpowers/specs/2026-12-19-*`). Daniel approved all four steps. Live on main:

- **One reading page.** `/read` shows every reading with tabs Overview · Sources · Read · Chant (haftarah and holiday readings: Read and Chant). The tab is in the address (`step=`); `lens=lein` opens Chant; a saved reading opens on Chant. On a phone the verse list is behind a Verses button.
- **One menu.** This week · Readings · Learn · My Readings (or Sign in), plus Program for staff and tutors: the site bar from 1000px, a labeled bottom bar below. Program: admin has Needs you (`/workspace/admin`), Students, People, Guides, Settings; a tutor has Students (`/workspace/tutor`), Link requests, Claude connections. Account holds only personal things. `/workspace/more` and `/admin` redirect.
- **Signed-in homes.** Each role's student page (`/mine/reading`, `/mine/child/[id]`, `/workspace/tutor/[id]`, `/workspace/admin/students/[id]/reading`) is a short hub of cards (Reading, Lessons, Service, Honors, Setup by role, Print booklet); a part opens on the same address with `?part=` and a way back; old anchors and `?tab=` links land on the matching part. The assigned reading wears the four tabs; Overview, Sources and Read get only the passage's kind and reference. My Readings shows one dismissible first-visit line per role (`crc-torah:first-visit/v1`, device only). View as shows the real page bodies under "Viewing as a {role} · Return to Program". Adversarial review passed (wrong-student reach, address parameters, public components, View as, chant gate, role data).
- **Weekly home additions:** verse commentary buttons, a word card on tap, `passage=` links with "Copy link to this passage", "Print with starred sources", week arrows and All portions, dark mode on the weekly home. Chosen verses and stars stay on the device (Daniel refused the account migration).
- **Small gaps:** the honoree link offers "Hear the blessings"; the weekly guide and an approved summary are in the offline pack; Claude can invite a family (`invite_family`), and the consent line says so; Email settings shows only while email is offered.
- **Content:** all 60 regular readings have a fuller guide in `src/server/guide-admin/weekly/<slug>.json` (787 sources), served by `GET /api/public/weekly-guide`, labeled as written by Claude and not yet reviewed. Register a new or changed file with `node scripts/weekly-guides-register.mjs`.

**Weekly-guide corrections.** Daniel approved completing the release. The admin tools `get_weekly_guide`, `save_weekly_guide`, `clear_weekly_guide_correction` were integrated from `claude/claude-tools` (fb547d83 and 65f962af). Saving or clearing requires an attended session with study consent. A saved guide is public and clearing it restores the file. The migration and authority checks passed on a temporary database and an independent reviewer checked the access rules. Migration 0068 was applied and verified before release. Never edit a real guide as a smoke test.

**Site polish.** Learn now links directly to Recordings where offered. The service course and trope chart were already linked. This release addresses the narrow phone menu and light paper on dark devices. The browser suites have intermittent failures in reading exploration, chant playback and the practice calendar. Check each failure on its merits. Later, each needing Daniel's decision: word and topic search, calendar choice for other congregations, account deletion and data download, a web editor for per-student notes. Not walkable with synthetic data, so worth a hand check: sign-in, practice with a child, the honors form, Run-through, the recordings list.

## Admin link and print options, December 4

Daniel asked for an easier way into the admin console and for trope colors and a side-by-side tikkun on the print sheet. Both changes are on main.

- **Admin:** superseded on December 20 by **Program** in the one menu; `/admin` redirects to Needs you. The link still follows a per-browser hint that grants nothing.
- **Print sheet:** Languages gains **Tikkun, side by side** (Torah only: pointed text on the right, the scroll's letters on the left, no English) and a **Trope colors** checkbox (the reading page's phrase fills; needs vowels and trope). Both live in the address (`show=tikkun`, `colors=on`) and in the Claude print tool's format.

Decided here: trope colors are off by default on the sheet, so existing links and black-and-white printers print as before (the booklet keeps color by default). A haftarah is not offered the tikkun, as on screen; a link that asks for one prints the Hebrew alone. In a tikkun "Letters only" is not offered, since the scroll column already is that.

## Claude connection, November 29

The portal MCP now also answers the 2026-07-28 revision of the protocol next to the three earlier ones, and tells a connecting client about itself through `server/discover` without a sign-in. Every other call still needs a signed-in staff member. Tools, results and access are unchanged. Decisions are in `docs/planning/2026-11-29-mcp-2026-07-28/DECIDED.md`; the auth and transport change had an adversarial pass and one fix round.

The same release fixes three browser-test failures that came from the reading page moving while a test clicked: the staff setup list, the student's lines and the reading player now say they are busy until their reads answer (`readingSettled` in `tests/http-browser/reading-nav.ts` waits for all three), and fourteen suites open the student's reading at `/mine/reading`. Nothing a student sees changed.

Production runs [1194ae03](https://github.com/RavBogard/bneimitzvah/commit/1194ae033e7a110ca12f99ec7aed2af2020f8895). All [15 CI jobs](https://github.com/RavBogard/bneimitzvah/actions/runs/46285197772) passed. Checked live: a call with no sign-in is refused, and `server/discover` answers with the four supported revisions. No migration. Not started: structured results, two-call confirmation on outward-facing tools, and sign-in registration by URL.

## CRC Torah and translation, December 20

[75a57a58](https://github.com/RavBogard/bneimitzvah/actions/runs/50630177698) passed 15 checks. Verified the long source list, preview, Rashi navigation, separate portion divisions and Recordings in production. Applied 0068 with forced tenant isolation and checked the ledger. Weekly guide corrections are available to authorized admins. A family trial remains open.

GATE December 20. [All 15 checks](https://github.com/RavBogard/bneimitzvah/actions/runs/50636924027) passed for 5ea9ac31. Applied 0069 and verified both new tables have forced tenant isolation. Updated the existing Google web client, preserving every previous entry. With zero live invitations, honoree links or pending deliveries, switched production BETTER_AUTH_URL to https://torah.centralreform.org and rebuilt. Verified desktop Google sign-in and a live translation, six fixed alias redirects, API rejection on aliases, the worker origin, audio, MCP metadata, sitemap, manifest and social previews. Device-only data stays with its origin. Claude clients need to reconnect at https://torah.centralreform.org/api/mcp. See the [switch checklist](../../archive/planning/2026-10-22-crc-torah-cutover/RUNBOOK.md) for rollback.

The Vercel AI Gateway project budget is $1 a month. Signed-in readers can request short untranslated public-domain or CC0 source segments. New attempts have limits of 4 per minute and 15 per day per reader, 60 per day and 500 per month for CRC. Gateway failures count. A cached translation costs no new generation. The first production test missed a warning in Haamek Davar on Exodus 10:1. GPT-4.1 with commentary-specific instructions handled the phrase and a separate synthetic legal distinction correctly. Keying the cache on the model and instructions prevents stale answers after changes.

Search and sharing, December 20. 4eadd27a passed 15 jobs. Verified all 68 sitemap URLs are public, all seven public pages are indexable and private routes stay noindex. A query on /home keeps it out of search.

All 12 legacy image redirects passed. The image was visible on the existing post after reload. Facebook retained the old label and rejected its attachment refresh. New Torah previews worked.

Mobile Google, email sign-in and external Claude reconnection were not exercised at cutover.

### Entry behavior, November 25

Daniel ruled that arriving at torah.centralreform.org opens this week's parashah in the Study view, for everyone, and that beitmitzvah.centralreform.org keeps the front door (`RULINGS.md`, section 1). The rule is in `src/lib/navigation/canonical.ts` and follows the host a request arrived on: the torah host's `/` redirects to `/read?lens=study`, both before and after the cutover. The front door is also served at `/home`; an arrival at beitmitzvah or another alias lands there. Offline, the worker sends the torah origin's `/` to Study. Other congregations' copies are unchanged.

Decided here: the installed app still starts at `/`, because the manifest is linked on beitmitzvah too. "Check my access" and the approved and linked account emails go to `/mine`, and "Check account and sign in again" goes to `/account`, since `/` on torah no longer shows account status. No e2e opens the torah host; the built-server test `tests/http-browser/canonical-navigation.test.ts` covers both arrangements. [CI](https://github.com/RavBogard/bneimitzvah/actions/runs/45691727943) passed after two flakes were fixed: `tests/http-browser/service-ecosystem-ui.test.ts` read the body of a response that starts a navigation, and `e2e/visual-system.spec.ts` measured headings before the front door finished loading. The `service-learning-ui` flake noted below is still open.

## Copies for other congregations, November 23

Daniel ruled that the recording permissions cover non-commercial use by other synagogues, and that the guide export may carry guides not yet reviewed, labelled. Both are in `RULINGS.md`. On a copy, Cantor Shermet's and Hazan Rotem Cohen's recordings now play with no setup (`CANTOR_RECORDINGS=false` turns them off); Cantor Finkel's tracks stay CRC only until they are packaged from the private store. Share guides has "Include guides not yet reviewed"; those guides are marked in the file and in the importing rabbi's preview, and arrive held like every import. An older copy refuses a file that carries the mark. Adversarial review of the export passed. [CI](https://github.com/RavBogard/bneimitzvah/actions/runs/45106734501) passed on the second attempt: `tests/http-browser/service-learning-ui.test.ts` ("retains choices after an uncertain confirmation") failed once after 32 seconds and passed on re-run, a flake still to fix. Not yet done: the 4 MB export cap throws instead of trimming, and Finkel's tracks need a kit. The first rabbi to use this is at Temple Kol Emeth, Marietta; Daniel sends her the guide himself.

## Account display names, November 21

People can edit their own display name from Account. Congregation admins can edit it from People or Tutors. The name belongs to the account in that congregation. Ceremony roster names remain separately editable in the student’s details.

## Saved-reading editing, November 21

Daniel approved one **Edit** button on a personally saved reading. **Change verses** opens the existing selection, and **Edit name and date** opens the details form. Daniel deferred changes to child sign-in until a later evaluation.

## Feature gap release, November 21

All six milestones in the [approved plan](../2026-11-20-feature-gap-analysis/BUILD-PLAN.md) are live. The [feature gap analysis](../2026-11-20-feature-gap-analysis/REPORT.md) records the original findings. Tutors see recording coverage and credited voices. A child learning through a parent keeps their own progress. Coursework and assigned Practice credit one Chicago calendar day, including saved work synced later. Adults can resume privately marked verses in a dated reading. Service lessons credit the exact assigned part, and staff can resume setup from current records.

Production runs the application from [dbde6cfa](https://github.com/RavBogard/bneimitzvah/commit/dbde6cfae950278f02edb9c21aeab577318a8062). All [15 release checks](https://github.com/RavBogard/bneimitzvah/actions/runs/44875577478) passed. Database migrations 0062–0066 and row-level policies were verified. Production registered the daily retention job for 11:43 UTC. Canonical-site checks used synthetic student, parent, tutor, admin and reading data. Installed-browser tests exercised offline completion, account and child changes, and replay. A real-family pilot remains Daniel’s decision.

## Usability release, November 20

The [release note and acceptance walkthrough](../2026-11-20-usability/RETURN.md) cover playback, immutable shared passages, course return, staff decisions and family recovery. The [baseline review](../2026-11-20-usability-review/REVIEW.md) records the original issues. The first release, `b4a8d2b4`, passed all 15 [CI jobs](https://github.com/RavBogard/bneimitzvah/actions/runs/44852147763). Daniel approved removing the floating playback bar. The verse controls now belong beside the selected verse. He also approved an explicit command to play a whole assigned aliyah through its last verse and chose to keep the existing lesson note types.

The floating bar removal shipped at `9c94abce`. Whole-aliyah playback is live at `1c9e2eff` for assigned Torah readings with saved divisions. The phone regression covered nonconsecutive verses, the final verse, pause, resume, stop and a missing recording. [Inline playback checks](https://github.com/RavBogard/bneimitzvah/actions/runs/44858748871) · [Whole-aliyah checks](https://github.com/RavBogard/bneimitzvah/actions/runs/44860353003)

Daniel approved starting the tutor lesson sidebar collapsed and placing Close in the upper right across practice and editing screens. Shared Practice is the screen for teaching together. Students and linked family can still read saved lesson summaries in their own workspace.

## Released and live

**Additional recordings, November 20 release candidate.** The `codex/karaite-finkel` branch adds 110 Egyptian Karaite recordings by Hazan Rotem Cohen and 300 CRC teaching tracks by Cantor Josh Finkel as optional full recordings. Shermet remains the default for verse practice. Four Karaite tracks have unresolved passage boundaries. Twenty-two prepared Finkel clips with speech flags remain private. The 300 selected performances have tag-free public derivatives with identical decoded audio (`45f828e1`), totaling 189 MB in the existing private store. The legacy copies remain private. Explicit device saves last 14 days. Daniel closed the search for additional traditions after reviewing the listening options.

- **Site:** https://torah.centralreform.org is canonical. The previous host sends visitors to /home and public share cards to their matching images.
- **Product name and state:** CRC Torah, in public beta since v2.0.0: "Beta" label in the header, `PUBLIC_INDEXING = true` in `src/lib/site/indexing.ts`. No real families have been invited; the pilot waits on Daniel ("I'll say when").
- **November 20 production releases:** `c247ba7f` introduced the complete Shermet collection, `87005a17` set the faster teaching pace, and `3b50f002` completed the timing and speed-menu release. The combined tutor, learner and Guides release is live at `7ec26e38`. All 15 CI jobs passed and independent reviewers signed off. The last tag recorded is v2.2.0 (2026-10-28).
- **What is in it:** public reading (Lein, Study, Learn to lein, the trope chart, print sheet), every signed-in person's shelf of readings, the student's assigned reading with Shermet and PocketTorah audio, Got it marks, tutor notes and lesson log, practice calendar and visibility, family honors and honoree links, the service course (Shabbat morning, evening and Havdalah; linked for students as "Learn the service"), base study guides for all 168 catalog keys, portion summaries, the per-student booklet, the admin's This week, Students, People, Guides and Settings, the portal MCP for staff, Maven intake, the music-card details sender, and guide export and import for other congregations.

- **Cantor Wendy Shermet, Temple Israel, Omaha.** CRC public and shared readings, assigned practice, and offline saves prefer her recordings. All 8,153 decodable public source files are represented. They cover 7,315 of CRC’s 7,475 baseline verses (97.86%) plus 119 verses for custom readings. The library includes 778 supplementary items. The completed GPU pass qualifies 4,786 verses for word practice, covering 61,262 sung words. All 110 curriculum verses have full performances and 72 qualify for word practice. Live checks verified first-tap Torah and haftarah playback, a timed word, a service blessing, byte ranges, both relative speed directions and the largest library recording. Shermet’s displayed 1× uses 125% of her recorded tempo with pitch preservation. [Implementation and source evidence](../2026-11-20-shermet-recordings/PLAN.md)

- **Tutor, learner and Guides workflows:** public entry offers Study Torah, Learn to lein, and Practice a reading. Tutors can share a student and set that student's aliyot. Student Practice opens the same aliyah reader with private tutor panels omitted. Optional pronouns, private tutor-spoken clips, installed-app offline practice, and Guides Release and Hold are live. The production smoke checked the new homepage, service worker build, anonymous access controls, Guides routes and Shermet audio. [Tutor and learner plan](../2026-11-20-tutor-and-learner/PLAN.md) and [combined CI](https://github.com/RavBogard/bneimitzvah/actions/runs/44827813695).

## In progress

- **Study guides:** every catalog key has a published base guide, origin claude, not yet reviewed. Daniel marks guides reviewed as he reads them. The ones flagged as sensitive for his read: yom-kippur-mincha (Lev 18), achrei-mot, i-samuel-15 (Zachor), ezekiel-37, nasso, behar. Plan: `docs/superpowers/plans/2026-10-28-replacing-the-study-guide-booklet.md`.
- **Another congregation's own copy:** `DEPLOYING.md`, the fork identity work, cantor recordings on copies and the full guide export are merged; see "Copies for other congregations" above. Plan: `docs/planning/2026-10-30-second-congregation-copy/PLAN.md`.

## Shipped 2026-11-16 and 17

Review: `docs/planning/2026-11-16-project-review/REPORT.md`. Decisions: `RULINGS.md`, "Decided 2026-11-17".

- **Removed:** the spent release-migrate operators, student recordings, the voice experiments in `trope/` (no Python left), the Finkel review page, the old reference player, students' "My translation" and the tutor's translation-draft email, the CSV roster upload, the roster Google Sheet and its cron, the retired "I read this" route, the saved-reading "Yours" translation row, the unused CSS. Every table stays; no migration was written.
- **Students:** their own reading first on the front door; one named next step that opens Up close at the first verse not marked Got it, then Run-through; "Learn the service" linked; Run-through and step-by-step verse preparation from the reading; plain wording in save recovery and service parts; dead ends fixed; sign-in help matches the email.
- **Tutors:** an Aliyot block with "Mark Aliyah n solid"; "Since your last lesson" at the top; staff cards read "n of m solid · n got" and Behind follows the tutor's Solid count once the tutor has assessed anything; practice dots count the same last seven days everywhere; "Go to verse" in place of "Change".
- **Admin:** More, then Guides lists study guides, discussions and portion summaries, shows versions, withdraws discussions, and approves or withdraws summaries. Release and Hold for study guides shipped November 20.
- **Sign-in rule:** assigning an existing tutor, inviting a parent, student or tutor, and Send again no longer need a sign-in under 15 minutes old, on the web or through Claude. Everything else that needed one still does. Adversarial review passed.
- **Failure log:** one redacted line per unexpected server failure (`server.failure`: request id, method, route, site, level, error class, SQLSTATE, code-location stack). Expected degraded states (an upstream text source or cache unavailable) are `warn` on stdout; the rest are `error`. Two adversarial passes. Rules: `src/server/logging/redact.ts`.
- **Structure:** one ordered route table in `src/server/http/dispatch.ts`; services are built only when a handler first asks for one (`once(...)` in `src/server/runtime/composition.ts`); the tenant host directory is read once per request.
- **Session re-checking (C2):** the signed-in pages read the session once on opening and once on coming back to the tab (`src/components/portal/workspace/session.ts`); every refused request (401, 403, 404) clears the page through one handler. A session read that fails without a refusal leaves the session unconfirmed and nothing is sent or loaded until a read confirms the same person (`session-gate.ts`). Adversarial review and a delta pass. Accepted trade-off: when only a relationship is removed (a tutor's link, a guardianship, "Stop child practice", an adult changed to child) and the person stays signed in, what is already on screen stays until that person's next request for the student, a reload or Refresh. A revoked tutor now sees "Access has changed" with "Check access again".
- **Process:** docs archived (350 files), `RULINGS.md` and this short STATE, CLAUDE.md replaced, CI on Linux only and skipped for docs-only pull requests (never-in-repo still runs), Next.js 16.4.6, American spelling. Models: Fable leads, Opus builds and reviews, Sonnet only for bulletproof mechanical work; two or three agents at a time.

## Next, in order (REPORT section 6)

1. Dead weight still to clear: one catalogue test in place of the 38 frozen migration tests, the source-grepping tests.
2. Verify setup with staff in the pilot. The post-add action now opens the existing checklist.
3. Structural simplification, one area per change (Daniel 2026-11-17: no fixed launch date, simplify now): C3 the hand-written validators, C5 the triplicated code and the note-save coordinator now that it serves notes only.
4. The parts of C6 Daniel asked to have proposed in detail: open reference audio served openly, fewer confirm steps and replay receipts, the second-congregation plumbing (scope only).

Small known follow-ups:
- The admin pages (accounts, relationships, invitations, settings, connections, guide admin) still show a refusal as an inline message only; their next read replaces the content. Route them to the workspace refresh when next touched.
- Thirteen older trigger functions (migrations 0022, 0023/0024, 0026, 0042, 0044/0055, 0049, 0052) resolve table names without a pinned `search_path`, the weakness fixed for 0058's trigger during its review. Pin them all in one later migration.
- The per-transaction `pg_roles` audit is 2 of a signed-in read's 11 queries; left as is (running it once per cold start would need a periodic re-check).
- The Tutors page's "Remove as a tutor" and the tutor hand-over leave `account_approver` live on the revoked grant, so a re-granted tutor cannot be designated an approver again (Low). Fix through a shared data helper.
- Identifiers still spelled the British way (`practisedDays` on the wire, `since-practised` test id, a CSS class): rename when the files are next touched.
- `rosterSheetId` and `tutorDraft` are still accepted by the settings schema so stored settings keep loading; `"student-import"` is still a signing purpose in `students/bindings.ts`. Nothing uses them.
- Verify the next scheduled practice-history sweep in production. Do not force a live sweep for testing.
- The music card keeps a ceremony's last names if every student leaves it; closing this needs a receiver change on centralreform.live.
- An importing rabbi cannot yet remove an imported guide's credit once its text is replaced.
- A "high" advisory in zod reaches the app through `@vercel/blob` and `@vercel/oidc`; the only offered fix is a breaking downgrade. Recheck when those packages update.

## Waiting on Daniel

- **Vercel cleanup:** delete the environment variables `GOOGLE_SHEETS_SERVICE_ACCOUNT` and `GOOGLE_ROSTER_SHEET_ID`, and the Google service account behind them. The code no longer reads them.
- How a child without their own email signs in (G9), once the number of such children is known.
- The rest of the "Unclear, ask Daniel" list in `RULINGS.md` (items 3, 4, 5 and 7).
- Whether everyday words (Shabbat, Torah, shofar, midrash) may appear in Latin letters in guides; the default meanwhile is yes, only quoted Hebrew is never romanised.
- Sending the other congregation’s starter prompt.
- GitHub support purge of the old commits that named a student (closed PR refs), from the 2026-10-21 history rewrite.
- A look at the tutor's student page on a phone: its builder could not render it locally; CI's browser suites pass.

## Dated reminders

- Neon cost: the check planned for about 2026-10-30 is not recorded as done. Pull the page-view counter if spend heads past $10 a month.

## Operational facts

- **Deploy:** Vercel builds Production from main through the Git integration. CI (`.github/workflows/ci.yml`) runs on pull requests and by hand; the current practice is a `workflow_dispatch` run on the working branch, then a fast-forward of main to the green commit. A full run takes about 9 minutes. A deploy that breaks the live site is rolled back at once and fixed forward.
- **Migrations:** production is verified through 0069 and 0070 is applied; 0071 and 0072 are on main as files and NOT applied (see December 21). The December 20 service-course text import used the existing 0043 tables.
- **Database roles:** the app connects as the restricted runtime role; RLS is forced on tenant tables; nothing is granted to PUBLIC.
- **Production flags (Vercel env), as last recorded:**
  - `PORTAL_MCP_ENABLED=true` (false and a redeploy turns every MCP and OAuth route off).
  - `PORTAL_NOTIFICATIONS_ENABLED` unset: notifications parked; only sign-in, invitation and the two account emails are sent.
  - `REFERENCE_AUDIO_STUDENT_RELEASE=true`, with `REFERENCE_AUDIO_CATALOG_SHA256` (ee39c3e1…) and `REFERENCE_AUDIO_SHORT_MANIFEST_SHA256` (f60823cb…) pinned. PocketTorah only; no Finkel variables.
  - `PORTAL_OFFLINE_ENABLED`: offline is on unless this is `false` (nothing records it being set); `false` and a redeploy serves the worker tombstone.
  - `PORTAL_MUSIC_DETAILS_ENABLED=true` verified December 20. The music card preview is recorded above.
- **Crons** (`vercel.json`): service-ecosystem drain 10:17 UTC, practice-history sweep 11:43 UTC, notifications run 14:05 UTC (sends nothing while parked).
- **Firewall:** Vercel Firewall rate limit on `/api/public/`, 120 requests a minute per IP.
- **Private Blob store** (iad1, Production only, OIDC): holds the private reference objects and the 168 Finkel objects, which stay until Daniel says otherwise.
- **Spend:** Claude may approve new cost while the portal total stays under $10 a month, logging each item here. Nothing is logged as added since the page-view counter (2026-10-23).
- **Claude connections:** the portal MCP is live for staff. Adding a tutor and inviting one work on any live admin connection.
- **Failure log:** search the Vercel logs for `server.failure`; `level` is `error` or `warn`.
- **Reference kit:** published as the GitHub Release `reference-kit-v1` (CC BY-SA 3.0 PocketTorah credit), outside the tracked tree.

## Where things are

- Rulings: `docs/planning/RULINGS.md`. Authority: `docs/planning/2026-10-15-kickoff/MISSION.md`.
- Builder brief: `docs/planning/AGENT-BRIEF.md`. Running a copy: `DEPLOYING.md`. Product and design: `PRODUCT.md`, `DESIGN.md`.
- Live plans: 2.0 (`docs/planning/2026-10-24-release-2-0/`, kept because two tests read its `cowork/A3-DRAFTS/`), the booklet plan, the second-congregation copy, music-card details, People and tutors, the 2026-11-16 review.
- Everything else: `docs/archive/`.

