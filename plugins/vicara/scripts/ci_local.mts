// Before pushing, run **everything CI runs, here** (moved from scripts/ci_local.py to TypeScript, P4 bundle E, 2026-11-11; the Python file was removed the same day).
// 押す前に、**CI と同じものを手元で全部走らせる**（scripts/ci_local.py を TypeScript に移したもの。P4 の束 E、2026-11-11。Python の file は同じ日に消した）。
//
// **Not the same thing as `preflight.mts`** (`preflight.py` until 2026-11-14). That one checks a skill before it runs (SKILL.md and the environment variables of
// `runtime.json`). **This one is a mirror of CI.** (2026-08-24: written first under that name, overwriting the existing `preflight.py`
// without reading it. Restored. **Look before writing.**)
// **`preflight.mts`（2026-11-14 までは `preflight.py`）とは別物。** あちらは SKILL.md の展開と `runtime.json` の環境変数を見る、スキルの実行前の検査である。**こちらは CI の写し。**
// （2026-08-24。最初この名前で書いて、既にある `preflight.py` を読まずに上書きした。復元済み。**書く前に在るかを見ること。**）
//
// ## Why / なぜ
//   CI takes minutes and every failure makes the user wait. On 2026-08-24 two runs failed, **both of which could have failed here**
//   (#191 a stale mutation target: mutation testing not run here; #192 a fixed path in a document: that version's check_skill not run).
//   Both were "forgot to run", not difficulty, so it is made **impossible to forget**: stopped just before the push (push-guard reads the stamp).
//   CI は数分かかり、落ちるたびに利用者を待たせる。2026-08-24 に 2 本落とし、**どちらも手元で出せたものだった**（#191 変異の的が古い、
//   #192 文書に固定パス）。両方とも「走らせ忘れ」なので、**忘れられない形**にする —— 押す手前で止める（push-guard が印を読む）。
//
// ## What it runs / 何を走らせるか
//   **The stages are declared in maynae.json (or ratchet.json) at the repo root**; this runner holds only the stamp's form, the key and
//   "run the stages and stamp". Kinds: a command (`cmd`), `tests` (every test_*.py, test_*.js and test_*.ts), `mutations` (the TS entry
//   mutation/bin/run-mutation.ts of req-tools, --production) and `no_pycache` (not one `__pycache__`). `--fast` narrows the mutation test to the
//   difference from origin/main (the declaration's fast_env, the same as CI's MAYNAE_MUT_SINCE). **When narrowed, it says so.**
//   **段は repo 直下の maynae.json（か ratchet.json）が宣言する**。走らせ役は印の型・鍵・「段を走らせて印を押す」だけを持つ。
//   種類: 命令（cmd）・tests（test_*.py・test_*.js・test_*.ts を全部）・mutations（req-tools の mutation/bin/run-mutation.ts --production）・no_pycache
//   （`__pycache__` が 1 つも無いこと）。`--fast` は変異試験を origin/main との差分に絞る（宣言の fast_env。CI の MAYNAE_MUT_SINCE と同じ）。
//   **絞ったら、絞ったと出す。**
//
// ## **The limit of a mirror: what it cannot catch** / **写しの限界。これは捕まえられない**
//   The same stages on another machine. A check that depends on the machine (family I-16 "green only here": OrbStack running here and no
//   VM on CI; `tmutil` on macOS and not on ubuntu-latest) **does not show here**. All stages green here does not mean CI is green.
//   同じ段を違う機械で走らせているだけ。環境に依存する検査（族 I-16「手元だけ通る」）は写しでは出ない。**全段が緑でも CI は落ちうる。**
//
// ## What it does not do / 何をしないか
//   **It does not fix.** Fixing a failure quietly erases what failed. / **直さない。** 落ちたものを黙って直すと、何が落ちたかが消える。
//
// ## Use / 使い方
//     node ci_local.mts [--fast] [--jobs N] [--json] [--list] [--key] [--check-overlap]
//     exit 0 = all passed / 1 = something failed / 3 = another run's mutation mark is alive (or 2 for a bad argument)
//     終了コード 0=全部通った / 1=どれかが落ちた / 3=他の過程の変異走行の印が生きている（引数の誤りは 2）
//
// 発見者: 利用者 —— 「CI はチェックに時間がかかり待たせるので なるべく間違えないようにしたい」（2026-08-24）
//
// **Where it differs from ci_local.py** (each is in the report; the test checks the ones that show):
// **ci_local.py との違い**（全部を報告に書いた。出る所は試験が見る）:
//   - `python3` stages and the Python tests are started as `python3` from PATH (Python used its own interpreter, sys.executable).
//     python3 の段と Python の試験は PATH の `python3` で起こす（Python は自分の処理系 sys.executable で起こしていた）。
//   - The key comes from packages/core/src/content-key.ts (no fifth copy): a tree with 0 tracked files gives no key (Python gave the
//     sha256 of nothing), and a file name that is not UTF-8 is read as bytes (Python stopped with UnicodeDecodeError).
//     鍵は packages/core/src/content-key.ts から（5 本目の写しを作らない）: 追跡が 0 本の木は鍵なし（Python は空の sha256）、UTF-8 でない名前は
//     bytes のまま読む（Python は UnicodeDecodeError で止まった）。
//   - The installed copy is found by installRoot / pickInstall below (first a copy of check_wiring.py's install_root / pick_install;
//     since P4 bundle 8, 2026-11-16, check_wiring.mts imports these two, so there is one copy).
//     配布先は下の installRoot・pickInstall で引く（もとは check_wiring.py の install_root・pick_install の写し。P4 束 8、2026-11-16 から
//     check_wiring.mts がこの 2 つを import するので、写しは 1 つ）。
//   - run-guard's mutationPick is imported in this process (Python started node once per run); the glob is this run's state folder.
//     run-guard の mutationPick はこの process で読み込む（Python は node を 1 回起こした）。glob はこの走行の置き場。
//   - Stage children do not inherit NODE_TEST_CONTEXT (a nested node --test would report to the parent and exit 0 on a failure).
//     段の子に NODE_TEST_CONTEXT を渡さない（入れ子の node --test が親へ報告し、失敗しても 0 で出るため）。
//   - Output that is not UTF-8 is decoded with replacement characters (Python stopped with UnicodeDecodeError). `git` missing when reading
//     origin/main gives "" (Python stopped with FileNotFoundError after running every stage).
//     UTF-8 でない出力は置き換え文字で読む（Python は UnicodeDecodeError で止まった）。origin/main を読むとき git が無ければ ""（Python は全段を
//     走らせた後に FileNotFoundError で止まった）。
//   - The usage and help text of the arguments say ci_local.mts and are not wrapped by the terminal width; an exception's words differ.
//     引数の使い方と help の文は ci_local.mts と名乗り、端末の幅で折り返さない。例外の文面は違う。
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync,
  writeSync } from "node:fs";
import { constants as osConstants, cpus, hostname, loadavg, tmpdir } from "node:os";
import { basename, relative, sep } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contentKey as coreContentKey } from "../../../packages/core/src/content-key.ts";
import { part } from "../../../packages/core/src/mutation-parts.ts";
import { RUNNER, toolsDir } from "./req_tools.mts";
import { pyInt, PY_WS, stamp } from "../hooks/lib/gate.mts";
import { pyAbspath, pyDirname, pyExpanduser, pyIsdir, pyIsfile, pyJoin, pyNormpath, pyRealpath } from "../hooks/lib/_write_targets.mts";
//   The observe flag for named gates set for real use (settings env) does not reach any stage (2026-11-19 review, medium 3) /
//   本番の名指しの観測の旗（settings の env）を、どの段にも渡さない（2026-11-19 の査読 中3）
delete process.env.MAYNAE_OBSERVE_GATES;

type Env = Record<string, string | undefined>;
type Stage = { name: string; cmd?: string[]; kind?: string | null; ok?: number[]; contract?: string[]; [k: string]: unknown };
type Decl = { ci: { stages: Stage[]; fast_env?: Record<string, string> | null; [k: string]: unknown }; [k: string]: unknown };
type Step = { "段": string; rc: number; "通った": boolean; "秒": PyF; "尾": string };

export const HERE = pyDirname(fileURLToPath(import.meta.url));

/** Python's SystemExit(msg): the entry writes msg to stderr and exits 1 / Python の SystemExit(msg)。入口が stderr に書いて 1 で出る */
export class SystemExit extends Error {}

// ---- Python's formatting (the output must be the same as ci_local.py's) / Python の書式（出力を ci_local.py と同じにする） ----

/** A float for pyJson / pyStr: printed as Python prints a float (5.0, not 5) / Python の float として書く数（5 でなく 5.0） */
export class PyF { readonly v: number; constructor(v: number) { this.v = v; } }

const STRIP = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "gu");
/** str.strip() / str.strip() */
export const pyStrip = (s: string): string => s.replace(STRIP, "");
/** s[-n:] by code point / 符号位置で末尾 n 字 */
export const tailCp = (s: string, n: number): string => { const a = Array.from(s); return a.length > n ? a.slice(-n).join("") : s; };
/** f"{s:Ns}": padded with spaces to n code points, never cut / n 字（符号位置）まで空白で埋める。切らない */
export const padCp = (s: string, n: number): string => s + " ".repeat(Math.max(0, n - Array.from(s).length));

/** format(x, ".df"): the exact binary value rounded, an exact tie to even (JS toFixed sends ties up) /
 *  Python の format(x, ".df")。2 進の値をそのまま丸め、ちょうど半分は偶数へ（JS の toFixed は上へ） */
export function pyFixed(x: number, d: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  const neg = x < 0 || Object.is(x, -0);
  const [ip, fp] = Math.abs(x).toFixed(100).split(".");
  const keep = ip + fp.slice(0, d), rest = fp.slice(d);
  const up = rest[0] > "5" || (rest[0] === "5" && (/[1-9]/u.test(rest.slice(1)) || Number(keep[keep.length - 1]) % 2 === 1));
  const s = (BigInt(keep) + (up ? 1n : 0n)).toString().padStart(d + 1, "0");
  return (neg ? "-" : "") + (d ? s.slice(0, -d) + "." + s.slice(-d) : s);
}
/** round(x, d) / round(x, d) */
export const pyRound = (x: number, d: number): number => Number(pyFixed(x, d));

/** repr(float) / repr(float) */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [mant, expS] = x.toExponential().split("e");
  const exp = Number(expS), neg = x < 0 ? "-" : "", dg = mant.replace("-", "").replace(".", "");
  if (exp < -4 || exp >= 16) {
    return neg + (dg.length > 1 ? dg[0] + "." + dg.slice(1) : dg) + "e" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
  }
  if (exp >= dg.length - 1) return neg + dg + "0".repeat(exp - dg.length + 1) + ".0";
  if (exp >= 0) return neg + dg.slice(0, exp + 1) + "." + dg.slice(exp + 1);
  return neg + "0." + "0".repeat(-exp - 1) + dg;
}

/** repr() of a JSON-like value (str, list, dict, None, True, int, PyF) / JSON の形の値の repr() */
export function pyRepr(v: unknown): string {
  if (v instanceof PyF) return floatRepr(v.v);
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : floatRepr(v);
  if (typeof v === "string") {
    const q = v.includes("'") && !v.includes('"') ? '"' : "'";
    let out = "";
    for (const ch of v) {
      const c = ch.codePointAt(0)!;
      if (ch === "\\" || ch === q) out += "\\" + ch;
      else if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else if (c < 0x20 || (c >= 0x7f && c <= 0xa0)) out += "\\x" + c.toString(16).padStart(2, "0");
      else out += ch;
    }
    return q + out + q;
  }
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + Object.entries(v as object).map(([k, x]) => pyRepr(k) + ": " + pyRepr(x)).join(", ") + "}";
}
/** str() as an f-string prints it: a str as is, everything else as repr / f 文字列の str()（文字列はそのまま、ほかは repr） */
export const pyStr = (v: unknown): string => (typeof v === "string" ? v : pyRepr(v));

/** json.dumps(v, ensure_ascii=False[, indent=n]) / Python の json.dumps（ensure_ascii=False、indent も） */
export function pyJson(v: unknown, indent?: number, level = 0): string {
  const fl = (x: number): string => (Number.isNaN(x) ? "NaN" : x === Infinity ? "Infinity" : x === -Infinity ? "-Infinity" : floatRepr(x));
  if (v instanceof PyF) return fl(v.v);
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : fl(v);
  if (typeof v === "string") return JSON.stringify(v);
  const arr = Array.isArray(v);
  const items = arr ? (v as unknown[]).map((x) => pyJson(x, indent, level + 1))
    : Object.entries(v as object).map(([k, x]) => JSON.stringify(k) + ": " + pyJson(x, indent, level + 1));
  const [o, c] = arr ? ["[", "]"] : ["{", "}"];
  if (!items.length) return o + c;
  if (indent === undefined) return o + items.join(", ") + c;
  const pad = "\n" + " ".repeat(indent * (level + 1));
  return o + pad + items.join("," + pad) + "\n" + " ".repeat(indent * level) + c;
}

// ---- The declaration / 宣言 ----

//   The names of the declaration (the same as CONFIG_NAMES in hooks/branch-guard.mts; the new name first, renamed 2026-10-26) /
//   宣言の名前（hooks/branch-guard.mts の CONFIG_NAMES と同じ。新しい名前を先に。2026-10-26 の改名）
export const CONFIG_NAMES = ["maynae.json", "ratchet.json"] as const;

/** The nearest folder upward holding a declaration (maynae.json or ratchet.json) is the repo's root; null when none (20 steps) /
 *  宣言を持つ最も近い上位を repo の根とする。無ければ null（20 段まで） */
export function findRoot(start: string | null = null): string | null {
  let d = pyAbspath(start || process.cwd());
  for (let i = 0; i < 20; i++) {
    if (CONFIG_NAMES.some((n) => pyIsfile(pyJoin(d, n)))) return d;
    const nd = pyDirname(d);
    if (nd === d) break;
    d = nd;
  }
  return null;
}

/** Read the declaration. **A wrong shape stops** (nothing is guessed) / 宣言を読む。**形が違えば落ちる**（推測で補わない） */
export function loadDecl(root: string): Decl {
  const hit = CONFIG_NAMES.map((n) => pyJoin(root, n)).filter(pyIsfile);
  if (hit.length > 1) throw new SystemExit(`maynae.json と ratchet.json が両方ある（${root}）。どちらかに`);
  const p = hit[0];
  const d = JSON.parse(readFileSync(p, "utf-8")) as Decl;
  //   **The stages may sit under `ci_local`** (2026-12-20, the owner's decision): push-guard (maynae's code) asks for this runner's stamp
  //   only in a tree whose settings have `ci`. A repo whose push and merge are gated by GitHub's check keeps its stages under
  //   `ci_local`, so the runner still runs them (side by side with GitHub for a while) without push-guard asking for the stamp /
  //   **段は `ci_local` に置いてもよい**（2026-12-20、オーナーの決め）: push-guard（maynae のコード）は設定に `ci` が在る木でだけ、この走らせ役の
  //   印を求める。push と合流を GitHub の検査で通す repo は段を `ci_local` に置き、走らせ役は（しばらく GitHub と並べて）走らせ、push-guard は印を求めない
  if (d.ci !== undefined && d.ci_local !== undefined) throw new SystemExit(`ratchet.json: ci と ci_local が両方ある（${p}）。どちらかに`);
  if (d.ci === undefined && d.ci_local !== undefined) d.ci = d.ci_local as Decl["ci"];
  const ci = (d.ci || {}) as Decl["ci"];
  const stages = ci.stages;
  if (!Array.isArray(stages) || !stages.length) throw new SystemExit(`ratchet.json: ci.stages が無い（${p}）`);
  for (const s of stages) {
    if (!s || typeof s !== "object" || Array.isArray(s) || !("name" in s)) throw new SystemExit(`ratchet.json: 段に name が無い: ${pyRepr(s)}`);
    if (!("kind" in s) && !(Array.isArray(s.cmd) && s.cmd.length)) throw new SystemExit(`ratchet.json: 段 ${pyStr(s.name)} に cmd も kind も無い`);
    //   `contract` (the contract run of the tests stage, 2026-11-13): when written, a command; an empty or broken one would silently skip the run /
    //   contract（段「残してある試験」の契約試験の走り）: 書くなら命令の形。空や壊れた形を黙って「走らせない」と読まない
    if ("contract" in s && !(Array.isArray(s.contract) && s.contract.length >= 2 && s.contract.every((x) => typeof x === "string" && x)))
      throw new SystemExit(`ratchet.json: 段 ${pyStr(s.name)} の contract が命令の形でない（例: ["node", "plugins/vicara/tests/run_contract.mts"]）`);
  }
  return d;
}

function writeErr(msg: string): void { try { writeSync(2, msg + "\n"); } catch { /* nothing more to do / これ以上はできない */ } }

function resolveRoot(): string {
  const r = findRoot(process.env.MAYNAE_CI_ROOT || null) || findRoot(pyDirname(pyDirname(pyDirname(HERE))));
  if (r === null) {
    writeErr("ratchet.json が見つからない（cwd から上にも、器の上にも無い）。宣言の無い木では走らせない");
    process.exit(1);
  }
  return r;
}
export const ROOT: string = resolveRoot();
//   **Where the stages run**: the start-of-run copy of ROOT while main runs, else ROOT (2026-11-21, Exit Zero 3 E part 3: the stages ran on
//   the live tree for about 2 hours, and an edit undone before the end got a passing stamp for content that was never tested) /
//   **段が走る場所**: main の間は ROOT の走り始めの写し、それ以外は ROOT（2026-11-21、Exit Zero 3 の E の 3 本目: 段は生きた木で約 2 時間走り、
//   終わる前に戻した書き換えは、試していない中身に通った印を付けえた）
let WORK: string = ROOT;

/** The ignored node_modules folders of a tree, as paths relative to it: the copy links them instead of copying (copyRepo skips every
 *  node_modules; the type check reads packages/core/node_modules) / 木の無視された node_modules を、木からの道で返す。写しは写さずに道を張る
 *  （copyRepo はどの node_modules も写さない。型の検査は packages/core/node_modules を読む） */
export function linkedDirs(root: string): string[] {
  const r = spawnSync("git", ["-C", root, "ls-files", "-z", "-o", "-i", "--exclude-standard", "--directory"], { encoding: "utf-8", maxBuffer: 1 << 26 });
  if (r.error || r.status !== 0) return [];
  return (r.stdout || "").split("\0").map((x) => x.replace(/\/+$/u, "")).filter((x) => x && basename(x) === "node_modules");
}
function resolveDecl(): Decl {
  try { return loadDecl(ROOT); } catch (e) {
    if (e instanceof SystemExit) { writeErr(e.message); process.exit(1); }
    throw e;
  }
}
export const DECL: Decl = resolveDecl();

// ---- Printing / 刷る ----

//   **Do not hold progress back.** (2026-08-24) Writing to a file, Python held its output and **nothing showed for 11 minutes**.
//   **A tool that makes people wait and shows nothing while they wait is the worst.** say and the heartbeat interval live in `knobs` so a
//   test can catch what is printed and ring the heartbeat at once (Python's test replaced _CI.say and _CI.HEARTBEAT_S).
//   **進捗を溜め込まない。**（2026-08-24 に踏んだ）**待たせる器が、待っている間なにも見せないのが、いちばん悪い。**
//   say と鼓動の間隔は knobs に置く（試験が刷られた行を受け取り、鼓動をすぐ鳴らせるように。Python の試験は _CI.say と _CI.HEARTBEAT_S を差し替えた）。
//   HEARTBEAT_S: the interval of the heartbeat (too short fills the record, too long looks stopped) / 鼓動の間隔
//   POLL_S: how often the reader is checked; it wakes even with no line, **so a silent child still gets a heartbeat** /
//   読む係を覗く間隔。行が来なくても目を覚ますので、**黙ったままでも鼓動が出る**
export const knobs = {
  say: (...a: unknown[]): void => { process.stdout.write(a.map(pyStr).join(" ") + "\n"); },
  HEARTBEAT_S: 20,
  POLL_S: 0.25,
};
const say = (...a: unknown[]): void => knobs.say(...a);

// ---- The installed copy / 配布物 ----

/** **Pick, among the places holding ratchet, the one that is enabled** (first a copy of check_wiring.py's pick_install, 2026-09-26; check_wiring.mts imports it). The first
 *  in the list once won and a stopped copy kept being read; `vicara@<name>` true in enabledPlugins wins. Only when no mark can be read,
 *  the first one as before; a mark present with no enabled ratchet gives null (not the first) /
 *  **ratchet を持つ置き場のうち、有効になっているものを選ぶ**（もとは check_wiring.py の pick_install の写し。check_wiring.mts が import する）。有効の印が 1 つも読めないときだけ先頭から。
 *  印は在るのに有効が無ければ null（先頭に落ちない） */
/** **The hooks folder inside a copy.** The old name plugins/ratchet was also looked at for one version after the rename (2026-11-17) and is no longer (0.65.41) /
 *  **写しの中の門の folder。** 改名（2026-11-17）の後 1 版だけ旧い名前 plugins/ratchet も見ていた。0.65.41 で外した */
export function hooksDir(loc: string): string {
  return pyJoin(loc, "plugins", "vicara", "hooks");
}

export function pickInstall(marketplaces: unknown, enabled: unknown, hasHooks: (loc: string) => boolean): string | null {
  if (!marketplaces || typeof marketplaces !== "object" || Array.isArray(marketplaces)) throw new TypeError("marketplaces is not a dict");
  if (!enabled || typeof enabled !== "object" || Array.isArray(enabled)) throw new TypeError("enabledPlugins is not a dict");
  const en = enabled as Record<string, unknown>;
  const cands: [string, string][] = [];
  for (const [k, v] of Object.entries(marketplaces as Record<string, unknown>)) {
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const loc = (v as Record<string, unknown>).installLocation;
    if (!loc) continue;
    if (typeof loc !== "string") throw new TypeError("installLocation is not a str");
    if (hasHooks(loc)) cands.push([k, loc]);
  }
  const on = cands.filter(([k]) => en[`vicara@${k}`] === true);
  if (on.length) return on[0][1];
  if (Object.keys(en).some((x) => x.startsWith("vicara@"))) return null;
  return cands.length ? cands[0][1] : null;
}

/** **Where the running copy lives** (first a copy of check_wiring.py's install_root; check_wiring.mts imports it): MAYNAE_INSTALL_ROOT (the mouth tests use), else
 *  known_marketplaces.json with enabledPlugins of settings.json. Throws when a file is broken (the caller counts it as "仕組み") /
 *  **走る実体の置き場**（もとは check_wiring.py の install_root の写し。check_wiring.mts が import する）。MAYNAE_INSTALL_ROOT（試験が差し替える口）か、known_marketplaces.json と
 *  settings.json の enabledPlugins。file が壊れていれば投げる（呼ぶ側が「仕組み」と数える） */
export function installRoot(): string | null {
  const env = process.env.MAYNAE_INSTALL_ROOT;
  if (env) return pyIsdir(hooksDir(env)) ? env : null;
  const p = pyExpanduser(pyJoin("~", ".claude", "plugins", "known_marketplaces.json"));
  if (!existsSync(p)) return null;
  const d = JSON.parse(readFileSync(p, "utf-8"));
  let en: unknown;
  try {
    const s = JSON.parse(readFileSync(pyExpanduser(pyJoin("~", ".claude", "settings.json")), "utf-8"));
    en = (s && typeof s === "object" && !Array.isArray(s) ? (s as Record<string, unknown>).enabledPlugins : undefined) || {};
  } catch { en = {}; }
  return pickInstall(d, en, (loc) => pyIsdir(hooksDir(loc)));
}

/** **The version of the installed copy** (2026-09-15, ①1b), as [sha, null] / [null, "仕組み"] (the mechanism cannot be read: no copy,
 *  a broken file) / [null, "版"] (the copy is there but its version cannot: not a git tree, no git). **The value stays in one domain**
 *  (a sha or null) and the reason goes to its own field. **Nothing is thrown** (this is called while the stamp is written; throwing
 *  there loses up to 49 minutes of CI) /
 *  **いま導入されている配布物の版。**値の欄は sha か null の 1 つの領域に保ち、理由は別の欄へ。**例外を外へ出さない**（印を書く所で呼ぶので、
 *  ここで上がると CI を全部走らせた後に印が書かれない） */
export function distributedSha(): [string | null, string | null] {
  let loc: string | null;
  try { loc = installRoot(); } catch { return [null, "仕組み"]; }
  if (!loc) return [null, "仕組み"];
  //   From here on "the copy is there"; unreadable means "版" / ここから先は「配布先は在る」。読めなければ「版」
  const r = spawnSync("git", ["-C", loc, "rev-parse", "HEAD"], { encoding: "utf-8", stdio: ["inherit", "pipe", "pipe"] });
  if (r.error) return [null, "版"];
  const sha = pyStrip(r.stdout ?? "");
  return sha ? [sha, null] : [null, "版"];
}

//   **The gates' path.** One spelling (the counting and the advice must not disagree) / **門の道。**綴りを 1 箇所にする
export const GATE = "plugins/vicara/hooks";

/** **The lag in 4 numbers**: [behind, gate, replaced, total]; null where it cannot count (no default, family I-23). behind and gate say
 *  "how many decisions are missing", replaced and total "how much of what runs is old"; one alone cannot decide (2026-09-21: 3 behind / 2
 *  gate, but 19 of 23 replaced). **total always comes with replaced** (N-49). `run` is the mouth a test replaces: a fake git keeps the
 *  check off the machine and off the copy (a fixed 5330d82..bad1083 was red in every mutation copy, which has no history) /
 *  **遅れを 4 つの数で言う。**数えられなければ null（既定に落ちない）。全数を必ず一緒に返す。`run` は試験が差し替える口（偽の git で、台にも写しにも依らない） */
export function gateCounts(a: string, b: string, root: string | null = null, run: ((cmd: string[]) => string) | null = null):
  [number | null, number | null, number, number] {
  const r0 = root || ROOT;
  const out = (cmd: string[]): string => {
    if (run !== null) return run(cmd);
    const x = spawnSync(cmd[0], cmd.slice(1), { cwd: r0, encoding: "utf-8", stdio: ["inherit", "pipe", "pipe"], maxBuffer: 1 << 30 });
    return x.error ? "" : (x.stdout || "");
  };
  const num = (cmd: string[]): number | null => { const s = pyStrip(out(cmd)); return /^[0-9]+$/u.test(s) ? Number(s) : null; };
  const lines = (cmd: string[]): number => out(cmd).split(/\r\n|\r|\n/u).filter((x) => pyStrip(x)).length;
  return [num(["git", "rev-list", "--count", `${a}..${b}`]),
    num(["git", "rev-list", "--count", `${a}..${b}`, "--", GATE]),
    lines(["git", "diff", "--name-only", a, b, "--", GATE]),
    lines(["git", "ls-tree", "-r", "--name-only", b, "--", GATE])];
}

/** **The lag as one string. Only this holds the advice's words** (2026-09-21: "advice, not a report"). The breakdown of what runs is
 *  added only when the gates moved ("0 of 23" would make the denominator the subject again). No git here: give fake numbers and read
 *  the string as is /
 *  **遅れの内訳を 1 本の文字列にする。進言の文面はここだけが持つ。**実体の内訳は門が動いたときだけ添える。git を呼ばない（偽の数で確かめられる） */
export function driftTail(behind: number | null, gate: number | null, changed: number | null = null, total: number | null = null): string {
  if (gate === null || !behind) return "";
  let t = `。うち**門（hooks）に関わるのは ${gate} 本**` + (gate ? "　→ **更新の値打ちが在る**" : "　→ **急がない**（門は動いていない）");
  if (gate && total) t += `（**実体は ${total} 本中 ${pyStr(changed)} 本が差し替わる**）`;
  return t;
}

/** **The contents now** as one key (committed and not): the key of packages/core/src/content-key.ts (**no fifth copy**, family I-42).
 *  The same contents give the same key whether committed or not /
 *  **いまの中身**を 1 つの印にする（packages/core の鍵。**5 本目を作らない**）。中身が同じなら、コミットしてもしなくても同じ印 */
export const contentKey = (root: string): string | null => coreContentKey(root);

/** **What the machine was waiting on** (2026-09-01): load, CPU count, and the cumulative page counters of vm_stat (**cumulative since
 *  boot**: only the difference before/after says anything about a run), the disk of iostat. What cannot be read is left out or null,
 *  **never guessed** /
 *  **そのとき機械が何を待っていたか。**Pageouts・Swapouts は起動以来の累積なので、走行の前後で差を取る。取れないものは入れないか null（推測で埋めない） */
export function machine(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  try {
    out.load = loadavg().map((x) => new PyF(x));
    out.cpu = cpus().length || null;
  } catch { out.load = null; out.cpu = null; }
  const vm = spawnSync("vm_stat", [], { encoding: "utf-8", timeout: 10_000, stdio: ["inherit", "pipe", "pipe"] });
  if (!vm.error && vm.status !== null) {
    for (const ln of (vm.stdout || "").split("\n")) {
      const m = /^(Pages free|Pageouts|Swapouts):\s+(\d+)/u.exec(pyStrip(ln));
      if (m) out[m[1].replace(/ /gu, "_").toLowerCase()] = Number(m[2]);
    }
  }
  //   **macOS only** (2026-12-14): on Linux `iostat -d -c 1` means "every 1 second, forever", so each call waited out its 15 seconds;
  //   main calls this twice, and every main test took 30 s on GitHub's runner (the row hit its 300 s limit) /
  //   **macOS だけ**: Linux の `iostat -d -c 1` は「1 秒ごとに止まらず」の意味で、毎回 15 秒の上限まで待った（main で 2 回 → GitHub で試験 1 本 30 秒）
  const io = process.platform === "darwin"
    ? spawnSync("iostat", ["-d", "-c", "1"], { encoding: "utf-8", timeout: 15_000, stdio: ["inherit", "pipe", "pipe"] })
    : null;
  if (io && !io.error && io.status !== null) {
    const tail = (io.stdout || "").split("\n").filter((x) => pyStrip(x));
    if (tail.length) {
      const f = pyStrip(tail[tail.length - 1]).split(new RegExp(`[${PY_WS}]+`, "u"));
      if (f.length >= 3) { out.disk_tps = f[1]; out.disk_mbs = f[2]; }
    }
  }
  return out;
}

/** **When the machine last went to sleep**, in seconds since the epoch (2026-12-14: on the new machine, three red runs of 80 to 127
 *  minutes were runs that slept on the way, about every 16 minutes; the stage that lay across a sleep hit its row limit and printed
 *  "rc=1, failed tests: []"). macOS keeps it in `kern.sleeptime` ("{ sec = N, usec = M } date"). null where it cannot be read
 *  (Linux has no such key): **no guess** /
 *  **機械が最後に眠った時刻**（エポック秒）。新しい機械で赤になった 80〜127 分の 3 回は、走行中に約 16 分ごとに眠った回だった。
 *  macOS は `kern.sleeptime` に持つ。読めない所（Linux）は null で、推測しない */
export function lastSleepSec(read: () => string | null = readSleepTime): number | null {
  const s = read();
  const m = s === null ? null : /sec\s*=\s*(\d+)/u.exec(s);
  return m ? Number(m[1]) : null;
}
function readSleepTime(): string | null {
  const r = spawnSync("sysctl", ["-n", "kern.sleeptime"], { encoding: "utf-8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"] });
  return r.error || r.status !== 0 ? null : (r.stdout || "");
}

/** Where main reads the sleep time; a test swaps `read` (no fake value in the environment) / main が眠りの時刻を読む口。試験は read を差し替える */
export const sleepProbe: { read: () => string | null } = { read: readSleepTime };

/** **Did the machine sleep after `startSec`?** Returns the last sleep's seconds if it came after the start, else null. A sleep before the
 *  start, or a machine that cannot tell, is null: only a sleep that was read counts /
 *  **始めの後に眠ったか。**眠りが始めより後なら、その秒を返す。始めより前の眠りや、読めない機械は null（読めた眠りだけを数える） */
export function sleptSince(startSec: number, read: () => string | null = readSleepTime): number | null {
  const t = lastSleepSec(read);
  return t !== null && t >= startSec ? t : null;
}

/** **Keep the machine awake while this process lives** (2026-12-14): `caffeinate -i -s -w <pid>` ends by itself when this process ends.
 *  Where there is no caffeinate (Linux), nothing happens. A closed lid on battery can still sleep: `sleptSince` names that run /
 *  **この過程が生きている間、機械を眠らせない。**`-w` で、この過程が終われば caffeinate も終わる。caffeinate の無い所では何もしない。
 *  電池で蓋を閉じれば、それでも眠りうる（その回は sleptSince が名指しする） */
export function keepAwake(): void {
  if (process.platform !== "darwin") return;
  try {
    const p = spawn("caffeinate", ["-i", "-s", "-w", String(process.pid)], { stdio: "ignore", detached: true });
    p.on("error", () => { /* no caffeinate: run as before / 無ければ今までどおり */ });
    p.unref();
  } catch { /* as above / 同上 */ }
}

/** **Lines shown even for a stage that passed** (2026-09-28): a passed stage keeps no full output, so the count of targets settled by a
 *  short script was lost in PR #8's full run / **通った段でも画面に写す行**（通った段は全文を残さない） */
export function passedNotes(out: string | null): string[] {
  return (out || "").split("\n").filter((x) => x.includes("短い台本") || x.includes("事前確認")).map(pyStrip);
}

/** **Where the stamp lives.** Never write a path starting with `~` as text (2026-08-24: CI's first stage failed this very tool for a
 *  home-relative fixed path); built, it points to the same place / **印の置き場。**字面で `~` から始まる道を書かない（組み立てれば同じ場所） */
export function stampPath(): string {
  const st = process.env.MAYNAE_STATE_DIR
    || pyJoin(process.env.XDG_STATE_HOME || pyJoin(pyExpanduser("~"), ".local", "state"), "ratchet");
  return pyJoin(st, "ci-local.json");
}

/** **The output of a failed stage, uncut, into a file** (2026-09-01): the screen keeps 600 characters and the stamp 400, and a failure's
 *  cause was past the cut (29 minutes lost re-running one target). null when it cannot write /
 *  **落ちた段の出力を、切らずにファイルへ落とす。**書けなければ null */
export function dumpFull(name: unknown, out: string | null): string | null {
  try {
    const st = pyDirname(stampPath());
    mkdirSync(st, { recursive: true });
    const safe = Array.from(pyStr(name).replace(/[^A-Za-z0-9_.-]/gu, "_")).slice(0, 60).join("");
    //   The pid in the name (2026-12-15): two runs at once wrote one file and each read the other's failure / 名に PID（2 本同時に走ると互いの記録を上書きした）
    const fp = pyJoin(st, `ci-${process.pid}-${safe}.log`);
    writeFileSync(fp, out || "", "utf-8");
    return fp;
  } catch { return null; }
}

//   **The forecast keeps a formula, not a result** (results alone missed three times). One mutation runs the contract test once, in
//   parallel. Measured 2026-09-21: 213 targets × 104 s ÷ 8 = 46 minutes against **80 measured**; the rest is making and clearing the
//   copies, so that ratio is multiplied in /
//   **見込みの式。結果ではなく式を持つ。**実測（2026-09-21）: 的 213 × 契約 104 秒 ÷ 8 並列 = 46 分に対し **実測 80 分**。差は写しの用意と後片づけ。その比を掛ける
export const MUT_OVERHEAD = 1.7;

/** **The forecast of the mutation test, in seconds.** null when any material is missing (**not guessed**) /
 *  **変異試験の見込み（秒）。**材料が 1 つでも欠けたら null（**推測で埋めない**） */
export function mutationForecast(targets: number | null, contractSecs: number | null, jobs: number | null): number | null {
  if (!targets || !contractSecs || !jobs) return null;
  return targets * contractSecs / jobs * MUT_OVERHEAD;
}

const normNl = (s: string): string => s.replace(/\r\n?/gu, "\n");
const rcOf = (status: number | null, signal: NodeJS.Signals | null): number =>
  status !== null ? status : -((signal && (osConstants.signals as Record<string, number>)[signal]) || 1);

/** **The state folder of this run's stages** (2026-12-15): the stages get their own MAYNAE_STATE_DIR, XDG_STATE_HOME and NODE_COMPILE_CACHE,
 *  made at the start of a run and removed at its end. The isolation check ("the tests did not touch the real ledger") fingerprints the
 *  state folder; another session's node wrote its compile cache into the shared one and turned it red (2026-12-10), so the rule was "no node
 *  anywhere during CI". With a folder per run, other sessions and another CI run do not touch it. null outside a run (tests call run() directly) /
 *  **この走行の段の状態の置き場**（2026-12-15）: 段には専用の MAYNAE_STATE_DIR・XDG_STATE_HOME・NODE_COMPILE_CACHE を渡す。走行の始めに作り、終わりに消す。
 *  隔離の検査は状態の置き場の指紋を取る。共有の置き場に別のセッションの node が控えを書いて赤にした（12-10）ので「CI の間はどこでも node 禁止」だった。
 *  走行ごとの置き場なら、別のセッションも別の CI も触らない。走行の外では null（試験は run() を直に呼ぶ）。
 *  RUN_STATE は親の folder で、下に state・xdg・node-compile-cache を並べる。控えを状態の置き場の中に置くと、隔離の検査が
 *  控えの増えたのを「貫通」と読む（2026-12-15 の最初の 2 回の CI で踏んだ）/ RUN_STATE is a parent: state, xdg and the compile
 *  cache sit side by side, so the cache is never inside the folder the isolation check fingerprints */
export let RUN_STATE: string | null = null;
export function runStateEnv(): Env {
  if (!RUN_STATE) return {};
  //   VICARA_CI_REAL_STATE: 大元の本物の置き場。隔離の検査は一時の置き場とこちらの両方を見る（env を読まずに本物へ直に書く漏れも
  //   見えるように。査読 F1）/ the parent's real state folder, so the isolation check also sees a leak that ignores the env
  return { MAYNAE_STATE_DIR: pyJoin(RUN_STATE, "state"), XDG_STATE_HOME: pyJoin(RUN_STATE, "xdg"),
    NODE_COMPILE_CACHE: pyJoin(RUN_STATE, "node-compile-cache"), VICARA_CI_REAL_STATE: stateDirOf() };
}

/** 走行の置き場の名前の頭（pid 入り）。死んだ pid の物は次の走行が掃く / the per-run folder's prefix, with the pid */
export const RUN_STATE_PREFIX = "ci-state-";
/** 合図や落ちたせいで残った、死んだ pid の置き場を消す。消した数を返す（査読 F3）/ remove per-run folders of dead pids */
export function sweepRunStates(dir: string = tmpdir()): number {
  let n = 0;
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return 0; }
  for (const f of names) {
    const m = new RegExp(`^${RUN_STATE_PREFIX}(\\d+)-`).exec(f);
    if (!m) continue;
    const pid = Number(m[1]);
    let alive = true;
    try { process.kill(pid, 0); } catch (e) { alive = (e as NodeJS.ErrnoException).code === "EPERM"; }
    if (alive) continue;
    try { rmSync(pyJoin(dir, f), { recursive: true, force: true }); n++; } catch { /* gone / 無い */ }
  }
  return n;
}
/** 走行の置き場を片づける: runs/ を本物の置き場へ写し、選び方ごとの上限で古い記録を消し、置き場を消す（査読 F2・F5）/
 *  copy runs/ back, trim each selection folder to its cap, remove the per-run folder. Returns a problem text or "" */
export function finishRunState(runState: string, realState: string): string {
  let problem = "";
  const runs = pyJoin(runState, "state", "runs");
  try {
    if (pyIsdir(runs)) {
      cpSync(runs, pyJoin(realState, "runs"), { recursive: true });
      const { keepFor, pruneList } = part("record"), gen = pyJoin(realState, "runs", "generic");
      for (const sel of pyIsdir(gen) ? readdirSync(gen) : []) {
        const d = pyJoin(gen, sel);
        if (!pyIsdir(d)) continue;
        for (const old of pruneList(readdirSync(d), keepFor(sel))) rmSync(pyJoin(d, old), { force: true });
      }
    }
  } catch (e) { problem = e instanceof Error ? e.message : String(e); }
  try { rmSync(runState, { recursive: true, force: true }); } catch { /* gone / 無い */ }
  return problem;
}

/** Run one stage (its body is runIn). ★ **Each stage gets its own temporary folder through TMPDIR, removed whole afterwards** (2026-09-28:
 *  one contract test made 497 temporary folders and left 342; at mutation scale $TMPDIR held about 1,000,000 entries, 3.6 GB). Returns
 *  [rc, output, seconds] /
 *  段を 1 つ走らせる（中身は runIn）。★ **段ごとに専用の一時の置き場を TMPDIR で渡し、終わったら丸ごと消す。** 返りは [rc, 出力, 秒] */
export async function run(cmd: string[], env: Env | null = null, cwd: string | null = null, beat: string | null = null): Promise<[number, string, number]> {
  const tmp = mkdtempSync(pyJoin(tmpdir(), "ratchet-ci-tmp-"));
  try {
    return await runIn(cmd, { ...runStateEnv(), ...(env || {}), TMPDIR: tmp + sep }, cwd, beat);
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore_errors / 無視 */ }
  }
}

/** Run one stage. **The whole output is kept as before.**
 *    beat = null     as before: silent until it ends (stdout, then stderr)
 *    beat = "name"   **streams, and every HEARTBEAT_S seconds says one line** (elapsed and the child's last line); a short stage never
 *                    reaches the interval, **only a long stage speaks**
 *  ★ The child gets PYTHONUNBUFFERED (else Python through a pipe holds its output, **and not one line comes until it ends**).
 *  ★★ **The heartbeat runs on the clock, not on arriving lines** (2026-09-23, qm's measurement: a child that hung silently for 35 minutes
 *  gave no heartbeat, the very moment one is needed most). No upper limit kills a stage yet — **no unmeasured number in the tool** (TODO) /
 *  段を 1 つ走らせる。**出力は今までどおり全部ためる。**beat が在れば流しながら鼓動を出す（子に PYTHONUNBUFFERED を渡す）。
 *  ★★ **鼓動は時計で出す。**行の到着に依らせない（黙ってハングした子でも鼓動が出る）。殺す上限は、まだ入れていない（測っていない数を器に置かない） */
async function runIn(cmd: string[], env: Env, cwd: string | null, beat: string | null): Promise<[number, string, number]> {
  const t0 = Date.now();
  const e: Env = { ...process.env, ...env };
  delete e.NODE_TEST_CONTEXT;
  //   **The contract test runs with the gates' Japanese words** (2026-10-02; the default is English) / 契約試験は日本語の門の文で走らせる
  if (!("MAYNAE_LANG" in e) || e.MAYNAE_LANG === undefined) e.MAYNAE_LANG = "ja";
  const where = cwd || WORK;
  if (beat === null) {
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: where, env: e as NodeJS.ProcessEnv, stdio: ["inherit", "pipe", "pipe"], maxBuffer: 1 << 30 });
    if (r.error) throw r.error;   // a missing program stops the run, as Python's FileNotFoundError did / Python と同じく止まる
    const out = normNl((r.stdout ? r.stdout.toString("utf-8") : "") + (r.stderr ? r.stderr.toString("utf-8") : ""));
    return [rcOf(r.status, r.signal), out, (Date.now() - t0) / 1000];
  }
  e.PYTHONUNBUFFERED = "1";
  return await new Promise<[number, string, number]>((resolve, reject) => {
    const p = spawn(cmd[0], cmd.slice(1), { cwd: where, env: e as NodeJS.ProcessEnv, stdio: ["inherit", "pipe", "pipe"] });
    let buf = "", pend = "", last = "";
    let nxt = t0 + knobs.HEARTBEAT_S * 1000;
    const tick = (): void => {
      if (Date.now() < nxt) return;
      const t = (Date.now() - t0) / 1000;
      say(`      … ${beat} ${pyFixed(t, 0).padStart(5)}秒  ${tailCp(last, 88) || "**まだ 1 行も出ていません**"}`);
      nxt = Date.now() + knobs.HEARTBEAT_S * 1000;
    };
    const line = (ln: string): void => { if (pyStrip(ln)) last = pyStrip(ln); tick(); };
    const feed = (s: string): void => {
      buf += s;
      pend = normNl(pend + s);
      //   A "\r" at the end may be the first half of "\r\n": wait for the next piece / 末尾の "\r" は "\r\n" の前半かもしれない。次を待つ
      let i: number;
      while ((i = pend.indexOf("\n")) >= 0) { line(pend.slice(0, i + 1)); pend = pend.slice(i + 1); }
    };
    const d1 = new StringDecoder("utf8"), d2 = new StringDecoder("utf8");
    p.stdout!.on("data", (b: Buffer) => feed(d1.write(b)));
    p.stderr!.on("data", (b: Buffer) => feed(d2.write(b)));
    const timer = setInterval(tick, knobs.POLL_S * 1000);   // **even when silent, it comes here** / 黙っていても、ここへ来る
    p.on("error", (err) => { clearInterval(timer); reject(err); });
    p.on("close", (code, signal) => {
      clearInterval(timer);
      const rest = d1.end() + d2.end();
      if (rest) feed(rest);
      if (pend) { line(pend); pend = ""; }
      resolve([rcOf(code, signal), normNl(buf), (Date.now() - t0) / 1000]);
    });
  });
}

//   **Run tests the way CI does** (2026-08-24): CI is `(cd "$(dirname $t)/.." && python3 "tests/$(basename $t)")`; without the same folder
//   14 stages failed with "no such file". **Copy the way of running, not only the words** /
//   **CI と同じ走らせ方をする。**置き場を揃えないと 14 段が「ファイルが無い」で落ちた。**写すなら、走らせ方まで写す**
export function testCwdAndArg(t: string): [string, string] {
  return [pyDirname(pyDirname(t)), pyJoin("tests", basename(t))];
}

const cpCompare = (a: string, b: string): number => {   // Python's sorted() on str: by code point / 符号位置の順
  const x = Array.from(a), y = Array.from(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d) return d;
  }
  return x.length - y.length;
};

/** Every `test_*.py`, and every `test_*.js` / `test_*.ts` (run with node, which strips the types). **Nothing is cut.** node_modules is
 *  not walked (2026-10-05: packages/core holds the type checker; other packages' test_* are not ours) /
 *  `test_*.py` と `test_*.js`・`test_*.ts` を全部拾う。**切らない。**node_modules の中は歩かない */
export function tests(root: string): [string[], string[]] {
  const py: string[] = [], js: string[] = [];
  const walk = (d: string): void => {
    let ents;
    try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; }
    const dirs: string[] = [];
    for (const x of ents) {
      if (x.isDirectory()) { if (x.name !== ".git" && x.name !== "node_modules") dirs.push(x.name); continue; }
      const f = x.name;
      if (f.startsWith("test_") && f.endsWith(".py")) py.push(pyJoin(d, f));
      else if (f.startsWith("test_") && (f.endsWith(".js") || f.endsWith(".ts"))) js.push(pyJoin(d, f));
    }
    for (const n of dirs) walk(pyJoin(d, n));
  };
  walk(root);
  return [py.sort(cpCompare), js.sort(cpCompare)];
}

// ---- 重い走行の枠（maynae の slot の写し）/ The slot for heavy runs (vendored from maynae) ----

type SlotMod = {
  acquire: (name: string, weight?: number, say?: (s: string) => void) => Promise<{ release: () => void; file: string | null }>;
  tickets: (dir: string) => { pid: number }[];
  slotDir: () => string;
};
const SLOT_PATH = pyNormpath(pyJoin(HERE, "..", "vendor", "maynae", "slot", "slot.ts"));
async function slotMod(): Promise<SlotMod | null> {
  if (!existsSync(SLOT_PATH)) return null;
  try { return await import(pathToFileURL(SLOT_PATH).href) as SlotMod; } catch { return null; }
}

/** 枠の札を持つ過程の PID（文字）。枠の道具が無ければ空 / PIDs holding a slot ticket (empty without the tool) */
export async function slotPids(): Promise<Set<string>> {
  const m = await slotMod();
  if (!m) return new Set();
  //   この機械の札だけ（別の機械の pid は生死が見えず、たまたま重なると生きた CI の印を飛ばす。査読 F4）/ this host's tickets only
  try { return new Set(m.tickets(m.slotDir()).filter((t) => t.host === hostname()).map((t) => String(t.pid))); } catch { return new Set(); }
}

/** 枠の札を取って待つ。枠の道具が無ければ待たずに進む（今までどおり番人だけ）/ Take a slot ticket and wait; without the tool, go on */
async function takeSlot(): Promise<() => void> {
  const m = await slotMod();
  if (!m) { say("  枠の道具が無い（番人だけで進む）"); return () => { /* none / 無い */ }; }
  const t0 = Date.now();
  const got = await m.acquire(`ci_local ${basename(ROOT)}`, 1, (s) => say("  " + s));
  if (Date.now() - t0 > 5000) say(`  枠が空くまで ${pyFixed((Date.now() - t0) / 1000, 0)} 秒待った`);
  return got.release;
}

// ---- The guard against overlapping runs / 重なりの番人 ----

export const HOOK = "ci_local";   // the ledger's `hook` field (not a hook, but it writes to a ledger, so it names itself) / 台帳の hook 欄

function stateDirOf(): string {
  return process.env.MAYNAE_STATE_DIR || pyJoin(process.env.XDG_STATE_HOME || pyJoin(pyExpanduser("~"), ".local", "state"), "ratchet");
}

/** **Its own ledger** `ci-overlap.jsonl`, one line. **Stopping and escaping are both kept.** Not guard.jsonl (2026-09-04: rules.json's
 *  points match the hooks' declarations one to one, and this is not a hook). A failure to write does not stop the run, but is said /
 *  **自分の台帳** `ci-overlap.jsonl` に 1 行足す。フックの台帳 guard.jsonl には書かない。書けなくても落とさない。ただし黙らない */
function ledger(decision: string, rule: string, extra: Record<string, unknown> | null = null): void {
  const log = process.env.MAYNAE_CI_OVERLAP_LOG !== undefined ? process.env.MAYNAE_CI_OVERLAP_LOG : pyJoin(stateDirOf(), "ci-overlap.jsonl");
  const row: Record<string, unknown> = { at: stamp(), event: "ci_local", hook: HOOK, pid: process.pid, decision, rule, ...(extra || {}) };
  try {
    mkdirSync(pyDirname(log), { recursive: true });
    appendFileSync(log, pyJson(row) + "\n", "utf-8");
  } catch (e) {
    say(`  台帳に書けなかった: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** **Raise its own mark before looking at the others** (2026-09-05). The form is the mutation mark's (`<tree>\n<PID>`); the name
 *  `mutation-run-ci-<tree key>-<PID>.txt` hits run-guard's glob `mutation-run*.txt`. **The PID is in the name** (with the tree key alone two
 *  processes of one tree wrote one file, and the one that stopped removed the other's mark). null when it cannot (counted as x_own_mark) /
 *  **自分の印を、他の印を見る前に立てる。**名に PID を入れる（木の鍵だけだと、同じ木の 2 過程が同じ印を書く）。立てられなければ null */
export function ownMarkStart(root: string, st: string): string | null {
  const key = createHash("sha256").update(pyRealpath(root)).digest("hex").slice(0, 12);
  const p = pyJoin(st, `mutation-run-ci-${key}-${process.pid}.txt`);
  try {
    writeFileSync(p, `${root}\n${process.pid}\n`, "utf-8");
  } catch (e) {
    say(`  自分の印を立てられなかった: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
  process.on("exit", () => ownMarkEnd(p));
  return p;
}

/** Remove its own mark; nothing when there is none (may be called twice) / 自分の印を消す。無ければ何もしない（2 度呼んでよい） */
export function ownMarkEnd(p: string | null): void {
  if (!p) return;
  try { unlinkSync(p); } catch { /* already gone / もう無い */ }
}

/** **When another process's mutation mark is alive, do not run** (2026-09-04: qm overlapped twice in one night; a rule is repeated, so the
 *  mechanism stops it, just before the run, in the same process). The judgement is run-guard's mutationPick, **borrowed, not copied**.
 *  **Its own mark first** (closes the 80-second window), then the others with skipPid = itself.
 *  The one escape: `MAYNAE_CI_OVERLAP=1`, and it is written down. Four exits, **all counted** (one line per run):
 *    clear (no mark) / allowed (a mark, passed by the escape) / deny (a mark, stopped: 3) / unjudged (run-guard not beside the tool, the
 *    state folder not visible, the judgement failed: not stopped). Returns 3 to stop, null to go on /
 *  **他の過程の変異走行の印が生きていれば、走らせない。**判定は run-guard の mutationPick を借りる。**見る前に自分の印を立てる。**
 *  逃げ道は MAYNAE_CI_OVERLAP=1 の 1 つで、使えば残す。出口は 4 つ、全部数える。止めるなら 3、通すなら null */
export async function overlapGuard(root: string): Promise<number | null> {
  //   **The path is beside the tool** (2026-09-08): run-guard lives in the plugin, not in the tree under test / **道は器の隣**
  const rgPath = pyNormpath(pyJoin(HERE, "..", "hooks", "run-guard.mts"));
  if (!existsSync(rgPath)) {
    //   **The fifth exit is counted too** / 5 つ目の出口も数える
    ledger("note", "ci_overlap_unjudged", { why: "run-guard not found", x_path: tailCp(rgPath, 60) });
    say(`  run-guard が器の隣に無い: ${rgPath}（止めない。数えた）`);
    return null;
  }
  //   **Look at the state folder once, first** (2026-09-04): a dead default folder makes the glob empty and "no run" looks the same as
  //   "looked at a dead folder". Not visible → unjudged, counted. Every row carries the folder and whether the env named it /
  //   **置き場を頭で 1 度見る。**見えなければ unjudged で数えて通す。全行に置き場と env の有無を写す
  const envSet = !!process.env.MAYNAE_STATE_DIR;
  const st = stateDirOf();
  const where: Record<string, unknown> = { x_state_dir: tailCp(st, 60), x_state_env: envSet };
  if (!pyIsdir(st)) {
    ledger("note", "ci_overlap_unjudged", { ...where, why: "state dir not visible" });
    say(`  印の置き場が見えない: ${st}（止めない。数えた）`);
    return null;
  }
  if (!envSet) say(`  MAYNAE_STATE_DIR 未設定。既定の置き場を見た: ${st}`);
  //   **Raise its own mark before looking** (the order matters: the other way the 80-second window returns) /
  //   **見る前に、自分の印を立てる。**（順序が要）
  const own = ownMarkStart(root, st);
  where.x_own_mark = !!own;
  let pick: [string, number, string] | null;
  try {
    const rg = await import(pathToFileURL(rgPath).href) as { mutationPick: (h: string | null, s: number, g: string) => [string, number, string] | null };
    //   **枠の札を持つ別の手元 CI の印は数えない**（2026-12-15）: 本数は枠が機械の測った上限に収め、段の状態の置き場は走行ごとに分かれる。
    //   札の無い CI（古い写し）には、今までどおり重ねない / Another local CI holding a slot ticket is not counted; one without a ticket still stops
    const ticketPids = await slotPids();
    //   無い folder は glob と同じく空と読む（例外にすると、上の「置き場が見えない」の確かめと同じ出口に流れ、その確かめが効かなくなる）
    const files = (pyIsdir(st) ? readdirSync(st) : []).filter((n) => n.startsWith("mutation-run") && n.endsWith(".txt")).sort();
    const counted = files.filter((n) => {
      if (!n.startsWith("mutation-run-ci-")) return true;
      try { return !ticketPids.has(pyStrip(readFileSync(pyJoin(st, n), "utf-8").split("\n")[1] ?? "")); } catch { return true; }
    });
    if (counted.length < files.length) where.x_slot_skipped = files.length - counted.length;
    pick = null;
    for (const n of counted) {
      pick = rg.mutationPick(root, process.pid, pyJoin(st, n));
      if (pick) break;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    ledger("note", "ci_overlap_unjudged", { ...where, why: Array.from(msg).slice(0, 120).join("") });
    say(`  印の判定ができなかった（止めない。数えた）: ${msg}`);
    return null;
  }
  if (!pick) {
    //   **A line for the passing road too** (the most common exit; without it a run that found nothing and a run that looked at a dead
    //   folder cannot be told apart) / **通した道にも 1 行**（いちばん多い出口）
    ledger("pass", "ci_overlap_clear", where);
    return null;
  }
  //   **Carry which process holds it** (2026-09-14) / 握っている過程も受け取る
  const [repo, age, pid] = pick;
  const markRow = { x_mark_repo: tailCp(pyStr(repo), 60), x_mark_age_min: new PyF(pyRound(age, 1)), x_mark_pid: pid };
  if (process.env.MAYNAE_CI_OVERLAP === "1") {
    ledger("pass", "ci_overlap_allowed", { ...where, ...markRow });
    say(`  **他の過程の印が生きている**（${pyStr(repo)}、${pyFixed(age, 0)}分前から、**PID ${pid || "不明"}**）。\`MAYNAE_CI_OVERLAP=1\` で通す —— 台帳に残した`);
    return null;
  }
  ledger("deny", "ci_overlap", { ...where, ...markRow });
  ownMarkEnd(own);                       // stopping: remove its own mark now (not at exit) / 止めるなら、自分の印はすぐ消す
  say("**他の過程の変異走行の印が生きている。重ねない。**");
  say(`  印: ${pyStr(repo)}（${pyFixed(age, 0)}分前から、**PID ${pid || "不明"}**）`);
  say("  重ねると相手の判定が乱れる（偽の赤＝timeout が「殺した」に見えて、生き残りが隠れる）。終わるのを待つこと。");
  say("  本当に重ねるなら `MAYNAE_CI_OVERLAP=1` を付ける（使った事実は台帳に残る）");
  return 3;
}

// ---- The arguments / 引数 ----

const USAGE = "usage: ci_local.mts [-h] [--fast] [--jobs JOBS] [--json] [--list] [--key] [--check-overlap]";
const HELP = `${USAGE}

押す前に、CI と同じものを手元で全部走らせる（段は repo 直下の maynae.json か ratchet.json）。preflight.mts とは別物。

options:
  -h, --help       show this help message and exit
  --fast           変異試験を origin/main との差分に絞る（CI の PR と同じ）
  --jobs JOBS      変異試験の並列数。0 は器の既定。**実測では既定が最速**
  --json           段ごとの結果を JSON でも出す
  --list           段の一覧（ratchet.json）を出して終わる
  --key            **いまの中身の印**（content_key）だけを出して終わる
  --check-overlap  他の過程の印の判定だけして抜ける（止めるなら rc=3）`;

type Args = { fast: boolean; jobs: number; json: boolean; list: boolean; key: boolean; check_overlap: boolean; help: boolean };

/** argparse's reading: a unique prefix of an option is enough; --jobs takes an int. A wrong argument throws ArgError (exit 2) /
 *  argparse と同じ読み方（選択肢は一意な頭だけでよい。--jobs は整数）。誤りは ArgError（終了 2） */
export class ArgError extends Error {}
export function parseArgs(argv: string[]): Args {
  const a: Args = { fast: false, jobs: 0, json: false, list: false, key: false, check_overlap: false, help: false };
  const opts = ["--help", "--fast", "--jobs", "--json", "--list", "--key", "--check-overlap"];
  const extra: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (raw === "-h") { a.help = true; continue; }
    if (!raw.startsWith("--") || raw === "--") { extra.push(raw); continue; }
    const eq = raw.indexOf("=");
    const name = eq >= 0 ? raw.slice(0, eq) : raw;
    const hits = opts.includes(name) ? [name] : opts.filter((o) => o.startsWith(name));
    if (hits.length > 1) throw new ArgError(`ambiguous option: ${name} could match ${hits.join(", ")}`);
    if (!hits.length) { extra.push(raw); continue; }
    const o = hits[0];
    if (o === "--jobs") {
      let v: string | undefined;
      if (eq >= 0) v = raw.slice(eq + 1);
      else if (i + 1 < argv.length && !/^-[^0-9.]/u.test(argv[i + 1])) v = argv[++i];
      if (v === undefined) throw new ArgError("argument --jobs: expected one argument");
      try { a.jobs = pyInt(v); } catch { throw new ArgError(`argument --jobs: invalid int value: ${pyRepr(v)}`); }
      continue;
    }
    if (eq >= 0) throw new ArgError(`argument ${o}: ignored explicit argument ${pyRepr(raw.slice(eq + 1))}`);
    if (o === "--help") a.help = true;
    else if (o === "--check-overlap") a.check_overlap = true;
    else (a as Record<string, unknown>)[o.slice(2)] = true;
  }
  if (extra.length) throw new ArgError(`unrecognized arguments: ${extra.join(" ")}`);
  return a;
}

// ---- main / 本体 ----

/** The whole run. Returns the exit code / 本体。終了コードを返す */
export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let a: Args;
  try { a = parseArgs(argv); } catch (e) {
    if (!(e instanceof ArgError)) throw e;
    process.stderr.write(`${USAGE}\nci_local.mts: error: ${e.message}\n`);
    return 2;
  }
  if (a.help) { say(HELP); return 0; }
  //   --key runs no stage either: answered before the guard, as --list (**a key that cannot be had during a run cannot go into a letter**) /
  //   --key も段を走らせない。--list と同じ理由で番人より前に返す
  if (a.key) {
    //   **When the tree asked for and the tree used differ, do not answer** (2026-09-12). ROOT falls back to this tool's own repo when
    //   find_root(MAYNAE_CI_ROOT) gives null, and a key of the right shape for **another tree** went into a letter. Ten cases (see the
    //   tests): a path that does not exist or a file → refused (walking up would answer for the tree above); a real subfolder → the tree's
    //   key; env or cwd must reach a tree holding a declaration. The tree is always named on stderr (stdout stays one line) /
    //   **頼まれた木と、使う木が違うなら答えない。**実在しない道・file は拒む。env か cwd が宣言を持つ木を指せたかだけを見る。どの木の鍵かを stderr で必ず言う
    const want = process.env.MAYNAE_CI_ROOT;
    if (want && !pyIsdir(want)) {
      say(`その道は木でない: 頼まれた ${want}（無いか、ディレクトリでない）。上の木 ${ROOT} の鍵は返さない`);
      return 1;
    }
    const near = findRoot(want || null);
    if (near === null) {
      say(`別の木を指している: 頼まれた ${want || process.cwd()} ／ 使うのは ${ROOT}（頼まれた木に ratchet.json が無い）`);
      return 1;
    }
    process.stderr.write(`[ci_local] 鍵はこの木の中身です: ${ROOT}\n`);
    const k = contentKey(ROOT);
    if (k === null) {
      say("鍵を取れなかった（git ls-files が使えない）");
      return 1;
    }
    say(k);
    return 0;
  }
  //   --list runs no stage: answered before the guard (2026-09-08: --list was refused during a run and a test went red) /
  //   --list は段を走らせない。番人より前に返す
  if (a.list) {
    for (const s of DECL.ci.stages) say(s.name + (s.cmd && s.cmd.length ? "  " + s.cmd.join(" ") : "  <" + (s.kind ?? "") + ">"));
    return 0;
  }
  //   **Looked at just before the run, in the same process** (2026-09-04: qm's second overlap looked with another command first, and a
  //   mark rose in between). No stage runs before this line / **走らせる命令の直前、同じ過程の中で見る。**ここより前に段は 1 つも走らない
  //   **枠の札を先に取る**（2026-12-15）: 番人は札を持つ別の CI を数えないので、札は番人より前 / the ticket first: the guard skips CIs holding one
  //   合図の受け手は札と置き場より前に付ける（間に来た合図でも exit の片づけが走る。査読 F3）/ signals before the ticket and the folder
  const SIGS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const onSig = (sig: NodeJS.Signals): void => { process.exit(128 + (osConstants.signals[sig] ?? 0)); };
  if (!a.check_overlap) for (const sig of SIGS) process.on(sig, onSig);
  const releaseSlot = a.check_overlap ? () => { /* only looking / 見るだけ */ } : await takeSlot();
  const ov = await overlapGuard(ROOT);
  if (a.check_overlap) return ov === null ? 0 : ov;
  if (ov) { releaseSlot(); for (const sig of SIGS) process.off(sig, onSig); return ov; }
  //   この走行の段の状態の置き場（終わりに消す）/ this run's state folder for the stages (removed at the end)
  const swept = sweepRunStates();
  if (swept) say(`  前の走行が残した状態の置き場を ${swept} 個消した`);
  RUN_STATE = mkdtempSync(pyJoin(tmpdir(), `${RUN_STATE_PREFIX}${process.pid}-`));
  mkdirSync(pyJoin(RUN_STATE, "state"));
  //   本体が返るとき・過程が終わるときの両方で片づける（試験は本体を同じ過程で何度も呼ぶ）/ cleaned when main returns and at exit
  const realState = stateDirOf();
  const endRun = (): void => {
    if (RUN_STATE) {
      //   変異の走行の記録（runs/）は、遅さを当て方ごとに数えるのに使うので本物の置き場へ写してから消す / keep the mutation run records
      const problem = finishRunState(RUN_STATE, realState);
      if (problem) say(`  走行の記録を写せなかった: ${problem}`);
      RUN_STATE = null;
    }
    releaseSlot();
  };
  process.on("exit", endRun);
  const steps: Step[] = [];
  let ng = 0;
  //   The content key at the start too: the stages run on the live tree, so a run whose tree changed on the way tested no single content and
  //   gets no passing stamp (2026-11-20, Fable's review of Exit Zero 3 E: without run-guard's stop, a run on content A that ended on B was stamped as B)
  //   始めにも中身の鍵を取る: 段は生きた木で走るので、途中で木が変わった回はどの 1 つの中身も試していない。通った印を付けない
  //   （2026-11-20、Exit Zero 3 の E への Fable の査読: run-guard の止めが無いと、中身 A で走って B で終わった回が B の印を得る）
  const keyAtStart = contentKey(ROOT);
  //   **The stages run on one copy of the tree taken now** (2026-11-21, Exit Zero 3 E part 3, as run-mutation since PRM-254): editing the
  //   tree during the run changes nothing in it, and the stamp carries the key of what was tested. The copy owns its objects (a `git gc
  //   --prune=now` in the original cannot break it) and is removed at the end, also on a signal /
  //   **段は、いま取る木の写し 1 つで走る**（2026-11-21、Exit Zero 3 の E の 3 本目。PRM-254 からの run-mutation と同じ）: 走行中に木を書き換えても
  //   走行は変わらず、印は試した中身の鍵を持つ。写しは自分の object を持ち（元で `git gc --prune=now` をしても壊れない）、終わりに消す（合図でも）
  let snap: { tmp: string; root: string } | null = null;
  const drop = (): void => {
    if (snap) { try { rmSync(snap.tmp, { recursive: true, force: true }); } catch { /* already gone / もう無い */ } snap = null; }
    WORK = ROOT;
  };
  process.on("exit", drop);
  //   The copy is made by a part of the mutation tool, so a machine that cannot fetch the tools runs no stage: the reason is printed, rc 1 /
  //   写しは変異試験の道具の部品が作る。道具を取れない機械では段を 1 つも走らせず、理由を刷って終了値 1
  try {
    snap = part("runner").copyRepo(ROOT, linkedDirs(ROOT));
  } catch (e) {
    say(`  **走り始めの写しを作れなかった**（段は走らせない）: ${e instanceof Error ? e.message : String(e)}`);
    for (const sig of SIGS) process.off(sig, onSig);
    process.off("exit", drop);
    drop();
    process.off("exit", endRun);
    endRun();
    return 1;
  }
  if (!part("runner").ownObjects(snap.root)) say("  写しが元の object を借りたまま（repack が落ちた）。走行中に元で gc をすると壊れうる");
  //   **The real path** (2026-11-21 review): tmpdir() is /var/... on macOS, a link to /private/var/...; tools that tell whether they are the entry
  //   by comparing argv[1] with import.meta.url (check_skill, check_js_syntax) saw two strings and ran nothing, with rc 0 /
  //   **実体の道にする**（2026-11-21 の査読）: macOS の tmpdir() は /private/var/... へのリンク /var/...。argv[1] と import.meta.url の文字を比べて
  //   入口かを判じる道具（check_skill・check_js_syntax）は、違う文字を見て何もせず rc 0 で終えた
  WORK = pyRealpath(snap.root);
  try {
    //   **The stages are read from the copy** (2026-11-21 review): DECL is read when the module loads, before the start key; an edit of
    //   ratchet.json in between ran the old stages under the new key / **段は写しから読む**（2026-11-21 の査読）: DECL は読み込みのときに読むので、
    //   始めの鍵より前。その間に ratchet.json を書き換えると、新しい鍵で古い段が走った
    const decl = loadDecl(WORK);

    const showFail = (name: string, out: string): void => {
      say("      " + tailCp(pyStrip(out), 600).replace(/\n/gu, "\n      "));
      const fp = dumpFull(name, out);
      if (fp) say(`      **全文**（切っていない）: ${fp}`);
    };
    const step = async (name: string, cmd: string[], ok: number[] = [0], env: Env | null = null): Promise<boolean> => {
      const [rc, out, secs] = await run(cmd, env);
      const good = ok.includes(rc);
      if (!good) ng++;
      steps.push({ "段": name, rc, "通った": good, "秒": new PyF(pyRound(secs, 1)), "尾": tailCp(pyStrip(out), 400) });
      say(`  ${good ? "✓" : "**✗**"} ${padCp(name, 22)} rc=${String(rc).padEnd(3)} ${pyFixed(secs, 1).padStart(6)}秒`);
      if (!good) showFail(name, out);
      return good;
    };

    say("**押す前に、CI と同じものを手元で全部走らせる**（段は ratchet.json）\n");
    //   **The machine's state at the time** (2026-09-01: keep the denominator) / **そのときの機械の状態を残す。**
    const m0 = machine();
    //   **Do not sleep, and name a run that slept anyway** (2026-12-14) / **眠らせない。それでも眠った回は名指しする**
    keepAwake();
    const startSec = Math.floor(Date.now() / 1000);
    if (Array.isArray(m0.load) && m0.load.length) {
      say(`  機械: load ${(m0.load as PyF[]).map((x) => pyFixed(x.v, 2)).join(" ")} ／ CPU ${pyStr(m0.cpu ?? null)} ／ `
        + `空きページ ${pyStr(m0.pages_free ?? null)} ／ スワップ ${pyStr(m0.swapouts ?? null)}（**累積**）`);
    }
    const env: Env = a.fast ? { ...(decl.ci.fast_env || {}) } : {};
    if (a.jobs) env.MAYNAE_MUT_JOBS = String(a.jobs);
    let contractSecs: number | null = null, targets: number | null = null;   // measured by "tests", used by "mutations" / 段「残してある試験」が測り、段「変異試験」が使う
    for (const s of decl.ci.stages) {
      const kind = s.kind ?? null;
      if (kind === null) {
        //   The first argument (the tool's path) is written relative to the repo, so it is joined to the root, **for every program**
        //   (2026-09-08: a node stage would otherwise be found late) / 1 つ目の引数は根に繋ぐ。**どの実行系でも繋ぐ**
        const c = s.cmd as string[];
        const cmd = [c[0], ...c.slice(1).map((x, i) => (i === 0 ? pyJoin(WORK, x) : x))];
        await step(s.name, cmd, s.ok === undefined ? [0] : [...(s.ok as number[])]);
      } else if (kind === "tests") {
        const [py, js] = tests(WORK);
        if (a.fast) say("    （変異試験は `origin/main` との差分に**絞っている**）");
        //   **The forecast comes from the contract test's seconds measured in this run** (a number put in the declaration or in memory rots).
        //   ★★ **With --fast, no forecast** (2026-09-23, codereview): --fast narrows the targets in `narrow`, and the forecast spoke with the
        //   number before narrowing ("219" for a PR narrowed to 0; 18 of the last 30 merges). **Only the narrowing side knows the narrowed
        //   number**, so here it is null, as "a missing material gives null" /
        //   **見込みは、この走行で測った契約試験の秒から出す。**★★ **--fast のときは、見込みを出さない**（絞った数は、絞る側にしか分からない）
        contractSecs = null; targets = null;
        if (a.fast) {
          targets = null;                     // **the narrowed number is not known here** / 絞り後の数は、ここでは分からない
        } else {
          try {
            const md = JSON.parse(readFileSync(pyJoin(WORK, "plugins", "vicara", "tests", "mutations.json"), "utf-8"));
            if (Array.isArray(md)) targets = md.length;
            else if (md && typeof md === "object") targets = Object.keys(md).filter((k) => !k.startsWith("_")).length;
            else targets = null;
          } catch { targets = null; }
        }
        for (const t of py) {
          const [cwd, arg] = testCwdAndArg(t);
          const base = basename(t);
          //   **Started with -B** (2026-09-15): the no_pycache stage finds what was made, but no stage kept it from being made /
          //   **-B で起こす。**段 no_pycache は出来たものを見つけるが、作らせない段が無かった
          const [rc, out, secs] = await run(["python3", "-B", arg], env, cwd, base);
          const good = rc === 0;
          if (!good) ng++;
          const rel = relative(WORK, t);
          steps.push({ "段": rel, rc, "通った": good, "秒": new PyF(pyRound(secs, 1)), "尾": tailCp(pyStrip(out), 400) });
          say(`  ${good ? "✓" : "**✗**"} ${padCp(rel, 46)} rc=${String(rc).padEnd(3)} ${pyFixed(secs, 1).padStart(6)}秒`);
          if (good) for (const l of passedNotes(out)) say("      " + l);
          if (!good) showFail(base, out);
        }
        //   **The contract run** (2026-11-13, P4 stage 3-6): the declaration's `contract` on this stage, a command like `cmd`. It was
        //   tests/test_contract.py, found by its name among the .py tests; the bundler run_contract.mts is not a test_* file, so the
        //   declaration names it. **The forecast's material: only a value measured here** / **契約試験の走り**: この段の宣言の `contract`
        //   （cmd と同じ形の命令）。もとは .py の試験の 1 本（test_contract.py）として拾っていた。束ね役 run_contract.mts は test_* でないので
        //   宣言が名指す。**見込みの材料は、ここで測った値だけ**
        if (s.contract) {
          const c = s.contract;
          const base = basename(c[1]);
          const [rc, out, secs] = await run([c[0], ...c.slice(1).map((x, i) => (i === 0 ? pyJoin(WORK, x) : x))], env, WORK, base);
          contractSecs = secs;
          const good = rc === 0;
          if (!good) ng++;
          steps.push({ "段": c[1], rc, "通った": good, "秒": new PyF(pyRound(secs, 1)), "尾": tailCp(pyStrip(out), 400) });
          say(`  ${good ? "✓" : "**✗**"} ${padCp(c[1], 46)} rc=${String(rc).padEnd(3)} ${pyFixed(secs, 1).padStart(6)}秒`);
          if (good) for (const l of passedNotes(out)) say("      " + l);
          if (!good) showFail(base, out);
        }
        for (const t of js) {
          const [rc, out, secs] = await run(["node", t]);
          const good = rc === 0;
          if (!good) ng++;
          const rel = relative(WORK, t);
          steps.push({ "段": rel, rc, "通った": good, "秒": new PyF(pyRound(secs, 1)), "尾": tailCp(pyStrip(out), 400) });
          say(`  ${good ? "✓" : "**✗**"} ${padCp(rel, 22)} rc=${String(rc).padEnd(3)} ${pyFixed(secs, 1).padStart(6)}秒`);
          if (!good) showFail(basename(t), out);
        }
      } else if (kind === "mutations") {
        //   **The mutation test calls the TS entry directly** (2026-10-08, P3). The production defaults are --production's; --fast narrows
        //   through fast_env's MAYNAE_MUT_SINCE / **変異試験は TS の入口を直に呼ぶ。**本番の既定は --production が持つ
        const jobs = pyInt(env.MAYNAE_MUT_JOBS || "4");
        const fc = mutationForecast(targets, contractSecs, jobs);
        if (fc) {
          say(`    **見込み: 約 ${pyFixed(fc / 60, 0)} 分**（的 ${pyStr(targets)} × 契約試験 ${pyFixed(contractSecs as number, 0)}秒 ÷ 並列 ${jobs} × ${floatRepr(MUT_OVERHEAD)}）`);
        } else if (a.fast) {
          say("    **見込みは出さない** —— **絞っているので、絞り後の的の数はここでは分からない**（`narrow` が決める）");
        } else {
          say(`    **見込みは出せない**（的 ${pyStr(targets)} ／ 契約試験の秒 ${contractSecs === null ? "None" : floatRepr(contractSecs)}）`);
        }
        const [rc, out, secs] = await run(["node", pyJoin(toolsDir(WORK), RUNNER), "--repo", WORK, "--production"],
          { ...env, PYTHONDONTWRITEBYTECODE: "1" }, WORK, "run-mutation");
        const good = rc === 0;
        if (!good) ng++;
        steps.push({ "段": s.name, rc, "通った": good, "秒": new PyF(pyRound(secs, 1)), "尾": tailCp(pyStrip(out), 400) });
        say(`  ${good ? "✓" : "**✗**"} ${padCp(s.name, 22)} rc=${String(rc).padEnd(3)} ${pyFixed(secs, 1).padStart(6)}秒`);
        //   **The passed mutation stage shows them too** (PRM-32. From P3 to 2026-11-11 only the .py test stage did; decided by owner-san) /
        //   **通った変異試験の段でも写す**（PRM-32。P3 から 2026-11-11 まで .py の試験の段だけだった。オーナーさんの決め）
        if (good) for (const l of passedNotes(out)) say("      " + l);
        if (!good) showFail(s.name, out);
      } else if (kind === "no_pycache") {
        const found: string[] = [];
        const walk = (base: string, d: string): void => {
          if (basename(d) === "__pycache__") found.push((base === ROOT ? "（元の木）" : "") + relative(base, d));
          let ents;
          try { ents = readdirSync(d, { withFileTypes: true }); } catch { return; }
          for (const x of ents) if (x.isDirectory() && x.name !== ".git") walk(base, pyJoin(d, x.name));
        };
        //   The copy has no __pycache__ of the tree (copyRepo skips them), so the tree is walked too (2026-11-21 review) /
        //   写しは木の __pycache__ を写さない（copyRepo が外す）ので、元の木も歩く（2026-11-21 の査読）
        walk(WORK, WORK);
        walk(ROOT, ROOT);
        if (found.length) ng++;
        steps.push({ "段": s.name, rc: found.length, "通った": !found.length, "秒": new PyF(0), "尾": pyRepr(found.slice(0, 5)) });
        say(`  ${!found.length ? "✓" : "**✗**"} ${padCp(s.name, 22)} __pycache__ ${found.length}件`);
      } else {
        throw new SystemExit(`ratchet.json: 知らない kind ${pyRepr(kind)}`);
      }
    }
    //   The key at the end is the copy's: a stage that rewrote a tracked file in it means later stages tested other content. The stamp
    //   carries the key at the start, the content that was copied and tested; an edit of the tree during the run no longer counts /
    //   終わりの鍵は写しのもの: 段が写しの追跡下の file を書き換えたなら、後の段は別の中身を試した。印は始めの鍵（写して試した中身）を持つ。
    //   走行中の木の書き換えは、もう数えない
    const keyAtEnd = contentKey(WORK);
    const key = keyAtStart;
    if (keyAtEnd !== keyAtStart) {
      ng++;
      steps.push({ "段": "走行中に中身が変わらない", rc: 1, "通った": false, "秒": new PyF(0), "尾": `始め ${pyStr(keyAtStart)} ／ 終わり ${pyStr(keyAtEnd)}` });
      say(`  **✗** ${padCp("走行中に中身が変わらない", 22)} 始めと終わりで中身の鍵が違う。**段が写しの追跡下の file を書き換えた**`);
    }
    //   **A run that slept on the way measured nothing** (2026-12-14): a stage across the sleep hits its limit or reports another machine's
    //   seconds. Not green, so the stamp says ok: false and the push waits for a run that stayed awake /
    //   **走行中に眠った回は、何も測れていない。**眠りをまたいだ段は上限に当たるか、別の機械のような秒を出す。緑にしない（印は ok: false）
    const slept = sleptSince(startSec, sleepProbe.read);
    if (slept !== null) {
      ng++;
      const at = new Date(slept * 1000).toTimeString().slice(0, 8);
      steps.push({ "段": "走行中に眠らない", rc: 1, "通った": false, "秒": new PyF(0), "尾": `${at} に眠った（kern.sleeptime）` });
      say(`  **✗** ${padCp("走行中に眠らない", 22)} ${at} に機械が眠った。**この回の結果は測れていない**。蓋・電源を見て回し直す`);
    }
    say(`\n  **${steps.length}段 / 落ちた ${ng}段**`);
    //   **Leave the stamp.** The mechanism before the push reads it. A failed run is stamped too ("not run" and "failed" differ) /
    //   **印を残す。**押す手前の機構が、これを見る。落ちた回も残す
    const [distSha, distWhy] = distributedSha();
    //   **Print the installed version on the spot** (2026-09-21, the user's call (あ-3)). **Not a mechanism** (2026-09-14: a red on drift
    //   would ring all the time). The stamp always held 配布; nobody read it, and on 2026-09-21 the installed copy was **30 commits behind**
    //   with nobody noticing. → **One line, no stop.** Counting (gateCounts) and wording (driftTail) are apart, so the check gives fake
    //   numbers and reads the strings, not spellings that a comment can silence /
    //   **配布物の版を、その場で刷る。**機構にはしない（鳴りっぱなしになる）。1 行だけ出す。止めない。数える役と、文面を作る役を分けた
    const mr = spawnSync("git", ["rev-parse", "origin/main"], { cwd: ROOT, encoding: "utf-8", stdio: ["inherit", "pipe", "pipe"] });
    const mainSha = mr.error ? "" : pyStrip(mr.stdout || "");
    if (distSha && mainSha && distSha !== mainSha) {
      const [behind, bh, ch, ah] = gateCounts(distSha, mainSha);
      const tail = driftTail(behind, bh, ch, ah);
      say(`  配布物: **${distSha.slice(0, 12)}**（\`origin/main\` ${mainSha.slice(0, 12)} と違う`
        + (behind !== null ? `。**${behind} commit 遅れ**` : "")
        + tail + "）。**止めない。追随は利用者の判断**");
    } else if (distSha) {
      say(`  配布物: ${distSha.slice(0, 12)}（\`origin/main\` と同じ）`);
    } else {
      say(`  配布物: **版が読めない**（理由: ${pyStr(distWhy)}）`);
    }
    const m1 = machine();
    //   **The swap difference on the spot** (cumulative counters: a difference of 0 means this run did not swap) / **スワップの差を、その場で出す。**
    const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
    if (isInt(m0.swapouts) && isInt(m1.swapouts)) {
      const dsw = m1.swapouts - m0.swapouts;
      const dpo = ((m1.pageouts as number) ?? 0) - ((m0.pageouts as number) ?? 0);
      const sg = (n: number): string => (n >= 0 ? "+" : "") + String(n);
      say(`  この走行の差: スワップ **${sg(dsw)}** ／ ページアウト **${sg(dpo)}** ／ load `
        + ((Array.isArray(m1.load) ? m1.load : []) as PyF[]).map((x) => pyFixed(x.v, 2)).join(" "));
    }
    const diff: Record<string, number> = {};
    for (const k of ["pageouts", "swapouts"]) if (isInt(m0[k]) && isInt(m1[k])) diff[k] = (m1[k] as number) - (m0[k] as number);
    const secsOf: Record<string, PyF> = {};
    for (const x of steps) secsOf[x["段"]] = x["秒"];
    let stampBody = "";
    try {
      mkdirSync(pyDirname(stampPath()), { recursive: true });
      writeFileSync(stampPath(), stampBody = pyJson({
        key, ok: ng === 0, "落ちた": ng, "段": steps.length, fast: !!a.fast,
        //   **The installed version** (2026-09-15, ①1b): **every push leaves which version of the gates ran**. null means "could not
        //   read"; push-guard copies it to its ledger as is / **配布物の版。**null は「読めなかった」。push-guard がそのまま台帳へ写す
        "配布": distSha, "配布_不明": distWhy,
        //   **The machine before and after** (2026-09-01: CI took 17.5 to 45 minutes, 2.6 times, with no load recorded) /
        //   **機械の状態を、前後で残す。**累積カウンタは差にして初めて意味を持つ
        "機械前": m0, "機械後": m1, "機械差": diff,
        "秒": secsOf,
        at: stamp(),
      }), "utf-8");
      //   **The same stamp under the content key too** (2026-12-12): the shared ci-local.json is overwritten by the next repo's local CI;
      //   push-guard 0.31.1 reads <state>/ci-local/<key>.json first / **同じ印を中身の鍵の名でも置く**（共有の印は次の repo の
      //   手元 CI で上書きされる。push-guard 0.31.1 は鍵ごとの印を先に読む）
      if (typeof key === "string" && /^[0-9a-f]+$/u.test(key)) {
        const dir = pyJoin(pyDirname(stampPath()), "ci-local");
        mkdirSync(dir, { recursive: true });
        writeFileSync(pyJoin(dir, `${key}.json`), stampBody, "utf-8");
      }
      say(`  印: ${stampPath()}`);
    } catch { /* as Python's `except OSError: pass` / Python の except OSError: pass と同じ */ }
    if (ng) say("  **押さないこと。** CI で同じものが落ちる");
    if (a.json) say(pyJson(steps, 2));
    return ng ? 1 : 0;
  } finally {
    for (const sig of SIGS) process.off(sig, onSig);
    process.off("exit", drop);
    drop();
    process.off("exit", endRun);
    endRun();
  }
}

//   Run main only when node was started with this file (under `node -e`, argv[1] is a plain argument, not the program) /
//   node がこの file で起こされたときだけ main を走らせる（`node -e` では argv[1] はただの引数）
function isEntry(): boolean {
  const m = (import.meta as { main?: unknown }).main;
  if (typeof m === "boolean") return m;
  if (process.execArgv.some((x) => /^(-e|-p|--eval|--print)(=|$)/u.test(x))) return false;
  try { return !!process.argv[1] && pyRealpath(process.argv[1]) === pyRealpath(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) {
  try {
    process.exitCode = await main();
  } catch (e) {
    if (!(e instanceof SystemExit)) throw e;
    writeErr(e.message);
    process.exitCode = 1;
  }
}
