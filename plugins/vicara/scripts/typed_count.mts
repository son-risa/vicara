#!/usr/bin/env node
// **How often a form of command was typed** — a reviewer who finds a way around a gate counts it before weighing it (2026-12-25, owner's word).
// It reads the Bash calls in the conversation records and writes nothing to them. It never prints the text of a command.
// **その書き方の命令が何回打たれたか** —— 門のすり抜けを見つけた査読者が、重さを決める前に数える（2026-12-25、オーナーの許し）。
// 会話の記録の Bash の呼びを読むだけで、そこには何も書かない。命令の文は出さない。
//
//   typed  / 打った:       the form is there with heredoc bodies and quoted text taken out / heredoc の本文と引用の中を外しても、その形が在る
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
import { createReadStream, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const DAY = 86400_000;
export type Form = { name: string; re: string; example: string };
type Hit = { typed: number; quoted: number; talks: number; open: string[] };
export type Count = { host: string; commands: number; files: number; bad: number; hits: Hit[] };

/** The command without heredoc bodies and quoted text / heredoc の本文と引用の中を外した命令 */
export function bare(cmd: string): string {
  return cmd.replace(/<<-?[ \t]*(['"]?)([\w.-]+)\1([^\n]*)\n(?:[\s\S]*?\n)?[ \t]*\2(?=\n|$)/gu, "<<$2$3")
    .replace(/(?<!\$)'[^']*'|"(?:\\[\s\S]|[^"\\])*"/gu, (q) => q[0] + q[0]);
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
        if (c?.type !== "tool_use" || c.name !== "Bash" || seen.has(c.id)) continue;
        seen.add(c.id);
        out.commands++;
        const cmd = String(c.input?.command ?? ""), typed = bare(cmd);
        res.forEach((re, i) => {
          if (re.test(typed)) { out.hits[i].typed++; talks[i].add(f); }
          else if (re.test(cmd)) { out.hits[i].quoted++; if (out.hits[i].open.length < 3) out.hits[i].open.push(`${path} ${c.id}`); }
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
  const open = forms.flatMap((f, i) => (counts.some((c) => c.hits[i].typed) ? [] : counts.flatMap((c) => c.hits[i].open.map((o) => `  ${f.name}: ${c.host} ${o}`))));
  if (open.length) console.log(`\n打った回が 0 で、引用の中に在る物。開いて、命令として渡したかを見る（PC と形ごとに 3 件まで）:\n${open.join("\n")}`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2));
