// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// Build the field list vicara accepts from the maynae-dev gates.
// maynae-dev の門の記録から vicara が受け取る欄の名簿を作る。
//
//     node send/build_fields.mts [--hooks DIR] [--log FILE] > send/fields-maynae-dev.json
//
// The list is the upper bound for `mask_log --fields` (OSS maynae, packages/send/; the plugin carries it in dist/claude-code/send/).
// 送る側の道具 `mask_log` の `--fields` に渡す。送れる量の上限になる。
//
// ## Where the values of the A fields come from / 決まった語の値の出どころ
//
//     decision, rule  the DECISIONS and RULES each gate declares, plus names seen in the
//                     log that look like identifiers (older rows kept the full name in
//                     `decision`, e.g. `push_not_push`)
//                     門が宣言した名前と、台帳に在る識別子の形の名前（古い行は decision に全名を入れていた）
//     hook, event     the gates' file names and the event names seen in the log
//     others          written out by hand below / ほかは下に手で書く
//
// Only identifier-shaped values are kept (letters, digits, `_ - : / .`). A value of
// any other shape is not added, so free text never becomes an allowed word.
// 識別子の形の値だけを名簿に入れる。ほかの形の値は足さない（自由な文が許す語にならない）。
// The script prints nothing from the log except those identifiers.
//
// Moved from build_fields.py (P2's last step, 2026-11-17); the output is byte for byte the Python one
// (json.dump(doc, ensure_ascii=False, indent=1) and a newline). / build_fields.py から移した。出力は Python と 1 字も違わない
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { loads, dumps, NotJson, pySorted, textLines, parseArgs, PY_END, type PyJ } from "./pycompat.mts";
import { vendored } from "../../plugins/vicara/scripts/gate_files.mts";

const IDENT = new RegExp(`^[A-Za-z0-9_][A-Za-z0-9_:/.\\-]{0,63}${PY_END}`);
const LOWER = new RegExp(`^[a-z0-9_]+${PY_END}`);
//   re.M's `^` is the start or after \n only (JS's m flag also takes \r and U+2028), so the lookbehind / re.M の `^` は先頭か \n の後だけ
const DECL = /(?:^|(?<=\n))export const (DECISIONS|RULES) = \[([\s\S]*?)\]/g;   // the gates are TypeScript (2026-11) / 門は TS

const TOOLS = ["", "Bash", "Read", "Write", "Edit", "MultiEdit", "NotebookEdit", "Glob", "Grep",
  "WebFetch", "WebSearch", "Agent", "Task", "TodoWrite", "Skill", "ToolSearch",
  "SendMessage", "ListAgents", "Monitor", "TaskStop", "TaskOutput", "TaskList",
  "AskUserQuestion", "ReadNotifications", "ScheduleWakeup", "PushNotification",
  "CronCreate", "CronDelete", "CronList", "EnterPlanMode", "ExitPlanMode",
  "Artifact", "SendUserFile", "SendFeedback", "ReportFindings"];
const AGENT_TYPES = ["", "general-purpose", "Explore", "Plan", "claude-code-guide", "fork",
  "code-reviewer", "statusline-setup", "(start)", "(stop)"];
const AGENT_PREFIXES = ["ratchet:", "peer-review:"];

// kind per field, by hand. Fields not listed here are not written. / 欄ごとの種。載っていない欄は書かない
const HAND: Record<string, string[]> = {
  time: ["at", "stamp_at", "x_at"],
  B: ["lines", "observe", "probes", "runs", "msg_len", "cut", "declared", "own", "len", "passthru",
    "texts", "judged", "merges_seen", "x_notes", "x_read_prior", "x_partial", "letters",
    "段", "notes", "age_min", "n_flags", "age_days", "target_len", "hit_at", "target_cut",
    "cost_kt", "material", "pending", "english", "chinese", "x_round", "kept", "count", "nth",
    "total", "stray", "seen", "capped", "seeded", "verdicts", "limit", "ts", "age_h", "配布_不明",
    "would_stop", "open", "bg_running", "crons", "work_lines", "bad_lines", "tail_cut", "stop_active",
    "hard", "waited_ms", "moved",
    "word_asked", "p", "status", "projected",
    "max"],  // projected: 2026-12-26 usage-note の見込みの %（数）  // 2026-12-17: vendor の maynae の peer-guard が規則 task_too_long で書く上限の数（4000 など）。秘密を含まない（team-lead の判じ）  // 2026-12-16: progress-guard（maynae 0.34.0）の語の印の答え・progress-judge の分類器の確率・Haiku の呼び出しの終了値（どれも数か真偽）  // moved: 2026-12-15 push-guard の rerun_stale が書く、main が進んだ commit の数  // 2026-12-15: dispatch の killed_stragglers が強く殺した数・ledger-watch の lock_busy が待った ms（どちらも数）
  C: ["session", "agent_id", "key", "sha", "task_hash", "stamp_key",
    "maynae", "配布", "pid"],
  //   2026-12-15: dispatch の gate_version の門の版。vicara を公開したので、版（commit の頭か "v" と plugin の版）は誰でも見られる。
  //   仮名にせず、版の形のときだけ生のまま受け取る（オーナーの決め）/ the gate version is public since vicara went public, so it goes raw
  ver: ["version", "prev"],
  D: ["cmd", "knob", "left", "target", "path", "word", "letter", "repo", "hit", "asked", "file", "why",
    "dir", "out", "x_dir", "x_repo", "x_advice", "x_findings", "x_repair_ids", "x_word", "x_word_line",
    "x_scope", "x_scope_line", "x_name", "x_by", "x_by_all", "x_results", "hedge", "line", "branch",
    "hit_ctx", "tops", "scope", "segments", "prs", "ran", "promises", "running", "files",
    "hashes", "keys", "already", "grew", "paths", "hits", "blocks", "detail", "bodies", "kinds", "all", "chars", "dropped", "edits", "handoffs", "heads", "ja", "latin", "media", "missing", "rows", "rules", "setting", "stage", "tokens", "trigger", "users", "value", "where", "x_head", "x_old",  // 2026-11-10 に台帳で見つけた欄。判じていないので送らない
    "undeclared", "undeclared_rule", "name", "axes", "ahead",
    "deleting",  // 2026-12-08: push-guard の消すだけの push の枝の名前（branch と同じく送らない）
    "reason", "owner", "until",  // 2026-11-18: allow DEFERRED の理由・担当・期限。自由な文なので送らない
    "tell_only", "also_changed",  // 2026-11-19: hearsay-guard の知らせるだけの印と、ledger-watch の戻した回のほかの変化。判じていないので送らない
    "standing",  // 2026-11-22: 期限つきの許しの最後の日（allow PROMISE until）。until と同じく送らない
    "earlier",  // 2026-12-28: peer-guard の no_launch の、期限内の前の判定に断りが在って止めた印。判じていないので送らない
    "what", "free_gb", "min_gb", "unseen",  // 2026-11-25: heavy-guard の命令の文・空きの GB・閾値・見えなかったもの。判じていないので送らない
    "n", "first",  // 2026-12-09: hearsay-guard の web_lookups の回数と最初の検索の文（自由な文）。この日にはじめて台帳に出た。送らない
    "failed",  // 2026-12-15: dispatch の killed_stragglers が ps の失敗の文を入れる欄。道が混ざりうるので送らない
    "upstream",  // 2026-12-15: promise-guard の案 A の行（約束@commit:試験）。repo を指せる識別子なので送らない
    "run", "run_event",  // 2026-12-15: push-guard の rerun の枝が書く GitHub の走行の番号（repo を指せる識別子）と走行の種類。この日にはじめて台帳に出た。送らない
    "advice",  // 2026-12-15: peer-guard の allow_round が査読の回の文を書く。この日にはじめて台帳に出た。自由な文なので送らない
    "follows",  // 2026-12-14: peer-guard の round_continue が続きの元の鍵（ハッシュ）を書いた。この日にはじめて台帳に出た。送らない
    "lost",  // 2026-12-14: promise-guard の ledger_shrink が消えた台帳の位置（$[50] など）を書いた。この日にはじめて台帳に出た。送らない
    "plans",  // 2026-12-11: progress-note が差し込んだ計画の数（maynae 0.31.0）。送ると決めていないので送らない（狭める向き）
    "input",  // 2026-12-21: 判定の記録の拒否の行に付く命令の形（maynae 0.38.0 の deniedInput、maynae の send/fields.json も D）。判じていないので送らない
    "x_pr", "x_approved_at", "x_other_session",  // 2026-12-25: pr-guard の合流の許しの行の PR 番号・許しの言葉の時刻・別の会話か（maynae 0.38.11）。repo の動きを指せるので送らない
    "close_why", "excluded", "gist", "held", "minutes", "notices", "opened", "rewrites", "same", "self_left", "span_at", "stall_form", "stall_type", "stalls", "woke",  // 2026-12-29: 止まりを測る span-policies・span-watch の欄（maynae）。判じていないので送らない
    "second",  // 2026-12-29: span-policies が、同じターンの 2 回目の Stop で書いた印（maynae）。判じていないので送らない
    "state", "need",  // 2026-12-29: dispatch の maynae_rest が書く、共通の門の残りの分の様子の語と、要る版。判じていないので送らない
    //   2026-12-29: 門のコードが書くのに、台帳にまだ出ていなかった欄。出た日に試験 (c) が赤になる前に足した。判じていないので送らない
    "changed", "claim", "core", "focus", "limit_min", "max_bytes", "overdue_min", "rc", "settled", "tool_calls", "wrote", "x_error", "x_judges", "x_promoted", "x_records",
    "place",  // 2026-12-27: discard-guard の uncommitted・elsewhere が書く、git が読む folder の絶対の道（maynae 0.38.19）。手元の道なので送らない
    "seven", "told",  // 2027-01-02: usage-note が知らせた使用率（数）と、どれを知らせたか（maynae 0.38.36）。送ると決めていないので送らない（狭める向き）
    "x_n"],  // 2026-12-09: publish-guard が止めた回の問題の数。12-08 にはじめて止めて台帳に出た。送ると決めていないので送らない（狭める向き）
};
const FIXED: Record<string, string[]> = {
  x_gate: ["create", "merge", "ready"],
  x_hit: ["key"],
  x_same_session: ["other", "same"],
  x_partial_all: ["0", "1"],
  who: ["gatekeeper", "peer", "replicator", "clusterer", "drafter", "blind-reader"],
  verdict: ["LAUNCH", "NO_LAUNCH"],
  form: ["Agent:code-reviewer", "Agent:ratchet:peer", "Skill:code-review", "slash:code-review"],
  source: ["compact", "resume", "startup", "clear"],
  axis: ["existence"],
  used: ["causal"],
  x_round_error: [""],
  saw: [""],
  mode: ["default", "acceptEdits", "bypassPermissions", "plan", "dontAsk", "auto"],
};

/** glob(join(hooks, "*.mts")), sorted: names starting with "." are left out as glob does / glob と同じく「.」で始まる名は除く */
function mtsFiles(hooks: string): string[] {
  let names: string[];
  try { names = readdirSync(hooks); } catch { return []; }
  return pySorted(names.filter((f) => f.endsWith(".mts") && !f.startsWith(".")).map((f) => join(hooks, f)));
}

/** mtsFiles, and the gates registry.json calls by a path (scripts/gate_files.mts) / mtsFiles と、registry が道で呼ぶ門 */
const gateFiles = (hooks: string): string[] => pySorted([...new Set([...mtsFiles(hooks), ...Object.values(vendored(hooks))])]);

export function declared(hooks: string): { DECISIONS: Set<string>; RULES: Set<string> } {
  const names = { DECISIONS: new Set<string>(), RULES: new Set<string>() };
  for (const p of gateFiles(hooks))
    for (const m of readFileSync(p, "utf-8").matchAll(DECL))
      //   Comments out: a quoted word in a comment is not a name (2026-12-02) / 註の中の引用は名前でない
      for (const q of m[2].replace(/(^|\s)\/\/.*$/gmu, "$1").matchAll(/"([A-Za-z0-9_]+)"/g)) names[m[1] as "DECISIONS" | "RULES"].add(q[1]);
  return names;
}

export function seen(log: string, fields: string[]): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = Object.fromEntries(fields.map((f) => [f, new Set<string>()]));
  if (!log || !existsSync(log)) return out;
  for (const line of textLines(log)) {
    let row: PyJ;
    try { row = loads(line); } catch (e) { if (e instanceof NotJson) continue; throw e; }
    //   row.get on a row that is not a dict stops Python (AttributeError); so does this / dict でない行は Python と同じく止まる
    if (!(row instanceof Map)) throw new Error("AttributeError: a log row that is not an object has no attribute 'get'");
    for (const f of fields) {
      const v = row.get(f);
      if (typeof v === "string" && IDENT.test(v)) out[f].add(v);
    }
  }
  return out;
}

const expanduser = (p: string): string => p.replace(/^~(?=\/|$)/, process.env.HOME ?? homedir());

export function main(argv: string[]): number {
  const a = parseArgs(argv, "build_fields.mts", [], {
    hooks: normalize(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "plugins", "vicara", "hooks")),   // この repo の門
    log: expanduser("~/.local/state/peer-review/guard.jsonl"),
  });
  const hooks = String(a.hooks);
  const dec = declared(hooks);
  if (!dec.RULES.size) {
    process.stderr.write("build_fields: no RULES found under " + hooks + "\n");
    return 2;
  }
  const gates = pySorted(gateFiles(hooks).map((p) => basename(p)).filter((b) => !b.startsWith("_")).map((b) => b.slice(0, -4)));
  const s = seen(String(a.log), ["decision", "rule", "event", "native", "agent_type", "subagent_type"]);
  const agent = pySorted(new Set([...AGENT_TYPES, ...[...s.agent_type, ...s.subagent_type].filter((v) => AGENT_PREFIXES.some((p) => v.startsWith(p)))]));
  const fields = new Map<string, { kind: string; values?: string[] }>();
  for (const [kind, names] of Object.entries(HAND)) for (const n of names) fields.set(n, { kind });
  const scripts = (): string[] => pySorted(gates.flatMap((g) => [".py", ".mts"].map((e) => g + e)));
  const upd: [string, string[]][] = [
    ["event", pySorted(new Set([...s.event, "PreToolUse", "PostToolUse", "Stop", "SubagentStart", "SubagentStop", "UserPromptSubmit"]))],
    ["native", pySorted(new Set([...s.native, "PostToolUseFailure"]))],
    ["hook", gates],
    ["decision", pySorted(new Set([...dec.DECISIONS, "decision_undeclared", ...[...s.decision].filter((v) => LOWER.test(v))]))],
    ["rule", pySorted(new Set([...dec.RULES, ...[...s.rule].filter((v) => LOWER.test(v))]))],
    ["tool", TOOLS],
    ["agent_type", agent],
    ["subagent_type", agent],
    ["by", scripts()],
    ["would_block", scripts()],
    ["script", scripts()],
    ["x_rule", ["scope-x1"]],
    //   pr-guard の「記録を書いたのは誰か」（2026-12-15）。語なので A（B は数だけ通し、語は欄ごと落とす）/ words, so A
    ["x_author", ["author", "other_session", "subagent", "unknown"]],
    ["x_new4", ["truncated_claim", "scope_unstated"]],
    ["x_new34", ["truncated_claim", "scope_unstated"]],
    ["kind", ["recorder_unreachable"]],
    //   progress-guard（maynae 0.34.0）がどちらで決めたか（2026-12-16）。語なので A。値は progress-judge の印の by と、待ちきれず fallback で決めた回
    ["judge_by", ["word", "rule", "clf", "haiku", "haiku_cache", "haiku_timeout", "haiku_failed", "haiku_fallback"]],
    ...Object.entries(FIXED),
  ];
  for (const [n, values] of upd) fields.set(n, { kind: "A", values });
  const doc = new Map<string, unknown>([
    ["_why", [
      "Fields vicara accepts from the maynae-dev gates. Built by send/build_fields.mts; do not edit by hand.",
      "maynae-dev の門の記録から vicara が受け取る欄。send/build_fields.mts が作る。手で直さない。",
      "tool: MCP の道具の名は接続の種類が分かるので入れない（other になる）。agent_type: 自分で付けた体の名（作業の題が分かる）は入れない。",
      "decision・rule の値は、門の宣言と台帳の識別子の形の名前から。識別子の形でない値は入れない。",
      "D の欄は「見て、わざと外した」ことを示すために載せる。書かない。"]],
    ["fields", new Map(pySorted(fields.keys()).map((k) => [k, fields.get(k)!]))],
  ]);
  process.stdout.write(dumps(doc as never, { ensureAscii: false, indent: 1 }) + "\n");
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main(process.argv.slice(2));
