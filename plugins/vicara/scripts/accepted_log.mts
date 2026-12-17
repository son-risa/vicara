// **Read the collected audit logs** — the folders ~/vicara-data/accepted/<box>/<day>.jsonl that vicara/send/collect.mts fills from
// each machine (masked there, checked again here). The judging tools (gate_rate, scorecard) read these by default since 2026-12-15
// (step 5 of the 12-14 repair list: "judging is vicara's, on the logs gathered from every machine").
// **集めた監査ログを読む** —— vicara/send/collect.mts が各機械から集める ~/vicara-data/accepted/<置き場>/<日>.jsonl（向こうで隠し、ここで
// もう一度確かめた物）。判定の道具（gate_rate・scorecard）は 2026-12-15 からこれを既定で読む（12-14 の直す作業の 5「判じるのは vicara、
// 全部の機械から集めた記録で」）。
//
//   Boxes / 置き場: <pc> (the vicara gates' log), <pc>-maynae (the OSS maynae plugin's log), <pc>-model (send/model_log.mts: which model
//   each conversation and subagent ran on). The pseudonyms of session and agent_id are made with one salt per machine, so a row is
//   joined to a model row of the same <pc> only.
//   <pc>（vicara の門の台帳）・<pc>-maynae（OSS maynae の plugin の台帳）・<pc>-model（会話と子の体ごとのモデル）。会話と子の体の仮名は
//   機械ごとの塩で作るので、門の行は同じ <pc> のモデルの行とだけ結ぶ。
//
//   What the masking took away / 隠したことで無くなったもの:
//     at       cut to the minute, local time without the offset (read as this machine's local time; both sides the same) /
//              分まで、時差の無い地方時（この機械の地方時で読む。門の行もモデルの行も同じ）
//     version  since 2026-12-15 the plugin version goes raw (a commit head or vX.Y.Z) and a "gate version" here is that value whole;
//              rows from before hold a 16-hex pseudonym, counted as "p:" and its 8 (gate_rate.mts acceptedVersion). Either way it is
//              the plugin version, a finer split than the gate's own file / 2026-12-15 から版は生で届き（commit の頭か vX.Y.Z）、ここでの
//              門の版はその値の全部。それより前の行は 16 字の仮名で、p: と 8 字で数える（gate_rate.mts の acceptedVersion）。どちらも
//              プラグインの版で、門の file ごとの版より細かく分かれる
//     cmd, reason, …  kind D fields never leave the machine / D の欄は機械の外へ出ない
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { at, epoch, lines, type Timeline } from "./gate_rate.mts";

export const ACCEPTED = join(process.env.VICARA_DATA || join(process.env.HOME ?? homedir(), "vicara-data"), "accepted");

export type Box = { box: string; pc: string; kind: "gates" | "model" };

/** The boxes under `dir`, sorted; `machines` (pc names) narrows them / dir の下の置き場。machines（PC の名）で絞る */
export function boxes(dir: string = ACCEPTED, machines: string[] = []): Box[] {
  if (!existsSync(dir)) throw new Error(`集めた監査ログの置き場が無い / no collected logs at ${dir}`);
  return readdirSync(dir).sort().filter((b) => { try { return statSync(join(dir, b)).isDirectory(); } catch { return false; } })
    .map((b): Box => ({ box: b, pc: b.replace(/-(maynae|model)$/u, ""), kind: b.endsWith("-model") ? "model" : "gates" }))
    .filter((b) => !machines.length || machines.includes(b.pc));
}

/** The day files of a box, oldest first, within [from, to] when given / 置き場の日の file。古い順。from・to があればその間だけ */
export function dayFiles(dir: string, box: string, from = "", to = ""): string[] {
  return readdirSync(join(dir, box)).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/u.test(f))
    .filter((f) => (!from || f.slice(0, 10) >= from) && (!to || f.slice(0, 10) <= to)).sort().map((f) => join(dir, box, f));
}

/** The lines of a box, day by day / 置き場の行を日の順に */
export function* boxLines(dir: string, box: string, from = "", to = ""): Generator<string> {
  for (const f of dayFiles(dir, box, from, to)) yield* lines(f);
}

/** Model timelines from the <pc>-model boxes, keyed "<pc>|<session>" (main) and "<pc>|<session>|<agent_id>" (subagent). Every day is
 *  read, whatever window the caller counts in, so a conversation that began before the window keeps its model /
 *  <pc>-model の置き場からモデルの移り。鍵は本筋「pc|会話」、子「pc|会話|agent_id」。数える期間に関わらず全部の日を読む（期間の前に始まった
 *  会話もモデルを持つように） */
export function modelTimelines(dir: string = ACCEPTED, bs: Box[] = boxes(dir)): Map<string, Timeline> {
  const raw = new Map<string, Timeline>();
  for (const b of bs.filter((x) => x.kind === "model")) {
    for (const line of boxLines(dir, b.box)) {
      let r: Record<string, unknown>;
      try { r = JSON.parse(line); } catch { continue; }
      if (r?.hook !== "model-timeline" || typeof r.model !== "string" || typeof r.session !== "string") continue;
      const t = epoch(r.at);
      if (Number.isNaN(t)) continue;
      const k = r.agent_id ? `${b.pc}|${r.session}|${r.agent_id}` : `${b.pc}|${r.session}`;
      const tl = raw.get(k) ?? [];
      tl.push([t, r.model]);
      raw.set(k, tl);
    }
  }
  //   sorted, and a repeat of the same model dropped (one row per day is written) / 時刻順にし、同じモデルの繰り返しを落とす（日ごとに 1 行ある）
  const out = new Map<string, Timeline>();
  for (const [k, tl] of raw) {
    tl.sort((a, b) => a[0] - b[0]);
    out.set(k, tl.filter((e, i) => i === 0 || e[1] !== tl[i - 1][1]));
  }
  return out;
}

/** The model a gate row of `pc` ran under: its subagent's own when the row has agent_id, else the main conversation's; a row before the
 *  first model row takes the first model; "unknown" without any / pc の門の行のモデル。agent_id があれば子のもの、無ければ本筋のもの。最初の
 *  モデルの行より前は最初のモデル。無ければ unknown */
export function modelOf(tls: Map<string, Timeline>, pc: string, r: Record<string, unknown>): string {
  const k = r.agent_id ? `${pc}|${String(r.session ?? "")}|${String(r.agent_id)}` : `${pc}|${String(r.session ?? "")}`;
  const tl = tls.get(k);
  return tl ? at(tl, epoch(r.at), tl[0][1]) : "unknown";
}
