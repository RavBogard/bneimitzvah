# Learn to chant Torah

19 December 2026 · [Research and source checks](../research/2026-12-19-torah-chanting.md)

**Implementation amendment, December 19.** Daniel asked to proceed with the full plan. Carry the simplified format through the existing Torah material in a reversible route. Keep the prior course accessible. The comparison below will determine which teaching elements to retain or change. No learners have participated. The family pilot remains Daniel’s decision under the project rulings.

**Build one lesson first.** Give someone who can sound out pointed Hebrew a short Torah verse they can chant today. Find out whether they can use what they learned on different words a few days later. Spend the next round of work on the difficulty we actually observe.

## What a learner sees

One large, readable Hebrew phrase. One main action. Hear the human reader, then sing in the silence. Replay and word help stay within reach. The next phrase appears in the same place. No quiz, timer, placement, microphone, notation lesson or required account. Keep trope and vowels visible. Optional color supplements the marks.

Use the same material for adults and children. Offer a short stop after a success and let a learner keep going. An adult can open the explanation or start on their own passage immediately. A child can do the same. People who learn by ear can use the model whenever they need it. A learner who already chants can skip to a verse or the reader.

### The first visit, in about five minutes

These are coaching cues for a rehearsal with the current reader. They need no new software. The times cap our instructional overhead. The learner never races a clock.

| Moment | What happens | Suggested cue |
| --- | --- | --- |
| First 30 seconds | Show the last two words of [Exodus 25:8](https://beitmitzvah.centralreform.org/read?ref=Exodus%2025%3A8&kind=torah). Play once and leave space to sing. | “Listen. When the voice stops, sing those two words back.” |
| First minute | Let the learner try from the same Hebrew, in their own range, without the reader leading. | “Now try those words on your own.” |
| Next minute | Replay once if helpful. Point to the two written cues and the stress in this rendition. Naming them is optional. | “Hear where the tune changes? Try it on that syllable.” |
| Next two minutes | Hear the opening three words. Echo that part. Put it straight into the familiar ending, then try the verse alone. | “Rest here, then sing the ending you know.” |
| Last minute | Show the last two words of [Genesis 42:26](https://beitmitzvah.centralreform.org/read?ref=Genesis%2042%3A26&kind=torah). Let the learner sound them out. Offer audio immediately if requested. | “Same marks, new words. How would you sing the ending?” |
| Stop | Listen after the attempt, then sing it once more if useful. | “Next time, start by trying that ending before you press play.” |

**What to point out if needed.** In Exodus 25:8, draw attention to the stress on the final syllable of each of the last two words, “ti” and “kham.” In Genesis 42:26, listen for “khu” and “sham.” The lead-in gets shorter. Ask the learner to speak those two words naturally, then fit the familiar musical gestures to the stressed syllables. Point in the Hebrew itself. These syllables are a coaching reminder, never a second line of transliteration. This pair tests changing word length with final stress held steady. Save the shift to a different stress position for a later example.

If the first phrase takes the whole visit, stop there and resume with it. Avoid making a learner press a button to certify every echo. Never imply the app heard them. If the learner only wants help with their own reading, start with an appropriate phrase there and return to its context.

### When it goes wrong

| What you hear | Smallest useful intervention | Return to the task |
| --- | --- | --- |
| The spoken Hebrew stalls | Tap one word, hear it and say it with the stress. | Speak the phrase once, then chant it. |
| The words are right but the melody disappears | Echo the last short turn on “la” once in a comfortable range. | Put the Hebrew back immediately. |
| The tune breaks on a longer word | Find the stressed syllable in the model. Start there, then restore the lead-in. | Sing both words. Check the same turn on another word. |
| Each half works, but the join fails | Start just before the break and sing across it. | Try the whole verse once. |
| The learner loses their place | Find a familiar phrase start and continue. | Practice restarting there instead of repeating the whole passage. |
| An error persists or the learner cannot tell | Offer one clear comparison. Let a tutor model that exact spot if available. | Leave a way back to that word. No forced repetitions or guessed score. |

## Work in this order

### 1. Rehearse the lesson with existing tools

Astra owns the musical and product choices with Daniel. Start from the [six checked candidates](../research/2026-12-19-torah-chanting.md#a-practical-set-of-teaching-examples). Audition each intended cut in context. Check the words, stress, audible start and release, ordinary versus special or final cadence, voice consistency and congregational variation. This is an editorial check on examples paired for teaching. Existing human playback remains open under the [project rulings](../../planning/RULINGS.md).

First choice is Exodus 25:8 followed by Genesis 42:26. A useful second example shares the audible pattern and changes the number of syllables without introducing a new tune. Try the pair in both orders. Keep at least two comparable, less familiar references entirely outside teaching. Check familiarity, word difficulty, special customs and all recordings before assigning their roles. If a pair fails, replace it or teach one verse. Preserve the learner's original reading and return link.

**Exit** — Daniel can run the short lesson and a plain replay comparison from the reader. One prompt is enough to start. Identify the smallest missing interaction, if any. Do not commission an entire course to run this test.

### 2. Compare the two approaches

Use the field protocol below when Daniel opens the pilot. Until then, Daniel can rehearse both flows, check the musical examples and challenge the scoring rules. Simulated sessions can reveal confusing navigation or audio errors. They cannot answer the learning question.

**Exit** — Identify where independent chanting fails, how much help learners need and whether any added prompt earns its time. If the reader already suffices, make it easier to enter and resume there. If a software obstacle prevents a fair comparison, build just that part of step 3 in isolation first.

### 3. Build the smallest useful beginner route

One Sol owner in a separate current-main worktree handles the shared Learn files. Astra reviews the design and integration. Keep the current path accessible while comparing. Coordinate ownership before touching shared screens.

| Area | Bounded change | Acceptance check |
| --- | --- | --- |
| [Home](../../../src/components/learn/home.tsx), [start](../../../src/components/learn/learning-start.tsx), [recommendation](../../../src/lib/learn/recommendation.ts) | One prominent start or resume action for Torah beginners. Keep direct passage, ear-first, chart and experienced-reader access. | Signed-out and returning learners can reach or resume Hebrew without a questionnaire. Existing deep links, Haftarah and service work still open. |
| [Lesson flow](../../../src/components/learn/lesson.tsx), [sound practice](../../../src/components/learn/sound-practice.tsx), [catalog](../../../src/lib/learn/lessons.json) | Reuse one score and player. Move explanations and drills behind help. Replace inaccurate universal rules. Teach the selected verse and a matched second ending. | First play is immediately available when audio loads. A learner can replay, skip, repair and sing the whole verse. Finishing credits practice honestly. |
| [Course loading](../../../src/components/learn/course-data.ts), [audio](../../../src/lib/learn/phrase-audio.ts), [verse analysis](../../../src/lib/learn/verse.ts) | Use existing validated references and real timings. Respect maqaf groups, stress, actual voice attribution and silence on a solo attempt. | Reject wrong text, clipped or missing timing and unknown cadence for paired examples. Give a working alternative or the original reading. Never splice readers as though they were one. |
| [Passage](../../../src/components/learn/passage-preparation.tsx), [review](../../../src/lib/learn/verse-review.ts), [progress](../../../src/lib/learn/progress.ts) | Reuse existing practice, delayed review, selected-child context, offline recovery and calendar semantics. | No double credit, cross-learner carryover or invented evidence of singing. Keep existing progress and reading context after a return. |

Use the established Annotated score direction. Check phone, tablet and laptop, keyboard and Zoom-scale reading. Run focused Learn course, phrase-audio, production, word-highlight, preparation, progress and selected-child tests. Exercise the relevant Learn Playwright suites, including fallback, offline and direct links. Run typecheck, repository protection and required CI before integration. Preserve independent reviews for any protected work. Keep this change out of auth, recording access, schema, generated chant, storage and unrelated Study releases. Roll back by restoring the prior entry and recommendation with existing lesson IDs and progress intact.

### 4. Expand through real readings

Use existing material for the full path. Reserve additional activities for difficulties seen in the pilot. Each row is a task, with the current reading determining the next pattern. These are authoring notes, never a student checklist.

| Task | What gets harder | What lets the learner move on |
| --- | --- | --- |
| Another ending | Add or remove a lead-in, change stress or word length. | Can fit the tune to new words and repair one uncertainty. |
| Another verse | Contrast a rest with an ending. Introduce a verse without etnachta. Bring in zakef katan, then tevir or revia when needed. | Can find the phrases, prepare and chant a different short verse. |
| A short reading | Join two or three consecutive verses. Learn the actual ending of the reading when relevant. | Can start mid-passage, continue after a slip and finish without the model. |
| A scroll reading | Use the tikkun for a prepared passage. Remove audio support, optional color, then compare pointed text and letters only. Restore help at one difficult word. | Can read the prepared passage in the intended format. Rehearse with the actual scroll and a human guide when available. |
| A new assignment | Choose practice steps independently, using ordinary references, the chart or a tutor for a specific problem. | Can prepare another section and chant it after a delay. Check again months later before claiming durable independence. |

A person may prepare a reading by ear while still learning to interpret the marks. Describe both achievements separately. Skip gamification in the first version. If hesitation to sing alone emerges repeatedly, try letting the learner finish a verse after the voice stops, then check that they can also start without it.

## Field protocol for the first decision

**Question** — In equal practice time, does a short prompt connecting the marks and stressed syllables to a second phrase help a beginner chant a fresh ending three days later?

**Scope** — A proposed first round of 12 beginners, six children and six adults, is a feasibility check. Daniel controls real-family testing. No outreach, recording, new telemetry or data collection is part of this plan. When authorized, use live listening and keep any learner notes in the approved private setting, outside the repository. Offer breaks and a way to stop.

1. **Before practice.** Check spoken decoding on comparable words and ask about prior chant, familiarity and hearing or access needs. If a reference is already known, use a reserved alternative. Pair learners within age group by decoding ease and prior experience. Randomly assign one in each pair to each method. Keep the trained texts and order the same for both members. Alternate the order between pairs where musically appropriate.
2. **Five minutes.** Both groups get the same Hebrew, reader, two examples, word help, practice time and opportunity to sing. Plain practice uses listen, replay, echo and solo at the learner's pace. Guided practice adds the brief mark and stress cue and invitation to try the second ending before hearing it. Give both groups a fair solo attempt. Count actual sung attempts, time to first singing and specific help needed. Never compensate a longer explanation with extra practice time.
3. **Immediately.** Hear the trained verse without audio. Note what was completed and where a cue was needed. Stop at the same time budget, even when someone only reached a phrase. Record partial attempts honestly. Offer customary help after the observation.
4. **About three days later.** Before replay, hear a reserved ending on new words with the taught pattern. This is the main comparison. Give the same brief chance to decode aloud and the same prompt in each group. Then hear the trained verse for retention. Log any intervening practice or familiarity. Offer help as soon as requested and note it. A missing visit is missing evidence.
5. **After the short course.** Give each learner a different, suitable short passage and equal preparation time with ordinary tools. See whether they choose useful repairs and chant without someone leading. Recheck after a week. For scroll readers, observe the prepared passage in letters only separately. The first experiment cannot establish these later outcomes.

### What a listener marks

Use a knowledgeable listener who did not coach the learner and is unaware of the method where possible. Agree beforehand on acceptable melodic variants for each clip. Have two listeners independently mark the first few live attempts if available. Resolve disagreement about the standard before comparing methods. A different starting pitch, vocal quality or a self-corrected slip is not itself a failure.

| For each attempt | Mark privately |
| --- | --- |
| Text | Words and stress secure, self-corrected, or still needs help |
| Chant | Recognizable pattern fitted to the words, self-corrected, or still needs help |
| Help | Independent, spoken hint, heard a model, or needed someone leading |
| Continuity on a passage | Continued independently, restarted at a useful place, or needed rescue |
| Friction | Time to first vocal attempt, number of sung attempts, point of confusion, or stopped early |

Count a **fresh ending sung independently** when the Hebrew, stress and taught pattern are secure or self-corrected without a hint, audio or another voice. Report raw counts for each group and age band, missing observations, spoken-word difficulties and help levels. Mark where an incorrect attempt became correct after one cue. Keep the listener's standard separate from the student's own confidence.

### Decide before looking at results

- **Keep plain practice by default** if it performs comparably with less effort. A small tie leaves uncertainty. It still gives us little reason to add complexity.
- **Repeat the comparison with fresh material** if guided practice helps at least two additional learners out of six on the main outcome, with no clear cost to either age group, willingness to sing or trained-verse retention. This is a practical threshold for investing in a second round, far too small for an efficacy claim. Inspect every paired result. If missing visits could reverse the decision, repeat first.
- **Change one thing and retest** if both groups struggle. Good echoes with poor transfer suggest a need for better word-to-melody examples. Poor echoes despite easy spoken Hebrew point toward modeling or feedback. Accurate singing with screen confusion calls for simpler controls. Stop using any example that teaches the wrong stress or cadence.
- **Expand only after replication and passage work.** Repeat promising changes with new people and texts. Look separately for children and adults who actually prepare a new passage and return to it successfully. If the groups diverge, adapt the trouble spot before splitting the course.

## Decided here

The route uses a shared path and a short authentic verse. The comparison uses equal time. The specific references, timing, sample size and investment threshold are working choices. No new services, voice generation, student recording, migration or deletion of the existing lessons.

### Editorial listening pass

I listened to Cantor Wendy Shermet’s Exodus 25:8 in context and to the six candidate endings using their public word timings. The final two words in Exodus 25:8 and Genesis 42:26 keep a comparable tipcha turn on the final syllable while changing the number of syllables leading into it. Numbers 33:5 works for the delayed attempt. Leviticus 25:43 moves the turn earlier in the first word. Save it for a change in stress. If the actual playback uses another source, compare the pattern in a comfortable range and allow for differences between readers.

I checked these further pairs by ear in the same recording collection. The focus is the shared gesture. Each pair can differ in starting pitch, speed, syllable placement or the notes leading to the gesture. The full Hebrew and recording stay in the reader.

| Pattern | Model | Second example | Listen for |
| --- | --- | --- | --- |
| Zakef | Leviticus 1:1 | Numbers 6:26 | The lift and landing on the last word |
| Tevir | Exodus 31:16 | Numbers 6:25 | The change of direction on the last word |
| Revia | Deuteronomy 16:18 | Genesis 24:67 | Downward movement after the opening word |
| Kadma v’azla | Genesis 22:11 | Deuteronomy 34:5 | How the two words connect |
| Segol | Genesis 1:7 | Genesis 28:16 | How the winding middle gives way to the last word |
| Telisha ketana | Genesis 2:22 | Numbers 29:7 | A quick turn that leads onward |
| Pazer | Genesis 8:22 | Deuteronomy 6:22 | Several notes on a single syllable |
| Zakef gadol | Genesis 9:13 | Exodus 32:32 | The sustained high part of the word |

For the second examples of zakef, tevir and pazer I auditioned the shared portion after the opening lead-in. Return the words to context when joining. This check concerns the examples and says nothing about how reliably a beginner will learn from them.

Held, 2026-12-21: "The end of an aliyah" (Exodus 25:8, Genesis 11:32, Genesis 25:18) and "The end of a book" (Genesis 50:26) are written but held (`"held": true` in lessons.json) until a person listens to those recordings and confirms each carries a closing cadence; their verses were chosen from a pitch-contour check, not by ear.
