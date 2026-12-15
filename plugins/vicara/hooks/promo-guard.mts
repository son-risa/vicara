// promo-guard — **a landing that promotes a candidate needs a judge's review record.**
// promo-guard —— **候補を昇格させる着地には、判定者の査読の記録が要る。**
//
//   Why. (2026-09-05) A candidate in the review candidates file (ratchet.json's review.candidates) becomes a rule when its state turns
//   "promoted". A partial review (one lens, one insertion) is enough for a normal landing but not for making a rule: one record whose
//   `partial` is explicitly false must be among the records for the landing's contents. Until 2026-12-05 this lived in pr-guard.
//   pr-guard moved to the public maynae and runs from the files taken in; the promotion check stays here, so it was cut out into this
//   gate unchanged (the same branches, texts and ledger rows; the rows now name promo-guard). The landing, its tree, the PR's HEAD and
//   the records are read with maynae's pr-guard functions, so they are not kept twice.
//   なぜ。（2026-09-05）査読の候補の file（ratchet.json の review.candidates）の候補は、state が "promoted" になると決まりになる。
//   部分の査読（レンズ 1 つ・挿入 1 つ）はふつうの着地には足りるが、決まりを作るには足りない。着地する中身の記録のうち 1 つは、
//   `partial` が明示的に false でなければならない。2026-12-05 までは pr-guard の中にあった。pr-guard は公開の maynae へ移って取り込んだ
//   file から動き、昇格の検査はこちらに残るので、そのままこの門に切り出した（分かれ道・文・台帳の行は同じ。行の門の名前が promo-guard になった）。
//   着地・木・PR の HEAD・記録は maynae の pr-guard の関数で読み、2 か所に持たない。
//
//   PreToolUse(Bash)
//       Only a landing (`gh pr create` without --draft, `gh pr ready`, `gh pr merge`) in a git tree whose landing record exists.
//       The candidates file gained a "promoted" state against origin/main: a record with partial:false among the records → pass;
//       none → stop. origin/main or the file cannot be read → a note row, not stopped.
//       着地（--draft の無い `gh pr create`・`gh pr ready`・`gh pr merge`）で、着地の記録が在るときだけ。
//       候補の file に origin/main から新しく "promoted" が増えた: 記録の中に partial:false が在れば通す、無ければ止める。
//       origin/main か file が読めなければ note の行だけ（止めない）。
//
//   Not bound: no record, `-R` to another repo, a PR HEAD missing from the clone, `allow NOREVIEW` outside quotes: pr-guard judges these
//   (it stops the first three); this gate writes one skip row (the denominator).
//   縛れていないもの: 記録が無い・`-R` が他の repo・PR の HEAD が clone に無い・引用の外の `allow NOREVIEW` は pr-guard が判じる
//   （前の 3 つは pr-guard が止める）。この門は skip の行を 1 つ書くだけ（分母）。
//
// 発見者: 利用者 —— 2026-09-05、昇格の着地が部分の査読だけで通った（2026-12-05 に pr-guard から切り出した）
import { readFileSync } from "node:fs";
import { deny, falsy, isEntry, recorder, run, text, UTF8, type Payload } from "./lib/gate.mts";
import {
  commandHit, contentKey, isDict, originRepo, pyExists, pyExpanduser, pyGet, pyIsdir, pyIter, pyJoin, pyError, pyJsonParse, pyStr,
  pyStrip, pyType, repoConfig, splitRepo,
} from "../vendor/maynae/hooks/push-guard.mts";
import {
  ALLOW, CD, commitKey, draftFlag, git, landingGate, prHead, PR_LOOSE, QUOTED, REPO_FLAG, repoFlags, reviewed, unquoted,
} from "../vendor/maynae/hooks/pr-guard.mts";

const HOOK = "promo-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "note",    // recorded only / 記録だけ
  "pass",    // judged and passed / 判定して通した
  "skip",    // not this gate's: passed / この門の外: 通した
] as const;
export const RULES = [
  "promotion_unreviewed",   // a landing with a promotion has no judge's record (partial:false) (2026-09-05) / 昇格に判定者の記録が無い
  "promotion_reviewed",     // it had one / 判定者の記録が在った
  "promotion_unjudged",     // could not tell (origin/main unreadable): not stopped, counted / 判定できなかった（止めないが数える）
  "no_promotion",           // a landing with no new promotion / 新しい昇格の無い着地
  "not_landing",            // not a landing command, or a draft / 着地の命令でない・下書き
  "no_repo",                // not a git tree / git の木でない
  "allow_noreview",         // `allow NOREVIEW` outside quotes: pr-guard's escape / 引用の外の allow NOREVIEW（pr-guard の逃げ道）
  "other_repo",             // `-R` names another repo: pr-guard judges / -R が他の repo（pr-guard が判じる）
  "head_missing",           // the PR's HEAD is not in this clone: pr-guard stops / PR の HEAD が clone に無い（pr-guard が止める）
  "no_record",              // no landing record: pr-guard judges / 着地の記録が無い（pr-guard が判じる）
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

const cut = (s: string, n: number): string => [...s].slice(0, n).join("");
const bare = (cmd: string): string => cmd.replace(QUOTED, " ");

/** The candidates file's path in the tree (ratchet.json's review.candidates), or null / 候補の file の道（無ければ null） */
export function candRel(top: string): string | null {
  const rv = repoConfig(top).review;
  const v = isDict(rv) ? rv.candidates : undefined;
  return typeof v === "string" && v ? v : null;
}

/** [candidates newly "promoted" against origin/main, judged]. **No file declared or present: nothing to judge** ([], true);
 *  origin/main or the JSON unreadable: ([], false) /
 *  [origin/main から新しく "promoted" になった候補, 判定できたか]。**宣言も file も無ければ判じるものが無い**。読めなければ ([], false) */
export function promotedIds(cwd: unknown): [string[], boolean] {
  const top = pyStrip(git(cwd, "rev-parse", "--show-toplevel") || "");
  if (!top) return [[], true];
  const rel = candRel(top);
  if (rel === null) return [[], true];
  const wtPath = pyJoin(top, rel);
  if (!pyExists(wtPath)) return [[], true];
  const base = git(top, "show", "origin/main:" + rel);
  if (base === null) return [[], false];
  let old: unknown;
  let neu: unknown;
  try {
    old = pyJsonParse(base);
    neu = pyJsonParse(UTF8.decode(readFileSync(wtPath)));
  } catch { return [[], false]; }
  if (!isDict(neu)) throw pyError("AttributeError", `'${pyType(neu)}' object has no attribute 'items'`);
  const ids: string[] = [];
  for (const [k, v] of Object.entries(neu)) {
    if (k.startsWith("_") || !isDict(v)) continue;
    if (pyGet(v, "state") !== "promoted") continue;
    const o = pyGet(old, k);
    if (pyGet(falsy(o) ? {} : o, "state") !== "promoted") ids.push(k);
  }
  return [ids.sort(), true];
}

export function main(d: Payload): void {
  if (d.hook_event_name !== "PreToolUse" || d.tool_name !== "Bash") return;
  const ti = d.tool_input;
  const c0 = pyGet(falsy(ti) ? {} : ti, "command");
  const cmd = (typeof c0 === "string" ? c0 : "") as string;
  //   **The same reading of the landing as pr-guard** (unwrap first; unreadable: the raw spelling) / pr-guard と同じ着地の読み方
  let hit = commandHit(cmd, ["gh", "pr", "create"]);
  if (hit === null) hit = PR_LOOSE.test(cmd);
  const g = hit ? "create" : landingGate(cmd);
  if (!g || draftFlag(cmd, g)) { record(d, "skip", "not_landing"); return; }

  let cwd: unknown = falsy(d.cwd) ? process.cwd() : d.cwd;
  const cdm = CD.exec(unquoted(cmd));
  if (cdm) {
    let t = pyExpanduser(cdm[1].replace(/^['"]+|['"]+$/gu, ""));
    if (!t.startsWith("/")) t = pyJoin(cwd, t);
    if (pyIsdir(t)) cwd = t;
  }
  let sha = git(cwd, "rev-parse", "HEAD") || "";
  if (!sha) { record(d, "skip", "no_repo"); return; }
  if (ALLOW.test(bare(cmd))) { record(d, "skip", "allow_noreview", { sha: sha.slice(0, 12) }); return; }
  let rfs = repoFlags(cmd);
  if (rfs === null) rfs = [...cmd.matchAll(REPO_FLAG)].map((m) => m[1]);
  if (rfs.length) {
    const og = originRepo(cwd);
    if (rfs.some((x) => { const [h, n] = splitRepo(x); return !(og[1] && h === og[0] && n === og[1]); })) {
      record(d, "skip", "other_repo", { sha: sha.slice(0, 12) });
      return;
    }
  }
  let key = contentKey(cwd as string);
  //   **What lands is the PR's HEAD** (as pr-guard) / 着地するのは PR の HEAD（pr-guard と同じ）
  if (g === "merge" || g === "ready") {
    const ph = prHead(cwd, cmd);
    if (ph && ph !== sha) {
      const pk = commitKey(cwd, ph);
      if (pk === null) { record(d, "skip", "head_missing", { sha: sha.slice(0, 12), x_head: ph.slice(0, 12), x_gate: g }); return; }
      key = pk;
      sha = ph;
    }
  }
  const [r] = reviewed(key, sha);
  if (!r || falsy(r)) { record(d, "skip", "no_record", { sha: sha.slice(0, 12), x_gate: g }); return; }
  const rn = pyGet(r, "notes");
  const all = [r, ...(falsy(rn) ? [] : pyIter(rn)).filter(isDict)] as Payload[];
  //   **A judge is a record whose partial is explicitly false** (a record without the field is not one). Unjudged: counted, not stopped /
  //   **判定者は partial が明示的に false の記録だけ。** 判定できなければ止めないが数える
  const [promo, judged] = promotedIds(cwd);
  if (!judged) {
    record(d, "note", "promotion_unjudged", { sha: sha.slice(0, 12), key: (key || "").slice(0, 12), x_gate: g });
    return;
  }
  if (!promo.length) { record(d, "skip", "no_promotion", { sha: sha.slice(0, 12), x_gate: g }); return; }
  const judges = all.filter((x) => x.partial === false);
  if (!judges.length) {
    record(d, "deny", "promotion_unreviewed", { sha: sha.slice(0, 12), key: (key || "").slice(0, 12), x_gate: g,
      x_promoted: cut(promo.join(","), 80), x_records: all.length,
      //   records without the field, so "no judge" tells "all partial:true" from "the field not written" / 欄の無い記録の数も写す
      x_partial_missing: all.filter((x) => !Object.hasOwn(x, "partial")).length });
    deny(text("promo-guard.promotion_unreviewed", { gate: g, candidates: promo.join(", "), records: all.length }));
    return;
  }
  record(d, "pass", "promotion_reviewed", { sha: sha.slice(0, 12), key: (key || "").slice(0, 12), x_gate: g,
    x_promoted: cut(promo.join(","), 80), x_judges: judges.length });
}

if (isEntry(import.meta.url)) await run(HOOK, main);
