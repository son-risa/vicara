// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// maynae is the source of truth for the shared gate files. vicara keeps its own copies (its mutation targets point at them), and this
// tool holds the copies to one maynae version: the code of each copy, comments taken out and the allowed name differences put back,
// must have the same fingerprint as the maynae file at the pinned commit.
// 共通の門の file の正本は maynae。vicara は自分の写しを持つ（変異の的が写しを指す）。この道具は写しを maynae の 1 つの版に縛る:
// 写しのコード（コメントを除き、許した名前の違いを戻したもの）の指紋が、記した版の maynae の file の指紋と同じでなければならない。
//
//     node vicara/oss/maynae_pin.mts                  # copies ↔ fingerprints (no maynae needed; GitHub CI) / 写し ↔ 指紋
//     node vicara/oss/maynae_pin.mts --clone DIR      # also fingerprints ↔ the maynae commit in DIR / 指紋 ↔ DIR の maynae の版も
//     node vicara/oss/maynae_pin.mts --clone DIR --write COMMIT   # record COMMIT's fingerprints (then run without --write) / 記す
//     node vicara/oss/maynae_pin.mts --local          # --clone on this machine's maynae clone: MAYNAE_OSS, else ~/projects/maynae-oss
//                                                     (the local CI stage; a missing clone is red, not skipped) /
//                                                     この機械の maynae の clone で --clone（手元 CI の段。clone が無ければ赤で、飛ばさない）
//     From 2026-12-02 to 12-06, while maynae was public, the GitHub CI also cloned son-risa/maynae and ran --local; since maynae
//     went private again (12-06) only the local CI runs it /
//     maynae が公開だった 2026-12-02〜12-06 は GitHub の CI も取り出して --local を回した。非公開に戻った 12-06 からは手元 CI だけ
//
//     node vicara/oss/maynae_pin.mts --clone DIR --vendor COMMIT  # take maynae's hooks/ and data/ in at COMMIT, byte for byte /
//                                                     COMMIT の maynae の hooks/ と data/ を 1 字も変えずに取り込む
//
// The taken-in tree (plan B, 2026-12-03) replaces copies one gate at a time: registry.json points a gate at
// plugins/vicara/vendor/maynae/hooks/<gate>.mts, and the copy is deleted. Every file there must be the maynae file at vendor.commit,
// with nothing added or left out. / 取り込んだ木（案 B、2026-12-03）は写しを門 1 本ずつ置き換える: registry.json が門を
// plugins/vicara/vendor/maynae/hooks/<門>.mts に向け、写しを消す。そこの file は全部 vendor.commit の maynae の file と同じで、足しも欠けも無いこと。
//
// The order a change takes: fix maynae first and merge it, then a vicara PR moves the pin and changes the copies to match.
// A copy changed alone turns this red. / 直す順: maynae を先に直して合流し、その後の vicara の PR で版を進め、写しを合わせる。
// 写しだけを直すとここが赤になる。
//
// Comments are taken out with plain patterns (block comments, then `//` at a line start or after a space). The same patterns run on
// both sides, so a part they mangle is mangled the same way; a difference inside a mangled part can be missed.
// コメントは素朴な形で除く（ブロックのコメント、行頭か空白の後の `//`）。両側に同じ形を当てるので、崩れる所は同じに崩れる。崩れた所の中の違いは逃しうる。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PIN = join(ROOT, "vicara", "oss", "maynae-pin.json");

export interface PinFile { maynae: string; vicara: string; code_sha256: string }
export interface Vendor { commit: string; from: string[]; dir: string; files: Record<string, string>; targets?: Record<string, number>; tests?: Record<string, string[]>; same_name?: Record<string, string> }
/** maynae's mutation-target list, read at the vendor commit / maynae の的の台帳（取り込んだ版で読む） */
export const MAYNAE_TARGETS = ".vicara/ledger/mutations.json";
/** maynae's test folder, read at the vendor commit / maynae の試験の folder（取り込んだ版で読む） */
export const MAYNAE_TESTS = "tests";
export interface Pin { _why?: string[]; commit: string; allow: [string, string][]; files: PinFile[]; vendor?: Vendor }
const shaBytes = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
/** Every file under a folder, as paths relative to it / folder の下の file を全部（folder からの道で） */
function walk(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p, base) : [p.slice(base.length + 1)]; });
}
/** Problems in the taken-in tree: each file's bytes against its recorded fingerprint, nothing extra / 取り込んだ木の食い違い（指紋と、余分な file） */
export function checkVendor(v: Vendor, root: string = ROOT): string[] {
  const out: string[] = [];
  if (!/^[0-9a-f]{40}$/u.test(v.commit)) out.push(`vendor.commit is not a full sha: ${v.commit}`);
  const dir = join(root, v.dir), have = new Set(walk(dir));
  for (const [rel, h] of Object.entries(v.files)) {
    if (!have.delete(rel)) { out.push(`${v.dir}/${rel}: missing`); continue; }
    if (shaBytes(readFileSync(join(dir, rel))) !== h) out.push(`${v.dir}/${rel}: differs from maynae at ${v.commit.slice(0, 12)} (do not edit it; fix maynae)`);
  }
  for (const rel of have) out.push(`${v.dir}/${rel}: not in maynae at ${v.commit.slice(0, 12)}`);
  return out;
}
/** The maynae files a vendor section takes: path in maynae → path in the tree, kept from the last folder of its `from` entry on
 *  (dist/claude-code/hooks/lib/gate.mts → hooks/lib/gate.mts) / 取り込む maynae の file（maynae の道 → 木の中の道。`from` の最後の folder から先を残す）
 *  Until 2026-12-08 the prefix plugins/maynae/ was written here; maynae then moved the plugin to dist/claude-code/, and the prefix now comes from
 *  the pin, so a harness's folder is a pin change, not a code change / 12-08 まで頭の plugins/maynae/ をここに書いていた。maynae が plugin を
 *  dist/claude-code/ に移したので、頭は錨から取る（口の folder が変わっても錨を直すだけで済む） */
export function vendorFiles(clone: string, commit: string, from: string[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of from) {
    const r = spawnSync("git", ["-C", clone, "ls-tree", "-r", "--name-only", commit, "--", f], { encoding: "utf8" });
    const cut = f.replace(/\/+$/u, "").lastIndexOf("/") + 1;
    for (const p of r.stdout.split("\n").filter(Boolean)) m.set(p, p.slice(cut));
  }
  return m;
}
const showBytes = (clone: string, commit: string, path: string): Buffer | null => {
  const r = spawnSync("git", ["-C", clone, "show", `${commit}:${path}`], { maxBuffer: 64 << 20 });
  return r.status === 0 ? r.stdout : null;
};
/** How many of maynae's mutation targets hit each taken-in file, by the file's path in the tree (only files with 1 or more). A target
 *  names maynae's source path (packages/core/hooks/bell-guard.mts); it counts for the tree file whose path ends that path
 *  (hooks/bell-guard.mts). vicara's own target list no longer holds targets for promises maynae owns (2026-12-12), so the wiring
 *  test reads these counts for the taken-in gates /
 *  取り込んだ file ごとに、maynae の的が何本当たるか（木の中の道で。1 本以上の file だけ）。的は maynae の元の道を名指す
 *  （packages/core/hooks/bell-guard.mts）ので、その道の終わりが木の道（hooks/bell-guard.mts）と同じ file に数える。maynae が持つ約束の的は
 *  vicara の的の台帳から外した（2026-12-12）ので、配線の試験は取り込んだ門の的をこの数で見る */
export function vendorTargets(list: { file: string }[], rels: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const rel of [...rels].sort()) {
    const n = list.filter((m) => m.file === rel || m.file.endsWith(`/${rel}`)).length;
    if (n) out[rel] = n;
  }
  return out;
}
function cloneTargets(clone: string, v: Vendor): Record<string, number> | null {
  const b = showBytes(clone, v.commit, MAYNAE_TARGETS);
  return b ? vendorTargets(JSON.parse(b.toString("utf8")) as { file: string }[], Object.keys(v.files)) : null;
}
/** maynae's own test files for each taken-in gate (hooks/<gate>.mts, not lib/): a file named test_gate_<gate>.ts, the gate without
 *  "-guard", "-" as "_" also allowed, or the gate's first word (stall-watch → test_gate_stall.ts), that quotes the gate's file name on a
 *  line that is not a comment. vicara took out its copies of the gate-only tests (2026-12-12), so the wiring test reads these lists
 *  for the taken-in gates, as it reads vendor.targets /
 *  取り込んだ門（hooks/<門>.mts。lib/ は除く）ごとの maynae の専用の試験の file。名前が test_gate_<門>.ts（門から「-guard」を除く。
 *  「-」を「_」にした形と、門の最初の語の形も可: stall-watch → test_gate_stall.ts）で、コメントでない行に門の file 名を引用符で書く file。
 *  vicara は門だけを試す写しの試験を外した（2026-12-12）ので、配線の試験は取り込んだ門の試験をこの一覧で見る（vendor.targets と同じ） */
export function vendorTests(files: [string, string][], rels: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const rel of [...rels].sort()) {
    const m = /^hooks\/([^/]+)\.mts$/u.exec(rel);
    if (!m) continue;
    const short = m[1].replace(/-guard$/u, ""), names = new Set([short, short.replace(/-/gu, "_"), short.split("-")[0]]);
    const quoted = new RegExp(`["'\`]([^"'\`\\n]*/)?${m[1].replace(/\./gu, "\\.")}\\.mts["'\`]`, "u");
    const own = files.filter(([p, t]) => [...names].some((n) => p.endsWith(`/test_gate_${n}.ts`))
      && t.split("\n").some((l) => !/^\s*(\/\/|\*|\/\*)/u.test(l) && quoted.test(l))).map(([p]) => p).sort();
    if (own.length) out[rel] = own;
  }
  return out;
}
function cloneTests(clone: string, v: Vendor): Record<string, string[]> | null {
  const r = spawnSync("git", ["-C", clone, "ls-tree", "-r", "--name-only", v.commit, "--", MAYNAE_TESTS], { encoding: "utf8" });
  const paths = r.status === 0 ? r.stdout.split("\n").filter((p) => /\/test_gate_[^/]+\.ts$/u.test(p)) : [];
  if (!paths.length) return null;
  return vendorTests(paths.map((p) => [p, showBytes(clone, v.commit, p)?.toString("utf8") ?? ""]), Object.keys(v.files));
}
/** Test file names that vicara and maynae both have (by base name), minus the ones the pin allows with a reason; an allowed name that
 *  is no longer in both is reported too, so the list only shrinks. P29: a test kept in both places drifts, and a vicara copy hides that
 *  maynae's own test was lost /
 *  vicara と maynae の両方に在る試験の file の名前（file 名で）。取り込みの記録が理由つきで許す名前は除く。許した名前が両方に無くなっていれば
 *  それも返す（一覧は縮む一方）。P29: 2 か所に在る試験はずれ、vicara の写しは maynae の試験が消えたことを隠す */
export function sameNameTests(vicara: string[], maynae: string[], ok: Record<string, string> = {}): string[] {
  const name = (p: string): string => p.split("/").pop() ?? p;
  const v = new Set(vicara.map(name).filter((n) => /^test_.+\.ts$/u.test(n))), m = new Set(maynae.map(name).filter((n) => /^test_.+\.ts$/u.test(n)));
  const both = [...v].filter((n) => m.has(n)).sort();
  return [...both.filter((n) => !(n in ok)).map((n) => `${n} is a test file in both vicara and maynae`),
    ...Object.keys(ok).filter((n) => !both.includes(n)).sort().map((n) => `${n} is allowed in vendor.same_name but is no longer in both (take it out)`)];
}
/** The recorded fingerprints against the maynae commit in a clone / 記した指紋と clone の maynae の版 */
export function checkVendorClone(v: Vendor, clone: string, root: string = ROOT): string[] {
  ensureCommit(clone, v.commit);
  const want = vendorFiles(clone, v.commit, v.from), out: string[] = [];
  if (!want.size) return [`vendor: nothing under ${v.from.join(", ")} at ${v.commit.slice(0, 12)} in ${clone}`];
  for (const [p, rel] of want) {
    const b = showBytes(clone, v.commit, p);
    if (!b || shaBytes(b) !== v.files[rel]) out.push(`vendor: ${rel} is not maynae's ${p} at ${v.commit.slice(0, 12)}`);
  }
  for (const rel of Object.keys(v.files)) if (![...want.values()].includes(rel)) out.push(`vendor: ${rel} is not in maynae at ${v.commit.slice(0, 12)}`);
  const t = cloneTargets(clone, v);
  if (!t) out.push(`vendor: no ${MAYNAE_TARGETS} at ${v.commit.slice(0, 12)}`);
  else if (JSON.stringify(t) !== JSON.stringify(v.targets ?? {})) out.push(`vendor.targets are not the counts in maynae's ${MAYNAE_TARGETS} at ${v.commit.slice(0, 12)} (run --vendor again)`);
  const ts = cloneTests(clone, v);
  if (!ts) out.push(`vendor: no test_gate_*.ts under ${MAYNAE_TESTS}/ at ${v.commit.slice(0, 12)}`);
  else if (JSON.stringify(ts) !== JSON.stringify(v.tests ?? {})) out.push(`vendor.tests are not maynae's own gate tests at ${v.commit.slice(0, 12)} (run --vendor again)`);
  const ls = (args: string[]): string[] => spawnSync("git", args, { encoding: "utf8" }).stdout?.split("\n").filter(Boolean) ?? [];
  for (const b of sameNameTests(ls(["-C", root, "ls-files"]), ls(["-C", clone, "ls-tree", "-r", "--name-only", v.commit, "--", MAYNAE_TESTS]), v.same_name))
    out.push(`vendor: ${b}`);
  return out;
}

/** The code of a file: comments out, trailing spaces out, empty lines out / コード: コメント・行末の空白・空行を除く */
export function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//gu, "").split("\n").map((l) => l.replace(/(^|\s)\/\/.*$/u, "").trimEnd())
    .filter((l) => l.trim()).join("\n") + "\n";
}

export const sha = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** A vicara copy's code with each allowed difference put back to maynae's text / 写しのコードに、許した違いを maynae の文へ戻したもの */
export function asMaynae(text: string, allow: [string, string][]): string {
  let s = code(text);
  for (const [v, m] of allow) s = s.split(v).join(m);
  return s;
}

/** Problems between the copies and the fingerprints (empty: green) / 写しと指紋の食い違い（空なら緑） */
export function checkCopies(pin: Pin, root: string = ROOT): string[] {
  const out: string[] = [];
  if (!/^[0-9a-f]{40}$/u.test(pin.commit)) out.push(`commit is not a full sha: ${pin.commit}`);
  if (!pin.files.length) out.push("no files are pinned");
  for (const f of pin.files) {
    let t: string;
    try { t = readFileSync(join(root, f.vicara), "utf8"); } catch { out.push(`${f.vicara}: missing`); continue; }
    if (sha(asMaynae(t, pin.allow)) !== f.code_sha256) out.push(`${f.vicara}: code differs from ${f.maynae} at ${pin.commit.slice(0, 12)}`);
  }
  return out;
}

/** This machine's maynae clone, named the way send/collect.mts names it / この機械の maynae の clone（send/collect.mts と同じ決め方） */
export const localClone = (env: NodeJS.ProcessEnv = process.env): string => env.MAYNAE_OSS || join(homedir(), "projects", "maynae-oss");

/** Fetch once when the clone lacks the commit (a clone that is only behind is not a difference) / clone に版が無ければ 1 回だけ fetch する */
export function ensureCommit(clone: string, commit: string): void {
  const has = () => spawnSync("git", ["-C", clone, "cat-file", "-e", `${commit}^{commit}`]).status === 0;
  if (!has()) spawnSync("git", ["-C", clone, "fetch", "-q"], { stdio: "ignore", timeout: 120_000 });
}

function show(clone: string, commit: string, path: string): string | null {
  const r = spawnSync("git", ["-C", clone, "show", `${commit}:${path}`], { encoding: "utf8", maxBuffer: 64 << 20 });
  return r.status === 0 ? r.stdout : null;
}

/** Problems between the fingerprints and the maynae commit in a clone / 指紋と clone の中の maynae の版の食い違い */
export function checkClone(pin: Pin, clone: string): string[] {
  const out: string[] = [];
  if (!existsSync(join(clone, ".git"))) return [`no maynae clone at ${clone} (set MAYNAE_OSS)`];
  ensureCommit(clone, pin.commit);
  for (const f of pin.files) {
    const t = show(clone, pin.commit, f.maynae);
    if (t === null) { out.push(`${f.maynae}: not found at ${pin.commit.slice(0, 12)} in ${clone} (fetch the clone?)`); continue; }
    if (sha(code(t)) !== f.code_sha256) out.push(`${f.maynae}: the fingerprint is not the one at ${pin.commit.slice(0, 12)}`);
  }
  return out;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const at = (k: string): string | null => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : null; };
  const pin = JSON.parse(readFileSync(PIN, "utf8")) as Pin;
  const clone = at("--clone") ?? (argv.includes("--local") ? localClone() : null), write = at("--write"), vend = at("--vendor");
  if (vend) {
    if (!clone || !pin.vendor) { console.error("--vendor needs --clone and a vendor section"); return 2; }
    const full = spawnSync("git", ["-C", clone, "rev-parse", "--verify", `${vend}^{commit}`], { encoding: "utf8" });
    if (full.status !== 0) { console.error(`not a commit in ${clone}: ${vend}`); return 2; }
    const v = pin.vendor, dir = join(ROOT, v.dir);
    v.commit = full.stdout.trim(); v.files = {};
    rmSync(dir, { recursive: true, force: true });
    for (const [p, rel] of vendorFiles(clone, v.commit, v.from)) {
      const b = showBytes(clone, v.commit, p);
      if (!b) { console.error(`${p}: not found at ${v.commit}`); return 2; }
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), b);
      v.files[rel] = shaBytes(b);
    }
    const t = cloneTargets(clone, v);
    if (!t) { console.error(`${MAYNAE_TARGETS}: not found at ${v.commit}`); return 2; }
    v.targets = t;
    const ts = cloneTests(clone, v);
    if (!ts) { console.error(`${MAYNAE_TESTS}/test_gate_*.ts: not found at ${v.commit}`); return 2; }
    v.tests = ts;
    writeFileSync(PIN, JSON.stringify(pin, null, 1) + "\n");
  }
  if (write) {
    if (!clone) { console.error("--write needs --clone"); return 2; }
    const full = spawnSync("git", ["-C", clone, "rev-parse", "--verify", `${write}^{commit}`], { encoding: "utf8" });
    if (full.status !== 0) { console.error(`not a commit in ${clone}: ${write}`); return 2; }
    pin.commit = full.stdout.trim();
    for (const f of pin.files) {
      const t = show(clone, pin.commit, f.maynae);
      if (t === null) { console.error(`${f.maynae}: not found at ${pin.commit}`); return 2; }
      f.code_sha256 = sha(code(t));
    }
    writeFileSync(PIN, JSON.stringify(pin, null, 1) + "\n");
  }
  const bad = [...checkCopies(pin), ...(clone ? checkClone(pin, clone) : []),
    ...(pin.vendor ? [...checkVendor(pin.vendor), ...(clone ? checkVendorClone(pin.vendor, clone) : [])] : [])];
  for (const b of bad) console.log(`red: ${b}`);
  const vs = pin.vendor ? `; ${Object.keys(pin.vendor.files).length} taken-in files at ${pin.vendor.commit.slice(0, 12)}` : "";
  console.log(bad.length ? `${bad.length} problem(s)` : `ok: ${pin.files.length} files at maynae ${pin.commit.slice(0, 12)}${vs}${clone ? " (clone checked)" : ""}`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
