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
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PIN = join(ROOT, "vicara", "oss", "maynae-pin.json");

export interface PinFile { maynae: string; vicara: string; code_sha256: string }
export interface Vendor { commit: string; from: string[]; dir: string; files: Record<string, string>; targets?: Record<string, number>; tests?: Record<string, string[]>; reached?: Record<string, string[]>; same_name?: Record<string, string> }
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
/** The collector vicara's reachability test also uses: with RULE_TEE set it copies every ledger line a node process writes, with
 *  the writer / vicara の到達の試験と同じ収集器。RULE_TEE が立つと、node の過程が台帳に書く行を書き手つきで写す */
export const PROBE = join(ROOT, "plugins", "vicara", "tests", "probe", "tee.mjs");
/** The branches (decision/rule) of each taken-in gate that maynae's own tests reach, from the collector's lines. A line counts only
 *  when its writer is the gate itself, a broken copy of it, or its test_gate_<gate without -guard>.ts, as in vicara's reachability
 *  test. vicara took out its copies of the gate-only tests (2026-12-12), so the reachability test counts these branches as reached /
 *  取り込んだ門ごとに、maynae 自身の試験が通した枝（decision/rule）。収集器の行から読む。書き手が門そのもの・壊した門の写し・
 *  test_gate_<門から -guard を除く>.ts の行だけ数える（vicara の到達の試験と同じ）。vicara は門だけを試す写しの試験を外した（2026-12-12）ので、
 *  到達の試験はこの枝を通ったに数える */
export function vendorReached(tee: string, rels: string[]): Record<string, string[]> {
  const seen = new Map<string, Set<string>>();
  for (const raw of tee.split("\n")) {
    let w: { argv0?: unknown; line?: unknown }, row: { hook?: unknown; decision?: unknown; rule?: unknown };
    try { w = JSON.parse(raw); row = JSON.parse(String(w.line)); } catch { continue; }
    const [h, d, r] = [row?.hook, row?.decision, row?.rule];
    if (!(typeof h === "string" && h && typeof d === "string" && d && typeof r === "string" && r)) continue;
    const f = h + ".mts";
    if (![f, "broken_" + f, "test_gate_" + h.replace(/-guard$/u, "") + ".ts"].includes(String(w.argv0))) continue;
    seen.set(f, (seen.get(f) ?? new Set()).add(`${d}/${r}`));
  }
  const out: Record<string, string[]> = {};
  for (const rel of [...rels].sort()) {
    const m = /^hooks\/([^/]+\.mts)$/u.exec(rel), got = m ? seen.get(m[1]) : undefined;
    if (got?.size) out[rel] = [...got].sort();
  }
  return out;
}
/** The names of the failed tests in node --test's output, for the red line (2026-12-15: the line said only "did not pass", and a red
 *  that appeared only inside the local CI could not be read) / node --test の出力から落ちた試験の名前を取る（赤の行に添える。12-15:
 *  「通らなかった」だけでは、手元 CI の中でだけ出た赤を読めなかった） */
export function failedNames(out: string, status: number | null, signal: string | null = null): string[] {
  const names = [...new Set(out.split("\n").filter((l) => /^✖ /u.test(l) && !/^✖ failing tests:/u.test(l)).map((l) => l.slice(2).replace(/ \([\d.]+ms\)$/u, "")))];
  return names.length ? names : [`rc ${status}${signal ? ` ${signal}` : ""}, no failed test named`];
}
let lastFailed: string[] = [];
/** Run maynae's tests at the vendor commit (in a fresh shared clone, not the clone's work tree) with the collector; null when they do
 *  not pass / 取り込んだ版の maynae の試験を収集器つきで走らせる（新しく作った共有の clone で。clone の作業木は使わない）。通らなければ null */
function cloneReached(clone: string, v: Vendor): Record<string, string[]> | null {
  //   The collector's file is kept outside the copy, so the tests see a clean tree / 収集器の file は写しの外に置く（試験が見る木を汚さない）
  const d = mkdtempSync(join(tmpdir(), "maynae-reach-")), tee = `${d}.jsonl`;
  lastFailed = ["no copy of maynae at the commit, or no tests in it"];
  try {
    //   A repo, not git archive: some of maynae's tests run git in their own tree / git archive でなく repo で（maynae の試験には自分の木で git を呼ぶものがある）
    if (spawnSync("git", ["clone", "-q", "--shared", "--no-checkout", clone, d], { stdio: "ignore" }).status !== 0) return null;
    if (spawnSync("git", ["-C", d, "checkout", "-q", "--detach", v.commit], { stdio: "ignore" }).status !== 0) return null;
    const tests = existsSync(join(d, MAYNAE_TESTS)) ? readdirSync(join(d, MAYNAE_TESTS)).filter((f) => f.endsWith(".ts")).sort() : [];
    if (!tests.length) return null;
    const env: NodeJS.ProcessEnv = { ...process.env, RULE_TEE: tee,
      NODE_OPTIONS: ((process.env.NODE_OPTIONS ?? "") + " --import=" + PROBE).trim() };
    delete env.NODE_TEST_CONTEXT;
    //   Local CI holds a slot ticket and passes it down (MAYNAE_SLOT_HELD); maynae's slot tests then read "an ancestor holds one" and their
    //   overlap tests turn red inside CI only (2026-12-15, stage 3's run) / 手元 CI は枠の札を握って子へ渡す。受け継ぐと maynae の slot の試験が
    //   「先祖が握っている」と読み、重なりの試験が CI の中でだけ赤になる（2026-12-15、段 3 の走行）
    delete env.MAYNAE_SLOT_HELD;
    const r = spawnSync("node", ["--test", ...tests.map((f) => join(MAYNAE_TESTS, f))], { cwd: d, env, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"], timeout: 900_000 });
    if (r.status !== 0) { lastFailed = failedNames(String(r.stdout ?? ""), r.status, r.signal); return null; }
    return vendorReached(existsSync(tee) ? readFileSync(tee, "utf8") : "", Object.keys(v.files));
  } finally { rmSync(d, { recursive: true, force: true }); rmSync(tee, { force: true }); }
}
/** maynae's gate registry and promise list, read at the vendor commit / maynae の門の名簿と約束の台帳（取り込んだ版で読む） */
export const MAYNAE_REGISTRY = "adapters/claude-code/hooks/registry.json";
export const MAYNAE_PROMISES = ".vicara/ledger/promises.json";
/** The gate scripts maynae's registry wires (every key but _why) / maynae の名簿が配線する門の script（_why 以外の鍵） */
export function registryGates(reg: Record<string, unknown>): string[] {
  return [...new Set(Object.entries(reg).filter(([k]) => k !== "_why")
    .flatMap(([, v]) => (Array.isArray(v) ? v : []).map((g) => String((g as { script?: unknown })?.script ?? "")).filter(Boolean)))].sort();
}
/** The registry gates with no target in maynae's ledger bound to a live promise (moved from maynae's test_requirements_data.ts,
 *  2026-12-15: maynae does not judge its own gates). A gate wired but left out of the ledger is never broken by a mutation run /
 *  maynae の台帳で、生きた約束に結んだ的を 1 本も持たない名簿の門（maynae の test_requirements_data.ts から移した。2026-12-15、
 *  maynae は自分の門を判じない）。配線したのに台帳に載せ忘れた門は、変異試験が一度も壊さない */
export function bareGates(gates: string[], targets: { file: string; promise?: string }[], promises: Record<string, { state?: string }>): string[] {
  return gates.filter((s) => !targets.some((t) => t.file === `packages/core/hooks/${s}` && promises[t.promise ?? ""]?.state === "active"));
}
function cloneBareGates(clone: string, v: Vendor): string[] {
  const [reg, mt, pr] = [MAYNAE_REGISTRY, MAYNAE_TARGETS, MAYNAE_PROMISES].map((p) => showBytes(clone, v.commit, p));
  if (!reg || !mt || !pr) return [`vendor: no ${MAYNAE_REGISTRY}, ${MAYNAE_TARGETS} or ${MAYNAE_PROMISES} at ${v.commit.slice(0, 12)}`];
  const gates = registryGates(JSON.parse(reg.toString("utf8")));
  if (gates.length < 20) return [`vendor: only ${gates.length} gates in maynae's ${MAYNAE_REGISTRY} at ${v.commit.slice(0, 12)}`];
  return bareGates(gates, JSON.parse(mt.toString("utf8")), JSON.parse(pr.toString("utf8")))
    .map((g) => `vendor: maynae's gate ${g} has no target bound to a live promise at ${v.commit.slice(0, 12)} (add one in maynae's ledger)`);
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
/** The maynae plugin that runs next to vicara is the one taken in: its version for the entry (hooks/lib/rest.mts), and the commit
 *  marketplace.json installs / vicara と並べて使う maynae のプラグインは、取り込んだ版と同じ。入口が読む版と、marketplace.json が入れる commit */
export const PLUGIN_NOTE = "plugins/vicara/data/maynae-plugin.json", MARKET = ".claude-plugin/marketplace.json", MAYNAE_PLUGIN = "dist/claude-code/.claude-plugin/plugin.json";
export function checkPlugin(v: Vendor, root: string = ROOT): string[] {
  const read = (p: string): any => { try { return JSON.parse(readFileSync(join(root, p), "utf8")); } catch { return null; } };
  const note = read(PLUGIN_NOTE), row = read(MARKET)?.plugins?.find((x: { name?: string }) => x.name === "maynae"), out: string[] = [];
  if (note?.commit !== v.commit || !/^\d+\.\d+\.\d+$/u.test(note?.version ?? "")) out.push(`${PLUGIN_NOTE}: not the version taken in at ${v.commit.slice(0, 12)} (run --vendor again)`);
  if (row?.source?.sha !== v.commit) out.push(`${MARKET}: the maynae plugin is not at ${v.commit.slice(0, 12)} (run --vendor again)`);
  return out;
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
  const rc = cloneReached(clone, v);
  if (!rc) out.push(`vendor: maynae's tests did not pass at ${v.commit.slice(0, 12)}: ${lastFailed.slice(0, 5).join(" | ")}`);
  else if (JSON.stringify(rc) !== JSON.stringify(v.reached ?? {})) out.push(`vendor.reached are not the branches maynae's own tests reach at ${v.commit.slice(0, 12)} (run --vendor again)`);
  const pj = show(clone, v.commit, MAYNAE_PLUGIN), note = join(root, PLUGIN_NOTE);
  if (existsSync(note) && JSON.parse(pj ?? "{}").version !== JSON.parse(readFileSync(note, "utf8")).version) out.push(`${PLUGIN_NOTE}: not maynae's version at ${v.commit.slice(0, 12)} (run --vendor again)`);
  out.push(...cloneBareGates(clone, v));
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
    const rc = cloneReached(clone, v);
    if (!rc) { console.error(`maynae's tests did not pass at ${v.commit}: ${lastFailed.slice(0, 5).join(" | ")}`); return 2; }
    v.reached = rc;
    const pj = show(clone, v.commit, MAYNAE_PLUGIN);
    if (!pj) { console.error(`${MAYNAE_PLUGIN}: not found at ${v.commit}`); return 2; }
    writeFileSync(join(ROOT, PLUGIN_NOTE), JSON.stringify({ commit: v.commit, version: JSON.parse(pj).version }, null, 1) + "\n");
    const mk = join(ROOT, MARKET), m = JSON.parse(readFileSync(mk, "utf8"));
    m.plugins.find((x: { name?: string }) => x.name === "maynae").source.sha = v.commit;
    writeFileSync(mk, JSON.stringify(m, null, 2) + "\n");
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
    ...(pin.vendor ? [...checkVendor(pin.vendor), ...checkPlugin(pin.vendor), ...(clone ? checkVendorClone(pin.vendor, clone) : [])] : [])];
  for (const b of bad) console.log(`red: ${b}`);
  const vs = pin.vendor ? `; ${Object.keys(pin.vendor.files).length} taken-in files at ${pin.vendor.commit.slice(0, 12)}` : "";
  console.log(bad.length ? `${bad.length} problem(s)` : `ok: ${pin.files.length} files at maynae ${pin.commit.slice(0, 12)}${vs}${clone ? " (clone checked)" : ""}`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) process.exitCode = main();
