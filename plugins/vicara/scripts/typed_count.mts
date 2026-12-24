#!/usr/bin/env node
// **How often a form of command was typed** — a reviewer who finds a way around a gate counts it before weighing it (2026-12-25, owner's word).
// It reads the Bash calls in the conversation records and writes nothing to them. It never prints the text of a command.
// **その書き方の命令が何回打たれたか** —— 門のすり抜けを見つけた査読者が、重さを決める前に数える（2026-12-25、オーナーの許し）。
// 会話の記録の Bash の呼びを読むだけで、そこには何も書かない。命令の文は出さない。
//
//   typed  / 打った:       the form starts outside heredoc bodies and quoted text / 形の始まりが、heredoc の本文と引用の中の外に在る
//   quoted / 引用の中だけ: only inside those: an example in a document, or a command handed to `bash -c` or ssh. Open those records /
//                          外した所にだけ在る。文書の例のことも、`bash -c` や ssh に渡した命令のこともある。その記録を開いて見る
//   A count of 0 makes a finding optional, so a 0 that only means "could not look" ends with rc 2: an example the expression does not match,
//   no command read, a machine that did not answer /
//   0 回は指摘を任意に変えるので、「見られなかった」だけの 0 は rc 2 で終える: 式が自分の例に当たらない・命令が 1 本も読めない・答えない PC が在る
//
//   Usage / 使い方:
//     node typed_count.mts <forms.json> [--days 28] [--host <ssh name>]... [--projects <dir>]
//       forms.json  [{ "name": "…", "re": "a JavaScript regular expression", "example": "a command that gets past the gate" }]
//       --host      counts that machine too; this file goes there over ssh's standard input / その PC でも数える。この file を ssh の標準入力で渡す
//
// This file imports nothing of its own repository, because it also runs from standard input on another machine /
// 別の PC では標準入力から走るので、この repo のほかの file を読み込まない
import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const DAY = 86400_000;
export type Form = { name: string; re: string; example: string };
type Hit = { typed: number; quoted: number; talks: number; open: string[] };
export type Count = { host: string; commands: number; files: number; bad: number; hits: Hit[] };

const hide = (x: string): string => "\u0001".repeat(x.length);
/** The same length, with heredoc bodies blanked / 長さは同じまま、heredoc の本文を伏せた命令 */
const noDocs = (cmd: string): string => cmd.replace(/(<<-?[ \t]*(['"]?)([\w.-]+)\2[^\n]*\n)((?:[\s\S]*?\n)?[ \t]*\3)(?=\n|$)/gu, (_, head: string, _q, _t, body: string) => head + hide(body));
/** The command on one line where a backslash broke it. A heredoc body stays: joined to its last line, the end mark would be lost /
 *  「\」で継いだ行をつないだ命令。heredoc の本文はそのまま。つなぐと終わりの印が消え、文書の中の例が命令に見える */
export function joined(cmd: string): string {
  const d = noDocs(cmd);
  return cmd.replace(/[ \t]*\\\n[ \t]+|\\\n/gu, (m: string, at: number) => (d[at] === "\u0001" ? m : m === "\\\n" ? "" : " "));
}
//   Read from the head, so that a quote in a comment or after a backslash opens nothing / 頭から順に読む。註の中と「\」の後ろの引用符は、引用を開かない
const TOKENS = /\\[\s\S]|(?<=^|[\s;|&()])#[^\n]*|\$'(?:\\[\s\S]|[^'\\])*'|'[^']*'|"(?:\\[\s\S]|[^"\\])*"/gu;
/** The same length, with heredoc bodies, quoted text and comments blanked / 長さは同じまま、heredoc の本文・引用の中・註を伏せた命令 */
export function blanked(cmd: string): string {
  return noDocs(cmd).replace(TOKENS, (q) => (q[0] === "\\" ? q : q[0] === "#" ? hide(q) : q[0] === "$" ? "$'" + hide(q.slice(2, -1)) + "'" : q[0] + hide(q.slice(1, -1)) + q[0]));
}
/** "typed": the form is there without the blanked parts, or it starts outside them (`cp a "$PWD/x"`: only an argument is quoted). "quoted": it
 *  starts inside them. Looked at as written and with broken lines joined; and also with the `;` `|` `&` and newlines inside quotes made spaces,
 *  because an expression usually stops at them (`sed -i 's|a|b|' "$PWD/x"`) /
 *  「typed」: 伏せた所を抜いても形が在るか、形の始まりが伏せた所の外に在る（引数だけを引用で囲んだ命令）。「quoted」: 始まりが中に在る。
 *  元の字のままと、継いだ行をつないだ物の両方を見る。式はふつう ; | & と改行で切れるので、引用の中のそれを空白に替えた物も見る。
 *  A quote left without its pair means the pairs may be misread. Such a command is looked at once more with every separator made a space, and ends
 *  as "quoted", which names the record to open, and not as 0 /
 *  組にならない引用符が残った命令は、組を読み違えたかもしれない。区切りを全部空白に替えてもう一度見て、0 回でなく、開く記録を名指す「quoted」にする */
export function look(re: RegExp, cmd: string): "typed" | "quoted" | null {
  let quoted = false;
  for (const text of new Set([cmd, joined(cmd)])) {
    const b = blanked(text), soft = text.replace(/[\n;|&]/gu, (c, at: number) => (b[at] === "\u0001" ? " " : c));
    if (re.test(b.replaceAll("\u0001", ""))) return "typed";
    for (const x of [text, soft]) for (const m of x.matchAll(new RegExp(re.source, re.flags + "g"))) { if (b[m.index] !== "\u0001") return "typed"; quoted = true; }
  }
  const odd = /['"]/u.test(noDocs(cmd).replace(TOKENS, ""));
  return quoted || (odd && re.test(joined(cmd).replace(/[\n;|&<>()]/gu, " "))) ? "quoted" : null;
}

/** Counts the forms in the records under `projects` since `from` / `projects` の下の記録で、`from` より後の分を数える */
export async function countIn(projects: string, forms: Form[], from: number): Promise<Count> {
  const res = forms.map((f) => new RegExp(f.re, "imu")), talks = forms.map(() => new Set<string>()), seen = new Set<string>();
  const out: Count = { host: hostname(), commands: 0, files: 0, bad: 0, hits: forms.map(() => ({ typed: 0, quoted: 0, talks: 0, open: [] })) };
  const files = (readdirSync(projects, { recursive: true }) as string[]).filter((f) => f.endsWith(".jsonl")).sort();
  for (const f of files) {
    const path = join(projects, f);
    if (statSync(path).mtimeMs < from) continue;
    out.files++;
    for await (const line of createInterface({ input: createReadStream(path, "utf-8"), crlfDelay: Infinity })) {
      if (!line.includes('"Bash"') || !line.includes('"tool_use"')) continue;
      let r;
      try { r = JSON.parse(line); } catch { out.bad++; continue; }
      if (!(Date.parse(r?.timestamp ?? "") >= from) || !Array.isArray(r.message?.content)) continue;
      for (const c of r.message.content) {
        //   A resumed conversation copies earlier calls into a new record / 開き直した会話は、前の呼びを新しい記録に写す
        if (c?.type !== "tool_use" || c.name !== "Bash" || (c.id && seen.has(c.id))) continue;
        seen.add(c.id);
        out.commands++;
        const cmd = String(c.input?.command ?? "");
        res.forEach((re, i) => {
          const how = look(re, cmd);
          if (how === "typed") { out.hits[i].typed++; talks[i].add(f); }
          else if (how === "quoted") { out.hits[i].quoted++; out.hits[i].open.push(`${path} ${c.id}`); }
        });
      }
    }
  }
  out.hits.forEach((h, i) => { h.talks = talks[i].size; });
  return out;
}

/** The same count on another machine, over ssh / 同じ数え方を、ssh で別の PC で */
function countOn(host: string, forms: Form[], from: number): Count {
  const src = readFileSync(fileURLToPath(import.meta.url), "utf-8").replace(/^#![^\n]*\n/u, "");
  const call = `\nconsole.log(JSON.stringify(await countIn(join(homedir(), ".claude", "projects"), ${JSON.stringify(forms)}, ${from})));\n`;
  const r = spawnSync("ssh", ["-o", "ConnectTimeout=10", host, "PATH=/opt/homebrew/bin:$PATH node --input-type=module-typescript -"],
    { input: src + call, encoding: "utf-8", maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${host} で数えられない（rc ${r.status}）: ${(r.stderr || String(r.error ?? "")).trim().split("\n").slice(-3).join(" ")}`);
  return { ...(JSON.parse(r.stdout) as Count), host };
}

export async function main(argv: string[]): Promise<number> {
  const stop = (why: string): number => { console.error(`typed_count: ${why}。0 回とは数えない`); return 2; };
  const hosts: string[] = [], rest: string[] = [];
  let days = 28, projects = join(homedir(), ".claude", "projects");
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { rest.push(a); continue; }
    const v = argv[++i];
    if (v === undefined) return stop(`${a} の値が無い`);
    if (a === "--host") hosts.push(v); else if (a === "--days") days = Number(v); else if (a === "--projects") projects = v; else return stop(`知らない旗 ${a}`);
  }
  if (rest.length !== 1 || !(days > 0)) return stop("使い方: typed_count.mts <forms.json> [--days 28] [--host <ssh の名>]... [--projects <dir>]");
  let forms: Form[];
  const counts: Count[] = [];
  try {
    forms = JSON.parse(readFileSync(rest[0], "utf-8")) as Form[];
    if (!Array.isArray(forms) || !forms.length) return stop("形が 1 つも無い");
    for (const f of forms) {
      if (![f?.name, f?.re, f?.example].every((x) => typeof x === "string" && x)) return stop(`name・re・example のどれかが無い: ${JSON.stringify(f)}`);
      if (!new RegExp(f.re, "imu").test(f.example)) return stop(`「${f.name}」の式が、自分の例に当たらない`);
    }
    const from = Date.now() - days * DAY;
    counts.push(await countIn(projects, forms, from));
    for (const h of hosts) counts.push(countOn(h, forms, from));
  } catch (e) { return stop(e instanceof Error ? e.message : String(e)); }
  const blind = counts.find((c) => !c.commands);
  if (blind) return stop(`${blind.host} で命令が 1 本も読めない`);
  for (const c of counts) console.log(`${c.host}: 直近 ${days} 日の命令 ${c.commands} 本（記録 ${c.files} 本、読めない行 ${c.bad}）`);
  console.log("\n| 形 | 打った | 会話 | 引用の中だけ |\n|---|---|---|---|");
  forms.forEach((f, i) => {
    const sum = (k: "typed" | "quoted" | "talks"): number => counts.reduce((s, c) => s + c.hits[i][k], 0);
    console.log(`| ${f.name} | ${sum("typed")} | ${sum("talks")} | ${sum("quoted")} |`);
  });
  if (counts.some((c) => c.bad)) console.log("\n読めない行が在るので、0 回は「少なくとも 0 回」と読む。");
  const open = forms.flatMap((f, i) => (counts.some((c) => c.hits[i].typed) ? [] : counts.flatMap((c) => c.hits[i].open.map((o) => `  ${f.name}: ${c.host} ${o}`))));
  if (open.length) console.log(`\n打った回が 0 で、引用の中に在る物。全部開いて、命令として渡したかを見る:\n${open.join("\n")}`);
  return 0;
}

if (existsSync(process.argv[1] ?? "") && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
