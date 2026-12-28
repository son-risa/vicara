// The maynae plugin and vicara side by side: which of this event's gates vicara leaves to maynae. vicara carries the shared gates as files
// taken in from maynae (vendor/maynae). When the maynae plugin is on as well, every shared gate would run twice. maynae's entry leaves a
// mark for each conversation it runs in, on every event (<state>/entry/<session id>, holding its version); while that mark is fresh,
// vicara's entry leaves out the shared gates.
// **When in doubt, vicara runs them**: running twice costs a second stop message, running in neither would open every shared gate unseen.
// The entry loads this file with a dynamic import and runs every gate when it cannot.
// maynae のプラグインと vicara を並べて使うとき、この行事の門のどれを maynae に任せるか。vicara は共通の門を、maynae から取り込んだ file（vendor/maynae）で
// 持つ。maynae のプラグインも入れると、共通の門が 2 回ずつ走る。maynae の入口は、自分が動いている会話ごとに、行事のたびに印を書く（<state>/entry/<会話の番号>。
// 中身は版）。その印が新しい間、vicara の入口は共通の門を外す。
// **迷ったら vicara が走らせる**: 2 回走っても止めの文が 2 つ出るだけだが、どちらも走らないと、共通の門が全部、気づかれずに開く。
// 入口はこの file を動的に読み込み、読めなければ全部の門を走らせる。
import { existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
//   maynae's own rule for its state folder (its default name differs from vicara's) / maynae の状態の置き場の決まり（既定の名が vicara と違う）
import { stateDir } from "../../vendor/maynae/hooks/lib/gate.mts";

type Obj = Record<string, unknown>;
export const SHARED = "../vendor/maynae/hooks/";
/** maynae writes its mark within this time of an event, or it is not running. The mark holds no name of the event or the process: where one
 *  conversation is open in two processes, maynae's mark in one counts for the other too /
 *  行事の印は、この時間のうちに来る。来なければ maynae は動いていない。印は行事も process も名乗らない。同じ会話を 2 つの process で開くと、片方の maynae の印が、もう片方でも通る */
export const WAIT_MS = 1500;
const POLL_MS = 25;
/** The two entries start side by side; maynae may have started a little earlier / 2 つの入口は並んで起きる。maynae が少し先のこともある */
const EARLY_MS = 2000;

export interface Ask {
  event: string; session: unknown; env: NodeJS.ProcessEnv;
  /** plugins/vicara/data */ data: string;
  /** when this entry's process started, ms / この入口の process が起きた時刻 */ started: number;
  wait?: number;
}
export interface Answer { scripts: string[]; note: Obj | null }

const json = (p: string): Obj | null => {
  try { const v = JSON.parse(readFileSync(p, "utf8")); return v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null; } catch { return null; }
};

/** Where the shared gates start a relative path in env-defaults.json: the taken-in plugin folder, or vicara's own for the words file. In the
 *  file for maynae the same paths start at that file's folder / env-defaults.json の相対の道の始まり: 取り込んだ folder。語の file だけは vicara の folder。
 *  maynae へ渡す file では、その file の folder から始まる */
const FROM: Record<string, string> = { MAYNAE_PLAIN_CORE: "vendor/maynae", MAYNAE_HANDOFF_TOOL: "vendor/maynae", MAYNAE_ROUNDS_CORE: "vendor/maynae", MAYNAE_WORDS_FILE: "." };

/** Does maynae get the settings vicara gives the shared gates? The file MAYNAE_DEFAULTS_FILE names has to hold the same keys as env-defaults.json,
 *  with the same meaning; a file changed to weaken the gates is not "the same", so vicara keeps running its own /
 *  vicara が共通の門に渡す設定が、maynae にも同じ意味で届くか。MAYNAE_DEFAULTS_FILE の指す file が env-defaults.json と同じ鍵だけを持ち（1 つ足した MAYNAE_OBSERVE でも門は弱まる）、同じ物を指すこと。
 *  門を弱めるように書き換えた file は同じでないので、vicara は自分の門を走らせ続ける */
export function settingsReach(env: NodeJS.ProcessEnv, data: string): boolean {
  const named = env.MAYNAE_DEFAULTS_FILE ?? "", mine = json(join(data, "env-defaults.json")), theirs = isAbsolute(named) ? json(named) : null;
  if (!mine || !theirs) return false;
  const same = (k: string): boolean => typeof theirs[k] === "string" &&
    (FROM[k] ? resolve(dirname(named), String(theirs[k])) === resolve(dirname(data), FROM[k], String(mine[k])) : theirs[k] === mine[k]);
  const keys = (o: Obj): string[] => Object.keys(o).filter((k) => k.startsWith("MAYNAE_"));
  return keys(theirs).length === keys(mine).length && keys(mine).every(same);
}

/** a ≥ b, by the numbers between the dots; false when either is not a version / 点で区切った数で a ≥ b。版の形でなければ false */
export function atLeast(a: string, b: string): boolean {
  if (![a, b].every((v) => /^\d+(\.\d+)*$/u.test(v))) return false;
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return true;
}

export async function rest(scripts: string[], a: Ask): Promise<Answer> {
  const own = scripts.filter((s) => !s.startsWith(SHARED));
  const sid = typeof a.session === "string" ? a.session.replace(/[^A-Za-z0-9_-]/gu, "") : "";
  if (own.length === scripts.length || !sid) return { scripts, note: null };
  const mark = join(stateDir(a.env), "entry", sid), reach = settingsReach(a.env, a.data);
  //   No mark: maynae has not run in this conversation. At its start the mark may still be on its way; the wait below is reached only where maynae is set up /
  //   印が無い: maynae はこの会話で動いていない。会話の始めは、これから来るのかもしれない。下の待ちに届くのは、maynae を使う設定が在るときだけ
  if (!existsSync(mark) && a.event !== "SessionStart") return { scripts, note: null };
  const stay = (state: string, extra: Obj = {}, always = false): Answer =>
    ({ scripts, note: always || a.event === "Stop" ? { state, ...extra } : null });
  if (!reach) return stay("settings");
  const until = Date.now() + (a.wait ?? WAIT_MS);
  let v = "";
  for (;;) {
    try {
      v = statSync(mark).mtimeMs >= a.started - EARLY_MS ? readFileSync(mark, "utf8").trim() : "";
    } catch { v = ""; }
    if (v || Date.now() >= until) break;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  if (!v) {
    //   maynae stopped running here. Without its mark the next events do not wait / maynae がこの会話で動かなくなった。印を消し、次の行事からは待たない
    try { rmSync(mark, { force: true }); } catch { /* best effort / 残せる限り */ }
    return stay("gone", {}, true);
  }
  const need = String(json(join(a.data, "maynae-plugin.json"))?.version ?? "");
  if (!atLeast(v, need)) return stay("old", { version: v, need });
  return { scripts: own, note: a.event === "Stop" ? { state: "resting", version: v } : null };
}
