# Read with the commentators you choose

## Settled decisions (Daniel, binding)

- Put commentary directly in **Read**, including the verse picker shown in Daniel’s Bo screenshot. A reader can choose Rashi alone or browse the full range of Sefaria commentaries and select several.
- Remove the weekly guide picks and “Chosen by Claude” from the book button in Read. The shortlist belongs in **Sources**, which must also let people explore all the sources.
- Use TorahHeatMap to answer **Where should I spend my study time?** Make verses that drew particular attention in the tradition easy to spot and open.

## Approved experience, December 20

The approved Bo prototype is retained outside the shipping checkout. [Read Bo](https://beitmitzvah.centralreform.org/read?date=2027-01-16&step=read) · [Explore Bo](https://beitmitzvah.centralreform.org/read?date=2027-01-16&step=sources)

**Read answers “Who do I want to read alongside the text?”** On Bo, open Read, choose **Commentaries · Rashi**, then tap the book beside Exodus 10:1. Rashi opens immediately under the English. Tap the next book and the same selection follows. The first and last verse controls still choose the passage. No trip through More, range confirmation or change of reader.

**Sources answers “Where should I begin?”** At the top, show a short, tappable **Most discussed in Bo** list with the leading verses, a short subject cue where available and the reason each surfaced. Selecting a verse opens its Hebrew, English and linked works in context. **Read around this verse** returns to the right aliyah and verse. Back restores the same filter and place.

### Read

1. Put the single **Commentaries** control above the first verse, visible both while picking and after choosing a passage. Show the current choice in its label, abbreviating long lists as “Rashi + 3”. Keep the existing verse number and book as separate targets. Every verse has a book, including verses without a guide pick.
2. The book opens one inline panel at the verse, with **Change** and **Close**. Default to the reader’s existing choices, otherwise Rashi. With no selected works, open the chooser from the book. A single chosen commentator opens directly. Several appear in chosen order with compact excerpts and individual expansion. Load more as needed. Keep the Hebrew and English in their usual positions and the active verse stationary when another panel collapses.
3. In the chooser, put **Just Rashi**, **Text only** and selected works within reach above search. Show works available on the current verse first, then elsewhere in the passage. Match English and Hebrew names, punctuation variants and initials. A row shows one work, its Hebrew name and where it appears. For example, Rashi covers 8 of 11 verses in Bo’s first aliyah, Ibn Ezra 11 of 11. Let readers select any number without dismissing the chooser. **Done** returns to the same verse. A one-off preview leaves the selection unchanged.
4. Keep choices across verse and aliyah changes. A gap on Exodus 10:4 reads “No Rashi on this verse” with **Next Rashi · 10:5** and **Browse 16 commentaries**. Never silently substitute a different author. For a mixed selection, show available works first. Keep quiet about gaps until asked. Show Hebrew alone when English is missing.
5. Keep Read calm. No density colors on sacred text, duplicate heading, second toolbar, guide blurbs or author ranking. A book can indicate availability for the selected works. Show the broader count in the panel. Preserve existing word cards, notes, English and text-size settings, Compare translations, source stars, print and sharing. Keep explicit weekly bookmarks separate from automatically displayed picks.

### Sources

- Offer **Greatest hits** for the existing curated guide and **Explore all** for discovery. Attribute the curated selection and any original translations in their own contexts only. Stars remain private bookmarks. An opened Sefaria work carries its edition and credit.
- Make the study starting points visible before a long list. Default to the whole portion. Let the reader narrow to an aliyah or the selected range. Keep the map in Torah order with chapter breaks. Use one restrained color scale, accessible labels and real button targets. Selecting a verse keeps its neighbors visible. On a phone use a short ranked list and a collapsible map.
- Recompute the leaders and shading within the visible scope when changing the kind of source. For a single work, highlight where it comments and offer next/previous matches. Searching must include all works in scope, including rare works, across Hebrew and English titles. Group multiple citations under a work and open the cited text in place. Keep non-commentary categories, including Midrash, Talmud, Halakhah, Hasidut, Kabbalah, quoting commentaries and uncommon categories, discoverable.
- Count **links** for attention and **distinct works** for reading choices. A single prolific author can contribute many links. Name the unit and scope, expose both on inspection, and avoid equating discussion with importance. A missing response is unknown. A successful empty response is zero. Label partial coverage and avoid ranking an incomplete portion as complete.

| Filter across Bo | First place to look | TorahHeatMap links |
| --- | --- | ---: |
| All | Exodus 12:2 | 589 |
| Commentary | Exodus 12:15 | 123 |
| Midrash | Exodus 12:20 | 227 |
| Talmud | Exodus 13:13 | 36 |

These are counts from [TorahHeatMap’s Bo snapshot](https://github.com/RavBogard/TorahHeatMap/blob/main/data/bo.json). The preview extracts counts only. Live Sefaria data can change. In the first aliyah alone, the December 19 check found 135 distinct linked titles on 10:1, including 52 commentary titles across 111 commentary links. The most Midrash titles were on 10:5, with eight. Whole-portion and aliyah results answer different questions.

**Show when one work dominates.** The [live links for Exodus 12:20](https://www.sefaria.org/api/links/Exodus.12.20?with_text=0&with_sheet_links=0&category=Midrash) included 229 Midrash links across eight titles. Midrash Sekhel Tov alone contributed 216. [Exodus 12:2](https://www.sefaria.org/api/links/Exodus.12.2?with_text=0&with_sheet_links=0&category=Midrash) had 122 links across 19 titles. A reader preparing a discussion may prefer 12:2 for the variety. Show a short factual note when a single work accounts for more than half of ten or more links across multiple works. Recompute from the opened verse. Use a single dated set of counts for the map and rankings in production.

### Scope of the sample

The standalone design samples illustrate Read and Explore all in dark mode. Read covers Exodus 10:1–11, with in-memory choices. Explore all uses live source metadata for those verses and on-demand lookups for the portion’s leading verses. Greatest hits points to the existing guide. Other site navigation, account settings, assignments and passage editing are outside the sample. The standalone sample contacts Sefaria directly for public references. The integrated version should use the portal’s existing server readers.

## Integration and checks

Design baseline is [main f8d2ad01](https://github.com/RavBogard/bneimitzvah/tree/f8d2ad010c5bba17c2b3928c3b28d1518fded886) and the live Read tab. Daniel approved this direction and authorized deployment December 20. The preview is an interaction sample for Bo.

- Replace the guide-only dependency of `useSourcesAt` in `public-reading/week-passage.tsx` for both Choosing and Chosen. Stop injecting `VerseSourceCards` there. Preserve the separate guide, print and starred-source paths in `week-home.tsx`. Bring the existing Study tools into the same verse context before retiring the duplicate More → Commentaries reader. Check public and saved reading callers, including private note visibility. Keep Chant unchanged.
- Use a common metadata index for Sources and Read. Query the [Sefaria Links API](https://developers.sefaria.org/reference/get-links) server-side for canonical bounded ranges with text and sheet links off. Use the commentary filter for a cold Read request, reuse the complete answer when available. Split dense ranges and page work lists within existing byte/time limits. Avoid preloading text for a portion. Keep only public reference data in shared caches. Send no identity, personal choices, notes or searches upstream. Follow [Sefaria attribution rules](https://developers.sefaria.org/docs/usage-of-our-name-and-logo) for the links and existing per-edition display rules for text.
- Group verified anchors including expanded ranges, deduplicate by verse and exact citation, retain work identity independently of display title, and preserve all linked segments. Do not exclude already selected works. Trim ordinary edge spaces from bounded display labels locally before validation. Keep citation and anchor validation intact. In a memory-only check this recovered Kitzur Ba’al HaTurim on Exodus 10:1 and both Ba’al HaTurim titles on Genesis 44:18. No changes to the signed-in assignment parser.
- Reuse the registered editions for established works and the existing on-demand source reader for others. Preserve explicit Hebrew and English credits. If text fails, keep the title with retry and the exact Sefaria link. Never make a failed request look like an absent comment. Use bounded concurrency, cancel stale responses, and retain reading and selection through loading.
- Keep extended choices in the current reading session initially. Seed from existing preferences without writing dynamic identifiers through the three-work account format or silently truncating a list. Keep the text-only choice distinct from an unset preference. No new sync, printing or publication of a reader’s selections.
- Test signed out and signed in at phone, portrait iPad and desktop widths in both themes. Exercise keyboard, screen reader labels, zoom, touch targets and the bottom bar. Choose a first verse, open a book, change authors, then choose the last verse. Test four or more authors, a sparse verse, a Hebrew-only work, no guide, partial data, a very dense verse, back navigation, and a stale request during rapid switching. Use synthetic content for automated tests.

## Where the counts come from

The source is the [December 20 import of TorahHeatMap](https://github.com/RavBogard/TorahHeatMap/tree/b0b736f9b8fd2484820ccc2f6f63d3a481c0488c/data). Sefaria supplies the links under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). TorahHeatMap grouped the links by verse and category. The portal selects numeric fields and indexes them in canonical reading order. It ships no source bodies, translation data or guide files from that import.

For the next refresh, select the 54 single-portion files in the pinned data directory, excluding the summary. Read the verse references and their integer counts in memory. Match all references against the first five books of the portal’s numeric catalog. Reject missing, extra or repeated verses, negative counts and invalid categories. Regenerate in catalog order, check the known leaders above against the new snapshot, then rerun repository protection and Sources tests. The December 20 import covers 5,846 verses with no gaps or duplicates. A new snapshot can change which verses lead. Live source counts and snapshot counts need separate labels.

## Open items that wait on Daniel

None for the design. This proposal keeps the existing tab set where no guide exists. Read still offers the full commentary chooser there. Extending Sources to readings that currently have only Read and Chant would change the December 19 navigation decision.
