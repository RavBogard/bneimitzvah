"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { ApprovedPortionSummary } from "../../../lib/portion-summary/credit";
import type { Section, SectionRow } from "../../../lib/readings/sections";
import { WeeklySources } from "./weekly-sources";
import styles from "./weekly-guide.module.css";

/**
 * The weekly preparation disclosure belongs only to the public full Torah division. Its rows are built
 * from the calendar's actual aliyot, so an approved outline can never point into a different division.
 */
export function WeeklyGuide({ id, open, onClose, slug, summary, sectionRows, allVerses, sections, current, english, onAliyah, onAdd, opening, choose }: {
  id: string;
  open: boolean;
  onClose(): void;
  slug: string;
  summary: ApprovedPortionSummary | null;
  sectionRows: readonly SectionRow[];
  allVerses: readonly string[];
  sections: readonly Section[];
  current: string | null;
  english: boolean;
  onAliyah(n: string): void;
  onAdd(n: string): void;
  opening(n: string): Promise<string | null>;
  choose: ReactNode;
}) {
  const [openings, setOpenings] = useState<ReadonlyMap<string, string>>(() => new Map());
  const rows = sectionRows.flatMap(source => {
    const n = source.n, section = sections.find(value => value.n === n), outline = summary?.outline.find(value => String(value.aliyah) === n);
    // The weekly guide is numbered aliyot only; Maftir remains in the reading's section tabs.
    if (n === "M") return [];
    if (!section || !source) return [];
    const count = allVerses.slice(section.start, section.end).length;
    return [{ n, ref: source.ref.replace(/(\d)-(\d)/g, "$1–$2"), count, line: outline?.line ?? null }];
  });
  // Before approval, offer only actual opening translations. They load after expansion, from the reading's shared page cache.
  useEffect(() => {
    if (!open || summary || !english || rows.length === 0) return;
    let live = true;
    void Promise.all(rows.map(async row => [row.n, await opening(row.n)] as const)).then(found => {
      if (!live) return;
      setOpenings(new Map(found.filter((row): row is readonly [string, string] => Boolean(row[1]))));
    });
    return () => { live = false; };
  }, [open, summary, english, opening, rows.map(row => row.n).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section id={id} className={styles.guide} data-weekly-guide="" aria-label="Aliyah guide" hidden={!open}>
    <div className={styles.contents}>
      <WeeklySources slug={slug} />
      {!summary && english && openings.size > 0 && <p className={styles.previewCredit}>Opening verses · JPS 2023</p>}
      <ol>{rows.map(row => <li key={row.n}>
        <button type="button" data-weekly-aliyah={row.n} aria-current={current === row.n ? "step" : undefined} onClick={() => { onClose(); onAliyah(row.n); }}>
          <span className={styles.label}>Aliyah {row.n}{current === row.n ? " · Current" : ""}</span>
          <bdi className={styles.reference} dir="ltr">{row.ref}</bdi>
          <span className={styles.count}>{row.count} {row.count === 1 ? "verse" : "verses"}</span>
          {summary && row.line ? <span className={styles.outline}>{row.line}</span> : english && openings.get(row.n) && <span className={styles.preview}>{openings.get(row.n)}</span>}
        </button>
        <span className={styles.rowActions}><button type="button" className="button-secondary" data-add-aliyah={row.n} aria-label={`Add aliyah ${row.n}`} onClick={() => { onClose(); onAdd(row.n); onAliyah(row.n); }}>Add</button></span>
      </li>)}</ol>
      <div className={styles.choose} onClick={onClose}>{choose}</div>
    </div>
  </section>;
}
