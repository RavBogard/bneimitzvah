# The whole-site rethink (Daniel, December 19, 2026)

Daniel asked for the structure of the whole site to be thought through from scratch. Two audits (structure and menus; product and gaps) and a walk of the app on a phone and an iPad fed the plan below, which Daniel approved in full ("This makes sense. All approved."). Rulings are in `RULINGS.md`, "Decided 2026-12-19 (the whole-site rethink)".

## Diagnosis

The site grew feature by feature and is organized by mechanism (lenses, modes, role-specific pages). People come with one of four purposes: study a portion, prepare a reading to chant, learn how to chant, run the program.

## The plan

1. **One reading page.** Every reading opens as one page with the tabs Overview, Sources, Read, Chant. Spec: `docs/superpowers/specs/2026-12-19-one-reading-page-design.md`.
2. **One menu for everyone.** This week, Readings, Learn, My Readings (or Sign in), and Program for staff and tutors; a bottom bar on a phone. The Readings page gathers Find a reading and My Readings. Learn shows doors to the trope course, the service course, the trope chart and recordings. The account icon holds only personal things. The site-wide vocabulary sweep rides with this step, since the menu labels are the vocabulary.
3. **Signed-in homes.** One student page seen by role (student, parent, parent practicing, tutor, admin), built on the reading page; Program for staff: Students, People, Guides, Settings, with "Needs you" as its first page.
4. **Small gaps.** Honoree link to the blessings lesson; Email settings while parked; the Claude consent line (auth wording: adversarial review); Claude invites families; the weekly guide in the offline pack; a first-visit hint per role; a Claude tool to correct a weekly guide (needs storage outside the repo files, so one migration that Daniel applies).

Each step ships on its own. Old addresses keep working.

## Decided here

- Step 1 covers the public reader (`/read` in all its modes). The assigned-reading reader joins the same page in step 3; until then it gains only a link to its portion's Overview and Sources.
- The site-wide renames (Needs you, My Readings everywhere, Lessons and the course) ship with step 2; step 1 renames only what is inside the reader.
- The Learn lessons are being redone by another coder; nothing here touches `/learn` or `src/components/learn`.

## Later, each needing Daniel's decision

Word and topic search; a calendar choice for other congregations; account deletion and data download; a web editor for per-student notes.
