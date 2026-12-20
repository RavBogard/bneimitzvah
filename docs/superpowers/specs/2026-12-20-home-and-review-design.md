# The home and the review's fixes

## Settled decisions (Daniel, binding)

December 20, 2026, in session. Findings: `docs/planning/2026-12-20-full-review/REVIEW.md`. Mock of the home (open it in a browser, 390px and 1280px; `#student` shows the signed-in student): `docs/planning/2026-12-20-full-review/home-mock.html`. Daniel of the mock: "these are so much prettier".

- One home at `/` for everyone on every address. Replaces "the Torah address opens the weekly portion" (2026-11-25). The menu's "This week" still opens the portion directly; the logo goes home.
- A signed-in person's own card sits above the week.
- Each portion gets a one-sentence hook written by Claude, shown at once under the weekly guide's existing "not yet reviewed" label.
- Items 3 to 19 of the review are approved to build without further check-ins, shipped area by area, with a short list to Daniel after each.
- A child with no email gets a sign-in of their own. That is auth work with its own design and adversarial review; it is not in this spec.
- Unchanged: the four tabs and their names, the menu's places, "Chant" as the word for the activity ("lein" only in the site's description of itself), house voice, show rather than hide, no streaks or scores.

## A. The home

Build the mock in the app's own components and tokens (`src/app/globals.css`, `DESIGN.md`); the mock's glyph icons are placeholders for the app's icon style. Top to bottom:

1. **Yours** (signed in only, one card, marigold edge, inside the lake band above the week): a student's assigned reading with the existing next-step button, the progress line and the latest "Before your next lesson" when there is one; a parent's first child by ceremony with "Open {name}'s page"; a tutor's "Students" with the nearest student; an admin's "Needs you". A member with saved readings and no role: "My Readings" with the count. The data is what the front door reads today (`/api/session/door`, `StudentNextStep`); no new server reads about a person.
2. **This week**, on a full-width lake band: eyebrow "This Shabbat · {month day}", the portion's name at display size with its Hebrew name beside it (pointed, the reading face), the hook, the Torah and haftarah references, and links "Next week: {name}" and "All portions". Loading and failed states keep the band's height; with no week known the doors still work.
3. **Four doors** overlapping the band's lower edge (2 by 2 below 1000px, four across from it): "What it's about" (Overview), "Sources", "Read it", "Chant it", each with one line beneath: "The story, aliyah by aliyah" · "Rashi, midrash and modern voices" · "Hebrew and English, with commentary" · "Trope colors and a cantor's recording" (name Cantor Shermet only where the congregation's copy plays her recordings). Chant it is the dark tile. They open `/read` on that tab.
4. **Learn to chant**: a short trope-colored verse (the course's first verse, Exodus 25:8, rendered with the engine's phrase colors, not hand-colored), the line "Start with one real verse. Hear each phrase, sing it back, put it together.", the button "Chant your first verse", and chips: The course · Learn the service · Trope chart · Recordings (where offered).
5. **Find any reading**: the existing search, then chips for the next three weeks with dates and "Holidays".
6. Signed out only: a **My Readings** card: "Sign in to save readings and keep your marks. Beit Mitzvah students and families find their assigned reading here." with Sign in. An account with no role, a refused account or unavailable sign-in keeps today's entry task in this place.
7. The install hint, then a closing line: "{productName} is {congregation}'s place to study the weekly portion and learn to chant it. Everything here is open to anyone." with About and the credit line.

Routing: `/` serves the home on every host (remove the Torah host's redirect to Study; aliases keep redirecting to the canonical origin's `/`; `/home` keeps working and is no longer in the sitemap, `/` is). The brand link goes to `/`. Offline, the worker serves the home at `/`. The installed app starts at `/`.

The hook: a `hook` string in each of the 60 files in `src/server/guide-admin/weekly/`, one sentence of at most 30 words in the guide's plain voice saying what happens in the portion, served by `GET /api/public/weekly-guide`, corrected through the existing guide tools, in the offline pack, and registered with `scripts/weekly-guides-register.mjs`. No hook, no line.

With this area: the sign-in page says its point once (heading "Sign in to keep your readings", the one line about My Readings, the invited-family line; drop the repeated "Your readings, marks and notes stay with your account."), and "Learn to lein" becomes "Learn to chant" in every button, heading and link outside `src/components/learn` (area D covers inside).

## B. The reading page

- **Overview:** the hook as a lede in larger type; the summary stays as written but each paragraph after the first gets room and the closing "A teacher might take up…" paragraph sits in its own tinted block headed "Threads to take up". From 1000px "Seven aliyot" (or however many) is a right-hand column that stays in view while the summary scrolls; below that it follows the summary as today.
- **Header on a phone (below 700px), all four tabs, public and assigned readings:** once the reader scrolls past the tabs, the title block collapses to one sticky line: portion name · current tab · aliyah (tapping it returns to the top). The bottom bar hides on scroll down and returns on scroll up on every reading tab, as it does today where the dock shows. Nothing may cover text.
- **One row of controls per tab.** Chant: "Start reading" and one aliyah picker (the chip row scrolls in one line; "Verses" joins the picker's sheet). Read: the aliyah stepper and one "Options" button that opens a sheet holding Commentaries, Print, Choose verses and what "More" holds today. The first Hebrew line on a 390 by 844 screen starts above y 420 on Read and Chant.
- **Change and Sign in to save** leave the title block: Change sits beside the week arrows as an icon button with the accessible name "Change reading"; "Sign in to save" (or Save) moves to the foot of each tab and into the Options sheet.
- **Sources:** "Greatest hits" becomes "Picked for this portion" and "Explore all" becomes "Everything linked".
- From 1000px no reading tab leaves the right third empty without reason: Read and Sources may keep a single centered column of comfortable measure.

## C. Signed-in pages (starts after A lands)

- **One student home.** My Readings' pinned card is the student's home: next-step button, "Open my reading" (opens the Reading part on Chant directly), progress, "Before your next lesson", then three cards in place of the text links: Lessons, Service, Print booklet. Practice days and the calendar move into Lessons. `/mine/reading` with no `part` redirects a student to `/mine`; parents, tutors and the admin keep the hub.
- **Staff phone bar:** five places must each fit one line at 360px; "My Readings" shows as "Mine" in the bottom bar for staff and tutors only (full accessible name).
- **Tutor's Program** is Students and Link requests (approvers); Claude connections moves to Account for tutors.
- Underlined link rows on these pages become chips or cards where they are destinations.

## D. Learn's front page

Four equal cards under the heading: **Chant Torah** ("Chant your first Torah verse", Start, and the lesson list behind "All lessons"), **Prepare a reading** (a passage, a haftarah, My Readings when signed in), **Learn the service**, **Listen and look up** (Recordings where offered, Trope chart, the trope reference course, About). No bare disclosure triangles or loose link rows; two columns from 700px. "Learn to lein" becomes "Learn to chant" throughout `src/components/learn` labels.

## Tests

Update the specs each change touches (front door, canonical navigation, one menu, week home, public reader layout, signed-in homes, learn). New assertions use roles and test ids: the home renders for a signed-out visitor and each role with the right first card; the four doors open the four tabs; the phone header collapses and the first Hebrew line's position holds; a student's `/mine/reading` lands on `/mine`.

## Open items that wait on Daniel

None for A to D. Separate: the child sign-in design; a page for other congregations' rabbis (review item 20); word and topic search (item 21).
