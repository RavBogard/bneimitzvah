import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { promisify } from "node:util";
import { extname, join } from "node:path";
import { FONT_ASSETS, brandImageProblem, matchesAssetPin, reviewedFontAsset } from "./font-assets.mjs";
import { privateBenchmarkProblem } from "./private-benchmark-policy.mjs";
import { HUMAN_TRACKS_FILE, humanTracksProblem } from "./human-track-policy.mjs";
import { SHERMET_LIBRARY_FILE, shermetMetadataProblem } from "./shermet-metadata-policy.mjs";

const run = promisify(execFile);
const DATA = new Set([".json", ".csv", ".tsv", ".txt", ".jsonl", ".ndjson"]);
// The Learn to lein course content: reviewed text and engine word ranges only. Fields derived from the
// private PocketTorah index (alignment scores, recording keys, index word counts) never enter it.
const COURSE_DATA = "src/lib/learn/lessons.json";
// This one reviewed set of original outlines, titles and citation metadata. Changing the prose requires a new review.
const WEEKLY_DRAFTS = "src/server/guide-admin/weekly-drafts.json";
const WEEKLY_DIGEST = "4e0fcd5207ae4aafabc46b3380a4a3fa7d018a9ab66a0cc34c1b45dd5f8b0181";
// The fuller weekly guides, one reviewed file per portion, each pinned the same way; a file not listed here is outside the allow-list.
const WEEKLY_GUIDE_DIR = "src/server/guide-admin/weekly/";
const WEEKLY_GUIDE_DIGESTS = new Map([
  ["achrei-mot", "a53df02204d96942ddb4f2f717eb9b199cfbcc26f23e29852fe10fcd4efbb37e"],
  ["achrei-mot-kedoshim", "3a84b1ed8546f6766291ef20d15bb62f0cba5bfd7e9007e79702cb4682784775"],
  ["balak", "0fc4c7fd9b7f9cb872fea12d1ff17e135d94748fcada867d734f37199575d435"],
  ["bamidbar", "3efe283b3f65a6111ebbf08886014ed526fd4a14fe2429909a9746ac6a4830f6"],
  ["bechukotai", "bf902e39b853bf7f49a0f75dc4fccee201d8c63f5234e87f4bded49f02eb4f4f"],
  ["behaalotcha", "4d71d5818ebaeda70c01769a75cf541715175d2b93f9f6de82de08c73ccf33d2"],
  ["behar", "6db0069784e687a0e6c1edfb060d070cc69852345a4ed7a055fe15ccd8457f6b"],
  ["behar-bechukotai", "8cbeacc9185f4da0309802faa9200b9df42b99dd7768f3ddbac6d063eac26057"],
  ["bereshit", "7986254a341b76788d89cb7392956d60f20dbeede90c7e0f67fac7887da880cb"],
  ["beshalach", "3e19284ce3de1d4deca63f1ae3858a4a6fd127cc4f7e28741688392e14878161"],
  ["bo", "185d39b7a043b431c93f449bdd6004ad34ab03e2358802b5e4edd330a9c94f40"],
  ["chayei-sara", "92d0cfe80f6f9978042ad264e77e457d746388c119a3f7204557abeab5d2342d"],
  ["chukat", "1f87b14333967255ed9e70315d500d713de6d872e9c2b4e3fc952d3573f863fc"],
  ["chukat-balak", "1857f539b230a5a1be547c221428ac248eca3fb0ee78266e1714ea45701736a5"],
  ["devarim", "6c734cad09538352443c9c6627856a25b4e5551e41c651028e62ad66823a85b6"],
  ["eikev", "5a08e5ef2b6b726fc86656b9c81d4fd954dccb82ab129ba4a26672b94c7f5c57"],
  ["emor", "4f5c0d5d084ea6ef764151bf26ac48df46c4c2657ba94652b1869dcb71849a9a"],
  ["haazinu", "163538d3dfe2e14b6da23b217dde58530f470bb17debb3e977cb8f7535488392"],
  ["kedoshim", "af94ca880dffdfd210d57661d3a64a487aa5219fd1debf49c63f5a8bcf7143b0"],
  ["ki-tavo", "87a99420e57d9310c4a567c89c419e42b830548fe1af3f1b25f1b9c872b15897"],
  ["ki-teitzei", "f9a471205de01d01cc3d0a7e27cdef9e1eb312210757d8a7e6e17a6d81620770"],
  ["ki-tisa", "e369ba562dabf156958e38d528de26ae8936005a8d3a38e7fa95f838f914ab87"],
  ["korach", "e672b41b5c2ba8231838024efc6d283570ea54346ca14948b113f0d5e1b7ba49"],
  ["lech-lecha", "bff15d8a03728cd9f82623f04421d86b5655a0296844aed8224f71e26235b23a"],
  ["masei", "ac7609969e0bb3cf2de8cc7bd8797471648494e4e7d4e3f6d6c78b3f768adb2b"],
  ["matot", "434995fbab7384b358a882970a3adcf9e227f33005d2dbe791074f1e325f43b1"],
  ["matot-masei", "2225398dc7b77a047dc42c48edec0806ddd366811c8f0ff8c53a2b3524c2b098"],
  ["metzora", "ce2d576c5457bf2a05315fada12d488e820867ba2e61c41f3f7c2bec21782c78"],
  ["miketz", "679128d3d29505b8895d231c2a8649b4af874012988c795e42a7ac4cc374a926"],
  ["mishpatim", "aecf5c2e6797643d33de162d8d9e2eee11f902594c44daf3195eadc8010e0af2"],
  ["nasso", "fc88622cbc44441323f4419eaa4a77714390f2305da07a7f08ded65cd41b01e6"],
  ["nitzavim", "05c45568c9f1460072a46e5739e1922532404d2bc5fce90ae8784adb164bce4e"],
  ["nitzavim-vayeilech", "f292e3c2f032a4c77ddfd6907913abc9a03d0160cc98f5d3c67aa0200babf4e0"],
  ["noach", "9d03739fd7a7dc68021c38b7fe3c518828cae0465f0289292eea6ee2a401dee4"],
  ["pekudei", "ef5530d8ce05109f6095405b923b46f94ddc67371af889a1107ce0f4da18559b"],
  ["pinchas", "074c726a2a35c17353963da1eeb7a55305f7fe3f8233a86006c400b7defdbe77"],
  ["reeh", "aec66870861978acd0089a85cee44f3c529ef5b08ea4fed1596ebeddb02499d7"],
  ["shemot", "458e0dc46a083c0f802446540f1c472146d3bb3599110870fb1613dcf26453e7"],
  ["shlach", "3a2d91fb25c30798b5284871a3f1af0bc2448927f4b920b1e3765d7b728aef8e"],
  ["shmini", "5a6d32b11c4a8d86ab9a9894e68dcbec67580000564bfcf0530556704868483c"],
  ["shoftim", "58120cb3e145df907bbd9410d746526145cc87d12645226691896470bf00a64c"],
  ["tazria", "f37eb2efa4f57a55c4041237e1179e3152f756cd215824f4b104edbdab562071"],
  ["tazria-metzora", "851bfc66f30d56c7d21f410de8eb75d52e5df0dd2c8ed4c062ea18eca8d3e83a"],
  ["terumah", "2fb7787cae26dc8c710455a2d17d23856ab3eb80daf801c077c9f6b5c39259e3"],
  ["tetzaveh", "598501cb4ba978073988cb2c56a5f2e6ccce0397156baf0ad904230266c800e0"],
  ["toldot", "08b04302981764091ffbb76ea47293dadcf3016bec9ddf4f6a64243e811c2d46"],
  ["tzav", "348baf12e3dd6b684c29ba63bc4660f52b2f2148835079fbcc0ccb058796d20c"],
  ["vaera", "589a18e9b406abaf27084ebb58d19a7a43e0dccf3826212f19ea82fa5bea9111"],
  ["vaetchanan", "0df5dd54b37c06ddff65dfd75c98f31c0c9d93115e6ea0d1b044dcda9495b9c6"],
  ["vayakhel", "bac2e8988c439b9859fe4dddc2bf98eaf51099d5d4e0596d3ac269674de9456f"],
  ["vayakhel-pekudei", "f462c1c72a48cbef25676763b48bbda108cd9390be36b621e5dd54b39d0f21a9"],
  ["vayechi", "4f676cd93c9a2b953f1b80dcd154efd2e1b03221d38e716e76ea1403962c841a"],
  ["vayeilech", "db179e514cd1d3c0f183106faea0fac9bf8bb5463d5ee1f8707ee4a82096c5f2"],
  ["vayera", "2c8f1ef009977bb3107dc92b86849f031896de658fe61f7b97574ff72f8e5d0f"],
  ["vayeshev", "ffc6841695c8a7c372b19bbf35f13b33fa1d9c65a18cf10e57a3ec05c25bbfcb"],
  ["vayetzei", "0115f1326c8ab640d85845106d80b01ce0799b4b4aa15c601114dc6af3d1ec4f"],
  ["vayigash", "191fdcf54f5474f827881664c5e9820823fd62440deea8c2b995ea3331e27c09"],
  ["vayikra", "50311636db65c380bda5083d4353688b3baf308187075a1ea7a1ed05e444653f"],
  ["vayishlach", "38dde41dcb1a7b6e1e7d143cf2a030be28839f469e3412343d0ace460d4c63a3"],
  ["yitro", "13684ed2a1de9bcba6945194f12fb48ec55fac7899fc8c52450705ca889b0f6a"],
]);
const WEEKLY_GUIDE_FILES = new Set([...WEEKLY_GUIDE_DIGESTS.keys()].map(slug => `${WEEKLY_GUIDE_DIR}${slug}.json`));
const reviewedDigest = text => createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex");
const COURSE_PRIVATE_FIELDS = /"(?:alignScore|recording|indexWords)"\s*:|[A-Za-z]:[\\/]+private[\\/]/i;
// The service course (release 2.0): structure and the congregation's approved teaching only. course.json may hold Hebrew
// nowhere but its alphabet table (single letters and vowel marks); a congregation file holds no Hebrew at all. Both are
// refused if they carry any, escaped or not, so prayer text, licensed or public, cannot enter the repo through them.
const SERVICE_COURSE_FILE = "src/lib/service-course/course.json";
const SERVICE_COURSE_TENANT = /^src\/lib\/service-course\/tenants\/[a-z][a-z0-9-]{1,30}\.json$/;
function serviceCourseProblem(file, text) {
  let value;
  try { value = JSON.parse(text); } catch { return "service course data is not valid JSON"; }
  // Parsed and raw both: an escaped Hebrew letter is Hebrew once decoded, and a shadowed duplicate key would hide it from the parse.
  // The alphabet table is the one exemption, so the raw Hebrew count must equal the table's own.
  const hebrew = string => (string.match(/[\u0590-\u05FF]/g) ?? []).length;
  if (/\u05[0-9a-f]{2}/i.test(text)) return "escaped Hebrew in service course data";
  if (file === SERVICE_COURSE_FILE) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "service course data is not an object";
    const { alphabet, ...rest } = value;
    return hebrew(JSON.stringify(rest)) || hebrew(text) !== hebrew(JSON.stringify(alphabet ?? null)) ? "Hebrew outside the service course alphabet table" : undefined;
  }
  return hebrew(JSON.stringify(value)) || hebrew(text) ? "Hebrew in a service course congregation file" : undefined;
}
// The siddur's builds never enter this repo (2.0 SC2): not the licensed app surface (`dist-app/`, the Beit Mitzvah book among it), and
// not a public feed either. The service course reads the pinned public build from the database; a feed file here, by name, by
// directory or by its shape inside an otherwise allowed data file, is refused.
const SIDDUR_BUILD_PATH = /(?:^|\/)(?:dist-app|\.course-text)(?:\/|$)|(?:^|\/)[^/]*-feed\.json$|(?:^|\/)feeds\.json$|(?:^|\/)shirei-[^/]*\.pdf$/i;
const SIDDUR_FEED_SHAPE = /"pageIndex"\s*:/;
const SIDDUR_FEED_FIELDS = /"(?:units|printing|blockGranularity|sections)"\s*:/g;
const LICENSED_LANE = /"lane"\s*:\s*"licensed"|-LICENSED"|"laneWhy"\s*:/;
function siddurFeedProblem(text) {
  if (LICENSED_LANE.test(text)) return "licensed siddur lane marker";
  if (SIDDUR_FEED_SHAPE.test(text) && new Set([...text.matchAll(SIDDUR_FEED_FIELDS)].map(match => match[0].replace(/\s/g, ""))).size >= 2) return "siddur feed content";
}
const CONFIGS = new Set(["package.json", "package-lock.json", "tsconfig.json", ".impeccable/config.json", ".impeccable/design.json", COURSE_DATA, WEEKLY_DRAFTS, ...WEEKLY_GUIDE_FILES]);
const DRIZZLE_METADATA = /^src\/server\/db\/migrations\/meta\/(?:_journal|[0-9]{4}_snapshot)\.json$/;
function reviewedCrons(text) {
  try {
    if (Buffer.byteLength(text) > 2048) return false;
    const value = JSON.parse(text), keys = text.match(/"(?:[^"\\]|\\.)*"\s*:/g) ?? [];
    // Exactly these reviewed jobs, in order; the key count also refuses hidden duplicate JSON members.
    const reviewed = [["/api/internal/service-ecosystem/drain", "17 10 * * *"], ["/api/internal/notifications/run", "5 14 * * *"],
      ["/api/internal/practice-calendar/sweep", "43 11 * * *"]];
    if (!value || Array.isArray(value) || Object.keys(value).length !== 1 || !Array.isArray(value.crons) || value.crons.length !== reviewed.length || keys.length !== 1 + 2 * reviewed.length) return false;
    return value.crons.every((cron, i) => cron && !Array.isArray(cron) && Object.keys(cron).length === 2 && cron.path === reviewed[i][0] && cron.schedule === reviewed[i][1]);
  } catch { return false; }
}
const MEDIA = /\.(?:mp3|wav|webm|m4a|ogg|flac|aac|mp4|mov|aiff|aif|opus|ckpt|pt|pth|safetensors|onnx|h5|bin)$/i;
const KEYS = /(?:\.(?:pem|key|p12|pfx|jks|keystore)$|(?:^|\/)(?:id_rsa|id_ed25519|credentials(?:\.json)?|service-account[^/]*\.json)$)/i;
const REMOTE_ATTACHMENTS = /(?:^|\/)\.codex-remote-attachments(?:\/|$)/i;
const LOCAL_DATA = /(?:^|\/)\.local-data(?:\/|$)/i;
const FONT_FILE = /\.(?:ttf|otf|woff2?|ttc|otc|eot)$/i;
const ATTACHMENT_REASON = "private remote attachment directory";
const LOCAL_DATA_REASON = "private local data directory";
const CREDENTIALS = [
  /\bvercel_blob_rw_[A-Za-z0-9_-]+/,
  /\bGOCSPX-[A-Za-z0-9_-]+/,
  /\bre_[A-Za-z0-9]{16,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/,
  /\bsk-ant-[A-Za-z0-9_-]+/,
  /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{16,}/,
  /\bAKIA[A-Z0-9]{16}\b/,
  /\bpostgres(?:ql)?:\/\/[^\s:/]+:[^\s@]+@/i,
  /\b(?:BETTER_AUTH_SECRET|GOOGLE_CLIENT_SECRET|RESEND_API_KEY|BLOB_READ_WRITE_TOKEN|CHANT_BLOB_TOKEN|DATABASE_URL)[ \t]*[=:][ \t]*["']?(?!["' \t]*(?:$|[,;}]))[^\s"',;}]{8,}/im,
];
const LICENSE_MARKERS = /\b(?:JPS|Koren|Jewish Publication Society|THE JPS TANAKH|Gender-Sensitive Edition)\b/i;

export async function repositoryGit(args, options) {
  try {
    return await run("git", args, options);
  } catch {
    // execFile errors may retain stdout, stderr and arguments containing secrets.
    // A fresh fixed error must be the only object crossing this boundary.
    throw new Error(`Repository policy: git ${args[0]} failed; output withheld`);
  }
}

export async function repositoryRead(file, encoding) {
  try { return await readFile(file, encoding); }
  catch { throw new Error("Repository policy: file read failed; details withheld"); }
}

function syntheticEmail(address) {
  const domain = address.toLowerCase().split("@")[1];
  return domain === "example.test" || domain === "example.com";
}

function privateDirectoryReason(file) {
  if (REMOTE_ATTACHMENTS.test(file)) return ATTACHMENT_REASON;
  if (LOCAL_DATA.test(file)) return LOCAL_DATA_REASON;
}

export function entryProblems(path, content = "") {
  const file = path.replaceAll("\\", "/");
  // Path alone is sufficient. Do not inspect or echo private local directories,
  // including otherwise allowed source extensions or empty/binary files.
  const privateDirectory = privateDirectoryReason(file);
  if (privateDirectory) return [privateDirectory];
  const problems = [];
  const text = String(content);
  const data = DATA.has(extname(file).toLowerCase());
  const migrationMetadata = DRIZZLE_METADATA.test(file);
  if (MEDIA.test(file)) problems.push("audio, video, or model artifact");
  if (SIDDUR_BUILD_PATH.test(file)) problems.push("siddur build artifact");
  if (data) { const problem = siddurFeedProblem(text); if (problem) problems.push(problem); }
  if (FONT_FILE.test(file)) problems.push(reviewedFontAsset(path)?.kind === "font" ? "font asset requires exact byte verification" : "unlisted font asset");
  if (KEYS.test(file) || /\.local\.json$/i.test(file)) problems.push("credential/config file");
  if (/(?:^|\/)\.env[^/]*$/i.test(file) && file !== ".env.example") problems.push("environment file");
  if (file === ".env.example" && text.split(/\r?\n/).some(line => !/^\s*(?:#|$)/.test(line) && !/^[A-Z][A-Z0-9_]*=\s*$/.test(line))) problems.push("environment example must contain names only");
  if (data && !CONFIGS.has(file) && file !== "vercel.json" && file !== SHERMET_LIBRARY_FILE && file !== HUMAN_TRACKS_FILE && !migrationMetadata && file !== SERVICE_COURSE_FILE && !SERVICE_COURSE_TENANT.test(file) && !/^(?:trope\/|tests\/fixtures\/(?:trope|portal)\/)/.test(file) && !/(?:^|\/)(?:LICENSE|OFL|PROVENANCE)(?:\.txt)?$/i.test(file)) problems.push("data file outside reviewed allow-list");
  if (file === HUMAN_TRACKS_FILE) { const problem = humanTracksProblem(text); if (problem) problems.push(problem); }
  if (file === SHERMET_LIBRARY_FILE) { const problem = shermetMetadataProblem(text); if (problem) problems.push(problem); }
  if (data && (file === SERVICE_COURSE_FILE || SERVICE_COURSE_TENANT.test(file))) { const problem = serviceCourseProblem(file, text); if (problem) problems.push(problem); }
  if (file === COURSE_DATA && COURSE_PRIVATE_FIELDS.test(text)) problems.push("private index field in course data");
  if (file === WEEKLY_DRAFTS && reviewedDigest(text) !== WEEKLY_DIGEST) problems.push("weekly drafts differ from reviewed content");
  if (WEEKLY_GUIDE_FILES.has(file) && reviewedDigest(text) !== WEEKLY_GUIDE_DIGESTS.get(file.slice(WEEKLY_GUIDE_DIR.length, -".json".length))) problems.push("weekly guide differs from reviewed content");
  if (file === "vercel.json" && !reviewedCrons(text)) problems.push("deployment config must contain only the reviewed daily jobs");
  if (migrationMetadata) {
    try {
      const metadata = JSON.parse(text);
      const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
      const validType = file.endsWith("/_journal.json")
        ? Array.isArray(metadata.entries)
        : typeof metadata.id === "string" && typeof metadata.prevId === "string" && record(metadata.tables);
      if (metadata.dialect !== "postgresql" || metadata.version !== "7" || !validType) throw new Error();
    } catch { problems.push("invalid Drizzle migration metadata shape"); }
  }
  if (CREDENTIALS.some(pattern => pattern.test(text))) problems.push("credential pattern");
  // Markdown backticks delimit code; they must not become a fabricated local
  // part for standalone decorators such as `@spaces.GPU`.
  for (const match of text.matchAll(/[A-Z0-9.!#$%&'*+\/=?^_{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}/gi)) {
    const email = match[0].toLowerCase().replace(/^`+/, "");
    // Existing planning contact is permitted only in prose, never fixture/data files.
    const documentedContact = ["daniel", "centralreform.org"].join("@");
    if (!syntheticEmail(email) && !(file.endsWith(".md") && (email === documentedContact || /^[a-z0-9+_-]+@users\.noreply\.github\.com$/.test(email)))) {
      problems.push("non-synthetic email address");
      break;
    }
  }
  if (data && LICENSE_MARKERS.test(text)) problems.push("licensed-text publisher/version marker; manual licence review required");
  const privateBenchmark = privateBenchmarkProblem(text, data);
  if (privateBenchmark) problems.push(privateBenchmark);
  if (text.includes("\u0000")) problems.push("unreviewed binary content");
  return problems;
}

async function fontWorktreeState(root, file) {
  const parts = file.split("/");
  for (let index = 0; index < parts.length; index++) {
    let stat;
    try { stat = await lstat(join(root, ...parts.slice(0, index + 1))); }
    catch (error) { if (error.code === "ENOENT") return { exists: false }; throw new Error("Repository policy: file inspection failed; details withheld"); }
    if (stat.isSymbolicLink() || (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory())) return { exists: true, regular: false };
    if (index === parts.length - 1) return { exists: true, regular: true, size: stat.size };
  }
}

function missingFontPair(present, findings, suffix = "") {
  for (const family of new Set(FONT_ASSETS.map(asset => asset.family))) {
    const members = FONT_ASSETS.filter(asset => asset.family === family);
    if (!members.some(asset => present.has(asset.path))) continue;
    for (const asset of members) if (!present.has(asset.path)) findings.push(`${asset.path}${suffix}: required paired ${assetNoun(asset)} missing`);
  }
}

// Wording only: the brand family's findings say "brand asset"; every check is the font path's, unchanged.
const assetNoun = asset => asset.family === "brand-mural" ? "brand asset" : "font asset";

function inspectFontBytes(asset, content, findings, suffix = "") {
  const verified = matchesAssetPin(content, asset);
  if (!verified) findings.push(`${asset.path}${suffix}: reviewed ${assetNoun(asset)} integrity mismatch`);
  // The narrow binary exception applies only to the pinned font or image. Its notice
  // still receives every ordinary privacy/credential/publisher/binary check.
  if (asset.kind === "license" || !verified) for (const reason of entryProblems(asset.path, content.toString("utf8"))) findings.push(`${asset.path}${suffix}: ${reason}`);
  if (asset.kind === "image") { const problem = brandImageProblem(asset.path, content); if (problem) findings.push(`${asset.path}${suffix}: ${problem}`); }
}

// Include untracked publish candidates and the index, not only committed files.
// Ignored local .env/cache/build files stay local; a force-staged one is still checked.
// Index and worktree are both inspected to prevent a safe edit hiding a staged secret.
export async function inspectRepository(root, env) {
  const options = { cwd: root, env, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 };
  const git = (...args) => repositoryGit(args, options);
  const [{ stdout: indexed }, { stdout: candidates }] = await Promise.all([
    git("ls-files", "--stage", "-z"),
    git("ls-files", "--cached", "--others", "--exclude-standard", "-z"),
  ]);
  const paths = [...new Set(candidates.split("\0").filter(Boolean))];
  if (!paths.length) throw new Error("Repository policy has no files to inspect");
  const findings = [], worktreeFonts = new Set(), indexedFonts = new Set();
  for (const file of paths) {
    const privateDirectory = privateDirectoryReason(file.replaceAll("\\", "/"));
    if (privateDirectory) {
      findings.push(`${privateDirectory}: prohibited publish candidate`);
      continue;
    }
    const asset = reviewedFontAsset(file);
    if (asset) {
      const state = await fontWorktreeState(root, file);
      if (!state.exists) continue;
      worktreeFonts.add(file);
      if (!state.regular) { findings.push(`${file}: symlink or non-file requires review`); continue; }
      if ((asset.kind === "font" || asset.kind === "image") && state.size !== asset.size) { findings.push(`${file}: reviewed ${assetNoun(asset)} integrity mismatch`); continue; }
      inspectFontBytes(asset, await repositoryRead(join(root, file)), findings);
      continue;
    }
    let stat;
    try { stat = await lstat(join(root, file)); }
    catch (error) { if (error.code === "ENOENT") continue; throw new Error("Repository policy: file inspection failed; details withheld"); }
    if (stat.isSymbolicLink() || !stat.isFile()) {
      findings.push(`${file}: symlink or non-file requires review`);
      continue;
    }
    const pathProblems = entryProblems(file);
    if (MEDIA.test(file) || KEYS.test(file) || FONT_FILE.test(file)) {
      for (const reason of pathProblems) findings.push(`${file}: ${reason}`);
      continue;
    }
    const content = await repositoryRead(join(root, file), "utf8");
    for (const reason of entryProblems(file, content)) findings.push(`${file}: ${reason}`);
  }
  for (const record of indexed.split("\0").filter(Boolean)) {
    // Only the first tab separates index metadata from the pathname. Tabs in
    // the pathname itself must remain intact for the private-directory gate.
    const separator = record.indexOf("\t");
    if (separator < 0) throw new Error("Repository policy: invalid index record; details withheld");
    const meta = record.slice(0, separator), file = record.slice(separator + 1);
    const privateDirectory = privateDirectoryReason(file.replaceAll("\\", "/"));
    if (privateDirectory) {
      findings.push(`${privateDirectory} (index): prohibited publish candidate`);
      continue;
    }
    const [mode, hash] = meta.split(" ");
    const asset = reviewedFontAsset(file);
    if (asset) indexedFonts.add(file);
    if (mode !== "100644" && mode !== "100755") {
      findings.push(`${file} (index): symlink or non-file requires review`);
      continue;
    }
    if (asset) {
      const { stdout: content } = await repositoryGit(["cat-file", "blob", hash], { ...options, encoding: null });
      inspectFontBytes(asset, content, findings, " (index)");
      continue;
    }
    if (MEDIA.test(file) || KEYS.test(file) || FONT_FILE.test(file)) {
      for (const reason of entryProblems(file)) findings.push(`${file} (index): ${reason}`);
      continue;
    }
    const { stdout: content } = await git("cat-file", "blob", hash);
    for (const reason of entryProblems(file, content)) findings.push(`${file} (index): ${reason}`);
  }
  missingFontPair(worktreeFonts, findings);
  missingFontPair(indexedFonts, findings, " (index)");
  return { count: paths.length, findings: [...new Set(findings)] };
}
