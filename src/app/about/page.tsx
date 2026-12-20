import type { Metadata } from "next";
import { READINGS_DISCLOSURE } from "../../lib/readings/disclosure";
import { SiteBar } from "../../components/site/site-bar";
import { PracticeDisclosure } from "../../components/portal/practice-visibility/disclosure";
import { studyEditions } from "../../components/portal/workspace/study/credits";
import { PLAN } from "../../lib/offline/copy";
import { REFERENCE_ATTRIBUTION } from "../../lib/reference-audio/contract";
import { pageTitle } from "../../lib/site/product-name";
import { resolveIdentity } from "../../lib/site/identity";
import { publicRobots } from "../../lib/site/indexing";
import { shareMetadata } from "../../lib/site/origin";
import { readPublicProductName } from "../../server/public-site/names";
import styles from "./about.module.css";

export const revalidate = 3600;
export async function generateMetadata(): Promise<Metadata> {
  const siteName = await readPublicProductName();
  const title = pageTitle(siteName, "About");
  const description = "Meet the congregation and explore the people, texts and recordings behind the readings.";
  return {
    ...shareMetadata(siteName, title, description, true), referrer: "no-referrer" as const,
    robots: publicRobots(),
  };
}

const CONGREGATION = "https://www.centralreform.org/";
const external = { target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" } as const;
/** Every credit here is one the repository already records: the study credits, the reference-recording attribution, the Learn credits and public/fonts/PROVENANCE.md. */
const fonts = [
  { name: "Taamey Frank CLM", notice: "© 2009–2010 Yoram Gnat", license: "GNU General Public License version 2 with the font exception", href: "/fonts/taamey-frank-clm/LICENSE.txt" },
  { name: "Stam Ashkenaz CLM", notice: "© 2007–2010 Yoram Gnat", license: "GNU General Public License version 2 with the font exception", href: "/fonts/stam-ashkenaz-clm/LICENSE.txt" },
  { name: "Noto Serif Hebrew", notice: "© 2022 The Noto Project Authors", license: "SIL Open Font License 1.1", href: "/fonts/noto-serif-hebrew/OFL.txt" },
  { name: "Bricolage Grotesque", notice: "© 2022 The Bricolage Grotesque Project Authors", license: "SIL Open Font License 1.1", href: "/fonts/bricolage-grotesque/OFL.txt" },
] as const;

export default function AboutPage() {
  const editions = [studyEditions.mam, studyEditions.jps2023];
  const identity = resolveIdentity(), productName = identity.productName;
  return <div className={`portal-shell ${styles.shell}`}>
    <a className="skip-link" href="#about-main">Skip to main content</a>
    <SiteBar />
    <main id="about-main" className={styles.main}>
      <h1 className={styles.title}>About</h1>
      <section aria-labelledby="about-what">
        <h2 id="about-what">What {productName} is</h2>
        <p>{productName} is a home for anyone who wants to lein or learn the week's Torah and haftarah. It is made by {identity.name}. It is also the place where {identity.shortName}'s Beit Mitzvah students, families and tutors prepare.</p>
      </section>
      <section aria-labelledby="about-who">
        <h2 id="about-who">Who it is for</h2>
        <ul className={styles.doors}>
          <li><a href="/read">This week's reading</a><span>Open to everyone, no sign-in needed.</span></li>
          <li><a href="/learn">Learn to chant</a><span>Hear the phrases, then chant a verse of this week's reading.</span></li>
          <li><a href="/sign-in">Beit Mitzvah</a><span>For students, families and tutors preparing a Beit Mitzvah.</span></li>
        </ul>
      </section>
      <section aria-labelledby="about-texts">
        <h2 id="about-texts">Where the texts come from</h2>
        {identity.crc && <p>The CRC Torah mark is Siona Benjamin's floor at Central Reform Congregation, used with the congregation's permission.</p>}
        <p>Hebrew: Miqra according to the Masorah. English: JPS 2023. No other edition is substituted.</p>
        <p>Text is provided through Sefaria. These editions retain their own terms; the application’s code license does not replace them.</p>
        {identity.crc && process.env.NEXT_PUBLIC_AI_TRANSLATION_ENABLED === "true" && <p>
          When a commentary has no English, signed-in readers can choose <strong>Translate with AI</strong> on short public-domain and CC0 passages.
          Only the original passage goes to the translation model. We save the English so others can read it.
          AI translations are unreviewed and may miss a nuance or make a mistake. Compare them with the original.
        </p>}
        <ul className={styles.credits}>{editions.map(edition => <li key={edition.key}>
          <strong>{edition.versionTitle}</strong>
          <span>{edition.creator}</span>
          <span><a href={edition.sourceUrl} {...external}>Edition source</a> · <a href={edition.licenseUrl} {...external}>{edition.license}</a></span>
          <span>{edition.changes}</span>
        </li>)}</ul>
        <h3>Recordings</h3>
        {identity.cantorRecordings && <p data-testid="shermet-credit">{identity.crc ? "CRC readers and lessons play" : "Readers and lessons here play"} <a href="https://www.templeisraelomaha.com/cantors-classroom" {...external}>Cantor Wendy Shermet of Temple Israel, Omaha</a> wherever a matching performance is available. She chants in the Binder/Schleifer tradition. Word drills use timing from the recording you hear. <a href="/recordings">Browse her recordings</a>.</p>}
        <p><a href="https://archive.org/details/PockettorahAudioFiles" {...external}>{REFERENCE_ATTRIBUTION.title}</a> · {REFERENCE_ATTRIBUTION.creator} · <a href={REFERENCE_ATTRIBUTION.licenseUrl} {...external}>{REFERENCE_ATTRIBUTION.license}</a> · {REFERENCE_ATTRIBUTION.changes}</p>
        <p>PocketTorah uses the Standard Reform cantillation of Binder and Avery.</p>
        <h3>Fonts</h3>
        <ul className={styles.credits}>{fonts.map(font => <li key={font.name}><strong>{font.name}</strong><span>{font.notice}, <a href={font.href}>{font.license}</a>.</span></li>)}</ul>
      </section>
      <section id="accounts" aria-labelledby="about-records">
        <h2 id="about-records">What the site records about you</h2>
        <p>Your account stays private.</p>
        <PracticeDisclosure place="account" />
        <p>{READINGS_DISCLOSURE}</p>
      </section>
      <section aria-labelledby="about-install">
        <h2 id="about-install">Installing it on a phone</h2>
        <p>{PLAN.installHint(productName)}</p>
        <ul className={styles.credits}>
          <li><strong>iPhone</strong><span>{PLAN.iphoneSteps}</span></li>
          <li><strong>iPad</strong><span>{PLAN.ipadSteps}</span></li>
          <li><strong>Android</strong><span>{PLAN.androidMenu}</span></li>
        </ul>
      </section>
      <section aria-labelledby="about-congregation">
        <h2 id="about-congregation">{identity.name}</h2>
        <p>{identity.crc ? <a href={CONGREGATION} {...external}>{identity.name}</a> : identity.name}</p>
      </section>
    </main>
  </div>;
}
