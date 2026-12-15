// The plain-writing check for every place a text for people appears: a chat reply, the draft inside it, or a file (2026-10-20; D-23).
// わかりやすい文書の手筋の点検。人に渡す文が現れる所すべてに同じ 1 つの判定を当てる: 会話の返事・その中の文面・file（2026-10-20。D-23）。
//
// Texts for people are mostly written in the chat and copied out (a handwritten letter, a phone message, a Word file), so the check
// cannot start only from writing a file. The hook calls this part at three points (the user's request, the reply, a file written) and
// records what it finds; it does not stop anything yet. The rules live in data/plain-rules.json so a new tactic is a new row.
// 人に渡す文はたいてい会話の中で書かれ、手書きの手紙・スマホのメッセージ・Word へ写される。だから file を書く所だけを起点にできない。
// フックは 3 つの所（相談の頭・返事の後・file を書いた後）からこの部品を呼び、当たりを記録する（まだ止めない）。
// 手筋は data/plain-rules.json の行で持つので、手筋を足すのは行を足すこと。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-ignore: maynae's checker, taken in as plain JavaScript without type declarations ／ 取り込んだ maynae の点検器（型の宣言の無い素の JavaScript）
import { plainLint as maynaeLint } from "../../../plugins/vicara/vendor/maynae/bin/plain-lint.mjs";

//   The checker is maynae's (P29: one copy). This part takes only the four forms it has always recorded, and ties each to its candidate family
//   (data/candidates.json is vicara's). The checker's other forms (writer's history, nominalized verbs, long sentences, numbers, abbreviations)
//   are this table's own rows here
//   点検器は maynae の物（P29: 1 か所に持つ）。ここでは前から記録してきた 4 つの形だけを取り、候補の族に結ぶ（族の表 data/candidates.json は vicara の物）。
//   点検器のほかの形（書き手の経緯・動詞を名詞にした言い回し・長い文・番号・略語）は、ここでは手筋の表の行が見る
export const LINT_FAMILY: Record<string, string> = {
  internal_id: "N-115",
  unanswerable: "N-118",
  machine_notices: "N-116",
  kiku_verdict: "N-116",
};
const plainLint = (text: string): { line: number; rule: string; family: string; match: string }[] =>
  (maynaeLint(text).findings as { line: number; rule: string; match: string }[])
    .filter((f) => Object.hasOwn(LINT_FAMILY, f.rule))
    .map((f) => ({ ...f, family: LINT_FAMILY[f.rule] }));

export const RULES_PATH = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "plain-rules.json");

export type Where = "chat" | "draft" | "file";
export interface Rule {
  id: string; source: string; scope: "common" | "draft" | string[]; kind: string;
  pattern?: string; flags?: string; max?: number; allow?: string[];
}
export interface Table {
  marker: string[]; media: Record<string, string>; media_alias: Record<string, string>;
  ask: { pattern: string; not?: string }; rules: Rule[];
}
export interface Finding { rule: string; source: string; where: Where; medium: string; line: number; match: string }

export function loadTable(path: string = RULES_PATH): Table {
  return JSON.parse(readFileSync(path, "utf-8")) as Table;
}

/** The medium named after the marker (`文面:mail`, `文面:手書き`), or "unknown" ／ 枠の印の後ろの媒体の名前。無いか知らない名前なら unknown */
export function mediumOf(name: string, t: Table): string {
  const k = name.trim().toLowerCase();
  if (!k) return "unknown";
  if (k in t.media) return k;
  return t.media_alias[k] ?? t.media_alias[name.trim()] ?? "unknown";
}

/** Split a reply into the drafts (fenced blocks whose info string starts with the marker) and the rest, with other code blocks removed.
 *  返事を、文面（印で始まる囲み）と残りの会話の文に分ける。ほかのコードの囲みは会話の文から外す */
export function splitReply(reply: string, t: Table): { drafts: { medium: string; text: string }[]; chat: string } {
  const drafts: { medium: string; text: string }[] = [];
  const chat: string[] = [];
  let mode: "chat" | "draft" | "code" = "chat";
  let buf: string[] = [];
  let medium = "unknown";
  for (const line of reply.split("\n")) {
    const fence = /^\s*(```+|~~~+)\s*(.*)$/.exec(line);
    if (fence && mode === "chat") {
      const info = fence[2].trim();
      const mk = t.marker.find((m) => info === m || new RegExp("^" + m + "[:：\\s]").test(info));
      if (mk) {
        mode = "draft";
        medium = mediumOf(info.slice(mk.length).replace(/^[:：\s]+/, ""), t);
        buf = [];
      } else mode = "code";
      continue;
    }
    if (fence && mode !== "chat") {
      if (mode === "draft") drafts.push({ medium, text: buf.join("\n") });
      mode = "chat";
      continue;
    }
    if (mode === "draft") buf.push(line);
    else if (mode === "chat") chat.push(line);
  }
  if (mode === "draft") drafts.push({ medium, text: buf.join("\n") });   // 閉じ忘れの枠も文面として見る
  return { drafts, chat: chat.join("\n") };
}

//   Lines the user did not type: notices the harness or another session puts into the prompt
//   利用者が打っていない行: ハーネスやほかの会話が発言の中に入れる知らせ
const NOT_USER_BLOCK = /<(system-reminder|task-notification|cross-session-message|local-command-[a-z]+|command-message|command-name)[^>]*>[\s\S]*?<\/\1>/g;

/** Whether the user's own words ask for a text meant for other people ／ 利用者自身の言葉が、人に渡す文を書く相談か */
export function asksForText(prompt: string, t: Table): boolean {
  const own = prompt.replace(NOT_USER_BLOCK, " ");
  //   Talk about writing itself (its manners, its mechanism) is not a request for a text ／ 書き方の作法や仕組みを話題にしているだけなら、文面の相談ではない
  if (t.ask.not && new RegExp(t.ask.not).test(own)) return false;
  return new RegExp(t.ask.pattern).test(own);
}

function applies(r: Rule, where: Where, medium: string): boolean {
  if (r.scope === "common") return true;
  if (r.scope === "draft") return where !== "chat";
  return where !== "chat" && Array.isArray(r.scope) && r.scope.includes(medium);
}

//   Unquoted paths, URLs and commit hashes are names, not prose: they do not count toward a sentence's length
//   囲んでいない道・URL・commit の短縮は名前であって地の文ではない。1 文の字数に数えない
const NAMES = /https?:\/\/\S+|(?:~|\.{1,2})?(?:\/[\w.@~+-]+)+\/?|[\w.-]+\/[\w.\/-]+|(?<![0-9A-Za-z])[0-9a-f]{7,40}(?![0-9A-Za-z])/g;
export const proseLen = (s: string) => [...s.replace(NAMES, "").trim()].length;

const cut = (s: string) => (s.length > 40 ? s.slice(0, 40) + "…" : s);

/** The findings of one text. Chat text drops inline code first (paths and names are not prose)
 *  1 つの文の当たり。会話の文はコード片を外してから見る（道や名前は地の文ではない） */
export function checkText(text: string, where: Where, medium: string, t: Table): Finding[] {
  const out: Finding[] = [];
  const body = where === "chat" ? text.replace(/`[^`\n]*`/g, "``") : text;
  const lines = body.split("\n");
  const lineOf = (idx: number) => body.slice(0, idx).split("\n").length;
  const add = (r: Rule, line: number, match: string) =>
    out.push({ rule: r.id, source: r.source, where, medium, line, match: cut(match) });
  for (const r of t.rules) {
    if (!applies(r, where, medium)) continue;
    if (r.kind === "regex") {
      const re = new RegExp(r.pattern ?? "", "g" + (r.flags ?? ""));
      for (const m of body.matchAll(re)) add(r, lineOf(m.index ?? 0), m[0]);
    } else if (r.kind === "sentence_len") {
      lines.forEach((ln, i) => {
        if (/^\s*\|?\s*:?-{3,}/.test(ln)) return;                         // 表の区切りの行
        //   A table cell is its own sentence ／ 表の升は 1 つずつ文と数える
        //   English prose ends a sentence with ". " too ／ 英語の地の文は「. 」でも文を区切る（「?」「!」は上の字で区切る）
        for (const s of ln.split(/[。！？!?|]|\.(?=\s)/)) if (proseLen(s) > (r.max ?? 120)) add(r, i + 1, s.trim());
      });
    } else if (r.kind === "line_len") {
      lines.forEach((ln, i) => { if ([...ln].length > (r.max ?? 40)) add(r, i + 1, ln); });
    } else if (r.kind === "abbrev") {
      const seen = new Set<string>();
      for (const m of body.matchAll(new RegExp(r.pattern ?? "", "g"))) {
        const w = m[0];
        if (seen.has(w) || (r.allow ?? []).includes(w)) continue;
        seen.add(w);
        const i = m.index ?? 0;
        const near = body.slice(i + w.length, i + w.length + 2) + body.slice(Math.max(0, i - 1), i);
        if (/[（(]/.test(near)) continue;                                   // すぐそばの括弧を言い直しと数える
        add(r, lineOf(i), w);
      }
    } else if (r.kind === "require_head") {
      const first = lines.find((l) => l.trim()) ?? "";
      if (!new RegExp(r.pattern ?? "").test(first)) add(r, 1, first);
    } else if (r.kind === "require_tail") {
      const tail = lines.filter((l) => l.trim()).slice(-3).join("\n");
      if (!new RegExp(r.pattern ?? "").test(tail)) add(r, lines.length, tail.split("\n").pop() ?? "");
    }
  }
  //   Drafts and files also get the earlier checker's families (plain-lint, G8-1) ／ 文面と file には、前からの点検器の族も当てる
  if (where !== "chat") {
    for (const f of plainLint(text)) {
      out.push({ rule: "lint." + f.rule, source: f.family, where, medium, line: f.line, match: cut(f.match) });
    }
  }
  return out;
}

/** The findings of one reply: drafts with their medium's rules, the rest with the common rules only
 *  1 つの返事の当たり: 文面にはその媒体の手筋を、残りの会話の文には共通の手筋だけを当てる */
export function checkReply(reply: string, t: Table): { drafts: number; findings: Finding[] } {
  const { drafts, chat } = splitReply(reply, t);
  const findings = checkText(chat, "chat", "chat", t);
  for (const d of drafts) findings.push(...checkText(d.text, "draft", d.medium, t));
  return { drafts: drafts.length, findings };
}

/** Which files count as documents for people ／ 人に渡す文書と数える file */
export function isDocFile(path: string): boolean {
  const p = path.replace(/\\/g, "/");
  return /\.(md|txt|markdown|rst)$/i.test(p) || /\/(handoff|docs?)\//i.test(p) && !/\.(json|jsonl|py|ts|js|sh|ya?ml|toml|lock)$/i.test(p);
}
