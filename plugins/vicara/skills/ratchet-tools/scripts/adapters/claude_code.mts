// Turn Claude Code's usage records into the usage_log form (P4, 2026-11-14: rewritten from claude_code.py as is).
// Claude Code の使用記録を usage_log 形式に変換する。（P4、2026-11-14: claude_code.py をそのまま書き直した）
//
// なぜアダプタに分けるのか:
//   分析器が実行系のログ形式を直接知っていると、実行系が増えるたびに
//   分析器を書き換えることになる。分析器は usage_log 形式だけを読み、
//   実行系ごとの事情はここで吸収する (docs/00「実行系名で分岐を書かない」)。
//
// **供給されているのに使用記録が無いスキルを、0回として出す。**
//   skillUsage は「一度でも使われたスキル」しか持たない。そのまま渡すと、
//   **一度も使われていないスキルが記録に現れず、dead skill が最も見つけたい
//   ものを構造的に取りこぼす** (実測 2026-08-14)。ディスク上のスキルを数えて
//   差分を usage_count=0 で補う。
//   ただし組み込みスキルはディスクに無いので、**供給の全体は分からない。**
//   分からないことは報告する — coverage に出す。
//
// **何を出せなかったかも報告する。**
//   Claude Code の skillUsage は {usageCount, lastUsedAt} しか持たない。
//   トークンは別ファイルにあり、結合キーが無い。
//   出せない項目を黙って空にすると、成功率の空欄が「失敗なし」と読まれる。
//   取れないものは platform/claude-code.json の usage_log.unavailable に
//   宣言してあり、ここではそれをそのまま報告する。
//
// 使い方:
//   node adapters/claude_code.mts            # jsonl を標準出力へ
//   node adapters/claude_code.mts --report   # 出せた項目/出せない項目を表示
//
// **Python との違い**（claude_code.py と同じ入力で stdout・stderr・rc を突き合わせた）: cc_logs.mts の頭の註と同じ。
//   JSON・repr・argparse の写しは ../cc_logs.mts から import する。
import { realpathSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ArgExit, HELP_ACT, JSONDecodeErr, OSErr, PyError, UnicodeDecodeErr, cmpCp, crashed, dget, dumps, expanduser, isDir,
  loadJson, parseArgs, pr, prErr, pyBasename, pyItems, pyJoin, pyJoinStr, pyIter, pyLen, pyOr, pyStr, sortedStr, walk,
  type ArgParser, type PyJ,
} from "../cc_logs.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
//   **隣を見る。**（2026-09-16。②2b-2。この器が `ratchet-tools/` に入った）
//     `platform/` は同じ包みの中に在るので、**隣を見れば移動で腐らない**。
//     `check_platforms.py:32`（`HERE/../platform`）・`check_skill.py:38`・
//     `import_usage.py:35`・`analyze_weekly.py`（`schema`）と**同じ形**になった。
//   **これで、包みを跨ぐ道が 0 になった。**（2026-09-16）
//     ②2b-1 の独立レビューの実測 —— 隣を見る器 **4 本** / 跨ぐ器 **1 本**（これ）。
//     跨いでいたので**4 階層の相対**を書いており、**2 度壊した**
//     （2b-1 で `FileNotFoundError`、この便で `parent×4` が `plugins/vicara` を指す）。
const PROFILE = pyJoin(HERE, "..", "..", "platform", "claude-code.json");
const SOURCE = pyJoin(expanduser(), ".claude.json");
// **供給されていると言える置き場だけを見る。**
//   ~/.claude/plugins/marketplaces/ を入れて 27 件を拾い、その全部が
//   dead になった (2026-08-14)。あれはカタログのキャッシュで、
//   導入もされていなければ供給もされていない。
//   **ファイルがあることは供給の証拠ではない。**
const SKILL_DIRS = [
  pyJoin(expanduser(), ".claude", "skills"),
  pyJoin(process.cwd(), ".claude", "skills"),
];
// 数えられないもの。**黙って0にせず、報告する**
const NOT_COUNTED = [
  "組み込みスキル (ディスクに無い)",
  "プラグイン由来のスキル (導入済みの一覧を判定する手段が無い。"
  + "marketplaces/ はカタログであって導入ではない)",
];

/** 供給されていると言えるスキル名を集める。**供給の下限**であって
    全体ではない。数えられない範囲は NOT_COUNTED に書く */
export function skillsOnDisk(dirs: string[] | null = null): Set<string> {
  const found = new Set<string>();
  for (const base of dirs !== null ? dirs : SKILL_DIRS) {
    if (!isDir(base)) continue;
    for (const [cur, , files] of walk(base)) if (files.includes("SKILL.md")) found.add(pyBasename(cur));
  }
  return found;
}

export const loadProfile = (): PyJ => loadJson(PROFILE);

/** {skill: {usageCount, lastUsedAt}} を取り出す。無ければ空 */
export function readUsage(path: string = SOURCE): [Map<string, PyJ> | null, string | null] {
  let d: PyJ;
  try { d = loadJson(path); } catch (e) {
    if (e instanceof OSErr || e instanceof UnicodeDecodeErr || e instanceof JSONDecodeErr) return [null, `${path} を読めない (${e.message})`];
    throw e;
  }
  const u = dget(d, "skillUsage");
  if (!(u instanceof Map)) return [null, `${path} に skillUsage が無い`];
  return [u, null];
}

/** usage_log 形式へ。**無い項目は出さない。** None を入れると
    「取れなかった」と「値が無かった」が混ざる */
export function* toUsageLog(usage: Map<string, PyJ>, onDisk: Iterable<string> = []): Generator<Map<string, PyJ>> {
  for (const [skill, v] of [...usage].sort((x, y) => cmpCp(x[0], y[0]))) {
    // **これはイベント列ではなくスナップショット。** 1行が「これまで N 回」
    //   を表す。判定側が形を見分けられるよう、種別をデータに載せる
    //   (実行系名で分岐させない — docs/00)
    const rec = new Map<string, PyJ>([["skill", skill], ["record_type", "snapshot"]]);
    if (v instanceof Map) {
      if (v.has("usageCount")) rec.set("usage_count", v.get("usageCount")!);
      if (v.has("lastUsedAt")) rec.set("last_used_at", v.get("lastUsedAt")!);
    }
    yield rec;
  }
  // **記録に無い = 使われていない。** 欄の不在で表すと判定側から見えない
  for (const skill of sortedStr([...new Set(onDisk)].filter((s) => !usage.has(s)))) {
    yield new Map<string, PyJ>([["skill", skill], ["record_type", "snapshot"], ["usage_count", 0n]]);
  }
}

//   argparse の文面。折り返しは端末の幅 80 のときの Python と同じ形
const USAGE = "usage: claude_code.mts [-h] [--source SOURCE] [--report]";
const ARGS: ArgParser = {
  prog: "claude_code.mts", usage: USAGE,
  help: `${USAGE}\n\noptions:\n  -h, --help       show this help message and exit\n  --source SOURCE\n  --report\n`,
  acts: [HELP_ACT,
    { opts: ["--source"], dest: "source", kind: "store", nargs: 1, def: SOURCE },
    { opts: ["--report"], dest: "report", kind: "true", nargs: 0, def: false }],
};

/** ", ".join(x)。x は Python と同じく何でも回す（文字列は字ごと、dict は鍵） */
function joinAny(x: PyJ): string {
  if (typeof x !== "string" && !Array.isArray(x) && !(x instanceof Map)) throw new PyError("TypeError", "can only join an iterable");
  return pyJoinStr(", ", pyIter(x));
}

export function main(argv: string[] = process.argv.slice(2)): number {
  try {
    const a = parseArgs(ARGS, argv);

    const prof = loadProfile();
    const ul = dget(prof, "usage_log", new Map());
    const [usage, err] = readUsage(a.source as string);

    const onDisk = skillsOnDisk();

    if (a.report) {
      pr(`platform  ${pyStr(dget(prof, "platform"))}`);
      pr(`source    ${pyStr(dget(ul, "source"))}`);
      if (err) pr(`状態      読めない — ${err}`);
      else pr(`状態      ${pyLen(usage!)} スキル分`);
      pr(`実体あり  ${onDisk.size} スキル `
        + `(未使用 ${[...onDisk].filter((s) => !(usage ?? new Map()).has(s)).length} を0回として出す)`);
      pr("coverage  **供給の全体は分からない。** 数えられないもの:");
      for (const why of NOT_COUNTED) pr(`          - ${why}`);
      pr(`出せる    ${joinAny(dget(ul, "available", [])) || "(無し)"}`);
      pr(`出せない  ${joinAny(dget(ul, "unavailable", [])) || "(無し)"}`);
      for (const [k, why] of pyItems(pyOr(dget(ul, "notes"), new Map()))) pr(`          ${k}: ${pyStr(why)}`);
      pr("\n出せない項目に依存する判定は、実施せず「未実施」と出すこと " + "(docs/00)");
      return !err ? 0 : 1;
    }

    if (err) {
      prErr(err);
      return 1;
    }
    for (const rec of toUsageLog(usage!, onDisk)) pr(dumps(rec));
    return 0;
  } catch (e) {
    if (e instanceof ArgExit) return e.code;
    if (e instanceof PyError) return crashed(e);
    throw e;
  }
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
