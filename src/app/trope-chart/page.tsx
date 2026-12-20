import type { Metadata } from "next";
import type { CSSProperties } from "react";
import Link from "next/link";
import { PrintChart } from "../../components/portal/trope-chart/print";
import { COURSE } from "../../lib/learn/course";
import { accentLabel, BARE_ENDING_SAMPLE, BARE_LEGARMEH_SAMPLE, bareSample, CHART_ACCENTS, PHRASE_FAMILIES, phraseFill, type ChartAccent } from "../../lib/trope/chart-catalog";
import hebrew from "../../styles/hebrew-font.module.css";
import styles from "./chart.module.css";
import { pageTitle } from "../../lib/site/product-name";
import { publicRobots } from "../../lib/site/indexing";
import { readPublicProductName } from "../../server/public-site/names";
import { shareMetadata } from "../../lib/site/origin";
import { SiteBar } from "../../components/site/site-bar";
import { resolveIdentity } from "../../lib/site/identity";

export const revalidate = 3600;
export async function generateMetadata(): Promise<Metadata> {
  const siteName = await readPublicProductName();
  const title = pageTitle(siteName, "Trope chart");
  const description = "Find the marks, melodies and phrase families for chanting Torah and haftarah.";
  return {
    ...shareMetadata(siteName, title, description), referrer: "no-referrer" as const,
    robots: publicRobots(),
  };
}
/** T3 P4-1: the signs of the poetic books sit in their own closed section, since no Torah or haftarah reading uses them. */
const POETIC_SIGNS: readonly string[] = ["ole", "dehi", "iluy", "atnach-hafukh"];
/** The lesson a family is taught in: the Torah lesson when there is one (the haftarah-only ending has just its own). */
const lessonFor = (family: string) => COURSE.lessons.find(lesson => lesson.family === family && lesson.melody === "torah") ?? COURSE.lessons.find(lesson => lesson.family === family);
function Mark({ accent }: { accent: ChartAccent }) {
  return <li className={styles.mark} data-chart-accent={accent.codepoint} title={`U+${accent.codepoint}`}>
    <span className={`${styles.sample} ${hebrew.reading}`} lang="he" dir="rtl" aria-label={`${accentLabel(accent)} on a sample letter`}>{bareSample(accent)}</span>
    <span className={styles.markName}>{accentLabel(accent)}</span>
  </li>;
}
/** Each family heading is a link to its lesson, named by the lesson's own title (nothing new is worded here). */
function FamilyHeading({ family }: { family: { id: string; label: string } }) {
  const lesson = lessonFor(family.id);
  return lesson ? <Link className={styles.familyLink} href={`/learn/${lesson.id}`}>{lesson.title}</Link> : <>{family.label}</>;
}
export default function TropeChartPage() {
  return <div className={`portal-shell ${styles.shell}`} data-chart-page>
    <a className="skip-link" href="#trope-chart-main">Skip to chart</a>
    <SiteBar className={styles.header} />
    <main id="trope-chart-main" className={styles.main}>
      <div className={styles.introduction}><h1 className={styles.title}>Trope chart</h1><p>Find the signs, their names and the phrase families used in your reading.</p><PrintChart /></div>
      {resolveIdentity().cantorRecordings && <p><Link href="/recordings?category=lesson">Listen to Cantor Wendy Shermet’s trope lessons</Link></p>}
      <section aria-labelledby="phrase-families-heading"><h2 id="phrase-families-heading" className={styles.sectionHeading}>Phrase families</h2><p className={styles.explanation}>Color belongs to a whole phrase, ending at its closing sign. It does not give every sign its own permanent color or melody.</p>
        <ol className={styles.families}>{PHRASE_FAMILIES.map(family => <li className={styles.family} key={family.id} data-chart-family={family.id} style={{ "--family-color": phraseFill(family.id) } as CSSProperties}>
          <h3><FamilyHeading family={family} /></h3><ul className={styles.marks}>{CHART_ACCENTS.filter(accent => accent.family === family.id).map(accent => <Mark key={accent.codepoint} accent={accent} />)}
          {(family.id === "sof-pasuk" || family.id === "sof-haftarah") && <li className={styles.mark}><span className={`${styles.sample} ${hebrew.reading}`} lang="he" dir="rtl">{BARE_ENDING_SAMPLE}</span><span className={styles.markName}>{family.id === "sof-pasuk" ? "silluq / sof pasuk" : "same signs, final haftarah verse"}</span></li>}
          {family.id === "revia" && <li className={styles.mark}><span className={`${styles.sample} ${hebrew.reading}`} lang="he" dir="rtl">{BARE_LEGARMEH_SAMPLE}</span><span className={styles.markName}>munach + paseq (legarmeh)</span></li>}
          </ul></li>)}</ol>
      </section>
      <section aria-labelledby="other-signs-heading" className={styles.other}><h2 id="other-signs-heading" className={styles.sectionHeading}>Signs that follow phrase context</h2><p className={styles.explanation}>Tipcha, pashta, yetiv and zarka join the following phrase. Conjunctive signs take their phrase's color. Both zarka forms are shown.</p>
        <ul className={styles.otherMarks}>{CHART_ACCENTS.filter(accent => !accent.family && !POETIC_SIGNS.includes(accent.name)).map(accent => <Mark key={accent.codepoint} accent={accent} />)}</ul>
      </section>
      <details className={styles.poetic} data-chart-poetic><summary className={styles.poeticSummary}>Other signs</summary><p className={styles.explanation}>These signs mark Psalms, Proverbs and Job. They don't appear in a Torah or haftarah reading.</p>
        <ul className={styles.otherMarks}>{CHART_ACCENTS.filter(accent => POETIC_SIGNS.includes(accent.name)).map(accent => <Mark key={accent.codepoint} accent={accent} />)}</ul>
      </details>
      <footer className={styles.sources}><p>Samples use an invented letter, not a verse. The final-haftarah family is an ending context, not a separate accent.</p><p>Hebrew: Taamey Frank CLM, © 2009–2010 Yoram Gnat, <a href="/fonts/taamey-frank-clm/LICENSE.txt">GNU General Public License version 2 with the font exception</a>.</p></footer>
    </main>
  </div>;
}
