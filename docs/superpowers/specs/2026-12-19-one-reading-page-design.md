# One reading page

## Settled decisions (Daniel, binding)

From `docs/planning/RULINGS.md`, "Decided 2026-12-19 (the whole-site rethink)" and "(the weekly home)":

- Every reading in the public reader opens as the same page with the tabs **Overview · Sources · Read · Chant**. A tab with nothing to show does not appear. This replaces the Lein/Study lens.
- The tab is named "Chant". Read shows plain uncoloured pointed Hebrew with English. Chant holds trope colours, recordings, the tikkun and practice.
- A haftarah or a holiday reading gets Read and Chant only. No haftarah or festival guide content is written.
- The weekly guide is what any reading from that portion shows.
- Everything is open to signed-out visitors; Claude-written text keeps its labels.
- Stars and the chosen passage stay on the device. The look stays "Song session", cleaned up: fewer controls, clearer hierarchy. Phone and iPad first.
- torah.centralreform.org `/` still lands on this week's portion, on Overview.

## What exists

`/read` is four pages behind one address (`src/components/portal/public-reading/view.tsx`): the week reader with a Lein | Study switch; the weekly home (`week-home.tsx`, `week-passage.tsx`) that replaces it when the lens is Study on a weekly Torah portion; the chosen-reading reader (`reading=` or `ref=`); and the saved-reading page (`saved=`). The weekly home has no way to Lein or the haftarah except More → "Open in Lein" after choosing verses.

## The page

One header, one tab row, one body, for all four modes.

**Header:** the reading's name; its date and verses; Change (opens Find a reading and All portions); for a week, the previous and next arrows and "This week"; where a week has both, a quiet Torah | Haftarah switch. Save lives in the header again as one quiet control (it was under More), and Edit and Share for a saved reading.

**Tabs** (roles: tablist, tab, tabpanel; the tab is in the address as `step=`; no numbers on the tabs now that there are four):

| Tab | Shows | Appears when |
|---|---|---|
| Overview | the portion's summary and the seven aliyot (today's step 1) | the reading is, or lies within, a portion that has a guide |
| Sources | today's step 2. For a reading that is part of a portion: the sources on its verses, with one link to all of the portion's sources | same as Overview, and at least one source |
| Read | today's step 3 (`week-passage.tsx`): choose first and last verse, or the reading's own verses already chosen when the reading is a fixed range; Print, Change verses, More | always |
| Chant | today's Lein reader: aliyah tabs, the dock (Colors, English, Tikkun, size, Hear verse), per-verse tools, next section | always |

**Default tab:** the address names it. With none: Overview where it exists, otherwise Read; a saved reading opens on Chant. No remembered lens: retire `crc-torah-lens-v1`.

**Old addresses keep working:** `lens=lein` means Chant; `lens=study` means the default tab; `step=reading` means Read. `/read?lens=study#home` must still land on this week's Overview. Front-door "Practice a reading" goes to Chant, "Study Torah" to Overview.

**Moving between tabs keeps context:** an aliyah tapped on Overview opens Read on that aliyah (as now) and each aliyah row also offers Chant; the verses chosen in Read are where Chant opens (replacing "Open in Lein", which is removed); a source's "Read around this verse" opens Read there.

**The old Study lens reader is retired** once Read covers it. Before removing it, list every control and panel it had (verse rows, notes rail, word tap and the verse panel's Word / Compare / More on this verse / Discussion, approved summary, reading place) and give each a home on Overview, Sources or Read. Anything with no obvious home is reported to the lead, not silently dropped.

**Portion picker** (full, triennial, single aliyah, maftir) stays, inside Chant and Read where it changes the verses shown, not in the Change sheet.

**Saved readings** keep Run-through and the Still working / Got it marks, on Chant.

**Assigned readings** (`src/components/portal/workspace/reading.tsx`) are not rebuilt in this step. They gain one link to their portion's Overview and Sources on the reading page.

## Wording (house voice; the lead's call)

Tabs: Overview, Sources, Read, Chant. Switch: Torah, Haftarah. No visible "Lein" or "Study" as control labels inside the reader. Other new labels: the builder writes them plainly and lists them in the report.

## Out of scope

`/learn` and `src/components/learn` (another coder is redoing the lessons). The site bar, tab bar, staff strip, front-door layout, `/readings`, `/mine` and admin pages (step 2 and 3), beyond repointing their links to the new tab addresses. Any new guide content. Any migration.

## Tests

Update the e2e specs that assert the lens switch, the weekly home's three steps, read-header and aliyot to the tab model; new assertions use roles and test ids, not wording. Cover: each mode shows the right tabs; old addresses map as above; tab context carries (Overview aliyah → Read and Chant; Read verses → Chant); Torah | Haftarah from the week page and back; a festival week; a saved reading. tsc, the changed tests and never-in-repo locally; CI is the full check.

## Open items that wait on Daniel

None. The lead decides anything the retired Study reader leaves without a home.
