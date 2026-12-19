"use client";

import { useEffect, useId, useRef, useState } from "react";
import { tikkunText } from "../../lib/hebrew/tikkun";
import type { ChantLesson } from "../../lib/learn/chant-course";
import { AudioError, PlayTile, UnitsText, phraseRequest } from "./bits";
import { useLearnServices } from "./services";
import styles from "./chant-session.module.css";

type PracticeState = "ready" | "solo";

const prompt = (mode: ChantLesson["steps"][number]["mode"], state: PracticeState) => {
  if (state === "solo") return "Your turn";
  if (mode === "try") return "Try these new words first";
  if (mode === "join") return "Put the verse together";
  if (mode === "scroll") return "Read from the letters";
  return "Hear this phrase";
};

const body = (mode: ChantLesson["steps"][number]["mode"], state: PracticeState) => {
  if (state === "solo") return "The recording is off. Take your time. Hear it again whenever you choose.";
  if (mode === "try") return "Sound out the Hebrew and try this phrase before you hear the reader.";
  if (mode === "join") return "Hear the connected verse, then chant it without the recording.";
  if (mode === "scroll") return "The scroll gives you the letters. Restore the pointed Hebrew whenever it helps.";
  return "Listen once. When the reader stops, chant the words back.";
};

/**
 * A temporary session state for a prepared human-recording lesson. The component never asks for or
 * evaluates a learner's voice. The page that owns the lesson owns progress and completion.
 */
export function ChantSession({ session, onFinish }: { session: ChantLesson; onFinish(): void }) {
  const [at, setAt] = useState(0), [state, setState] = useState<PracticeState>("ready"), [heard, setHeard] = useState(false), [showPointed, setShowPointed] = useState(false), [repair, setRepair] = useState<number | null>(null);
  const { player } = useLearnServices(), heading = useRef<HTMLHeadingElement>(null), previous = useRef(0), id = useId();
  const step = session.steps[at];
  const isLast = at === session.steps.length - 1, solo = state === "solo", scroll = step.mode === "scroll";
  const displayWords = step.words;
  const canShowFull = !scroll || showPointed;
  const playbackId = `chant:${session.id}:${at}`;

  useEffect(() => () => player.stop(), [player]);
  useEffect(() => {
    if (previous.current === at) return;
    previous.current = at;
    heading.current?.focus({ preventScroll: true });
  }, [at]);

  const move = (next: number) => {
    player.stop();
    setAt(next); setState("ready"); setHeard(false); setShowPointed(false); setRepair(null);
  };
  const next = () => { if (isLast) onFinish(); else move(at + 1); };
  const beginSolo = () => { player.stop(); setState("solo"); };
  const request = phraseRequest(step.verse, step.words);
  const plain = tikkunText(step.verse.units.slice(displayWords[0], displayWords[1] + 1).map(unit => unit.text).join(" "));

  return <section className={styles.session} data-testid="chant-session" data-chant-mode={step.mode} data-chant-state={state} aria-labelledby={`${id}-heading`}>
    <header className={styles.header}>
      <p className={styles.progress}>Step {at + 1} of {session.steps.length}</p>
      <h2 ref={heading} id={`${id}-heading`} tabIndex={-1}>{prompt(step.mode, state)}</h2>
      <p>{body(step.mode, state)}</p>
    </header>

    <div className={styles.score}>
      {canShowFull
        ? <UnitsText verse={step.verse} units={displayWords} playback={[playbackId, `${playbackId}:compare`]} className={styles.hebrew} look={unit => displayWords[0] <= unit && unit <= displayWords[1] ? "inked" : "plain"} />
        : <p className={styles.letters} data-testid="chant-letters" lang="he" dir="rtl">{plain}</p>}
      <p className={styles.reference}><bdi dir="ltr">{step.verse.ref}</bdi></p>
    </div>

    <div className={styles.controls}>
      {!solo && (!scroll || showPointed) && <PlayTile id={playbackId} requests={[request]} label={step.mode === "join" ? "Hear the whole verse" : "Hear the reader"} onPlayed={() => setHeard(true)} />}
      {solo && <PlayTile id={`${playbackId}:compare`} requests={[request]} label="Hear the reader" onPlayed={() => setHeard(true)} />}
      {scroll && !showPointed && <button type="button" className="button-secondary" onClick={() => setShowPointed(true)}>Show pointed Hebrew</button>}
      {scroll && showPointed && <button type="button" className="button-secondary" onClick={() => setShowPointed(false)}>Return to letters only</button>}
      <AudioError id={[playbackId, `${playbackId}:compare`]} />
    </div>

    {canShowFull && <aside className={styles.cue} data-testid="chant-cue" aria-label="Practice cue"><p>{step.cue}</p><p>Tap a word for help with its Hebrew.</p></aside>}

    {canShowFull && <details className={styles.repair} open={repair !== null} onToggle={event => { if (!(event.currentTarget as HTMLDetailsElement).open) setRepair(null); }}>
      <summary>Work on one word</summary>
      {repair === null
        ? <><p>Choose a word in this phrase, or hear its last word. Then speak the stress, or sing the turn once on “la,” and put the Hebrew back in the phrase.</p><div className={styles.controls}><button type="button" className="button-secondary" onClick={() => setRepair(step.words[1])}>Hear the last word</button><label className={styles.choose}>Choose a word <select aria-label="Choose a word to hear" value="" onChange={event => { if (event.target.value) setRepair(Number(event.target.value)); }}><option value="">Choose</option>{step.verse.units.slice(step.words[0], step.words[1] + 1).map(unit => <option key={unit.index} value={unit.index}>Word {unit.index - step.words[0] + 1}</option>)}</select></label></div></>
        : <><UnitsText verse={step.verse} units={[repair, repair]} className={styles.repairWord} look={() => "inked"} /><p>Say the stress. If the tune needs attention, sing it once on “la,” then return to the Hebrew.</p><div className={styles.controls}><PlayTile id={`${playbackId}:repair:${repair}`} requests={[phraseRequest(step.verse, [repair, repair])]} label="Hear this word" /><button type="button" className="button-secondary" onClick={() => setRepair(null)}>Return to the phrase</button></div><AudioError id={`${playbackId}:repair:${repair}`} /></>}
    </details>}

    <nav className={styles.actions} aria-label="Lesson steps">
      {at > 0 && <button type="button" className="button-secondary" onClick={() => move(at - 1)}>Back</button>}
      {!solo && <button type="button" className="button-start" onClick={beginSolo}>Try from the text</button>}
      {(solo || heard) && <button type="button" className="button-start" onClick={next}>{isLast ? "Finish this practice" : "Next phrase"}</button>}
    </nav>
  </section>;
}
