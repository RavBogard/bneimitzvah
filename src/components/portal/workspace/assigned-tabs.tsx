"use client";
// The reading part of a student's page wears the reading page's tab row (2026-12-19, the whole-site rethink): Overview · Sources · Read · Chant.
// Chant is the assigned reader the page already draws (its children here), unchanged in what it loads and for whom. Overview, Sources and Read are
// the public reading page's own components for the student's verses, and they are given only public inputs: the passage's canonical reference and
// its kind. No student id, name, mark or note reaches them, so every request they make is the same one a signed-out visitor's reader makes.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { TANAKH_VERSE_COUNTS } from "../../../lib/readings/catalog";
import { expandReadingRanges } from "../../../lib/readings/ranges";
import { fetchPublicRefReading, refSource, type PublicSource } from "../public-reading/api";
import { portionAddress, portionOf, ReadingTabs, ReadPanel, readingTabs, readSections, TabPanel, useOpened, usePortionPlace } from "../public-reading/reading-page";
import { Overview, Sources, usePortionGuide } from "../public-reading/week-home";
import { RefStudy, TabLens } from "../public-reading/view";
import { LoadFailed, type ReadingRequest } from "../public-reading/week-passage";
import { readAddress, type ReadTab } from "../public-reading/urls";
import { usePortionSummary } from "./study/portion-summary";
import { PortalRequestError } from "../api";

const NO_VERSES: readonly string[] = Object.freeze([]);
const displayRange = (ref: string) => ref.replace(/(\d)-(\d)/g, "$1–$2");
const statusOf = (error: unknown) => error instanceof PortalRequestError ? error.status : 503;

/** The public passage the tabs show: a canonical reference and its kind, nothing else. */
export type PublicPassage = Readonly<{ kind: "torah" | "haftarah"; ref: string }>;

/**
 * `passage`: null while the reading is loading, while a portion is only being explored, or when the verses make no single reference; the reader is then
 * drawn alone. `chantOnly`: the practice overlay is open, so the tab row steps aside and Chant shows. `leave`: goes to another page of the site (the
 * portion's own page), through the page's departure review.
 */
export function AssignedReadingTabs({ passage, chantOnly, leave, children }: { passage: PublicPassage | null; chantOnly: boolean; leave(href: string): void; children: ReactNode }) {
  const kind = passage?.kind ?? "torah", ref = passage?.ref ?? null;
  const verses = useMemo(() => { try { return ref ? expandReadingRanges(ref.split("; "), kind, TANAKH_VERSE_COUNTS) : NO_VERSES; } catch { return NO_VERSES; } }, [ref, kind]);
  const portion = useMemo(() => ref ? portionOf(kind, verses) : null, [ref, kind, verses]);
  const place = usePortionPlace(portion);
  const guide = usePortionGuide(place?.slug ?? null, place?.date ?? null, place?.verses ?? NO_VERSES, place?.rows ?? null);
  const summary = usePortionSummary(place?.slug ?? null, Boolean(place));
  const tabs = passage ? readingTabs(Boolean(place), guide.hasSources) : (["chant"] as const);
  const [asked, setAsked] = useState<ReadTab>("chant");
  const tab: ReadTab = chantOnly || !tabs.includes(asked) ? "chant" : asked;
  const opened = useOpened(tab);
  // A new passage (the other reading chosen, or the verses changed) starts again on Chant.
  useEffect(() => { setAsked("chant"); }, [ref, kind]);
  const whole = Boolean(portion && place && portion.ref === ref);
  const part = Boolean(portion && !whole);
  // Read's text, asked for only once Read is opened: the public reading of this reference.
  const [loaded, setLoaded] = useState<{ ref: string; source?: PublicSource; error?: number } | null>(null), [retry, setRetry] = useState(0);
  const wantsRead = Boolean(ref) && opened.has("read");
  useEffect(() => {
    if (!wantsRead || !ref) return;
    const controller = new AbortController();
    setLoaded({ ref });
    fetchPublicRefReading(ref, kind, controller.signal).then(reading => { if (!controller.signal.aborted) setLoaded({ ref, source: refSource(reading) }); },
      error => { if (!controller.signal.aborted) setLoaded({ ref, error: statusOf(error) }); });
    return () => controller.abort();
  }, [wantsRead, ref, kind, retry]);
  const source = loaded?.ref === ref ? loaded.source : undefined, failed = loaded?.ref === ref ? loaded.error : undefined;
  const [readAsk, setReadAsk] = useState<ReadingRequest | null>(null);
  const sections = useMemo(() => readSections(verses, whole ? guide.sections : [], displayRange(ref ?? "")), [verses, whole, guide.sections, ref]);
  const toAliyah = (n: string, which: "read" | "chant") => {
    if (!place) return;
    if (part) { leave(portionAddress(place, which, { pick: undefined })); return; }
    setAsked(which);
    if (which === "read") setReadAsk(current => ({ seq: (current?.seq ?? 1) + 1, section: n }));
  };
  const toVerse = (verse: string) => {
    if (!place) return;
    if (!verses.includes(verse)) { leave(portionAddress(place, "read", { verse })); return; }
    setAsked("read"); setReadAsk(current => ({ seq: (current?.seq ?? 1) + 1, verse }));
  };
  const showTabs = Boolean(passage) && !chantOnly;
  return <>
    {/* On a phone, past the tabs, one sticky line names the portion (or the verses), the tab and the aliyah: public words only. */}
    {showTabs && <ReadingTabs tabs={tabs} tab={tab} onTab={setAsked} name={place?.name ?? (ref ? displayRange(ref) : null)} />}
    {showTabs && place && <TabLens chant={false}><TabPanel which="overview" tab={tab} opened={opened}>
      <Overview summary={summary} guide={guide.guide} rows={place.rows} sections={guide.sections} slug={place.slug} picks={guide.picks} allVerses={place.verses} onAliyah={toAliyah} />
    </TabPanel></TabLens>}
    {showTabs && place && <TabLens chant={false}><TabPanel which="sources" tab={tab} opened={opened}>
      <Sources allVerses={place.verses} scopes={part ? undefined : guide.sections.map(({ label, start, end }) => ({ label, verses: place.verses.slice(start, end) }))} guide={guide.guide} picks={guide.picks} stars={guide.stars} onVerse={toVerse} part={part ? { name: place.name, href: portionAddress(place, "sources"), verses: new Set(verses) } : undefined} />
    </TabPanel></TabLens>}
    {showTabs && ref && <TabLens chant={false}><TabPanel which="read" tab={tab} opened={opened}>
      {failed !== undefined ? <LoadFailed status={failed} onRetry={() => setRetry(value => value + 1)} />
        : !source || (whole && !place?.settled) ? <p role="status">Loading the reading…</p>
          : <ReadPanel key={ref} kind={kind} storeDate={null} scope={`passage:${kind}:${ref}`} whole={ref} source={source} allVerses={verses} sections={sections} request={readAsk}
            initialPassage={null} onChosen={() => undefined} linkFor={chosen => readAddress({ mode: "ref", ref: chosen, kind }, { step: "read" })} saveButton={() => null}
            commentaries={chosen => <RefStudy passage={chosen} kind={kind} />}
            {...place && kind === "torah" ? { starredRefs: guide.starredRefs, starred: guide.starred } : {}} />}
    </TabPanel></TabLens>}
    {/* Chant: the assigned reader itself. It stays drawn while another tab is shown, so its marks, audio scope and unsent work are never remounted. */}
    <div role={showTabs ? "tabpanel" : undefined} id={showTabs ? "reading-panel-chant" : undefined} aria-labelledby={showTabs ? "reading-tab-chant" : undefined}
      hidden={tab !== "chant"} data-reading-panel="chant" data-testid="assigned-chant">{children}</div>
  </>;
}
