// The reading side of the ledger, folded into one place (2026-09-25, external review S1 = TODO B③; P4 stage 3-4, 2026-11-12:
// evals/ledger_read.py rewritten in TS).
// 台帳を読む側を 1 か所に畳む（2026-09-25。外部レビュー S1 ＝ TODO の B③。P4 段3-4、2026-11-12: evals/ledger_read.py を TS に書き直した）。
//
//   The writing side was bound (every gate declares its decision names, and the names it writes are in the declaration); the reading
//   side was not. Before folding (measured 2026-09-25): guard_inventory gathered the spellings with a regex and said "1 kind in the code /
//   33 in the ledger"; deny_series squashed every new-form row into `deny`; only latency had been fixed (through ledger_names).
//   The ledgers were also resolved in two ways: peer-review held 586,440 rows and ratchet 1, and 4 readers looked only at ratchet. With
//   MAYNAE_STATE_DIR unset, deny_series went from 586,492 rows to 1 and latency from rc=1 to rc=0: reading less looked healthy (I-23).
//   書く側は縛られていた（全フックが決定名を宣言する・実装が出す名前が宣言に在る）が、読む側は縛られていなかった。畳む前の実測（2026-09-25）:
//   guard_inventory は綴りを正規表現で掻き集め「コードに在る 1 種 / 台帳に 33 種」、deny_series はいまの形が全部 deny に潰れ、latency だけが
//   直っていた（ledger_names に繋ぐ）。台帳の解き方も割れていた: peer-review 586,440 行 対 ratchet 1 行で、ratchet だけを見る器が 4 本。
//   MAYNAE_STATE_DIR を外すと deny_series は 586,492 → 1 行、latency は rc=1 → rc=0（読む量が減ると健全に見える。族 I-23）。
//
//   What this holds / この器が持つもの:
//     ① the rule name, old form deny_* and new form deny + rule  → oldName()  / 規則名の取り方
//     ② the old names, through ledger_names                       → oldName()  / 旧い名前の正規化
//     ③ the `block` row of the entry (it carries `by`)            → isAggregate() / dispatch の集約行
//     ④ no double count: the gate's row counts, the block row not → isStopped() / 二重を畳む
//     ★ the ledgers: both defaults (and MAYNAE_STATE_DIR if set)   → ledgers()   / 台帳の解き方
//
//   Usage / 使い方: node evals/ledger_read.mts [--ledger=PATH ...]
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { oldName as namesOldName, pointOf } from "./ledger_names.mts";
import type { Entry } from "./ledger_names.mts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const HOOKS = join(HERE, "..", "hooks");
type Row = Record<string, unknown>;

//   **Both default ledgers are read** (2026-09-25). 4 readers looked at one of them only, and on a machine without the variable read 1 row.
//   Only the ones that exist are returned: a missing path would mix "0 rows" with "no file".
//   既定の台帳は 2 つとも見る（2026-09-25）。一方だけを見る器が 4 本在り、環境変数が無い機械では 1 行しか読まなかった。
//   在る物だけを返す。無い道を返すと、読む側が「0 行」と「file が無い」を混ぜる。
export const DEFAULTS = ["~/.local/state/ratchet/guard.jsonl", "~/.local/state/peer-review/guard.jsonl"];

//   **The old-form prefix** (2026-09-25): rows that held the whole name in decision (deny_truncated_claim and so on, 33 kinds, 1,032 rows).
//   It is a constant so a mutation can aim at it (codereview): loosening it to "d" lets dispatch_block (894 rows) count as stopped, and
//   "the old aggregate row is not counted" turns red. Written inside the expression, it would share the line with another target.
//   旧い形の接頭（2026-09-25）。decision に名前ごと入っていた頃の綴り（33 種 1,032 行）。定数で持つのは的を張るため（指摘は codereview）:
//   "d" まで緩めると dispatch_block（894 行）が「止めた」に入り、「旧い形の集約行は数えない」が赤で出る。式の中に直に書くと同じ行の別の的と食い合う。
export const OLD_PREFIX = "deny_";

const expand = (p: string): string => (p === "~" || p.startsWith("~/") ? homedir() + p.slice(1) : p);

/** Every ledger to read: no duplicates, only those that exist (Python: 台帳).
 *  Order: --ledger=PATH (as given) → MAYNAE_STATE_DIR → the two defaults. The defaults are kept even with MAYNAE_STATE_DIR set:
 *  dropping them makes only the machines with the variable count less (the defect found that day).
 *  読む台帳の道を全部返す。重複は除き、在る物だけ。優先: --ledger=PATH（並べた順）→ MAYNAE_STATE_DIR → 既定の 2 つ。
 *  MAYNAE_STATE_DIR が在っても既定の 2 つを落とさない（落とすと、環境変数を立てた機械だけ数が減る。それがこの回に見つけた欠陥） */
export function ledgers(argv: string[] = [], defaults: string[] = DEFAULTS): string[] {
  const out: string[] = [];
  for (const a of argv) if (a.startsWith("--ledger=")) out.push(a.slice("--ledger=".length));
  if (!out.length) {
    const sd = process.env.MAYNAE_STATE_DIR;
    if (sd) out.push(join(sd, "guard.jsonl"));
    out.push(...defaults.map(expand));
  }
  const keep: string[] = [];
  for (const p of out) {
    const x = expand(p);
    if (!existsSync(x)) continue;
    const r = realpathSync(x);
    if (!keep.includes(r)) keep.push(r);
  }
  return keep;
}

/** The ledger's rows and the number of broken lines (counted and dropped, not silently) (Python: 読む).
 *  An empty list means "no ledger at all", since ledgers() returns only those that exist.
 *  台帳の行と壊れた数を返す（壊れた行は数えて捨てる。黙って落とさない）。ledgers() が在る物だけを返すので、空の list は「台帳が 1 つも無い」 */
export function read(paths?: string[], argv: string[] = []): [Row[], number] {
  const ps = paths ?? ledgers(argv);
  const rows: Row[] = [];
  let bad = 0;
  for (const p of ps) {
    for (const ln of readFileSync(p, "utf-8").split("\n")) {
      if (!ln.trim()) continue;
      try { rows.push(JSON.parse(ln)); } catch { bad += 1; }
    }
  }
  return [rows, bad];
}

/** The row's rule name as the old name (deny_* form), or "" (Python: 旧名). Old names on purpose: born() looks up the day a name first
 *  entered git with `git log -S`, so the past spelling is needed / 行の規則名を旧名で返す。無ければ ""。旧名を返すのは意図（born() が git log -S で
 *  その名前が最初に入った日を引くので、過去の字面が要る） */
export function oldName(row: Row): string {
  return (namesOldName(row) as string) || "";
}

/** Whether the row is the new-form aggregate row of the entry: `by` names the gate that stopped (Python: 集約行か).
 *  One refusal is two rows in the ledger (the gate's own and the entry's); `rule == "block"` marks the entry's.
 *  The old-form aggregate (decision == "dispatch_block", 894 rows) does not match, and need not: isStopped() counts only rows starting
 *  with deny, so it is never counted. That rests on the old form not starting with deny, and the test "旧い形…も、止めた回数に数える" binds it.
 *  いまの形の集約行か（by に止めたガードの名）。1 回の拒否は台帳で 2 行になり、rule == "block" がその印。旧い形の集約行（dispatch_block、894 行）は
 *  掛からないが、掛からなくてよい（isStopped() は deny で始まる行だけを数える）。その一点は旧い形が deny* を持たないことに依り、試験が縛る */
export function isAggregate(row: Row): boolean {
  return row.decision === "deny" && row.rule === "block";
}

/** Whether the row is a "stopped" row to count (Python: 止めた行か).
 *  The gate's row counts, the block row does not (counting it doubled every refusal: the first report of 3,574 (3.5 times) was this;
 *  the settled number was 2,318). The old form counts too (codereview, 2026-09-25): passing only decision == "deny" dropped 1,032 old rows
 *  (41%). Leaning on oldName(row) !== "" is not taken: it has a value for 584,263 non-deny rows (236 times). The spelling decides.
 *  数えるべき「止めた」の行か。ガードの行を数え、block の行は数えない（数えると 1 回の拒否が 2 回になる。最初の申告 3,574（3.5 倍）がこの二重。
 *  確定は 2,318 回）。旧い形も数える（codereview、2026-09-25: deny ちょうどだけだと旧い形 1,032 行（41%）が落ちた）。oldName(row) !== "" に
 *  寄せる案は採らない（deny でない 584,263 行にも値を返し 236 倍に膨らむ）。decision の綴りで見分ける */
export function isStopped(row: Row): boolean {
  const d = String(row.decision || "");
  return (d === "deny" || d.startsWith(OLD_PREFIX)) && !isAggregate(row);
}

/** The points in the code that stop, as old names (Python: 止める地点; the same shape as latency.names()).
 *  The deny_ spelling is no longer in the source: the gates write `record(d, "deny", "after_pipe", ...)`. Gathering the spelling with a
 *  regex gave 1 kind (that was guard_inventory), which cannot be told from "no point stops". The old name comes from the table: built as
 *  "deny_" + rule, a renamed point becomes another name (measured: 11 names not in the table at all).
 *  コードに在る「止める」地点を旧名で返す。deny_ の綴りはもう原文に無い（実装は record(d, "deny", "after_pipe", …) と書く）。綴りを正規表現で
 *  掻き集めると 1 種しか出ず（guard_inventory がそれ）、「止める地点が無い」と区別が付かない。旧名は表から引く（"deny_" + rule で組むと改名した
 *  地点が別名になる。実測で 11 件が表に 1 つも無い名前になった） */
export function stopPoints(hooks: string = HOOKS): string[] {
  const out = new Set<string>();
  //   The TS gates (*.mts, from 2026-10-26) write the same `record(d, "deny", "<rule>"` / TS の門も同じ形で書く
  const files = readdirSync(hooks).filter((f) => f.endsWith(".py") || f.endsWith(".mts")).sort();
  for (const f of files) {
    const h = f.replace(/\.(py|mts)$/, "");
    if (h.startsWith("_") || h === "dispatch") continue;
    const src = readFileSync(join(hooks, f), "utf-8");
    for (const m of src.matchAll(/record\([^()]*?"deny",\s*"([a-z_0-9]+)"/g)) {
      const r = m[1];
      const e: Entry | undefined = pointOf(h, r);
      out.add(e ? e["旧名"] : "deny_" + r);
    }
  }
  out.delete("deny_");
  return [...out].sort();
}

/** Entry check through real paths (as lib/gate.mts isEntry) / 入口の判定は実の道で比べる（lib/gate.mts の isEntry と同じ） */
function isEntry(): boolean {
  try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); }
  catch { return false; }
}
if (isEntry()) {
  const ps = ledgers(process.argv.slice(2));
  const [rows, bad] = read(ps);
  const stop = rows.filter(isStopped);
  const agg = rows.filter(isAggregate);
  const old = stop.filter((r) => String(r.decision || "") !== "deny");
  const n = (x: number): string => x.toLocaleString("en-US");
  console.log(`  台帳 ${ps.length} 本: ` + ps.map((p) => basename(dirname(p))).join(" ／ "));
  console.log(`  行 ${n(rows.length)} ／ 壊れ ${bad}`);
  console.log(`  止めた行 **${n(stop.length)}**（うち旧い形 ${n(old.length)} ／ \`block\` の集約行 ${n(agg.length)} は**数えていない**）`);
  console.log(`  コードに在る止める地点 **${stopPoints().length} 種**`);
}
