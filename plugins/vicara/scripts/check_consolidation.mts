// Measures whether **what grew stays grown** (P4, 2026-11-16: rewritten from check_consolidation.py).
// **増えたものが、増えたまま**になっていないかを測る。（P4、2026-11-16: check_consolidation.py を書き直した）
//
// ## なぜ
//
// 利用者が **14日間で12回**、同じ形の指摘をしていた（2026-08-09〜08-23、
// `~/.claude/projects` のログ 2,372本を全数走査。語で絞ったので**下限**）。
//
//     08-09  正しいマスターに変更して正規化すべきでは
//     08-14  本質的な部分のみ記述したものと汎化したもの
//     08-19  査読エージェントにこだわらずマルチエージェント一般で整理しなおせないか
//     08-22  数が増えるかもしれないものはマスターをきめて寄せて
//     08-22  ハーネスも機構一つに一つにして汎化できないか
//     08-23  これも族の一種と考えられないか
//
// **すべて「積み上がったものに、まだ名前が付いていない規則性が在る。
// 名前にして寄せられないか」である。** そして**引き金が共通していた ——
// 直前に「増えた」こと。**
//
// 族 **N-39「増えたものが、増えたまま」**。
// 各々は正しく、試験も通り、**どこも壊れていない。**
// だから既存の機構は1つも発火しない。**ゆっくり腐るのはそのため。**
//
// ## 何を測るか（辞書の型のうち、いま測れるもの）
//
//     型1  正を1つ決める      同じ数が2文書以上に在る   → 契約試験が既に見ている
//     型5  語を先に決める      同じものが2つ以上の呼び名で出る
//     型10 土台を抜く          兄弟 N本の定型の重複率
//
// **残る型は、まだ引き金を実装していない**（`docs/23` に一覧が在る）。
//
// ## 何をしないか
//
// **止めない。** 「いま寄せる価値があるか」は費用と、形が固まっているかで決まる。
// **早すぎる汎化は、間違った軸で固める。** ここは**見せる層**である。
//
// ## 使い方
//
//     node check_consolidation.mts [--root .] [--json] [--scan]
//     終了コード は常に 0（**判断しないので、落とさない**）
//
// 発見者: 利用者 —— 14日間で12回、同じ形の指摘をしていた（2026-08-23 に逆引き）
//
//   **Differences from Python** (the same inputs were run through check_consolidation.py and this file; only these differ):
//   **Python との違い**（同じ入力を check_consolidation.py とこの file に流して突き合わせた。違うのは次だけ）:
//   - The usage and help name check_consolidation.mts; the help's description is a one-line summary (Python printed the whole docstring folded to
//     the terminal width).
//   - usage と help は check_consolidation.mts と名乗る。help の説明は要約 1 行（Python は docstring 全体を端末の幅で折り返していた）。
//   - Where Python stops on an exception, stderr gets the last line of Python's traceback and rc is 1 (as cc_logs.mts does).
//   - Python が例外で止まる所は、traceback の最後の 1 行と同じ文を stderr に出して rc 1（cc_logs.mts と同じ）。
//   - The sibling files are still the `.py` files of each folder (what the boilerplate patterns look for is Python's shape).
//   - 兄弟は今も各置き場の `.py`（定型の型が探すのは Python の形だから）。
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  HELP_ACT, ArgExit, JSONDecodeErr, OSErr, PY_WS, PyError, UnicodeDecodeErr, crashed, dumps, exists, isDir, ljust, loads, parseArgs, pr,
  prErr, pyBasename, pyIter, pyJoin, pyStr, pyStrip, pyTruthy, readText, reprStr, rjust, sortedStr, typeName, utf8Bad, type ArgParser, type PyJ,
} from "../skills/ratchet-tools/scripts/cc_logs.mts";

const SELF = fileURLToPath(import.meta.url);

//   Python's `^` under re.M: the start, or right after "\n" only (JS's m flag also starts a line after \r, U+2028 and U+2029) /
//   Python の re.M の `^`。先頭か "\n" の直後だけ（JS の m は \r・U+2028・U+2029 の後も行頭と見る）
const BOL = "(?<![^\\n])";
const rx = (src: string, flags = "u"): RegExp => new RegExp(src.replace(/^\^/u, BOL), flags);

// 定型と見なす断片。**フックで実測したもの**（2026-08-23）
export const BOILERPLATE: readonly (readonly [string, string])[] = [
  ["置き場の解決", "MAYNAE_STATE_DIR|XDG_STATE_HOME"],
  ["台帳の道", "MAYNAE_GUARD_LOG"],
  ["台帳に書く", "^def record\\("],
  ["落ちたら閉じる", "^def (_fail_closed|_fc)\\("],
  ["stdin 読み", "sys\\.stdin\\.read\\(\\)"],
];

// **同じことをする関数が、2つ以上の名前で散っていないか**
export const SAME_THING: readonly (readonly [string, readonly string[]])[] = [
  ["落ちたら閉じる", ["def _fail_closed\\(", "def _fc\\("]],
];

/** os.listdir (names that are not UTF-8 are not covered) / os.listdir（UTF-8 でない名前は扱わない） */
function listdir(d: string): string[] {
  try { return readdirSync(d); } catch (e) { throw new OSErr(e, d); }
}

/** 兄弟＝同じディレクトリの .py（`_` 始まりの土台は数えない） */
export function sibs(d: string): string[] {
  if (!isDir(d)) return [];
  return sortedStr(listdir(d).filter((f) => f.endsWith(".py") && !f.startsWith("_")));
}

// ---- 文書に当たる型（2026-08-23 に足した）--------------------------------
//   型3・4・7・9 は引き金が機械で決まる。**2・6・8 は決まらない**（理由は下）
const ENV_WORD = /(macOS|Darwin|homebrew|\/Users\/|~\/\.claude|colima|launchd|zsh)/gu;
const CATEGORY = /(種類|分類|型|層|族|状態|区分|由来|発見者|観測領域)/u;

/** json.load(io.open(p, encoding="utf-8")); null where Python's except (OSError, ValueError) catches /
 *  json.load。Python の except (OSError, ValueError) が拾う所は null */
function loadOrNull(p: string): PyJ | undefined {
  try { return loads(readText(p)); } catch (e) {
    if (e instanceof OSErr || e instanceof UnicodeDecodeErr || e instanceof JSONDecodeErr) return undefined;
    throw e;
  }
}
/** k.startswith("_") on a key that may not be a str (Python stops with AttributeError) / str でない鍵では Python と同じく止まる */
function startsUnder(k: PyJ): boolean {
  if (typeof k !== "string") throw new PyError("AttributeError", `'${typeName(k)}' object has no attribute 'startswith'`);
  return k.startsWith("_");
}
/** d.items() / d.items()（dict でなければ AttributeError） */
function items(d: PyJ): [string, PyJ][] {
  if (!(d instanceof Map)) throw new PyError("AttributeError", `'${typeName(d)}' object has no attribute 'items'`);
  return [...d];
}
/** v.get(k, def) / v.get(k, def) */
function get(v: PyJ, k: string, def: PyJ): PyJ {
  if (!(v instanceof Map)) throw new PyError("AttributeError", `'${typeName(v)}' object has no attribute 'get'`);
  return v.has(k) ? v.get(k)! : def;
}

/** `plugins/vicara/data/<name>` の項目数。**`_` で始まる鍵は説明なので除く** */
function dataCount(root: string, name: string): number {
  const d = loadOrNull(pyJoin(root, "plugins", "vicara", "data", name));
  if (d === undefined) return 0;
  return pyIter(d).filter((k) => !startsUnder(k)).length;
}

export function docsOf(root: string): string[] {
  const d = pyJoin(root, "plugins", "vicara", "skills", "skill-ops", "docs");
  if (!isDir(d)) return [];
  return sortedStr(listdir(d)).filter((f) => f.endsWith(".md")).map((f) => pyJoin(d, f));
}

type Docs = { "型4": [string, number][]; "型3": [string, number][]; "型9": [string, number][]; "型7": [string, number][]; "型11": [string, string][] };

/** 文書に当たる型を測る。**止めない。数を出すだけ。** */
export function measureDocs(root: string): Docs {
  const out: Docs = { "型4": [], "型3": [], "型9": [], "型7": [], "型11": [] };
  for (const p of docsOf(root)) {
    let t: string;
    try { t = readText(p, false); } catch (e) { if (e instanceof OSErr) continue; throw e; }
    const n = pyBasename(p);
    // 型4 —— **本質と事情が1文書に混ざる**
    const env = t.match(ENV_WORD);
    if (env) out["型4"].push([n, env.length]);
    // 型3 —— **分類の列が無い、長い一覧**
    for (const m of t.matchAll(new RegExp(`((?:${BOL}\\|[^\\n]*\\|\\n){6,})`, "gu"))) {
      const head = m[1].split("\n")[0];
      if (!CATEGORY.test(head)) out["型3"].push([n, pyStrip(m[1]).split("\n").length]);
    }
  }
  // 型9・型7 —— **data から数える。**（2026-08-31）
  //   もとは `docs/11_topology.md` の行を正規表現で拾っていた。
  //   **表を `ops/skill-ops/data/` へ外部化した日に、族 0 ／ 手筋 6 になった。**
  //   契約試験も**同じ場所を同じ正規表現で数えていた**ので、
  //   両方が同時に壊れて**一致し、緑のままだった**（族「同じ誤りが打ち消し合う」）。
  //   → **正本を数える。** 数え方の細部（桁揃えの空白、同じ P が複数の表に出る）が
  //     すべて要らなくなった
  const fam = dataCount(root, "families.json");
  const tesuji = dataCount(root, "patterns.json");
  //   **逆向きも正本から数える。**（2026-09-01。独立レビュー【中-6】）
  //     族→手 は `families.json` を数えるようになったのに、
  //     機構→族 は**まだ `11_topology.md` を正規表現で掻いていた**。
  //     左右で数えている物が違い、報告は `not r or not f` しか見ないので
  //     **30 対 27 の非対称でも「両方在る」と印字していた。**
  //     さらに、その表を次に外部化した瞬間 `rev` は静かに 0 になる ——
  //     上の「前回2つのカウンタが同時に壊れた」と書いた形そのもの。
  //   → 手筋が `mechanism` で機構を指しているので、**そこから引く。**
  //     「機構を名指ししている手筋の数」＝ 逆向きの張り数
  const pd = loadOrNull(pyJoin(root, "plugins", "vicara", "data", "patterns.json"));
  const rev = pd === undefined ? 0
    : items(pd).filter(([k, v]) => !k.startsWith("_") && pyStrip(pyStr(get(v, "mechanism", ""))) !== "").length;
  out["型9"] = [["族→手", fam], ["機構→族", rev]];
  out["型7"] = [["族", fam], ["手筋", tesuji]];
  out["型11"] = unnamedFamilies(root);
  return out;
}

/** **族と名指ししたのに、台帳にも候補にも無い綴り。**（2026-09-01。段a）
 *
 *  **書いてあるが、機械は見ていない。** 利用者の指摘（2026-09-01）——
 *  「作業を続ける間にも族の候補、理由に相当する気づきが続々と出てきている
 *  気がします。候補に追加されていますか？」
 *
 *  実測（この指摘を受けて数えた。PR #254 の**32コミットの本文**を全数走査）:
 *    族と名指しした表現   **8種**（`族 X-N` **6種** ＋ `族「…」` **2種**）
 *    うち台帳に無い綴り   **2種** —— 収量は **2/8**
 *
 *  **最初に書いた数は誤っていた。**（独立レビュー【中-3】が見つけた）
 *    「9種（13種 ＋ 2種）」と書いていた。**13+2=15 で内訳が合わない。**
 *    原因は数えるときの正規表現で、`族 [A-Z]-[0-9]+.?` の末尾の `.?` が
 *    **句読点まで拾い**、`I-13` と `I-13。` を別の種として数えていた。
 *    → **母数が読めないと、2件という分子の意味も決まらない。**
 *
 *  **中身を開いたら、2件とも新しい族ではなかった。**（設計時の想定が外れた）
 *
 *    「判定が判定の材料を潰す」                    3回書いた
 *        → **I-24「表を、中身の代わりに読む」の別名。**
 *          I-24 の `observed` が、同じ `旧名()` の件を既に持っていた
 *    「順序に依存する検査は、依存先が揃う場所に置く」  1回
 *        → **候補 N-46 の別名。** N-46 の名前は
 *          「順序に依存する検査が、依存先より前に在る」。
 *          **こちらは直し方の文で書いてある** —— 族は「何が壊れるか」で書く
 *
 *  → **この型が実際に見つけるのは「落とし忘れ」ではなく「同じものの別の綴り」。**
 *    収量は **新しい族 0件 ／ 別名 2件**（2件が母数の全部。**次の枝で測り直す**）。
 *    どちらも直す価値は在る —— 綴りが割れると、
 *    **台帳を引いても当たらず、同じ族を二度立てる**（族 I-25 の隣）。
 *
 *  **止めない。数えるだけ。**（この器の約束。終了コードは常に 0）
 *  名指しの形は2つ —— `族 T-1` の ID と、`族「…」` の名前。
 *  **ID は台帳と候補の鍵で、名前は `name` 欄と突き合わせる。**
 *
 *  Any failure of git (missing, a folder that is not there, a timeout, output that is not UTF-8) gives [] as Python's `except Exception` /
 *  git の失敗（無い・置き場が無い・時間切れ・UTF-8 でない出力）は Python の `except Exception` と同じく [] */
export function unnamedFamilies(root: string, ref: string | null = null): [string, string][] {
  const r = spawnSync("git", ["log", "--format=%B", ref || "origin/main..HEAD"], { cwd: root, timeout: 60_000, maxBuffer: 1 << 30 });
  if (r.error || r.signal) return [];
  let body: string;
  try { body = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(r.stdout); } catch { return []; }
  const [ids, names] = knownFamilies(root);
  return scanNames(body.replace(/\r\n?/gu, "\n"), ids, names);
}

/** **台帳と候補に在る、族の鍵と名前。** `[ids, names]` を返す */
export function knownFamilies(root: string): [Set<string>, Set<string>] {
  const knownIds = new Set<string>(), knownNames = new Set<string>();
  for (const name of ["families.json", "candidates.json"]) {
    const d = loadOrNull(pyJoin(root, "plugins", "vicara", "data", name));
    if (d === undefined) continue;
    for (const [k, v] of items(d)) {
      if (k.startsWith("_")) continue;
      knownIds.add(k);
      if (v instanceof Map && pyTruthy(v.get("name"))) knownNames.add(pyStrip(pyStr(v.get("name")!)));
    }
  }
  return [knownIds, knownNames];
}
/** **文の中の名指しを、台帳と突き合わせる。**
 *
 *  **git から切り離してある。**（2026-09-01）
 *    理由は「的が消えるから」。この型を確かめた的は **PR #254 の32コミット**だが、
 *    あれは **squash で1コミットに畳まれた**ので、履歴からはもう引けない。
 *    枝を消せば手元からも消える。**枝に依存しない陽性対照が要る。**
 *    → 合成した文を食わせて、噛むことを確かめる（`--scan` が標準入力から読む）。
 *
 *  名指しの形は2つ —— `族 T-1` の ID と、`族「…」` の名前。
 *  **ID は台帳と候補の鍵で、名前は `name` 欄と突き合わせる。** */
export function scanNames(body: string, knownIds: Set<string>, knownNames: Set<string>): [string, string][] {
  const out: [string, string][] = [];
  if (!body) return out;
  for (const i of sortedStr(new Set([...body.matchAll(/族 ([A-Z]-\p{Nd}+'?)/gu)].map((m) => m[1])))) {
    if (!knownIds.has(i)) out.push(["ID", i]);
  }
  //   **厳密一致で見る。**（2026-09-01。独立レビュー【中-4】）
  //     もとは `q in n or n in q` の**双方向の部分一致**だった。
  //     `族「([^」]{4,60})」` は **4文字から**当たるので、
  //     **台帳の名前の断片を含むだけで、新しい名前が黙って吸収される。**
  //     実測: 台帳＋候補の名前47件のうち **8字以下が14件、最短は「同調」の2字**。
  //     → 「0件」が「無かった」なのか「見えなかった」なのか区別できない（族 I-23）。
  //   **飾りだけを落とす。** 強調の `**` と前後の空白は綴りの違いではない。
  //   それ以外は落とさない —— 括弧の中の補足まで落とすと、また吸収が始まる。
  const known = new Set([...knownNames].filter((n) => n).map(normName));
  for (const q of sortedStr(new Set([...body.matchAll(/族「([^」]{4,60})」/gu)].map((m) => m[1])))) {
    if (!known.has(normName(q))) {
      out.push(["名前", q]);
    }
  }
  return out;
}

const NAME_WS = new RegExp(`[${PY_WS}\\u3000]+`, "gu");
/** **綴りを比べるための正規化。** 飾りと空白だけを落とす */
export const normName = (s: string): string => pyStrip(s.replaceAll("**", "").replace(NAME_WS, ""));

//   **掃く置き場の名簿。**（2026-09-16。②2b-2）
//     `ops/skill-ops/scripts` を指したままだった。**②2b-2 で消えた置き場**である。
//     **名簿は移動のたびに腐る側**なので、外に出して**試験から見えるようにする**。
//     `plugins/vicara/evals/arms` は 2026-11-09 に maynae-evals へ移したので外した
export const SCAN_DIRS = ["plugins/vicara/hooks",
  "plugins/vicara/skills/ratchet-tools/scripts",
  "plugins/vicara/tests"] as const;

/** Python's SystemExit(1) after the message: no traceback, rc 1 / メッセージの後の SystemExit(1)。traceback なしで rc 1 */
class Exit1 { }

type Row = { "場所": string; "兄弟": number; "行": number; "定型": [string, number][]; "名前の分裂": [string, [string, number][], string[]][] };

export function measure(root: string): Row[] {
  const out: Row[] = [];
  //   **「置き場が無い」と「兄弟が少ない」を、同じ顔にしない。**（2026-09-16。族 I-23）
  //     もとは `len(fs) < 3` で両方まとめて `continue` していた ——
  //     **置き場が消えても黙って飛ばす**ので、寄せる話の母集団が静かに縮む。
  //     **②2b-2 で実際に 1 つ消えた。** 分けて、無いほうは**言って止める**。
  //   **止めるのは、本物の木を掃くときだけ。**（2026-09-16。試験が落ちて分かった）
  //     契約試験は**合成した木**（`plugins/vicara/hooks` だけ在る）で噛み具合を見る。
  //     そこで無条件に止めると、**噛むことを確かめる試験のほうが落ちる。**
  //     → 根に `ratchet.json` が在るときだけ止める。**無い置き場は必ず言う**（標準エラーへ）。
  const missing = SCAN_DIRS.filter((r) => !isDir(pyJoin(root, r)));
  if (missing.length) {
    prErr("  **掃く置き場が無い**: " + missing.join(" ／ "));
    if (["maynae.json", "ratchet.json"].some((n) => exists(pyJoin(root, n)))) {
      prErr("  **`SCAN_DIRS` を直すこと。** 黙って飛ばすと、兄弟を寄せる話の母集団が静かに縮む");
      throw new Exit1();
    }
  }
  for (const rel of SCAN_DIRS) {
    const d = pyJoin(root, rel);
    const fs = sibs(d);
    if (fs.length < 3) continue;                     // 兄弟が少なければ、寄せる話にならない
    const src = new Map<string, string>();
    for (const f of fs) {
      try { src.set(f, readText(pyJoin(d, f), false)); } catch (e) { if (!(e instanceof OSErr)) throw e; }
    }
    const n = src.size;
    const total = [...src.values()].reduce((s, t) => s + t.split("\n").length, 0);
    // 型10 — 定型が何本に在るか
    const common: [string, number][] = [];
    for (const [name, pat] of BOILERPLATE) {
      const re = rx(pat);
      const hit = [...src.values()].filter((t) => re.test(t)).length;
      if (hit >= Math.max(3, Math.floor(n * 2 / 3))) common.push([name, hit]);   // **3分の2以上**に在れば定型と見なす
    }
    // 型5 — 同じものが2つ以上の名前で
    const split: Row["名前の分裂"] = [];
    for (const [name, pats] of SAME_THING) {
      const found = new Map<string, string[]>();
      for (const p of pats) {
        const re = rx(p);
        const who = [...src].filter(([, t]) => re.test(t)).map(([f]) => f);
        if (who.length) found.set(p, who);
      }
      if (found.size >= 2) {
        const sets = [...found.values()].map((w) => new Set(w));
        split.push([name, [...found].map(([p, w]) => [p, w.length] as [string, number]),
          sortedStr([...sets[0]].filter((f) => sets.every((s) => s.has(f))))]);
      }
    }
    out.push({ "場所": rel, "兄弟": n, "行": total, "定型": common, "名前の分裂": split });
  }
  return out;
}

/** rows as Python's json.dumps(rows, ensure_ascii=False, indent=2) / json.dumps(rows, ensure_ascii=False, indent=2) と同じ文 */
function rowsJson(rows: Row[]): string {
  const v: PyJ = rows.map((r) => new Map<string, PyJ>([
    ["場所", r["場所"]], ["兄弟", BigInt(r["兄弟"])], ["行", BigInt(r["行"])],
    ["定型", r["定型"].map(([a, b]) => [a, BigInt(b)])],
    ["名前の分裂", r["名前の分裂"].map(([name, counts, both]) => [name, new Map(counts.map(([p, c]) => [p, BigInt(c)] as [string, PyJ])), both])],
  ]));
  return dumps(v, 2);
}

/** sys.stdin.read(): UTF-8, strict, newlines folded to "\n" (fd 0 is read directly; opening /dev/stdin fails on an empty socket on macOS) /
 *  sys.stdin.read()。UTF-8 で厳しく読み、改行を "\n" に揃える（fd 0 を直に読む。macOS では空の socket の /dev/stdin が開けない） */
function stdinText(): string {
  const b = readFileSync(0);
  const bad = utf8Bad(b);
  if (bad) throw new UnicodeDecodeErr(b, bad);
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(b).replace(/\r\n?/gu, "\n");
}

const listRepr = (xs: string[]): string => "[" + xs.map(reprStr).join(", ") + "]";

//   The description of the help, as argparse's description=__doc__ (one line here) / help の説明（argparse の description=__doc__。ここでは 1 行）
const DESC = "**増えたものが、増えたまま**になっていないかを測る。 族 N-39。 **止めない。** 終了コード は常に 0（**判断しないので、落とさない**）";

export function main(argv: string[] = process.argv.slice(2)): number {
  const PROG = pyBasename(process.argv[1] || SELF);
  const usage = `usage: ${PROG} [-h] [--root ROOT] [--json] [--scan]`;
  const scanHelp = "標準入力の文を型11で走査し、当たった件数だけを出す（**陽性対照の入口**。git に依存しない）";
  const ap: ArgParser = {
    prog: PROG, usage,
    help: `${usage}\n\n${DESC}\n\noptions:\n  -h, --help   show this help message and exit\n  --root ROOT\n  --json\n  --scan       ${scanHelp}\n`,
    acts: [HELP_ACT,
      { opts: ["--root"], dest: "root", kind: "store", nargs: 1, def: "." },
      { opts: ["--json"], dest: "json", kind: "true", nargs: 0, def: false },
      { opts: ["--scan"], dest: "scan", kind: "true", nargs: 0, def: false }],
  };
  try {
    const a = parseArgs(ap, argv) as { root: string; json: boolean; scan: boolean };
    if (a.scan) {
      const stdin = stdinText();
      const [ids, names] = knownFamilies(a.root);
      const hits = scanNames(stdin, ids, names);
      for (const [kind, name] of hits) prErr(`  ${kind}  ${name}`);
      pr(String(hits.length));
      return 0;
    }
    const rows = measure(a.root);
    if (a.json) {
      pr(rowsJson(rows));
      return 0;
    }
    pr("**増えたものが、増えたまま**になっていないか（族 N-39）\n");
    for (const r of rows) {
      pr(`  ${r["場所"]}   兄弟 ${r["兄弟"]}本 / ${r["行"]}行`);
      if (r["定型"].length) {
        pr(`    型10 土台を抜く —— **${r["定型"].length}種**が3分の2以上の本に在る`);
        for (const [name, hit] of r["定型"]) pr(`      ${ljust(name, 14)} ${hit}/${r["兄弟"]}本`);
      }
      for (const [name, counts, both] of r["名前の分裂"]) {
        pr(`    型5 語を先に決める —— **「${name}」が${counts.length}つの名前に割れている**`);
        for (const [p, c] of counts) pr(`      ${ljust(p, 26)} ${c}本`);
        if (both.length) pr(`      **両方持っている本: ${listRepr(both)}**`);
      }
      if (!r["定型"].length && !r["名前の分裂"].length) pr("    当たりなし");
      pr();
    }
    // ---- 文書に当たる型 ----------------------------------------------
    const dm = measureDocs(a.root);
    pr("## 文書に当たる型\n");
    if (dm["型4"].length) {
      pr(`  型4 本質と事情を分ける —— 環境依存の語を含む文書 **${dm["型4"].length}本**`);
      for (const [n, c] of [...dm["型4"]].sort((x, y) => y[1] - x[1]).slice(0, 5)) pr(`      ${rjust(String(c), 3)} 語  ${n}`);
    }
    if (dm["型3"].length) pr(`  型3 効果の種類で切る —— 6行以上で**分類の列が無い表** **${dm["型3"].length}件**`);
    const t9 = new Map(dm["型9"]), t7 = new Map(dm["型7"]);
    const f = t9.get("族→手") ?? 0, rv = t9.get("機構→族") ?? 0;
    pr(`  型9 逆向きも張る —— 族→手 ${f}行 ／ 機構→族 ${rv}行  ${!rv || !f ? "**片方向しか無い**" : "両方在る"}`);
    pr(`  型7 対を揃える —— 族 ${t7.get("族") ?? 0} ／ 手筋 ${t7.get("手筋") ?? 0}`);
    const un = dm["型11"];
    pr(`  型11 名指しを台帳の綴りに揃える —— **台帳にも候補にも無い綴り ${un.length}件**` + (un.length ? "" : "（この枝では0件）"));
    for (const [kind, name] of un) pr(`      ${kind}  ${name}`);
    if (un.length) {
      pr("      → **台帳の綴りに直すか、`candidates.json` に足す。**");
      pr("        実測（PR #254 の32コミット）では **2件とも別名**だった —— 新しい族は 0件");
    }
    pr();
    pr("## 引き金が決まっていない型（**未実装。理由を書く**）\n");
    pr("  型2 原本から生成する  「手で書いた写し」を機械で見分けられない。");
    pr("                        導出できるかは、導出器が在って初めて分かる");
    pr("  型6 一段上げる        「表題が一般名なのに行が部分集合」は**意味**の判定。");
    pr("                        綴りでは決まらない");
    pr("  型8 範囲を広げる      「宣言した範囲より実測が広い」は、");
    pr("                        **宣言がどこに在るか**を人が決めている");
    pr();
    pr("**止めない。** いま寄せる価値があるかは、費用と、形が固まっているかで決まる。");
    pr("早すぎる汎化は、**間違った軸で固める**。");
    return 0;
  } catch (e) {
    if (e instanceof ArgExit) return e.code;
    if (e instanceof Exit1) return 1;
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
