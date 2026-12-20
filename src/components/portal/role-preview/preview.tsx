"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { SiteBar } from "../../site/site-bar";
import { HUB_STRINGS, HubCard, HubCards, HubHeader, PartBar, type HubPart } from "../workspace/student-hub";
import { Button, Chip, List, ListRow, PageHeader } from "../../ui";
import { ThisWeekView, SIGNED_OUT_LINE } from "../front-door/front-door";
import doorStyles from "../front-door/front-door.module.css";
import shelfStyles from "../mine/shelf.module.css";
import { rolePaths } from "../shell/role-home";
import { StudyHebrew, TikkunVerse } from "../workspace/study/annotations";
import { usePreviewAccess } from "./access";
import { SAMPLE_DATE, SAMPLE_DATE_LABEL, SAMPLE_NOTE, SAMPLE_PORTION, SAMPLE_RANGE, SAMPLE_STUDENT, SAMPLE_VERSES, SAMPLE_WEEK } from "./sample";
import styles from "./preview.module.css";

const ROLES = { admin: "Admin", tutor: "Tutor", student: "Student", parent: "Parent", public: "Signed out" } as const;
/** The banner's words (signed-in homes, 2026-12-19): "Viewing as a {role} · Return to Program". */
const VIEWING = { admin: "an admin", tutor: "a tutor", student: "a student", parent: "a parent", public: "a signed-out visitor" } as const;
export const PREVIEW_STRINGS = Object.freeze({ viewing: (role: keyof typeof VIEWING) => `Viewing as ${VIEWING[role]}`, back: "Return to Program" });
type Role = keyof typeof ROLES;
type Screen = "home" | "hub" | "part" | "practice" | "study" | "learn" | "sign-in" | "find";

/**
 * View as (signed-in homes, 2026-12-19): the real page bodies with sample data under one plain banner, "Viewing as a {role} · Return to Program". The
 * site's own menu stays above it and leaves the preview when used. Nothing inside the preview reads or writes anything about anyone.
 */
export function RolePreview() {
  const { access, opened, retry } = usePreviewAccess();
  const ready = access === "ready";
  const [role, setRole] = useState<Role>("admin");
  return <>
    <a className="skip-link" href="#role-preview-main">Skip to main content</a>
    <SiteBar signedIn={ready || undefined} program={ready ? "admin" : undefined} />
    <main id="role-preview-main" className={styles.main} tabIndex={-1}>
      <header className={styles.banner} aria-label="Preview mode" data-testid="preview-banner">
        <p className={styles.viewing}>{ready ? PREVIEW_STRINGS.viewing(role) : "Preview mode"}<span aria-hidden="true"> · </span><a href={rolePaths.admin}>{PREVIEW_STRINGS.back}</a></p>
      </header>
      {!ready && <section className={styles.screen} role="status">
        <PageHeader title={access === "checking" ? "Checking admin access" : access === "denied" ? "Admin access required" : access === "expired" ? "Your admin session changed" : "Admin access could not be checked"} />
        {access === "unavailable" && <Button onClick={retry}>Try again</Button>}
      </section>}
      {opened && access !== "expired" && access !== "denied" && <div hidden={!ready}><SampleWorkspace role={role} setRole={setRole} /></div>}
    </main>
  </>;
}

function SampleWorkspace({ role, setRole }: { role: Role; setRole(role: Role): void }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [part, setPart] = useState<HubPart>("reading");
  const [got, setGot] = useState<ReadonlySet<string>>(() => new Set());
  const title = useRef<HTMLHeadingElement>(null);
  const focus = useRef(false);

  useEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    (screen === "hub" ? document.getElementById("hub-heading") : title.current)?.focus();
  }, [role, screen, part]);

  function go(next: Screen) {
    if (screen === next) return;
    focus.current = true;
    setScreen(next);
  }

  function open(next: HubPart | null) {
    focus.current = true;
    if (next) { setPart(next); setScreen("part"); } else setScreen("hub");
  }

  function switchRole(next: Role) {
    if (role === next) { go("home"); return; }
    // Keep focus in the role selector so it stays easy to compare views.
    setRole(next);
    setScreen("home");
  }

  function toggle(ref: string) {
    setGot(current => {
      const next = new Set(current);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });
  }

  const staff = role === "admin" || role === "tutor";
  const own = role === "student";
  const heading = (titleText: string, description?: ReactNode) => <PageHeader title={titleText} description={description} titleRef={title} />;
  const back = (to: Screen, label: string) => <Button variant="quiet" onClick={() => go(to)}>{label}</Button>;
  const when = <><bdi>{SAMPLE_PORTION} · Torah {SAMPLE_RANGE}</bdi> · <time dateTime={SAMPLE_DATE}>{SAMPLE_DATE_LABEL}</time></>;
  const homeName = role === "admin" ? "Needs you" : role === "tutor" ? "Students" : "My Readings";
  let content: ReactNode;

  if (screen === "practice" || screen === "study") {
    const study = screen === "study";
    const from: Screen = role === "public" ? "home" : "part";
    content = <>
      {back(from, role === "public" ? "Back to home" : own ? HUB_STRINGS.backOwn : HUB_STRINGS.back(SAMPLE_STUDENT))}
      {heading(study ? "This week’s portion" : "Practice", `${SAMPLE_PORTION} · Aliyah 1 · ${SAMPLE_RANGE}`)}
      <SampleText practice={!study && own} got={got} onToggle={toggle} />
    </>;
  } else if (screen === "hub") {
    // The student hub as each role sees it (signed-in homes, 2026-12-19): a short header and the cards, every part one tap away.
    content = <div data-testid="preview-hub">
      {back("home", `Back to ${homeName}`)}
      <HubHeader title={own ? HUB_STRINGS.ownReading : <bdi>{SAMPLE_STUDENT}</bdi>} line={when}>
        {own && <p><Button variant="primary" onClick={() => go("practice")}>Practice</Button></p>}
      </HubHeader>
      <HubCards label={own ? HUB_STRINGS.ownReading : HUB_STRINGS.readingOf(SAMPLE_STUDENT)}>
        <HubCard part="reading" onOpen={open} title={HUB_STRINGS.reading}
          actions={role === "parent" ? <Button onClick={() => go("practice")}>Practice with Noa</Button> : undefined}>
          <p>Aliyah 1 · {SAMPLE_RANGE}</p>
        </HubCard>
        <HubCard part="lessons" onOpen={open} title={HUB_STRINGS.lessons}><p>{HUB_STRINGS.beforeNext}: {SAMPLE_NOTE}</p></HubCard>
        <HubCard part="service" onOpen={open} title={HUB_STRINGS.service}><p>{HUB_STRINGS.noService}</p></HubCard>
        {(role === "parent" || role === "admin") && <HubCard part="honors" onOpen={open} title={HUB_STRINGS.honors}><p>{HUB_STRINGS.honorsLine}</p></HubCard>}
        {staff && <HubCard part="setup" onOpen={open} title={HUB_STRINGS.setup}><p>{role === "admin" ? HUB_STRINGS.setupAdmin : HUB_STRINGS.setupTutor}</p></HubCard>}
      </HubCards>
    </div>;
  } else if (screen === "part") {
    const body: Record<HubPart, ReactNode> = {
      reading: <section className={shelfStyles.card} aria-labelledby="sample-aliyah">
        <h3 id="sample-aliyah" className={shelfStyles.cardTitle}>Aliyah 1</h3>
        <p className={styles.meta}>{SAMPLE_RANGE}</p>
        <div><Button variant="primary" onClick={() => go("practice")}>Practice</Button></div>
      </section>,
      lessons: <>
        {staff && <p><Button variant="primary" disabled>Add lesson note</Button></p>}
        <List label={HUB_STRINGS.lessons}><ListRow title={HUB_STRINGS.beforeNext} meta={SAMPLE_NOTE} /></List>
      </>,
      service: <p>{HUB_STRINGS.noService}</p>,
      honors: <p>{HUB_STRINGS.honorsLine}</p>,
      setup: <List label={HUB_STRINGS.setup}>
        <ListRow title="Divisions" meta="Aliyah 1" />
        <ListRow title="Verses" meta={SAMPLE_RANGE} />
      </List>,
    };
    content = <div data-testid={`preview-part-${part}`}>
      <PartBar back={own ? HUB_STRINGS.backOwn : HUB_STRINGS.back(SAMPLE_STUDENT)} onOpen={open} />
      <h2 ref={title} tabIndex={-1} className={shelfStyles.sectionTitle}>{HUB_STRINGS[part]}</h2>
      {body[part]}
      <p className={styles.meta}>Sample data. Saving is available on the live page.</p>
    </div>;
  } else if (screen === "sign-in" || screen === "learn" || screen === "find") {
    const name = screen === "sign-in" ? "Sign in" : screen === "learn" ? "Learn to lein" : "Find a reading";
    content = <>
      {back("home", "Back to home")}
      {heading(name)}
      {screen === "sign-in" ? <p>On the live sign-in page, visitors can continue with Google or use a sign-in code by email. Preview uses your current admin session.</p> :
        <List label={name}><ListRow title={screen === "learn" ? "Try the first verse" : SAMPLE_PORTION} meta={SAMPLE_RANGE} onClick={() => go("practice")} /></List>}
    </>;
  } else if (role === "public") {
    content = <div className={styles.publicHome}>
      <ThisWeekView state={{ status: "ready", date: SAMPLE_DATE, week: SAMPLE_WEEK }} titleRef={title} label="Sample Shabbat" actions={<>
        <button type="button" className="button-start" onClick={() => go("study")}>This week’s portion</button>
        <button type="button" className="button-hero-secondary" onClick={() => go("practice")}>Chant this week’s reading</button>
      </>} />
      <section className={doorStyles.find} aria-label="Find a reading">
        <List><ListRow title="Find a reading" onClick={() => go("find")} /></List>
      </section>
      <div className={doorStyles.doors}>
        <section className={doorStyles.door} aria-labelledby="sample-sign-in">
          <h2 id="sample-sign-in" className={doorStyles.doorTitle}>My Readings</h2>
          <p className={doorStyles.doorLine}>{SIGNED_OUT_LINE}</p>
          <button type="button" className={`button-hero-secondary ${doorStyles.doorAction}`} onClick={() => go("sign-in")}>Sign in</button>
        </section>
        <section className={doorStyles.door} aria-labelledby="sample-learn">
          <h2 id="sample-learn" className={doorStyles.doorTitle}>Learn to lein</h2>
          <p className={doorStyles.doorLine}>Hear the phrases, then lein a verse of this week's reading.</p>
          <button type="button" className={`button-hero-secondary ${doorStyles.doorAction}`} onClick={() => go("learn")}>Learn to lein</button>
        </section>
      </div>
    </div>;
  } else if (staff) {
    content = <>
      {heading(homeName)}
      <section className={shelfStyles.section} aria-labelledby="sample-roster">
        <h2 id="sample-roster" className={shelfStyles.sectionTitle}>{role === "admin" ? "Upcoming ceremonies" : "Your students"}</h2>
        <List><ListRow title={<bdi>{SAMPLE_STUDENT}</bdi>} meta={<>
          <span className={shelfStyles.metaLine}><time dateTime={SAMPLE_DATE}>Beit Mitzvah · {SAMPLE_DATE_LABEL}</time></span>
          <span className={shelfStyles.metaLine}>{role === "admin" ? `${SAMPLE_PORTION} · Tutor assigned` : SAMPLE_NOTE}</span>
        </>} trailing="Open" onClick={() => go("hub")} /></List>
      </section>
    </>;
  } else if (role === "parent") {
    content = <>
      {heading("My Readings")}
      <section className={shelfStyles.section} aria-labelledby="sample-child">
        <h2 id="sample-child" className={shelfStyles.sectionTitle}>Your child</h2>
        <ul className={shelfStyles.childList}><li className={shelfStyles.childCard}>
          <p className={shelfStyles.childHead}><Chip tone="attention">{`Beit Mitzvah · ${SAMPLE_DATE_LABEL}`}</Chip></p>
          <h3 className={shelfStyles.childName}><bdi>{SAMPLE_STUDENT}</bdi></h3>
          <p className={shelfStyles.childRanges}>{SAMPLE_PORTION} · Torah {SAMPLE_RANGE}</p>
          <p className={shelfStyles.childGot}>Verses Noa has got: {got.size} of {SAMPLE_VERSES.length}</p>
          <p className={shelfStyles.childAsk}><span className={shelfStyles.childAskLabel}>{HUB_STRINGS.beforeNext}</span>{SAMPLE_NOTE}</p>
          <div className={shelfStyles.childActions}>
            <Button variant="primary" onClick={() => go("hub")}>Open</Button>
            <Button onClick={() => go("practice")}>Practice with Noa</Button>
          </div>
        </li></ul>
      </section>
    </>;
  } else {
    content = <>
      {heading("My Readings")}
      <section className={shelfStyles.card} aria-labelledby="sample-assignment">
        <p className={styles.meta}>{HUB_STRINGS.ownReading}</p>
        <h2 id="sample-assignment" className={shelfStyles.cardTitle}>{SAMPLE_PORTION}</h2>
        <p className={styles.meta}><time dateTime={SAMPLE_DATE}>Beit Mitzvah · {SAMPLE_DATE_LABEL}</time></p>
        <div><Button variant="primary" onClick={() => go("hub")}>Open</Button></div>
      </section>
    </>;
  }

  return <>
    <div className={styles.selector} role="group" aria-label="View as">
      <span aria-hidden="true">View as</span>
      {Object.entries(ROLES).map(([key, name]) => <Button key={key} variant={role === key ? "primary" : "secondary"} aria-pressed={role === key} onClick={() => switchRole(key as Role)}>{name}</Button>)}
    </div>
    <div className={styles.screen} data-testid="preview-screen" data-preview-role={role} data-preview-screen={screen}>
      {content}
    </div>
  </>;
}

function SampleText({ practice, got, onToggle }: { practice: boolean; got: ReadonlySet<string>; onToggle(ref: string): void }) {
  const [tikkun, setTikkun] = useState(false);
  return <>
    <div className={styles.toolbar}>
      <Button aria-pressed={tikkun} onClick={() => setTikkun(current => !current)}>Tikkun</Button>
    </div>
    <ol className={styles.verses} aria-label="Aliyah 1">
      {SAMPLE_VERSES.map(verse => <li key={verse.ref}>
        <div className={styles.verseTop}>
          <h2><bdi dir="ltr">{verse.ref}</bdi></h2>
          {practice && <Button aria-label={`Got it, ${verse.ref}`} aria-pressed={got.has(verse.ref)} variant={got.has(verse.ref) ? "primary" : "secondary"} onClick={() => onToggle(verse.ref)}>Got it</Button>}
        </div>
        {tikkun ? <p className={styles.hebrew} dir="rtl"><TikkunVerse verse={verse} /></p>
          : <StudyHebrew verse={verse} className={styles.hebrew} id={`preview-verse-${verse.ref.split(":")[1]}`} colors={null} />}
      </li>)}
    </ol>
    <p className={styles.meta}>Hebrew sample, Genesis 1:1–2. Audio and saving are available in the live reader.</p>
  </>;
}
