// The deferral ledger: the targets a PR did not hit, handed to the idle check (moved from scripts/mutation_defer.py, P4, 2026-11-11; the .py was removed in P4 bundle 9, 2026-11-16).
// 持ち越しの台帳 —— PR で当てなかった的を、空いている時の点検へ渡す（scripts/mutation_defer.py から移した。P4、2026-11-11。.py は P4 束 9、2026-11-16 に消した）。
//
//   **Both run side by side for a while.** The idle check (mutation_idle.mts; mutation_idle.py was removed on 2026-11-11) reads this one,
//   and since P4 段3-2 (2026-11-12) the PR narrowing and its breaker (tests/contract_tools.mts) use this one too; the Python file has no
//   caller on the live path and goes in a later bundle.
//   **しばらく 2 つが並ぶ。** 空いている時の点検（mutation_idle.mts。mutation_idle.py は 2026-11-11 に消した）はこちらを読み、
//   P4 段3-2（2026-11-12）から PR の絞りとブレーカー（tests/contract_tools.mts）もこちらを使う。Python の file を本番の道で呼ぶ所はもう無く、後の束で消す。
//
//   Why (from the Python file): a PR trains only what it changed; the rest is stacked here and the idle check hits it first.
//   **Stacked and never looked at, the full run silently disappears**, so push-guard looks at the age.
//   なぜ（Python の file から）: PR では変えたところだけ訓練し、残りはここに積み、点検が先に当てる。
//   **積むだけで誰も見なければ、全件は黙って消える。**だから押す前の門（push-guard）が古さを見る。
//
//   **The folder formula is in one place**: idleStateDir in hooks/push-guard.mts (the gate already had it in TS). This file and
//   mutation_idle.mts take it from there, so the three cannot split.
//   **置き場の式は 1 か所**: hooks/push-guard.mts の idleStateDir（門が先に TS で持っていた）。この file と mutation_idle.mts はそこから取るので、
//   3 つが割れない。
//
//   Row shape / 行の形:
//     {"branch": branch, "commit": the PR's HEAD, "keys": [keys…] or "all", "at": stacked time, "why": reason}
//     **Only the newest row per branch** is kept / **枝ごとに最新の 1 行だけ**を残す
//
//   When a row goes (ratchetreview reviews) / 消える条件:
//     - **the version that hit the key (the idle ledger's head) contains the row's commit** — not by time: a result on the pre-merge
//       main would otherwise clear a row whose merged contents were never hit
//       **その鍵を当てた版（点検の台帳の head）が、行の commit を祖先に持つ**（時刻だけで見ると、マージ前の版の結果が行を消す）
//     - keys not in main's ledger are dropped / main の台帳に無い鍵は外す
//     - unmerged rows never stop a push; after 30 days they are dropped as abandoned / マージされない行は押しを止めない。30 日で外す
//
//   **Where it differs from Python** / **Python との違い**:
//     - git missing or a cwd that does not exist: Python raises (FileNotFoundError); here is_merged gives null (cannot tell) and
//       merged_at null. / git が無い・cwd が無い: Python は例外、ここは null（判定できない）。
//     - JSON: NaN / Infinity are read as Python does (pyJsonParse); integers past 2^53 lose digits; a float time written as 100.0 by
//       Python is written back as 100. / JSON: NaN・Infinity は Python と同じく読む。2^53 を超える整数は桁を失う。100.0 は 100 と書く。
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pyJsonParse } from "../vendor/maynae/hooks/push-guard.mts";
import { idleStateDir } from "../hooks/defer-guard.mts";

export type Row = Record<string, unknown>;
export type Deferred = { rows: Row[]; dropped?: number; [k: string]: unknown };

export const ABANDON_DAYS = 30;

const STRICT = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const isDict = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** dict.get(k, dflt) / dict.get */
export const get = (o: unknown, k: string, dflt: unknown = undefined): unknown => (isDict(o) && Object.hasOwn(o, k) ? o[k] : dflt);
/** Python truthiness of a JSON value / JSON の値の Python の真偽 */
export function truthy(v: unknown): boolean {
  if (v === null || v === undefined || v === false || v === 0 || v === "") return false;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return true;
}
/** sorted() of strings: code-point order / 文字列の sorted()（符号点の順） */
export function pySorted(xs: Iterable<string>): string[] {
  return [...xs].sort((a, b) => {
    const x = [...a], y = [...b];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
      if (d !== 0) return d;
    }
    return x.length - y.length;
  });
}
/** Read a JSON file the way Python's json.load(io.open(p, encoding="utf-8")) does (strict UTF-8, a BOM is not skipped) /
 *  Python の json.load と同じく読む（厳密な UTF-8。BOM は飛ばさない） */
export function readJson(p: string): unknown {
  return pyJsonParse(STRICT.decode(readFileSync(p)));
}
/** json.dump(…, ensure_ascii=False, indent=1) / json.dump の indent=1 */
export function dumpJson(v: unknown): string {
  return JSON.stringify(v, null, 1);
}

/** The idle check's folder. **The idle checker, push-guard and the mutation harness use the same formula** /
 *  点検の置き場。**点検の器・push-guard・変異の器が同じ式を使う** */
export function idle_state_dir(): string {
  return idleStateDir();
}

export function path(): string {
  return join(idle_state_dir(), "deferred.json");
}

/** Read the ledger. **Rows of the wrong shape are dropped and the count kept in `dropped`** (one broken row must not stop the push
 *  gate or the check). Empty when it cannot be read /
 *  台帳を読む。**形の合わない行は捨て、捨てた数を `dropped` に持つ**（1 行壊れただけで、押しの門も点検も止まらないように）。読めなければ空 */
export function load(): Deferred {
  let d: unknown;
  try { d = readJson(path()); } catch { return { rows: [] }; }
  if (!isDict(d) || !Array.isArray(d.rows)) return { rows: [], dropped: 1 };
  const all = d.rows as unknown[];
  let ok = all.filter((r) => isDict(r) && typeof get(r, "commit", "") === "string"
    && (get(r, "keys") === "all" || Array.isArray(get(r, "keys")))) as Row[];
  //   **Rows whose time (`at`) is not a number, or that have no `at` at all, are dropped too** (2026-09-30): settle and push-guard
  //   subtract it. isDict is checked again so a target that removes the filter above turns red here instead of crashing
  //   **時刻（`at`）が数でない行・時刻の欄が無い行も捨てる**（2026-09-30）。上の絞りを外す的を当てたとき、ここで落ちずに赤くなるように dict も見る
  ok = ok.filter((r) => isDict(r) && Object.hasOwn(r, "at")
    && typeof r.at === "number");
  const out: Deferred = { ...(d as Record<string, unknown>), rows: ok };
  if (ok.length !== all.length) out.dropped = all.length - ok.length;
  return out;
}

export function save(d: Deferred): void {
  mkdirSync(idle_state_dir(), { recursive: true });
  const tmp = path() + ".tmp";
  writeFileSync(tmp, dumpJson(d));
  renameSync(tmp, path());
}

/** Stack a deferral. **Rows of the same branch are replaced** (only the newest). `keys` is a list of keys or "all"; nothing is stacked
 *  when empty / 持ち越しを積む。**同じ枝の行は置き換える**（最新の 1 行だけ）。`keys` は鍵の list か "all"。空なら積まない */
export function add(branch: string, commit: string, keys: string[] | "all", why: string, now: number | null = null): Row | null {
  if (!truthy(keys)) return null;
  const d = load();
  d.rows = d.rows.filter((r) => get(r, "branch") !== branch);
  const row: Row = { branch, commit, keys: keys === "all" ? keys : pySorted(new Set(keys)),
    at: truthy(now) ? now : Date.now() / 1000, why };
  d.rows.push(row);
  save(d);
  return row;
}

/** Whether `commit` is an ancestor of `ref`. **null when it cannot tell** / `commit` が `ref` の祖先か。**判定できなければ null** */
export function is_merged(repo: string, commit: string, ref = "origin/main"): boolean | null {
  const r = spawnSync("git", ["merge-base", "--is-ancestor", commit, ref], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return r.status === 0 ? true : r.status === 1 ? false : null;
}

/** Only the rows merged into main (**the only rows that may stop a push**) / main に入った行だけ（**押しを止める理由になるのは、これだけ**） */
export function merged_rows(repo: string, d: Deferred | null = null, ref = "origin/main"): Row[] {
  const dd = d && truthy(d) ? d : load();
  return dd.rows.filter((r) => is_merged(repo, String(get(r, "commit", "")), ref));
}

const ANC = new Map<string, boolean>();

/** Whether version `head` contains `commit` (ancestor or the same). Remembered (called once per key per batch) /
 *  版 `head` が `commit` を含むか（祖先か同じ）。問い合わせを覚えておく */
function contains(repo: string, commit: unknown, head: unknown): boolean {
  if (!truthy(commit) || !truthy(head)) return false;
  const k = `${repo}\u0000${String(commit)}\u0000${String(head)}`;
  if (!ANC.has(k)) ANC.set(k, !!is_merged(repo, String(commit), String(head)));
  return ANC.get(k)!;
}

/** Whether one entry of the idle ledger (`{at, head, result}`) is a result on a version that contains row `row` /
 *  点検の台帳の 1 項が、行 `row` の中身を含む版で当てた結果か */
export function hit_after(repo: string, row: Row, entry: unknown): boolean {
  return truthy(entry) && contains(repo, get(row, "commit", ""), get(entry, "head", ""));
}

/** Keys the check hits first: the row's keys **not yet hit on a version that contains the row** ("all" means every key). The caller
 *  passes **only rows merged into main** /
 *  点検が先に当てる鍵。行の鍵のうち、**行の中身を含む版ではまだ当てていない**もの（"all" は全部の鍵）。呼ぶ側は **main に入った行だけ**を渡す */
export function due_keys(d: { rows?: Row[] }, all_keys: string[], ledger_targets: Record<string, unknown>, repo = "."): Set<string> {
  const due = new Set<string>();
  const allSet = new Set(all_keys);
  for (const r of d.rows ?? []) {
    const ks = get(r, "keys") === "all" ? all_keys : (truthy(get(r, "keys")) ? get(r, "keys") as string[] : []);
    for (const k of ks) {
      if (allSet.has(k) && !hit_after(repo, r, get(ledger_targets, k))) due.add(k);
    }
  }
  return due;
}

/** Tidy the rows. **[kept ledger, rows removed, rows abandoned]**:
 *    - rows merged into `ref` (the check's tree) lose the keys already hit and **the keys not in main's ledger**; empty rows go
 *    - rows never merged for ABANDON_DAYS days are dropped as abandoned
 *  行を片づける。**(残した台帳, 消した行の数, 捨てた行の数)** */
export function settle(repo: string, d: Deferred, all_keys: string[], ledger_targets: Record<string, unknown>, ref = "HEAD",
  now: number | null = null): [Deferred, number, number] {
  const n = truthy(now) ? now as number : Date.now() / 1000;
  const keep: Row[] = [];
  let done = 0, abandoned = 0;
  const allset = new Set(all_keys);
  for (let r of d.rows ?? []) {
    const m = is_merged(repo, String(get(r, "commit", "")), ref);
    if (m) {
      const ks = get(r, "keys") === "all" ? pySorted(allset)
        : (truthy(get(r, "keys")) ? get(r, "keys") as string[] : []).filter((k) => allset.has(k));
      const left = ks.filter((k) => !hit_after(repo, r, get(ledger_targets, k)));
      if (!left.length) { done += 1; continue; }
      r = { ...r, keys: get(r, "keys") === "all" ? "all" : left };
    } else if (m === false && n - (get(r, "at", n) as number) > ABANDON_DAYS * 86400) {
      abandoned += 1;
      continue;
    }
    keep.push(r);
  }
  return [{ ...d, rows: keep }, done, abandoned];
}

/** When `commit` entered `ref` (the time of the commit after `commit` on the ancestry path). **null when unknown** (`commit` is `ref`
 *  itself, …) / `commit` が `ref` に入った時刻。**分からなければ null** */
export function merged_at(repo: string, commit: string, ref = "origin/main"): number | null {
  const r = spawnSync("git", ["log", "--ancestry-path", "--reverse", "--format=%ct", `${commit}..${ref}`],
    { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 256 * 1024 * 1024 });
  const first = (r.stdout || "").split(/\s+/u).filter((x) => x !== "");
  return r.status === 0 && first.length ? Number(first[0]) : null;
}

/** Days of the oldest row merged into main. **null when there is none**. **Counted from when it entered main** (counting from the
 *  stacked time stops a long-open PR the moment it merges); the stacked time when that is unknown /
 *  main に入った行のうち、いちばん古い行の日数。**無ければ null**。**main に入った時刻から数える** */
export function oldest_merged_age_days(repo: string, ref = "origin/main", now: number | null = null): number | null {
  const n = truthy(now) ? now as number : Date.now() / 1000;
  const rows = merged_rows(repo, null, ref);
  if (!rows.length) return null;
  let m: number | null = null;
  for (const r of rows) {
    const at = get(r, "at", n) as number, ma = merged_at(repo, String(get(r, "commit", "")), ref) || 0;
    const v = ma > at ? ma : at;           // max(at, ma): at unless ma is larger / Python の max
    if (m === null || v < m) m = v;        // min: keep the first unless a later one is smaller / Python の min
  }
  return (n - (m as number)) / 86400;
}

/** The branch name. **A detached HEAD uses the commit** (so two `HEAD`s do not replace each other) /
 *  枝の名前。**detached なら commit で代える** */
export function branch_name(repo: string): string {
  const git = (...a: string[]) => (spawnSync("git", a, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).stdout || "").trim();
  const b = git("rev-parse", "--abbrev-ref", "HEAD");
  if (b && b !== "HEAD") return b;
  return git("rev-parse", "HEAD") || "HEAD";
}
