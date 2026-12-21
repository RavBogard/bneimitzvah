# CRC Torah

A place to read, study and learn to chant Torah and haftarah, made for Central Reform Congregation in St. Louis and live in public beta at [torah.centralreform.org](https://torah.centralreform.org). It is for Rabbi Daniel Bogard preparing each week, for Beit Mitzvah students (adults and children) with their tutors and parents, and for other rabbis who run a copy of their own.

Every reading opens as one page with the tabs Overview, Sources, Read and Chant. Read sets the Hebrew beside English with the reader's choice of Sefaria commentaries; Sources gathers the texts the tradition returns to; Chant plays human recordings with word highlighting, trope colors and a tikkun. Learn teaches chanting step by step (Torah, haftarah and the rare signs) and the Shabbat service. Signed in, each person has My Readings; students, parents, tutors and the rabbi each have their own pages for an assigned reading, lessons, service parts and family honors. [PRODUCT.md](PRODUCT.md) describes the product in full.

Recordings are human: Cantor Wendy Shermet is the default voice, with other cantors and PocketTorah filling gaps, each with its own credit. Generated chant audio is neither built nor released: no student hears it until it passes Daniel's listening review. The trope engine in `trope/` computes chant scores from the te'amim using published melody tables. Its history-preserving move from the `trope-engine-research` branch of [RavBogard/haftarah](https://github.com/RavBogard/haftarah) keeps its research history and standalone tests. Daniel confirmed noncommercial use and public repository inclusion of the Binder/Avery tables; [the provenance note](trope/PROVENANCE.md) records the separate code, table and fixture terms.

## Status

Public beta since v2.0.0; the current version and what changed in each release are in [CHANGELOG.md](CHANGELOG.md). No families have been invited yet. [STATE.md](docs/planning/2026-10-15-kickoff/STATE.md) says what is released, in progress and next; [RULINGS.md](docs/planning/RULINGS.md) lists Daniel's rulings in force. Another congregation can run its own copy: see [DEPLOYING.md](DEPLOYING.md).

## Run it

Node 24 LTS and npm. Dependencies are pinned exactly in `package-lock.json`.

```
npm ci
cp .env.example .env.local      # fill in locally; never commit
npm run dev
npm test                        # engine, policy/isolation and app (Vitest), no network
node --test "tests/trope-*.test.mjs" # engine only; no npm dependencies required
npm run typecheck
npm run build
npx playwright install chromium # one-time browser download for local checks
npm run test:e2e                # Playwright
```

`npm test` runs engine, policy/isolation and application tests against offline fixtures and PGlite. CI runs on Linux and also checks the production build, native PostgreSQL authority, HTTP and browser behavior against a built server, and Playwright on desktop, tablet and phone. Use the existing isolated test harnesses for subprocesses; they do not inherit application credentials. Production schema changes are applied with `scripts/db-migrate.mjs` as DEPLOYING.md describes.

## Never in this repo

This repository is intended to be public. JPS or any other licensed translation, student or family data, recordings, rendered audio, model weights and credentials never enter it. Text is fetched from Sefaria at runtime under the reviewed provenance and storage rules. `tests/never-in-repo.test.mjs` checks tracked content, staged blobs and untracked publish candidates, including ignored files if force-staged. Local ignored files, including `.local-data/`, are outside the publish set and must never be committed.

The guard detects prohibited filenames, known credential formats, non-synthetic email addresses and publisher/version markers in data files. These heuristics cannot prove a text's licence or identify every piece of personal data. New fixtures still require review and provenance; the synthetic portal fixture path is not permission to commit real student information. Failures report filenames and reasons without printing matching content.

## Credits

- Texts and links: [Sefaria](https://www.sefaria.org). Hebrew: Miqra according to the Masorah (CC BY-SA). English: THE JPS TANAKH: Gender-Sensitive Edition (JPS, 2023, CC BY-NC) and the other editions as credited on the page.
- Calendar and readings: [Hebcal](https://www.hebcal.com) (CC BY 4.0).
- Recordings: Cantor Wendy Shermet, Temple Israel, Omaha (the default voice); Hazan Rotem Cohen for the Karaite Jews of America; Cantor Josh Finkel, CRC (on CRC's site only); [PocketTorah](https://archive.org/details/PockettorahAudioFiles) audio by not-a-box media lab (CC BY-SA 3.0). Each recording carries its own credit on the page; no recording is stored in this repository.
- Commentaries and sources: Sefaria, each with its edition and licence as shown on the page. Verse attention counts: a numeric [TorahHeatMap](https://github.com/RavBogard/TorahHeatMap) snapshot of Sefaria links (CC BY 4.0).
- Word analysis: STEPBible TAHOT and TBESH, data created by www.STEPBible.org based on work at Tyndale House Cambridge (CC BY 4.0); Open Scriptures Hebrew Bible morphology (CC BY 4.0); Westminster Leningrad Codex (public domain).
- Melody tables: transcribed to scale degrees from the Binder/Avery tables (Standard Reform) and from Idelsohn, *Thesaurus of Hebrew Oriental Melodies* (Moroccan); each table and cell cites its source.
- Syllables: [havarotjs](https://github.com/charlesLoder/havarotjs) by Charles Loder (MIT), vendored in `trope/vendor/havarotjs/`.
- Fonts: Noto Serif Hebrew and Bricolage Grotesque (SIL Open Font License 1.1); Taamey Frank CLM and Stam Ashkenaz CLM by Yoram Gnat, Culmus project (GNU GPL v2 with the font exception). Licences and sources sit beside each font; see [the font provenance](public/fonts/PROVENANCE.md).

## Licence

Code: MIT (`LICENSE`). Binder/Avery tables (`trope/cells/haftarah.json` and `torah.json`): permission for noncommercial use and public repository inclusion, reported and expressly confirmed by Daniel on 2026-10-15; this does not grant unrestricted commercial use or sublicensing. See [table permissions](trope/cells/README.md). MAM fixture Hebrew and adaptations: CC BY-SA 4.0; Hebcal fixtures: CC BY 4.0, with [attribution and modification notices](tests/fixtures/trope/NOTICE.md). havarotjs retains its MIT notice. Each material keeps its own terms.
