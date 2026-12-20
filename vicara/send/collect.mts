// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Collect one day of masked gate logs from each machine, then check them again here.
// 機械ごとに 1 日分の門の記録を隠して集め、ここでもう一度確かめる。
//
//     node send/collect.mts [--day YYYY-MM-DD | --days 7] [--machines maynae,amate] [--force]
//
// Without --day, every day of the last --days (default 7, today excluded) that is not yet
// accepted is collected, so a day missed while a machine slept is picked up next time.
// --day が無ければ、過去 --days 日（既定 7、今日は除く）のうち受け取っていない日を全部集める（眠っていた日を取り戻す）。
//
// For each machine / 機械ごとに:
//   1. mask on that machine (`mask_log.ts --day`, OSS maynae, run with node). The raw log never leaves it.
//      その機械の上で隠す（node で走らせる）。生の記録は機械の外へ出さない
//   2. bring the masked file here: ~/vicara-data/masked/<machine>/<day>.jsonl
//   3. check it again (`accept.mts`) into ~/vicara-data/accepted/<machine>/<day>.jsonl
//
// Each machine has two logs (2026-12-01): the vicara gates' log (dir <machine>, field list fields-maynae-dev.json) and the
// OSS maynae plugin's log, <XDG_STATE_HOME or ~/.local/state>/maynae/guard.jsonl (dir <machine>-maynae, OSS maynae's own
// field list send/fields.json). A machine without the maynae log is skipped for it, not red.
// 機械ごとに台帳が 2 つある（2026-12-01）: vicara の門の台帳（置き場 <機械>、名簿 fields-maynae-dev.json）と、OSS maynae の
// plugin の台帳 <XDG_STATE_HOME か ~/.local/state>/maynae/guard.jsonl（置き場 <機械>-maynae、OSS maynae の名簿 send/fields.json）。
// maynae の台帳が無い機械は、その分を飛ばす（赤にしない）
//
// The salt lives on each sending machine (<state>/send-salt, made on first use) and is
// never printed. A day already accepted is not collected again unless --force.
// 塩は送る側の機械ごとに 1 つ（初回に作る）。表示しない。受け取り済みの日は --force が無ければ集め直さない。
//
// `maynae` is this Mac (run locally); any other name is reached with ssh.
// `maynae` はこの Mac（その場で走らせる）。ほかの名前は ssh で入る。
//
// Moved from collect.py (P2's last step, 2026-11-17). The masking tool is OSS maynae's mask_log.ts, one file that needs no
// _base (owner's decision): only it and the field list are copied to the other machine, and it runs there with
// /opt/homebrew/bin/node (ssh brings no node on PATH to amate). There is one path; nothing falls back to the old .py.
// collect.py から移した（P2 の最後、2026-11-17）。隠す道具は OSS maynae の mask_log.ts（1 file で完結し _base は要らない。
// オーナーさんの決め）。相手へ写すのはそれと名簿の 2 つだけで、相手では /opt/homebrew/bin/node で走らせる（amate の ssh には
// node の PATH が無い）。道は 1 つ。古い .py へ戻る道は作らない
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { constants, homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loads, dumps, parseArgs, pyStrip } from "./pycompat.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
const HOME = process.env.HOME ?? homedir();
const FIELDS = join(HERE, "fields-maynae-dev.json");
const OSS = process.env.MAYNAE_OSS || join(HOME, "projects", "maynae-oss");
const MASK = join(OSS, "dist", "claude-code", "send", "mask_log.ts");      // maynae's built plugin (2026-12-08; was plugins/maynae) / 組み立てた plugin（12-08 まで plugins/maynae）
const OSS_FIELDS = join(OSS, "dist", "claude-code", "send", "fields.json");
const DATA = process.env.VICARA_DATA || join(HOME, "vicara-data");
const REMOTE = ".local/share/vicara-send";                 // under the remote home / 相手の家の下
const REMOTE_NODE = "/opt/homebrew/bin/node";              // ssh gives no PATH to node on amate / amate の ssh には node の PATH が無い

// **A failed morning does not stay silent** (2026-12-05, from "open loop" in Black Box Thinking: 12-04 failed and only the log said
// so). A machine or day that failed, and an idle check whose log has not moved, go into one letter per alert address. The letters'
// folder and roster use the same formula as the letter tool (scripts/handoff.mts) and the idle check.
// **落ちた朝を黙らせない**（2026-12-05、『失敗の科学』の「開いた輪」から。12-04 は落ちても記録にしか出なかった）。落ちた機械と日、
// 記録が動いていない点検の器を、知らせ先ごとに便 1 通にまとめる。便の置き場と名簿は便の器（scripts/handoff.mts）・点検の器と同じ式
const HANDOFF_DIR = process.env.HANDOFF_DIR || join(HOME, "handoff");
const ROSTER = process.env.HANDOFF_ROSTER || join(HANDOFF_DIR, "parties.json");
const IDLE_STATE = (process.env.MAYNAE_IDLE_STATE || "~/.local/state/ratchet-idle").replace(/^~(?=\/|$)/u, HOME);
export const IDLE_LOG = join(IDLE_STATE, "launchd.log");
/** The idle check starts every 10 minutes and writes a line each time; this long without one, it is reported /
 *  点検の器は 10 分ごとに起きて毎回 1 行書く。これだけ書かれなければ知らせる */
export const IDLE_QUIET_SEC = 3 * 3600;
const SENDER = "collect";

// The gate log on each machine / 各機械の門の記録.
// MAYNAE_STATE_DIR first, as the gates do (hooks/lib/gate.mts). Without it, the gates default to
// <XDG_STATE_HOME or ~/.local/state>/ratchet, but on both machines the live log is under
// peer-review (launchd and ssh do not carry the shell env). So: env, then peer-review if its
// log exists, then ratchet.
// 門と同じく MAYNAE_STATE_DIR を先に見る。無いとき門の既定は ratchet だが、両機の生きた記録は
// peer-review にある（launchd と ssh はシェルの環境を受け継がない）。env → peer-review（記録が在れば）→ ratchet。
const STATE = process.env.XDG_STATE_HOME || join(HOME, ".local", "state");
const LIVE = join(STATE, "peer-review", "guard.jsonl");
const LOG = process.env.MAYNAE_STATE_DIR ? join(process.env.MAYNAE_STATE_DIR, "guard.jsonl")
  : existsSync(LIVE) ? LIVE
  : join(STATE, "ratchet", "guard.jsonl");
// The same order, evaluated by the remote shell / 同じ順を、相手のシェルで決める
const REMOTE_LOG = '"${MAYNAE_STATE_DIR:-$(s=${XDG_STATE_HOME:-$HOME/.local/state}; '
  + '[ -e "$s/peer-review/guard.jsonl" ] && echo "$s/peer-review" || echo "$s/ratchet")}/guard.jsonl"';

// The OSS maynae plugin's log: <state>/maynae, its gates' default place. Its gates read MAYNAE_STATE_DIR first, and on both
// machines the user settings set it to the vicara gates' place (peer-review). So a project that runs OSS maynae sets
// MAYNAE_STATE_DIR back to <state>/maynae in its own settings; otherwise its rows go into the vicara log and this one stays empty.
// OSS maynae の plugin の台帳: <state>/maynae（その門の既定の置き場）。その門は MAYNAE_STATE_DIR を先に読み、両機の利用者の設定は
// それを vicara の門の置き場（peer-review）にしている。なので OSS maynae を動かす project は、自分の設定で MAYNAE_STATE_DIR を
// <state>/maynae に戻す。戻さないと行は vicara の台帳に入り、こちらは空のまま
const MAYNAE_LOG = join(STATE, "maynae", "guard.jsonl");
const REMOTE_MAYNAE_LOG = '"${XDG_STATE_HOME:-$HOME/.local/state}/maynae/guard.jsonl"';

// **Which model each conversation ran on** (2026-12-15, step 5 of the 12-14 repair list): a gate row has no model and the
// conversation records never leave their machine, so send/model_log.mts writes one day of model rows on the machine, masked with the
// same tool and salt as the gate logs (field list fields-model.json), into <machine>-model. The judging tools (gate_rate, scorecard)
// join them to the gate rows by the session and agent_id pseudonyms. A machine without conversation records is skipped for it.
// **会話ごとのモデル**（2026-12-15、12-14 の直す作業の 5）: 門の行にモデルは無く、会話の記録は機械の外へ出ない。そこで
// send/model_log.mts がその機械の上で 1 日分のモデルの行を書き、門の記録と同じ道具・同じ塩で隠して <機械>-model に置く（名簿は
// fields-model.json）。判定の道具は会話と子の体の仮名で門の行と結ぶ。会話の記録の無い機械は、その分を飛ばす
const MODEL_LOG = join(HERE, "model_log.mts");
const MODEL_FIELDS = join(HERE, "fields-model.json");
const PROJECTS = process.env.VICARA_PROJECTS || join(process.env.CLAUDE_CONFIG_DIR || join(HOME, ".claude"), "projects");
const REMOTE_PROJECTS = '"${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects"';
/** One log on each machine. `made`: the log is written by model_log.mts for the day before it is masked (`here`/`there` are the
 *  conversation records' folder) / 各機械の台帳 1 つ。made は、隠す前に model_log.mts でその日の分を書く台帳（here・there は会話の記録の置き場） */
export interface Source { tag: string; fields: string; here: string; there: string; optional: boolean; made?: boolean }
export const SOURCES: Source[] = [
  { tag: "", fields: FIELDS, here: LOG, there: REMOTE_LOG, optional: false },
  { tag: "-maynae", fields: OSS_FIELDS, here: MAYNAE_LOG, there: REMOTE_MAYNAE_LOG, optional: true },
  { tag: "-model", fields: MODEL_FIELDS, here: PROJECTS, there: REMOTE_PROJECTS, optional: true, made: true },
];

type Ran = { returncode: number; stdout: string; stderr: string };

/** subprocess.run(cmd, text=True, capture_output=True, timeout=1800): a missing command or a timeout stops, as in Python;
 *  a signal is a negative code; \r\n and \r become \n (text mode) / 無い命令と時間切れは Python と同じく止まる。信号は負の値 */
function run(cmd: string[]): Ran {
  const r = spawnSync(cmd[0], cmd.slice(1), { encoding: "utf-8", timeout: 1800_000, maxBuffer: 1 << 30 });
  if (r.error) throw r.error;
  const nl = (s: string | null): string => (s ?? "").replace(/\r\n?/g, "\n");
  const code = r.status ?? -((constants.signals as Record<string, number>)[r.signal ?? ""] ?? 1);
  return { returncode: code, stdout: nl(r.stdout), stderr: nl(r.stderr) };
}
const said = (r: Ran): string => pyStrip(r.stdout) || pyStrip(r.stderr);

function maskHere(src: Source, day: string, out: string): [number, string] {
  if (!src.made) {
    const r = run([process.execPath, MASK, src.here, out, "--fields", src.fields, "--day", day]);
    return [r.returncode, said(r)];
  }
  //   the raw model rows stay on this machine only until they are masked / 生のモデルの行は隠すまでの間だけ置く
  const raw = `${out}.raw`;
  try {
    const g = run([process.execPath, MODEL_LOG, "--day", day, "--out", raw, "--projects", src.here]);
    if (g.returncode) return [g.returncode, said(g)];
    const r = run([process.execPath, MASK, raw, out, "--fields", src.fields, "--day", day]);
    return [r.returncode, said(r)];
  } finally { rmSync(raw, { force: true }); }
}

/** Copy the tool, mask on the host, bring back only the masked file / 道具を写し、相手の上で隠し、隠した file だけを持ち帰る */
function maskThere(host: string, src: Source, day: string, out: string): [number, string] {
  let r = run(["ssh", host, `mkdir -p ${REMOTE}/send ${REMOTE}/out`]);
  if (r.returncode) return [r.returncode, pyStrip(r.stderr)];
  const list = `send/fields${src.tag}.json`;
  const copies = [[MASK, "send/mask_log.ts"], [src.fields, list], ...(src.made ? [[MODEL_LOG, "send/model_log.mts"]] : [])];
  for (const [from, dst] of copies) {
    r = run(["scp", "-q", from, `${host}:${REMOTE}/${dst}`]);
    if (r.returncode) return [r.returncode, pyStrip(r.stderr)];
  }
  const remoteOut = `${REMOTE}/out/${day}${src.tag}.jsonl`;
  //   a made log is written there first, masked, and its raw file removed in the same command / 作る台帳は相手で書き、隠し、生の file を同じ命令で消す
  const remoteIn = src.made ? `${remoteOut}.raw` : src.there;
  const make = src.made ? `${REMOTE_NODE} ${REMOTE}/send/model_log.mts --day ${day} --out ${remoteIn} --projects ${src.there} >/dev/null && ` : "";
  const mask = `${REMOTE_NODE} ${REMOTE}/send/mask_log.ts ${remoteIn} ${remoteOut} --fields ${REMOTE}/${list} --day ${day}`;
  r = run(["ssh", host, src.made ? `${make}${mask}; rc=$?; rm -f ${remoteIn}; exit $rc` : mask]);
  const s = said(r);
  if (r.returncode) return [r.returncode, s];
  const g = run(["scp", "-q", `${host}:${remoteOut}`, out]);
  run(["ssh", host, `rm -f ${remoteOut}`]);
  return [g.returncode, !g.returncode ? s : pyStrip(g.stderr)];
}

type Args = { day: string | null; days: number; machines: string; force: boolean };

/** date.today() - k days, isoformat / 今日から k 日前（その場の暦） */
function daysAgo(k: number): string {
  const t = new Date();
  const d = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate() - k));
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function main(argv: string[]): number {
  const p = parseArgs(argv, "collect.mts", [], { day: null, days: "7", machines: "maynae,amate", force: false });
  //   type=int: int() takes surrounding space, a sign and underscores between digits / int() は前後の空白・符号・数字の間の _ を受ける
  const ds = String(p.days);
  if (!/^\s*[+-]?\d+(?:_\d+)*\s*$/.test(ds)) {
    process.stderr.write(`collect.mts: error: argument --days: invalid int value: '${ds}'\n`);
    return 2;
  }
  const a: Args = { day: p.day as string | null, days: Number(ds.trim().replace(/_/g, "")), machines: String(p.machines), force: p.force === true };
  //   **取りこぼしを取り戻す**: 機械が眠っていて動かなかった日も、次に動いた日に集める。今日の分はまだそろっていないので集めない
  const days: string[] = [];
  if (a.day) days.push(a.day);
  else for (let k = a.days; k > 0; k--) days.push(daysAgo(k));
  let rc = 0;
  const problems: string[] = [];
  for (const day of days) rc |= collectDay(a, day, problems);
  const q = idleQuiet();
  if (q) problems.push(q);
  if (problems.length) process.stdout.write(dumps({ letters: writeLetters(problems) }, { ensureAscii: false }) + "\n");
  return rc;
}

/** Seconds since this machine last woke, or null when it never slept or cannot say (Linux) /
 *  この機械が最後に起きてからの秒。眠っていない・読めない（Linux）なら null */
export function awakeSec(t: number = Date.now() / 1000): number | null {
  const r = spawnSync("sysctl", ["-n", "kern.waketime"], { encoding: "utf-8", timeout: 5000 });
  const m = /sec = (\d+)/u.exec(r.stdout ?? "");
  const w = m ? Number(m[1]) : 0;
  return w > 0 ? t - w : null;
}

/** Whether the idle check has gone quiet: its log missing, or unwritten for IDLE_QUIET_SEC while this machine was awake. Returns the
 *  line for the letter, or null / 点検の器が黙ったか: 記録が無い、または起きている間に IDLE_QUIET_SEC 書かれていない。便の行か null */
export function idleQuiet(log: string = IDLE_LOG, t: number = Date.now() / 1000, awake: number | null = awakeSec(t)): string | null {
  let m: number;
  try { m = statSync(log).mtimeMs / 1000; } catch { return `点検の器の記録が無い: \`${log}\``; }
  const quiet = t - m;
  if (quiet <= IDLE_QUIET_SEC || (awake !== null && awake <= IDLE_QUIET_SEC)) return null;
  return `点検の器の記録が ${Math.round(quiet / 3600)} 時間書かれていない: \`${log}\``;
}

const two = (n: number): string => String(n).padStart(2, "0");

/** One letter per alert address (the roster's `alerts_to`). **Never overwrites.** Returns the names written /
 *  知らせ先（名簿の `alerts_to`）ごとに便を 1 通書く。**上書きしない**。書いた便の名前を返す */
export function writeLetters(problems: string[], t: Date = new Date()): string[] {
  let to: string[] = [];
  try {
    const d = JSON.parse(readFileSync(ROSTER, "utf-8")) as { alerts_to?: unknown };
    to = (Array.isArray(d.alerts_to) ? d.alerts_to : []).filter((x): x is string => typeof x === "string" && /^[a-z][a-z0-9-]*$/u.test(x));
  } catch { /* no roster: no letter, the log still says it / 名簿が無ければ便は無し（記録には出る） */ }
  const day = `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`, hm = `${two(t.getHours())}${two(t.getMinutes())}`;
  const out: string[] = [];
  for (const who of to) {
    const name = `${day}-${SENDER}-to-${who}-毎朝の記録集めで落ちたもの-${problems.length}件-${hm}.md`;
    const body = `# ${SENDER} → ${who}: 毎朝の記録集めで落ちたもの ${problems.length} 件（${day} ${hm.slice(0, 2)}:${hm.slice(2)}）\n\n`
      + "**依頼: 下を確かめ、直したら `node vicara/send/collect.mts` を走らせ直してください。**"
      + "この便は毎朝の記録集め（`vicara/send/collect.mts`）が書きました。落ちた日は、次の朝にも集め直します（過去 7 日）。\n\n"
      + `- 記録: \`${join(DATA, "collect.log")}\`\n\n## 落ちたもの\n\n`
      + problems.map((p) => `- ${p.replace(/\n/gu, " ")}`).join("\n") + "\n";
    try {
      mkdirSync(HANDOFF_DIR, { recursive: true });
      writeFileSync(join(HANDOFF_DIR, name), body, { flag: "wx" });
    } catch { continue; }
    out.push(name);
  }
  return out;
}

/** Whether a log is on the machine: yes, no, or the check failed (ssh) / その機械に台帳があるか: ある・無い・確かめに失敗（ssh） */
function hasLog(m: string, src: Source): "yes" | "no" | string {
  if (m === "maynae") return existsSync(src.here) ? "yes" : "no";
  const r = run(["ssh", m, `test -e ${src.there}`]);
  return r.returncode === 0 ? "yes" : r.returncode === 1 ? "no" : `rc ${r.returncode}: ${pyStrip(r.stderr)}`;
}

function collectDay(a: Args, day: string, problems: string[] = []): number {
  let rc = 0;
  for (const m of a.machines.split(",")) for (const src of SOURCES) {
    const box = m + src.tag;                                  // the folder name under masked/ and accepted/ / 置き場の名前
    const masked = join(DATA, "masked", box, day + ".jsonl");
    const accepted = join(DATA, "accepted", box, day + ".jsonl");
    if (existsSync(accepted) && !a.force) {
      process.stdout.write(dumps({ machine: box, day, skipped: "already accepted" }) + "\n");
      continue;
    }
    const has = src.optional ? hasLog(m, src) : "yes";
    if (has === "no") {
      process.stdout.write(dumps({ machine: box, day, skipped: "no log" }) + "\n");
      continue;
    }
    if (has !== "yes") {
      rc = 1;
      problems.push(`${box} ${day}: 台帳があるか確かめられない（${Array.from(has).slice(-200).join("")}）`);
      process.stdout.write(dumps({ machine: box, day, check_failed: Array.from(has).slice(-300).join("") }, { ensureAscii: false }) + "\n");
      continue;
    }
    for (const q of [masked, accepted]) mkdirSync(dirname(q), { recursive: true });
    const [code, s] = m === "maynae" ? maskHere(src, day, masked) : maskThere(m, src, day, masked);
    if (code) {
      rc = 1;
      problems.push(`${box} ${day}: 隠す段で落ちた（${Array.from(s).slice(-200).join("")}）`);
      process.stdout.write(dumps({ machine: box, day, mask_failed: Array.from(s).slice(-300).join("") }, { ensureAscii: false }) + "\n");
      continue;
    }
    const r = run([process.execPath, join(HERE, "accept.mts"), masked, accepted, "--fields", src.fields]);
    if (r.returncode) { rc = 1; problems.push(`${box} ${day}: 受け取りの確かめで落ちた（rc ${r.returncode}）`); }
    process.stdout.write(dumps({ machine: box, day, mask: loads(s || "{}"), accept: loads(r.stdout || "{}") },
      { ensureAscii: false, sortKeys: true }) + "\n");
  }
  return rc;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
