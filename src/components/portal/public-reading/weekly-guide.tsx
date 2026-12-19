"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { ApprovedPortionSummary } from "../../../lib/portion-summary/credit";
import type { Section, SectionRow } from "../../../lib/readings/sections";
import { MarkdownLite } from "../workspace/study/markdown-lite";
import { SourceText, ShelfLinksCredit } from "../workspace/study/shelf-view";
import { useIdentity } from "../../site/identity-context";
import { useWeeklyStudy } from "./use-weekly-study";
import { useAdminHint, WeeklySources } from "./weekly-sources";
import styles from "./weekly-guide.module.css";

/** The public guide is an approved summary; the admin-only additions are explicitly review material. */
export function WeeklyGuide({ id, open, onClose, slug, summary, sectionRows, allVerses, sections, current, english, onJump, onAliyah, onAdd, opening, choose }: {
  id: string; open: boolean; onClose(): void; slug: string; summary: ApprovedPortionSummary | null; sectionRows: readonly SectionRow[]; allVerses: readonly string[]; sections: readonly Section[]; current: string | null;
  english: boolean; onJump(ref: string): void; onAliyah(n: string): void; onAdd(n: string): void; opening(n: string): Promise<string | null>; choose: ReactNode;
}) {
  const admin = useAdminHint(), { guide, loading, failed, retry } = useWeeklyStudy(slug, open && admin), identity = useIdentity();
  const [tab, setTab] = useState<"aliyot" | "sources">("aliyot"), [source, setSource] = useState<string | null>(null);
  const [openings, setOpenings] = useState<ReadonlyMap<string, string>>(() => new Map());
  const rows = sectionRows.flatMap(row => {
    const section = sections.find(value => value.n === row.n);
    if (!section || row.n === "M") return [];
    return [{ n: row.n, ref: row.ref.replace(/(\d)-(\d)/g, "$1–$2"), count: section.end - section.start, line: summary?.outline.find(value => String(value.aliyah) === row.n)?.line ?? (admin ? guide?.aliyot[Number(row.n) - 1] : null) }];
  });
  const highlights = admin ? (guide?.highlights ?? []).filter(item => allVerses.includes(item.verse)) : [];
  // The approved overview remains in PublicAbout above the guide. Only an unpublished admin draft belongs here.
  const overview = summary ? null : (admin ? guide?.overview ?? null : null);
  useEffect(() => { if (!open) { setTab("aliyot"); setSource(null); } }, [open]);
  // No network preview while the admin guide is still resolving: a guide line wins over its opening verse.
  useEffect(() => {
    if (!open || summary || guide || loading || !english || rows.length === 0) return;
    let live = true;
    void Promise.all(rows.map(async row => [row.n, await opening(row.n)] as const)).then(found => {
      if (live) setOpenings(new Map(found.filter((row): row is readonly [string, string] => Boolean(row[1]))));
    });
    return () => { live = false; };
  }, [open, summary, guide, loading, english, opening, rows.map(row => row.n).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section id={id} className={styles.guide} data-weekly-guide="" data-highlights={highlights.length > 0 ? "" : undefined} aria-label="Aliyah guide" tabIndex={-1} hidden={!open}>
    {overview && <div className={styles.overviewBlock}><MarkdownLite text={overview} className={styles.overview} /><p className={styles.credit}>AI draft · For review</p></div>}
    {highlights.length > 0 && <div className={styles.mobileTabs} role="tablist" aria-label="Guide sections">
      <button type="button" role="tab" aria-selected={tab === "aliyot"} onClick={() => setTab("aliyot")}>Aliyot</button>
      <button type="button" role="tab" aria-selected={tab === "sources"} onClick={() => setTab("sources")}>Source highlights</button>
    </div>}
    <div className={styles.columns}>
      <div className={styles.aliyot} hidden={highlights.length > 0 && tab !== "aliyot"}>
        {!overview && loading && <p role="status">Loading weekly guide…</p>}
        {failed && <p role="status">The weekly guide didn’t load. <button type="button" onClick={retry}>Try again</button></p>}
        {!overview && openings.size > 0 && <p className={styles.previewCredit}>Opening verses · JPS 2023</p>}
        <h2>Choose an aliyah</h2><p className={styles.instruction}>Read Hebrew and English, or add its verses to your selection.</p>
        <ol>{rows.map(row => <li key={row.n}>
          <button type="button" data-weekly-aliyah={row.n} aria-current={current === row.n ? "step" : undefined} onClick={() => { onClose(); onAliyah(row.n); }}>
            <span className={styles.label}>Aliyah {row.n} · Read{current === row.n ? " · Current" : ""}</span><bdi className={styles.reference} dir="ltr">{row.ref}</bdi><span className={styles.count}>{row.count} {row.count === 1 ? "verse" : "verses"}</span>
            {row.line ? <span className={styles.line}>{row.line}</span> : openings.get(row.n) && <span className={styles.preview}>{openings.get(row.n)}</span>}
          </button>
          <span className={styles.rowActions}><button type="button" className="button-secondary" data-add-aliyah={row.n} aria-label={`Add aliyah ${row.n}`} onClick={() => { onClose(); onAdd(row.n); }}>Add</button></span>
        </li>)}</ol>
        <div className={styles.choose} onClick={onClose}>{choose}</div><WeeklySources slug={slug} />
      </div>
      {highlights.length > 0 && <aside className={styles.highlights} hidden={tab !== "sources"} aria-label="Source highlights">
        <h2>Source highlights</h2><p className={styles.reviewLabel}>AI selections · For review</p>
        {highlights.map(item => <article key={`${item.ref}|${item.verse}`}>
          <p className={styles.sourceMeta}><span>{item.kind}</span> <bdi dir="ltr">{item.ref}</bdi></p><h3>{item.title}</h3>
          <div className={styles.sourceActions}><button type="button" onClick={() => { onClose(); onJump(item.verse); }}>Read <bdi dir="ltr">{item.verse}</bdi></button><button type="button" className="button-secondary" aria-expanded={source === item.ref} onClick={() => setSource(value => value === item.ref ? null : item.ref)}>{source === item.ref ? "Hide source" : "Read source"}</button></div>
          {source === item.ref && <SourceText reference={item.ref} language={item.kind === "Talmud" ? "arc" : "he"} />}
        </article>)}<ShelfLinksCredit productName={identity.productName} label="Source links" />
      </aside>}
    </div>
  </section>;
}
