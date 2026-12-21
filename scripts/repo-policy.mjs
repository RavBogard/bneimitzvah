import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { promisify } from "node:util";
import { extname, join } from "node:path";
import { FONT_ASSETS, brandImageProblem, matchesAssetPin, reviewedFontAsset } from "./font-assets.mjs";
import { privateBenchmarkProblem } from "./private-benchmark-policy.mjs";
import { HUMAN_TRACKS_FILE, humanTracksProblem } from "./human-track-policy.mjs";
import { SHERMET_HOLIDAY_FILE, SHERMET_LIBRARY_FILE, shermetHolidayProblem, shermetMetadataProblem } from "./shermet-metadata-policy.mjs";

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
  ["achrei-mot", "5095552a11fb12c5b6349c049e9c9dbdcef0b6db5cc0872c46e091707e07beee"],
  ["achrei-mot-kedoshim", "f7f9b0af208a4b986f177615bccbbb7ab5539e1e92420a7a0b0e81e325ec05ca"],
  ["balak", "4f2c38c404c5c193ee485091614dda8e8bee905b2948570528f380e8e3ec33b9"],
  ["bamidbar", "273345d4371355a88b942a51120c54ab635d47682cf5b404b74d5b607a5e60c6"],
  ["bechukotai", "a73c567d233f163229135630d6bec53aa98ce4810619e425f49f4dbf33980810"],
  ["behaalotcha", "40ad4ffb6ea7158ca91f75091bf9f734830f7dba13d49ce02f585e83176f1192"],
  ["behar", "be193eb0df13085df8c432e79ae7bc0e3571d52fcdd59c619d85280fcf3f60b6"],
  ["behar-bechukotai", "81b02e97e3f7f4e34ebe98449742afbd1d0afab4149f9bad305dff2d126b2052"],
  ["bereshit", "9e3d395b0aba1c9e96b951f6f451b689a513687444c5a64c4466f8be015eac25"],
  ["beshalach", "bd658f492e87435fea140a679f6b67482193fcaf362f0797e1a0582a52118b4b"],
  ["bo", "a7b847232be6f191ae38b4dd61b5d26c46dc18fe07b95c391fb61f34d224397c"],
  ["chayei-sara", "8876b282227073147e9b81870a4f917c28efc769fb8de89a61e354cd097e35d1"],
  ["chukat", "5063e80a7ec67bab1c8be7ce28111d6989940c9744f6bfd5e2c6a8dc2b98ab54"],
  ["chukat-balak", "64adfcd352e59697eb1f497cb2e742befd8f3660b071d07143b95b8b6e0351c0"],
  ["devarim", "76a76d921593c2ace9e146d9f1392d2d2236f55a162044941fe101bb85a83be4"],
  ["eikev", "486fa3e757cb50d8ab5c73238125f2abc787b9e4e83e71530aaad7165451c642"],
  ["emor", "5311372c50c87b7fc3f06f3dce7f8ecca49f10a8ae086d858fca9f2a0ce2fa22"],
  ["haazinu", "afd1fda7a98859f1e8a6fd8451480299e8aa5dfcf295b231da67ee063e59bb9e"],
  ["kedoshim", "acbafeaa8beb97f810c63f815e77a1bcc13ecb140870e338d22c5b18cf60504e"],
  ["ki-tavo", "f04ee7578a6c6eac12b6cd670d34ba81a5a668404553415960f67533303b9780"],
  ["ki-teitzei", "66dfebd617f959e7f19f79f3f41816002d46cc15b3acfd8f2d4ed64cd16139b7"],
  ["ki-tisa", "eca63b9a737cec539fc994907ed022414ee7a4ec0d6450478f74fe332b629441"],
  ["korach", "7ed28ddec4fed79391540974578bea2fcf0020275f8767e47cdc505cfd06e47c"],
  ["lech-lecha", "013da057c9afde1f311805e64f0dd28874f647fafd8ae8d0e9971e3fc178e1ee"],
  ["masei", "521be89418383f23c38e21cecc6cefc693126fbdcc75d8292565804e345f5046"],
  ["matot", "4171c2fa0fc54d67de3cc2acde0f8a620d49f0fb06beeecdf33e6b89e0056595"],
  ["matot-masei", "fec6b6931d7881770bbb598c3d64d3e93cceb4ee625c7f90daf74807a699c41a"],
  ["metzora", "824fdf16009a1f870b899c1ab317a05a2578083368288b7d1acbb2a49742b645"],
  ["miketz", "96d335ce6d31ebb1d4703718a1c96df91aadbf9c0ac276b042eb27910c1f8856"],
  ["mishpatim", "ec1388c34b386ab7a07a30569df41bf71a08b8c164f25d0d13e552e38973c75e"],
  ["nasso", "2cd1763cabf15d1933f50e511eaf60f31c25be5afcd3af810f85ade91c9a820a"],
  ["nitzavim", "ddb98e741e5dafcdb0d7cfb99e9d4fb4e3c98e90883af692ab475cb3692c69b8"],
  ["nitzavim-vayeilech", "04b0705784bab71b479e9f8bb6a02286086421618fca7d3b21db7b3ad4717c35"],
  ["noach", "5b2c3cc5b07c9c86985db369191946952cb1b6774271dffbaf696c7e25e490dc"],
  ["pekudei", "e273a3e6116c9a39ec6bdae9444ac30c1c1e7f677c943a84ce532f4ddb2f8dcf"],
  ["pinchas", "81bc2cdcfb511df9bbe1f2bb08db9c8e168c616b626678cd229b27f11c17520a"],
  ["reeh", "48f0acb82bd3d1de9fbc48cb8d7b9ad7624840a13b33b9a179589e978726fce2"],
  ["shemot", "8e908c183df4e7a4bb7426c4cbc9d4206d54b0f21cd2ed29a2c8da700b5b8bb6"],
  ["shlach", "d2e77354fadc4bf99e32d6e89cea9443e94cd553b6bcec1db47f59488d402064"],
  ["shmini", "b3ca08f76230609f8789bfaad89b1b33b9fcafe4837047520117512288a12098"],
  ["shoftim", "ff5f1c9ec076ea208247b2debf1c5ae04fd0e484dec0c9922d6b375a5efd075c"],
  ["tazria", "d7f350660f797d3e0510548b7ac30d005deea3a3bfd471a1513f84c4910231c6"],
  ["tazria-metzora", "109e1eb67f285fdc3573d2403574c13f010460a1d7cae852a478e234b638cbf1"],
  ["terumah", "5ae40bb8e666a3fc1fdd8c054cb4bd60302111d6e6f08ae41e0f150ded81a770"],
  ["tetzaveh", "719f30e4bc09ca0797b8e75028f753d5b19dc477429ad9bc8259b1a1f91999c9"],
  ["toldot", "651d15fd69624107e9c22f157543519f6c1bc503b5b85c9cb4fa97d702e98a91"],
  ["tzav", "07a137e8403ff1ab3de9b27bb6fc2a63343ed58b2efda4509c6ef5163f4ddbfa"],
  ["vaera", "49c1b4c35070e36998f352c606a0c5f9ec61e1371692c7f6abb46b293f341079"],
  ["vaetchanan", "249881425b56b48335a0718b9599970e2aa809c5bfc00c8027fa813bc7f9aeef"],
  ["vayakhel", "8d73b90910cadc35c2533a18b6060cb89e8d72c74ff5600c987d3256b1b20296"],
  ["vayakhel-pekudei", "9164f6ab22b720a689febfb3344c018e8fff02d42ca8bc95c5e8fd9161ffe6ee"],
  ["vayechi", "f3f46f66a03243f8335c7d0e3c4d4206614c18527c285093f7fba6d740ae3cb6"],
  ["vayeilech", "c5f83fd0fee0efc29e75b4a4caa82f35cdee7bee09b1147f3f8ccd2840667514"],
  ["vayera", "2e4937e663f73e2586f45899b8107c564521df9548a8190cddeaff40e55ca19c"],
  ["vayeshev", "43624c12730edf169db7f20cb05197c7d41f2c3b39346abe33ef2ab702ca725e"],
  ["vayetzei", "d486ce7b1fb0ab4a434f3c58ce3ab5ac60b6e37ebbf68a897f9cf969edc93230"],
  ["vayigash", "d6971de8ca8f6a425e4bc9f21e33a2bcf46512c78a42ff10e536e0dda53358ea"],
  ["vayikra", "22620f8426acf5a2fa259f84c51cb1b1bfd7284d9a7f0b749bee5812e2b1189b"],
  ["vayishlach", "be220b3b84faf17ec470212546ce160079bb78097ca9feada6f1723cb65ae924"],
  ["yitro", "a5b1253bfe58fcb836cbfa337d33cde78f3ce3c1d67e613c1a3be2b312813f74"],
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
  if (data && !CONFIGS.has(file) && file !== "vercel.json" && file !== SHERMET_LIBRARY_FILE && file !== SHERMET_HOLIDAY_FILE && file !== HUMAN_TRACKS_FILE && !migrationMetadata && file !== SERVICE_COURSE_FILE && !SERVICE_COURSE_TENANT.test(file) && !/^(?:trope\/|tests\/fixtures\/(?:trope|portal)\/)/.test(file) && !/(?:^|\/)(?:LICENSE|OFL|PROVENANCE)(?:\.txt)?$/i.test(file)) problems.push("data file outside reviewed allow-list");
  if (file === HUMAN_TRACKS_FILE) { const problem = humanTracksProblem(text); if (problem) problems.push(problem); }
  if (file === SHERMET_LIBRARY_FILE) { const problem = shermetMetadataProblem(text); if (problem) problems.push(problem); }
  if (file === SHERMET_HOLIDAY_FILE) { const problem = shermetHolidayProblem(text); if (problem) problems.push(problem); }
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
