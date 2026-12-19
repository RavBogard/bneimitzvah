# What helps a beginner chant new Torah words?

19 December 2026 · CRC Torah · [Proposed teaching and evaluation plan](../plans/2026-12-19-torah-chanting.md)

**Teach one short verse, then change the words.** A beginner who can sound out pointed Hebrew should hear a human reader, sing a small part, and try it alone. While the sound is fresh, invite them to use it on a second phrase. On another day, see what they can do with a third. The next decision depends on what they actually sing.

The biggest uncertainty is whether an explicit connection between the marks, the sound and a second example improves independent preparation enough to justify the time it takes. A clean player with a good example and a repeat button is a serious competitor. Test against it before rebuilding the course.

## What the existing course already does

Reviewed the [December 19 source snapshot](https://github.com/RavBogard/bneimitzvah/tree/a68d26acf23cc214dd9adca2c24efe30d79cf7a8) and [October evidence](../../archive/planning/2026-10-24-chanting-program-review/EVIDENCE.md). October's implementation handoff predates integration. These observations come from the code present in December. No learner behavior is inferred from source.

| Observation | Decision |
| --- | --- |
| [The catalog](../../../src/lib/learn/lessons.json) has 12 Torah entries, 68 example entries and 53 distinct verse references. [Recommendations](../../../src/lib/learn/recommendation.ts) already bring a whole verse forward after the two endings. | Put one usable ending and the rest of its verse together from the beginning. Keep the catalog as a reference. |
| [Lessons](../../../src/components/learn/lesson.tsx) open with audio, explanatory text and marks. [Sound practice](../../../src/components/learn/sound-practice.tsx) then has separate controls for echo, solo, comparison, repair, contextual practice and finishing. Optional questions can be skipped. | Preserve the actions a learner needs. Remove the obligation to walk through a screen for each mental step. The learner should be able to sing just after playback stops. |
| The [starter selector](../../../src/lib/learn/first-verse.ts) can favor a short verse containing a family the student has never tried. A [review pool](../../../src/lib/learn/pools.ts) can draw from other parts of a loaded verse. | Choose the first pair deliberately. Keep evaluation verses outside instruction and rehearsal. A familiar prayer is a poor test of transfer. |
| [Passage preparation](../../../src/components/learn/passage-preparation.tsx) already offers joins, a solo attempt and recovery. [Progress](../../../src/lib/learn/progress.ts) and practice-day credit record activity. | Link directly into passage work. Never turn an end screen, calendar day or self-report into a claim about the voice. |
| The introduction says all verses divide at etnachta. The next lesson softens this. [Leviticus 4:1](https://www.sefaria.org/Leviticus.4.1) is a counterexample. | Teach the verse at hand. Say “Here the voice rests. There’s more to come.” Check universal claims about word counts, mark placement and pitch against counterexamples and the actual rendition. |

## Which patterns buy useful practice?

I counted the Hebrew accents directly in the [Open Scriptures Hebrew Bible Project's Westminster Leningrad Codex](https://github.com/openscriptures/morphhb/tree/db6c5c9b46b8f39346f10915ddb1a70dcd429901/wlc). The [project identifies the WLC text as public domain](https://github.com/openscriptures/morphhb#readme). No text, morphology or audio was added to the repository.

| Written sign | Verses containing it out of 5,853 | Share |
| --- | ---: | ---: |
| Tipcha | 5,853 | 100.0% |
| Mercha | 5,154 | 88.1% |
| Etnachta | 5,482 | 93.7% |
| Munach | 4,597 | 78.5% |
| Zakef katan | 4,434 | 75.8% |
| Tevir | 2,344 | 40.0% |
| Revia | 2,116 | 36.2% |
| Segol | 368 | 6.3% |
| Pazer | 149 | 2.5% |

This supports starting with a tipcha leading to a verse ending, adding the internal rest and bringing in zakef katan early. **371 verses lack etnachta.** The signs overlap. Their percentages cannot be added or interpreted as the percentage of Torah a student can chant. A sign's musical realization depends on context, stress and tradition. A rare sign in tomorrow's assigned reading matters more to that learner than its global frequency.

### A practical set of teaching examples

Of 5,361 verses remaining after a conservative editorial filter, 32 have the written sequence mercha, tipcha, etnachta, tipcha before the final silluq. This gives us different words over the same written pattern. It does not guarantee interchangeable performances. These are authoring candidates, with a human recording check still needed for musical fit.

| Reference | Proposed use | Decoded verse | Last two timed words |
| --- | --- | ---: | ---: |
| [Exodus 25:8](https://beitmitzvah.centralreform.org/read?ref=Exodus%2025%3A8&kind=torah) | First two-word ending, then all five words | 8.54 s | 3.88 s |
| [Genesis 42:26](https://beitmitzvah.centralreform.org/read?ref=Genesis%2042%3A26&kind=torah) | Try a shorter ending, then hear it | 11.62 s | 2.93 s |
| [Numbers 33:5](https://beitmitzvah.centralreform.org/read?ref=Numbers%2033%3A5&kind=torah) | Reserve for a later attempt, check itinerary custom first | 10.24 s | 3.18 s |
| [Leviticus 25:43](https://beitmitzvah.centralreform.org/read?ref=Leviticus%2025%3A43&kind=torah) | Alternative with longer words | 10.55 s | 4.28 s |
| [Numbers 24:5](https://beitmitzvah.centralreform.org/read?ref=Numbers%2024%3A5&kind=torah) | Optional familiar example. A prayer melody may intrude | 10.34 s | 3.97 s |
| [Exodus 19:25](https://beitmitzvah.centralreform.org/read?ref=Exodus%2019%3A25&kind=torah) | Reserve only if the recorded cadence is ordinary | 9.69 s | 3.76 s |

The [October starter proposal](../../archive/planning/2026-10-24-chanting-program-review/STARTER-EXAMPLES.md) favored Genesis 1:1. It remains useful later. Its ending has four units and an intervening mercha. Exodus 25:8 offers two units, a meaningful whole verse and an opportunity to keep one reader throughout. The first two lines in the table are the only pair needed to prototype.

**Checks and limits.** I used signed-out GETs on beitmitzvah.centralreform.org. For the six rows, the Shermet timing responses were ready. I checked monotone word intervals and audio digests, and decoded the public MP3s in memory. Durations agreed with the timing metadata. The final column spans the start of the penultimate word through the end of the last. It describes these recordings only. Use [the app's binding and clipping logic](../../../src/lib/learn/phrase-audio.ts) at runtime. No listening judgment, end-to-end player validation or learner assessment is implied.

A separate 13-verse spot check found ready PocketTorah playback and word metadata for all 13, with Shermet timing returned for 10. Genesis 1:1, Genesis 31:45 and Exodus 40:11 lacked that second timing in this check. This is a selected sample. It gives a concrete reason to guard against changing readers mid-exercise. The torah.centralreform.org hostname returned 404 for the short-reference request and redirected /learn to the other host's root during this check. Verify entry links before a pilot.

**Reproduction.** Read Gen, Exod, Lev, Num and Deut XML files at the pinned revision. Count each distinct verse ID once (1,533 + 1,213 + 859 + 1,289 + 959). Concatenate descendant text of word elements outside notes, including nested enlarged letters. Count each Unicode accent once per verse for the table. For matches only, exclude verses containing a note or x-ketiv, require x-sof-pasuq, retain U+0591 through U+05AE in order including repeats and match exactly U+05A5 U+0596 U+0591 U+0596. This deliberately excludes meteg/silluq U+05BD from the sequence. Verify the final word and grouping separately in the reader. A second pass using an XML DOM independently reproduced the frequencies and match count. This edition's segmentation, special chants, alternative readings and chanting traditions limit generalization.

## What the evidence changes

This is a targeted review of cantillation instruction, vocal learning, reading, memory and practice design. I looked for comparisons with delayed or unfamiliar material and for results that contradicted popular methods. It is a mix of published results, abstracts where full text was unavailable, practitioner materials and observational work. I found no controlled trial in the reviewed material establishing a best sequence for novice Torah readers. The proposed sequence is a testable judgment.

### What Torah teachers do

- [Kol Kore's teachers’ guide](https://kol-kore.org/en/cantillation-trope-teachers-guide/) moves from hearing and repeating signs to locating them in text, combinations, verses, a reading and unpointed text. [Sohn's review of Portnoy and Wolff](https://www.cantoreducator.com/about/thesis/thesisChapter5_6.shtml) describes cumulative practice on real verses. Retain the move from a small task to the whole reading. Test whether a two-word phrase can do the introductory work faster than a sign inventory.
- [TropeTrainer](https://www.tropetrainer.com/tutor/torah/lesson-tips) emphasizes modeling, repetition and isolated word replay. [Munro's field observations, pp. 89–92 of the PDF](https://escholarship.org/content/qt69k88878/qt69k88878.pdf#page=90) describe different congregational approaches, including preparation without teaching the signs. Someone can succeed on a prepared reading by ear. If that person wants to prepare another, test that ability separately. These accounts document practice without establishing superiority.

### What to do when someone struggles

- [Svec's synthesis of 34 quasi-experimental studies of children aged 5–11](https://journals.sagepub.com/doi/10.1177/0305735617709920) found an average instruction effect of g = 0.43. Feedback and auditory discrimination were promising in subgroup analyses. These comparisons cannot isolate the best technique for a 12-year-old. If two endings are confused, try one contrast with a consistent voice and return to chanting immediately. Keep an ear exercise only if the next sung attempt improves.
- [Singing accuracy across the lifespan](https://pubmed.ncbi.nlm.nih.gov/35711077/) found no strong late-life decline in an online sample spanning ages 6–99. This observational result supports offering adults the same musical ambition, with control over pace and help. No mandatory placement test or age-based ceiling.
- [A study of 39 occasional singers](https://pubmed.ncbi.nlm.nih.gov/19673763/) found that singing familiar melodies on one syllable reduced errors compared with singing lyrics. Try one pass on “la” when the words obscure the tune. Immediately restore the Hebrew. The study measured immediate performance on familiar songs, leaving transfer to Hebrew unproven.
- [Self-evaluation research](https://nyaspubs.onlinelibrary.wiley.com/doi/full/10.1111/nyas.15081) found useful relationships between self-report and singing ability. [A different task with 18 trained sopranos](https://pubmed.ncbi.nlm.nih.gov/34011458/) found frequent overestimation of their own pitch accuracy. Let people choose help. Have a knowledgeable listener judge pilot outcomes. A novice who consistently repeats an error after comparison needs a specific cue or a tutor.

### Why ask for another attempt on another day?

- [The IES practice guide](https://ies.ed.gov/ncee/wwc/PracticeGuide/1) supports spacing, examples alternating with practice and active retrieval. [Pan and Rickard's meta-analysis](https://pubmed.ncbi.nlm.nih.gov/29733621/) found average transfer benefits over re-exposure with substantial differences by task. The relevant retrieval task here is chanting from the Hebrew. A multiple-choice sign name gives little information about that performance.
- [Katz, Ando and Wiseheart](https://link.springer.com/article/10.1186/s41235-021-00345-7) tested a learned song after three weeks. Spacing helped recall, especially lyrics. The melody evidence was weaker and two spaced schedules were similar. Check words and tune separately. Three days is a practical pilot interval, with no claim that it is optimal.
- [A randomized repeated-reading comparison with 130 students](https://pubmed.ncbi.nlm.nih.gov/29861021/) found benefits for maintenance with greater repetition but little separation on new passages. Reading fluency differs from chant. The useful warning is that practicing one text successfully can conceal difficulty with another.
- [Ten advanced clarinetists](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2016.01251/full) showed some advantages for alternating pieces, varying by judge. [Twenty advanced violinists](https://journals.sagepub.com/doi/full/10.1177/00224294231222801) retained blocked practice best after a day. Neither sample answers how beginners should chant. Let someone settle into one short phrase before changing the words. Skip a complex mixing algorithm.
- [Duke, Simmons and Cash](https://journals.sagepub.com/doi/10.1177/0022429408328851) observed that correct practice trials tracked later piano performance better than total time. This is correlational. Use one focused repair and try the phrase again in context. Counting minutes or repetitions can reward rehearsal of mistakes.

### Does a game earn its time?

[Sailer and Homner](https://link.springer.com/article/10.1007/s10648-019-09498-w) found small positive average effects in several areas, with less stable motivational and behavioral results in higher-rigor subsets. The comparison of interest here is whether an extra feature leads to more useful singing or better recall within the same practice time. Start with the pleasure of finishing a real verse. If learners hesitate to try alone, test a single invitation to finish the verse after the reader stops. Drop it if learners spend more time operating it or become dependent on the lead-in.

## What could overturn the recommendation?

If plain replay produces equally good independent preparation with less friction, use plain replay. If a learner can reproduce both examples yet cannot adapt the ending to new words, teach the point where the tune meets the stressed syllable more explicitly. If both approaches fail despite accurate spoken Hebrew, investigate the sound model and availability of feedback before adding content. If solo chanting improves but unpointed reading fails, work on the transition to the scroll separately.

The [plan](../plans/2026-12-19-torah-chanting.md) turns those alternatives into a small comparison with explicit stop rules.
