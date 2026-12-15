// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Decide what may be in the public OSS repo maynae, and stop anything else from getting in.
// 公開の OSS repo maynae に入れてよい物を決め、それ以外が混ざるのを止める。
//
//     node vicara/oss/check_oss.mts OSS_CLONE            # check / 確かめる（赤なら rc 1）
//     node vicara/oss/check_oss.mts OSS_CLONE --write    # copy vicara → OSS working tree for "copied" files, then check (never commits)
//     node vicara/oss/check_oss.mts OSS_CLONE --init     # print a manifest made from the OSS clone's tracked files (all-green start)
//     options: --manifest FILE (default vicara/oss/manifest.json)  --src DIR (vicara root for "copied from"; default this repo)
//              --public FILE (default vicara/oss/public.json)
//
// Red when / 赤になるのは:
//   1. the OSS tracks a file not in the manifest, or a manifest path is not tracked / 名簿に無い file が追跡されている・名簿の file が無い
//   2. a "copied from <vicara path>" file differs from its vicara source / 写した file が vicara の元と違う
//   3. a tracked file holds a deny word from the list outside the repo (case-insensitive; the one exemption is `son-risa/maynae` in README.md and README_ja.md)
//      追跡下の file に repo の外の一覧の出さない語がある（大小を問わない。例外は README.md と README_ja.md の `son-risa/maynae` だけ）
//   4. a tracked .py file exists / 追跡下に .py がある
//   5. a tracked file's path holds a deny word (2026-11-18; before, only contents were scanned) / 追跡下の file の道に出さない語がある
//   6. a gate (plugins/<p>/hooks/<name>.mts), agent (plugins/<p>/agents/<name>.md) or skill (plugins/<p>/skills/<name>/) whose name
//      the owner has not decided may be public (vicara/oss/public.json; 2026-12-06, after maynae went private again: words alone did
//      not stop a gate that should not be public) /
//      オーナーが公開してよいと決めていない名前の門・agent・skill がある（public.json。2026-12-06、maynae を非公開に戻した後に足した。
//      語を探すだけでは、公開すべきでない門を止められなかった）
// The OSS file list comes from `git ls-files` of the clone (not find); contents are read from its working tree as bytes, so
// binaries do not break the scan (they are scanned as latin1 and reported without a line). A hit prints file:line and the
// matched word only, never the line.
// OSS の file の一覧は clone の `git ls-files`。中身は作業木から bytes で読む（binary は latin1 で見て、行は出さない）。
// 当たりは file:行 と当たった語だけを出し、行そのものは出さない。
//
// The deny list holds private names, so it is not written in this repo: it is read from a file outside it, one word per line
// (blank lines and lines starting with # are skipped). The default is ~/.config/vicara/deny-words.txt; VICARA_DENY_WORDS names
// another file. With no such file the deny-word check is skipped and says so (2026-12-15, when vicara itself went public).
// 出さない語の一覧には内部の名前が入るので、この repo には書かない。repo の外の file から 1 行 1 語で読む（空の行と # で始まる行は飛ばす）。
// 既定は ~/.config/vicara/deny-words.txt。VICARA_DENY_WORDS で別の file を名指す。file が無ければ、出さない語の検査は
// 「一覧が無い」と言って飛ばす（2026-12-15、vicara そのものを公開したとき）。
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

/** What the owner decided may be public, by kind and name / 公開してよいと決めた名前（種類ごと） */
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

//   Plain words, matched case-insensitively as substrings, read from the file outside the repo (see the top) /
//   素の語。大小を問わず部分一致。repo の外の file から読む（頭の註）
//   vicara, req-tools and rust-idp are public names (2026-12-10), and so are the technical words: the owner decided on 2026-12-11 that
//   every technical content, mechanism and idea is public. What the list holds is people, customers, secrets and business /
//   vicara・req-tools・rust-idp は公開の語（2026-12-10）。技術の語も公開（2026-12-11、オーナーの決め: 技術の中身・仕組み・考え方はすべて公開）。
//   一覧に入れるのは人・客先・秘密・事業の語
export const DENY_WORDS_FILE = join(homedir(), ".config", "vicara", "deny-words.txt");
/** The deny-word file to read: VICARA_DENY_WORDS, else the default / 読む一覧の file */
export function denyWordsFile(env: NodeJS.ProcessEnv = process.env): string {
  return env.VICARA_DENY_WORDS || DENY_WORDS_FILE;
}
/** The deny words, or null when the file is missing (then the deny-word check is skipped) / 出さない語。file が無ければ null（検査を飛ばす） */
export function loadDenyWords(file: string = denyWordsFile()): string[] | null {
  if (!existsSync(file)) return null;
  return readFileSync(file, "utf-8").split("\n").map((w) => w.trim()).filter((w) => w !== "" && !w.startsWith("#"));
}
/** What the CLI says when the list is missing / 一覧が無いときの知らせ */
export const noListNote = (file: string): string => `skip: no deny-word list at ${file} (set VICARA_DENY_WORDS); deny words were not checked`;
//   Internal number forms like N-111. The product name amate is no longer denied in any spelling (2026-12-08, the owner's decision: it is
//   about to go public and the name is a registered trademark); the name of the internal system stays in the deny-word list.
//   The noun "promise", but not TypeScript's Promise type (`Promise<…>`, `Promise.all`, `new Promise(`) (2026-12-06)
//   N-1xx のような内部の番号。製品名 amate は綴りを問わず止めない（2026-12-08、オーナーの決め: 公開の直前で、名前は登録商標）。社内の別システムの名前は一覧の語で止める。
//   (2026-12-06 review: a whole word only, so compromise, promised, PromiseLike and node:fs/promises do not fire; Promise[] does not either) /
//   （2026-12-06 の査読: 語として 1 つのときだけ。compromise・promised・PromiseLike・node:fs/promises・Promise[] には当てない）
//   名詞の promise。TypeScript の Promise の型（`Promise<…>`・`Promise.all`・`new Promise(`）は外す（2026-12-06）
export const DENY_FORMS: RegExp[] = [/\bN-1\d\d\b/i,
  //   A team's internal session name as a word, but not the flags of `git commit -qm` (2026-12-07: it stood in 34 places of maynae) /
  //   社内のセッション名を語として。`git commit -qm` の旗は外す（2026-12-07: maynae に 34 か所あった）
  /(?<![-\w])qm\b/i];
//   Allowed in every file, masked before the deny words are matched (2026-12-08, the owner's decision): a card's number (PRM- and digits)
//   is only a name tag; what it is tied to (the targets, the tests, the card's text) stays here /
//   どの file でも、出さない語を当てる前に伏せる（2026-12-08、オーナーの決め）: カードの番号（PRM- と数字）は名札にすぎない。何に結ばれているか
//   （的・試験・カードの本文）はここに残る
export const ALLOWED_FORMS: RegExp[] = [/\bPRM-\d+\b/g];
//   The install pages of the docs site carry the install command too (2026-12-08) / 文書の入れ方の頁も入れる命令を書く（2026-12-08）
//   The site build files name the repository for its links (2026-12-10, the site goes to docs.amate.ai/maynae/) /
//   サイトの build の file も、道のために repo の名前を書く（2026-12-10、docs.amate.ai/maynae/ に載せる）
export const EXEMPT_FILES = ["README.md", "README_ja.md", "site/mkdocs.en.yml", "site/mkdocs.ja.yml", "site/prepare.mjs", "site/en/get-started.md", "site/ja/get-started.md"];
const EXEMPT = /son-risa\/maynae(?![A-Za-z0-9_-])/g;   // exactly `son-risa/maynae` (also `.git`), not `son-risa/maynae-x`

export type Manifest = { files: Record<string, string> };
export type Problem = { kind: string; path: string; line?: number; word?: string; detail?: string };

const COPIED = /^copied from (.+)$/;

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
//   No words, no pattern: an empty alternation would match everywhere / 語が無ければ型も作らない（空の選択はどこにでも当たる）
const wordsRe = (words: string[] | null): RegExp[] => (words && words.length > 0 ? [new RegExp(words.map(escapeRe).join("|"), "gi")] : []);

/** Deny hits in one file's bytes: [line (0 for binary), matched word]. words: the deny words (null: none, only the forms) /
 *  1 file の当たり。words は出さない語（null なら語は見ず、型だけ） */
export function denyHits(path: string, b: Buffer, words: string[] | null = loadDenyWords()): [number, string][] {
  const out: [number, string][] = [];
  const binary = isBinary(b);
  const text = b.toString(binary ? "latin1" : "utf-8");
  const exempt = EXEMPT_FILES.includes(path);
  text.split("\n").forEach((raw, i) => {
    const kept = exempt ? raw.replace(EXEMPT, (m) => " ".repeat(m.length)) : raw;
    const line = ALLOWED_FORMS.reduce((s, re) => s.replace(re, (m) => " ".repeat(m.length)), kept);
    for (const re of [...wordsRe(words), ...DENY_FORMS.map((f) => new RegExp(f.source, "gi"))]) {
      re.lastIndex = 0;
      for (const m of line.matchAll(re)) out.push([binary ? 0 : i + 1, m[0]]);
    }
  });
  return out;
}

export function check(oss: string, man: Manifest, src: string, pub: Public = loadPublic(), words: string[] | null = loadDenyWords()): Problem[] {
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
    for (const [line, word] of denyHits(p, b, words)) probs.push({ kind: "deny word", path: p, line, word });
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

function main(argv: string[]): number {
  let oss = "", manifest = MANIFEST, src = REPO, mode = "check", pubFile = PUBLIC;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--manifest") manifest = argv[++i];
    else if (a === "--public") pubFile = argv[++i];
    else if (a === "--src") src = argv[++i];
    else if (a === "--write") mode = "write";
    else if (a === "--init") mode = "init";
    else if (!a.startsWith("--") && !oss) oss = a;
    else { process.stderr.write(`unknown argument: ${a}\n`); return 2; }
  }
  if (!oss || !manifest || !src) { process.stderr.write("usage: check_oss.mts OSS_CLONE [--write|--init] [--manifest FILE] [--src DIR]\n"); return 2; }
  if (mode === "init") { process.stdout.write(JSON.stringify(initManifest(oss, src), null, 1) + "\n"); return 0; }
  const man = JSON.parse(readFileSync(manifest, "utf-8")) as Manifest;
  if (mode === "write") for (const p of writeCopies(oss, man, src)) process.stdout.write(`wrote: ${p}\n`);
  const words = loadDenyWords();
  if (words === null) process.stderr.write(noListNote(denyWordsFile()) + "\n");
  const probs = check(oss, man, src, loadPublic(pubFile), words);
  for (const pr of probs) process.stdout.write(format(pr) + "\n");
  process.stdout.write(`${probs.length === 0 ? "ok" : "red"}: ${tracked(oss).length} tracked files, ${probs.length} problems\n`);
  return probs.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
