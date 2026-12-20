# Signed-in homes: one student page, seen by role

## Settled decisions (Daniel, binding)

From `docs/planning/RULINGS.md`, "Decided 2026-12-19 (the whole-site rethink)", and rulings still in force:

- A student's assigned reading is the same reading page as every other reading (Overview, Sources, Read, Chant), opening on Chant, with the tutor's notes and plan attached. Parent, tutor and admin see that page with their own tools, in place of separate pages per role.
- One word per thing: "Practice" means only verse-by-verse work with marks; "Lessons" are meetings with a tutor; "Run-through" is one page; saved readings are "My Readings".
- My Readings is home for every non-admin role. Program is where staff and tutors work.
- The child's name, never pronouns. What a parent, tutor or admin may see of a student is unchanged; cross-family isolation and every server guard are unchanged.
- A short first-visit hint per role (approved small gap).
- Not wanted: weekly verse assignment, bulk family invitations, a dated timeline per student, cross-student practice lists.

## What exists (audit and walk, 2026-12-19)

One student has seven pages with different surroundings: `/mine/reading` (student), `/mine/child/[id]` (parent), `/workspace/practice/[id]` (parent practicing), `/workspace/tutor/[id]`, `/workspace/admin/students/[id]/reading`, `/mine/learner/[m]` and `/read?saved=&learner=`. The student's page is one scroll of about 4,400px (reading, plan, service parts, lesson notes, honors) with the view switch at the bottom and "Service parts" and "Lessons" as deep jumps; the tutor's is about 7,600px with the lesson note and the practice record at the end. The child page puts the pronouns form second and has no way back. The practice overlay drops the header and leaves an unlabeled X. View as swaps in a look-alike header whose links stay inside the preview.

## The student page: a short hub and its parts

The same hub for every role, at each role's existing address (so every existing guard keeps deciding who may open it). It fits in about two phone screens and never scrolls past its cards:

1. **Header:** the student's name (for anyone but the student), the reading's name and date, and for the student the one named next step that exists today.
2. **Reading** card: opens the reading page on Chant with this student's marks, plan and recordings, under a slim bar "{Name}'s reading · Back".
3. **Lessons** card: the latest note and "before next time" on the card; opens the lesson notes, the practice record and, for a tutor or admin, "Add lesson note" as the first control.
4. **Service** card: the assigned service parts; opens them.
5. **Honors** card (parent, admin): opens the honors form and its status.
6. **Print booklet** link.
7. **Setup** card (admin only): details, people and access, the setup checklist; "About {Name}" (the pronouns form and similar) lives here and, for a parent, at the end of the hub, never second.

Each part is its own view reached from the hub with a visible "Back to {Name}" (for the student: "Back to your reading"), addressed as a parameter on the role's existing route (`?part=reading|lessons|service|honors|setup`), so no new route and no guard changes. Old deep links (`#service-parts`, `#lessons`, `?tab=honors`, `#student-setup`, the access page) land on the matching part.

**The reading part** is the reading page: the tab row Overview · Sources · Read · Chant. Chant is the existing assigned-reading reader (`src/components/portal/workspace/reading.tsx`) with its marks, plan, tutor clips and Manage sheet, unchanged in what it loads and for whom. Overview, Sources and Read show the portion's public content with the same components the public reading page uses, for the student's own verses. The view switch at the bottom of the old page goes away.

**Parent practicing with a child** stays its own mode with the bar "Practicing with {Name} · Switch · Done", reached from the hub's Reading card ("Practice with {Name}").

**The practice overlay** keeps the full screen but shows a labeled "Done" control, not a bare X.

## My Readings (`/mine`)

In this order, each section only when it has something: the student's own reading (the hub's header and Reading card, with "Open"); "Your children" (one card per child opening that child's hub); "My Readings" (saved readings, each with Run-through); the account line. Tutors' students and Find a learner are in Program (step 2). One first-visit line per role at the top, plain and dismissible, remembered on the device:

- Student: "Start with your reading. Each verse you mark Got it moves you along."
- Parent: "Open {Name}'s card to see this week and to practice together."
- Tutor: "Your students are under Program. Open one to add a lesson note."
- Member: "Find any reading and add it here to keep working on it."

## View as

The preview shows the real page bodies under one plain banner across the top: "Viewing as a {role} · Return to Program". The look-alike header is removed; the site's own menu stays and leaves the preview when used. Nothing inside the preview can change data (as now).

## Out of scope

The Learn pages. The public reading page's own behavior. Program's sub-navigation (step 2). Any change to what a role may see or do, any server guard, any migration.

## Review

The assigned reader, the child, tutor and admin student pages sit on cross-family isolation: this work gets an adversarial pass limited to the diff, attacking (1) any part view reachable for a student the viewer may not see, (2) the `part` parameter or old deep links changing which data loads, (3) the public Overview/Sources/Read components receiving or caching any student data, (4) View as leaking or writing.

## Tests

Roles and test ids: each role's hub shows the right cards; each part opens and returns; old deep links land on the right part; the hub is no taller than two phone screens with synthetic data; the reading part shows the four tabs and opens on Chant; a parent cannot open another family's child by changing the address (existing isolation tests stay green, untouched).

## Decided here (builder, 2026-12-20)

- Every section of a student page stays mounted and a part only hides the others (`hidden`), so `?part=` and old anchors choose what is shown and never what loads. `useHubPart` keeps the part in the address with `history.pushState`, so the browser's Back returns to the hub; nothing is fetched when it changes.
- Old links: `#service-parts` → Service; `#lessons` and `#tutor-lesson-and-practice` → Lessons; `#student-setup` → Setup; `#family-honors` and `?tab=honors` → Honors; `?tab=reading|service|lessons` → that part; `#practice`, `#edit-verses` and `#up-close…` → Reading, the anchor kept for the reader. Each is rewritten once to `?part=`. `/workspace/student?tab=…` and the pinned card's links now name `?part=` directly; the setup crumbs (`setupWorkspaceHref`) open `?part=setup`.
- Cards by role: student Reading, Lessons, Service (Honors only for an adult who arranges their own); parent Reading, Lessons, Service, Honors, then "About {Name}" (pronouns) at the end of the hub, as the section's name; its visible heading is the pronoun form's own "{Name}’s pronouns", so the hub does not show two headings for one form; tutor Reading, Lessons, Service, Setup (the setup checklist, which tutors already saw); admin all five, Setup with Edit details and People and access (the access page stays its own address). The admin's Honors part opens the roster's honors form on request only. A child student's honors note moved to the end of the Service part. Print booklet is a link under the cards.
- The Reading part's Overview, Sources and Read get only the passage's canonical reference and kind (the same reference the print link uses) and make the public reads a visitor's page makes; Read's source is fetched only when Read is opened. A learner's Chant has no lens switch (`StudyLensScope noSwitch`); staff keep theirs, since their Study holds the source-assignment and teacher-note tools.
- The parent's "Practice with {Name}" is on the Reading card and also above the text in the Reading part.
- A modal a hidden part owns (the service draft's "Keep this service draft?", raised when a reading action would leave an unsent draft) still opens over the shown part: the hidden part is clipped to nothing while its dialog is modal, so the prompt is seen without switching parts.
- A student's Reading part opens on Chant with the name left to the hub (the line under it stays), so the first Hebrew line sits in the first screen above the reading tools on a 390×844 phone; the back link and the tab row moved it below the old "top half" mark, and the browser test now checks the first screen.
- The practice overlay's close is a labeled Done button (44px), not a bare ×.
- My Readings drops its Learn row (Learn is in the menu); "Also working on" is now "My Readings". The first-visit line is read from the device on first render (the page is drawn in the browser only), so it does not push the page down when it appears; the device keeps only the dismissed role under `crc-torah:first-visit/v1`.
- View as: the real site bar (signed in, Program) over a plain banner, "Viewing as a {role} · Return to Program" (a student, a parent, a tutor, an admin, a signed-out visitor); the sample screens are built from the hub's own header, cards and part bar with sample data and change nothing.
- Wording added: Reading, Lessons, Service, Honors, Setup, Print booklet, Your reading, "{Name}’s reading", "Back to {Name}", Back to your reading, "About {Name}", No reading has been assigned yet., The full Torah portion, while the verses are chosen., No lesson notes yet., Before next time, No service parts yet., Who takes part in the ceremony., Details, people and access, and the setup checklist., The setup checklist., People and access, Open the honors form, Family honors, Done, Dismiss, "Open your child’s card to see this week and to practice together." (a parent whose children have not answered yet).

## Open items that wait on Daniel

None.
