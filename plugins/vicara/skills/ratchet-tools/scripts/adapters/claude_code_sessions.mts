// [Claude Code only] Take the details of skill use out of the session logs (P4, 2026-11-14: rewritten from claude_code_sessions.py as is).
// [Claude Code 専用] セッションログからスキル使用の詳細を取り出す。（P4、2026-11-14: claude_code_sessions.py をそのまま書き直した）
//
// なぜ adapters/ にあるのか:
//   読む先が ~/.claude/projects/<encoded-cwd>/*.jsonl という、
//   Claude Code だけの形式である。分析器がこの形式を直接知っていると、
//   実行系が増えるたびに分析器を書き換えることになる。
//   実行系固有のものは adapters/ に集める (docs/00)。
//
//   本体 (analyze_weekly.py) は usage_log 形式だけを読む。
//   取れる項目・取れない項目は platform/claude-code.json にある。
//
// ---- （Python 版では 2 つ目の docstring。中身は使われていない式だが、経緯なのでそのまま移す）----
// Claude Code のセッションログからスキル利用実態を解析する。
//
// なぜ log_usage.py を置き換えるのか:
//   従来の層1は「各スキルが MUST DO FIRST で log_usage.py を実行する」前提だった。
//   これはモデルの自発的な実行に依存するため、実行されなければ何も残らない。
//   実際 2026-08-09〜10 の10時間・86ターンのセッションでは、
//   スキルが1度も呼ばれず、log_usage.py も1度も実行されなかった
//   (動作確認で手動実行した1件のみ)。
//
//   セッションログは実行系が自動記録するため、モデルの協力を必要としない。
//   「スキルを使ったと申告した記録」ではなく「使った記録」が取れる。
//
// 読むもの:
//   ~/.claude/projects/<encoded-cwd>/<session-id>.jsonl
//     type=assistant  … message.usage にトークン内訳、content[] に tool_use
//     type=user       … content が str のものがユーザ発話 (ターンの区切り)
//
// 出力:
//   標準出力のサマリ + --out で JSON
//
// Usage:
//   node claude_code_sessions.mts                    # 直近セッション
//   node claude_code_sessions.mts --all              # 全セッション
//   node claude_code_sessions.mts --project <path>   # 別プロジェクト
//   node claude_code_sessions.mts --skills-dir <dir> # description コスト算出に使う
//   node claude_code_sessions.mts --out report.json
//
// **Python との違い**（claude_code_sessions.py と同じ入力で stdout・stderr・rc・書いた file を突き合わせた）:
//   cc_logs.mts の頭の註と同じ。JSON・repr・argparse の写しは ../cc_logs.mts から import する。
//   - 時刻（timestamp）は datetime.fromisoformat の受ける形のうち、日付 YYYY-MM-DD / YYYYMMDD・区切り 1 字・
//     時刻 HH[:MM[:SS[.f]]] / HHMMSS・時差 ±HH[:MM[:SS[.f]]] / ±HHMM だけを読む（ISO の週の日付などは読めずに止まる）。
import { realpathSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ArgExit, Counter, HELP_ACT, OSErr, PyError, PyFloat, cmpCp, cpLen, cpSlice, crashed, dget, dumps, expanduser,
  floatRepr, fmtComma, isDir, listdirRaw, ljust, loads, parseArgs, pr, pyAdd, pyDirname, pyFixed, pyIter, pyJoin,
  pyOr, pyRound, pyStr, pyTruthy, readText, rjust, commas, toNum, typeName, isLink,
  type ArgParser, type PyJ,
} from "../cc_logs.mts";

/** cwd → ~/.claude/projects 配下のディレクトリ名 (英数以外を - に置換). */
export function encodedDir(cwd: string): string {
  return cwd.replace(/[^A-Za-z0-9]/gu, "-");
}

type Num = bigint | PyFloat;
type Turn = {
  prompt: string; ts: PyJ; out: Num; cache_w: Num; cache_r: Num; inp: Num; api: Num; tools: Counter; skills: PyJ[];
};
type Meta = { path: string; model: PyJ; cwd: PyJ };
const TOK = ["out", "cache_w", "cache_r", "inp", "api"] as const;

/** 1セッションを (turns, meta) に整形する。

    turn = 1ユーザ発話とそれに続く assistant 応答群。 */
export function loadSession(path: string): [Turn[], Meta] {
  const turns: Turn[] = [];
  let cur: Turn | null = null;
  const meta: Meta = { path, model: null, cwd: null };
  //   open(path) は既定の文字コード（UTF-8・strict）で読む。読めない byte があれば Python と同じく止まる
  for (const line of readText(path).split("\n")) {
    let d: PyJ;
    try { d = loads(line); } catch { continue; }
    const t = dget(d, "type");
    if (t === "user") {
      const c = dget(dget(d, "message", new Map()), "content");
      if (typeof c === "string") {                      // ユーザ発話 = ターン境界
        if (cur) turns.push(cur);
        cur = { prompt: cpSlice(c, 0, 80), ts: dget(d, "timestamp"),
          out: 0n, cache_w: 0n, cache_r: 0n, inp: 0n, api: 0n, tools: new Counter(), skills: [] };
      }
    } else if (t === "assistant" && cur !== null) {
      const m = pyOr(dget(d, "message", new Map()), new Map());
      meta.model = pyTruthy(meta.model) ? meta.model : dget(m, "model");
      meta.cwd = pyTruthy(meta.cwd) ? meta.cwd : dget(d, "cwd");
      const u = pyOr(dget(m, "usage", new Map()), new Map());
      cur.api = pyAdd(cur.api, 1n, "+=");
      cur.out     = pyAdd(cur.out, dget(u, "output_tokens", 0n), "+=");
      cur.cache_w = pyAdd(cur.cache_w, dget(u, "cache_creation_input_tokens", 0n), "+=");
      cur.cache_r = pyAdd(cur.cache_r, dget(u, "cache_read_input_tokens", 0n), "+=");
      cur.inp     = pyAdd(cur.inp, dget(u, "input_tokens", 0n), "+=");
      for (const c of pyIter(pyOr(dget(m, "content"), []))) {
        if (c instanceof Map && c.get("type") === "tool_use") {
          cur.tools.inc(c.get("name") ?? null);
          if (c.get("name") === "Skill") {
            const s = dget(pyOr(c.get("input") ?? null, new Map()), "skill");
            if (pyTruthy(s)) cur.skills.push(s);
          }
        }
      }
    }
  }
  if (cur) turns.push(cur);
  return [turns, meta];
}

/** os.path.getmtime。Python と同じく秒と ns から float を作る */
function getmtime(p: string): number {
  let st;
  try { st = statSync(p, { bigint: true }); } catch (e) { throw new OSErr(e, p); }
  const sec = st.mtimeNs / 1000000000n, ns = st.mtimeNs % 1000000000n;
  return Number(sec) + Number(ns) * 1e-9;
}

//   frontmatter の description を拾う。Python の re（re.M・\s・\w・.・\Z）と同じ字の範囲に書き換えた
const S = "[\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]";
const FM = /^---\n([\s\S]*?)\n---\n/;
const DESC = new RegExp(`description:${S}*(?:>-|>|\\|)?${S}*\\n?((?:[ \\t]+[^\\n]*\\n?|[^\\n]*\\n?)+?)`
  + `(?=(?:(?<![\\s\\S])|(?<=\\n))[\\p{L}\\p{N}_]|(?![\\s\\S]))`, "u");

type Desc = { chars: number; approx_tokens: number; installed_at: number };
/** 各スキルの description 長 (概算トークン = 文字数/2) を返す。

    description は system prompt に常駐するため、
    セッション中の全 API 呼び出しで再読込される。 */
export function skillDescriptions(skillsDir: string): Map<string, Desc> {
  const out = new Map<string, Desc>();
  //   glob(skills_dir/*/SKILL.md) を並べたもの。* は . で始まる名前を除く・dir だけ（link の先が dir でもよい）
  const paths: string[] = [];
  let names: string[] = [];
  try { names = listdirRaw(skillsDir); } catch { /* 無ければ空 */ }
  for (const n of names) {
    if (n.startsWith(".")) continue;
    const dir = pyJoin(skillsDir, n);
    if (!isDir(dir)) continue;
    const p = pyJoin(dir, "SKILL.md");
    if (lexists(p)) paths.push(p);
  }
  for (const p of paths.sort(cmpCp)) {
    const name = pyBaseName(pyDirname(p));
    const txt = readText(p);
    const m = FM.exec(txt);
    if (!m) continue;
    const fm = m[1];
    const d = DESC.exec(fm + "\n");
    const desc = (d ? d[1] : "").replace(new RegExp(`^${S}+|${S}+$`, "gu"), "");
    out.set(name, { chars: cpLen(desc), approx_tokens: Math.max(1, Math.floor(cpLen(desc) / 2)),
      installed_at: getmtime(pyDirname(p)) });
  }
  return out;
}
const lexists = (p: string): boolean => { try { statSync(p); return true; } catch { return isLink(p); } };
const pyBaseName = (p: string): string => p.slice(p.lastIndexOf("/") + 1);

/** pathlib の str(Path(a) / b / …)（// と末尾の / と . を落とす） */
function purePath(...parts: string[]): string {
  let s = "";
  for (const p of parts) s = p.startsWith("/") || !s ? p : !p ? s : s.endsWith("/") ? s + p : s + "/" + p;
  const lead = s.startsWith("//") && !s.startsWith("///") ? "//" : s.startsWith("/") ? "/" : "";
  const r = lead + s.split("/").filter((x) => x !== "" && x !== ".").join("/");
  return r || ".";
}

/** datetime.fromisoformat(s).timestamp()。時差が無ければ手元の時刻として読む */
function isoTimestamp(s: string): number {
  const bad = (): never => { throw new PyError("ValueError", `Invalid isoformat string: ${reprQ(s)}`); };
  const dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(s) ?? /^(\d{4})(\d{2})(\d{2})/.exec(s);
  if (!dm) return bad();
  const [y, mo, dd] = [Number(dm[1]), Number(dm[2]), Number(dm[3])];
  let rest = s.slice(dm[0].length);
  let H = 0, M = 0, Sec = 0, us = 0, off: number | null = null;
  if (rest) {
    rest = [...rest].slice(1).join("");               // 区切りは何の字でも 1 字
    const tzAt = rest.search(/[+-]/);
    const tm = tzAt >= 0 ? rest.slice(0, tzAt) : rest, tz = tzAt >= 0 ? rest.slice(tzAt) : "";
    const t = /^(\d{2})(?::(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?$/.exec(tm) ?? /^(\d{2})(\d{2})?(\d{2})?(?:[.,](\d+))?$/.exec(tm);
    if (!t) return bad();
    H = Number(t[1]); M = Number(t[2] ?? 0); Sec = Number(t[3] ?? 0); us = t[4] ? Number(t[4].slice(0, 6).padEnd(6, "0")) : 0;
    if (tz) {
      const z = /^([+-])(\d{2})(?::?(\d{2})(?::?(\d{2})(?:\.(\d{1,6}))?)?)?$/.exec(tz);
      if (!z) return bad();
      const zs = Number(z[2]) * 3600 + Number(z[3] ?? 0) * 60 + Number(z[4] ?? 0);
      if (Number(z[2]) > 23 || Number(z[3] ?? 0) > 59 || Number(z[4] ?? 0) > 59) return bad();
      off = (z[1] === "-" ? -1 : 1) * (zs * 1e6 + (z[5] ? Number(z[5].padEnd(6, "0")) : 0));
    }
  }
  const dim = new Date(Date.UTC(2000, mo, 0)).getUTCDate();
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = mo === 2 ? (leap ? 29 : 28) : dim;
  if (y < 1 || mo < 1 || mo > 12 || dd < 1 || dd > days) return bad();
  let plusDay = 0;
  if (H === 24 && M === 0 && Sec === 0 && us === 0) { H = 0; plusDay = 1; }
  if (H > 23 || M > 59 || Sec > 59) return bad();
  if (off !== null) {
    const u = new Date(0);
    u.setUTCFullYear(y, mo - 1, dd + plusDay);
    u.setUTCHours(H, M, Sec, 0);
    return (u.getTime() / 1000 * 1e6 + us - off) / 1e6;
  }
  const l = new Date(0);
  l.setFullYear(y, mo - 1, dd + plusDay);
  l.setHours(H, M, Sec, 0);
  return l.getTime() / 1000 + us / 1e6;
}
const reprQ = (s: string): string => pyStr([s]).slice(1, -1);

/** min(xs)。str どうし・数どうしだけ比べられる */
function pyMin(xs: PyJ[]): PyJ | null {
  let best: PyJ | null = null, first = true;
  const kind = (v: PyJ): string => typeof v === "string" ? "s" : typeof v === "boolean" || typeof v === "bigint" || v instanceof PyFloat ? "n" : "x";
  const num = (v: PyJ): number => typeof v === "boolean" ? Number(v) : toNum(v as bigint | PyFloat);
  for (const x of xs) {
    if (first) { best = x; first = false; continue; }
    const a = kind(x), b = kind(best!);
    if (a !== b || a === "x") throw new PyError("TypeError", `'<' not supported between instances of '${typeName(x)}' and '${typeName(best)}'`);
    if (a === "s" ? cmpCp(x as string, best as string) < 0 : num(x) < num(best!)) best = x;
  }
  return best;
}

//   dict の鍵を json の鍵へ（None→null・True→true・数→その文字）
const jsonKey = (k: PyJ): string => typeof k === "string" ? k : k === null ? "null" : k === true ? "true" : k === false ? "false"
  : k instanceof PyFloat ? floatRepr(k.v) : String(k);
const counterDict = (c: Counter): Map<string, PyJ> => new Map([...c.m.values()].map(([k, n]) => [jsonKey(k), BigInt(n)]));

//   argparse の文面。折り返しは端末の幅 80 のときの Python と同じ形
const USAGE = "usage: claude_code_sessions.mts [-h] [--project PROJECT] [--all]\n"
  + "                                [--skills-dir SKILLS_DIR] [--out OUT]";
const ARGS: ArgParser = {
  prog: "claude_code_sessions.mts", usage: USAGE,
  help: `${USAGE}

options:
  -h, --help            show this help message and exit
  --project PROJECT
  --all                 全セッションを対象
  --skills-dir SKILLS_DIR
  --out OUT
`,
  acts: [HELP_ACT,
    { opts: ["--project"], dest: "project", kind: "store", nargs: 1, def: process.cwd() },
    { opts: ["--all"], dest: "all", kind: "true", nargs: 0, def: false },
    { opts: ["--skills-dir"], dest: "skills_dir", kind: "store", nargs: 1, def: null },
    { opts: ["--out"], dest: "out", kind: "store", nargs: 1, def: null }],
};

const n12 = (x: Num): string => rjust(fmtComma(x), 12);

function run(argv: string[]): number {
  const a = parseArgs(ARGS, argv);
  const skillsDir = a.skills_dir as string | null, outPath = a.out as string | null;

  const base = purePath(expanduser(), ".claude", "projects", encodedDir(a.project as string));
  //   glob(base/*.jsonl) を mtime で並べる。glob は readdir の順で返し、sorted は安定
  let names: string[] = [];
  try { names = listdirRaw(base); } catch { /* 無ければ空 */ }
  const found = names.filter((n) => !n.startsWith(".") && n.endsWith(".jsonl")).map((n) => pyJoin(base, n));
  const keyed = found.map((f) => [f, getmtime(f)] as [string, number]);
  const files = keyed.sort((x, y) => x[1] - y[1]).map(([f]) => f);
  if (!files.length) {
    process.stderr.write(`セッションログが見つかりません: ${base}\n`);
    return 1;
  }
  const targets = a.all ? files : files.slice(-1);

  const allTurns: Turn[] = [], metas: Meta[] = [];
  for (const f of targets) {
    const [t, m] = loadSession(f);
    allTurns.push(...t); metas.push(m);
  }

  const tot = new Map<string, Num>();
  const tools = new Counter();
  const skillsUsed = new Counter();
  for (const t of allTurns) {
    for (const k of TOK) tot.set(k, pyAdd(tot.get(k) ?? 0n, t[k], "+="));
    for (const [k, n] of t.tools.m.values()) tools.inc(k, n);
    for (const s of t.skills) skillsUsed.inc(s, 1, null);
  }
  const T = (k: string): Num => tot.get(k) ?? 0n;

  const nApi = Math.max(toNum(T("api")), 1);
  const ctxAvg = toNum(pyAdd(pyAdd(T("cache_r"), T("cache_w")), T("inp"))) / nApi;

  pr(`═══ 対象 ${targets.length} セッション / ${allTurns.length} ターン ═══`);
  pr(`  model: ${pyStr(metas[0].model)}  cwd: ${pyStr(metas[0].cwd)}`);
  pr(`\n── トークン ──`);
  pr(`  output          ${n12(T("out"))}`);
  pr(`  cache 書込      ${n12(T("cache_w"))}`);
  pr(`  cache 読出      ${n12(T("cache_r"))}`);
  pr(`  API 呼び出し    ${n12(T("api"))} 回`);
  pr(`  平均コンテキスト ${rjust(commas(pyFixed(ctxAvg, 0)), 12)} tokens/回`);

  pr(`\n── ツール使用 ──`);
  for (const [k, v] of tools.mostCommon(10)) pr(`  ${rjust(String(v), 6)}  ${pyStr(k)}`);

  pr(`\n── Skill 呼び出し ──`);
  if (skillsUsed.size) {
    for (const [k, v] of skillsUsed.mostCommon()) pr(`  ${rjust(String(v), 6)}  ${pyStr(k)}`);
  } else {
    pr("  なし (0回)");
  }

  const report = new Map<string, PyJ>([
    ["sessions", BigInt(targets.length)], ["turns", BigInt(allTurns.length)],
    ["tokens", new Map<string, PyJ>([...tot].map(([k, v]) => [k, v as PyJ]))], ["ctx_avg", pyRound(ctxAvg)],
    ["tools", counterDict(tools)], ["skills_used", counterDict(skillsUsed)],
  ]);

  // description の常駐コスト = desc_tokens × API 呼び出し回数
  let descs = new Map<string, Desc>();
  let totalCost = 0;
  if (skillsDir) {
    descs = skillDescriptions(skillsDir);
    pr(`\n── description の常駐コスト ──`);
    pr(`  (system prompt に常駐し、API 呼び出しのたびに再読込される)`);
    pr(`  ${ljust("skill", 32)}${rjust("desc", 7)}${rjust("×API", 14)}  呼び出し`);
    const rows: Map<string, PyJ>[] = [];
    let unused = 0;
    for (const [name, d] of [...descs].sort((x, y) => cmpCp(x[0], y[0]))) {
      const cost = d.approx_tokens * nApi;
      const used = skillsUsed.get(name);
      const mark = used ? "" : "  ← 未使用";
      pr(`  ${ljust(name, 32)}${rjust(String(d.approx_tokens), 7)}${rjust(commas(String(cost)), 14)}${rjust(String(used), 6)}回${mark}`);
      rows.push(new Map<string, PyJ>([["skill", name], ["desc_tokens", BigInt(d.approx_tokens)],
        ["resident_cost", BigInt(cost)], ["invocations", BigInt(used)]]));
      totalCost += cost;
      if (used === 0) unused += cost;
    }
    pr(`\n  合計 ${commas(String(totalCost))} tokens / うち未使用スキル分 ${commas(String(unused))}`);
    if (pyTruthy(T("cache_r"))) {
      pr(`  cache読出全体に占める割合: ${pyFixed(totalCost / toNum(T("cache_r")) * 100, 2)}%`);
    }
    report.set("descriptions", rows);
  }

  pr(`\n── 判定 ──`);

  // 「呼ばれなかった」を結論にする前に、呼べる状態だったかを確かめる。
  // スキル一覧はセッション起動時に読み込まれるため、セッション途中で
  // 設置したスキルは当セッションでは認識されない可能性が高い。
  const sessStart = pyMin(allTurns.map((t) => t.ts).filter((x) => pyTruthy(x)));
  if (skillsDir && pyTruthy(sessStart)) {
    if (typeof sessStart !== "string") throw new PyError("AttributeError", `'${typeName(sessStart)}' object has no attribute 'replace'`);
    const st = isoTimestamp(sessStart.replaceAll("Z", "+00:00"));
    const late = [...descs].filter(([, d]) => d.installed_at > st).map(([n]) => n);
    if (late.length) {
      pr(`  ⚠️ セッション開始後に設置されたスキル: ${late.join(", ")}`);
      pr("     当セッションでは認識されていない可能性が高い。");
      pr("     この期間の「呼び出し0回」を未使用の根拠にしてはならない。");
    }
  }

  if (!skillsUsed.size) {
    pr("  ℹ️ Skill 呼び出しが0回。ただし次を確認するまで「不要」と判断しない:");
    pr("     (a) セッション開始時点で設置済みだったか (上の警告を参照)");
    pr("     (b) そのスキルが扱う領域の作業が実際に発生したか");
    pr("     (c) 作業が直接指示で進んでいないか");
    pr("         — 「これを実行して」で進むとスキルは呼ばれない。");
    pr("           スキルは「どうすべきか」という問いに対して呼ばれる。");
  }

  if (skillsDir && pyTruthy(T("cache_r")) && totalCost / toNum(T("cache_r")) < 0.01) {
    pr("  ℹ️ description の常駐コストは cache読出全体の1%未満。");
    pr("     配置の最適化より、ツール出力の冗長性を削る方が効果が大きい。");
    const top = tools.mostCommon(1);
    if (top.length) pr(`     このセッションでは ${pyStr(top[0][0])} が ${top[0][1]}回で支配的。`);
  }

  if (outPath) {
    try { writeFileSync(outPath, dumps(report, 2), "utf-8"); } catch (e) { throw new OSErr(e, outPath); }
    pr(`\n→ ${outPath}`);
  }
  return 0;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof ArgExit) return e.code;
    if (e instanceof PyError) return crashed(e);
    throw e;
  }
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
