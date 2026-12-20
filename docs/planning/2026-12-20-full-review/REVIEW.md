# Full review, first pass (December 20, 2026)

Daniel asked for a review of the whole app: features, gaps, structure, usability and look, with ease of use first. He named three audiences: himself preparing each week, Beit Mitzvah students (adults and children) with their tutors, and other rabbis. Tutors and students are about to be introduced to it. Everything is open to re-examination.

This pass covers the landing, the menu, the reading page, Learn's front page and each role's signed-in pages. It was done on the live site (signed out, phone 390px and desktop 1280px, at `bc3ecee`) and on a local build with the tests' synthetic student for the signed-in pages. Not walked: real sign-in, practice with a child, the honors form, Run-through, the admin's lists with real rows, printing.

Mark each numbered item **yes**, **no** or **change**. Nothing here is built.

## A. The landing (the "home screen")

What a person sees on arriving at torah.centralreform.org is the Overview tab of this week's portion: a small "Vayechi", a date, six controls, then five paragraphs of prose before anything else. Nothing says what the site is, who it is for, or that it teaches chanting. Chant, the thing most students come for, is the fourth of four equal tabs. A front door with doors does exist (`/home`), but on the main address nothing links to it: `/` and the logo both go to this page.

1. **Approved by Daniel, December 20.** **Give `/` a real home, for everyone, on every address.** In order:
   - *Yours* (signed in only): the student's reading with its next step; a parent's child; a tutor's students; the admin's Needs you. One card.
   - *This week*: the portion's name large, in Hebrew and English, the date and references, a one-sentence statement of what happens in it, and four doors named for what a person does: **What it's about · Sources · Read it · Chant it**.
   - *Learn to chant*: one card that starts the first verse.
   - *Find any reading*: the search box and the next three weeks.
   - One closing line saying what this is and whose it is.
   The menu's "This week" still opens the portion directly, so weekly preparation stays one tap. This replaces the November 25 ruling that `/` opens the portion.
2. **The logo goes home.** Today it goes to This week, so the menu's first item and the logo are the same place.
3. **Give the Overview a shape.** Lead with one sentence in larger type, then the story under two or three short headings instead of five unbroken paragraphs; put "Threads a teacher might take up" in its own block. On a desktop, move "Seven aliyot" into the empty right third as an outline that stays in view, instead of below 1,100px of prose.
4. **Say what each tab is for, once.** The new first-visit lines ("Start with the story…") are a good start; a short label under each tab name on the home doors does the same job before the person has to choose.

## B. Too much above the text on a phone

On Chant on a phone, the title, date, Change and Sign in to save, Torah/Haftarah, the four tabs, Start reading, Verses, the aliyah chips, the tools dock and the bottom bar leave one line of Hebrew on screen. The student's assigned reading has the same stack plus a Back link and a notice. Read has the hint, the reference, the aliyah stepper and four buttons before the first verse.

5. **Collapse the reading header on scroll** to one line (portion · tab · aliyah), and let the bottom bar hide while reading, as it already does on scroll in some pages.
6. **One row of controls per tab.** Chant: Start reading and an aliyah picker (a single control, not a chip row plus Verses). Read: the aliyah stepper and one "Options" button holding Commentaries, Print and Choose verses.
7. **Move "Change" and "Sign in to save" out of the title block** into the header's overflow or the foot of the page; the week arrows already cover the common case.

## C. The student, parent and tutor pages

8. **A student has two homes that repeat each other.** My Readings shows a full card (date, next step, Open my reading, progress, latest lesson note, practice days, Service parts, Lessons, booklet). "Open my reading" then opens a hub that offers Practice, Reading, Lessons and Service again. Keep the My Readings card as the student's home and have its buttons open the parts directly; keep the hub for parents, tutors and the admin, who need it.
9. **The My Readings card is long.** Under the next-step button keep the progress line and "Before your next lesson"; fold the practice dots, calendar and the four text links into the parts they belong to.
10. **Five items do not fit the phone bar for staff and tutors**: "My Readings" wraps to two lines. Use "Mine" or "Saved" under the icon for staff, or drop My Readings from the staff bar and reach it from Account.
11. **A tutor's Program is "Students · Claude connections".** A setting is not a peer of the one thing a tutor does. Move Claude connections to Account for tutors.
12. **Before the first families: decide how a child without an email signs in** (open since November 16). This is the one feature gap that blocks a student on day one.

## D. Words

13. **"Chant" everywhere a button or heading names the activity.** The home card still says "Learn to lein" twice and "lein a verse"; the Learn page says "Learn to chant Torah"; the menu says "Learn". (Ruling: the tab is Chant; "lein" stays in the site's description of itself.)
14. **Sign-in says the same thing three times** before the Google button ("Sign in to keep your readings", "Signing in keeps the readings you save…", "Your readings, marks and notes stay with your account"). One heading, one line.
15. **"Greatest hits" / "Explore all"** on Sources: fine for Daniel, opaque to a student. "Picked for this portion" / "Everything linked" says what each holds.

## E. Learn's front page

16. One strong card ("Chant your first Torah verse"), then a thin "Learn the service" row, a disclosure triangle, two groups of underlined links, and a second triangle alone in the right column on a desktop. **Make it four equal cards: Chant Torah (the course) · Prepare a reading · Learn the service · Listen and look up (recordings, trope chart)**, with the lesson list inside the first.

## F. Look

The palette, the type and the Hebrew are good and consistent. Three things make it feel flat:

17. **Everything is the same pale blue with white cards.** Give the home and each tab's opening a moment of the committed color DESIGN.md already has (the lake blue hero, the trope colors) and use the Hebrew name of the portion as display type. The Chant tab is the most striking screen in the app and nothing leads to it visually.
18. **Loose rows of underlined links** stand in for navigation on Readings (five jump links), Learn, the student card and the footers of several pages. Use chips or cards where the link is a destination, and plain links only inside sentences.
19. **Desktop pages stop at about 720px of content** and leave the right third empty (Overview, Sign in, Learn). Use it (outline, at a glance, the next step) or center the column.

## G. For other rabbis

20. Nothing speaks to a rabbi from another congregation who lands here: what they may use, that the weekly page and print sheet are open, and how to get their own copy. **One short page, linked from the home's closing line and About.**
21. **Word and topic search** was left for later on December 19. For weekly preparation by rabbis it is the most-missed tool; worth deciding now.

## What comes next

A second pass walks each audience's main task end to end with real data where possible (Daniel's weekly preparation; a student from invitation to first practice; a tutor's lesson; a parent; the admin setting up a student), and the hand-check list above. If item 1 is approved, a design for the home comes first, as a spec with a mock at phone and desktop sizes, before any build.
