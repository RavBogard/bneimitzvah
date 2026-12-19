# Weekly Shabbat preparation

## What a good Friday should feel like

On a phone or laptop, open [this Shabbat](https://torah.centralreform.org/), find a moment worth teaching, check the words in context, then narrow a reading. Leave with an exact passage to save, practice or print. This builds on the [Friday preparation decisions](../../archive/planning/2026-10-23-friday-preparation/STATE.md) and [current rulings](../RULINGS.md). Writing stays outside Study.

## Findings on December 19

The live Study screen opened to Vayigash at Genesis 44:18. The desktop showed seven numbered tabs plus Maftir. The phone showed the first three and part of another. Neither gave a reason to choose one section over another. Choosing verses was inside Change. The commentary rail helps once a verse is in view.

Daniel wants the equivalents of a nutshell, an aliyah guide and a margin of classic sources in Study. Chabad was a design reference. For example, Judah begins his plea in the first aliyah, but his offer to take Benjamin’s place comes in the second. A teacher interested in responsibility might read Genesis 44:30–34, crossing the break after verse 30. Someone interested in the economics of famine could skip straight to the seventh aliyah, Genesis 47:11–27. The site should help the reader make either choice without losing the weekly text.

The existing public summary endpoint supplies approved prose and seven lines. Study uses only the prose. Live checks for Vayigash through Yitro returned no public summary. Even a perfect display of approved outlines alone would leave all seven weeks without orientation. The archive records 61 drafts, which does not establish their current status.

## Plan and decisions

1. Open **Weekly prep** first for an administrator arriving at the full weekly Torah reading in Study. Start with a short summary, then offer the seven aliyot and Source highlights. Preserve direct links to a verse or section. Everyone else can open Weekly prep from the reader.
2. Use the calendar’s actual boundaries, including chapter crossings. Give each aliyah a range, count and direct jump. Keep Maftir distinct. Use the approved outline when available. In its absence, let the reader scan opening verses with the edition credit. No new summaries are approved through this change.
3. Replace the original article shortcuts with a short original overview, seven scene descriptions and a short list of classic sources keyed to exact verses. Show sources beside the outline at desktop width, or as a second tab on phones. Let the reader open a source in place with edition credit and go directly to its verse.
4. Let the reader take a whole section into the existing chooser, trim verse numbers or combine passages, then use the same save and print flows. Keep the Shabbat date. No new account, storage, cost, AI service or external publishing step.
5. Verify on phone, tablet and desktop. Exercise opening the guide, jumping to the same and another section, keyboard focus, cross-section choices, sign-in and print destinations, approved and absent summaries, and isolation from Lein, haftarah and triennial readings. Check repository policy, types, focused tests, CI and live deployment.

## Editorial scope

The 60 regular readings include 53 single portions and seven combinations. Each combined overview and outline follows the combined divisions. A single portion offers four starting points across commentary, Midrash and Talmud. A double portion offers eight. The 212 distinct verse and source pairs were checked against the portal’s Sefaria links. The live reader requests a source only on demand. Text availability and editions vary.

Daniel’s existing approval and curation rules apply. The AI drafts and source picks in `src/server/guide-admin/weekly-drafts.json` are review material in the repository. In the app, the existing Guides permission controls preview access through a read-only endpoint. Approved summaries take precedence. The Guides console manages its existing database records independently. This preview cannot publish or overwrite them and does not attribute drafts to Daniel.

## Reading aloud

Daniel translates live. Choosing a section or going to a source’s verse should bring up Hebrew and English together, without audio or the notes rail. Keep adding verses to a selection separate. Back to guide returns to the choice, and Show notes restores ordinary Study without changing saved preferences.

The Haftarah Sheets project and the December 19 Vayigash sheet credit the same JPS Gender-Sensitive Edition as the portal. The sheet also includes translators’ notes and several original English translations of commentaries. Keep biblical translations and those commentary translations distinct. Use the existing verse comparison service for alternative readings, with its edition credits. No new Bible translation has been selected.

## A useful first check

Try the Judah example above, then use the guide to find a different theme in the seventh aliyah. The deciding question is whether you can go from a teaching idea to the verses you would actually read without looking up chapter numbers or rebuilding a selection.

## This week, in three steps (Daniel, December 19, afternoon)

Daniel found the fold-out Weekly prep panel cluttered and not a place to begin the week. Asked in fifteen questions, he chose: phone and iPad; a one-page summary; sources read on the page from every school; a short picked passage; pointed text, big and clean, with English to glance at, and a print sheet; three steps along the top; the week remembers chosen verses and starred sources; everyone sees it, with Claude's text labeled; the current look, cleaned up; Claude translates sources that have no English, labeled; pick by tapping first and last verse or from a source or aliyah; the weekly Torah portion only. The rulings are in `RULINGS.md`, "Decided 2026-12-19".

Build order:
1. The three-step home and the Reading step, with the existing drafts served publicly and labeled. Chosen verses are kept on the device.
2. Chosen verses and starred sources kept with the account (one migration).
3. Fuller summaries, aliyah paragraphs, ten to fifteen sources per portion and Claude's translations, upcoming weeks first.

The fold-out panel, its admin-only preview endpoint and the "Reading view" strip are replaced by step 1.
