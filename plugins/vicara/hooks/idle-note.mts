// idle-note — **at the start of a conversation, tell the alert session about idle-check letters it has not read.**
// idle-note —— **会話の始めに、知らせ先のセッションへ、まだ読まれていない空いている時の点検の便を知らせる。**
//
//   Why. (2026-09-30) The idle check runs while nobody uses the machine and leaves letters. A letter nobody opens is the same as no check.
//   Until 2026-12-04 this lived in peer-guard. peer-guard moved to the public maynae, and the idle check stays here, so the notice was cut
//   out into this gate unchanged (the same branches, texts and ledger rows; only the gate name on the rows is now idle-note).
//   なぜ。（2026-09-30）空いている時の点検は、人が機械を使っていない間に走って便を残す。誰も開かない便は、点検が無いのと同じ。
//   2026-12-04 までは peer-guard の中にあった。peer-guard は公開の maynae へ移り、点検はこちらに残るので、知らせをそのままこの門に切り出した
//   （分かれ道・文・台帳の行は同じ。行の門の名前だけが idle-note になった）。
//
//   SessionStart
//       Only when this session's folder is on the roster's `alerts_to` (HANDOFF_ROSTER, else HANDOFF_DIR/parties.json).
//       The check's ledger (idleStateDir()/ledger.json) is missing: "it has never run". Letters to this session with no read_at: list them.
//       Reads only; writes nothing but its ledger row.
//       名簿（HANDOFF_ROSTER、無ければ HANDOFF_DIR/parties.json）の alerts_to にこのセッションの folder が在るときだけ。
//       点検の台帳が無ければ「まだ一度も回っていない」。このセッション宛てで read_at の無い便があれば並べる。読むだけ（書くのは台帳の行だけ）。
//
//   Not bound: a roster or ledger that cannot be read is silent (no row of its own); a letter read in another way than read_at is still listed.
//   縛れていないもの: 読めない名簿・台帳は黙って通す（自分の行は出さない）。read_at 以外の形で読んだ便は、まだ並べる。
//
// 発見者: 利用者 —— 2026-09-30、空いている時の点検の便が読まれないまま残っていた（2026-12-04 に peer-guard から切り出した）
import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { falsy, isEntry, recorder, run, text, UTF8, type Payload } from "./lib/gate.mts";
import { isDict, pyError, pyExpanduser, pyGet, pyIter, pyJoin, pyJsonParse, pyStr, pyType } from "../vendor/maynae/hooks/push-guard.mts";
import { idleStateDir } from "./defer-guard.mts";

const HOOK = "idle-note";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed (declared like every gate; the contract test drives it) / 判定して通した（どの門とも同じく宣言する。契約試験が払い出す）
] as const;
export const RULES = [
  "idle_never_ran",   // the check's ledger is missing / 点検の台帳が無い
  "idle_unread",      // letters to this session are unread / このセッション宛ての便が読まれていない
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);   // exported for the contract test (undeclared names) / 契約試験が宣言に無い名前を払い出すため

const cut = (s: string, n: number): string => Array.from(s).slice(0, n).join("");
const pyLen = (v: unknown): number => (typeof v === "string" ? Array.from(v).length : Array.isArray(v) ? v.length : isDict(v) ? Object.keys(v).length : 0);
/** Python's `==` of a JSON value and a folder name (str only here) / Python の `==`（ここでは str だけ） */
const pyEqStr = (a: unknown, b: string): boolean => typeof a === "string" && a === b;
/** `x in <set of str>`: an unhashable value fails, as in Python / str の集合への `in`（ハッシュできない値は落ちる） */
function inSet(set: Set<string>, v: unknown): boolean {
  if (Array.isArray(v) || isDict(v)) throw pyError("TypeError", `unhashable type: '${pyType(v)}'`);
  return typeof v === "string" && set.has(v);
}
/** json.load of a file; a missing file is FileNotFoundError / file の JSON（無ければ FileNotFoundError） */
function loadJson(p: string): unknown {
  let b: Buffer;
  try { b = readFileSync(p); } catch (e) {
    throw pyError((e as { code?: string }).code === "ENOENT" ? "FileNotFoundError" : "OSError", String(e), "os");
  }
  return pyJsonParse(UTF8.decode(b).replace(/\r\n?/gu, "\n"));
}

/** **The idle check's notice at the start of a conversation**: [branch, text] or null / **空いている時の点検の知らせ** */
export function idleNotice(d: Payload): [string, string] | null {
  const hd = process.env.HANDOFF_DIR || pyExpanduser("~/handoff");
  let ro: unknown;
  try { ro = loadJson(process.env.HANDOFF_ROSTER || join(hd, "parties.json")); } catch { return null; }
  const to = isDict(ro) ? pyGet(ro, "alerts_to") : null;
  const who = isDict(ro) ? pyGet(ro, "who") : null;
  if (!Array.isArray(to) || !isDict(who)) return null;
  const tp = pyGet(d, "transcript_path");
  if (!falsy(tp) && typeof tp !== "string") throw pyError("TypeError", `expected string or bytes-like object, got '${pyType(tp)}'`);
  const folder = basename(dirname(falsy(tp) ? "" : tp as string));
  const toSet = new Set<string>();
  for (const x of to) { if (Array.isArray(x) || isDict(x)) throw pyError("TypeError", "unhashable"); if (typeof x === "string") toSet.add(x); }
  const me = new Set(Object.entries(who).filter(([, f]) => pyEqStr(f, folder)).map(([w]) => w).filter((w) => toSet.has(w)));
  if (!folder || !me.size) return null;
  const led = join(idleStateDir(), "ledger.json");
  let l: unknown;
  try { l = loadJson(led); } catch (e) {
    if ((e as { name?: string }).name === "FileNotFoundError") return ["idle_never_ran", text("idle-note.idle_never_ran", { ledger: led })];
    return null;
  }
  const al = pyGet(l, "alerts");
  const un: [Payload, Payload][] = [];
  for (const a of pyIter(falsy(al) ? [] : al)) {
    if (!isDict(a)) continue;
    const ls = pyGet(a, "letters");
    for (const x of pyIter(falsy(ls) ? [] : ls)) {
      if (isDict(x) && inSet(me, pyGet(x, "to")) && falsy(pyGet(x, "read_at"))) un.push([a as Payload, x as Payload]);
    }
  }
  if (!un.length) return null;
  return ["idle_unread", text("idle-note.idle_unread", { n: un.length }) + "\n"
    + un.map(([a, x]) => text("idle-note.idle_unread_line", { path: pyJoin(hd, pyStr(Object.hasOwn(x, "name") ? x.name : "?")),
      targets: pyLen(falsy(pyGet(a, "targets")) ? {} : pyGet(a, "targets")), head: cut(pyStr(Object.hasOwn(a, "head") ? a.head : ""), 12) })).join("\n")];
}

function main(d: Payload): void {
  if (d.hook_event_name !== "SessionStart") return;
  const src = falsy(d.source) ? "" : d.source;
  let inn: [string, string] | null;
  try { inn = idleNotice(d); } catch { inn = null; }
  if (!inn) return;
  if (inn[0] === "idle_never_ran") record(d, "note", "idle_never_ran", { source: src, subagent_type: "(start)", name: null });
  else record(d, "note", "idle_unread", { source: src, subagent_type: "(start)", name: null });
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: inn[1] } }) + "\n");
}

export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
