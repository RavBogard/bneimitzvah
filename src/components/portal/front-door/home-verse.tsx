"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { analyseVerse, type VerseUnit } from "../../../lib/learn/verse";
import { phraseFill } from "../../../lib/trope/chart-catalog";
import { passageText } from "../../learn/verses-api";
import styles from "./front-door.module.css";

/** The chant course's first verse (Exodus 25:8, its first lesson's verse), the one the home's Learn to chant card shows. */
export const HOME_VERSE = "Exodus 25:8";

/**
 * The verse in the engine's phrase colors (colorStudyVerse through the course's own analysis), never colored by hand. Its words come from the
 * public text route by reference, as Learn loads them; while they load, or if they cannot, the block keeps its height and shows nothing.
 */
export function HomeVerse() {
  const [units, setUnits] = useState<readonly VerseUnit[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    passageText(HOME_VERSE, "torah", controller.signal).then(rows => {
      const row = rows.find(item => item.ref === HOME_VERSE);
      const verse = row ? analyseVerse({ ref: HOME_VERSE, kind: "torah", hebrew: row.hebrew }) : null;
      if (!controller.signal.aborted && verse) setUnits(verse.units);
    }, () => undefined);
    return () => controller.abort();
  }, []);
  return <p className={styles.verse} lang="he" dir="rtl" data-testid="home-verse" data-state={units ? "ready" : "pending"} aria-hidden={units ? undefined : true}>
    {units?.map(unit => <span key={unit.index} className={styles.verseWord} data-family={unit.family} style={{ "--phrase-color": phraseFill(unit.family) } as CSSProperties}>{unit.text}</span>)}
  </p>;
}
