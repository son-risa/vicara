// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Decide what may be in the public OSS repo maynae, and stop anything else from getting in.
// 公開の OSS repo maynae に入れてよい物を決め、それ以外が混ざるのを止める。
//
//     node vicara/oss/check_oss.mts OSS_CLONE            # check / 確かめる（赤なら rc 1）
//     node vicara/oss/check_oss.mts OSS_CLONE --write    # copy vicara → OSS working tree for "copied" files, then check (never commits)
//     node vicara/oss/check_oss.mts OSS_CLONE --init     # print a manifest made from the OSS clone's tracked files (all-green start)
//     options: --manifest FILE (default vicara/oss/manifest.json)  --src DIR (vicara root for "copied from"; default this repo)
//              --public FILE (default vicara/oss/public.json)  --words FILE (default ~/.config/vicara/maynae-deny-words.txt)
//              --target OWNER/NAME (read manifest, public and words from the row of .vicara/publish.json; 2026-12-16)
//
// Red when / 赤になるのは:
//   1. the OSS tracks a file not in the manifest, or a manifest path is not tracked / 名簿に無い file が追跡されている・名簿の file が無い
//   2. a "copied from <vicara path>" file differs from its vicara source / 写した file が vicara の元と違う
//   3. a tracked file holds a deny word (case-insensitive; the one exemption is `son-risa/maynae` in README.md and README_ja.md)
//      追跡下の file に出さない語がある（大小を問わない。例外は README.md と README_ja.md の `son-risa/maynae` だけ）
//   4. a tracked .py file exists / 追跡下に .py がある
//   5. a tracked file's path holds a deny word (2026-11-18; before, only contents were scanned) / 追跡下の file の道に出さない語がある
//   6. a gate (plugins/<p>/hooks/<name>.mts), agent (plugins/<p>/agents/<name>.md) or skill (plugins/<p>/skills/<name>/) whose name
//      owner-san has not decided may be public (vicara/oss/public.json; 2026-12-06, after maynae went private again: words alone did
//      not stop a gate that should not be public) /
//      オーナーさんが公開してよいと決めていない名前の門・agent・skill がある（public.json。2026-12-06、maynae を非公開に戻した後に足した。
//      語を探すだけでは、公開すべきでない門を止められなかった）
// The OSS file list comes from `git ls-files` of the clone (not find); contents are read from its working tree as bytes, so
// binaries do not break the scan (they are scanned as latin1 and reported without a line). A hit prints file:line and the
// matched word only, never the line.
// OSS の file の一覧は clone の `git ls-files`。中身は作業木から bytes で読む（binary は latin1 で見て、行は出さない）。
// 当たりは file:行 と当たった語だけを出し、行そのものは出さない。
//
// The deny list holds private names, so it lives here in vicara and is never copied to the OSS.
// 出さない語の一覧には内部の名前が入るので、vicara にだけ置き、OSS には写さない。
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");
export const MANIFEST = join(HERE, "manifest.json");
export const PUBLIC = join(HERE, "public.json");

/** What owner-san decided may be public, by kind and name / 公開してよいと決めた名前（種類ごと） */
export type Public = { gates: Record<string, unknown>; agents: Record<string, unknown>; skills: Record<string, unknown> };
//   Which kind a tracked path is, and its name. Only the top level of hooks/ is a gate (hooks/lib/ is shared code) /
//   追跡下の道の種類と名前。hooks/ の直下だけが門（hooks/lib/ は共通の部品）
const KINDS: [keyof Public, RegExp][] = [
  ["gates", /^plugins\/[^/]+\/hooks\/([^/]+)\.mts$/],
  ["agents", /^plugins\/[^/]+\/agents\/([^/]+)\.md$/],
  ["skills", /^plugins\/[^/]+\/skills\/([^/]+)\//],
];
export function loadPublic(file: string = PUBLIC): Public {
  const j = JSON.parse(readFileSync(file, "utf-8")) as Partial<Public>;
  const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});
  return { gates: obj(j.gates), agents: obj(j.agents), skills: obj(j.skills) };
}

//   The words maynae must not carry are not written here (2026-12-16, team-lead: this file goes into the public vicara, and the list
//   would go public with it; decision 5: word lists live outside the repo). They are read from the file a publish config row names
//   (.vicara/publish.json, `words`), by default ~/.config/vicara/maynae-deny-words.txt, one word per line, matched case-insensitively as
//   substrings. Only the shapes below stay in the code /
//   maynae に出さない語はここに書かない（2026-12-16、team-lead: この file は公開の vicara に入り、一覧も一緒に公開になる。決め 5: 語の一覧は repo の外）。
//   公開の設定の行（.vicara/publish.json の `words`）が名指す file から読む。既定は ~/.config/vicara/maynae-deny-words.txt。1 行 1 語、大小を問わず
//   部分一致。コードに残すのは下の形だけ
export const MAYNAE_DENY_WORDS_FILE = join(homedir(), ".config", "vicara", "maynae-deny-words.txt");
//   Internal number forms like N-111. The product name amate is no longer denied in any spelling (2026-12-08, the owner's decision: it is
//   about to go public and the name is a registered trademark); the internal system's name stays on the list outside the repo.
//   The noun "promise", but not TypeScript's Promise type (`Promise<…>`, `Promise.all`, `new Promise(`) (2026-12-06)
//   N-1xx のような内部の番号。製品名 amate は綴りを問わず止めない（2026-12-08、オーナーさんの決め: 公開の直前で、名前は登録商標）。社内の仕組みの名は repo の外の一覧で止める。
//   (2026-12-06 review: a whole word only, so compromise, promised, PromiseLike and node:fs/promises do not fire; Promise[] does not either) /
//   （2026-12-06 の査読: 語として 1 つのときだけ。compromise・promised・PromiseLike・node:fs/promises・Promise[] には当てない）
//   名詞の promise。TypeScript の Promise の型（`Promise<…>`・`Promise.all`・`new Promise(`）は外す（2026-12-06）
export const DENY_FORMS: RegExp[] = [/\bN-1\d\d\b/i,
  //   A team's internal session name as a word, but not the flags of `git commit -qm` (2026-12-07: it stood in 34 places of maynae) /
  //   社内のセッション名を語として。`git commit -qm` の旗は外す（2026-12-07: maynae に 34 か所あった）
  /(?<![-\w])qm\b/i];
//   Allowed in every file, masked before the deny words are matched (2026-12-08, the owner's decision): a card's number (PRM- and digits)
//   is only a name tag; what it is tied to (the targets, the tests, the card's text) stays here /
//   どの file でも、出さない語を当てる前に伏せる（2026-12-08、オーナーさんの決め）: カードの番号（PRM- と数字）は名札にすぎない。何に結ばれているか
//   （的・試験・カードの本文）はここに残る
export const ALLOWED_FORMS: RegExp[] = [/\bPRM-\d+\b/g];
//   The install pages of the docs site carry the install command too (2026-12-08) / 文書の入れ方の頁も入れる命令を書く（2026-12-08）
//   The site build files name the repository for its links (2026-12-10, the site goes to docs.amate.ai/maynae/) /
//   サイトの build の file も、道のために repo の名前を書く（2026-12-10、docs.amate.ai/maynae/ に載せる）
export const EXEMPT_FILES = ["README.md", "README_ja.md", "site/mkdocs.en.yml", "site/mkdocs.ja.yml", "site/prepare.mjs", "site/en/get-started.md", "site/ja/get-started.md"];
//   Exactly the public repo's own `owner/name` (also `.git`), not `owner/name-x`; made from the row's repo (2026-12-16) /
//   公開先の `owner/name` そのもの（`.git` も）。`owner/name-x` は外さない。行の repo から作る（2026-12-16）
const exemptOf = (repo: string): RegExp | null => (repo ? new RegExp(escapeRe(repo) + "(?![A-Za-z0-9_-])", "gi") : null);

export type Manifest = { files: Record<string, string> };
export type Problem = { kind: string; path: string; line?: number; word?: string; detail?: string };

const COPIED = /^copied from (.+)$/;

/** The variables that tell git which repo to use, as `git rev-parse --local-env-vars` lists them (git 2.x). A pre-push hook in a
 *  linked worktree gets an absolute GIT_DIR, and that wins over -C: reading the config of another root (the plugin's copy)
 *  then read the repo being sent, and the push stopped as "differs from HEAD" (2026-12-19). Known limit: a send that names the git dir
 *  and a work tree without its own .git now looks upward from the work tree, and may stop where it passed before (it stops, it does
 *  not let through) / git に使う repo を教える変数（`git rev-parse --local-env-vars` の一覧）。作業用の木の pre-push は絶対の GIT_DIR を受け、
 *  -C より強い: 別の根（プラグインの写し）の設定を読む git が送る repo を読み、「HEAD と違う」で止めた（2026-12-19）。既知の限界: git の dir と
 *  .git の無い作業木を名指して送ると、作業木から上を探し、前は通った所で止まることがある（止める向きで、通す向きではない） */
export const GIT_PLACE_VARS = ["GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_CONFIG", "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY", "GIT_DIR", "GIT_WORK_TREE", "GIT_IMPLICIT_WORK_TREE", "GIT_INDEX_FILE",
  "GIT_REPLACE_REF_BASE", "GIT_PREFIX", "GIT_SHALLOW_FILE", "GIT_COMMON_DIR"];
/** The two of git's list that are not dropped but fixed: no replace refs and no grafts, so a commit cannot be shown as another one
 *  (the pre-push sets the same, NO_SWAP; review 903df97e H1: dropping them let a replace ref hide a message's words) /
 *  git の一覧のうち外さずに決めた値に置く 2 つ: replace と graft で commit を別の物に見せさせない（pre-push の NO_SWAP と同じ。査読 H1: 外すと
 *  replace で文の語を隠せた） */
export const GIT_NO_SWAP = { GIT_NO_REPLACE_OBJECTS: "1", GIT_GRAFT_FILE: "/dev/null" } as const;
/** This process's environment without GIT_PLACE_VARS and with GIT_NO_SWAP, for the git that reads a publish config (the sent tree's
 *  and the plugin copy's alike). The checks of the sent repo's files and commits (tracked, commitProblems) keep the hook's GIT_DIR,
 *  which a send with --git-dir needs (review df66c2ed I1) / 公開の設定を読む git に渡す環境（送る木の設定も、プラグインの写しの設定も）。
 *  送る repo の file と commit の点検（tracked・commitProblems）は、フックの GIT_DIR を残す（--git-dir で送る形が要る。査読 I1） */
export function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const k of GIT_PLACE_VARS) delete env[k];
  return { ...env, ...GIT_NO_SWAP };
}

function git(cwd: string, args: string[]): Buffer {
  const r = spawnSync("git", ["-C", cwd, ...args], { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed in ${cwd}: ${r.stderr.toString().trim()}`);
  return r.stdout;
}
export function tracked(dir: string): string[] {
  return git(dir, ["ls-files", "-z"]).toString("utf-8").split("\0").filter((p) => p !== "").sort();
}
const isBinary = (b: Buffer): boolean => b.subarray(0, 8000).includes(0);
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Deny hits in one file's bytes: [line (0 for binary), what]. `words` is the list read from outside the repo; `repo` is the public
 *  repo whose own name is allowed in EXEMPT_FILES. A word of the list is named by its number in the list, never itself (review 1b63ae07
 *  F4: the stop message is copied into the transcript); the line and the words are NFKC and lower case first (a full-width word passed).
 *  A shape of DENY_FORMS (a rule number) is named as matched /
 *  1 file の当たり: [行（binary は 0）, 何か]。words は repo の外から読んだ一覧、repo は EXEMPT_FILES で許す公開先の名。一覧の語は一覧の
 *  何番目かで言い、語そのものは出さない（査読 1b63ae07 F4: 止めた文は会話の記録に写る）。行と語は先に NFKC と小文字にそろえる（全角の語が
 *  通った）。DENY_FORMS の形（規則の番号）は当たったまま言う */
export function denyHits(path: string, b: Buffer, words: string[] = [], repo = ""): [number, string][] {
  const out: [number, string][] = [];
  const binary = isBinary(b);
  const text = b.toString(binary ? "latin1" : "utf-8");
  const exempt = EXEMPT_FILES.includes(path) ? exemptOf(repo) : null;
  const nw = words.map((w) => w.normalize("NFKC").toLowerCase());
  const wre = nw.length ? new RegExp(nw.map(escapeRe).join("|"), "g") : null;
  text.split("\n").forEach((raw, i) => {
    const at = binary ? 0 : i + 1;
    const kept = exempt ? raw.replace(exempt, (m) => " ".repeat(m.length)) : raw;
    const line = ALLOWED_FORMS.reduce((s, re) => s.replace(re, (m) => " ".repeat(m.length)), kept);
    if (wre) for (const m of line.normalize("NFKC").toLowerCase().matchAll(wre)) {
      const n = nw.indexOf(m[0]) + 1;
      const said = n > 0 ? `一覧の ${n} 番目の語 / word #${n} of the list` : "一覧の語 / a word of the list";
      out.push([at, said]);
    }
    for (const f of DENY_FORMS) for (const m of line.matchAll(new RegExp(f.source, "gi"))) out.push([at, m[0]]);
  });
  return out;
}

// ---- The public vicara (2026-12-16) / 公開の vicara（2026-12-16） ----
//   The public son-risa/vicara is a copy of this repo, so the words above (ratchet, qm, PRM-, son-risa …) are its own words there and
//   are not applied. No manifest either. What is checked is the owner's list outside the repo (people, customers, shops, the review
//   collection, production values, AMATE's paths), the shapes of secret values and the real home of the machine that sends it.
//   The list is never written in this repo: the repo itself goes public.
//   公開の son-risa/vicara はこの repo の写しなので、上の語（ratchet・qm・PRM-・son-risa など）はそこでは元から使う語で、当てない。名簿も無い。
//   見るのは、repo の外のオーナーの一覧（人・客・店・外部の仕事・本番の値・AMATE の置き場の語）と、秘密の値の形と、送る機械の本物の家の道。
//   一覧はこの repo に書かない（repo そのものが公開になる）。
export const DENY_WORDS_FILE = join(homedir(), ".config", "vicara", "deny-words.txt");
/** The list file to read: VICARA_DENY_WORDS, else ~/.config/vicara/deny-words.txt / 読む一覧の file */
export function denyWordsFile(env: NodeJS.ProcessEnv = process.env): string {
  return env.VICARA_DENY_WORDS || DENY_WORDS_FILE;
}
/** One word per line (blank lines and # lines skipped); null when the file is missing or holds no word (review F4: an empty list
 *  checked nothing and passed) / 1 行 1 語（空と # の行は飛ばす）。file が無い・語が 0 なら null（査読 F4: 空の一覧は何も見ずに通した） */
export function loadDenyWords(file: string = denyWordsFile()): string[] | null {
  if (!existsSync(file)) return null;
  const words = readFileSync(file, "utf-8").split("\n").map((w) => w.trim()).filter((w) => w !== "" && !w.startsWith("#"));
  return words.length ? words : null;
}
//   Shapes of real secret values, with what to call each (the value itself is never shown). Made-up keys in tests are short
//   (`sk-ant-api03-FAKE…` of 18 letters), so the lengths are those of real keys /
//   本物の秘密の値の形と、その呼び名（値そのものは出さない）。試験の作り物の鍵は短い（`sk-ant-api03-FAKE…` は 18 字）ので、長さは本物の鍵に合わせる
export const SECRET_FORMS: [string, RegExp][] = [
  ["AWS の鍵 / AWS key", /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![A-Za-z0-9])/],
  ["GitHub の token / GitHub token", /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})/],
  ["Slack の token / Slack token", /(?<![A-Za-z0-9])xox[abprs]-[0-9A-Za-z-]{20,}/],
  ["Google の鍵 / Google key", /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{35}/],
  ["Anthropic の鍵 / Anthropic key", /(?<![A-Za-z0-9])sk-ant-[a-z0-9]+-[A-Za-z0-9_-]{60,}/],
  ["OpenAI の鍵 / OpenAI key", /(?<![A-Za-z0-9])sk-(?:proj-)?[A-Za-z0-9_-]{40,}/],
  ["秘密鍵 / private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
//   The real home of the machine that sends: $HOME, and /Users/$USER and /home/$USER. Made-up examples (/Users/u/, /home/u/,
//   /Users/yamadataro/) are not stopped; other people's names belong in the list /
//   送る機械の本物の家の道: $HOME と /Users/$USER・/home/$USER。作り物の例（/Users/u/・/home/u/・/Users/yamadataro/）は止めない。ほかの人の名前は一覧へ
export function homeForms(env: NodeJS.ProcessEnv = process.env): RegExp[] {
  const user = (env.USER || "").trim();
  const homes = new Set<string>();
  if (user) { homes.add(`/Users/${user}`); homes.add(`/home/${user}`); }
  const h = (env.HOME || "").replace(/\/+$/u, "");
  if (h.split("/").filter(Boolean).length >= 2) homes.add(h);
  return [...homes].map((p) => new RegExp(escapeRe(p) + "(?![A-Za-z0-9_.-])", "i"));
}

/** Hits for the public vicara in one file's bytes: [line (0 for binary), what]. Never the value: a word of the list is named by its
 *  number in the list (review F5: the list names people and customers, and a stop message is copied into the transcript), a home or
 *  a secret by what it is. The line and the words are both NFKC first (review F6: a full-width word passed) /
 *  公開の vicara の当たり: [行（binary は 0）, 何か]。値は出さない: 一覧の語は一覧の何番目かで（査読 F5: 一覧は人・客の名前で、止めた文は会話の記録に
 *  写る）、家の道と秘密は呼び名で。行と語はどちらも先に NFKC にそろえる（査読 F6: 全角で書いた語が通った） */
export function vicaraHits(b: Buffer, words: string[], homes: RegExp[] = homeForms()): [number, string][] {
  const out: [number, string][] = [];
  const binary = isBinary(b);
  const nw = words.map((w) => w.normalize("NFKC"));
  const wre = nw.length ? new RegExp(nw.map(escapeRe).join("|"), "gi") : null;
  b.toString(binary ? "latin1" : "utf-8").split("\n").forEach((raw, i) => {
    const at = binary ? 0 : i + 1;
    const line = raw.normalize("NFKC");
    if (wre) for (const m of line.matchAll(wre)) {
      const n = nw.findIndex((w) => w.toLowerCase() === m[0].toLowerCase()) + 1;
      out.push([at, n > 0 ? `一覧の ${n} 番目の語 / word #${n} of the list` : "一覧の語 / a word of the list"]);
    }
    //   A \uXXXX escape hides a word from the line as written (a JSON writer puts Japanese as numbers): look at the line with the escapes
    //   decoded too (review F2, 2026-12-20: the tree test that decoded .json left the tree) /
    //   \uXXXX の逃がしは書いたままの行から語を隠す（JSON の書き手は日本語を番号で書く）。逃がしを戻した行でも照らす（査読 F2）
    const esc = /\\u[0-9a-fA-F]{4}/u.test(line) ? line.replace(/\\u([0-9a-fA-F]{4})/gu, (_, h: string) => String.fromCharCode(parseInt(h, 16))).normalize("NFKC") : "";
    if (wre && esc) {
      const seen = new Set([...line.matchAll(wre)].map((m) => m[0].toLowerCase()));
      for (const m of esc.matchAll(wre)) {
        if (seen.has(m[0].toLowerCase())) continue;
        const n = nw.findIndex((w) => w.toLowerCase() === m[0].toLowerCase()) + 1;
        out.push([at, n > 0 ? `一覧の ${n} 番目の語（\\u の逃がしの中） / word #${n} of the list, escaped` : "一覧の語（\\u の逃がしの中） / a word of the list, escaped"]);
      }
    }
    for (const re of homes) if (re.test(line)) out.push([at, "家の道 / home path"]);
    for (const [name, re] of SECRET_FORMS) if (re.test(line)) out.push([at, `秘密の値の形 / secret value: ${name}`]);
  });
  return out;
}

/** The public vicara's tree: words and shapes in each tracked file's path and contents (no manifest) / 公開の vicara の木の検査（名簿なし） */
export function checkVicara(dir: string, words: string[], homes: RegExp[] = homeForms()): Problem[] {
  const probs: Problem[] = [];
  for (const p of tracked(dir)) {
    for (const [, word] of vicaraHits(Buffer.from(p, "utf-8"), words, homes)) probs.push({ kind: "deny word in path", path: p, word });
    let b: Buffer;
    try { b = readFileSync(join(dir, p)); } catch { continue; }
    for (const [line, word] of vicaraHits(b, words, homes)) probs.push({ kind: "deny word", path: p, line, word });
  }
  return probs;
}

export function check(oss: string, man: Manifest, src: string, pub: Public = loadPublic(), words: string[] = [], repo = ""): Problem[] {
  const probs: Problem[] = [];
  const files = tracked(oss);
  const have = new Set(files);
  const named = new Set<string>();
  for (const p of files) for (const [kind, re] of KINDS) {
    const m = re.exec(p);
    if (!m || named.has(`${kind}/${m[1]}`)) continue;
    named.add(`${kind}/${m[1]}`);
    if (!Object.hasOwn(pub[kind], m[1])) probs.push({ kind: "not decided public", path: p, detail: `${kind.slice(0, -1)} ${m[1]}` });
  }
  for (const p of files) if (!(p in man.files)) probs.push({ kind: "not in manifest", path: p });
  for (const p of Object.keys(man.files).sort()) if (!have.has(p)) probs.push({ kind: "missing", path: p });
  for (const [p, how] of Object.entries(man.files)) {
    if (how === "own") continue;
    const m = COPIED.exec(how);
    if (!m) { probs.push({ kind: "bad manifest entry", path: p, detail: "use \"own\" or \"copied from <vicara path>\"" }); continue; }
    if (!have.has(p)) continue;
    const from = join(src, m[1]);
    if (!existsSync(from)) { probs.push({ kind: "copy source missing", path: p, detail: m[1] }); continue; }
    if (!readFileSync(from).equals(readFileSync(join(oss, p)))) probs.push({ kind: "copy drifted", path: p, detail: m[1] });
  }
  for (const p of files) {
    if (p.toLowerCase().endsWith(".py")) probs.push({ kind: "python file", path: p });
    for (const [, word] of denyHits("", Buffer.from(p, "utf-8"), words)) probs.push({ kind: "deny word in path", path: p, word });
    let b: Buffer;
    try { b = readFileSync(join(oss, p)); } catch { continue; }   // deleted in the working tree: "missing" is git's view, skip / 作業木で消えた file は読まない
    for (const [line, word] of denyHits(p, b, words, repo)) probs.push({ kind: "deny word", path: p, line, word });
  }
  return probs;
}

/** Copy vicara → OSS working tree for "copied" entries. Never stages or commits / 写すだけ。add も commit もしない */
export function writeCopies(oss: string, man: Manifest, src: string): string[] {
  const done: string[] = [];
  for (const [p, how] of Object.entries(man.files)) {
    const m = COPIED.exec(how);
    if (!m) continue;
    const from = join(src, m[1]), to = join(oss, p);
    if (existsSync(to) && readFileSync(from).equals(readFileSync(to))) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    done.push(p);
  }
  return done;
}

/** A manifest from the OSS clone: "copied from" when a tracked vicara file has the same bytes, else "own" / 今日の OSS から名簿を作る */
export function initManifest(oss: string, src: string): Manifest {
  const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
  const bySha = new Map<string, string>();
  for (const p of tracked(src)) {
    try { const h = sha(readFileSync(join(src, p))); if (!bySha.has(h)) bySha.set(h, p); } catch { /* not a file */ }
  }
  const files: Record<string, string> = {};
  for (const p of tracked(oss)) {
    const v = bySha.get(sha(readFileSync(join(oss, p))));
    files[p] = v ? `copied from ${v}` : "own";
  }
  return { files };
}

export function format(pr: Problem): string {
  const where = pr.line === undefined ? pr.path : `${pr.path}:${pr.line === 0 ? "(binary)" : pr.line}`;
  return `${pr.kind}: ${where}${pr.word ? `: ${pr.word}` : ""}${pr.detail ? ` (${pr.detail})` : ""}`;
}

async function main(argv: string[]): Promise<number> {
  let oss = "", manifest = MANIFEST, src = REPO, mode = "check", pubFile = PUBLIC, wordsFile = MAYNAE_DENY_WORDS_FILE, target = "", repo = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--manifest") manifest = argv[++i];
    else if (a === "--public") pubFile = argv[++i];
    else if (a === "--src") src = argv[++i];
    else if (a === "--words") wordsFile = argv[++i];
    else if (a === "--target") target = argv[++i];
    else if (a === "--write") mode = "write";
    else if (a === "--init") mode = "init";
    else if (!a.startsWith("--") && !oss) oss = a;
    else { process.stderr.write(`unknown argument: ${a}\n`); return 2; }
  }
  if (!oss || !manifest || !src) { process.stderr.write("usage: check_oss.mts OSS_CLONE [--write|--init] [--target OWNER/NAME | --manifest FILE --public FILE --words FILE] [--src DIR]\n"); return 2; }
  if (mode === "init") { process.stdout.write(JSON.stringify(initManifest(oss, src), null, 1) + "\n"); return 0; }
  //   --target reads the manifest row of the vicara root's (--src) committed .vicara/publish.json (2026-12-16) /
  //   --target は vicara の根（--src）の commit 済みの .vicara/publish.json の manifest の行を読む（2026-12-16）
  if (target) {
    const pc = await import("./publish-config.mts");
    const t = pc.targetOf(target, [{ root: src }], []);
    if (t === null || t === "no_config" || t === "bad_config" || t.kind !== "manifest") {
      process.stderr.write(`no manifest row for ${target} in ${join(src, pc.CONFIG_PATH)} (${t === "bad_config" ? pc.configError([{ root: src }]) : t})\n`);
      return 2;
    }
    manifest = join(t.root, t.manifest!); pubFile = join(t.root, t.public!); wordsFile = pc.wordsPath(t.words) ?? ""; repo = t.repo;
  }
  const words = wordsFile ? loadDenyWords(wordsFile) : null;
  if (!words) { process.stderr.write(`the word list outside the repo is missing or empty: ${wordsFile} / repo の外の語の一覧が無い・空\n`); return 2; }
  const man = JSON.parse(readFileSync(manifest, "utf-8")) as Manifest;
  if (mode === "write") for (const p of writeCopies(oss, man, src)) process.stdout.write(`wrote: ${p}\n`);
  //   Without --target, the name allowed in EXEMPT_FILES is the config's manifest row's / --target が無ければ、許す名は設定の manifest の行の名
  if (!repo) {
    const pc = await import("./publish-config.mts");
    const r = pc.loadPublishConfig({ root: src });
    repo = ("config" in r ? r.config?.targets.find((t) => t.kind === "manifest")?.repo : undefined) ?? "";
  }
  const probs = check(oss, man, src, loadPublic(pubFile), words, repo);
  for (const pr of probs) process.stdout.write(format(pr) + "\n");
  process.stdout.write(`${probs.length === 0 ? "ok" : "red"}: ${tracked(oss).length} tracked files, ${probs.length} problems\n`);
  return probs.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) void main(process.argv.slice(2)).then((rc) => { process.exitCode = rc; });
