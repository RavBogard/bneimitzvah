# One menu for everyone

## Settled decisions (Daniel, binding)

From `docs/planning/RULINGS.md`, "Decided 2026-12-19 (the whole-site rethink)":

- The same places for everyone, in the same position on every page: **This week · Readings · Learn · My Readings** (or **Sign in**), and a fifth, **Program**, for staff and tutors. On a phone they sit in a bottom bar for everyone. The account icon holds only personal things. Replaces "one site bar; the admin alone keeps a tab bar" (2026-10-27).
- My Readings stays home for every non-admin role. torah.centralreform.org `/` still opens this week's portion; other addresses still open the front door.
- One word per thing: "This week" means only the portion (the admin's page becomes "Needs you"); "Practice" means only verse-by-verse work with marks; "Run-through" is one page; "Lessons" are meetings with a tutor and the Learn units are "the course"; saved readings are always "My Readings".
- The "Beta" label and the credit line stay. Signed-in pages stay noindex.
- The Learn lessons are being redone by another coder: nothing under `src/app/learn` or `src/components/learn` is edited here.

## What exists (audit and walk, 2026-12-19)

One site bar (`src/components/site/site-bar.tsx`: Read, Learn, Admin, My Readings or Sign in, account icon). An admin-only tab bar (`shell/tab-bar.tsx`, `tabs.ts`: This week | Students | People | More), a People sub-nav (`shell/people-nav.tsx`), a More page (`shell/more.tsx`), a staff strip (`shell/staff-nav.tsx`: Study Torah, View as, My Students) and an Account page that repeats View as, Email settings, Congregation settings and Claude connections. `/readings` and `/recordings` have no door in any menu. On a phone My Readings is a bare icon. "Read" is marked current on the weekly home. Print pages and the booklet shrink the header to a logo; the booklet has no way back.

## The menu

| Place | Address | Current when |
|---|---|---|
| This week | `/read` (this week's reading page) | on `/read` showing the current week |
| Readings | `/readings` | on `/readings`, or on `/read` showing anything else (another week, a holiday, chosen verses) |
| Learn | `/learn` | under `/learn`, `/trope-chart` |
| My Readings / Sign in | `/mine` / `/sign-in` | under `/mine`, a saved reading, a student's or child's pages |
| Program (admin, tutor) | admin: Needs you; tutor: Students | under the Program pages |

- **From 1000px:** all in the site bar, labels always visible, then the account icon. **Below 1000px:** the site bar holds the brand, "Beta" and the account icon; the places sit in a bottom bar with an icon and a label each (never an icon alone). One component and one list of places drive both.
- The bottom bar and the reader's docked tools must not stack into a wall: on a page with a dock the bottom bar hides on scrolling down and returns on scrolling up (no animation under reduced motion), and the dock sits directly above it when both show. Nothing may cover content on a phone or an iPad.
- Print pages and the booklet keep the small header but gain a visible "Back" link.
- Remove: the Admin link in the site bar, the admin tab bar and left rail, the staff strip, the More page.

## Program (staff and tutors)

One sub-navigation at the top of every Program page (a row of links; a select below 700px is fine):

- **Admin:** Needs you (was the admin's "This week") · Students · People · Guides · Settings.
  - People: Invitations · Tutors · Accounts (the third was also called "People").
  - Guides: Guides · Share guides.
  - Settings: Congregation · Email (only while notifications are on) · Claude connections · View as.
- **Tutor:** Students: the tutor's students and Find a learner, moved here from the My Readings shelf (the same components; the shelf drops those two sections for tutors and admins).
- Needs you and Students get separate addresses (today one address with `?tab=`); the old address keeps working.
- Page guards and what each role may see are unchanged: this is where links live, not who may open a page. No server authorization code changes.

## Account

Only personal things: the person's name and how they sign in, their roles (each linking to its home), email preferences (only while notifications are on; while parked neither the link nor an empty page appears), "Need help?", sign out. Congregation settings, Claude connections, View as and Account requests are reached from Program.

## Readings

`/readings` becomes the one place to find anything, with short jump links at the top: Coming up · The Torah, in order · Holidays and special Shabbatot · Any verses · Recordings (CRC only, to `/recordings`). Holidays move above the book-by-book list. Signed in, the top shows the person's My Readings (the first few, with "All of My Readings"). The reader's Change sheet stays as the quick way and offers the same things in the same words.

## Front door and sign-in (wording and links only)

- Doors: "This week's portion" (Overview) and "Chant this week's reading" (Chant), replacing "Study Torah" and "Practice a reading".
- The front door and the reading page use the same rule for which Shabbat is "this week": on Shabbat itself, today's portion.
- The sign-in page speaks to members as well as invited families: one plain line that signing in keeps readings in My Readings, and one that an invited family uses the account on the invitation. No change to how sign-in works.

## Vocabulary sweep (labels only)

Needs you; My Readings (never "Your readings" or "saved readings" in a label); Students (one label in Program); Accounts; Settings; "the course" for Learn units and "Lessons" for meetings with a tutor, outside the Learn files. A label that does not match its destination's title is fixed on one side or the other.

## Out of scope

The Learn pages and their components. The reading page's tabs and body (step 1). The student, child and tutor student pages and the View as preview (step 3). Any migration, any change to authorization.

## Tests

Update the specs that assert the site bar, the tab bar, the staff strip, More and Account. New assertions use roles and test ids: the same places render for a signed-out visitor, a student, a parent, a tutor and an admin, with Program only for tutor and admin; each place is marked current on its pages; below 1000px every place has a visible label; nothing overlaps the reader's dock at 390 and 820 wide; old addresses still open.

## Decided here (build, 2026-12-19)

- Addresses: Needs you is `/workspace/admin`, the admin's Students `/workspace/admin/students` (its old `?tab=students` form still opens Students), the tutor's Students `/workspace/tutor` (it was a redirect to /mine). `/admin` opens Needs you; `/workspace/more` opens Settings for an admin and My Readings for anyone else.
- The tutor's Program row is Students, Link requests (approvers only; the label matches its page) and Claude connections, since Account no longer holds them.
- The admin's Students page also holds Find a learner, and the admin's own students when the admin is also a tutor (moved from the shelf with the tutor's).
- Account lists the roles, each linking to its home (the tutor's to Program's Students, the admin's to Needs you), only when there are two or more (the 2026-11-16 walkthrough rule stands). Need help? shows for anyone with a role.
- /recordings marks Readings current; Email settings counts as Program only for an admin.
- The front door's lake pill is "This week’s portion", then "Chant this week’s reading". A tutor's door is "Students" and opens Program's Students; an admin's is "Needs you".
- Sign-in heading "Sign in to keep your readings"; the two lines are "Signing in keeps the readings you save in My Readings, with your marks and notes." and "Invited to a Beit Mitzvah? Sign in with the account on your invitation."
- The View as preview's sample bodies keep their old words (step 3); only its menu is the live one.
- While a recording is open in the recordings library, the bottom bar steps aside (as it does for assigned practice), so the player and its controls keep the screen; the players sit above the bar otherwise.
- A tutor hint (`crc-torah:tutor/v1`, "1" or absent) joins the signed-in and admin hints so the menu shows Program before the session answers; signing out clears it.

## Open items that wait on Daniel

None.
