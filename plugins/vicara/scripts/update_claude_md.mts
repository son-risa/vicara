// summary.json -> the SKILL_STATS section of CLAUDE.md (P4, 2026-11-14: rewritten from update_claude_md.py as is).
// summary.json → CLAUDE.md の SKILL_STATS セクション更新（P4、2026-11-14: update_claude_md.py をそのまま書き直した）
//
// 発見者: 記録の外 —— 同上。2026-08-09T06:18 の CLAUDE.md が既に SKILL_STATS で参照している
//
// summary.json is read with the JSON of import_usage.mts, so 1.0 prints as 1.0 and None as None, as the Python one printed them.
// summary.json は import_usage.mts の JSON で読む。Python 版と同じく 1.0 は 1.0、null は None と出る。
import { existsSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PyErr, PyFloat, SysExit, mkdirs, strRepr, cpSlice, expandUser, finish, get, isDict, iter, osErr, pathJoin, print, pyLoads, pyPath, pyRepr, pyStr, pyStrip, readText, truthy, typeName } from "./import_usage.mts";
import type { PyDict, PyVal } from "./import_usage.mts";

function dataDir(): string {
  const raw = pyStrip(process.env.SKILL_OPS_DATA ?? "");
  if (!raw) throw new SysExit("SKILL_OPS_DATA が未設定です。ログの保存先を環境変数で指定してください");
  const d = expandUser(pyPath(raw));
  mkdirs(d);
  return d;
}
/** x[k]: KeyError when absent / 無ければ KeyError */
function at(x: PyVal, k: string): PyVal {
  if (!isDict(x)) throw new PyErr("TypeError", Array.isArray(x) ? "list indices must be integers or slices, not str"
    : typeof x === "string" ? "string indices must be integers, not 'str'" : `'${typeName(x)}' object is not subscriptable`);
  if (!x.has(k)) throw new PyErr("KeyError", pyRepr(k));
  return x.get(k)!;
}
/** s[:10] of a str / 文字列の先頭 10 字 */
function head10(v: PyVal): string {
  if (typeof v !== "string") throw new PyErr("TypeError", `'${typeName(v)}' object is not subscriptable`);
  return cpSlice(v, 0, 10);
}
/** re.sub's replacement text: backslash escapes are read as Python 3.14 reads them, with its error words.
 *  Positions count code points, and " (line, column)" is added when the text has a newline, as re.error does.
 *  置き換え文の \ は Python 3.14 と同じく読む。位置は code point で数え、改行を含めば行と桁を足す（re.error と同じ） */
function template(repl: string, whole: string): string {
  const cs = [...repl];
  const err = (msg: string, pos: number): PyErr => {
    if (!cs.includes("\n")) return new PyErr("re.PatternError", `${msg} at position ${pos}`);
    const before = cs.slice(0, pos);
    const line = before.filter((c) => c === "\n").length + 1, col = pos - before.lastIndexOf("\n");
    return new PyErr("re.PatternError", `${msg} at position ${pos} (line ${line}, column ${col})`);
  };
  const OCT = /^[0-7]$/, DIG = /^[0-9]$/;
  let o = "";
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (c !== "\\") { o += c; continue; }
    const d = cs[i + 1];
    if (d === undefined) throw err("bad escape (end of pattern)", i);
    const m: Record<string, string> = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\" };
    if (d in m) { o += m[d]; i++; continue; }
    if (d === "g") {
      // \g<name>: only group 0 exists (the pattern has no groups) / 群は 0 だけ（パターンに群が無い）
      if (cs[i + 2] !== "<") throw err("missing <", i + 2);
      const close = cs.indexOf(">", i + 3);
      const name = cs.slice(i + 3, close < 0 ? undefined : close).join("");
      if (close === i + 3 || (close < 0 && name === "")) throw err("missing group name", i + 3);
      if (close < 0) throw err("missing >, unterminated name", i + 3);
      if (/^[0-9]+$/.test(name)) {
        if (Number(name) !== 0) throw err(`invalid group reference ${BigInt(name)}`, i + 3);
        o += whole; i = close; continue;
      }
      if (!/^[\p{XID_Start}_]\p{XID_Continue}*$/u.test(name))  // str.isidentifier()
        throw err(`bad character in group name ${strRepr(name)}`, i + 3);
      throw new PyErr("IndexError", `unknown group name ${strRepr(name)}`);
    }
    if (d === "0") {
      let t = "";
      if (OCT.test(cs[i + 2] ?? "")) { t += cs[i + 2]; if (OCT.test(cs[i + 3] ?? "")) t += cs[i + 3]; }
      o += String.fromCharCode(parseInt(t || "0", 8) & 0xff); i += 1 + t.length; continue;
    }
    if (DIG.test(d)) {
      let t = d;
      if (DIG.test(cs[i + 2] ?? "")) {
        t += cs[i + 2];
        if (OCT.test(d) && OCT.test(cs[i + 2]) && OCT.test(cs[i + 3] ?? "")) {
          t += cs[i + 3];
          const v = parseInt(t, 8);
          if (v > 0o377) throw err(`octal escape value \\${t} outside of range 0-0o377`, i);
          o += String.fromCharCode(v); i += 3; continue;
        }
      }
      throw err(`invalid group reference ${Number(t)}`, i + 1);
    }
    if (/^[A-Za-z]$/.test(d)) throw err(`bad escape \\${d}`, i);
    o += "\\" + d; i++;
  }
  return o;
}

export function main(): number {
  return finish(() => {
    const CLAUDE_MD = pathJoin(process.cwd(), "CLAUDE.md");
    const SUMMARY = pathJoin(dataDir(), "summary.json");

    if (!existsSync(SUMMARY)) {
      print("summary.json 未生成、まず analyze_weekly.mts を実行");
      throw new SysExit(1);
    }

    const data = pyLoads(readText(SUMMARY));

    // 表生成
    const lines = ["## Skill 利用統計 (auto-updated: " + head10(at(data, "generated_at")) + ")"];
    lines.push("| skill | 7d | 30d | 成功率 | 平均秒 | 最終使用 |");
    lines.push("|---|---|---|---|---|---|");
    const skills = at(data, "skills");
    if (!isDict(skills)) throw new PyErr("AttributeError", `'${typeName(skills)}' object has no attribute 'items'`);
    // key=lambda x: -x[1]['count_30d']: every key is computed before sorting, so one bad value stops it even alone
    // 並べる前に全部の鍵を計算する。1 行だけでも型が違えば止まる
    const neg = (c: PyVal): number => {
      if (typeof c === "boolean" || typeof c === "number") return -Number(c);
      if (c instanceof PyFloat) return -c.v;
      throw new PyErr("TypeError", `bad operand type for unary -: '${typeName(c)}'`);
    };
    const rows = [...skills].map(([k, v]) => [k, v, neg(at(v, "count_30d"))] as [string, PyVal, number]);
    rows.sort((x, y) => x[2] - y[2]);
    for (const [skill, v] of rows) {
      const lu = at(v, "last_used");
      lines.push(`| ${skill} | ${pyStr(at(v, "count_7d"))} | ${pyStr(at(v, "count_30d"))} | ${pyStr(get(v, "success_rate", "-"))} | ${pyStr(at(v, "avg_elapsed_sec"))} | ${truthy(lu) ? head10(lu) : "-"} |`);
    }

    // **未測定を空と混同しない。**
    //   以前は `if data['dead_candidates']:` と書いていた。未測定を表す null と
    //   測って0件を表す [] が、どちらも偽になる。出す側は分けていたのに、
    //   読む側が同じ扱いにしていた (2026-08-14)。
    //   契約 (schema/summary.schema.json) は Result 形なので、status を見る。
    //   **実施できなかった判定は、実施したものと同じ大きさで出す。**
    const render = (name: string, title: string, fmt: (x: PyVal) => string): void => {
      const js = get(data, "judgements");
      const r = get(truthy(js) ? js : new Map(), name);
      if (r === null) {
        lines.push(`\n### ${title}\n- 判定が出力に無い（分析器の版が古い可能性）`);
        return;
      }
      if (at(r, "status") === "not_measured") {
        lines.push(`\n### ${title}\n- **未実施** — ${pyStr(at(r, "reason"))}`);
        return;
      }
      const v0 = at(r, "value");
      const v = truthy(v0) ? iter(v0) : [];
      lines.push(`\n### ${title}`);
      lines.push(v.length ? v.map(fmt).join("\n") : "- 該当なし（判定は実施した）");
    };

    render("dead skill", "Dead skill 候補", (s) => `- ${pyStr(s)} → archive/ 提案`);
    render("スキル別失敗率", "改善候補 (成功率<70%)", (s) => `- ${pyStr(s)} → debug推奨`);

    const inp0 = get(data, "input");
    const inp = truthy(inp0) ? inp0 : new Map();
    if (get(inp, "coverage_verifiable") === false) lines.push("\n> 網羅性は確かめられない。入力が上限に達している可能性がある");

    const newSection = "<!-- SKILL_STATS_BEGIN -->\n" + lines.join("\n") + "\n<!-- SKILL_STATS_END -->";

    if (existsSync(CLAUDE_MD)) {
      let text = readText(CLAUDE_MD);
      const pattern = /<!-- SKILL_STATS_BEGIN -->[\s\S]*?<!-- SKILL_STATS_END -->/g;
      if (pattern.test(text)) {
        pattern.lastIndex = 0;
        text = text.replace(pattern, (m) => template(newSection, m));
      } else {
        text = text + "\n\n" + newSection;
      }
      write(CLAUDE_MD, text);
      print("✓ CLAUDE.md 更新完了");
    } else {
      print("! CLAUDE.md 不在、新規作成");
      write(CLAUDE_MD, newSection);
    }
    return 0;
  });
}
function write(path: string, text: string): void {
  try { writeFileSync(path, text, "utf-8"); } catch (e) { throw osErr(e, path); }
}
export type { PyDict };

const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
