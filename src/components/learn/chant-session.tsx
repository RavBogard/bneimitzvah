"use client";

import { useEffect, useId, useRef, useState } from "react";
import { tikkunText } from "../../lib/hebrew/tikkun";
import { shermetAudioPath } from "../../lib/reference-audio/shermet-manifest";
import type { ChantLesson } from "../../lib/learn/chant-course";
import { AudioError, PlayTile, UnitsText, phraseRequest } from "./bits";
import { useLearnServices, usePlayerState } from "./services";
import styles from "./chant-session.module.css";

type PracticeState = "ready" | "solo";

const prompt = (mode: ChantLesson["steps"][number]["mode"], state: PracticeState) => {
  if (state === "solo") return "Your turn";
  if (mode === "try") return "Try these new words first";
  if (mode === "join") return "Connect the phrases";
  if (mode === "scroll") return "Read from the letters";
  return "Hear this phrase";
};

/**
 * A temporary session state for a prepared human-recording lesson. The component never asks for or
 * evaluates a learner's voice. The page that owns the lesson owns progress and completion.
 */
export function ChantSession({ session, onFinish }: { session: ChantLesson; onFinish(): void }) {
  const [at, setAt] = useState(0), [state, setState] = useState<PracticeState>("ready"), [heard, setHeard] = useState(false), [showPointed, setShowPointed] = useState(false), [repairOpen, setRepairOpen] = useState(false);
  const { player } = useLearnServices(), playerState = usePlayerState(), heading = useRef<HTMLHeadingElement>(null), previous = useRef(0), id = useId();
  const step = session.steps[at];
  const isLast = at === session.steps.length - 1, solo = state === "solo", scroll = step.mode === "scroll";
  // A recording without word timing plays whole: the score shows the whole verse with the step's words marked.
  const whole = step.audio === "verse";
  const displayWords: readonly [number, number] = whole ? [0, step.verse.units.length - 1] : step.words;
  const canShowFull = !scroll || showPointed;
  const playbackId = `chant:${session.id}:${at}`;
  const repairIds = step.verse.units.slice(step.words[0], step.words[1] + 1).map(unit => `${playbackId}:repair:${unit.index}`);
  const [verseSounding, setVerseSounding] = useState(false), verseAudio = useRef<HTMLAudioElement>(null);
  const playing = verseSounding || playerState.status === "playing" && [playbackId, `${playbackId}:compare`, ...repairIds].includes(playerState.id ?? "");
  const hint = playing ? "Listen, then return to the text." : solo ? "The recording is off." : canShowFull ? "Tap a word for help with its Hebrew." : "Show pointed Hebrew whenever it helps.";

  useEffect(() => () => { player.stop(); verseAudio.current?.pause(); }, [player]);
  useEffect(() => {
    if (previous.current === at) return;
    previous.current = at;
    const node = heading.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.style.scrollMarginBlockStart = `${Math.ceil(node.closest("main")?.previousElementSibling?.getBoundingClientRect().height ?? 0) + 16}px`;
    node.scrollIntoView({ behavior: "instant", block: "start" });
  }, [at]);

  const stopVerse = () => { verseAudio.current?.pause(); setVerseSounding(false); };
  const move = (next: number) => {
    player.stop(); stopVerse();
    setAt(next); setState("ready"); setHeard(false); setShowPointed(false); setRepairOpen(false);
  };
  const next = () => { if (isLast) onFinish(); else move(at + 1); };
  const beginSolo = () => { player.stop(); stopVerse(); setState("solo"); };
  const request = phraseRequest(step.verse, step.words);
  const plain = tikkunText(step.verse.units.slice(displayWords[0], displayWords[1] + 1).map(unit => unit.text).join(" "));

  return <section className={styles.session} data-testid="chant-session" data-chant-mode={step.mode} data-chant-state={state} aria-labelledby={`${id}-heading`}>
    <header className={styles.header}>
      <p className={styles.progress}>Step {at + 1} of {session.steps.length}</p>
      <h2 ref={heading} id={`${id}-heading`} tabIndex={-1}>{prompt(step.mode, state)}</h2>
    </header>

    <div className={styles.score}>
      {canShowFull
        ? <UnitsText verse={step.verse} units={displayWords} playback={whole ? [] : [playbackId, `${playbackId}:compare`, ...repairIds]} className={whole ? styles.verseText : styles.hebrew} look={() => "plain"}
          unitClass={whole ? unit => unit >= step.words[0] && unit <= step.words[1] ? styles.joinUnit : undefined : step.mode === "join" ? () => styles.joinUnit : undefined} />
        : <p className={styles.letters} data-testid="chant-letters" lang="he" dir="rtl">{plain}</p>}
      <p className={styles.reference}><bdi dir="ltr">{step.verse.ref}</bdi></p>
      <div className={styles.controls}>
        {whole && <audio ref={verseAudio} className={styles.verseAudio} controls preload="none" src={shermetAudioPath(step.verse.ref)} data-testid="chant-whole-verse" aria-label="Hear the whole verse"
          onPlay={() => { player.stop(); setVerseSounding(true); setHeard(true); }} onPause={() => setVerseSounding(false)} onEnded={() => setVerseSounding(false)} />}
        {!whole && !solo && canShowFull && <PlayTile id={playbackId} requests={[request]} label={step.mode === "join" ? "Hear both phrases" : "Hear the reader"} onPlayed={() => setHeard(true)} />}
        {!whole && solo && canShowFull && <PlayTile id={`${playbackId}:compare`} requests={[request]} label="Hear the reader" onPlayed={() => setHeard(true)} />}
        {scroll && !showPointed && <button type="button" className="button-secondary" onClick={() => { player.stop(); setShowPointed(true); }}>Show pointed Hebrew</button>}
        {scroll && showPointed && <button type="button" className="button-secondary" onClick={() => { player.stop(); setShowPointed(false); }}>Return to letters only</button>}
      </div>
      {whole ? <p className={styles.noTiming} data-testid="chant-no-timing">Word-by-word practice is not available for this verse. The recording plays the whole verse.</p>
        : <AudioError id={[playbackId, `${playbackId}:compare`]} />}
    </div>

    <nav className={styles.actions} aria-label="Lesson steps">
      {at > 0 && <button type="button" className="button-secondary" onClick={() => move(at - 1)}>Back</button>}
      {!solo && <button type="button" className={step.mode === "echo" || step.mode === "join" ? "button-secondary" : "button-start"} onClick={beginSolo}>Try from the text</button>}
      {(solo || heard) && <button type="button" className="button-start" onClick={next}>{isLast ? "Finish this practice" : "Next phrase"}</button>}
    </nav>

    <aside className={styles.cue} data-testid="chant-cue" aria-label="Practice cue"><p>{step.cue}</p><p>{hint}</p></aside>

    {canShowFull && !whole && <details className={styles.repair} data-testid="chant-repair" open={repairOpen} onToggle={event => setRepairOpen((event.currentTarget as HTMLDetailsElement).open)}>
      <summary>Work on one word</summary>
      <p>Hear one word. Say the stress, or sing the turn once on “la,” then return to the phrase.</p>
      <div className={styles.wordTiles}>{step.verse.units.slice(step.words[0], step.words[1] + 1).map(unit => <PlayTile key={unit.index} id={`${playbackId}:repair:${unit.index}`} requests={[phraseRequest(step.verse, [unit.index, unit.index])]} label={`Hear ${unit.text}`} />)}</div>
      <AudioError id={repairIds} />
    </details>}

  </section>;
}
