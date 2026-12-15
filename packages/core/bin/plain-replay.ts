// Replay the plain-writing check over past conversations, to count findings per rule the same day (2026-10-20). Read-only.
// わかりやすい文書の点検を過去の会話の記録に当て直し、手筋ごとの当たりの数をその日のうちに数える（2026-10-20）。読むだけ。
//
//   node packages/core/bin/plain-replay.ts [--root DIR] [--days N] [--samples K] [--json]
//
// root は会話の記録の置き場（既定 ~/.claude/projects）。days は file の更新が N 日以内のものだけ（既定 7）。
// 当たりは候補であって誤りの数ではない。標本（samples 件ずつ）を読んで、誤った当たりかを人が決める。
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { msg } from "../src/messages.ts";
import { asksForText, checkReply, loadTable } from "../src/plain-check.ts";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const root = opt("--root", join(homedir(), ".claude", "projects"));
const days = Number(opt("--days", "7"));
const samples = Number(opt("--samples", "3"));
const asJson = args.includes("--json");
const since = Date.now() - days * 86400_000;
const t = loadTable();
const NOT_USER = /^\s*(?:<cross-session-message|<task-notification|<system-reminder|<command-|<local-command|Caveat:|This session is being continued|\[Request interrupted)/;

const files: string[] = [];
for (const d of readdirSync(root)) {
  let sub: string[] = [];
  try { sub = readdirSync(join(root, d)); } catch { continue; }
  for (const f of sub) {
    if (!f.endsWith(".jsonl")) continue;
    const p = join(root, d, f);
    try { if (statSync(p).mtimeMs >= since) files.push(p); } catch { /* 読めない file は飛ばす */ }
  }
}

const perRule: Record<string, { hits: number; replies: number; samples: string[] }> = {};
let replies = 0, withDraft = 0, withAny = 0, prompts = 0, asks = 0;
const askSamples: string[] = [];
for (const p of files) {
  let lines: string[];
  try { lines = readFileSync(p, "utf-8").split("\n"); } catch { continue; }
  for (const raw of lines) {
    if (!raw.includes('"type"')) continue;
    let d: any;
    try { d = JSON.parse(raw); } catch { continue; }
    if (!d || d.isSidechain) continue;
    const c = d.message?.content;
    const text = typeof c === "string" ? c
      : Array.isArray(c) ? c.filter((x: any) => x?.type === "text").map((x: any) => String(x.text ?? "")).join("\n") : "";
    if (!text.trim()) continue;
    if (d.type === "assistant") {
      replies++;
      const r = checkReply(text, t);
      if (r.drafts) withDraft++;
      if (r.findings.length) withAny++;
      const inThis = new Set<string>();
      for (const f of r.findings) {
        const k = `${f.where}:${f.rule}`;
        const e = (perRule[k] ??= { hits: 0, replies: 0, samples: [] });
        e.hits++;
        if (!inThis.has(k)) { e.replies++; inThis.add(k); }
        if (e.samples.length < samples) e.samples.push(f.match);
      }
    } else if (d.type === "user" && !d.isCompactSummary && !NOT_USER.test(text)) {
      if (Array.isArray(c) && c.some((x: any) => x?.type === "tool_result")) continue;
      prompts++;
      if (asksForText(text, t)) { asks++; if (askSamples.length < samples * 3) askSamples.push(text.slice(0, 80).replace(/\n/g, " ")); }
    }
  }
}

const rows = Object.entries(perRule).sort((a, b) => b[1].replies - a[1].replies);
if (asJson) console.log(JSON.stringify({ files: files.length, replies, withDraft, withAny, prompts, asks, askSamples, rules: Object.fromEntries(rows) }, null, 1));
else {
  console.log(msg("plain.replay_summary", { files: files.length, days, replies, withDraft, withAny, prompts, asks }));
  for (const [k, e] of rows)
    console.log(msg("plain.replay_row", { key: k.padEnd(28), hits: String(e.hits).padStart(6), replies: String(e.replies).padStart(5),
      samples: e.samples.map((s) => JSON.stringify(s)).join(" ") }));
  for (const s of askSamples) console.log(msg("plain.replay_ask", { text: s }));
}
