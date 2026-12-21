import "server-only";
import { createTutorSpokenService } from "../tutor-spoken/service";
import { createTutorSpokenTransport } from "../tutor-spoken/storage";
import { createHonorsService } from "../honors/service";
import { loadHonoreeMaterial } from "../honoree/material-loader";
import { createHonoreeService } from "../honoree/service";
import { createSourceContentService } from "../study/source-content-service";
import { createSefariaContentReader } from "../study/sources/content-reader";
import { createSourceAssignmentsService } from "../study/source-assignments-service";
import { createStudySourceDiscoveryService } from "../study/source-discovery-service";
import { createSefariaMetadataReader } from "../study/sources/sefaria-metadata";
import { createHmac } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "../db/index";
import { withTenantTransaction } from "../db/runtime";
import type { AccessDatabase, AccessRequest } from "../access/types";
import { createAuthStack } from "../auth/factory";
import { createAccessService } from "../access/service";
import { createInvitationService, type InvitationTransport } from "../invitations/service";
import { createReadingPreviewService } from "../students/preview";
import { createStudentService } from "../students/service";
import { createPracticeService } from "../practice/service";
import { createPortalService } from "../portal/service";
import { createRelationshipService } from "../relationships/service";
import { createStaffService } from "../staff/service";
import { createPendingInvitations } from "../http/pending-invitations";
import { createGoogleChallenges } from "../http/google-challenge";
import { createPersistentReadingCache } from "../data/reading-cache";
import { readProductName, readTenantNames } from "../data/product-name";
import { createPersistentStudyCache } from "../data/study-cache";
import { createSefariaStudyReader } from "../study/sefaria";
import { createReferenceAudioService } from "../reference-audio/service";
import { createShortReferenceAudioService } from "../reference-audio/short-service";
import { createRuntimeShortMetadata } from "../reference-audio/runtime-short-metadata";
import { createReadingCoverage } from "../reference-audio/reading-coverage";
import { runtimeShermetAudio } from "../shermet-audio/service";
import { getPublishedShermetTiming } from "../shermet-audio/timing-catalog";
import { createShortExplorationService } from "../reference-audio/short-exploration-service";
import { createReferenceCatalogLoader } from "../reference-audio/storage";
import { ReferenceUnavailable, type ReferenceCatalog } from "../reference-audio/catalog";
import { createStudyService } from "../study/service";
import { createReadingExplorationService } from "../study/exploration";
import { createStudyWordAidsService } from "../study/word-aids-service";
import { createStudyWordDetailsService } from "../study/word-details-service";
import { createStepSource } from "../study/lexical/source";
import type { StepSourceLoader } from "../study/lexical/source-loader";
import { createServiceLearningService } from "../service-learning/service";
import { createServiceEcosystemService } from "../service-ecosystem/service";
import { createMusicBroker } from "../service-ecosystem/broker";
import { createServiceScheduler } from "../service-ecosystem/scheduler";
import { createStudentWorkService } from "../student-work/service";
import { createProgressService } from "../progress/service";
import { createStudyGuideService, studyGuideWebSurface } from "../study-guides/service";
import { createMcpEndpoint, type McpEndpoint } from "../mcp/endpoint";
import { createSefariaPinnedSourceReader } from "../study/source-text";
import { createSefariaSourceReader } from "../study/source-text";
import { createTranslationService } from "../study/translation-service";
import { createTranslationGateway } from "../study/translation-gateway";
import { createSefariaCommentaryReader } from "../study/commentary";
import { createGuideChecker } from "../study-guides/citations";
import { createGuideShareService } from "../guide-share/service";
import { createGuideAdminService } from "../guide-admin/service";
import { createDiscussionService } from "../discussions/service";
import { createHaftarahSheets } from "../study-guides/haftarah-sheets";
// The runtime is composed per request; the public haftarah index cache must outlive it.
const haftarahSheets = createHaftarahSheets({ fetch: (...args) => fetch(...args) });
import { createLessonLogService } from "../lesson-log/service";
import { createCongregationSettingsService } from "../settings/service";
import { createClaudeConnectionsService } from "../connections/service";
import { createMavenLinkService } from "../students/maven-links";
import { createPracticeCalendarService } from "../practice-calendar/service";
import { createPracticeCompletion } from "../practice-calendar/completion";
import { createPracticeSweep } from "../practice-calendar/scheduler";
import { createPublicStudyCoalescer, type PublicStudyCoalescer } from "../study/coalescing";
import { resolveTenantHost } from "../tenancy/resolve";
import { createTenantHostDirectory } from "../data/tenant-hosts";
import { createHebcalReader } from "../../lib/readings/proposals";
import { TANAKH_VERSE_COUNTS } from "../../lib/readings/catalog";
import { createAccountMailTransport, createMailTransport, createNotificationTransport, mailProductName, projectMagicLink } from "../mail/transport";
import { createSignInCodeBindings } from "../http/sign-in-code-binding";
import { createSignInCodeCap } from "../auth/sign-in-code-cap";
import { createNotificationDelivery, createNotificationPreferences } from "../notifications/service";
import { createSavedService } from "../saved/service";
import { createAccountDisplayNameService } from "../account-display-name/service";
import { createPronounsService } from "../pronouns/service";
import { createLearnersService } from "../learners/service";
import { createOfflineService } from "../offline/service";
import { createAccountsService } from "../accounts/service";
import { createCourseProgressService } from "../course-progress/service";
import { createServiceCourseProgressService } from "../service-course/progress-service";
import { createVerseReviewService } from "../verse-review/service";
import { createServiceCoursePath } from "../service-course/path";
import { createServicePartFinished } from "../service-course/finished";
import { createPracticeVisibilityService } from "../practice-visibility/service";
import { createCeremonyDoneService } from "../students/ceremony-done";
import { createDeviceService } from "../devices/service";
import { createLogger } from "../logging/logger";
import { causedBy, recordFailure, Unavailable } from "../logging/failure";
import type { HostFrame } from "../logging/logger";
import { loadRuntimeConfig, type RuntimeConfig } from "./config";
import { RuntimeUnavailable } from "./errors";
import { AccessDenied } from "../access/errors";

const SCHEDULED_CRON_PATHS = new Set(["/api/internal/service-ecosystem/drain", "/api/internal/notifications/run", "/api/internal/practice-calendar/sweep"]);
/** Vercel Cron's deployment host is transport-only, never a tenant or browser authority. */
function isTrustedScheduledCronRequest(request: AccessRequest, cronOrigin: string | undefined) {
  if (!cronOrigin || (request as { method?: unknown }).method !== "GET") return false;
  try {
    const expected = new URL(cronOrigin), url = new URL(request.url);
    if (url.origin !== expected.origin || url.username || url.password || url.search || !SCHEDULED_CRON_PATHS.has(url.pathname)) return false;
    const sameAuthority = (value: string | null) => value === null || value.toLowerCase() === expected.host;
    if (!sameAuthority(request.headers.get("host")) || !sameAuthority(request.headers.get("x-forwarded-host"))) return false;
    const proto = request.headers.get("x-forwarded-proto"), port = request.headers.get("x-forwarded-port");
    return (proto === null || proto === "https") && (port === null || port === "443");
  } catch { return false; }
}

const purposeSecret = (config: RuntimeConfig, purpose: string) => createHmac("sha256", config.authSecret)
  .update(`crc-portal:v1:${config.deployment.environment}:${config.deployment.deployment}:${config.origin}:${purpose}`).digest("base64url");

// Explicit component boundary permits offline tests without environment flags,
// mock credentials, public endpoints or alternate production database fallback.
const publicStudyTasks = new WeakMap<typeof globalThis.fetch, PublicStudyCoalescer>();
// Public immutable source facts only; construction performs no I/O. Never
// create one cache per authenticated request or store an actor in this instance.
const publicStepSource = createStepSource();
export function sharedStudyTasks(fetch: typeof globalThis.fetch) {
  let tasks = publicStudyTasks.get(fetch);
  if (!tasks) { tasks = createPublicStudyCoalescer(); publicStudyTasks.set(fetch, tasks); }
  return tasks;
}
let referenceCatalogCache: Readonly<{ key: string; catalog: ReferenceCatalog }> | undefined;

/** Configured construction stays lazy. The only credential comes from native
 * platform request context, supplied explicitly to the pinned private get. */
export function createRuntimeReferenceLoader(config: RuntimeConfig["referenceAudio"]) {
  if (!config) return async () => { throw new ReferenceUnavailable(); };
  const { catalogSha256, storeId } = config;
  const load = createReferenceCatalogLoader({ sha256: catalogSha256, get: async (path, { signal }) => {
    let result: Awaited<ReturnType<typeof import("@vercel/blob")["get"]>>;
    try {
      // These are the pinned SDK's endpoint override names, never request input.
      if (process.env.VERCEL_BLOB_API_URL !== undefined || process.env.NEXT_PUBLIC_VERCEL_BLOB_API_URL !== undefined) throw new Unavailable("reference-catalog/blob-endpoint-override");
      const { getContext } = await import("@vercel/oidc");
      if (signal.aborted) throw new Unavailable("reference-catalog/aborted");
      const token = getContext().headers?.["x-vercel-oidc-token"];
      if (typeof token !== "string" || token.length < 1 || token.length > 16384 || token.trim() !== token || /[\s\x00-\x1f\x7f]/.test(token)) throw new Unavailable("reference-catalog/oidc-token-shape");
      const { get } = await import("@vercel/blob");
      if (signal.aborted || getContext().headers?.["x-vercel-oidc-token"] !== token) throw new Unavailable("reference-catalog/oidc-token-changed");
      result = await get(path, { access: "private", storeId, oidcToken: token, abortSignal: signal, useCache: false });
      if (signal.aborted || getContext().headers?.["x-vercel-oidc-token"] !== token || !result || result.statusCode !== 200 || !(result.stream instanceof ReadableStream)) throw new Unavailable("reference-catalog/blob-response");
      return result.stream;
    } catch (error) {
      try { if (result!?.stream) void result!.stream.cancel().catch(() => {}); } catch {}
      throw causedBy(new ReferenceUnavailable(), error);
    }
  } });
  const key = `${storeId}:${catalogSha256}`;
  return async (signal?: AbortSignal) => {
    if (signal?.aborted) throw new ReferenceUnavailable();
    if (referenceCatalogCache?.key === key) return referenceCatalogCache.catalog;
    const catalog = await load(signal);
    if (signal?.aborted) throw new ReferenceUnavailable();
    // One immutable success only; never cache promises, failures or request data.
    referenceCatalogCache = Object.freeze({ key, catalog });
    return catalog;
  };
}
async function dispatchServiceJobs(config:RuntimeConfig,fetch:typeof globalThis.fetch){
  // after() runs after the request's pool is closed; own this background connection.
  const pool=new Pool({connectionString:config.databaseUrl,max:4,connectionTimeoutMillis:5000,idleTimeoutMillis:1000,statement_timeout:10000,query_timeout:12000});
  pool.on("error",()=>undefined);
  try{const db=drizzle(pool,{schema,logger:false});await createServiceScheduler({db,broker:createMusicBroker(config.serviceMusic,fetch),...(config.musicDetailsEnabled?{details:"send" as const}:{})}).run();}
  finally{await pool.end().catch(()=>undefined);}
}
function notificationDelivery<Q extends PgQueryResultHKT>(config: RuntimeConfig, db: AccessDatabase<Q>, fetch: typeof globalThis.fetch) {
  return createNotificationDelivery({ db, origin: config.origin, secret: purposeSecret(config, "notification-unsubscribe"), enabled: config.notificationsEnabled,
    cronSecret: config.serviceCronSecret, send: createNotificationTransport({ ...config.mail, origin: config.origin, fetch }) });
}
// The Sefaria readers are pure: each closes over the fetch it is given and nothing else (no cache, no request, tenant,
// session or actor). One set per fetch function, so a server instance builds them once instead of eight times a request.
const publicSefariaReaders = new WeakMap<typeof globalThis.fetch, Readonly<{
  metadata: ReturnType<typeof createSefariaMetadataReader>; content: ReturnType<typeof createSefariaContentReader>; pinned: ReturnType<typeof createSefariaPinnedSourceReader> }>>();
export function sharedSefariaReaders(fetch: typeof globalThis.fetch) {
  let readers = publicSefariaReaders.get(fetch);
  if (!readers) {
    readers = Object.freeze({ metadata: createSefariaMetadataReader({ fetch }), content: createSefariaContentReader({ fetch }), pinned: createSefariaPinnedSourceReader({ fetch }) });
    publicSefariaReaders.set(fetch, readers);
  }
  return readers;
}
// Which services a runtime has built so far, by name (tests measure how little a request builds).
const builtByRuntime = new WeakMap<object, readonly string[]>();
export function builtServices(runtime: object): readonly string[] { return [...builtByRuntime.get(runtime) ?? []]; }

export function composeRuntime<Q extends PgQueryResultHKT>(config: RuntimeConfig, db: AccessDatabase<Q>, fetch: typeof globalThis.fetch,
  studyTasks: PublicStudyCoalescer = sharedStudyTasks(fetch), stepSource: StepSourceLoader = publicStepSource) {
  // Every service is built the first time a handler asks for it in this request, then reused for the rest of the request;
  // a new runtime (a new request) builds its own. A construction failure is written and answered exactly as it was when
  // everything was built up front inside the runtime scope: one runtime/scope line and the fixed RuntimeUnavailable.
  const built: string[] = [];
  function once<T>(name: string, make: () => T): () => T {
    let state: { value: T } | { error: unknown } | undefined;
    return () => {
      if (!state) {
        try { state = { value: make() }; built.push(name); }
        catch (error) { recordFailure(error, "runtime/scope", 503); state = { error: causedBy(new RuntimeUnavailable(), error) }; }
      }
      if ("error" in state) throw state.error;
      return state.value;
    };
  }
  const sefaria = sharedSefariaReaders(fetch);
  // The tenant host is read from the directory once per request: the configured check, the dispatcher's incoming check
  // and each identity check run their own validation and denial logging, and share the one lookup.
  const hosts = createTenantHostDirectory(db, config.deployment);
  const send = once("mail", () => createMailTransport({ ...config.mail, origin: config.origin, fetch }));
  // Mail names the product through the one shared reader (src/server/data/product-name.ts), in its own short transaction.
  const productNameOf = (tenantId: string) => withTenantTransaction(db, { tenantId }, tx => readProductName(tx, tenantId));
  // One email carries the link and a typed code (1.5). If the code cannot be created, nothing is sent.
  const auth = once("auth", () => createAuthStack(db, schema, { origin: config.origin, secret: config.authSecret, google: config.google, codeSecret: purposeSecret(config, "sign-in-code"),
    sendMagicLink: async ({ email, url, token }) => {
      // The SDK turns a throw here into its own 500 and drops the error, so it is written here (server-side only,
      // never the address: redact.ts scrubs emails from every message) and rethrown unchanged.
      try { await sendSignIn(email, url, token); }
      catch (error) { recordFailure(error, "auth/send-magic-link"); throw error; }
    } }));
  const sendSignIn = async (email: string, url: string, token: string) => {
      const link = projectMagicLink(url, token, config.origin);
      // The congregation this deployment's origin serves names the product (E1). Read before a code exists, so a
      // failure leaves no code behind and sends nothing.
      const { tenantId } = await resolveHost({ url: config.origin, headers: new Headers() }, "configured");
      const productName = await productNameOf(tenantId);
      if (!mailProductName(productName)) throw new RuntimeUnavailable();
      // Past 3 codes for this address in the hour, the email carries the link only (review §2.8 finding 1).
      const code = await signInCodeCap().claimCode(email) ? await auth().api.createVerificationOTP({ body: { email, type: "sign-in" } }) : null;
      await send()("magic-link", { email, url: link, productName, code });
  };
  const signInCodeCap = once("signInCodeCap", () => createSignInCodeCap({ db, secret: purposeSecret(config, "sign-in-code-cap"), capped: event => createLogger().signInCodeCapped(event) }));
  const signInCodes = once("signInCodes", () => createSignInCodeBindings({ origin: config.origin, secret: purposeSecret(config, "sign-in-code-binding") }));
  const access = once("access", () => createAccessService({ db, auth: auth(), deployment: config.deployment, hosts }));
  const invitationTransport: InvitationTransport = async ({ email, url, tenantId, role, expiresAt }) => {
    // The congregation and product names come from the one shared reader; the email is given no student (decision 12).
    const names = await withTenantTransaction(db, { tenantId }, tx => readTenantNames(tx, tenantId));
    await send()("invitation", { email, url, productName: names.productName, congregation: names.name, role, expiresAt });
  };
  const invitationThrottle = once("invitationThrottle", () => purposeSecret(config, "invitation-throttle"));
  const invitations = once("invitations", () => createInvitationService({ db, access: access(), transport: invitationTransport, throttleSecret: invitationThrottle() }));
  const loadReading = once("loadReading", () => createHebcalReader({ fetch, cache: createPersistentReadingCache(db), verseCounts: TANAKH_VERSE_COUNTS }));
  const musicBroker = once("musicBroker", () => createMusicBroker(config.serviceMusic, fetch));
  const practice = once("practice", () => createPracticeService({ access: access() }));
  const dispatchScheduled=async()=>{const {after}=await import("next/server");after(async()=>{await dispatchServiceJobs(config,fetch);});};
  const serviceEcosystem = once("serviceEcosystem", () => createServiceEcosystemService({ access: access(),practice: practice(),broker: musicBroker(), studentAudioRelease: config.referenceAudio?.studentRelease,dispatchScheduled }));
  const serviceScheduler = once("serviceScheduler", () => createServiceScheduler({ db, broker: musicBroker(), cronSecret: config.serviceCronSecret, ...(config.musicDetailsEnabled ? { details: "send" as const } : {}) }));
  const students = once("students", () => createStudentService({ access: access(), loadReading: loadReading(), signingSecret: purposeSecret(config, "student-preparations"), verseCounts: TANAKH_VERSE_COUNTS, dispatchScheduled }));
  const serviceLearning = once("serviceLearning", () => createServiceLearningService({ access: access(), practice: practice(), signingSecret: purposeSecret(config, "service-plan-preparations"), resolveCeremonyUnit: serviceEcosystem().materialMapping }));
  const notifications = once("notifications", () => notificationDelivery(config, db, fetch));
  const notificationPreferences = once("notificationPreferences", () => createNotificationPreferences({ access: access(), enabled: config.notificationsEnabled }));
  const studentWork = once("studentWork", () => createStudentWorkService({ access: access(), practice: practice(), authorityBindingSecret: purposeSecret(config, "student-work-authority") }));
  const progress = once("progress", () => createProgressService({ access: access(), practice: practice() }));
  // The web runtime gets reads, ticks and staff status only; guide text is written through the MCP or the operator bridge.
  const studyGuideService = once("studyGuideService", () => createStudyGuideService({ access: access(), practice: practice(), check: createGuideChecker({ related: sefaria.metadata.related }) }));
  const studyGuides = once("studyGuides", () => studyGuideWebSurface(studyGuideService()));
  // Guide sharing (plan ruling 11): admin export and import of reviewed guides; the only web write of guide rows, held and credited.
  const guideShare = once("guideShare", () => createGuideShareService({ access: access(), related: sefaria.metadata.related }));
  // The admin's Guides page (gap A6): reads, and the MCP tools' own withdraw and approve service functions under the admin web authority;
  // guide release and hold only (migration 0058), which copy an existing version and write no text.
  const guideAdmin = once("guideAdmin", () => createGuideAdminService({ access: access(), discussions: createDiscussionService({ pinned: sefaria.pinned }),
    guides: { publishBaseGuide: studyGuideService().publishBaseGuide, holdBaseGuide: studyGuideService().holdBaseGuide } }));
  const lessonLog = once("lessonLog", () => createLessonLogService({ access: access(), practice: practice() }));
  const congregationSettings = once("congregationSettings", () => createCongregationSettingsService({ access: access(), emailEnabled: config.notificationsEnabled }));
  // Release 1.1: staff end Claude connections from the portal; admins undo a wrong Maven link.
  const claudeConnections = once("claudeConnections", () => createClaudeConnectionsService({ access: access() }));
  const mavenLinks = once("mavenLinks", () => createMavenLinkService({ access: access() }));
  const practiceCalendar = once("practiceCalendar", () => createPracticeCalendarService({ access: access(), practice: practice() }));
  const practiceCompletion = once("practiceCompletion", () => createPracticeCompletion({ access: access(), practice: practice(), offlineSecret: purposeSecret(config, "offline-owner") }));
  const practiceSweep = once("practiceSweep", () => createPracticeSweep({ db, cronSecret: config.serviceCronSecret }));
  const loadText = once("loadText", () => createSefariaStudyReader({ fetch, verseCounts: TANAKH_VERSE_COUNTS, cache: createPersistentStudyCache(db), coalescer: studyTasks }));
  const study = once("study", () => createStudyService({ access: access(), practice: practice(), load: loadText() }));
  const readingExploration = once("readingExploration", () => createReadingExplorationService({ access: access(), practice: practice(), loadReading: loadReading(), loadText: loadText(), signingSecret: purposeSecret(config, "reading-exploration") }));
  const studyWordAids = once("studyWordAids", () => createStudyWordAidsService({ access: access(), practice: practice(), loadText: loadText() }));
  const sourceContent = once("sourceContent", () => createSourceContentService({ access: access(), practice: practice(), related: sefaria.metadata.related, editions: sefaria.metadata.editions, content: sefaria.content.text }));
  const translation = once("translation", () => createTranslationService({ access: access(), source: createSefariaSourceReader({ fetch }), commentary: createSefariaCommentaryReader({ fetch }), enabled: config.translationEnabled, subject: userId => createHmac("sha256", purposeSecret(config, "translation-subject")).update(userId).digest("hex"), gateway: createTranslationGateway(fetch) }));
  const sourceAssignments = once("sourceAssignments", () => createSourceAssignmentsService({ access: access(), practice: practice(), related: sefaria.metadata.related }));
  const honors = once("honors", () => createHonorsService({ access: access() }));
  // Portal MCP: the full study service (writes too) behind live, grant-bound connection authority.
  // Null until enabled by configuration; then its routes exist at all.
  const mcp = once("mcp", (): McpEndpoint | null => config.mcpEnabled ? createMcpEndpoint({ db, access: access(), practice: practice(), secret: purposeSecret(config, "portal-mcp"), loadText: loadText(), related: sefaria.metadata.related, loadReading: loadReading(), pinnedSource: sefaria.pinned, invitations: { transport: invitationTransport, throttleSecret: invitationThrottle() } }) : null);
  // Approved material is loaded within the existing RLS transaction.
  const honoree = once("honoree", () => createHonoreeService({ db, access: access(), deployment: config.deployment, origin: config.origin, signingSecret: config.authSecret, projectMaterial: loadHonoreeMaterial }));
  const studySources = once("studySources", () => createStudySourceDiscoveryService({ access: access(), practice: practice(), loadText: loadText(), related: sefaria.metadata.related }));
  const studyWordDetails = once("studyWordDetails", () => createStudyWordDetailsService({ access: access(), practice: practice(), loadText: loadText(), source: stepSource }));
  const referenceAudio = once("referenceAudio", () => createReferenceAudioService({ access: access(), practice: practice(), loadText: loadText(), loadCatalog: createRuntimeReferenceLoader(config.referenceAudio), studentRelease: config.referenceAudio?.studentRelease }));
  const shortMetadata = once("shortMetadata", () => createRuntimeShortMetadata(config, process.env));
  const shortReferenceAudio = once("shortReferenceAudio", () => createShortReferenceAudioService({ access: access(), practice: practice(), loadText: loadText(), ...shortMetadata(), studentRelease: config.referenceAudio?.studentRelease }));
  const shortExplorationAudio = once("shortExplorationAudio", () => createShortExplorationService({ access: access(), practice: practice(), loadReading: loadReading(), loadText: loadText(), signingSecret: purposeSecret(config, "reading-exploration"),
    ...shortMetadata(), studentRelease: config.referenceAudio?.studentRelease }));
  const readingPreview = once("readingPreview", () => createReadingPreviewService({
    access: access(), loadReading: loadReading(), loadText: loadText(), signingSecret: purposeSecret(config, "reading-preview"),
    recordingCoverage: createReadingCoverage({ ...shortMetadata(), loadText: loadText(), learnerRelease: shortReferenceAudio().listeningEnabled("student"),
      shermetRecordings: runtimeShermetAudio().recordingIdentities, shermetTiming: getPublishedShermetTiming, holidayMelodies: runtimeShermetAudio().holidayMelodies }),
  }));
  const relationships = once("relationships", () => createRelationshipService({ access: access() }));
  // Release 1.4: a member's own readings, translation, notes, marks and stars, readable only by that member.
  const saved = once("saved", () => createSavedService({ access: access() }));
  // The home's door names the pinned reading and counts what is kept, each through the service that already serves it.
  const portal = once("portal", () => createPortalService({ access: access(), practice: practice(), sessionBindingSecret: purposeSecret(config, "session-ui-binding"), door: { progress: progress(), saved: saved() } }));
  // Readings for everyone: the learner directory and tutor claims; counts come from the saved service's own directory read.
  const tutorSpoken = once("tutorSpoken", () => createTutorSpokenService({ access: access(), transport: createTutorSpokenTransport(config.deployment.environment === "production" ? config.tutorSpoken?.storeId : undefined) }));
  const accountDisplayName = once("accountDisplayName", () => createAccountDisplayNameService({ access: access(), sessionBindingSecret: purposeSecret(config, "session-ui-binding") }));
  const pronouns = once("pronouns", () => createPronounsService({ access: access() }));
  const learners = once("learners", () => createLearnersService({ access: access(), saved: saved() }));
  const offline = once("offline", () => createOfflineService({ access: access(), portal: portal(), saved: saved(), ownerSecret: purposeSecret(config, "offline-owner") }));
  // Release 1.4: account requests and the Member role. Its two emails go to real people only from production.
  const accounts = once("accounts", () => createAccountsService({ db, access: access(), throttleSecret: purposeSecret(config, "account-throttle"),
    send: createAccountMailTransport({ ...config.mail, origin: config.origin, fetch, enabled: config.deployment.environment === "production" }) }));
  // Learn to lein, slice 3: a member's own course progress, readable only by that member.
  const courseProgress = once("courseProgress", () => createCourseProgressService({ access: access(), practice: practice() }));
  // 1.9 N19: a student's own verse review cards, readable only by that student.
  const verseReview = once("verseReview", () => createVerseReviewService({ access: access(), practice: practice() }));
  // Release 2.0 SC4: a member's own service-course progress, readable only by that member, and a student's own path through the course.
  const serviceCourseProgress = once("serviceCourseProgress", () => createServiceCourseProgressService({ access: access(), practice: practice() }));
  const serviceCoursePath = once("serviceCoursePath", () => createServiceCoursePath({ access: access(), practice: practice(), serviceLearning: serviceLearning() }));
  // Release 2.0 SC5: the per-part finished mark, read only by a student's assigned tutors and admins (A4 9).
  const servicePartFinished = once("servicePartFinished", () => createServicePartFinished({ access: access() }));
  // 1.9 N23: practice visibility for the assigned tutor and parent counts, refused until its release gate is set.
  const practiceVisibility = once("practiceVisibility", () => createPracticeVisibilityService({ access: access() }));
  // 1.9 N21: "Ceremony done", set and reversed only by admins (rabbis are admins); setting it ends every tutor assignment.
  const ceremonyDone = once("ceremonyDone", () => createCeremonyDoneService({ access: access() }));
  // 1.9 N14/N15: Needs you, the tutor hand-over, the tutor's family line and Confirm reading is still right.
  const staff = once("staff", () => createStaffService({ access: access() }));
  const pendingInvitations = once("pendingInvitations", () => createPendingInvitations({ secret: config.authSecret, origin: config.origin, environment: config.deployment.environment as "local" | "preview" | "production" }));
  // A child's device sign-in (2026-12-20): codes, devices and their sessions; redemption caps keyed on a purpose HMAC only.
  const devices = once("devices", () => createDeviceService({ db, access: access(), auth: auth(), resolveHost: request => resolveHost(request),
    bucketSecret: purposeSecret(config, "device-redeem-buckets"), paused: () => createLogger().deviceRedeemPaused() }));
  const googleChallenges = once("googleChallenges", () => createGoogleChallenges({ db, origin: config.origin, secret: purposeSecret(config, "google-challenges") }));
  // An eventual auth handler must resolve the request host BEFORE invoking auth.
  const resolveHost = async (request: AccessRequest, frame: HostFrame = "incoming") => {
    const scheduledCron = isTrustedScheduledCronRequest(request, config.cronOrigin);
    // The external deployment hostname is transport-only: resolve the configured canonical CRC authority rather than
    // adding that deployment hostname to the tenant directory or to any browser/auth trusted-origin list.
    const hostRequest = scheduledCron ? { url: config.origin, headers: new Headers() } : request;
    const resolved = await resolveTenantHost(db, hostRequest, config.deployment, scheduledCron ? "configured" : frame, hosts);
    if (resolved.origin !== config.origin) throw new RuntimeUnavailable();
    return resolved;
  };
  const runtime = Object.freeze({ origin: config.origin, resolveHost, haftarahSheets,
    get auth() { return auth(); }, get access() { return access(); }, get invitations() { return invitations(); }, get students() { return students(); },
    get practice() { return practice(); }, get study() { return study(); }, get readingExploration() { return readingExploration(); }, get studyWordAids() { return studyWordAids(); },
    get studyWordDetails() { return studyWordDetails(); }, get studySources() { return studySources(); }, get sourceAssignments() { return sourceAssignments(); },
    get sourceContent() { return sourceContent(); }, get referenceAudio() { return referenceAudio(); }, get shortReferenceAudio() { return shortReferenceAudio(); },
    get translation() { return translation(); },
    get shortExplorationAudio() { return shortExplorationAudio(); }, get readingPreview() { return readingPreview(); }, get studentWork() { return studentWork(); },
    get progress() { return progress(); }, get studyGuides() { return studyGuides(); }, get guideShare() { return guideShare(); }, get guideAdmin() { return guideAdmin(); },
    get congregationSettings() { return congregationSettings(); }, get claudeConnections() { return claudeConnections(); }, get mavenLinks() { return mavenLinks(); },
    get lessonLog() { return lessonLog(); }, get practiceCalendar() { return practiceCalendar(); }, get practiceCompletion() { return practiceCompletion(); }, get practiceSweep() { return practiceSweep(); }, get serviceLearning() { return serviceLearning(); },
    get serviceEcosystem() { return serviceEcosystem(); }, get serviceScheduler() { return serviceScheduler(); }, get honors() { return honors(); }, get honoree() { return honoree(); },
    get portal() { return portal(); }, get relationships() { return relationships(); }, get pendingInvitations() { return pendingInvitations(); },
    get googleChallenges() { return googleChallenges(); }, get signInCodes() { return signInCodes(); }, get signInCodeCap() { return signInCodeCap(); }, get mcp() { return mcp(); },
    get notifications() { return notifications(); }, get notificationPreferences() { return notificationPreferences(); }, get saved() { return saved(); },
    get accountDisplayName() { return accountDisplayName(); }, get pronouns() { return pronouns(); }, get tutorSpoken() { return tutorSpoken(); }, get learners() { return learners(); }, get offline() { return offline(); }, get courseProgress() { return courseProgress(); }, get verseReview() { return verseReview(); },
    get serviceCourseProgress() { return serviceCourseProgress(); }, get serviceCoursePath() { return serviceCoursePath(); }, get servicePartFinished() { return servicePartFinished(); },
    get practiceVisibility() { return practiceVisibility(); }, get staff() { return staff(); }, get ceremonyDone() { return ceremonyDone(); }, get accounts() { return accounts(); },
    get devices() { return devices(); } });
  builtByRuntime.set(runtime, built);
  return runtime;
}

export type HttpRuntime = Omit<ReturnType<typeof composeRuntime>, "translation"> & { translation?: ReturnType<typeof createTranslationService> };
export function createRuntimeScope(env: () => Readonly<Record<string, string | undefined>> = () => process.env) {
  // No environment reads, pool construction or I/O until the scoped call.
  return async function withRuntime<T>(action: (runtime: HttpRuntime) => Promise<T>): Promise<T> {
    const log = createLogger().request();
    let pool: Pool | undefined;
    try {
      const config = loadRuntimeConfig(env());
      if (typeof globalThis.WebSocket !== "function") throw new RuntimeUnavailable();
      pool = new Pool({ connectionString: config.databaseUrl, max: 4, connectionTimeoutMillis: 5000, idleTimeoutMillis: 1000,
        statement_timeout: 10000, query_timeout: 12000 });
      pool.on("error", (error: unknown) => recordFailure(error, "runtime/pool-error"));
      const db = drizzle(pool, { schema, logger: false });
      // Before ANY auth/global-cache use, reject elevated login/owner/member
      // identities with the same live-role check used by capability services.
      await withTenantTransaction(db, { tenantId: "crc" }, async () => undefined);
      const runtime = composeRuntime(config, db, globalThis.fetch);
      await runtime.resolveHost({ url: config.origin, headers: new Headers() }, "configured");
      return await action(runtime);
    } catch (error) {
      // A denial is rethrown as a fresh AccessDenied carrying only a closed validated status. Anything else is an
      // unexpected failure: written once through the redacting failure log (logging/redact.ts decides every field),
      // then rethrown as the same fixed RuntimeUnavailable, with the original kept as its non-enumerable cause.
      // The client still receives only the fixed 503 (errorResponse reads no message, name, stack or cause).
      let denialStatus: unknown;
      try { if (error instanceof AccessDenied) denialStatus = error.status; } catch { /* Untrusted diagnostic accessor. */ }
      if (denialStatus === 401 || denialStatus === 403 || denialStatus === 404) {
        log.emit("request.complete", denialStatus);
        throw new AccessDenied(denialStatus);
      }
      recordFailure(error, "runtime/scope", 503);
      throw causedBy(new RuntimeUnavailable(), error);
    } finally { if (pool) await pool.end().catch(error => recordFailure(error, "runtime/pool-close")); }
  };
}
