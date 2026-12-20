// Do the gates that are declared actually write lines to the ledger? (P4, 2026-11-16: rewritten from check_wiring.py)
// **宣言した器が、実際に台帳へ行を書いているか。**（P4、2026-11-16: check_wiring.py を書き直した）
//
// 発見者: 独立レビュー（2026-09-03）——「**`pr-guard` は 2026-08-31T08:24 を最後に、
//   一度も走っていません**」。台帳を全数走査して見つけた。
//   原因は**走る実体が作業ツリーそのもの**だったこと —— `installLocation` が
//   `<リポジトリの作業ツリー>` を指しており、**そこで `git checkout` すると
//   生きている配線が書き換わる**。3日間、`pr-guard.py` の入る前の枝に乗っていた。
//   **その間に PR #257 が門を通らずに作られ、マージされた。**
//   記録は在ったが、門は読んでいない —— **記録が在ることと、門が働くことは別。**
//
// **この器の限界を先に書く。**（2026-09-03）
//   見られるのは「**いま配線が正しいか**」だけで、「**過去に外れていたか**」は見られない。
//   実際、`installLocation` を直した直後にこの器を走らせると
//   **「配線が外れた器: 0本」**と出る —— 3日間の事故は、直したあとでは映らない。
//   → **事故そのものは台帳の「止まった日」でしか読めない。**
//     器は「止まっている器」を必ず名前で出す（0本でも `沈黙 N本` を出す）ので、
//     **人が見れば気づける**。だが**機械が事故を止めることはできていない。**
//
// **沈黙は「起きなかった」と見分けが付かない**（族 I-23）。
// `pr-guard` の沈黙は「PR を立てなかった」と同じ見え方をして、**3日気づかなかった**。
//
// **代理指標ではない。** 台帳から直に導ける ——
// 「宣言されているか」は `hooks/registry.json`、「書いたか」は `guard.jsonl`。
//
//     node plugins/vicara/scripts/check_wiring.mts
//       → `沈黙している器: N本 / M本`
//
//   **Differences from Python** (the same inputs were run through check_wiring.py and this file; only these differ):
//   **Python との違い**（同じ入力を check_wiring.py とこの file に流して突き合わせた。違うのは次だけ）:
//   - The installed copy is found by ci_local.mts's installRoot / pickInstall (imported, not copied: they were the copy of this file's
//     install_root / pick_install). Where a file is broken, the words of the stop differ: known_marketplaces.json that is not JSON or not
//     a dict, an installLocation that is not a str. A settings.json that is JSON but not a dict (or not UTF-8) reads as no marks here;
//     Python stopped (AttributeError) or read it the same way.
//   - 配布先は ci_local.mts の installRoot・pickInstall で引く（写さず import する。あちらがこの file の install_root・pick_install の写しだった）。
//     file が壊れているときの止まり方の文面は違う（JSON でない・dict でない known_marketplaces.json、str でない installLocation）。
//     JSON だが dict でない（または UTF-8 でない）settings.json は、ここでは印なしと読む（Python は AttributeError で止まるか、同じく印なし）。
//   - Where Python stops on an exception, stderr gets the last line of Python's traceback and rc is 1 (as cc_logs.mts does).
//   - Python が例外で止まる所は、traceback の最後の 1 行と同じ文を stderr に出して rc 1（cc_logs.mts と同じ）。
//   - The repo root is three folders above the real path of this file (node resolves links; Python used the path as called).
//   - repo の根はこの file の実の道から 3 つ上（node は link を解く。Python は呼ばれた道のまま）。
import { spawnSync } from "node:child_process";
import { closeSync, openSync, readSync, readdirSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  OSErr, PyError, cmpCp, cpSlice, crashed, dumps, exists, expanduser, isDir, loads, pr, pyDirname, pyJoin, pyStrip, pyTruthy, readText,
  sortedStr, typeName, type PyJ,
} from "../skills/ratchet-tools/scripts/cc_logs.mts";
import { hooksDir, installRoot, pickInstall } from "./ci_local.mts";

export { installRoot, pickInstall };

const SELF = fileURLToPath(import.meta.url);
const HERE = pyDirname(SELF);
//   `plugins/vicara/scripts` から**3つ上**がリポジトリの根
//   （2つ上と書いて `ops/plugins/...` を探し、0本になった。族 I-23）
export const ROOT = pyDirname(pyDirname(pyDirname(HERE)));

/** `registry.json` が宣言している器の名前。**行事をまたいで畳む** */
export function declared(root: string | null = null): Set<string> {
  const p = pyJoin(hooksDir(root || ROOT), "registry.json");
  const d = loads(readText(p));
  if (!(d instanceof Map)) throw new PyError("AttributeError", `'${typeName(d)}' object has no attribute 'items'`);
  const out = new Set<string>();
  for (const v of d.values()) {
    for (const m of dumps(v).matchAll(/([a-z0-9-]+)\.py/gu)) {
      if (m[1] !== "_base") out.add(m[1]);
    }
  }
  return out;
}

/** 台帳の道。**両方の置き場を見る**（`MAYNAE_STATE_DIR` が在ればそれも） */
export function ledgers(): string[] {
  const ds: string[] = [];
  if (process.env.MAYNAE_STATE_DIR) ds.push(process.env.MAYNAE_STATE_DIR);
  const st = process.env.XDG_STATE_HOME || pyJoin(expanduser(), ".local/state");
  ds.push(pyJoin(st, "ratchet"), pyJoin(st, "peer-review"));
  return ds.map((d) => pyJoin(d, "guard.jsonl")).filter((f) => exists(f));
}

/** One ledger line as Python reads it: [hook, at] of a dict, or null when json.loads fails. Plain lines go through JSON.parse first (the
 *  ledger is long); anything else is read as Python reads it /
 *  台帳の 1 行を Python と同じに読む（dict の [hook, at]。json.loads が落ちれば null）。ふつうの行は先に JSON.parse で見る（台帳は長い）。
 *  それ以外は Python と同じ読み方で読む */
function lineOf(line: string): [PyJ, PyJ] | null {
  try {
    const o: unknown = JSON.parse(line);
    if (o && typeof o === "object" && !Array.isArray(o)) {
      const h = (o as Record<string, unknown>).hook, at = (o as Record<string, unknown>).at;
      const plain = (x: unknown): boolean => x === undefined || x === null || typeof x === "string";
      if (plain(h) && plain(at)) return [(h ?? null) as PyJ, (at ?? null) as PyJ];
    }
  } catch { /* read below as Python reads it / 下で Python と同じに読む */ }
  let d: PyJ;
  try { d = loads(line); } catch { return null; }
  if (!(d instanceof Map)) throw new PyError("AttributeError", `'${typeName(d)}' object has no attribute 'get'`);
  return [d.get("hook") ?? null, d.get("at") ?? null];
}

/** The lines of a text file read a piece at a time, as readText(p, false).split("\n") gives them. The gate ledger passed 512 MiB on
 *  2026-12-20 and one string can no longer hold it (ERR_STRING_TOO_LONG). Pieces end at a newline byte, so a character is never cut /
 *  text file の行を少しずつ読む（readText(p, false).split("\n") と同じ行）。門の台帳が 2026-12-20 に 512 MiB を超え、1 本の文字列に
 *  入らなくなった。切れ目は改行の byte なので、字を割らない */
export function* textLines(p: string, chunk = 1 << 24): Generator<string> {
  let fd: number;
  try { fd = openSync(p, "r"); } catch (e) { throw new OSErr(e, p); }
  const dec = new TextDecoder("utf-8", { ignoreBOM: true });
  try {
    const buf = Buffer.alloc(chunk);
    let rest = Buffer.alloc(0);
    for (;;) {
      const n = readSync(fd, buf, 0, chunk, null);
      if (n === 0) break;
      const all = Buffer.concat([rest, buf.subarray(0, n)]);
      const cut = all.lastIndexOf(10);
      if (cut < 0) { rest = all; continue; }
      //   The newline goes with its piece, so a \r\n stays whole / 改行も前の切れに入れ、\r\n を割らない
      const lines = dec.decode(all.subarray(0, cut + 1)).replace(/\r\n?/g, "\n").split("\n");
      lines.pop();
      for (const l of lines) yield l;
      rest = Buffer.from(all.subarray(cut + 1));
    }
    for (const l of dec.decode(rest).replace(/\r\n?/g, "\n").split("\n")) yield l;
  } finally { closeSync(fd); }
}

/** 器ごとの、最後に書いた時刻。`[hook ごと, 全部の中でいちばん新しい時刻]`（str でない hook は鍵にならないが、時刻は数える） */
export function lastSeen(): [Map<string, string>, string | null] {
  const out = new Map<string, string>();
  let newest: string | null = null;
  for (const f of ledgers()) {
    for (const line of textLines(f)) {
      const r = lineOf(line);
      if (r === null) continue;
      const [h, at] = r;
      if (!pyTruthy(h) || !pyTruthy(at)) continue;
      if (Array.isArray(h) || h instanceof Map) throw new PyError("TypeError", `cannot use '${typeName(h)}' as a dict key (unhashable type: '${typeName(h)}')`);
      if (typeof at !== "string") throw new PyError("TypeError", `'>' not supported between instances of '${typeName(at)}' and 'str'`);
      if (typeof h === "string") {
        if (cmpCp(at, out.get(h) ?? "") > 0) out.set(h, at);
      }
      if (newest === null || cmpCp(at, newest) > 0) newest = at;
    }
  }
  return [out, newest];
}

/** **宣言されているのに、台帳のいちばん新しい日に書いていない器。**
 *
 *  **「一度も書いていない」と「最近書いていない」を分ける。**
 *    前者は配線されていないか、事象が一度も起きていない
 *    後者は**配線が外れた疑い**が濃い（他の器は書いているのに、これだけ止まった） */
export function silent(root: string | null = null): [string | null, string[], Map<string, string>] {
  const dec = declared(root);
  const [seen, last] = lastSeen();
  if (last === null) return [null, [...dec], new Map()];
  const newest = cpSlice(last, 0, 10);          // 台帳のいちばん新しい日
  const never = sortedStr([...dec].filter((h) => !seen.has(h)));
  const stale = sortedStr([...dec].filter((h) => seen.has(h) && cmpCp(cpSlice(seen.get(h)!, 0, 10), newest) < 0));
  return [newest, never, new Map(stale.map((h) => [h, seen.get(h)!]))];
}

/** os.path.splitext(f)[0] / os.path.splitext(f)[0] */
function splitextRoot(f: string): string {
  const i = f.lastIndexOf(".");
  return i > 0 && /[^.]/u.test(f.slice(0, i)) ? f.slice(0, i) : f;
}

/** **走る実体に、器のファイルが在るか。**
 *
 *  **沈黙は2通りに読める**（族 I-23）——「配線が外れた」と「事象が起きていない」。
 *  ファイルの在否で分かれる。**沈黙だけで断じない。**
 *  実測（2026-09-03）: 沈黙3本のうち、**配線に無いのは `pr-guard` 1本だけ**で、
 *  `payload-guard` と `review-recorder` は**在るのに書いていない**（事象が起きていない）。 */
export function present(loc: string): Set<string> {
  const d = hooksDir(loc);
  let names: string[];
  try { names = readdirSync(d); } catch (e) { throw new OSErr(e, d); }
  //   **`dispatch` は配り手そのもの。** `_base` と同じく器ではない
  //     （2026-09-03。旧 skill の実測: 宣言19本 ／ ファイル20本）
  //   TS の門（`.mts`、2026-10-26 から）も器
  const out = new Set(names.filter((f) => f.endsWith(".py") || f.endsWith(".mts")).map(splitextRoot));
  out.delete("_base");
  out.delete("dispatch");
  return out;
}

/** subprocess.run([...], capture_output=True, text=True).stdout or '' (git missing stops as Python does) /
 *  git が無ければ Python と同じく止まる */
function gitOut(args: string[], cwd?: string): string {
  const r = spawnSync("git", args, { cwd, encoding: "utf-8" });
  if (r.error) {
    const code = (r.error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" && cwd !== undefined && !isDir(cwd)) throw new OSErr(r.error, cwd);
    if (code === "ENOENT") throw new PyError("FileNotFoundError", "[Errno 2] No such file or directory: 'git'");
    throw new PyError("OSError", String(r.error.message));
  }
  return r.stdout || "";
}

/** **実体が `origin/main` と同じか。** 台帳を要らない判定なので、先に出す。 */
export function drift(loc: string | null): void {
  if (!loc) return;
  //   **実体が `origin/main` と同じか。**（2026-09-03。旧 skill の提案）
  //     この器は「**いま配線が正しいか**」しか見ていなかった。
  //     **追随を忘れると、実体が古いまま静かに戻る** —— 今日3回起きた形。
  //     代理指標ではない —— **2つの sha を直に比べている。**
  const lh = pyStrip(gitOut(["-C", loc, "rev-parse", "HEAD"]));
  const mh = pyStrip(gitOut(["rev-parse", "origin/main"], ROOT));
  if (lh && mh && lh !== mh) {
    pr(`**走る実体が origin/main と違う**: 実体 ${cpSlice(lh, 0, 12)} / origin/main ${cpSlice(mh, 0, 12)}`);
    pr(`  git -C ${loc} fetch origin && \\`);
    pr(`  git -C ${loc} checkout --detach origin/main`);
  }
}

/** A stop that is not a Python exception (a broken JSON file read by ci_local.mts): the same shape as crashed() /
 *  Python の例外でない止まり（ci_local.mts が読む壊れた JSON）。crashed() と同じ形で出す */
function crashedJs(e: Error): number {
  process.stderr.write(`Traceback (most recent call last):\n  (node: no Python frames)\n${e.name}: ${e.message}\n`);
  return 1;
}

export function main(): number {
  try {
    //   **走る実体を先に取る。**（2026-09-03。独立レビューの発見）
    //     もとは `declared()` に根を渡しておらず、**宣言は枝、ファイルは実体**
    //     という**2つの木を混ぜて**いた。
    //     **そしてずれたときが、この器がいちばん要る場面である** ——
    //     この器を作った当の事故（`pr-guard` が3日走らなかった）は
    //     **「枝には在り、実体には無い」**という形だった。
    //     偶然いま一致しているだけで、**その形をこの器は映せなかった。**
    let loc: string | null;
    try { loc = installRoot(); } catch (e) { if (e instanceof Error && !(e instanceof PyError)) return crashedJs(e); throw e; }
    //   **ずれの判定は、台帳を要らない。** 台帳の有無より**先に**出す
    //     （2026-09-04。**CI の機械には台帳が無い**ので、
    //       後ろに置くと「測れない」で降りて**この行が一度も出なかった** ——
    //       手元では台帳が在るので緑だった。**族 I-16「手元だけ通る」**）
    drift(loc);
    const [newest, never, stale] = silent(loc);
    if (newest === null) {
      //   **台帳が無いのは「壊れている」ではない。**（2026-09-04）
      //     フックが一度も走っていない機械（CI など）では、これが正常。
      //     **落とすと「配線が外れた」と読める** —— 沈黙と不在は別（族 I-23）
      pr("配線が外れた器: 測れない（台帳が無い）");
      return 0;
    }
    const sil = new Set([...never, ...stale.keys()]);
    if (loc === null) {
      pr(`走る実体が読めない: 沈黙 ${sil.size}本`);
      return 1;
    }
    const dec = declared(loc);
    const have = present(loc);
    const gone = sortedStr([...sil].filter((h) => !have.has(h)));
    const quiet = sortedStr([...sil].filter((h) => have.has(h)));
    pr(`配線が外れた器: ${gone.length}本 / ${dec.size}本（沈黙 ${sil.size}本のうち。残り ${quiet.length}本は在るのに書いていない）`);
    for (const h of gone) pr(`  **配線に無い**  ${h}（${cpSlice(stale.get(h) ?? "一度も", 0, 16)} で止まった。走る実体: ${loc}）`);
    for (const h of quiet) pr(`  在るが書いていない  ${h}（${cpSlice(stale.get(h) ?? "一度も", 0, 16)}）`);
    return 0;
  } catch (e) {
    if (e instanceof PyError) return crashed(e);
    throw e;
  }
}

//   Run main only when node was started with this file: import.meta.main where node has it; under `node -e` argv[1] is a plain argument,
//   not the program; else the real paths are compared (a link in the way, /var → /private/var, must not keep main from running) /
//   node がこの file で起こされたときだけ main を走らせる。import.meta.main が在ればそれ。`node -e` では argv[1] はただの引数。
//   それ以外は実の道で比べる（途中の link で main が走らないことが無いように）
function isEntry(): boolean {
  const m = (import.meta as { main?: unknown }).main;
  if (typeof m === "boolean") return m;
  if (process.execArgv.some((x) => /^(-e|-p|--eval|--print)(=|$)/u.test(x))) return false;
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(SELF); } catch { return false; }
}
if (isEntry()) process.exitCode = main();
