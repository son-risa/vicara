// ledger-watch — **when a guarded ledger is rewritten without its gate seeing it, notice after the tool and have it put back.**
// ledger-watch —— **守る台帳が、門に見せずに書き換えられたら、道具の後で気づいて戻させる。**（2026-10-19、門の分析の柱 2 前半）
//
//   Why it is needed: the three gates that guard the promise ledger, the anchor ledger and the judgment-card ledgers (promise-guard,
//   anchor-guard, analogy-guard) judge a command by its letters **before** the tool runs. A command that splits the name
//   (`'prom'+'ises'`, `$(echo prom)`…; 51 times in past records) passes them, and on 10-13 `git checkout --ours "${P}ises.json"` rewrote
//   the ledger without the gate seeing it. **The content after the write cannot be changed by how it is written.** So: PreToolUse takes
//   the sha256 of each guarded file and its repo's HEAD per tool call; PostToolUse takes them again and stops (block) a change that no
//   gate pass row, no allowing word in the user's own words, no HEAD move to content that existed before the tool, and (the promise
//   ledger only) no rebase union of both sides' cards explains; a stopped file passes once it is put back; UserPromptSubmit takes the
//   fingerprints again at the head of the turn; Stop compares once more and stops once for files not put back or changed outside the
//   tool window (not on re-entry). Repos without the gate's core and tools that only read are not looked at.
//   なぜ要るか: 約束の台帳・錨の台帳・判定カードの台帳を守る 3 つの門（promise-guard・anchor-guard・analogy-guard）は、道具を使う**前に**命令の
//   文字で判じる。名前を割って書いた命令（`'prom'+'ises'`・`$(echo prom)` など、過去の記録で 51 回）は素通りし、10-13 には
//   `git checkout --ours "${P}ises.json"` で台帳を門に見せずに書き換えた。**書いた後の中身は、書き方では変えられない。**そこで PreToolUse で
//   守る file の sha256 とその repo の HEAD を道具の呼び出しごとに控え、PostToolUse で取り直して比べ、門の通した記録・利用者自身の発言の許しの語・
//   道具の前から在った中身への HEAD の動き・（約束の台帳だけ）載せ直しで両側のカードが寄せ集まった形のどれでも説明できない変化を止める（block）。
//   止めた file は前の中身に戻れば通す。UserPromptSubmit でターンの頭に指紋を取り直し、Stop でもう 1 回比べて、戻っていない file と道具の窓の外で
//   変わった file があれば 1 回止める（再入では止めない）。門の芯の無い repo と読むだけの道具は見ない。
//
//   Moved from ledger-watch.py to TS on 2026-11-03 (the twenty-fourth gate of the move). The behavior did not change. Python was matched:
//   every decision and rule and the ledger rows with their fields (tool, files, file), the block JSON on PostToolUse and Stop (printed as
//   Python printed it, with ", " and ": ") and its texts from data/gate_messages.json (ledger-watch.changed, ledger-watch.stop,
//   ledger-watch.no_word); the state files <state>/ledger-watch/<session>/state.json and snap-<tool_use_id>.json with the same keys in
//   the same order, written through <file>.<pid>.tmp as json.dump wrote them; the git calls with the same arguments and the 5 s timeout
//   (rev-parse, hash-object, for-each-ref, log, rev-list, cat-file with its stdin, show), their output read as Python's text mode reads it
//   (strict UTF-8, \r\n and \r read as \n; a broken byte is swallowed where Python's `except Exception` swallowed it); the tails of the
//   guard ledger (1,000,000 bytes) and of the transcript (4,000,000 bytes) read with errors="replace" and str.splitlines(); the user's
//   words read as last_user_text read them (queued_command attachments, compaction summaries, origin and turnOrigin, isMeta, NOT_USER);
//   datetime.strptime(at, "%Y-%m-%dT%H:%M:%S%z").timestamp() with Python's regex for each field (any decimal digit, "T" in either case,
//   "Z" in upper case only), its range checks and microseconds; union_ok and _part_ok with Python's `==` (1 == 1.0 == True, deep) and
//   `in`; PATH_IN_CMD and NOT_USER with Python's `\s` and `^`; os.path.join, dirname, basename, abspath, relpath, exists, lexists, isdir,
//   isfile, expanduser (HOME first, `~user` through the shell) and realpath (Python 3.14); float(), int() of a float, str() and repr() of
//   JSON values, str.strip, str.split, str.splitlines, str.isdigit and sorted(); the crashes where Python crashed (an unhashable
//   tool_name or grp, a cwd or root that is not a str, message content that cannot be iterated, a NUL in transcript_path or in `~user`,
//   seen_t or t that float() cannot read, a state file it cannot write, with Python's Errno wording).
//   Differences left on purpose: the session lock is the folder <session>/lock.d made with mkdir and holding the holder's pid (node has
//   no flock; Python held fcntl.flock on <session>/lock); a holder that is gone, or a lock older than 15 s (dispatch kills a gate at
//   10 s, so no holder is alive past that), is taken over (one caller at a time, judging again), and after 8 s (before dispatch's 10 s) the work goes on
//   without it, where Python waited on flock until dispatch killed it and let the call through; going on, it can overwrite the
//   state of a holder still alive past 8 s (Python lost the waiter's call instead), and removing a .steal older than 2 s is not atomic. None of the rest is reachable from what Claude Code sends or from the state files
//   this gate writes: a transcript_path that is an integer or true (Python opened it as a file descriptor; TS reads nothing), state files
//   of the wrong shape (files, pending, seen or roots of another type: TS crashes or reads them differently from Python), NaN and
//   Infinity in JSON (stdin, the transcript, the guard ledger, the state files and git show), numbers read as one kind (Python's str() of
//   1.0 is "1.0", TS's "1", for session_id and tool_use_id; integers past 2^53 lose digits, also in the promise ledgers compared by union_ok, so two values past 2^53 that differ in the last digits read as the same), float() of digits outside ASCII in the state
//   files, an offset with microseconds on a date after about the year 2255 (TS rounds the microseconds), lower() of the final sigma (TS
//   writes σ as Python does, but other characters whose JS lowercase differs are not covered), an input that is not a JSON object or not
//   JSON at all, stdin that is not UTF-8, a lone surrogate, MAYNAE_GUARD_LOG set to "", a symlink followed by `..` in the state path, and
//   the crash row's why cut at 300 characters and the close JSON without spaces (shared by every gate on lib/gate.mts).
//   2026-11-03 に ledger-watch.py から TS に移した（門の移し替えの 24 本目）。ふるまいは変えていない。Python に合わせた: 決定と枝のすべてと台帳の行と
//   その欄（tool・files・file）、PostToolUse と Stop の block の JSON（Python と同じく ", " と ": " で）と data/gate_messages.json の文
//   （ledger-watch.changed・ledger-watch.stop・ledger-watch.no_word）、状態の file <状態>/ledger-watch/<セッション>/state.json と
//   snap-<tool_use_id>.json（同じ鍵を同じ順に、<file>.<pid>.tmp を通して json.dump と同じ形で書く）、git の呼び出し（同じ引数・5 秒の時間切れ:
//   rev-parse・hash-object・for-each-ref・log・rev-list・標準入力つきの cat-file・show）とその出力の Python の文字の読み方（厳密な UTF-8・\r\n と \r は \n。
//   壊れた byte は Python の `except Exception` が飲んだ所で飲む）、見張りの台帳（後ろの 1,000,000 byte）と会話の記録（後ろの 4,000,000 byte）を
//   errors="replace" と str.splitlines() で読むこと、利用者の発言の読み方（last_user_text と同じ: queued_command の添え物・圧縮の要約・origin と
//   turnOrigin・isMeta・NOT_USER）、datetime.strptime(at, "%Y-%m-%dT%H:%M:%S%z").timestamp()（各欄の Python の正規表現: 十進の数字なら何でも・
//   "T" は大小どちらも・"Z" は大文字だけ。範囲の検査とマイクロ秒も）、Python の `==`（1 == 1.0 == True、入れ子まで）と `in` での union_ok・_part_ok、
//   Python の `\s` と `^` での PATH_IN_CMD・NOT_USER、os.path.join・dirname・basename・abspath・relpath・exists・lexists・isdir・isfile・
//   expanduser（HOME が先、`~名前` は殻で引く）・realpath（Python 3.14）、float()・float の int()・JSON の値の str() と repr()・str.strip・str.split・
//   str.splitlines・str.isdigit・sorted()、Python が落ちた所で落ちること（hash できない tool_name や grp・str でない cwd や根・回せない発言の中身・
//   transcript_path や `~名前` の NUL・float() で読めない seen_t や t・書けない状態の file。Errno の文も Python と同じ）。
//   わざと残した違い: セッションの鍵は、mkdir で作り持ち主の pid を置く folder <セッション>/lock.d（node には flock が無い。Python は <セッション>/lock に
//   fcntl.flock を掛けた）。持ち主の居ない鍵・15 秒より古い鍵（dispatch は門を 10 秒で打ち切るので、それより長く生きる持ち主は居ない）は、1 体ずつ判じ直して
//   引き取る。8 秒たっても空かなければ、鍵なしで進む（dispatch の 10 秒より前に。Python は flock を待ち続け、dispatch に打ち切られて通っていた）。
//   進んだ体は、8 秒を超えて生きている持ち主の状態を上書きしうる（Python は待った側の呼び出しを失った）。2 秒より古い .steal を消す所は不可分でない。
//   残りはどれも Claude Code が送る入力からも、この門が書く状態の file からも届かない: 整数や true の transcript_path（Python は file 記述子として
//   開いた。TS は何も読まない）、形の違う状態の file（files・pending・seen・roots がほかの型。TS は落ちるか Python と違う読み方をする）、JSON の NaN と
//   Infinity（標準入力・会話の記録・見張りの台帳・状態の file・git show）、数は 1 種類で読む（session_id と tool_use_id の Python の str() は 1.0 を
//   "1.0"、TS は "1"。2^53 を超える整数は桁を失う。union_ok が比べる約束の台帳でも同じで、2^53 を超え末尾の桁だけ違う 2 つの値は同じと読む）、状態の file の ASCII でない数字の float()、およそ 2255 年より後の日付のマイクロ秒つきの時差
//   （TS はマイクロ秒を丸める）、語末のシグマの lower()（σ は Python と同じに書くが、JS の小文字が違うほかの字は扱わない）、JSON の object でない入力・
//   JSON でない入力・UTF-8 でない標準入力・対になっていないサロゲート・空の MAYNAE_GUARD_LOG・状態の道の symlink の後ろの `..`、落ちた行の why を
//   300 字で切ることと空白の無い閉じる JSON（lib/gate.mts を使う門すべてに共通）。
//
// Found by: the user — 2026-10-19 gate analysis: "a command that splits the name passes, and on 10-13 `git checkout --ours` rewrote
//   the ledger without the gate seeing it" → the first half of pillar 2 first /
// 発見者: 利用者 —— 2026-10-19 門の分析「名前を割った命令は素通りし、10-13 に git checkout --ours で台帳を門に見せずに書き換えた」→ 柱 2 前半を先に
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync, constants as fsConst, copyFileSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, opendirSync, readdirSync, readFileSync,
  readlinkSync, readSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync,
} from "node:fs";
import { homedir, userInfo } from "node:os";
import { fileURLToPath } from "node:url";
import { standingLinesBefore } from "./lib/standing-scan.mts";
import { falsy, isEntry, logPath, pyDumps, pyInt, PY_WS, recorder, run, stateDir, text, UTF8, type Payload } from "./lib/gate.mts";
import type * as PublishShape from "../../../vicara/oss/publish-shape.mts";
//   The shape of the publish settings lives in vicara's tree, not in the plugin: read it softly; with none, a change to the settings is
//   judged as any watched file's (stops without the word) / 公開の設定の形は plugin の外（vicara の木）に在る。静かに読む。無ければ設定の変化は
//   ほかの見張りの file と同じに判じる（語なしなら止める）
let publishShape: typeof PublishShape | null = null;
try { publishShape = await import(new URL("../../../vicara/oss/publish-shape.mts", import.meta.url).href) as typeof PublishShape; } catch { publishShape = null; }

//   **The name is written out.** Taken from the file name, a copy run elsewhere (the mutation runner, the contract test) names itself
//   otherwise / **名前を直書きする。** file 名から取ると、複製して走らせたとき（変異器・契約試験）に別の名前を名乗る
const HOOK = "ledger-watch";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold (no snapshot) / 前提が立たない（控えが無い）
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;

//   The branches of this gate (the `rule` field) / この門の枝（`rule` 欄）
export const RULES = [
  "not_applicable",     // another event, or a tool that only reads / 行事が違う・読むだけの道具
  "not_watched",        // no repo with guarded files was found / 守る file のある repo が見つからない
  "snapshot",           // fingerprints taken before the tool / 道具の前に指紋を控えた
  "no_snapshot",        // after the tool, but nothing was taken before / 道具の後だが、控えが無い
  "unchanged",          // the fingerprints did not change / 指紋が変わらない
  "gate_passed",        // changed, but the file's gate had passed it / 変わったが、その file の門が通していた
  "user_allowed",       // changed, but the user's own words hold the word that allows it / 変わったが、利用者自身の発言に許しの語がある
  "git_moved",          // changed, but HEAD moved and the content equals the new HEAD / 変わったが、HEAD が動き、中身が新しい HEAD と同じ
  "git_union",          // the promise ledger changed, but HEAD moved and its cards are the union of the two sides /
                        // 約束の台帳が変わったが、HEAD が動き、中身が前の HEAD と載せ直した先のカードの寄せ集め
  "git_remote_main",    // changed outside the tool window, and the content equals the tip of a remote main (a copy synced between turns) /
                        // 道具の窓の外で変わったが、中身が遠くの main の先端と同じ（ターンの区切りで揃えた写し）
  "core_compared",      // the promise ledger changed by a Bash command; the promise core compared before and after and found no weakening /
                        // Bash で約束の台帳が変わったが、約束の芯が前と後を比べ、弱めていなかった
  "promise_reverted",   // the same, but it weakened a promise: the former content was put back (stops) / 同じく、弱めていたので前の中身に戻した（止める）
  "restored",           // a stopped file went back to its former content / 止めた file が前の中身に戻った
  "publish_tightened",  // the publish settings changed, but only tighter than main on the remote (words rows without export or exclude paths added) /
                        // 公開の設定が変わったが、遠くの main より締めただけ（export の無い words の行・exclude の道を足した）
  "worktree_gone",      // the file went with its whole worktree (git worktree remove); not counted as a change /
                        // file が無くなったが、作業木ごと消えた（git worktree remove）。変わったと数えない
  "unwatched_change",   // changed without passing its gate (stops) / 門を通らずに変わった（止める）
  "stop_unresolved",    // on Stop, a file is not put back or changed outside the tools (stops) / Stop で、戻っていない・門の外で変わった file がある（止める）
  "stop_reentry",       // a Stop re-entry: kept, not stopped / Stop の再入。止めずに残す
  "lock_busy",          // a lock (the session's, or a repo's trust taken under it) was not free within LOCK_WAIT_MS; went on without it (counted) /
                        // 鍵（セッションの、またはその下で取る repo の信じる中身の）が LOCK_WAIT_MS のうちに空かず、鍵なしで進んだ（数えるだけ）
  "undeclared",            // a spelling outside the declaration / 宣言に無い綴りが来たとき
  "decision_undeclared",   // every gate declares the cross-cutting branches / 横断する枝は、どの門も宣言する
  "hook_crashed",
] as const;

export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test / 契約試験が払い出すため

//   **The list of guarded files lives here only.** Key: the path from the repo root; value: the gate's group (a key of GATES) /
//   **守る file の一覧は、ここ 1 か所。** 鍵は repo の根からの道、値は門の組（下の GATES の鍵）
export const WATCHED: Record<string, string> = {
  //   The promise gate (LEDGER_FILES and GATE_FILES of promise-gate.ts). The ledger under both folder names (the rename of 2026-10-26) /
  //   約束の門（promise-gate.ts の LEDGER_FILES と GATE_FILES）。台帳は新旧 2 つの置き場の名前（2026-10-26 の改名）
  ".vicara/ledger/promises.json": "promise",
  ".maynae-ledger/promises.json": "promise",
  ".ratchet-ledger/promises.json": "promise",
  "packages/core/src/promise-gate.ts": "promise",
  "packages/core/bin/promise-gate.ts": "promise",
  "plugins/vicara/hooks/promise-guard.mts": "promise",
  "packages/core/src/standing-scan.ts": "promise",
  "plugins/vicara/hooks/lib/standing-scan.mts": "promise",
  //   AMATE's ledger (2026-11-22) / AMATE の台帳
  "deploy/layers/sonrisa/ratchet/promises.json": "promise",
  //   The anchor gate (ANCHOR_FILES and GATE_FILES of anchor-gate.ts) / 錨の門（anchor-gate.ts の ANCHOR_FILES と GATE_FILES）
  "packages/core/data/anchors.json": "anchor",
  ".vicara/ledger/anchors-ledger.json": "anchor",
  ".maynae-ledger/anchors-ledger.json": "anchor",
  ".ratchet-ledger/anchors-ledger.json": "anchor",
  "packages/core/src/anchors.ts": "anchor",
  "packages/core/test/test_anchors.ts": "anchor",
  "plugins/vicara/tests/test_anchors_ledger.ts": "anchor",
  "packages/core/src/anchor-gate.ts": "anchor",
  "packages/core/bin/anchor-gate.ts": "anchor",
  "plugins/vicara/hooks/anchor-guard.mts": "anchor",
  //   The gate a person chooses (GATE_FILES of analogy-gate.ts) / 人が選ぶ門（analogy-gate.ts の GATE_FILES）
  "packages/core/src/analogy-gate.ts": "analogy",
  "packages/core/src/choice-gate.ts": "analogy",
  "packages/core/bin/analogy-gate.ts": "analogy",
  "plugins/vicara/hooks/analogy-guard.mts": "analogy",
  //   The files no core lists (NOT_IN_CORE, read from data/watch-extra.json) are added below / どの芯の一覧にも無い file（NOT_IN_CORE。data/watch-extra.json から読む）は下で足す
};
//   **Watched files that no gate core lists** (2026-12-06, decision E): the core's own gate never passes them, so they change only with
//   the group's word from the user in that turn, or by a merge on main. The contract test compares WATCHED without these to the cores' lists /
//   **どの門の芯の一覧にも無い見張りの file**（2026-12-06、決め E）: 芯の門が通すことは無いので、変わるのはそのターンの利用者の組の語か、main への合流だけ。
//   契約試験は、これを除いた WATCHED を芯の一覧と比べる
//   **The table lives in data/watch-extra.json** (rust-idp's d): changing it needs allow ANCHOR, while this file is kept by review and the
//   merge (it changes often; watching it stopped too much). **The table file itself is named here, in code**, so an edit to it is always
//   watched; when it cannot be read, its other names are not watched, but the edit that broke it stops as any change to a watched file /
//   **表は data/watch-extra.json に置く**（rust-idp の d）: 変えるには allow ANCHOR が要り、この file は査読と合流で守る（よく変わり、見張ると止めすぎた）。
//   **表の file 自身はここ（コード）に書く**ので、その編集はいつも見張る。読めないときは表のほかの名前を見張らないが、壊した編集は見張りの file の変化として止まる
const EXTRA_REL = "plugins/vicara/data/watch-extra.json";
//   The publish settings (2026-12-16, P2 of the publish settings): the gate publish-guard reads them, so an edit that loosens them (a row or
//   an exclude path removed, a kind changed, another word list, a manifest row or an export added) would loosen the gate. Named in code like
//   the table file. A change that only tightens them against main on the remote passes without the word (publish_tightened) /
//   公開の設定（2026-12-16、公開の設定化の P2）: 門 publish-guard が読むので、緩める書き換え（行・exclude の道を消す・kind を変える・別の語の
//   一覧へ・manifest の行や export を足す）は門を緩める。表の file と同じくコードで名指す。遠くの main より締めるだけの変化は語なしで通す
//   （publish_tightened）
const PUBLISH_REL = ".vicara/publish.json";
export function readExtra(path = fileURLToPath(new URL("../data/watch-extra.json", import.meta.url))): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const j = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (j && typeof j === "object" && !Array.isArray(j)) {
      //   Not a name the code lists: the table cannot move a core's file to another group (2026-12-06 review, light) /
      //   コードの一覧に在る名前は足さない: 表で芯の file を別の組へ移せないように（2026-12-06 の査読 低）
      for (const [k, v] of Object.entries(j)) {
        if (!k.startsWith("_") && !Object.hasOwn(WATCHED, k) && typeof v === "string" && ["promise", "anchor", "analogy"].includes(v)) out[k] = v;
      }
    }
  } catch { /* unreadable: only the table file itself / 読めない: 表の file 自身だけ */ }
  out[EXTRA_REL] = "anchor";
  out[PUBLISH_REL] = "anchor";
  return out;
}
export const NOT_IN_CORE: Record<string, string> = readExtra();
Object.assign(WATCHED, NOT_IN_CORE);
//   A system's ledger kept outside the system's repo, by its shape (2026-12-07): spec-qa's targets/<name>/ledger and req-lists'
//   systems/<name>/ledger (vicara's copy too). The names differ per repo, so they are found in the tree, and in git by a glob pathspec.
//   Python scripts write them (rust-idp), which the promise core's before-the-tool check cannot see /
//   システムの repo の外に置いた台帳を形で見分ける（2026-12-07）: spec-qa の targets/<名>/ledger と req-lists の systems/<名>/ledger（vicara の写しも）。
//   名前は repo ごとに違うので、木の中で探し、git には glob の道で渡す。python の台本が書く（rust-idp）ので、約束の芯の道具の前の判定には見えない
const SYSTEM_LEDGER = /^(?:systems|targets)\/[^/]+\/ledger\/promises\.json$/u;
const SYSTEM_GLOBS = [":(glob)systems/*/ledger/promises.json", ":(glob)targets/*/ledger/promises.json"];
const SYSTEMS_MAX = 64;   // system ledgers watched per repo at most / repo ごとに見張るシステムの台帳の上限
/** The group of a path from a repo's root: the list's, or the promise group for a system's ledger / 根からの道の組。一覧のもの、システムの台帳なら約束の組 */
export function groupOfRel(rel: string): string | undefined {
  return Object.hasOwn(WATCHED, rel) ? WATCHED[rel] : SYSTEM_LEDGER.test(rel) ? "promise" : undefined;
}
/** The system ledgers of a repo: each systems|targets/<name>/ledger folder (a removed promises.json is still watched, to be put back) /
 *  repo のシステムの台帳。systems|targets/<名>/ledger の folder ごと（promises.json を消しても見張り、戻させる） */
export function systemLedgers(root: string): string[] {
  const out: string[] = [];
  for (const top of ["systems", "targets"]) {
    let names: string[] = [];
    try { names = readdirSync(pyJoin(root, top)).sort(); } catch { continue; }
    for (const nm of names) if (out.length < SYSTEMS_MAX && pyIsdir(pyJoin(root, top, nm, "ledger"))) out.push(`${top}/${nm}/ledger/promises.json`);
  }
  return out;
}
/** The names given to git for the watched files: the list and the system ledgers' globs / git に渡す見張りの file の名前。一覧とシステムの台帳の glob */
const watchRels = (): string[] => [...Object.keys(WATCHED), ...SYSTEM_GLOBS];
//   Gate files taken off the list (mouths that went away when their gate moved to TS) → their former group. Without this, a file the
//   watch recorded as "changed without its gate" fell into the card ledger's group once it left the list and no word released it
//   (2026-10-26, analogy-guard.py, gone from the copy at #206). From 0.33.1 the record also holds the group, but a recorded "cards" loses
//   to this table, and a file found after the tool or outside the window that is off the list takes its group here too (2026-11-05, #252:
//   anchor-guard.py and promise-guard.py were missing, so no word released them). The recorded group counts only for files off the list
//   (the list and the card ledger win: whoever can write the record can also delete it)
//   一覧から外した門の file（門を TS へ移して消えた口）→ 元の組。見張りの記録に「門を通らずに変わった」と残ったまま一覧から外れると、
//   カードの台帳の組に落ちてどの語でも外れなかった（2026-10-26、写しを #206 に揃えて消えた analogy-guard.py）。0.33.1 からは記録に組も書くが、
//   記録の「cards」はここに負け、道具の後・窓の外で見つけた一覧に無い file の組もここから引く（2026-11-05、#252 で anchor-guard.py・
//   promise-guard.py を足し忘れ、どの語でも外れなかった）。記録の組が効くのは一覧に無い file だけ（一覧の file とカードの台帳は一覧が勝つ。記録を書ける体は消すこともできる）
export const RETIRED: Record<string, string> = {
  "plugins/vicara/hooks/analogy-guard.py": "analogy",
  //   Retired at #252 (2026-11-05): the copy synced to c7a6be1 dropped both and the watch filed them under the card ledger, so
  //   neither allow ANCHOR nor allow PROMISE released them / #252 で外した（2026-11-05）。写しを c7a6be1 に揃えて 2 本が消え、
  //   見張りがカードの台帳の組に落として allow ANCHOR でも allow PROMISE でも外れなかった
  "plugins/vicara/hooks/promise-guard.py": "promise",
  "plugins/vicara/hooks/anchor-guard.py": "anchor",
};
//   The judgment-card ledgers (outside the repo; read-only for the AI, no word lets them pass) /
//   判定カードの台帳（repo の外。AI にとって読むだけで、通す語は無い）
const CARD_ENVS = ["MAYNAE_CARDS", "MAYNAE_NOUSE"];
//   Group → [the gate's name, the word that allows, the rules of the gate's pass rows, the entry of the gate's core]. A repo without
//   the core is not watched, as the gate does not judge there either /
//   門の組 → (門の名前, 許しの語, 門が通した記録の rule, 門の芯の入口)。芯の無い repo では門も判じないので見ない
type Gate = readonly [string, string | null, readonly string[], string | null];
export const GATES: Record<string, Gate> = {
  promise: ["promise-guard", "allow PROMISE", ["promise_add", "allow_promise", "upstream_removed", "branch_only"], "packages/core/bin/promise-gate.ts"],
  anchor: ["anchor-guard", "allow ANCHOR", ["allow_anchor"], "packages/core/bin/anchor-gate.ts"],
  analogy: ["analogy-guard", "allow CARD", ["allow_card"], "packages/core/bin/analogy-gate.ts"],
  cards: ["analogy-guard", null, [], null],
};
//   Tools that do not change files (neither snapshot nor compare) / file を変えない道具（控えも比べもしない）
const READ_ONLY = new Set(["Read", "Grep", "Glob", "LS", "WebFetch", "WebSearch", "TodoWrite", "ToolSearch",
  "TaskOutput", "BashOutput", "ExitPlanMode"]);
const MAX_ROOTS = 8;              // repos watched at most at once / 1 回に見張る repo の数の上限
const LOG_TAIL = 1_000_000;       // how far back from the end the ledger is read for a gate's pass rows / 門の通した記録を探す、台帳の後ろからの大きさ
const TRANSCRIPT_TAIL = 4_000_000;
//   A gate row's time is in whole seconds (cut). A row in the same second as the snapshot or one second before counts for the same call /
//   門の記録の時刻は秒まで（切り捨て）。控えと同じ秒か 1 秒前の記録も同じ呼び出しのものと読む
const SLACK = 1.0;
const SNAP_TTL = 3600;            // seconds before a snapshot whose after never came (a gate before stopped the call) is cleared /
                                  // 後が来なかった控え（前の門が止めた呼び出し）を片づけるまでの秒

const S = `[${PY_WS}]`;           // Python's \s / Python の \s
const now_ = (): number => Date.now() / 1000;   // time.time()

// ---- Python's values and errors / Python の値と例外 ----

const pyType = (v: unknown): string => Array.isArray(v) ? "list" : typeof v === "string" ? "str" : typeof v === "boolean" ? "bool"
  : typeof v === "number" ? (Number.isInteger(v) ? "int" : "float") : v === null || v === undefined ? "NoneType" : "dict";
const isDict = (v: unknown): v is Payload => typeof v === "object" && v !== null && !Array.isArray(v);
type Code = { code?: string };

/** An error that reads as Python's ("<name>: <message>" in the crash text) / Python と同じに読める例外 */
function pyError(name: string, message: string): Error {
  const e = new TypeError(message);
  e.name = name;
  return e;
}

/** Python's repr() of a str / Python の str の repr() */
function reprStr(s: string): string {
  const q = s.includes("'") && !s.includes("\"") ? "\"" : "'";
  let out = q;
  for (const c of s) {
    if (c === "\\" || c === q) out += "\\" + c;
    else if (c === "\n") out += "\\n";
    else if (c === "\r") out += "\\r";
    else if (c === "\t") out += "\\t";
    else if (c !== " " && /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u.test(c)) {
      const n = c.codePointAt(0)!;
      out += n < 0x100 ? "\\x" + n.toString(16).padStart(2, "0") : n < 0x10000 ? "\\u" + n.toString(16).padStart(4, "0")
        : "\\U" + n.toString(16).padStart(8, "0");
    } else out += c;
  }
  return out + q;
}
/** Python's repr() of a JSON value / JSON の値の Python の repr() */
function pyRepr(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return reprStr(v);
  if (Array.isArray(v)) return "[" + v.map(pyRepr).join(", ") + "]";
  return "{" + Object.entries(v as Payload).map(([k, x]) => reprStr(k) + ": " + pyRepr(x)).join(", ") + "}";
}
/** Python's str() of a JSON value / JSON の値の Python の str() */
const pyStr = (v: unknown): string => typeof v === "string" ? v : pyRepr(v);

/** Python's `==` of JSON values (1 == 1.0 == True) / JSON の値の Python の `==` */
function pyEq(a: unknown, b: unknown): boolean {
  const num = (x: unknown) => typeof x === "boolean" ? Number(x) : x;
  if ((typeof a === "number" || typeof a === "boolean") && (typeof b === "number" || typeof b === "boolean")) return num(a) === num(b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (isDict(a) && isDict(b)) {
    const ka = Object.keys(a);
    return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && pyEq(a[k], b[k]));
  }
  return a === b || (a === undefined && b === null) || (a === null && b === undefined);
}
/** `c.get(key)`: None when absent / `c.get(key)` */
function get(c: unknown, key: string): unknown {
  if (!isDict(c)) throw pyError("AttributeError", `'${pyType(c)}' object has no attribute 'get'`);
  return Object.hasOwn(c, key) ? c[key] : null;
}
/** `for x in c` / `for x in c` */
function pyIter(c: unknown): unknown[] {
  if (Array.isArray(c)) return c;
  if (typeof c === "string") return [...c];
  if (isDict(c)) return Object.keys(c);
  throw pyError("TypeError", `'${pyType(c)}' object is not iterable`);
}
/** `a + b` where b is a str / b は str の `a + b` */
function pyConcat(a: unknown, b: string): string {
  if (typeof a !== "string") throw pyError("TypeError", `unsupported operand type(s) for +: '${pyType(a)}' and 'str'`);
  return a + b;
}
/** float(x) of a JSON value / JSON の値の float(x) */
function pyFloat(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return Number(v);
  if (typeof v === "string") {
    const t = v.replace(new RegExp(`^${S}+|${S}+$`, "gu"), "").replace(/(?<=\d)_(?=\d)/gu, "");
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/u.test(t)) return Number(t);
    if (/^[+-]?(?:inf|infinity)$/iu.test(t)) return t.startsWith("-") ? -Infinity : Infinity;
    if (/^[+-]?nan$/iu.test(t)) return NaN;
    throw pyError("ValueError", `could not convert string to float: ${reprStr(v)}`);
  }
  throw pyError("TypeError", `float() argument must be a string or a real number, not '${pyType(v)}'`);
}
/** `float(x or 0)` / `float(x or 0)` */
const pyFloat0 = (v: unknown): number => pyFloat(falsy(v) ? 0 : v);
/** int() of a float (truncates; NaN and infinities fail as in Python) / float の int() */
function pyTrunc(x: number): number {
  if (Number.isNaN(x)) throw pyError("ValueError", "cannot convert float NaN to integer");
  if (!Number.isFinite(x)) throw pyError("OverflowError", "cannot convert float infinity to integer");
  return Math.trunc(x);
}
/** sorted() of strs: by code point, as Python compares them / code point の順（Python の比べ方） */
function pySorted(xs: Iterable<string>): string[] {
  return [...xs].sort((a, b) => {
    const x = Array.from(a, (c) => c.codePointAt(0)!), y = Array.from(b, (c) => c.codePointAt(0)!);
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
    return x.length - y.length;
  });
}
const STRIP = new RegExp(`^${S}+|${S}+$`, "gu");
const pyStripped = (s: string): string => s.replace(STRIP, "");
/** str.split() / str.split() */
const pySplitWs = (s: string): string[] => s.split(new RegExp(`${S}+`, "u")).filter((x) => x !== "");
/** str.splitlines() / str.splitlines() */
function pySplitlines(s: string): string[] {
  const out = s.split(/\r\n|[\n\r\x0b\x0c\x1c-\x1e\x85\u2028\u2029]/u);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
}
//   Python's str.isdigit(): decimal digits and the digits that are not decimal (the same table as track-guard) / Python の str.isdigit()
const DIGITS = new RegExp("^[\\p{Nd}\\u{b2}-\\u{b3}\\u{b9}\\u{1369}-\\u{1371}\\u{19da}\\u{2070}\\u{2074}-\\u{2079}\\u{2080}-\\u{2089}"
  + "\\u{2460}-\\u{2468}\\u{2474}-\\u{247c}\\u{2488}-\\u{2490}\\u{24ea}\\u{24f5}-\\u{24fd}\\u{24ff}\\u{2776}-\\u{277e}\\u{2780}-\\u{2788}"
  + "\\u{278a}-\\u{2792}\\u{10a40}-\\u{10a43}\\u{10e60}-\\u{10e68}\\u{11052}-\\u{1105a}\\u{1f100}-\\u{1f10a}]+$", "u");
/** Python's str.lower(): the final sigma is not special / Python の str.lower()（語末のシグマを特別扱いしない） */
const pyLower = (s: string): string => s.replace(/Σ/gu, "σ").toLowerCase();

//   Python's OSError subclasses for the errors that making folders and writing meet (the same table as track-guard) /
//   folder を作る・書くときに出会う OSError を Python の名と文で（track-guard と同じ表）
const OS_ERRORS: Record<string, [string, number, string]> = {
  ENOENT: ["FileNotFoundError", 2, "No such file or directory"],
  EACCES: ["PermissionError", 13, "Permission denied"],
  EPERM: ["PermissionError", 1, "Operation not permitted"],
  EEXIST: ["FileExistsError", 17, "File exists"],
  ENOTDIR: ["NotADirectoryError", 20, "Not a directory"],
  EISDIR: ["IsADirectoryError", 21, "Is a directory"],
  ENOTEMPTY: ["OSError", 66, "Directory not empty"],
  ELOOP: ["OSError", 62, "Too many levels of symbolic links"],
  ENAMETOOLONG: ["OSError", 63, "File name too long"],
  EROFS: ["OSError", 30, "Read-only file system"],
  ENOSPC: ["OSError", 28, "No space left on device"],
};
/** An OSError in Python's words ("FileExistsError: [Errno 17] File exists: '/x'"; two paths: "'/a' -> '/b'") / Python の文の OSError */
function pyOSError(e: unknown, path: string, dst?: string): Error {
  const code = (e as Code)?.code;
  if (typeof code === "string" && OS_ERRORS[code]) {
    const [name, n, msg] = OS_ERRORS[code];
    const err = pyError(name, `[Errno ${n}] ${msg}: ${reprStr(path)}${dst === undefined ? "" : " -> " + reprStr(dst)}`);
    (err as Error & Code).code = code;
    return err;
  }
  return e instanceof Error ? e : new Error(String(e));
}

// ---- Python's posixpath (the same as track-guard) / Python の posixpath（track-guard と同じ） ----

function needStr(p: unknown): string {
  if (typeof p !== "string") throw pyError("TypeError", `expected str, bytes or os.PathLike object, not ${pyType(p)}`);
  return p;
}
function pyJoin(a: string, ...rest: string[]): string {
  let s = a;
  for (const b of rest) s = b.startsWith("/") ? b : !s || s.endsWith("/") ? s + b : s + "/" + b;
  return s;
}
function pySplit(p: string): [string, string] {
  const i = p.lastIndexOf("/") + 1;
  let head = p.slice(0, i);
  if (head && head !== "/".repeat(head.length)) head = head.replace(/\/+$/u, "");
  return [head, p.slice(i)];
}
const pyDirname = (p: string): string => pySplit(p)[0];
const pyBasename = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
/** os.path.normpath: two leading slashes are kept, three or more become one / os.path.normpath（頭の // は残す） */
function pyNormpath(p: string): string {
  if (p === "") return ".";
  let initial = p.startsWith("/") ? 1 : 0;
  if (initial && p.startsWith("//") && !p.startsWith("///")) initial = 2;
  const out: string[] = [];
  for (const c of p.split("/")) {
    if (c === "" || c === ".") continue;
    if (c !== ".." || (!initial && !out.length) || (out.length && out[out.length - 1] === "..")) out.push(c);
    else if (out.length) out.pop();
  }
  return ("/".repeat(initial) + out.join("/")) || ".";
}
const pyAbspath = (s: string): string => pyNormpath(s.startsWith("/") ? s : pyJoin(process.cwd(), s));
/** os.path.relpath(path, start) / os.path.relpath */
function pyRelpath(path: string, start: string): string {
  if (!path) throw pyError("ValueError", "no path specified");
  const st = pyAbspath(start).replace(/^\/+/u, ""), pt = pyAbspath(path).replace(/^\/+/u, "");
  const sl = st ? st.split("/") : [], pl = pt ? pt.split("/") : [];
  let i = 0;
  while (i < sl.length && i < pl.length && sl[i] === pl[i]) i++;
  const rel = [...Array(sl.length - i).fill(".."), ...pl.slice(i)];
  return rel.length ? rel.join("/") : ".";
}
/** os.path.exists / isdir / isfile / lexists: any error is false / どんな失敗も偽 */
function pyExists(p: string): boolean {
  try { statSync(p); return true; } catch { return false; }
}
function pyIsdir(p: string): boolean {
  try { return statSync(p).isDirectory(); } catch { return false; }
}
function pyIsfile(p: string): boolean {
  try { return statSync(p).isFile(); } catch { return false; }
}
function pyLexists(p: string): boolean {
  try { lstatSync(p); return true; } catch { return false; }
}
/** os.path.expanduser: `~` and `~/…` take HOME (or the account's home), `~name` looks the name up; not found → unchanged (the same as
 *  track-guard; a NUL in the name fails as Python's pwd does) / os.path.expanduser（track-guard と同じ。名前の NUL は Python の pwd と同じく落ちる） */
function pyExpanduser(p: string): string {
  if (!p.startsWith("~")) return p;
  let i = p.indexOf("/", 1);
  if (i < 0) i = p.length;
  let home: string;
  if (i === 1) {
    home = "HOME" in process.env ? process.env.HOME! : homedir();
  } else {
    const name = p.slice(1, i);
    if (name.includes("\0")) throw pyError("ValueError", "embedded null byte");
    if (name === userInfo().username) home = userInfo().homedir;
    else {
      if (!/^[A-Za-z0-9._-]+$/u.test(name) || /^-?[0-9]*$/u.test(name)) return p;
      const r = spawnSync("/bin/sh", ["-c", `printf %s ~${name}`], { encoding: "utf8", timeout: 5000 });
      if (r.status !== 0 || !r.stdout || r.stdout.startsWith("~")) return p;
      home = r.stdout;
    }
  }
  home = home.replace(/\/+$/u, "");
  return (home + p.slice(i)) || "/";
}
/** os.path.realpath(p) of Python 3.14 (strict=False; the same as track-guard) / Python 3.14 の os.path.realpath（track-guard と同じ） */
function pyRealpath(filename: string): string {
  const rest: (string | null)[] = filename.split("/").reverse();
  let partCount = rest.length;
  let path = filename.startsWith("/") ? "/" : process.cwd();
  const seen = new Map<string, string | null>();
  while (partCount) {
    const name = rest.pop();
    if (name === null || name === undefined) {
      seen.set(rest.pop() as string, path);   // a resolved symlink target / 解けた symlink の先
      continue;
    }
    partCount--;
    if (!name || name === ".") continue;
    if (name === "..") {
      path = path.slice(0, path.lastIndexOf("/")) || "/";
      continue;
    }
    const newpath = path === "/" ? path + name : path + "/" + name;
    if (newpath.includes("\0")) throw pyError("ValueError", "lstat: embedded null character in path");
    let isLink: boolean;
    try { isLink = lstatSync(newpath).isSymbolicLink(); } catch { path = newpath; continue; }
    if (!isLink) { path = newpath; continue; }
    if (seen.has(newpath)) {
      const got = seen.get(newpath)!;
      path = got !== null ? got : newpath;   // null: a loop / null は輪
      continue;
    }
    let target: string;
    try { target = readlinkSync(newpath, "utf8"); } catch { path = newpath; continue; }
    if (target.startsWith("/")) path = "/";
    seen.set(newpath, null);
    rest.push(newpath, null);
    const parts = target.split("/").reverse();
    rest.push(...parts);
    partCount += parts.length;
  }
  return path;
}
/** os.makedirs(name, exist_ok=True), walked as Python walks it (the same as track-guard) / Python と同じ順に作る（track-guard と同じ） */
function pyMakedirs(name: string): void {
  let [head, tail] = pySplit(name);
  if (!tail) [head, tail] = pySplit(head);
  if (head && tail && !pyExists(head)) {
    try { pyMakedirs(head); } catch (e) { if ((e as Code)?.code !== "EEXIST") throw e; }
    if (tail === ".") return;
  }
  try { mkdirSync(name); } catch (e) {
    if (!pyIsdir(name)) throw pyOSError(e, name);
  }
}

// ---- the repos and files watched / 見張る repo と file ----

/** The root of the repo that holds the path (`.git` a folder or a file), or null / 道を含む repo の根（`.git` が dir でも file でも）。無ければ null */
function repoRoot(p0: unknown): string | null {
  if (falsy(p0)) return null;
  let p = pyAbspath(pyExpanduser(needStr(p0)));
  if (!pyIsdir(p)) p = pyDirname(p);
  for (let n = 0; n < 64; n++) {
    if (pyExists(pyJoin(p, ".git"))) return pyRealpath(p);
    const up = pyDirname(p);
    if (up === p) return null;
    p = up;
  }
  return null;
}

//   Python's re: `^` is the start of the command (no re.M); `\s` is Python's whitespace / Python の re: `^` は命令の頭、`\s` は Python の空白
export const PATH_IN_CMD = new RegExp(`(?:^|(?<=[${PY_WS}='"(:]))((?:~|/)[^${PY_WS}'"\`;|&<>()$]*)`, "gu");

/** The roots of the repos watched: the session's folder, cwd, and the paths that appear as letters in the tool's input (absolute and
 *  `~` paths in Bash, the paths of Write and Edit) / 見張る repo の根。セッションの置き場・cwd・道具の入力に字で現れる道（Bash の絶対の道と ~、Write・Edit の道） */
export function rootsOf(d: Payload, extra: unknown = [], skip: Set<string> = exportClones()): string[] {
  const inp0 = get(d, "tool_input");
  const inp = falsy(inp0) ? {} : inp0;
  const cands: unknown[] = [process.env.CLAUDE_PROJECT_DIR || "", falsy(get(d, "cwd")) ? "" : get(d, "cwd")];
  if (isDict(inp)) {
    for (const k of ["file_path", "notebook_path", "path"]) {
      if (typeof get(inp, k) === "string") cands.push(inp[k]);
    }
    const cmd = get(inp, "command");
    if (typeof cmd === "string") cands.push(...[...cmd.matchAll(PATH_IN_CMD)].map((m) => m[1]).slice(0, 64));
  }
  const out: string[] = [];
  for (const c of [...pyIter(extra), ...cands]) {
    const r = !falsy(c) ? repoRoot(c) : null;
    if (r && !out.includes(r) && !skip.has(r) && Object.keys(GATES).some((k) => coreFor(r, k) !== null)) out.push(r);
  }
  return out.slice(0, MAX_ROOTS);
}

/** The export clones named in the plugin's own publish config (`targets[].export.clone`), as real paths. Only the export script writes
 *  them, and their content is checked before every push, so they are not watched (2026-12-18, the owner). The list comes from the
 *  plugin's own `.vicara/publish.json`, itself watched as an anchor file: a marker file inside a repo cannot turn the watch off /
 *  plugin 自身の公開の設定に書いた書き出しの clone（`targets[].export.clone`）の実の道。書くのは書き出しの台本だけで、中身は push の前に毎回
 *  点検するので見張らない（2026-12-18、オーナーの決め）。一覧は plugin 自身の `.vicara/publish.json`（錨として見張る file）から読む:
 *  repo の中に印の file を置いても見張りは外れない */
export function exportClones(cfg = pyJoin(OWN_ROOT, PUBLISH_REL)): Set<string> {
  const out = new Set<string>();
  try {
    const j = JSON.parse(readFileSync(cfg, "utf8")) as { targets?: { export?: { clone?: unknown } }[] };
    for (const t of Array.isArray(j?.targets) ? j.targets : []) {
      const c = t?.export?.clone;
      if (typeof c === "string" && c.trim()) {
        //   Only a real folder that is not a link (review, 2026-12-18): a link at the clone's path would take any repo out of the watch /
        //   link でない本物の folder だけ（査読）: clone の道に link を置くと、どの repo でも見張りから外れてしまう
        const p = pyAbspath(pyExpanduser(c.trim()));
        if (pyIsdir(p) && pyRealpath(p) === p) out.add(p);
      }
    }
  } catch { /* unreadable: watch everything / 読めない: 全部を見張る */ }
  return out;
}

//   The plugin's own tree (three folders up from hooks/) / plugin 自身の木（hooks/ から 3 つ上）
const OWN_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** The entry of a group's core for a repo: the repo's own, or for the promise group in a repo that holds a ledger but no core (AMATE),
 *  the plugin's own (2026-11-22). null when there is none /
 *  repo の門の芯の入口。repo 自身のもの。約束の組で、台帳を持ち芯の無い repo（AMATE）なら plugin 自身のもの（2026-11-22）。無ければ null */
export function coreFor(root: string, grp: string): string | null {
  const g = GATES[grp];
  if (!g || !g[3]) return null;
  if (pyIsfile(pyJoin(root, g[3]))) return pyJoin(root, g[3]);
  //   The ledger's folder is enough: a removed ledger is still compared and put back (review, 2026-11-22) / 台帳の folder で足りる。消した台帳も比べて戻す（査読）
  if (grp === "promise" && pyIsfile(pyJoin(OWN_ROOT, g[3])) && ([...PROMISE_LEDGERS].some((rel) => pyIsdir(pyDirname(pyJoin(root, rel)))) || systemLedgers(root).length > 0)) return pyJoin(OWN_ROOT, g[3]);
  return null;
}

type Info = Map<string, [string, string | null, string]>;
/** {absolute path: [group, repo root or null, path from the root]}. A group whose gate core is not in the repo is not watched /
 *  {絶対の道: (門の組, repo の根か None, 根からの道)}。門の芯がその repo に無い組は見ない */
function watchedFiles(roots: unknown): Info {
  const out: Info = new Map();
  for (const r0 of pyIter(roots)) {
    const r = needStr(r0);
    const have = new Set(Object.keys(GATES).filter((k) => coreFor(r, k) !== null));
    for (const [rel, grp] of Object.entries(WATCHED)) {
      if (have.has(grp)) out.set(pyJoin(r, rel), [grp, r, rel]);
    }
    if (have.has("promise")) for (const rel of systemLedgers(r)) out.set(pyJoin(r, rel), ["promise", r, rel]);
  }
  for (const env of CARD_ENVS) {
    const p = process.env[env] || "";
    if (p) out.set(pyRealpath(pyExpanduser(p)), ["cards", null, pyBasename(p)]);
  }
  return out;
}

/** sha256 of the content. A file that does not exist is null, one that cannot be read "unreadable" (the same mark, so it is not read
 *  as changed) / 中身の sha256。無い file は null、読めない file は "unreadable"（変わったと読まないように同じ印を返す） */
function sha(path: string): string | null {
  if (path.includes("\0")) throw pyError("ValueError", "embedded null byte");
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch (e) {
    return (e as Code)?.code === "ENOENT" ? null : "unreadable";
  }
}

/** subprocess.run(["git", "-C", root, …], capture_output=True, text=True, timeout=5[, input=…]): the return code and stdout read as
 *  Python's text mode reads them (strict UTF-8, \r\n and \r as \n; stderr must be UTF-8 too). Anything Python raises throws here, and
 *  every caller catches it as Python's `except Exception` did /
 *  git を 5 秒で呼ぶ。出力は Python の文字の読み方（厳密な UTF-8・\r\n と \r は \n。stderr も UTF-8 でなければ落ちる）。Python が投げる所は投げ、
 *  呼ぶ側はみな Python の `except Exception` と同じく受ける */
function git(root: unknown, args: unknown[], input?: string, ms = 5000): { rc: number | null; out: string } {
  const argv = ["git", "-C", root, ...args];
  for (const a of argv) {
    if (typeof a !== "string") throw pyError("TypeError", `expected str, bytes or os.PathLike object, not ${pyType(a)}`);
    if (a.includes("\0")) throw pyError("ValueError", "embedded null byte");
  }
  const r = spawnSync("git", argv.slice(1) as string[], {
    stdio: [input === undefined ? "inherit" : "pipe", "pipe", "pipe"], input, timeout: ms, killSignal: "SIGKILL", maxBuffer: 1 << 30,
  });
  if (r.error) throw r.error;
  UTF8.decode(r.stderr ?? Buffer.alloc(0));
  return { rc: r.status, out: UTF8.decode(r.stdout ?? Buffer.alloc(0)).replace(/\r\n?/gu, "\n") };
}

/** The publish settings at `p` loosen nothing against **main on the remote** (review 1b63ae07 F2: against HEAD, one Bash that loosened the
 *  file and committed it compared the loose file with itself). The tip is the one the remote says now (remoteMainTip: the remote recorded
 *  at the seed); no tip, or a tip not in this clone, is not tightened (stop). A tip without the file is no rows. No shape to read → false /
 *  `p` の公開の設定が **遠くの main** の物より何も緩めていない（査読 1b63ae07 F2: HEAD と比べると、1 つの Bash で緩めて commit まですれば、
 *  緩めた file を自分と比べて通った）。先端は遠くが今言う物（remoteMainTip: 種まきのときに控えた遠く）。先端が無い・この clone に無いなら
 *  締めたとは言わない（止める）。先端に file が無ければ行は 0。形が読めなければ false */
function publishTightened(root: string, p: string): boolean {
  if (!publishShape) return false;
  const tip = remoteMainTip(root);
  if (!tip || git(root, ["cat-file", "-e", `${tip}^{commit}`]).rc !== 0) return false;
  const h = git(root, ["show", `${tip}:${PUBLISH_REL}`]);
  let now: string | null = null;
  try { now = readFileSync(p, "utf8"); } catch { now = null; }
  return publishShape.loosenings(h.rc === 0 ? h.out : null, now).length === 0;
}

/** The repo's HEAD commit, or null / repo の HEAD の commit。取れなければ null */
function headOf(root: string): string | null {
  try {
    const r = git(root, ["rev-parse", "-q", "--verify", "HEAD"]);
    return r.rc === 0 ? pyStripped(r.out) || null : null;
  } catch { return null; }
}

/** Whether the file's content equals HEAD's (no file in HEAD and no file on disk also counts as the same) /
 *  file の中身が HEAD の中身と同じか（HEAD に無く、file も無いときも同じと読む） */
function sameAsHead(root: string, rel: string, path: string): boolean {
  try {
    const a = git(root, ["rev-parse", "-q", "--verify", "HEAD:" + rel]);
    if (a.rc !== 0) return !pyExists(path);
    const b = git(root, ["hash-object", "--", path]);
    return b.rc === 0 && pyStripped(a.out) === pyStripped(b.out);
  } catch { return false; }
}

/** Whether the copy stands at the tip of its main **as the remote says now** and the file equals HEAD (absent in both is the same).
 *  What is on main came through its PR, CI and review, so a copy synced to it between turns is not a rewrite (2026-11-19, amate: the
 *  copy synced at the turn's end changed watched files outside the tool window, a commit merged after the last look met none of
 *  fromBefore's tests, and every Stop stopped; 182 times). **Only main** of the branch's remote (branch.main.remote, else origin;
 *  owner-san's choice ア: a pushed side branch does not pass), **only its tip** (HEAD must be the commit the remote names), and **the
 *  remote is asked** (git ls-remote): the local remote-tracking ref can be written by hand (update-ref, `fetch . HEAD:…`, a forced
 *  fetch, a reflog message given with -m), so it is not trusted (2026-11-19 review). Asked only when a watched file changed outside
 *  the tool window; once per root per call; offline or slow (5 s) is not the same, so it stops as before. Limit: a remote whose URL was
 *  rewritten (git remote set-url) is asked as it is /
 *  写しが、**いま遠くが答える** main の先端に立ち、file が HEAD と同じか（両方に無いのも同じ）。main に在るものは PR・CI・査読を通っているので、
 *  ターンの区切りでそこへ揃えた写しは書き換えでない（2026-11-19、amate: ターンの終わりに揃えた写しで見張りの file が道具の窓の外で変わり、
 *  前に見た後に合流した commit は fromBefore のどれにも当たらず、Stop のたびに止めた。182 回）。**main の枝の遠くの main だけ**
 *  （branch.main.remote、無ければ origin。オーナーさんの選択ア。押した横の枝は通さない）・**先端だけ**（HEAD が遠くの答える commit であること）・
 *  **遠くに聞く**（git ls-remote）。手元の遠くの枝の控えは手で書ける（update-ref・`fetch . HEAD:…`・強制の取得・-m で偽った記録）ので
 *  信じない（2026-11-19 の査読）。聞くのは道具の窓の外で見張りの file が変わったときだけ・1 回の呼び出しで根ごとに 1 度。つながらない・
 *  遅い（5 秒）ときは同じと読まず、これまで通り止める。限界: URL を書き換えた遠く（git remote set-url）は、そのまま聞く */
const remoteTips = new Map<string, string | null>();
//   **2 s, not 5** (2026-12-05): the remote is asked while the session's lock is held, so one slow answer (4 s seen on amate) queued
//   the calls behind it past the 10 s the dispatcher gives a gate; it killed the gate and the tool passed unjudged (394 times on
//   amate from 11-24 to 12-05, all ledger-watch). A late answer stops as an offline one does. **Not kept in a file**: a tool can
//   write a file, which would let it name the remote's tip (the hole the 11-19 review closed for the local remote-tracking ref) /
//   **5 秒でなく 2 秒**（2026-12-05）: 遠くにはセッションの鍵を持ったまま聞くので、遅い 1 回（amate で 4 秒を見た）が後ろの呼び出しを
//   受け口が門に与える 10 秒の外まで並ばせ、受け口が門を殺して道具は判じられずに通った（amate で 11-24〜12-05 に 394 回、全部 ledger-watch）。
//   遅い答えはつながらないときと同じく止める。**file には控えない**: 道具は file を書けるので、遠くの先端を名指せてしまう（11-19 の査読が
//   手元の遠くの枝の控えで閉じた穴）
const REMOTE_MS = 2000;
/** The reasons that pass a file by reading it now against HEAD (sameAsHead) / 今の file を HEAD と比べて通す理由（sameAsHead） */
//   What a tool's own judgment let through is kept (vetted), with the content judged / 道具の中の判定が通した中身は、判じた中身のまま控える
const VET_REASONS = new Set(["gate_passed", "core_compared", "git_moved", "git_union"]);
const GIT_REASONS = new Set(["git_moved", "git_union", "git_remote_main"]);
/** The sha256 of the file's content at HEAD, the same counting as sha(); null when HEAD has no such file, "git_failed" when git fails
 *  (not sha()'s "unreadable", which an unreadable h0 would equal; 2026-11-19 review, light 5) /
 *  HEAD での file の中身の sha256（sha() と同じ数え方）。HEAD に無ければ null、git が失敗したら "git_failed"（sha() の "unreadable" と別にする。
 *  読めない h0 と一致して通らないように。2026-11-19 の査読 軽5） */
function headBlobSha(root: string, rel: string): string | null {
  try {
    const a = git(root, ["rev-parse", "-q", "--verify", "HEAD:" + rel]);
    if (a.rc !== 0) return null;
    //   As checked out (--filters: eol, smudge), the same bytes sha() reads in the work tree (a CRLF repo stopped a right HEAD move; 2026-11-20) /
    //   作業木に書き出す形で（--filters: 改行・smudge）。sha() が作業木で読む byte と同じ（CRLF の repo で正しい HEAD の動きを止めた。2026-11-20）
    const r = spawnSync("git", ["-C", root, "cat-file", "--filters", "HEAD:" + rel], { timeout: 5000, killSignal: "SIGKILL", maxBuffer: 1 << 30 });
    return r.status === 0 && !r.error && r.stdout ? createHash("sha256").update(r.stdout).digest("hex") : "git_failed";
  } catch { return "git_failed"; }
}
/** The remote of main, else of master, else origin; null when it is not a plain name / main の遠く、無ければ master の遠く、無ければ origin。素の名前でなければ null */
function remoteName(root: string): string | null {
  const rm = pyStripped(git(root, ["config", "--get", "branch.main.remote"]).out)
    || pyStripped(git(root, ["config", "--get", "branch.master.remote"]).out) || "origin";
  return /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/u.test(rm) ? rm : null;
}
/** The tip of main **as the remote says now** (git ls-remote of branch.main.remote, else origin), or null / 遠くが今言う main の先端。無ければ null */
function remoteMainTip(root: string): string | null {
  try {
    if (!remoteTips.has(root)) {
      let tip: string | null = null;
      //   main, else master (a repo whose main is master; not the remote's HEAD, which may name a side branch); the remote of main, else of
      //   master, else origin (2026-11-20 review) / main、無ければ master（main が master の repo。遠くの HEAD は横の枝を指しうるので読まない）。
      //   main の遠く、無ければ master の遠く、無ければ origin（2026-11-20 の査読）
      const rm = remoteName(root);
      //   **Only the remote recorded at the seed** (name and URL), when one was recorded (2026-12-06 review, safety: a Bash pushed a commit
      //   that removed a watched file to a bare repo of its own, pointed branch.main.remote at it and moved HEAD, and the removal passed) /
      //   **種まきのときに控えた遠く**（名前と URL）だけ。控えがあるとき（2026-12-06 の査読、止め漏れ: Bash が見張りの file を消した commit を
      //   自作の bare に押し、branch.main.remote をそこへ向けて HEAD を動かすと、削除が通った）
      const url = rm ? pyStripped(git(root, ["config", "--get", `remote.${rm}.url`]).out) : "";
      const id = repoId(root), was = id ? get(load(tipsPath(id)), "remote") : undefined;
      if (rm && (!isDict(was) || pyEq(was, { name: rm, url }))) {
        const r = git(root, ["ls-remote", "--", rm, "refs/heads/main", "refs/heads/master"], undefined, REMOTE_MS);
        const m = /^([0-9a-f]{40,64})\trefs\/heads\/main$/mu.exec(r.out) ?? /^([0-9a-f]{40,64})\trefs\/heads\/master$/mu.exec(r.out);
        if (r.rc === 0 && m) tip = m[1];
      }
      remoteTips.set(root, tip);
    }
    return remoteTips.get(root) ?? null;
  } catch { return null; }
}

function sameAsRemoteMain(root: string, rel: string, path: string): boolean {
  try {
    const tip = remoteMainTip(root);
    return !!tip && headOf(root) === tip && sameAsHead(root, rel, path);
  } catch { return false; }
}

/** The commits the repo's branches, tags and remote branches point at (the tips seen; touchRepo) / repo の枝・札・遠くの枝が指す commit（見た先。touchRepo） */
function refsOf(root: string, under: string[] = []): string[] {
  try {
    //   An annotated tag peeled to its commit, so that leaving out a commit a tool made also leaves out a tag on it (2026-11-20 review) /
    //   注釈つき tag は commit まで剥がす。道具が作った commit を外すとき、それに付けた tag も外れるように（2026-11-20 の査読）
    return pySorted(new Set(pySplitWs(git(root, ["for-each-ref", "--format=%(if)%(*objectname)%(then)%(*objectname)%(else)%(objectname)%(end)", ...under]).out)));
  } catch { return []; }
}

/** Whether the new HEAD's content of the file is a trusted content of the repo (`kept`: see touchRepo), or came through the remote's
 *  main. Not by the commit's branches or time (2026-11-20, the redesign: a tool can leave a commit on a branch, make one with
 *  commit-tree or in another worktree, and fake its time). A write and a commit inside the same command does not pass (2026-10-19
 *  review), as the content was never let through. Limit: an older content once let through passes again /
 *  新しい HEAD の file の中身が、repo で信じる中身（kept。touchRepo を見る）か、遠くの main から届いたものか。commit の枝や時刻では見ない
 *  （2026-11-20 の作り直し: 道具は commit を枝に残せ、commit-tree や別の作業木でも作れ、時刻も偽れる）。同じ命令の中で書いて commit した形
 *  （2026-10-19 の査読）は、その中身を通していないので通らない。限界: 一度通した古い中身はまた通る */
function fromBefore(root: string, rel: string, kept: Set<string>): boolean {
  try {
    const g = (x: unknown[]): string => git(root, x).out;
    const blob = pyStripped(g(["rev-parse", "-q", "--verify", "HEAD:" + rel]));
    if (blob && kept.has(vetKey(root, rel, blob))) return true;
    //   **No such file at the new HEAD**: it passes when HEAD itself is in main's history as the remote says now (a checkout, reset or bisect
    //   back to before the file was made; 2026-12-06 review, overstopping: `log -1` of an absent file is empty, so every such move stopped) /
    //   **新しい HEAD に file が無い**: HEAD そのものが、遠くが今言う main の歴史に在れば通す（file ができる前の commit への checkout・reset・
    //   bisect。2026-12-06 の査読、止めすぎ: 無い file の `log -1` は空で、こうした動きをすべて止めた）
    if (!blob) {
      const h = headOf(root), tip = h ? remoteMainTip(root) : null;
      return !!tip && !!h && git(root, ["merge-base", "--is-ancestor", h, tip]).rc === 0;
    }
    //   Or it came through the remote's main: the commit that last changed the file is in main's history as the remote says now /
    //   または遠くの main から届く: file を最後に変えた commit が、遠くが今言う main の歴史に在る
    const c = pyStripped(g(["log", "-1", "--format=%H", "HEAD", "--", rel]));
    const tip = c ? remoteMainTip(root) : null;
    return !!tip && git(root, ["merge-base", "--is-ancestor", c, tip]).rc === 0;
  } catch { return false; }
}

//   The files whose rebase or merge union of cards passes (only the promise ledger, whose cards can be counted by id). Under both folder
//   names (the rename of 2026-10-26) / 載せ直し（rebase・merge）で両側のカードが寄せ集まった形を通す file（約束の台帳だけ。カードを id で数えられる）。
//   新旧 2 つの置き場の名前（2026-10-26 の改名）
const UNION_FILES = [".vicara/ledger/promises.json", ".maynae-ledger/promises.json", ".ratchet-ledger/promises.json", "deploy/layers/sonrisa/ratchet/promises.json"];   // AMATE's since 2026-11-22 / AMATE は 11-22 から
const NONE = Symbol("none");
/** `c.get(key, _NONE)` / `c.get(key, _NONE)` */
function getOr(c: Payload, key: string): unknown {
  return Object.hasOwn(c, key) ? c[key] : NONE;
}
/** `x in list` (with ==) / `x in list`（== で） */
const pyContains = (xs: unknown[], x: unknown): boolean => xs.some((y) => y === x || pyEq(y, x));

/** A field that is not a card (_why, _modules…) is the same as one side, or the union of both sides' items (dropping none that both
 *  sides hold) / カードでない欄（_why・_modules など）が、片方と同じか、両側の要素の寄せ集めか（両側に在る要素を落としていない） */
function partOk(v: unknown, a: unknown, b: unknown): boolean {
  if (pyEq(v, a) || pyEq(v, b)) return true;
  if (isDict(v) && isDict(a) && isDict(b)) {
    return Object.keys(a).filter((k) => Object.hasOwn(b, k)).every((k) => Object.hasOwn(v, k))
      && Object.entries(v).every(([k, x]) => pyEq(x, getOr(a, k)) || pyEq(x, getOr(b, k)));
  }
  if (Array.isArray(v) && Array.isArray(a) && Array.isArray(b)) {
    return a.filter((x) => pyContains(b, x)).every((x) => pyContains(v, x)) && v.every((x) => pyContains(a, x) || pyContains(b, x));
  }
  return false;
}

/** Whether the new ledger is the union of the cards of the ledger at the HEAD before (mine) and of the ledger it was put onto (onto).
 *  A card (a key not starting with _) equals one side's card down to the JSON value, by id, and no card both sides hold is dropped /
 *  新しい台帳が、前の HEAD の台帳（mine）と載せ直した先の台帳（onto）のカードの寄せ集めか。
 *  カード（_ で始まらない鍵）は id ごとに JSON の値まで片方と同じ、両側に在るカードは落としていない */
export function unionOk(neu: unknown, mine: unknown, onto: unknown): boolean {
  if (!isDict(neu) || !isDict(mine) || !isDict(onto)) return false;
  for (const k of Object.keys(mine)) {
    if (Object.hasOwn(onto, k) && !Object.hasOwn(neu, k)) return false;
  }
  for (const [k, v] of Object.entries(neu)) {
    if (k.startsWith("_")) {
      if (!partOk(v, getOr(mine, k), getOr(onto, k))) return false;
    } else if (!pyEq(v, getOr(mine, k)) && !pyEq(v, getOr(onto, k))) return false;
  }
  return true;
}

/** Whether the new HEAD's ledger is the union of the cards of the ledger at the HEAD before and of the ledger it was put onto
 *  (2026-10-20: rebasing a branch where both main and the branch had added promises made content in neither history, and it stopped).
 *  The candidates for "put onto" are the branch tips that existed before the tool (a branch fetched inside the tool counts by a commit
 *  time before the tool), reachable from the new HEAD and not from the HEAD before. Limit: the commit a cherry-pick came from is not a
 *  branch tip, so it is not a candidate (still stopped) /
 *  新しい HEAD の台帳が、前の HEAD の台帳と、載せ直した先の台帳のカードの寄せ集めか（2026-10-20、本線と枝の両方が
 *  約束を足した枝を rebase すると、どちらの歴史にも無い中身ができて止めていた）。載せ直した先の候補は、道具の前から
 *  在った枝の先（道具の中で取ってきた枝は道具の前の時刻の commit）のうち、新しい HEAD から届き、前の HEAD からは
 *  届かないもの。限界: cherry-pick の元の commit は枝の先でないので候補にならない（今どおり止める） */
function unionOfSides(root: string, rel: string, head0: unknown, head1: unknown, kept: Set<string>): boolean {
  try {
    const g = (a: unknown[], inp?: string) => git(root, a, inp);
    const ledger = (c: unknown): unknown => {
      const r = g(["show", pyConcat(c, ":" + rel)]);
      try {
        return r.rc === 0 ? JSON.parse(r.out) : null;
      } catch { return null; }
    };
    if (falsy(head0) || falsy(head1)) return false;
    const neu = ledger(head1), mine = ledger(head0);
    if (neu === null || mine === null) return false;
    //   The other side: a commit brought in whose ledger is a trusted content, or the remote's main tip (a rebase onto a main fetched
    //   in the turn) / 相手の側: 持ち込んだ commit のうち台帳が信じる中身のもの、または遠くの main の先端（ターンの中で取ってきた main への rebase）
    const ahead = pySplitWs(g(["rev-list", "-n", "500", pyStr(head1), "--not", pyStr(head0)]).out);
    const cands = new Set<string>();
    const tip = remoteMainTip(root);
    //   Limit: when the remote moved on after the fetch, its tip is not here and the union of the fetched main stops (2026-11-20 review) /
    //   限界: fetch の後に遠くが先へ進むと、その先端は手元に無く、取ってきた main との寄せ集めは止まる（2026-11-20 の査読）
    if (tip && ahead.includes(tip)) cands.add(tip);
    const bl = pySplitlines(g(["cat-file", "--batch-check=%(objectname)"], ahead.map((c) => c + ":" + rel + "\n").join("")).out);
    ahead.forEach((c, i) => { if (/^[0-9a-f]{40,64}$/u.test(bl[i] ?? "") && kept.has(vetKey(root, rel, bl[i]))) cands.add(c); });
    for (const c of pySorted(cands)) {
      if (unionOk(neu, mine, ledger(c))) return true;
    }
    return false;
  } catch { return false; }
}

// ---- the gates' pass rows, and the user's words that allow / 門の通した記録と、利用者の許しの語 ----

/** The last bytes of a file, decoded as Python's `decode("utf-8", errors="replace")`, cut into lines by str.splitlines() (the first
 *  line may be cut; Python kept it). Null when the file cannot be read / file の末尾を Python と同じく置き換えで読み、行に割る（先頭の行は
 *  途中で切れうる。Python は残した）。読めなければ null */
function tailOf(path: string, size: number): string[] | null {
  let fd: number | null = null;
  try {
    fd = openSync(path, "r");
    const n = fstatSync(fd).size;
    const k = Math.min(n, size);
    const buf = Buffer.alloc(k);
    let got = 0;
    while (got < k) {
      const m = readSync(fd, buf, got, k - got, n - k + got);
      if (m <= 0) break;
      got += m;
    }
    return pySplitlines(new TextDecoder("utf-8", { ignoreBOM: true }).decode(buf.subarray(0, got)));
  } catch { return null; } finally {
    if (fd !== null) try { closeSync(fd); } catch { /* closing never stops the gate / 閉じ損ねで止めない */ }
  }
}

//   datetime.strptime(at, "%Y-%m-%dT%H:%M:%S%z"): Python's regexes for each field (`\d` is any decimal digit), the literal "T" in either
//   case (re.IGNORECASE), "Z" in upper case only, and the whole text consumed / Python の各欄の正規表現（`\d` は十進の数字なら何でも）、
//   "T" は大小どちらも（re.IGNORECASE）、"Z" は大文字だけ、全体を読み切る
const D = "\\p{Nd}";
const STRPTIME = new RegExp(`^(${D}${D}${D}${D})-(1[0-2]|0[1-9]|[1-9])-(3[0-1]|[1-2]${D}|0[1-9]|[1-9]| [1-9])[Tt]`
  + `(2[0-3]|[0-1]${D}|${D}| ${D}):([0-5]${D}|${D}):(6[0-1]|[0-5]${D}|${D})`
  + `([+-]${D}${D}:?[0-5]${D}(?::?[0-5]${D}(?:\\.${D}{1,6})?)?|Z)`, "u");
/** int() of a run of decimal digits of any script / どの文字の十進の数字でも int() */
function digitsInt(s: string): number {
  let n = 0;
  for (const c of s) {
    let cp = c.codePointAt(0)!, z = cp;
    while (z > 0 && /\p{Nd}/u.test(String.fromCodePoint(z - 1))) z--;   // the zero of this run of digits / この数字の並びの 0
    cp = (cp - z) % 10;
    n = n * 10 + cp;
  }
  return n;
}
/** _epoch(at): the POSIX time of a ledger row's "at", or null / 台帳の行の時刻。読めなければ null */
function epoch(at: unknown): number | null {
  const s = pyStr(at);
  const m = STRPTIME.exec(s);
  if (!m || m[0].length !== s.length) return null;
  const [year, month, day, hour, minute, second] = [m[1], m[2], m[3], m[4], m[5], m[6]].map((x) => digitsInt(x.replace(/^ /u, "")));
  let gmtoff = 0, frac = 0;
  let z = Array.from(m[7]);
  if (m[7] !== "Z") {
    if (z[3] === ":") {
      z = [...z.slice(0, 3), ...z.slice(4)];
      if (z.length > 5) {
        if (z[5] !== ":") return null;
        z = [...z.slice(0, 5), ...z.slice(6)];
      }
    }
    const part = (a: number, b: number) => z.slice(a, b).join("");
    if (!/^\p{Nd}+$/u.test(part(1, 3)) || !/^\p{Nd}+$/u.test(part(3, 5))) return null;
    const secs = part(5, 7);
    if (secs && !/^\p{Nd}+$/u.test(secs)) return null;
    gmtoff = digitsInt(part(1, 3)) * 3600 + digitsInt(part(3, 5)) * 60 + (secs ? digitsInt(secs) : 0);
    const rem = part(8, z.length);
    frac = digitsInt(rem + "0".repeat(Math.max(0, 6 - Array.from(rem).length)));
    if (z[0] === "-") {
      gmtoff = -gmtoff;
      frac = -frac;
    }
  }
  const mdays = [31, (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || day > mdays[month - 1] || second > 59) return null;
  if (Math.abs(gmtoff * 1e6 + frac) >= 86400e6) return null;   // timezone() takes less than a day / timezone() は 1 日未満だけ
  const t = new Date(0);
  t.setUTCFullYear(year, month - 1, day);
  t.setUTCHours(hour, minute, second, 0);
  const secs = t.getTime() / 1000 - gmtoff;
  return frac === 0 ? secs : (secs * 1e6 - frac) / 1e6;
}

/** Whether the group's gate passed the file after `since`. With session, only rows of that session; with tool, only rows of that tool.
 *  With until, rows after it (rows of the current tool call) do not count (the gate rows hold no call id, so the row of an Edit that
 *  passed its gate just before must not pass the Bash that rewrites next) /
 *  その組の門が、since より後にその file を通した記録があるか。session を渡せば同じ session に、tool を渡せば同じ道具に限る。
 *  until を渡せば、それより後の記録（今の道具の呼び出しの記録）は数えない
 *  （門の記録は呼び出しの id を持たないので、直前の Edit が門を通った記録で、続く Bash の書き換えを通さないように） */
function gatePassed(grp: string, rel: string, since: number, session: unknown, tool: unknown = null, until: number | null = null): boolean {
  const [hook, , rules] = GATES[grp];
  if (!rules.length) return false;
  const tail = tailOf(logPath(), LOG_TAIL);
  if (tail === null) return false;
  const relL = pyLower(rel);
  for (const line of tail.reverse()) {
    if (!line.includes(hook)) continue;
    let row: unknown;
    try { row = JSON.parse(line); } catch { continue; }
    if (!isDict(row) || !pyEq(get(row, "hook"), hook) || !pyEq(get(row, "decision"), "pass") || !rules.some((r) => pyEq(r, get(row, "rule")))) continue;
    const t = epoch(get(row, "at"));
    if (t === null || t < since - SLACK || (until !== null && t > until)) continue;
    if (session !== null && !pyEq(get(row, "session"), session)) continue;
    if (tool !== null && !(get(row, "tool") === null || pyEq(get(row, "tool"), tool))) continue;
    const f0 = get(row, "file");
    const f = pyLower((falsy(f0) ? "" : pyStr(f0)).replaceAll("\\", "/"));
    if (f && (relL === f || relL.endsWith("/" + f) || f.endsWith("/" + relL))) return true;
  }
  return false;
}

const NOT_USER = new RegExp(`^${S}*(?:<cross-session-message|<task-notification|<system-reminder|<command-|<local-command`
  + "|Caveat:|This session is being continued|\\[Request interrupted)", "u");

/** The text of the message at the head of this turn, only what the user wrote (read as the gate core's lastUserText). "" when none /
 *  今のターンの頭の発言の文。利用者自身が書いたものだけ（門の芯の lastUserText と同じ読み方）。無ければ "" */
function lastUserText(path: unknown): string {
  if (typeof path === "string" && path.includes("\0")) throw pyError("ValueError", "embedded null byte");
  const lines = typeof path === "string" ? tailOf(path, TRANSCRIPT_TAIL) : null;
  if (lines === null) return "";
  //   A message the user sends mid-turn is written not as a user line but as an attachment (queued_command). Only those whose origin
  //   kind is human count (the automatic notices that come in the same shape have kind task-notification). 2026-10-24, owner; the same
  //   as the gate core / ターンの途中に利用者が送った発言は、利用者の行でなく添え物（queued_command）として書かれる。origin の kind が human の
  //   ときだけ数える（同じ形で来る自動の知らせは kind が task-notification）。2026-10-24、オーナーさん。門の芯と同じ
  const queued: string[] = [];
  const withQueued = (head: string): string => [head, ...queued].filter((t) => t).join("\n");
  for (const line of lines.reverse()) {
    let d: unknown;
    try { d = JSON.parse(line); } catch { continue; }
    const att = isDict(d) ? get(d, "attachment") : null;
    //   The prompt is either a string or a list of blocks; read the text blocks of a list, as the gate core does (2026-12-28) /
    //   prompt は文字列のことも、塊の並びのこともある。並びなら文の塊を読む。門の芯と同じ（2026-12-28）
    if (isDict(att) && Array.isArray(get(att, "prompt"))) att.prompt = blockText(att.prompt);
    if (isDict(att) && pyEq(get(d, "type"), "attachment") && falsy(get(d, "isSidechain"))
        && pyEq(get(att, "type"), "queued_command") && isDict(get(att, "origin"))
        && pyEq(get(get(att, "origin"), "kind"), "human") && typeof get(att, "prompt") === "string") {
      queued.push(att.prompt as string);
      continue;
    }
    if (!isDict(d) || !pyEq(get(d, "type"), "user") || !falsy(get(d, "isSidechain")) || Object.hasOwn(d, "toolUseResult")) continue;
    const c = isDict(get(d, "message")) ? get(get(d, "message"), "content") : null;
    if (Array.isArray(c) && c.length && c.every((x) => isDict(x) && pyEq(get(x, "type"), "tool_result"))) continue;
    const text = typeof c === "string" ? c : (falsy(c) ? [] : pyIter(c))
      .filter((x) => isDict(x) && pyEq(get(x, "type"), "text")).map((x) => falsy(get(x, "text")) ? "" : pyStr(get(x, "text"))).join("\n");
    //   A compaction summary may copy an earlier allow. It is not read as the user's words. An automatic compaction in the middle of the
    //   user's turn (turnOrigin human, no origin) is skipped and the walk goes on to the head of that turn (the same as the gate core; an
    //   empty origin {} is present in TS, so it is not skipped) / 圧縮の要約は前の許しを書き写しうる。利用者の言葉と読まない。利用者のターンの途中の
    //   自動の圧縮（turnOrigin が human で origin が無い）なら、要約を読まずにそのターンの頭まで遡る（門の芯と同じ。空の origin {} は TS では在るので、飛ばさない）
    if (!falsy(get(d, "isCompactSummary"))) {
      const userTurn = pyEq(get(d, "turnOrigin"), "human") && get(d, "origin") === null;
      if (userTurn) continue;
      return withQueued("");
    }
    const origin = get(d, "origin");
    if (isDict(origin) || Object.hasOwn(d, "turnOrigin")) {
      const who = isDict(origin) ? get(origin, "kind") : get(d, "turnOrigin");
      return withQueued(pyEq(who, "human") && falsy(get(d, "isMeta")) ? text : "");
    }
    if (!falsy(get(d, "isMeta"))) continue;
    return withQueued(NOT_USER.test(text) ? "" : text);
  }
  return withQueued("");
}

function allowed(grp: string, said: string): boolean {
  const word = GATES[grp][1];
  return !!word && said.includes(word);
}

//   **The promise gate's standing allow with an end date** (2026-11-22, owner; the same reading as standingUntil in the core's
//   promise-gate.ts, and the contract test feeds both the same lines): `allow PROMISE until YYYY-MM-DD` in a line whose origin is human,
//   until the end of that day, at most 14 calendar days after the day of the line. Read after NFKC; `-`, `/` or `.`; a date that does not
//   exist is not read. Returns that last day, or null /
//   **約束の門の期限つきの許し**（2026-11-22、オーナーさん。芯の promise-gate.ts の standingUntil と同じ読み方で、契約試験が同じ行を
//   両方に流して比べる）: origin が人の行の `allow PROMISE until YYYY-MM-DD`。その日の終わりまで、行の日から最長 14 日（暦の日）。
//   NFKC で読む。区切りは `-`・`/`・`.`、無い日付は読まない。最後の日を返す。無ければ null
const STANDING_RE = /allow\s+PROMISE\s+until\s+(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/gu;
const STANDING_MAX_DAYS = 14;
const dayNo = (y: number, m: number, dd: number): number => Math.round(Date.UTC(y, m - 1, dd) / 86_400_000);
const blockText = (c: unknown): string => typeof c === "string" ? c : Array.isArray(c)
  ? c.filter((x) => isDict(x) && pyEq(get(x, "type"), "text")).map((x) => falsy(get(x, "text")) ? "" : pyStr(get(x, "text"))).join("\n") : "";
export function standingUntilOf(lines: string[], now: number): string | null {
  let best: string | null = null, bestEnd = -Infinity;
  for (const line of lines) {
    if (!/[uｕ][nｎ][tｔ][iｉ][lｌ]/u.test(line)) continue;   // full-width too, as the core reads it (review, 2026-11-22) / 芯と同じく全角も
    let d: unknown;
    try { d = JSON.parse(line); } catch { continue; }
    if (!isDict(d) || !falsy(get(d, "isSidechain"))) continue;
    const at = Date.parse(String(get(d, "timestamp") ?? ""));
    if (!Number.isFinite(at) || at > now) continue;
    const att = get(d, "attachment");
    let txt: string | null = null;
    if (pyEq(get(d, "type"), "attachment") && isDict(att) && pyEq(get(att, "type"), "queued_command") && isDict(get(att, "origin"))
        && pyEq(get(get(att, "origin"), "kind"), "human")) txt = blockText(get(att, "prompt"));
    else if (pyEq(get(d, "type"), "user") && !Object.hasOwn(d, "toolUseResult") && falsy(get(d, "isCompactSummary")) && falsy(get(d, "isMeta"))
        && isDict(get(d, "origin")) && pyEq(get(get(d, "origin"), "kind"), "human")
        && (pyEq(get(d, "promptSource"), "typed") || pyEq(get(d, "promptSource"), "queued"))) {
      const c = isDict(get(d, "message")) ? get(get(d, "message"), "content") : null;
      if (Array.isArray(c) && c.some((x) => isDict(x) && pyEq(get(x, "type"), "tool_result"))) continue;
      txt = blockText(c);
    }
    if (txt === null) continue;
    const said = new Date(at);
    for (const m of txt.normalize("NFKC").matchAll(STANDING_RE)) {
      const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
      const day = new Date(y, mo - 1, da);
      if (day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== da) continue;
      const span = dayNo(y, mo, da) - dayNo(said.getFullYear(), said.getMonth() + 1, said.getDate());
      const end = new Date(y, mo - 1, da, 23, 59, 59, 999).getTime();
      if (span < 0 || span > STANDING_MAX_DAYS || now > end || end <= bestEnd) continue;
      best = `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
      bestEnd = end;
    }
  }
  return best;
}
export function standingUntil(path: unknown, now: number): string | null {
  if (typeof path !== "string" || !path || path.includes("\0")) return null;
  const lines = tailOf(path, TRANSCRIPT_TAIL);
  if (lines === null) return null;
  //   The standing allow's lines from before the tail (2026-11-22): the same reading as the core's standing-scan.ts /
  //   末尾より前の、期限つきの許しの行（2026-11-22）。芯の standing-scan.ts と同じ読み方
  let size = 0;
  try { size = statSync(path).size; } catch { /* unreadable: the tail only / 読めない: 末尾だけ */ }
  return standingUntilOf(size > TRANSCRIPT_TAIL ? [...standingLinesBefore(path, size - TRANSCRIPT_TAIL), ...lines] : lines, now);
}

// ---- the state folder / 状態の置き場 ----

const sid = (d: Payload): string => (falsy(get(d, "session_id")) ? "" : pyStr(get(d, "session_id"))).replace(/[^A-Za-z0-9_-]/gu, "") || "unknown";
const sessionDir = (d: Payload): string => pyJoin(stateDir(), "ledger-watch", sid(d));
/** The contents let through, per repo (its root commit) and file, shared by the sessions of this machine (2026-11-20, the review
 *  split by direction): what a tool's gate (of that session) or the promise core passed, what git_moved and git_union passed inside
 *  a tool, and what was seen at a turn's head. Not the user's allow (it holds for its turn only), nor what passed outside the window
 *  (gate rows of any session) or by the remote's main. A commit made in this turn passes as existing before when its content is one
 *  of these: a weaker content a tool committed without a gate is not, the content another session passed through its gate is.
 *  Limits: the state folder can be written by a tool like the other state files; an older content once let through passes again /
 *  通した中身。repo（根の commit）と file ごとに、この機械のセッションで分け合う（2026-11-20、向きで割った査読）: 道具の門（その session の）や
 *  約束の芯が通した中身、道具の中で git_moved・git_union が通した中身、ターンの頭で見た中身。利用者の許し（そのターン限り）・
 *  窓の外の通過（どの session の門の記録でも通る）・遠くの main の通過は控えない。このターンに作られた commit は、中身がこの中に在れば
 *  前から在ったと読む: 道具が門を通さずに commit した弱い中身は無く、ほかのセッションが門を通した中身は在る。
 *  限界: 状態の置き場はほかの状態の file と同じく道具から書ける。一度通した古い中身はまた通る */
const vettedPath = (): string => pyJoin(stateDir(), "ledger-watch", "vetted.json");
const VETTED_MAX = 4000;
const repoIds = new Map<string, string>();
/** The repo's identity: its first root commit (the same for every clone of it) / repo の身元: 最初の根の commit（clone どうしで同じ） */
function repoId(root: string): string {
  if (!repoIds.has(root)) {
    let id = "";
    try { id = pySorted(pySplitWs(git(root, ["rev-list", "--max-parents=0", "HEAD"]).out))[0] ?? ""; } catch { /* none / 無い */ }
    repoIds.set(root, id);
  }
  return repoIds.get(root)!;
}
const vetKey = (root: string, rel: string, blob: string): string => `${repoId(root)}\t${pyLower(rel.replaceAll("\\", "/"))}\t${blob}`;
/** The contents trusted in the root's repo: the repo's kept contents, and the old shared list (before 0.65.55) /
 *  root の repo で信じる中身: repo の控えと、古い共通の控え（0.65.55 より前） */
function vettedSet(root: string): Set<string> {
  const id = repoId(root);
  const old = get(load(vettedPath()), "kept");
  const xs = [...strsOf(get(load(keptPath(id)), "kept")), ...(Array.isArray(old) ? old : [])];
  return new Set(xs.filter((x): x is string => typeof x === "string" && x.startsWith(id + "\t")));
}
/** Add keys to the passed contents of their repos (the latest last; the oldest drop past the cap, falling on the stopping side) /
 *  通した中身を repo ごとの控えに足す（新しいものを後ろに。上限を超えた古いものは落ちて、止める側に倒れる） */
function vetAdd(keys: string[]): void {
  const ks = keys.filter((k) => /^[0-9a-f]{40,64}\t[^\t]+\t[0-9a-f]{40,64}$/u.test(k));
  for (const id of new Set(ks.map((k) => k.slice(0, k.indexOf("\t"))))) {
    try { withLockAt(pyJoin(trustDir(), id), () => keptAdd(id, ks.filter((k) => k.startsWith(id + "\t")))); } catch { /* not kept: falls on the stopping side / 控えない: 止める側に倒れる */ }
  }
}

// ---- trusting contents, not branches (2026-11-20, the redesign; owner-san's choice "trust the contents", after Fable's critique) /
//      枝でなく中身を信じる（2026-11-20 の作り直し。Fable の点検の後のオーナーさんの選択「中身を信じる」） ----
//   A HEAD move passes when the file's content at the new HEAD is a trusted content of the repo (repo × file × blob), not when the
//   commit is reachable from some branch (a tool can leave a commit on a branch, make one with commit-tree, in another worktree, and
//   so on). Trusted are: (1) once per clone, the contents in the history of its refs then (the seed; tips a tool of an older version
//   made are left out); (2) at a turn's head, the contents of the commits that came between the turns on a local branch or tag, counted
//   from **every tip seen before** (`new tips --not seen tips`), so a commit a tool made and left is never one, even under a commit the
//   user put on it; (3) what a gate let through (vetAdd). The tips seen are kept per repo, shared by the sessions, and every tool,
//   Stop and turn's head adds the tips it sees. Not trusted at a turn's head: when a tool of any session may still run (a snapshot
//   newer than its session's last Stop: an interrupted or running call), or a background Bash started within the hour /
//   HEAD の動きは、新しい HEAD の file の中身が repo で信じる中身（repo × file × blob）のときに通す。commit がどこかの枝から届くかでは
//   通さない（道具は commit を枝に残せ、commit-tree や別の作業木でも作れる）。信じるのは: (1) clone ごとに 1 度、その時の refs の歴史の中身
//   （種。古い版の道具が作った先は除く）、(2) ターンの頭で、ターンの間に手元の枝か tag に来た commit の中身。**前に見た先すべて**から数える
//   （`新しい先 --not 見た先`）ので、道具が作って残した commit は、利用者がその上に commit しても入らない、(3) 門が通した中身（vetAdd）。
//   見た先は repo ごとにセッションで分け合い、道具・Stop・ターンの頭のたびに見た先を足す。ターンの頭で信じないとき: どのセッションかの道具が
//   まだ走りうる（そのセッションの最後の Stop より新しい控え。中断した呼び出しか走っている呼び出し）・1 時間以内に後ろの Bash を始めた
const TRUST_MAX = 50_000;   // kept contents per repo / repo ごとの控えの上限
const TIPS_MAX = 20_000;    // tips seen per repo / repo ごとの見た先の上限
const BG_TTL = 3600;
//   A command that puts work behind it on its own (`… &`, nohup, setsid, disown; not `&&`, `&>`, `>&`) is a background Bash too
//   (2026-11-20 review, safety, medium) / 命令の中で後ろへ回す形（`… &`・nohup・setsid・disown。`&&`・`&>`・`>&` は除く）も後ろの Bash
//   （2026-11-20 の査読 安全 中）
//   Read with quotes, heredoc bodies and $((…)) taken out; nohup, setsid and disown only where a command starts (2026-11-20 review round 2,
//   overstopping: "fix a & b" in a commit message marked it) / 引用符・heredoc の本文・$((…)) を外して読む。nohup・setsid・disown は命令の頭だけ
//   （2026-11-20 の 2 巡目の査読 止めすぎ: commit の文の "fix a & b" で印が付いた）
const BG_IN_CMD = { test(cmd: string): boolean {
  const c = cmd.replace(/<<-?[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n[\s\S]*?\n[ \t]*\2(?=\n|$)/gu, "")
    .replace(/'[^']*'/gu, "''").replace(/"(?:[^"\\]|\\.)*"/gu, '""').replace(/\$\(\([\s\S]*?\)\)/gu, "");
  return /(?<![&>|<])&(?![&>])/u.test(c) || /(?:^|[;&|(`\n]|\$\()[ \t]*(?:nohup|setsid|disown)\b/u.test(c);
} };        // seconds a background Bash is taken to run / 後ろの Bash が走ると見る秒
const trustDir = (): string => pyJoin(stateDir(), "ledger-watch", "trust");
const keptPath = (id: string): string => pyJoin(trustDir(), id, "kept.json");
const tipsPath = (id: string): string => pyJoin(trustDir(), id, "tips.json");
const strsOf = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
function keptAdd(id: string, ks: string[]): void {
  if (!ks.length) return;
  const add = new Set(ks);
  const xs = strsOf(get(load(keptPath(id)), "kept")).filter((x) => !add.has(x));
  save(keptPath(id), { kept: [...xs, ...add].slice(-TRUST_MAX) });
}
/** The keys of the watched files' contents the commits of `revs --not not` brought (and with `own`, each rev's own content: the seed
 *  only; a turn's range must not take a tip's content that came from a commit under it it does not trust) /
 *  `revs --not not` の commit が持ち込んだ、見張りの file の中身の鍵（own なら rev そのものの中身も。種だけ。ターンの範囲では、先の中身が
 *  下の信じない commit から来たものでありうるので取らない） */
function blobsIn(root: string, revs: string[], not: string[], own = false, rels = watchRels()): string[] | null {
  const out: string[] = [];
  if (!revs.length) return out;
  const r = git(root, ["log", "--stdin", "--ignore-missing", "-m", "--no-renames", "--raw", "--no-abbrev", "--format=", "-n", "5000", "--", ...rels],
    [...revs, ...(not.length ? ["--not", ...not] : [])].join("\n") + "\n");
  if (r.rc !== 0) return null;
  for (const l of pySplitlines(r.out)) {
    const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]{40,64}) [AMT]\d*\t(.+)$/u.exec(l);
    if (m && !/^0+$/u.test(m[1])) out.push(vetKey(root, m[2], m[1]));
  }
  if (!own) return out;
  //   A glob names no blob: each rev's tree is listed for it / glob は blob を名指さない。rev ごとに木を並べる
  const globs = rels.filter((rel) => rel.startsWith(":("));
  if (globs.length) {
    for (const c of revs) {
      const l = git(root, ["ls-tree", "-r", "--full-tree", c, "--", "systems", "targets"]);
      if (l.rc !== 0) continue;
      for (const x of pySplitlines(l.out)) {
        const m = /^\d+ blob ([0-9a-f]{40,64})\t(.+)$/u.exec(x);
        if (m && SYSTEM_LEDGER.test(m[2])) out.push(vetKey(root, m[2], m[1]));
      }
    }
  }
  const q = revs.flatMap((c) => rels.filter((rel) => !rel.startsWith(":(")).map((rel) => [c, rel] as const));
  const b = git(root, ["cat-file", "--batch-check=%(objectname)"], q.map(([c, rel]) => c + ":" + rel + "\n").join(""));
  if (b.rc !== 0) return null;
  pySplitlines(b.out).forEach((l, i) => { if (q[i] && /^[0-9a-f]{40,64}$/u.test(l)) out.push(vetKey(root, q[i][1], l)); });
  return out;
}
/** Seed the repo once per clone (under the repo's lock): the contents of its refs' history, without the tips an older version
 *  recorded as made by a tool, and every ref as seen / clone ごとに 1 度の種（repo の鍵の下で）: refs の歴史の中身（古い版が道具の作った先と
 *  控えたものは除く）。refs はすべて見た先に */
function seeded(root: string, id: string, t: Payload): void {
  //   **Once per repo**, not per path: a clone or worktree made later (by a tool too) shares the repo's id, and seeding it again would
  //   trust what a tool committed there (2026-11-20 review, safety, heavy). A new path of a known repo only adds its refs as seen /
  //   **repo ごとに 1 度**（道ごとでない）。後で作った clone や作業木（道具が作ったものも）は repo の id を分け合い、種をまき直すと道具が
  //   そこで commit したものまで信じた（2026-11-20 の査読 安全 重）。知っている repo の新しい道は、refs を見た先に足すだけ
  //   **A name added to the list after the seed** (2026-12-06 review, overstopping: a table grown by an update stopped a checkout of a
  //   branch that changed the new name before the update) is seeded alone, the same way as a first seed (the refs less the tips a tool
  //   made). A seed without the record had the list less the table's names /
  //   **種の後で一覧に足した名前**（2026-12-06 の査読、止めすぎ: 更新で表が増え、更新の前にその名前を変えた枝への checkout が止まった）は、
  //   その名前だけを最初の種と同じやり方（refs から道具が作った先を除く）でまく。控えの無い種は、表の名前を除いた一覧でまいた
  let rels = watchRels();
  if (get(t, "seeded") === true) {
    const had = Array.isArray(get(t, "seeded_rels")) ? new Set(strsOf(get(t, "seeded_rels")))
      : new Set(rels.filter((rel) => !Object.hasOwn(NOT_IN_CORE, rel)));
    rels = rels.filter((rel) => !had.has(rel));
    if (!rels.length) return;
  }
  const made = new Set<string>();
  try {
    const base = pyJoin(stateDir(), "ledger-watch");
    for (const e of readdirSync(base)) {
      const m = get(get(load(pyJoin(base, e, "state.json")), "made_tips"), root);
      for (const c of strsOf(m)) made.add(c);
    }
  } catch { /* no sessions / セッションが無い */ }
  const refs = refsOf(root);
  //   Marked seeded only when git gave the contents (a slow git cut at 5 s tries again next time; 2026-11-20 review, overstopping) /
  //   git が中身を返したときだけ種をまいたと記す（5 秒で切れた遅い git は次にまたやる。2026-11-20 の査読 止めすぎ）
  const ks = blobsIn(root, refs.filter((c) => !made.has(c)), [], true, rels);
  if (ks === null) return;
  keptAdd(id, ks);
  t.seeded_rels = watchRels();
  if (get(t, "seeded") === true) return;
  const rm = remoteName(root);
  const url = rm ? pyStripped(git(root, ["config", "--get", `remote.${rm}.url`]).out) : "";
  if (rm && url) t.remote = { name: rm, url };
  t.tips = [...new Set([...strsOf(get(t, "tips")), ...refs])].slice(-TIPS_MAX);
  t.seeded = true;
}
/** Under the repo's lock, seed it if not yet, and with `turn` trust the contents that came since the tips seen (unless `distrust`);
 *  then add the tips seen now. bg marks a background Bash / repo の鍵の下で、まだなら種をまき、turn なら見た先からの中身を信じ（distrust で
 *  なければ）、今の先を見た先に足す。bg は後ろの Bash の印 */
function touchRepo(root: string, how: { seedOnly?: boolean; turn?: boolean; distrust?: boolean; bg?: boolean }): boolean {
  const id = repoId(root);
  if (!id) return false;
  let bgNow = false;
  try {
    withLockAt(pyJoin(trustDir(), id), () => {
      const t = load(tipsPath(id));
      seeded(root, id, t);
      const bgT = typeof get(t, "bg_t") === "number" ? get(t, "bg_t") as number : 0;
      bgNow = now_() - bgT < BG_TTL;
      if (how.bg) t.bg_t = now_();
      if (!how.seedOnly) {
        const seen = strsOf(get(t, "tips"));
        const had = new Set(seen);
        if (how.turn && !how.distrust && !bgNow) {
          //   Remote branches too: a side branch the user fetched between the turns (2026-11-20 review, overstopping) /
          //   遠くの枝も: ターンの間に利用者が取ってきた横の枝（2026-11-20 の査読 止めすぎ）
          //   Not refs/stash, notes and the like: a weak content the user put away with git stash is not one that came (2026-11-20 review
          //   round 2, safety) / refs/stash や notes などは数えない: 利用者が git stash で片づけた弱い中身は来たものでない（2026-11-20 の 2 巡目の査読 安全）
          const fresh = refsOf(root, ["refs/heads", "refs/tags", "refs/remotes"]).filter((c) => !had.has(c));
          if (fresh.length) keptAdd(id, blobsIn(root, fresh, seen) ?? []);
        }
        //   The remote's main fetched by anyone (a tool too), when the remote says now that it is its tip: what came with it is trusted, so
        //   a later turn can fast-forward or rebase onto it after the remote moved on (2026-11-20 review, overstopping, heavy) /
        //   誰が（道具も）取ってきた遠くの main でも、遠くが今それを先端と言えば、一緒に来た中身を信じる。遠くが先へ進んだ後のターンでも
        //   それへ ff・rebase できるように（2026-11-20 の査読 止めすぎ 重）
        //   Only while the remote is the one recorded at the seed (name and URL): a tool that points main's remote at itself for a moment
        //   gets nothing trusted (2026-11-20 review round 2, safety) / 遠くが種まきのときに控えたもの（名前と URL）のままのときだけ。main の遠くを
        //   一時だけ自分に向ける道具の中身は信じない（2026-11-20 の 2 巡目の査読 安全）
        const rm = remoteName(root);
        const url = rm ? pyStripped(git(root, ["config", "--get", `remote.${rm}.url`]).out) : "";
        if (!isDict(get(t, "remote")) && rm && url) t.remote = { name: rm, url };
        //   The check against the recorded remote is remoteMainTip's (2026-12-06 review round 2): one place, so a mutation can tell it /
        //   控えた遠くとの照合は remoteMainTip がする（2026-12-06 の 2 巡目の査読）。1 か所にまとめ、変異で見分けられるようにする
        const rmRef = rm ? (pyStripped(git(root, ["rev-parse", "-q", "--verify", `refs/remotes/${rm}/main`]).out)
          || pyStripped(git(root, ["rev-parse", "-q", "--verify", `refs/remotes/${rm}/master`]).out)) : "";
        if (rmRef && !had.has(rmRef) && rmRef === remoteMainTip(root)) keptAdd(id, blobsIn(root, [rmRef], seen) ?? []);
        t.tips = [...new Set([...seen, ...refsOf(root)])].slice(-TIPS_MAX);
      }
      save(tipsPath(id), t);
    });
  } catch { /* falls on the stopping side: nothing new is trusted / 止める側に倒れる: 新しく信じない */ }
  return bgNow;
}
/** The files some session waits to put back / どれかのセッションが戻すのを待つ file */
function pendingAnywhere(): Set<string> {
  const out = new Set<string>();
  try {
    const base = pyJoin(stateDir(), "ledger-watch");
    for (const e of readdirSync(base)) {
      const pd = get(load(pyJoin(base, e, "state.json")), "pending");
      if (isDict(pd)) for (const k of Object.keys(pd)) out.add(k);
    }
  } catch { /* no sessions / セッションが無い */ }
  return out;
}
/** May a tool of some session still run? A snapshot younger than an hour and newer than its session's last Stop /
 *  どこかのセッションの道具がまだ走りうるか。1 時間より新しく、そのセッションの最後の Stop より新しい控え */
function toolMayRun(): boolean {
  try {
    const base = pyJoin(stateDir(), "ledger-watch");
    for (const e of readdirSync(base)) {
      if (e === "trust" || e.endsWith(".json")) continue;
      let names: string[] = [];
      try { names = readdirSync(pyJoin(base, e)); } catch { continue; }
      const snaps = names.filter((n) => /^snap-[A-Za-z0-9_-]+\.json$/u.test(n));
      if (!snaps.length) continue;
      const st = get(load(pyJoin(base, e, "state.json")), "stop_t");
      const stopT = typeof st === "number" ? st : 0;
      for (const n of snaps) {
        const fp = pyJoin(base, e, n);
        try { if (now_() - statSync(fp).mtimeMs / 1000 > SNAP_TTL) continue; } catch { continue; }
        const t = get(load(fp), "t");
        if (typeof t !== "number" || t > stopT) return true;
      }
    }
  } catch { /* no sessions / セッションが無い */ }
  return false;
}
/** The key of the file's content **as judged** (its sha256 was `judged`); null when the file is not that content any more /
 *  **判じた中身**（sha256 が judged）の鍵。file がもうその中身でなければ null */
function vetKeyOf(root: string, rel: string, path: string, judged: unknown): string | null {
  try {
    const buf = readFileSync(path);
    if (typeof judged !== "string" || createHash("sha256").update(buf).digest("hex") !== judged) return null;
    const r = spawnSync("git", ["-C", root, "hash-object", "--path=" + rel, "--stdin"], { input: buf, timeout: 5000, encoding: "utf-8" });
    const blob = (r.stdout ?? "").trim();
    return r.status === 0 && /^[0-9a-f]{40,64}$/u.test(blob) ? vetKey(root, rel, blob) : null;
  } catch { return null; }
}

function snapPath(d: Payload): string {
  const tid = (falsy(get(d, "tool_use_id")) ? "" : pyStr(get(d, "tool_use_id"))).replace(/[^A-Za-z0-9_-]/gu, "") || "none";
  return pyJoin(sessionDir(d), "snap-" + tid + ".json");
}

// ---- a Bash command that wrote the promise ledger: compare before and after with the promise core (2026-11-19, Exit Zero 3 C, owner-san's 1b) /
//      Bash が約束の台帳を書いたとき、約束の芯で前と後を比べる（2026-11-19、Exit Zero 3 の C、オーナーさんの 1b） ----
//   The promise gate no longer stops a Bash command that names the ledger before it runs (from the command it cannot tell a write from
//   a read). So before each Bash call the ledger's text is kept (an APFS clone, so cheap), and after it a change is given to the core as
//   a Write of the after text over the before text. No weakening passes (core_compared); a weakening without `allow PROMISE` is put back
//   and stops (promise_reverted). The prefix "snap-" lets the hourly clearing take copies whose after never came. **Not covered:** a
//   change made outside the tool window (no before text; it still waits to be put back as before)
//   約束の門は、台帳の名前を含む Bash を走る前には止めなくなった（字面からは書くのか読むのかが分からない）。そこで Bash の前ごとに
//   台帳の中身を控え（APFS の複製なので軽い）、後で変わっていれば、前の中身の上に後の中身を Write する形で芯に聞く。弱めていなければ
//   通し（core_compared）、`allow PROMISE` なしに弱めていれば前の中身に戻して止める（promise_reverted）。名前の「snap-」で、後の来なかった
//   控えは 1 時間ごとの片づけが消す。**届かない所:** 道具の窓の外の変化（前の中身が無いので、今までどおり戻すのを待つ）
const PROMISE_LEDGERS = new Set(Object.keys(WATCHED).filter((rel) => rel.endsWith("/promises.json")));
//   A ledger of the promise group, a system's too (the rest of the group are the gate's own files) / 約束の組の台帳（システムのものも）。組の残りは門の file
const isPromiseLedger = (rel: string): boolean => PROMISE_LEDGERS.has(rel) || SYSTEM_LEDGER.test(rel);
const CORE_MS = 4_000;   // under dispatch's 10 s cut with the 8 s lock wait counted / dispatch の 10 秒の打ち切りより内に（鍵待ちを数えて）

/** Keep the promise ledgers' text before a Bash call; { path: copy } / Bash の前に約束の台帳の中身を控える。{ 道: 写し } */
function keepBefore(d: Payload, info: Info): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  for (const [p, [grp, , rel]] of info) {
    if (grp !== "promise" || !isPromiseLedger(rel) || !pyIsfile(p)) continue;
    const c = snapPath(d).replace(/\.json$/u, `.before${i++}.json`);
    try {
      mkdirSync(sessionDir(d), { recursive: true });
      copyFileSync(p, c, fsConst.COPYFILE_FICLONE);
      out[p] = c;
    } catch { /* no copy: the change waits to be put back as before / 控えられなければ、今までどおり戻すのを待つ */ }
  }
  return out;
}

/** The promise core's verdict on before → after, or null when it cannot answer / 前 → 後への約束の芯の判定。答えられなければ null */
function comparePromise(d: Payload, root: string, rel: string, p: string, kept: string): Payload | null {
  const core = coreFor(root, "promise");
  if (core === null) return null;
  let tmp = "";
  try {
    let after = "";
    try { after = readFileSync(p, "utf-8"); } catch { /* removed: an empty after, which the core reads as unknown / 消えた: 空の後（芯は分からないと読む） */ }
    tmp = mkdtempSync(pyJoin(sessionDir(d), "cmp-"));
    const fp = pyJoin(tmp, rel);
    mkdirSync(pyDirname(fp), { recursive: true });
    copyFileSync(kept, fp);
    const r = spawnSync(process.execPath, [core], {
      input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: fp, content: after }, transcript_path: get(d, "transcript_path") || "" }),
      encoding: "utf-8", timeout: CORE_MS,
    });
    if (r.error || r.status !== 0) return null;
    const v = JSON.parse(r.stdout);
    return isDict(v) ? v : null;
  } catch {
    return null;
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}

/** json.load of a state file, or {} when it cannot be read or is not an object / 状態の file。読めない・object でなければ {} */
function load(p: string): Payload {
  try {
    const v = JSON.parse(UTF8.decode(readFileSync(p)));
    return isDict(v) ? v : {};
  } catch { return {}; }
}

/** Write a state file through a temporary file, as Python's json.dump wrote it (", " and ": "); errors in Python's words /
 *  状態の file を一時の file を通して書く（Python の json.dump と同じ区切り）。失敗は Python の文で */
function save(p: string, v: unknown): void {
  pyMakedirs(pyDirname(p));
  const tmp = p + "." + process.pid + ".tmp";
  try { writeFileSync(tmp, pyDumps(v)); } catch (e) { throw pyOSError(e, tmp); }
  try { renameSync(tmp, p); } catch (e) { throw pyOSError(e, tmp, p); }
}

const SLEEP = new Int32Array(new SharedArrayBuffer(4));
/** Is the holder of the lock folder gone? Gone when the folder is older than 15 s (dispatch kills a gate at 10 s, so no holder lives
 *  that long; a pid reused by another process, EPERM or an empty pid file then cannot pin the lock for the whole session), when its
 *  pid is not a positive integer (left by an earlier version; this one puts a folder that already holds the pid with rename), or when the pid
 *  no longer runs (ESRCH) /
 *  鍵の持ち主は居ないか。folder が 15 秒より古い（dispatch は門を 10 秒で打ち切るので、そこまで生きる持ち主は居ない。使い回された pid・EPERM・
 *  空の pid の file でも、セッションの間ずっと鍵が残ることはない）・pid が正の整数でない（前の版の残り。今の版は pid を入れた folder を rename で置くので、pid の無い鍵は作らない）・
 *  pid が走っていない（ESRCH）なら、居ない */
function lockGone(p: string): { gone: boolean; ino: number } | null {
  let st;
  try { st = statSync(p); } catch { return null; }
  const age = Date.now() - st.mtimeMs;
  if (age > 15_000) return { gone: true, ino: st.ino };
  let raw = "";
  try { raw = readFileSync(pyJoin(p, "pid"), "utf8"); } catch { /* not written yet / まだ書かれていない */ }
  const pid = /^[1-9][0-9]*$/.test(raw) ? Number(raw) : 0;
  if (!pid) return { gone: true, ino: st.ino };
  try { process.kill(pid, 0); } catch (e) { return { gone: (e as Code)?.code === "ESRCH", ino: st.ino }; }
  return { gone: false, ino: st.ino };
}

/** The session's lock while its state is read and written (after-tool calls run side by side must not lose a snapshot). Python held
 *  fcntl.flock on <session>/lock; node has no flock, so the lock is the folder <session>/lock.d, made with mkdir (atomic) and holding
 *  the holder's pid. A gone holder (lockGone) is taken over one caller at a time (under <lock.d>.steal), judging again before removing
 *  the folder. On the way out the folder is removed only while it is still this caller's. When the folder cannot be made, or the lock is not free after 8 s, the work
 *  goes on without it: dispatch kills a gate at 10 s and lets the call through, so waiting longer would only switch the gate off /
 *  セッションの状態を読み書きする間の鍵（並べた道具の後が同時に来ても、控えを失わない）。Python は <セッション>/lock に fcntl.flock を掛けた。
 *  node には flock が無いので、鍵は mkdir（不可分）で作る folder <セッション>/lock.d で、持ち主の pid を置く。持ち主の居ない鍵（lockGone）は
 *  1 体ずつ（<lock.d>.steal の下で）判じ直してから消して引き取る。出るときは、まだ自分の鍵であるときだけ消す。folder を作れないとき・8 秒たっても空かないときは鍵なしで進む
 *  （dispatch は門を 10 秒で打ち切って通すので、それより待つと門が外れるだけ） */
//   **4 s, not 8** (2026-12-05): with the remote's 2 s and the gate's own work, a wait of 8 s ran past the dispatcher's 10 s (see
//   REMOTE_MS). Not free in time, the body runs without the lock as before, and the session's lock_busy row counts it /
//   **8 秒でなく 4 秒**（2026-12-05）: 遠くの 2 秒と門の仕事を足すと、8 秒の待ちは受け口の 10 秒を越えた（REMOTE_MS を見る）。間に合わなければ
//   これまで通り鍵なしで本体を走らせ、セッションの lock_busy の行で数える
export const LOCK_WAIT_MS = 4_000;
let lockMissed = false;
function withLock<T>(d: Payload, body: () => T): T {
  lockMissed = false;
  try {
    return withLockAt(sessionDir(d), body);
  } finally {
    if (lockMissed) record(d, "note", "lock_busy", { waited_ms: LOCK_WAIT_MS });
  }
}
/** The lock of a folder (the session's, or the repo's trust below) / folder の鍵（セッションの、または下の repo の信じる中身の） */
function withLockAt<T>(dir: string, body: () => T): T {
  const p = pyJoin(dir, "lock.d");
  let held = false;
  let mine = -1;
  //   The folder is made aside with the pid already in it and put in place with rename, which fails while a lock is there: no lock is
  //   ever seen without its pid / folder は脇で pid を入れてから rename で置く（鍵が在れば rename は失敗する）。pid の無い鍵は見えない
  const fresh = p + ".new." + process.pid;
  try {
    mkdirSync(pyDirname(p), { recursive: true });
    rmSync(fresh, { recursive: true, force: true });
    mkdirSync(fresh);
    writeFileSync(pyJoin(fresh, "pid"), String(process.pid));
    const until = Date.now() + LOCK_WAIT_MS;
    for (;;) {
      try {
        renameSync(fresh, p);
        mine = statSync(p).ino;
        held = true;
        break;
      } catch (e) {
        const c = (e as Code)?.code;
        if (c !== "ENOTEMPTY" && c !== "EEXIST") break;
      }
      const g = lockGone(p);
      if (g === null) continue;
      if (g.gone) {
        //   Taking over is done by one caller at a time, under <lock.d>.steal: two callers that both judged the same folder gone must not
        //   both remove it (the second would remove the first's new lock). The holder of .steal judges again and removes the folder only
        //   if it is still the one judged gone. A .steal older than 2 s is left by a killed caller (taking over takes milliseconds) /
        //   引き取りは <lock.d>.steal の下で 1 体ずつ。同じ folder を居ないと判じた 2 体が両方消すと、2 体目が 1 体目の新しい鍵を消す。
        //   .steal を持った体が判じ直し、まだ居ないと判じた folder のときだけ消す。2 秒より古い .steal は殺された体の残り（引き取りは数 ms）
        const steal = p + ".steal";
        try {
          mkdirSync(steal);
        } catch (e) {
          if ((e as Code)?.code !== "EEXIST") break;
          try { if (Date.now() - statSync(steal).mtimeMs > 2000) rmSync(steal, { recursive: true, force: true }); } catch { /* gone / 消えた */ }
          Atomics.wait(SLEEP, 0, 0, 5);
          continue;
        }
        try {
          const again = lockGone(p);
          if (again && again.gone && again.ino === g.ino) rmSync(p, { recursive: true, force: true });
        } catch { /* the lock never stops the gate / 鍵のために止めない */ }
        try { rmSync(steal, { recursive: true, force: true }); } catch { /* the lock never stops the gate / 鍵のために止めない */ }
        continue;
      }
      if (Date.now() > until) break;
      Atomics.wait(SLEEP, 0, 0, 10);
    }
  } catch { held = false; }
  if (!held) lockMissed = true;
  if (!held) try { rmSync(fresh, { recursive: true, force: true }); } catch { /* the lock never stops the gate / 鍵のために止めない */ }
  try {
    return body();
  } finally {
    if (held) {
      try {
        if (statSync(p).ino === mine && readFileSync(pyJoin(p, "pid"), "utf8") === String(process.pid)) rmSync(p, { recursive: true, force: true });
      } catch { /* the lock never stops the gate / 鍵のために止めない */ }
    }
  }
}

function fingerprints(files: Iterable<string>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const p of files) out[p] = sha(p);
  return out;
}

/** The paths shown in the message (from the repo root; the card ledgers by name only) / 知らせに出す道の並び（repo の根からの道。カードの台帳は名前だけ） */
//   A file off the list that was taken off it (RETIRED) shows its path from the root, as a listed file does (it showed the absolute path
//   of the temp copy: /private/var/…/anchor-guard.py; #253 review, low 2), and so does one whose path from the root is on the list
//   (WATCHED, 2026-11-25). Any other file off the list keeps its absolute path
//   一覧に無い file でも一覧から外した file（RETIRED）と、根からの道が一覧（WATCHED）に在る file（2026-11-25）は、一覧の file と同じく
//   根からの道で出す（作業の写しの絶対の道 /private/var/…/anchor-guard.py が出ていた。#253 の査読の低 2）。ほかの一覧に無い file は絶対の道のまま
const shown = (p: string, info: Info): string => {
  if (info.has(p)) return info.get(p)![2];
  const [, root, rel] = offList(p);
  return root ? rel : p;
};
function show(files: string[], info: Info): string {
  return files.map((p) => "  - " + shown(p, info)).join("\n");
}

/** The gate group of a file. A file not on the list takes the group in its record (a recorded "cards" does not count), or the group of
 *  its path from the root on the list (WATCHED) or of a file taken off the list (RETIRED); with none, the card ledger's /
 *  file の門の組。一覧に無い file は、記録に残した組（記録の cards は採らない）か、根からの道が一覧（WATCHED）に在ればその組、
 *  一覧から外した file（RETIRED）の組。どれも無ければカードの台帳 */
function groupOf(p: string, info: Info, pend: unknown = null): string {
  if (info.has(p)) return info.get(p)![0];
  if (isDict(pend)) {
    const g = get(pend, "grp");
    if (Array.isArray(g) || isDict(g)) throw pyError("TypeError", `cannot use '${pyType(g)}' as a dict key (unhashable type: '${pyType(g)}')`);
    //   A recorded "cards" does not beat RETIRED: records written before a file was added there said "cards" (2026-11-05, #252) /
    //   記録の「cards」は RETIRED に負ける。RETIRED に足す前に書いた記録は「cards」だった（2026-11-05、#252）
    if (typeof g === "string" && g !== "cards" && Object.hasOwn(GATES, g)) return g;
  }
  return offList(p)[0];
}

/** A file not on the list: [group, root, rel]. A file taken off the list (RETIRED) keeps its old group and its place; any other is
 *  the card ledger's. Before 2026-11-05 the after-tool check wrote "cards" for every file off the list, so a mouth retired by a sync
 *  of the copy could not be released by any word (#252) / 一覧に無い file の [組, 根, 道]。一覧から外した file（RETIRED）は元の組と置き場、
 *  ほかはカードの台帳。11-05 までは道具の後の見張りが一覧に無い file をすべて「cards」と書き、写しの同期で消えた口がどの語でも外れなかった（#252） */
//   A file whose path from the root is on the list (WATCHED) keeps its group too: it falls off the list when its gate's core is no longer
//   found for the repo, as when a Bash call removes a copied ledger with its whole folder in a repo without the core (amate, 2026-11-25:
//   put in the card ledger's group, allow PROMISE did not release it and every Stop stopped again) /
//   根からの道が一覧（WATCHED）に在る file も組を保つ。門の芯がその repo に見つからなくなると一覧から落ちる（芯の無い repo で、写した台帳を
//   Bash が folder ごと消した形。amate、2026-11-25: カードの台帳の組に落ち、allow PROMISE でも外れず Stop のたびに止めた）
function offList(p: string): [string, string | null, string] {
  const root = repoRoot(p);
  const rel = root ? pyRelpath(p, root) : "";
  const g = root ? groupOfRel(rel) : undefined;
  if (root && g) return [g, root, rel];
  return root && Object.hasOwn(RETIRED, rel) ? [RETIRED[rel], root, rel] : ["cards", null, pyBasename(p)];
}

function wordsFor(files: string[], info: Info, pending: unknown = null): string {
  const ws: string[] = [];
  for (const p of files) {
    let w = GATES[groupOf(p, info, get(falsy(pending) ? {} : pending, p))][1];
    w = w || text("ledger-watch.no_word");
    if (!ws.includes(w)) ws.push(w);
  }
  return ws.join(" / ");
}

const nameOf = (p: string, info: Info): string => shown(p, info);

/** When the worktree the file was in is gone whole (no `.git` either), its root; when only the file is gone, null /
 *  file の在った作業木が丸ごと消えたなら、その根（`.git` も無い）。file だけ消えたなら null */
function goneRoot(p: string, roots: unknown): string | null {
  for (const r of pyIter(roots)) {
    if (p.startsWith(pyConcat(r, "/")) && !pyLexists(pyJoin(r as string, ".git"))) return r as string;
  }
  return null;
}

// ---- the body / 本体 ----

function main(d: Payload): void {
  const event = falsy(get(d, "hook_event_name")) ? "" : get(d, "hook_event_name");
  const stopActive = !falsy(get(d, "stop_hook_active"));

  const tool = falsy(get(d, "tool_name")) ? "" : get(d, "tool_name");
  const prePost = event === "PreToolUse" || event === "PostToolUse";
  if (prePost && (Array.isArray(tool) || isDict(tool))) throw pyError("TypeError", `cannot use '${pyType(tool)}' as a set element (unhashable type: '${pyType(tool)}')`);
  if (!["PreToolUse", "PostToolUse", "Stop", "UserPromptSubmit"].some((e) => pyEq(e, event)) || (prePost && READ_ONLY.has(tool as string))) {
    record(d, "skip", "not_applicable", { tool });
    return;
  }

  if (event === "PreToolUse") {
    const roots = rootsOf(d);
    const info = watchedFiles(roots);
    if (!info.size) {
      record(d, "skip", "not_watched", { tool });
      return;
    }
    //   The repo is seeded before any tool of this version runs in it; a background Bash is marked (touchRepo) /
    //   この版の道具が走る前に repo の種をまく。後ろの Bash には印を付ける（touchRepo）
    const bg = tool === "Bash" && (!falsy(get(get(d, "tool_input"), "run_in_background")) || BG_IN_CMD.test(pyStr(get(get(d, "tool_input"), "command") ?? "")));
    for (const r of new Set(pyIter([...info.values()].map(([, r0]) => r0)))) if (typeof r === "string") touchRepo(r, { seedOnly: !bg, bg });
    save(snapPath(d), { t: now_(), tool, files: fingerprints(info.keys()), heads: Object.fromEntries(roots.map((r) => [r, headOf(r)])),
      roots, ...(tool === "Bash" ? { kept: keepBefore(d, info) } : {}) });
    record(d, "note", "snapshot", { tool, files: info.size });
    return;
  }

  if (event === "UserPromptSubmit") {
    //   **At the head of the turn, take the fingerprints seen again,** so that rewrites between turns (the user's hand, git in a
    //   terminal) are not read at the next Stop as changes outside the gates. Files waiting to be put back stay /
    //   **ターンの頭で、見た指紋を取り直す。**ターンとターンの間の書き換え（利用者の手・端末の git）を、次の Stop で
    //   「門の外で変わった」と読まないため。戻すのを待つ file はそのまま残す
    const info = withLock(d, () => {
      const stp = pyJoin(sessionDir(d), "state.json");
      const st = load(stp);
      const roots = rootsOf(d, falsy(get(st, "roots")) ? [] : get(st, "roots"));
      const info = watchedFiles(roots);
      const seen0 = isDict(get(st, "seen")) ? get(st, "seen") as Payload : {};
      //   **Kept, then overwritten** for the files watched now (2026-12-06 review, safety: a tool broke the table, changed a file it then left
      //   unwatched, let the Stop re-entry end the turn, and put the table back the next turn; rebuilt from the watched files only, the
      //   head had dropped what that file was) / いま見張る file の分だけ**上書きし、ほかは残す**（2026-12-06 の査読、止め漏れ: 道具が表を壊し、
      //   見張りから外れた file を変え、Stop の再入でターンを終え、次のターンで表を戻した。いま見張る file だけで作り直すと、その file の前の形を落とした）
      const unwatched0: Payload = { ...seen0 };
      st.seen = { ...unwatched0, ...fingerprints(info.keys()) };
      st.seen_t = now_();
      st.heads = Object.fromEntries(roots.map((r) => [r, headOf(r)]));
      st.roots = roots;
      //   The commits that came between the turns are trusted, unless a tool may still run (touchRepo, toolMayRun) /
      //   ターンの間に来た commit を信じる。道具がまだ走りうるときは信じない（touchRepo・toolMayRun）
      const distrust = toolMayRun();
      let bgRun = false;
      for (const r of new Set(pyIter([...info.values()].map(([, r0]) => r0)))) if (typeof r === "string" && touchRepo(r, { turn: true, distrust })) bgRun = true;
      //   What is seen at the turn's head is taken as it is (the user's hand between turns), so it is kept as let through, **for this
      //   session only** (shared, another session's turn head would keep a weaker content a tool left waiting to be put back); not when a
      //   tool may still run / ターンの頭で見た中身はそのまま受け入れる（ターンの間の利用者の手）ので、通した中身として控える。**このセッションだけ**
      //   （分け合うと、道具が残して戻すのを待つ弱い中身を、ほかのセッションのターンの頭が控えてしまう）。道具がまだ走りうるときは控えない
      const keys: string[] = [];
      //   Not a file waiting to be put back: its content is the weaker one a tool left (2026-11-20 review) /
      //   戻すのを待つ file は除く。その中身は道具が残した弱いもの（2026-11-20 の査読）
      const waiting = isDict(get(st, "pending")) ? get(st, "pending") as Payload : {};
      //   Only a file that changed between the turns (the user's hand), not one seen for the first time: a worktree a tool made shows the
      //   content the tool wrote (2026-11-20 review, safety). Kept for the session, across its turns /
      //   ターンの間に変わった file だけ（利用者の手）。初めて見た file は入れない: 道具が作った作業木には道具が書いた中身がある
      //   （2026-11-20 の査読 安全）。セッションの間、ターンをまたいで持ち越す
      //   The session's first turn (nothing seen before): a file that differs from HEAD is the user's hand from before the session, unless
      //   some session waits to put it back (2026-11-20 review round 2, overstopping, heavy) / セッションの最初のターン（前に見たものが無い）:
      //   HEAD と違う file は、セッションの前の利用者の手。どれかのセッションが戻すのを待つものは除く（2026-11-20 の 2 巡目の査読 止めすぎ 重）
      const first = !Object.keys(seen0).length;
      const waitedAnywhere = first ? pendingAnywhere() : new Set<string>();
      for (const [q, [, r, rel]] of info) {
        if (typeof r !== "string" || Object.hasOwn(waiting, q)) continue;
        if (first ? waitedAnywhere.has(q) || sameAsHead(r, rel, q) : !Object.hasOwn(seen0, q) || pyEq(get(seen0, q), get(st.seen, q))) continue;
        const k = vetKeyOf(r, rel, q, get(isDict(get(st, "seen")) ? get(st, "seen") : {}, q));
        if (k) keys.push(k);
      }
      st.head_kept = [...new Set([...strsOf(get(st, "head_kept")), ...(distrust || bgRun ? [] : keys)])].slice(-TRUST_MAX);
      save(stp, st);
      return info;
    });
    record(d, "note", "snapshot", { files: info.size });
    return;
  }

  const saidOnce: string[] = [];
  //   This session's contents seen at its turn's head (read with the state, below) / このセッションのターンの頭で見た中身（下で状態と一緒に読む）
  let headKept: string[] = [];
  const readHeadKept = (st: Payload): void => {
    const v = get(st, "head_kept");
    headKept = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  };
  /** The user's own words in this turn (read only when a file changed; the transcript is large) /
   *  今のターンの利用者自身の発言（変わった file があるときだけ読む。会話の記録は大きい） */
  const said = (): string => {
    if (!saidOnce.length) saidOnce.push(lastUserText(falsy(get(d, "transcript_path")) ? "" : get(d, "transcript_path")));
    return saidOnce[0];
  };
  const standingOnce: (string | null)[] = [];
  const standingDay = (): string | null => {
    if (!standingOnce.length) standingOnce.push(standingUntil(get(d, "transcript_path"), Date.now()));
    return standingOnce[0];
  };

  /** The reason a changed file passes ("gate_passed", "user_allowed", "git_moved", "git_union", "git_remote_main"), or null /
   *  変わった file を通す理由（"gate_passed"・"user_allowed"・"git_moved"・"git_union"・"git_remote_main"）。無ければ null */
  const judge = (p: string, grp: string, root: string | null, rel: string, since: number, session: unknown, heads0: unknown, heads: unknown,
    tool: unknown = null, until: number | null = null): string | null => {
    if (gatePassed(grp, rel, since, session, tool, until)) return "gate_passed";
    if (allowed(grp, said())) return "user_allowed";
    if (rel === PUBLISH_REL && root && publishTightened(root, p)) return "publish_tightened";
    //   The standing allow (2026-11-22) holds only inside a tool's window, where the user is told: a ledger is left to the core's comparison
    //   below (it names the weakened promises), a gate file is judged here. A change seen outside a window (the Stop) is not let through by it
    //   (re-review: it passed silently there) /
    //   期限つきの許し（2026-11-22）は道具の窓の中だけ（利用者に知らせが出る所）。台帳は下の芯の比べに任せる（弱めた約束の名が分かる）。門の
    //   file はここで判じる。窓の外（Stop）で見えた変化は通さない（再査読: そこでは知らせなしに通っていた）
    if (grp === "promise" && tool !== null && !isPromiseLedger(rel) && standingDay() !== null) return "user_allowed_standing";
    //   Outside the tool window, a copy at the tip of its main is named so first (the same trust as the remote's main below) /
    //   道具の窓の外で main の先端に立つ写しは、先にそう名づける（下の遠くの main と同じ信じ方）
    if (tool === null && root && sameAsRemoteMain(root, rel, p)) return "git_remote_main";
    //   A HEAD move or a union passes by the contents trusted in the repo, with this session's turn head's (see touchRepo) /
    //   HEAD の動きと寄せ集めは、repo で信じる中身（このセッションのターンの頭のものも）で通す（touchRepo を見る）
    const kept = root ? new Set([...vettedSet(root), ...headKept]) : new Set<string>();
    if (root && !falsy(get(heads, root)) && !pyEq(get(heads, root), get(heads0, root)) && sameAsHead(root, rel, p)
        && fromBefore(root, rel, kept)) return "git_moved";
    if (root && UNION_FILES.includes(rel) && !falsy(get(heads, root)) && !pyEq(get(heads0, root), get(heads, root)) && sameAsHead(root, rel, p)
        && unionOfSides(root, rel, get(heads0, root), get(heads, root), kept)) return "git_union";
    return null;
  };

  /** Write the passed files, by reason (**the rule written as letters**: the contract test matches them with the table's points) /
   *  通した file を、理由ごとに台帳に書く（**rule は字面で書く**。契約試験が表の地点と突き合わせる） */
  /** The weakened promises in the core's answer: a list, [] when it only added, null when it could not compare (a ledger gone or not JSON) /
   *  芯の答えの、弱めた約束。並びが在ればそれ、足しただけなら []、比べられなかった（台帳が無い・JSON でない）なら null */
  const weakIn = (v: Payload): string[] | null => Array.isArray(v.promises) ? v.promises.map(String) : v.rule === "promise_add" ? [] : null;
  const noteOk = (ok: [string, string][], info: Info, extra: Payload, weak: Map<string, string[]> = new Map()): void => {
    for (const [p, why] of ok) {
      const x = { ...extra, file: nameOf(p, info) };
      //   A Bash command's row carries the weakened promises too ([]: compared, none weakened; no field: not compared) /
      //   Bash の行にも弱めた約束の番号を載せる（[] は比べて弱めた物が無い、欄が無いのは比べていない）
      const ids = weak.has(p) ? { promises: weak.get(p) } : {};
      if (why === "gate_passed") record(d, "pass", "gate_passed", { ...x, ...ids });
      else if (why === "user_allowed") record(d, "pass", "user_allowed", { ...x, ...ids });
      //   The standing allow is told apart by `standing` (its last day) and the weakened promises (Fable's review, 2026-11-22) /
      //   期限つきの許しは `standing`（最後の日）と弱めた約束で見分ける（Fable の査読、2026-11-22）
      else if (why === "user_allowed_standing") record(d, "pass", "user_allowed", { ...x, standing: standingDay(), ...ids });
      else if (why === "git_moved") record(d, "pass", "git_moved", x);
      else if (why === "git_union") record(d, "pass", "git_union", x);
      else if (why === "git_remote_main") record(d, "pass", "git_remote_main", x);
      else if (why === "worktree_gone") record(d, "pass", "worktree_gone", x);
      else if (why === "core_compared") record(d, "pass", "core_compared", { ...x, ...ids });
      else if (why === "publish_tightened") record(d, "pass", "publish_tightened", x);
      else record(d, "pass", "restored", x);
    }
  };

  if (event === "PostToolUse") {
    const sp = snapPath(d);
    const snap = load(sp);
    try { unlinkSync(sp); } catch { /* none to remove / 消すものが無い */ }
    if (falsy(get(snap, "files")) && !watchedFiles(rootsOf(d)).size) {
      record(d, "skip", "not_watched", { tool });
      return;
    }
    //   The tips this tool may have made are seen, never trusted (touchRepo), with or without a snapshot /
    //   この道具が作ったかもしれない先は、見た先にするだけで信じない（touchRepo）。控えが無くても
    const markSeen = (rs: unknown): void => { for (const r of new Set(pyIter(rs))) if (typeof r === "string") touchRepo(r, {}); };
    if (falsy(get(snap, "files"))) {
      markSeen([...watchedFiles(rootsOf(d)).values()].map(([, r0]) => r0));
      record(d, "idle", "no_snapshot", { tool });
      return;
    }
    const roots = falsy(get(snap, "roots")) ? [] : get(snap, "roots") as string[];
    const info = watchedFiles(roots);
    const before = snap.files as Record<string, unknown>;
    if (!isDict(before)) throw pyError("AttributeError", `'${pyType(before)}' object has no attribute 'items'`);
    const now = fingerprints(Object.keys(before));
    const heads: Record<string, string | null> = Object.fromEntries(pyIter(roots).map((r) => [r, headOf(r as string)]));
    const ok: [string, string][] = [], bad: string[] = [], reverted: [string, string[]][] = [];
    const weakened = new Map<string, string[]>();
    //   Roots where the same call also changed a file of the promise gate (its core): the core is not trusted there (review, 2026-11-19) /
    //   同じ呼び出しが約束の門の file（芯）も変えた根: そこでは芯を信じない（査読、2026-11-19）
    const coreMoved = new Set([...info].filter(([q, [g, , r]]) => g === "promise" && !isPromiseLedger(r) && Object.hasOwn(before, q)
      && !pyEq(get(now, q), get(before, q))).map(([, [, r0]]) => r0));
    let pending: Payload = {};
    const toVet: string[] = [];
    withLock(d, () => {
      const stp = pyJoin(sessionDir(d), "state.json");
      const st = load(stp);
      readHeadKept(st);
      pending = (falsy(get(st, "pending")) ? {} : get(st, "pending")) as Payload;
      const seen0 = (falsy(get(st, "seen")) ? {} : get(st, "seen")) as Payload;
      for (const [p, h0] of Object.entries(before)) {
        const h1 = get(now, p);
        const s0: unknown = get(seen0, p);
        if (!Object.hasOwn(pending, p) && Object.hasOwn(seen0, p) && !pyEq(s0, h0) && !(h1 === null && goneRoot(p, roots))) {
          //   Changed outside the tool window after the last look and before the tool (a command left running in the background…). If the
          //   tool put back what was last seen, it passes. Otherwise it is judged as a change outside the Stop window is, without limiting
          //   the session, and if nothing passes it, it waits to be put back to what was last seen (without this, changing it outside the
          //   window and putting it back after the tool passed; 10-27). The gate rows of the current tool call (later than 2 s before the
          //   snapshot) do not count (the row of an Edit that passes its gate passed the change outside the window before it). Limit: a
          //   rewrite another body passed through a gate within 2 s falls on the stopping side
          //   前に見た後・道具の前に、道具の窓の外で変わっていた（後ろで走らせた命令など）。道具が前に見た中身へ戻したなら通す。
          //   それ以外は Stop の窓の外と同じく session を限らずに判定し、外れなければ前に見た中身へ戻すのを待つ
          //   （見ないと、窓の外で変えて道具の後に戻すと通った。10-27）。今の道具の呼び出しの門の記録（控えの 2 秒前より後）は数えない
          //   （門を通る Edit の記録で、その前の窓の外の変化まで通していた）。限界: ほかの体が 2 秒以内に門を通した書き換えは止める側に倒れる
          if (pyEq(h1, s0)) {
            ok.push([p, "restored"]);
            continue;
          }
          const [grp, root, rel] = info.get(p) ?? offList(p);
          const w0 = judge(p, grp, root, rel, pyFloat0(get(st, "seen_t")), null, falsy(get(st, "heads")) ? {} : get(st, "heads"),
            falsy(get(snap, "heads")) ? {} : get(snap, "heads"), null, pyFloat0(get(snap, "t")) - 2 * SLACK);
          //   git_remote_main reads the file as it is now (after the tool), not the content the window left (h0): that content must be the
          //   tip's too, or a change outside the window is let in by the tool setting the file to main's (2026-11-19, amate's review #5) /
          //   git_remote_main は今の（道具の後の）file を読み、窓の外が残した中身（h0）を見ない。h0 も先端の中身でなければ通さない
          //   （でないと、窓の外の変化を、道具が file を main の中身にすることで通した。2026-11-19、amate の査読 #5）
          //   git_moved and git_union read the file now the same way (both ask sameAsHead), so they get the same test (the 2026-11-19
          //   review, medium 4: HEAD moved outside the window to a commit fetched before, the file set to x, the tool put HEAD's back,
          //   and the wait was for x) / git_moved・git_union も今の file を読む（どちらも sameAsHead）ので同じに確かめる（2026-11-19 の
          //   査読 中4: 窓の外で HEAD を前から在った commit へ動かし file を x にし、道具が HEAD の中身に戻すと、x へ戻すのを待っていた）
          //   Limit (stops too much): h0 is compared with HEAD after the tool, so a right HEAD move outside the window followed by a tool
          //   that moves HEAD again and changes the file (a checkout of another branch) stops, waiting for the content of the last look /
          //   限界（止めすぎ）: h0 を道具の後の HEAD と比べるので、窓の外の正しい HEAD の動きの後に、道具がさらに HEAD を動かして file を
          //   変える（別の枝の checkout）と止め、前に見た中身へ戻すのを待つ
          if (!w0 || (GIT_REASONS.has(w0) && !(typeof root === "string" && pyEq(h0, headBlobSha(root, rel as string))))) {
            bad.push(p);
            pending[p] = { before: s0, tool: "(outside)", t: now_(), grp };
            continue;
          }
        }
        if (Object.hasOwn(pending, p) && pyEq(h1, get(pending[p], "before"))) {
          delete pending[p];
          ok.push([p, "restored"]);
          continue;
        }
        if (pyEq(h1, h0)) continue;
        if (h1 === null && goneRoot(p, roots)) {
          delete pending[p];
          ok.push([p, "worktree_gone"]);
          continue;
        }
        const [grp, root, rel] = info.get(p) ?? offList(p);
        let why = judge(p, grp, root, rel, pyFloat0(get(snap, "t")), get(d, "session_id"), falsy(get(snap, "heads")) ? {} : get(snap, "heads"),
          heads, tool);
        const kept = isDict(get(snap, "kept")) ? get(get(snap, "kept"), p) : null;
        if (!why && typeof kept === "string" && root) {
          //   A Bash command wrote the promise ledger: the core compares before and after (C, 1b) / Bash が約束の台帳を書いた: 芯が前と後を比べる
          const v: Payload | null = coreMoved.has(root as string) ? { decision: "deny", promises: [] }
            : comparePromise(d, root as string, rel, p, kept);
          if (v && v.decision === "pass") {
            why = v.rule !== "allow_promise" ? "core_compared" : typeof v.standing === "string" ? "user_allowed_standing" : "user_allowed";
            const ids = weakIn(v);
            if (ids) weakened.set(p, ids);
          }
          else if (v && v.decision === "deny") {
            //   A ledger replaced by a link is put back as a file (copying through the link would overwrite its target) /
            //   link に替えられた台帳は file として戻す（link をたどって写すと、先の file を上書きする）
            try { if (lstatSync(p).isSymbolicLink()) unlinkSync(p); } catch { /* gone / 無い */ }
            mkdirSync(pyDirname(p), { recursive: true });
            copyFileSync(kept, p);
            //   What is seen now is the content put back (else the next Stop reads the putting back as a change outside the window) /
            //   今見た中身は戻した中身（でないと次の Stop が、戻したことを窓の外の変化と読む）
            (now as Record<string, unknown>)[p] = sha(p);
            reverted.push([p, Array.isArray(v.promises) ? v.promises.map(String) : []]);
            continue;
          }
        }
        if (why) {
          delete pending[p];
          ok.push([p, why]);
          const k = typeof root === "string" && VET_REASONS.has(why) ? vetKeyOf(root, rel, p, get(now, p)) : null;
          if (k) toVet.push(k);
        } else {
          bad.push(p);
          if (!Object.hasOwn(pending, p)) pending[p] = { before: h0, tool, t: now_(), grp };
        }
      }
      const seen = (falsy(get(st, "seen")) ? {} : get(st, "seen")) as Payload;
      for (const [k, v] of Object.entries(now)) seen[k] = v;
      const gone = new Set(ok.filter(([, why]) => why === "worktree_gone").map(([p]) => goneRoot(p, roots)));
      for (const q of Object.keys(seen).filter((q) => [...gone].some((r) => q.startsWith(pyConcat(r, "/"))))) delete seen[q];
      st.pending = pending;
      st.seen = seen;
      st.seen_t = now_();
      st.heads = { ...(falsy(get(st, "heads")) ? {} : get(st, "heads") as Payload), ...heads };
      st.roots = [...new Set([...pyIter(roots), ...pyIter(falsy(get(st, "roots")) ? [] : get(st, "roots"))])].filter((r) => !gone.has(r as string)).slice(0, MAX_ROOTS);
      save(stp, st);
      vetAdd(toVet);
    });
    markSeen(roots);
    //   **Which promises an allowed Bash command weakened** (2026-12-31, the owner): the gate row and the user's word pass the file before the
    //   comparison, so the row said only the file. Compared here for the record alone: the verdict above stands whatever the core answers /
    //   **許しで通した Bash がどの約束を弱めたか**（2026-12-31、オーナー）。門の行と利用者の語は比べる前に file を通すので、行には file の名しか
    //   残らなかった。ここでは記録のためだけに比べる。芯が何と答えても、上の判定は変えない
    for (const [p, why] of ok) {
      const c = isDict(get(snap, "kept")) ? get(get(snap, "kept"), p) : null;
      const [, root, rel] = info.get(p) ?? offList(p);
      if ((why !== "gate_passed" && why !== "user_allowed") || typeof c !== "string" || !root || weakened.has(p) || coreMoved.has(root as string)) continue;
      const v = comparePromise(d, root as string, rel as string, p, c);
      if (!v) break;   // the core does not answer: not asked again, the gate has 10 s / 芯が答えない: 残りは聞かない（門は 10 秒で切られる）
      const ids = weakIn(v);
      if (ids) weakened.set(p, ids);
    }
    for (const c of Object.values(isDict(get(snap, "kept")) ? get(snap, "kept") as Payload : {})) {
      try { unlinkSync(c as string); } catch { /* already gone / もう無い */ }
    }
    noteOk(ok, info, { tool }, weakened);
    if (!bad.length && !ok.length && !reverted.length) {
      record(d, "pass", "unchanged", { tool, files: Object.keys(before).length });
      return;
    }
    //   **Tell the user what the standing allow let through** (Fable's review, 2026-11-22: else nobody looks at 14 days of it) /
    //   **期限つきの許しで通したものを利用者に知らせる**（Fable の査読、2026-11-22。でないと 14 日分を誰も見ない）
    const byStanding = ok.filter(([, why]) => why === "user_allowed_standing").map(([p]) => p);
    const tell = byStanding.length ? { systemMessage: text("ledger-watch.standing_pass", { until: standingDay() ?? "-", files: show(byStanding, info),
      promises: byStanding.flatMap((p) => weakened.get(p) ?? []).join("、") || "-" }) } : {};
    const changed = bad.length ? text("ledger-watch.changed", { files: show(bad, info), words: wordsFor(bad, info, pending) }) : "";
    if (reverted.length) {
      //   One row and one reply: the files changed without a gate in the same call ride on it (they still wait in pending for the Stop) /
      //   行も返答も 1 つ: 同じ呼び出しで門を通らずに変わった file はそこに載せる（Stop で見るために pending には残る）
      const weak = reverted.flatMap(([, w]) => w);
      record(d, "deny", "promise_reverted", { tool, files: reverted.map(([p]) => nameOf(p, info)), promises: weak,
        ...(bad.length ? { also_changed: bad.map((p) => nameOf(p, info)) } : {}) });
      process.stdout.write(pyDumps({ decision: "block", reason: [text("ledger-watch.promise_reverted", { files: show(reverted.map(([p]) => p), info),
        promises: weak.join("、") || "-" }), changed].filter(Boolean).join("\n\n"), ...tell }) + "\n");
      return;
    }
    if (!bad.length) {
      if (byStanding.length) process.stdout.write(pyDumps(tell) + "\n");
      return;
    }
    record(d, "deny", "unwatched_change", { tool, files: bad.map((p) => nameOf(p, info)) });
    process.stdout.write(pyDumps({ decision: "block", reason: changed, ...tell }) + "\n");
    return;
  }

  // ---- Stop: files not put back, and files changed outside the tool window / 戻っていない file と、道具の窓の外で変わった file ----
  const ok: [string, string][] = [], bad: string[] = [];
  let info: Info = new Map(), now: Record<string, string | null> = {}, pending: Payload = {};
  withLock(d, () => {
    const stp = pyJoin(sessionDir(d), "state.json");
    const st = load(stp);
    readHeadKept(st);
    const roots = rootsOf(d, falsy(get(st, "roots")) ? [] : get(st, "roots"));
    info = watchedFiles(roots);
    now = fingerprints(info.keys());
    const heads: Record<string, string | null> = Object.fromEntries(roots.map((r) => [r, headOf(r)]));
    pending = (falsy(get(st, "pending")) ? {} : get(st, "pending")) as Payload;
    const seen = (falsy(get(st, "seen")) ? {} : get(st, "seen")) as Payload;
    /** The root and rel of a waiting file: the watch list's, or a watched path of the repo it is in (a file gone with the sync is not
     *  on the list); the card ledgers (no root) are not looked at / 待つ file の根と rel。一覧のもの、無ければ在る repo の見張りの道（揃えて消えた
     *  file は一覧に無い）。カードの台帳（根が無い）は見ない */
    const sameMainOf = (p: string): boolean => {
      const x = info.get(p);
      const root = x ? x[1] : repoRoot(p);
      const rel = x ? x[2] : root ? pyRelpath(p, root) : "";
      return !!root && (!!x || groupOfRel(rel) !== undefined) && sameAsRemoteMain(root, rel, p);
    };
    for (const p of Object.keys(pending)) {
      if (!Object.hasOwn(now, p) && sha(p) === null && goneRoot(p, falsy(get(st, "roots")) ? [] : get(st, "roots"))) {
        //   A file gone with its whole worktree has nothing to put back (its content is in the commits) /
        //   作業木ごと消えた file は、戻すものが無い（中身は commit に在る）
        delete pending[p];
        ok.push([p, "worktree_gone"]);
      } else if (pyEq(Object.hasOwn(now, p) ? now[p] : sha(p), get(pending[p], "before"))) {
        delete pending[p];
        ok.push([p, "restored"]);
      } else if (allowed(groupOf(p, info, pending[p]), said())) {
        delete pending[p];
        ok.push([p, "user_allowed"]);
      } else if (["(stop)", "(outside)"].includes(get(pending[p], "tool") as string) && sameMainOf(p)) {
        //   **Only a file that waits for a change outside the tool window** (one changed inside a tool waits to be put back or allowed;
        //   2026-11-19 review: a `git checkout origin/main -- <gate>` inside a tool was let go at the next Stop), when the copy now stands
        //   at the tip of its main / **道具の窓の外の変化で待つ file だけ**（道具の中で変えた file は戻すか許しを待つ。2026-11-19 の査読:
        //   道具の中の `git checkout origin/main -- <門>` が次の Stop で外れた）。写しがいま main の先端に立っていれば外す
        delete pending[p];
        ok.push([p, "git_remote_main"]);
      } else {
        bad.push(p);
      }
    }
    const done = new Set(ok.map(([p]) => p));
    for (const [p, h1] of Object.entries(now)) {
      //   Files released in this Stop are not looked at (seen is the content after the last Stop: a file put back outside the window
      //   was stopped again as a change in the putting-back direction; 10-27) / この Stop で外した file は見ない（seen は前の Stop の後の中身。
      //   窓の外で戻した file を、戻した向きの変化として止め直していた。10-27）
      if (Object.hasOwn(pending, p) || done.has(p) || !Object.hasOwn(seen, p) || pyEq(seen[p], h1)) continue;
      const [grp, root, rel] = info.get(p)!;
      //   A change outside the tool window may be a rewrite another session passed through its gate, so the gate rows are searched
      //   without limiting the session / 道具の窓の外の変化は、ほかのセッションが門を通した書き換えもありうるので、session を限らずに門の記録を探す
      const why = judge(p, grp, root, rel, pyFloat0(get(st, "seen_t")), null, falsy(get(st, "heads")) ? {} : get(st, "heads"), heads);
      if (why) {
        ok.push([p, why]);
      } else {
        bad.push(p);
        pending[p] = { before: seen[p], tool: "(stop)", t: now_(), grp };
      }
    }
    for (const [k, v] of Object.entries(now)) seen[k] = v;
    st.pending = pending;
    st.seen = seen;
    st.seen_t = now_();
    st.heads = heads;
    st.stop_t = now_();
    for (const r of new Set([...info.values()].map(([, r0]) => r0))) if (typeof r === "string") touchRepo(r, {});
    st.roots = roots;
    save(stp, st);
    //   Clear the snapshots whose after never came (a gate before stopped the call) / 後が来なかった控え（前の門が止めた呼び出し）を片づける
    try {
      const dir = opendirSync(sessionDir(d));
      try {
        for (let e = dir.readSync(); e !== null; e = dir.readSync()) {
          const fp = pyJoin(sessionDir(d), e.name);
          if (e.name.startsWith("snap-") && now_() - statSync(fp).mtimeMs / 1000 > SNAP_TTL) unlinkSync(fp);
        }
      } finally { dir.closeSync(); }
    } catch { /* an OSError ends the clearing, as in Python / Python と同じく OSError で片づけをやめる */ }
  });
  noteOk(ok, info, {});
  if (!bad.length && !ok.length) {
    record(d, "pass", "unchanged", { files: Object.keys(now).length });
    return;
  }
  if (!bad.length) return;
  if (stopActive) {
    //   **No stop on re-entry** (stopping would never end). Files waiting to be put back are looked at again on the next Stop /
    //   **再入では止めない**（止めると終われなくなる）。戻すのを待つ file は次の Stop でまた見る
    record(d, "note", "stop_reentry", { files: bad.map((p) => nameOf(p, info)) });
    return;
  }
  record(d, "deny", "stop_unresolved", { files: bad.map((p) => nameOf(p, info)) });
  process.stdout.write(pyDumps({ decision: "block", reason: text("ledger-watch.stop", { files: show(bad, info), words: wordsFor(bad, info, pending) }) }) + "\n");
}

export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
