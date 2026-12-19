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

## From the walk on a phone and an iPad (inputs to steps 2 and 3)

Screenshots were taken at b6cfd3c with synthetic data. Findings not already covered by step 1:

- **Step 2 (menu):** "Read" was marked current on the weekly home, hiding that it was the door to Lein; My Readings is a bare icon on a phone; the logo goes to the front door, not to the person's home; the header shrinks to a logo on print and the booklet, and the booklet has no way back; recordings are three levels down inside an expander; holidays sit under five book accordions on `/readings`; "Sign in" lands on wording meant only for invited students; on a Saturday the front door and the weekly home disagree on which week is "this week"; "Practice a reading" opens the reader, not practice; "Open My Students" lands on a page titled "My Readings".
- **Step 3 (signed-in homes):** the student's reading is one page about 4,400px long with the view switch at the bottom and Service parts and Lessons as deep jumps; the tutor's student page is about 7,600px with the lesson note and practice record at the end; the child page puts the pronouns form second and has no way back; the practice overlay drops the header; People opens "Invitations" with a "People" sub-item; settings are split between More and Account, and Email settings from More says "Back to your account"; View as swaps in a look-alike header whose links stay inside the preview; on an iPad the reading tools bar floats over the admin tab bar.
- **Could not be walked** with synthetic data: sign-in itself, Practice with a child, the honors form, Run-through, the recordings list. Check these by hand in steps 2 and 3.
