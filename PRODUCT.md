# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js App Router, TypeScript, CSS modules and npm; Postgres on Neon through Drizzle, with row-level security forced on every tenant table; Better Auth (Google, or an email link; no passwords); Resend for sign-in and invitation mail; hosting, scheduled jobs and the private recording store on Vercel. Tests: Node's runner for the engine, Vitest on PGlite and on Postgres, and Playwright on desktop, tablet and phone. The trope engine in `trope/` is dependency-free Node. Claude Code owns the whole product: building, migrations, deploys and reviews (RULINGS section 11).

## Users

CRC Torah is Central Reform Congregation's place to read, study and learn to chant Torah and haftarah, at torah.centralreform.org, in public beta. Its people:

- **Rabbi Daniel Bogard**, preparing each week, and as the admin who sets students up, assigns tutors and readings, and reviews what Claude writes.
- **Beit Mitzvah students**, adults and children, children under 13 included. The admin marks each one child or adult.
- **Tutors**: clergy, staff, song leaders, independent tutors and parent volunteers, all in one tutor role for the students assigned to them.
- **Parents**, who follow a linked child, sit with the child to practice, and fill in family honors.
- **Anyone else** who wants to read or learn the week's portion, signed in or not.
- **Other rabbis**, who run their own copy for their congregation.

Practice happens alone on a phone, alone on a laptop or tablet, and in lessons, many of them over Zoom.

## Product Purpose

Put a reading, its sources and a real voice chanting it in one place, so a person can prepare a portion, and a student can learn to chant an assigned reading and the service parts with a tutor's help. Texts, recordings and study tools are open to everyone; what belongs to a student or family stays with that family and its staff.

## Operating Context

- **One reading page.** Every reading (this week's portion, a holiday, a haftarah, an assigned or saved reading, any verses) opens with the tabs Overview, Sources, Read and Chant; a haftarah or holiday reading has Read and Chant. The tab is in the address. The site opens on this week's reading.
- **One menu**, in the same place on every page: This week, Readings, Learn, My Readings (or Sign in), and Program for staff and tutors. On a phone it is a bar at the bottom.
- **Signed-in homes by role.** A student sees their own reading and next step first. Each student page (student, parent, tutor, admin) is a short set of cards: Reading, Lessons, Service, Honors, Setup by role, and Print booklet. Program gives the admin Needs you, Students, People, Guides and Settings, and a tutor Students, Link requests and Claude connections.
- **A child's device sign-in.** A child with no email of their own is signed in on a device with a one-time code or QR from a linked parent, the assigned tutor or an admin. Each device is listed and can be removed.
- **The staff Claude connection.** Staff can connect Claude to the portal to set up students, invite families and tutors, read readings and correct a weekly guide.
- **Offline.** Installed as an app, the site keeps a student's assigned reading, nearby saved readings, Learn and the service course for 14 days.
- **Other congregations** run their own copy (own fork, hosting and accounts), rebranded by settings, and may import CRC's guides, held until their rabbi releases them.

## Capabilities and Constraints

- **Overview** carries a summary of the portion and a paragraph per aliyah. **Sources** gathers the guide's picks and the linked works, with the verses that drew the most attention. **Read** shows plain Hebrew with JPS 2023 English and the reader's choice of Sefaria commentaries beside each verse; signed-in readers may ask for a translation of a short source with no English, labeled as Claude's. **Chant** plays recordings with word highlighting, trope colors, a tikkun, Practice with marks, Run-through and a print sheet.
- **Learn**: the chant path (Torah, haftarah and rare-sign tracks, each step on a real recording), passage preparation, the original reference course, the trope chart, and the service course for Shabbat morning, evening and Havdalah.
- **Recordings are human.** Cantor Wendy Shermet of Temple Israel, Omaha is the default voice; Hazan Rotem Cohen, Cantor Josh Finkel (CRC only) and PocketTorah fill gaps or are offered beside her. Every recording shows its own credit, and the Recordings page lists them all. Holiday readings use the holiday melody where she recorded one.
- **Students and tutors**: tutor notes per verse, a lesson log, the tutor's Solid marks beside the student's Got it, aliyah divisions, assigned service parts with a finished mark, a per-student booklet, and family honors with private blessing links for honorees.
- **Claude-written text** (weekly guides, summaries, hooks, translations) shows at once, labeled as written by Claude and not yet reviewed; review changes the label, not who can see it.
- **Not in the product, by ruling:** streaks, scores, daily goals or leaderboards; student recordings; building or sharing source sheets (stars and chosen verses stay on the device); D'var Torah, mitzvah projects and family logistics; visible transliteration outside the service course; notifications beyond sign-in, invitations and account mail (reminders and the weekly digest are built and parked).
- **Generated chant** is not built for students: it is gated behind G1 (pitch), G2 (technical checks) and G3 (Daniel's listening review), and no code path serves it.
- Never in the repository: licensed text, student or family data, recordings, rendered audio, model weights or credentials.

## Brand Commitments

The name is CRC Torah, at torah.centralreform.org; earlier addresses still work. Beit Mitzvah names the preparation program. The bar is "useful, intuitive and beautiful, and fun to use; never cringe, boring or complicated" (Daniel 2026-10-16). The look is "Song session" with the 1.9 visual system (`DESIGN.md`). Fun comes from color, type and scale, never from mascots, confetti, badges, emoji or pep talk; copy is plain and adult-respectful, uses the child's name and never pronouns, has no exclamation points, and spells the American way. Every page carries "A project of Rabbi Daniel Bogard" on CRC's site, and every text, recording and Claude-written piece keeps its credit or label.

## Evidence on Hand

- Rulings in force: `docs/planning/RULINGS.md`; authority: `docs/planning/2026-10-15-kickoff/MISSION.md`.
- Where the work stands: `docs/planning/2026-10-15-kickoff/STATE.md`; releases: `CHANGELOG.md`.
- Design: `DESIGN.md` and the specs under `docs/superpowers/specs/`.
- No real family has used the site yet; the family pilot waits on Daniel. Automated tests and agent reviews cover the software; they do not show that students learn.

## Product Principles

- Make the reading and the next useful step easy to find.
- Show rather than hide texts, recordings and study tools; keep people's data with them and their staff.
- Keep child identity, parent access and tutor responsibility explicit.
- Preserve textual and musical provenance.

## Accessibility & Inclusion

Mixed Hebrew and English directionality, full cantillation rendering and text enlargement are essential to the content. Controls work from the keyboard, trope families have identifiers beyond color, and the site follows the device's dark setting where it offers one. Phone, tablet, laptop and Zoom teaching are all supported settings.
