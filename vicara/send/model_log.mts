// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Write, for one day, which model each conversation and each subagent ran on, as rows the masking tool can take.
// 1 日分について、会話ごと・子の体ごとにどのモデルで走っていたかを、隠す道具に渡せる行の形で書く。
//
//     node send/model_log.mts --day YYYY-MM-DD --out FILE [--projects DIR]
//
// Why (2026-12-15, step 5 of the 12-14 repair list): the judging tools (gate_rate, scorecard) read the collected audit logs in
// ~/vicara-data/accepted/, but a gate row has no model, and the conversation records never leave their machine. So each machine
// writes this small log next to its gate log; collect.mts masks it with the same tool and salt (send/fields-model.json), and the
// session and agent_id pseudonyms then match the gate rows' on the receiving side.
// 理由（2026-12-15、12-14 の直す作業の 5）: 判定の道具は集めた監査ログを読むが、門の行にはモデルが無く、会話の記録は機械の外へ出ない。
// そこで各機械が門の記録の隣にこの小さな記録を書き、collect.mts が同じ道具・同じ塩で隠す（名簿は send/fields-model.json）。
// 会話と子の体の仮名は、受ける側で門の行の仮名と一致する。
//
// A row / 行:  {"at": <local "%Y-%m-%dT%H:%M:%S%z", as the gates write it>, "event": "model", "session": <id>, "agent_id": <id or null>,
//               "hook": "model-timeline", "decision": "model", "model": <family>}
// One row when a record's model family changes, and one at the first reply of each day (so each day's file stands alone).
// 記録のモデルの系統が替わったときと、日ごとの最初の返事で 1 行（日ごとの file が単独で読めるように）。
//
// This file stands alone (copied to the other machine with collect.mts's other two files); no import from the repo.
// この file は単独で動く（collect.mts が相手へ写す）。repo からは何も読み込まない。
import { closeSync, openSync, readdirSync, readSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The model families, newest names first (gate_rate.mts's family(), copied) / モデルの系統。長い名前から当てる（gate_rate.mts の写し） */
export const FAMILIES = ["fable-5-2", "fable-5-1", "fable-5", "opus-5-5", "opus-5", "sonnet-5-5", "sonnet-5", "haiku"];
export function family(m: string): string {
  for (const k of FAMILIES) if (m.includes(k)) return k;
  return "other";
}

/** Local "%Y-%m-%dT%H:%M:%S%z" (hooks/lib/gate.mts's stamp(), copied) / 門と同じ地方時の時刻 */
export function stamp(d: Date): string {
  const p = (n: number) => String(Math.abs(n)).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
    + `${off >= 0 ? "+" : "-"}${p(Math.trunc(off / 60))}${p(off % 60)}`;
}

function* lines(path: string): Generator<string> {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(8 << 20);
    let rest = Buffer.alloc(0), n: number;
    while ((n = readSync(fd, buf, 0, buf.length, null)) > 0) {
      let chunk = Buffer.concat([rest, buf.subarray(0, n)]), i: number;
      while ((i = chunk.indexOf(10)) >= 0) { yield chunk.subarray(0, i).toString("utf8"); chunk = chunk.subarray(i + 1); }
      rest = Buffer.from(chunk);
    }
    if (rest.length) yield rest.toString("utf8");
  } finally { closeSync(fd); }
}

type Rec = { path: string; session: string; agentId: string | null };

/** The main records (<project>/<session>.jsonl) and the subagent records (<project>/<session>/subagents/agent-<id>.jsonl, also one
 *  folder deeper, as under workflows) changed on or after `since` (ms) / 本筋の記録と子の記録。since 以後に変わったものだけ */
export function records(projects: string, since: number): Rec[] {
  const out: Rec[] = [];
  const ls = (d: string): string[] => { try { return readdirSync(d); } catch { return []; } };
  const fresh = (p: string): boolean => { try { return statSync(p).mtimeMs >= since; } catch { return false; } };
  const subs = (dir: string, session: string, depth: number): void => {
    for (const f of ls(dir)) {
      const p = join(dir, f);
      const m = /^agent-([A-Za-z0-9_-]+)\.jsonl$/u.exec(f);
      if (m) { if (fresh(p)) out.push({ path: p, session, agentId: m[1] }); continue; }
      if (depth > 0 && !f.includes(".")) subs(p, session, depth - 1);
    }
  };
  for (const d of ls(projects)) {
    const pd = join(projects, d);
    for (const f of ls(pd)) {
      const p = join(pd, f);
      if (f.endsWith(".jsonl")) { if (fresh(p)) out.push({ path: p, session: f.slice(0, -6), agentId: null }); continue; }
      if (!f.includes(".")) subs(join(p, "subagents"), f, 2);
    }
  }
  return out;
}

/** The rows of one record for `day` / 記録 1 本の、その日の行 */
export function rowsOf(rec: Rec, day: string, text: Iterable<string>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let last = "", lastDay = "";
  for (const line of text) {
    if (!line.includes('"type":"assistant"') || !line.includes('"model":"claude-')) continue;
    const m = /"model":"(claude-[a-z0-9.-]+)"/u.exec(line), t = /"timestamp":"([0-9T:.\-]+Z?)"/u.exec(line);
    if (!m || !t) continue;
    const d = new Date(t[1].endsWith("Z") ? t[1] : t[1] + "Z");
    if (Number.isNaN(d.getTime())) continue;
    const at = stamp(d), f = family(m[1]), dd = at.slice(0, 10);
    if (f === last && dd === lastDay) continue;
    last = f; lastDay = dd;
    if (dd === day) out.push({ at, event: "model", session: rec.session, agent_id: rec.agentId, hook: "model-timeline", decision: "model", model: f });
  }
  return out;
}

export function main(argv: string[]): number {
  const opt = (name: string, dflt: string) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
  const day = opt("--day", ""), out = opt("--out", "");
  const projects = opt("--projects", process.env.VICARA_PROJECTS
    || join(process.env.CLAUDE_CONFIG_DIR || join(process.env.HOME ?? homedir(), ".claude"), "projects"));
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || !out) { process.stderr.write("model_log.mts: --day YYYY-MM-DD と --out が要る / --day and --out are needed\n"); return 2; }
  //   a record last changed before the day began holds no reply of that day / その日より前に最後に変わった記録に、その日の返事は無い
  const since = new Date(`${day}T00:00:00`).getTime();
  const recs = records(projects, since);
  const rows: string[] = [];
  let unreadable = 0;
  for (const r of recs) {
    try { for (const row of rowsOf(r, day, lines(r.path))) rows.push(JSON.stringify(row)); } catch { unreadable++; }
  }
  writeFileSync(out, rows.map((l) => l + "\n").join(""));
  //   counts only / 数だけ
  process.stdout.write(JSON.stringify({ records: recs.length, rows: rows.length, unreadable }) + "\n");
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
