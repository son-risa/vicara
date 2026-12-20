// defer-guard — **do not push while the deferred mutation tests merged into main are old.**
// defer-guard —— **main に入った変異試験の持ち越しが古いまま押さない。**
//
//   Why. (2026-09-29, TODO 2.6) A deferral lets a branch merge before its mutation targets are judged; the idle check judges them later.
//   A deferral nobody judges for weeks is a check that never ran. Until 2026-12-04 this lived in push-guard. push-guard moved to the
//   public maynae and runs from the files taken in; the deferral (the mutation tests) stays here, so it was cut out into this gate
//   unchanged (the same branches, texts and ledger rows; the rows now name defer-guard). Which pushes it judges comes from maynae's
//   pushTargets, so the reading of a push command is not kept twice.
//   なぜ。（2026-09-29、TODO 2.6）持ち越しは、変異の的を判じる前に枝を合流させ、空いている時の点検が後で判じる。何週も判じられない持ち越しは、
//   走らなかった確かめと同じ。2026-12-04 までは push-guard の中にあった。push-guard は公開の maynae へ移って取り込んだ file から動き、
//   持ち越し（変異試験）はこちらに残るので、そのままこの門に切り出した（分かれ道・文・台帳の行は同じ。行の門の名前が defer-guard になった）。
//   どの押しを判じるかは maynae の pushTargets から受け取り、押す命令の読み方を 2 か所に持たない。
//
//   PreToolUse(Bash)
//       Only a push into a tree whose settings file has "ci", or "ci_local" (2026-12-20) (maynae.json or ratchet.json). Then, per target, as push-guard did:
//       the oldest deferral merged into main is DEFER_MAX_DAYS days old or less: pass. A branch that only fixes the files in "ci".defer_self:
//       pass. `allow DEFERRED 理由=… 担当=… 期限=…` outside quotes with a row in DEFER_LEDGER: pass once. Otherwise stop.
//       設定 file に "ci"（か "ci_local"。2026-12-20）が在る木への押しだけ。押す先ごとに、push-guard と同じく判じる。
//
//   Not bound: a ledger that cannot be read counts as no deferral. A command that is not a push, or a push into a tree without "ci",
//   writes one skip row (the denominator) and nothing else.
//   縛れていないもの: 読めない台帳は持ち越し無しと数える。push でない命令・"ci" の無い木への押しは、skip の行を 1 つ書くだけ（分母）。
//
// 発見者: 利用者 —— 2026-09-29、持ち越しが古いまま残った（2026-12-04 に push-guard から切り出した）
import { readFileSync } from "node:fs";
import { deny, falsy, isEntry, PY_WS, recorder, run, text, UTF8, type Payload } from "./lib/gate.mts";
import {
  git, isDict, pushTargets, pyError, pyExpanduser, pyFixed1, pyJoin, pyJsonParse, pyRound1, pyRun, pyStrip, repoConfig, reprStr, type PyErr,
} from "../vendor/maynae/hooks/push-guard.mts";

const HOOK = "defer-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "pass",    // judged and passed / 判定して通した
  "skip",    // could not judge: passed / 判定できず通した
] as const;
export const RULES = [
  "allow_deferred",           // `allow DEFERRED` with reason, owner, deadline and a ledger row / 理由・担当・期限と台帳の行のある許し
  "allow_deferred_invalid",   // `allow DEFERRED` missing one of them / どれかが欠けた許し
  "defer_self_fix",           // the branch only fixes the files in "ci".defer_self / defer_self の file だけを直す枝
  "deferred_fresh",           // the oldest deferral is DEFER_MAX_DAYS days old or less / いちばん古い持ち越しが DEFER_MAX_DAYS 日以内
  "deferred_stale",           // older: stopped / それより古い: 止めた
  "deferred_undecidable",     // the ledger or git could not be read / 台帳か git が読めない
  "no_ci",                    // a push into a tree without "ci": not this gate's / "ci" の無い木への押し: この門の外
  "not_push",                 // not a push: not this gate's / push でない: この門の外
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

const S = `[${PY_WS}]`;                  // Python's \s / Python の \s
const NB = "(?<![\\p{L}\\p{N}_])";       // Python's \b before a word character / 語の字の前の \b
const NA = "(?![\\p{L}\\p{N}_])";        // Python's \b after a word character / 語の字の後の \b

//   ---- Do not push while the deferred tests are old (2026-09-29, TODO 2.6) / 持ち越しが古いまま押さない ----
export const DEFER_MAX_DAYS = 14;
//   The files whose fix alone may pass while the deferred tests are old (the checker, the ledger's rules, this gate): the repo names
//   them in its settings file, `"ci": {"defer_self": [paths]}` (vicara: ratchet.json, the same three paths the constant held until
//   2026-12-02). None named: no branch passes this way /
//   持ち越しが古くても、それだけを直す枝なら通す file（点検の器・台帳の決まり・この門）。repo が設定 file の
//   `"ci": {"defer_self": [道]}` で名指す（vicara は ratchet.json。2026-12-02 まで定数が持っていた 3 つの道）。無ければ、この形で通る枝は無い
//   **`ci`, or else `ci_local`** (2026-12-20): a repo gated by GitHub's check keeps its local CI under `ci_local` so that push-guard does
//   not ask for the local stamp; the deferral of the mutation tests still applies there / **`ci`、無ければ `ci_local`**（2026-12-20）:
//   GitHub の検査で通す repo は、push-guard が手元の印を求めないよう手元の CI を `ci_local` に置く。変異試験の持ち越しはそこでも見る
export function ciSection(cfg: Payload): unknown {
  return Object.hasOwn(cfg, "ci") ? cfg.ci : Object.hasOwn(cfg, "ci_local") ? cfg.ci_local : undefined;
}
export function deferSelf(cfg: Payload): string[] {
  const ci = ciSection(cfg);
  const v = isDict(ci) ? ci.defer_self : undefined;
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
export const ALLOW_DEFERRED = new RegExp(`${NB}allow${S}+DEFERRED${NA}`, "u");
const QUOTED_PG = /'[^']*'|"[^"]*"/gu;
//   **A long-lived pass needs a reason, an owner and a deadline** (2026-11-18, Exit Zero 2). The same three are a row of the committed
//   ledger DEFER_LEDGER, so they stay readable after the merge. The deadline is at most DEFER_MAX_DAYS ahead and stops passing once past /
//   **長く続く見逃しには理由・担当・期限**（2026-11-18、Exit Zero 2）。同じ 3 つを commit した台帳 DEFER_LEDGER の行にも書かせ、合流後も読める。
//   期限は今日から DEFER_MAX_DAYS 日まで。過ぎたら通さない
export const DEFER_LEDGER = ".vicara/ledger/deferred-allow.json";
//   The old folder name, read only when the new one has no ledger at HEAD (a repo not moved yet; vicara moved on 2026-12-10) /
//   古い置き場の名前。HEAD の新しい置き場に台帳が無いときだけ読む（まだ移していない repo。vicara は 2026-12-10 に移した）
export const DEFER_LEDGER_OLD = ".ratchet-ledger/deferred-allow.json";
const DEFER_FIELD = (k: string): RegExp => new RegExp(`(?:^|[${PY_WS}])(?:${k})=([^${PY_WS}]+)`, "u");
const DEFER_REASON = DEFER_FIELD("理由|reason");
const DEFER_OWNER = DEFER_FIELD("担当|owner");
const DEFER_UNTIL = DEFER_FIELD("期限|until");

/** Local date as YYYY-MM-DD, `days` from today / 今日から `days` 日後の手元の日付 */
function localDay(days = 0): string {
  const t = new Date(Date.now() + days * 86400000);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

/** What is wrong with the pass in `c` (already unquoted), or null when it may pass / 許しの語の欠け。通してよいなら null */
export function deferProblem(where: string, c: string): [string, Record<string, string>] | null {
  const reason = DEFER_REASON.exec(c)?.[1] ?? "";
  const owner = DEFER_OWNER.exec(c)?.[1] ?? "";
  const until = DEFER_UNTIL.exec(c)?.[1] ?? "";
  const got = { reason, owner, until };
  if (!reason || !owner || !/^\d{4}-\d{2}-\d{2}$/u.test(until)) return ["missing", got];
  if (until < localDay()) return ["expired", got];
  if (until > localDay(DEFER_MAX_DAYS)) return ["too_far", got];
  let rows: unknown = null;
  try {
    rows = (JSON.parse(git(where, "show", `HEAD:${DEFER_LEDGER}`) ?? git(where, "show", `HEAD:${DEFER_LEDGER_OLD}`) ?? "null") as { rows?: unknown } | null)?.rows;
  } catch { rows = null; }
  const hit = Array.isArray(rows) && rows.some((r) => typeof r === "object" && r !== null && (r as Record<string, unknown>).reason === reason && (r as Record<string, unknown>).owner === owner && (r as Record<string, unknown>).until === until);
  return hit ? null : ["not_in_ledger", got];
}

/** str.splitlines() / str.splitlines() */
function pySplitlines(s: string): string[] {
  const out = s.split(/\r\n|[\n\r\x0b\x0c\x1c-\x1e\x85\u2028\u2029]/u);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

/** min() over numbers as Python does it: keep the first, replace only when a later one is smaller (NaN never is) /
 *  Python の min() と同じ（先頭を持ち、より小さいときだけ替える。NaN は替えない） */
export function pyMin(xs: number[]): number {
  let m = xs[0];
  for (const x of xs.slice(1)) if (x < m) m = x;
  return m;
}
/** max(a, b) as Python does it (a unless b is larger) / Python の max(a, b) */
const pyMax2 = (a: number, b: number): number => (b > a ? b : a);

// ---- the deferral ledger (the rules of scripts/mutation_defer.mts, computed here) / 持ち越しの台帳（scripts/mutation_defer.mts の決まりをここで計算する） ----

type Row = Record<string, unknown>;
/** The idle check's folder (the same formula as mutation_defer.idle_state_dir) / 点検の置き場 */
export function idleStateDir(): string {
  return pyExpanduser(process.env.MAYNAE_IDLE_STATE || "~/.local/state/ratchet-idle");
}
/** The ledger, rows of the wrong shape dropped; empty when it cannot be read (mutation_defer.load) / 台帳を読む（形の合わない行は捨てる） */
export function loadDeferred(): Row[] {
  let d: unknown;
  try { d = pyJsonParse(UTF8.decode(readFileSync(pyJoin(idleStateDir(), "deferred.json")))); } catch { return []; }
  if (!isDict(d) || !Array.isArray(d.rows)) return [];
  return d.rows.filter((r): r is Row => isDict(r)
    && (!Object.hasOwn(r, "commit") || typeof r.commit === "string")
    && (r.keys === "all" || Array.isArray(r.keys))
    && Object.hasOwn(r, "at") && typeof r.at === "number");
}
/** Whether commit is an ancestor of ref: true / false / null (mutation_defer.is_merged; no timeout) / 祖先か */
export function isMerged(repo: string, commit: string, ref = "origin/main"): boolean | null {
  const r = pyRun(["git", "merge-base", "--is-ancestor", commit, ref], repo, null);
  return r.status === 0 ? true : r.status === 1 ? false : null;
}
const rowCommit = (r: Row): string => (Object.hasOwn(r, "commit") ? r.commit : "") as string;
/** Only the rows merged into main (mutation_defer.merged_rows) / main に入った行だけ */
export function mergedRows(repo: string, ref = "origin/main"): Row[] {
  return loadDeferred().filter((r) => isMerged(repo, rowCommit(r), ref) === true);
}
/** When commit entered ref (mutation_defer.merged_at), or null / commit が ref に入った時刻 */
export function mergedAt(repo: string, commit: string, ref = "origin/main"): number | null {
  const r = pyRun(["git", "log", "--ancestry-path", "--reverse", "--format=%ct", `${commit}..${ref}`], repo, null);
  const first = pyStrip(r.stdout).split(new RegExp(`${S}+`, "u")).filter((x) => x);
  if (r.status !== 0 || !first.length) return null;
  const v = Number(first[0]);
  if (!Number.isFinite(v) && !/^[+-]?(inf|infinity|nan)$/iu.test(first[0])) throw pyError("ValueError", `could not convert string to float: ${reprStr(first[0])}`);
  return v;
}
/** Days since the oldest merged row entered main, or null (mutation_defer.oldest_merged_age_days) / いちばん古い行の日数 */
export function oldestMergedAgeDays(repo: string, ref = "origin/main"): number | null {
  const now = Date.now() / 1000;
  const rows = mergedRows(repo, ref);
  if (!rows.length) return null;
  const oldest = pyMin(rows.map((r) => pyMax2(r.at as number, mergedAt(repo, rowCommit(r), ref) || 0)));
  return (now - oldest) / 86400;
}

/** **Do not push while the deferred tests merged into main are old** (2026-09-29, TODO 2.6): true when it stopped. A branch that only
 *  fixes the checker, the ledger or this gate passes; `allow DEFERRED` outside quotes passes once /
 *  **持ち越しが古いまま押さない**（2026-09-29、TODO 2.6）。止めたら true。点検の器・台帳・この門だけを直す枝は通す。引用の外の
 *  `allow DEFERRED` で 1 回通る */
function deferGate(d: Payload, where: string, branch: string | null, c: string, cfg: Payload): boolean {
  let age: number | null;
  let rows: Row[];
  try {
    age = oldestMergedAgeDays(where, "origin/main");
    rows = age !== null ? mergedRows(where, "origin/main") : [];
  } catch (e) {
    const why = (e as PyErr).repr ?? `${(e as Error).name}(${reprStr((e as Error).message)})`;
    record(d, "skip", "deferred_undecidable", { branch, why: Array.from(why).slice(0, 200).join("") });
    return false;
  }
  if (age === null) return false;
  if (!(age > DEFER_MAX_DAYS)) {
    record(d, "pass", "deferred_fresh", { branch, age_days: pyRound1(age) });
    return false;
  }
  const changed = pySplitlines(git(where, "diff", "--name-only", "origin/main...HEAD") || "").filter((x) => pyStrip(x));
  const self = deferSelf(cfg);
  if (changed.length && changed.every((x) => self.includes(x))) {
    record(d, "pass", "defer_self_fix", { branch, age_days: pyRound1(age), changed });
    return false;
  }
  const bare = c.replace(QUOTED_PG, " ");
  if (ALLOW_DEFERRED.test(bare)) {
    const bad = deferProblem(where, bare);
    if (bad === null) {
      record(d, "pass", "allow_deferred", { branch, age_days: pyRound1(age), reason: DEFER_REASON.exec(bare)?.[1], owner: DEFER_OWNER.exec(bare)?.[1], until: DEFER_UNTIL.exec(bare)?.[1] });
      return false;
    }
    record(d, "deny", "allow_deferred_invalid", { branch, age_days: pyRound1(age), why: bad[0], ...bad[1] });
    deny(text("defer-guard.allow_deferred_invalid", { why: text(`defer-guard.allow_deferred_${bad[0]}`, { days: String(DEFER_MAX_DAYS), ledger: DEFER_LEDGER }),
      ledger: DEFER_LEDGER, days: String(DEFER_MAX_DAYS) }));
    return true;
  }
  const all = rows.some((r) => r.keys === "all");
  const keys = rows.filter((r) => r.keys !== "all").reduce((n, r) => n + (falsy(r.keys) ? 0 : (r.keys as unknown[]).length), 0);
  record(d, "deny", "deferred_stale", { branch, age_days: pyRound1(age), rows: rows.length, keys, all });
  deny(text("defer-guard.deferred_stale", { days: String(DEFER_MAX_DAYS), line: text("defer-guard.deferred_line", {
    age: pyFixed1(age), rows: rows.length, keys: all ? text("defer-guard.all_keys") : text("defer-guard.n_keys", { n: keys }) }) }));
  return true;
}

export function main(d: Payload): void {
  if (d.hook_event_name !== "PreToolUse" || d.tool_name !== "Bash") return;
  const ti = falsy(d.tool_input) ? {} : d.tool_input;
  const cmd = (ti as Payload).command;
  if (typeof cmd !== "string" || !cmd) { record(d, "skip", "not_push"); return; }
  const t = pushTargets(cmd, falsy(d.cwd) ? process.cwd() : d.cwd);
  if (t.targets === null) { record(d, "skip", "not_push"); return; }
  for (const [where, branch] of t.targets) {
    const cfg = repoConfig(pyStrip(git(where, "rev-parse", "--show-toplevel") || ""));
    if (ciSection(cfg) === undefined) { record(d, "skip", "no_ci", { branch }); continue; }
    if (deferGate(d, where, branch, cmd, cfg)) return;
  }
}

if (isEntry(import.meta.url)) await run(HOOK, main);
