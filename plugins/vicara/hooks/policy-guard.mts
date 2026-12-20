// policy-guard — **at the end of a turn, count replies that hand the owner a choice, work or a wait that the policies say the AI should
// carry itself.** Counts only for now; it does not stop.
// policy-guard —— **ターンの終わりに、方針の上では AI が自分で進めるはずの選択・作業・待ちを、オーナーに渡して止まった返事を数える。**
// いまは数えるだけで、止めない。
//
//   Why. (2026-12-10, the owner's decision) Stopping to ask a choice that carries its own recommendation was the most common way long
//   work stalled: in the conversation records of 08-05 to 12-10 the owner answered "go with the recommendation" or "go ahead" 452 times,
//   after up to 146 hours of stopping (8 hours a stop at most). Two more shapes came out of the same records: leaving work the AI could do
//   as the owner's work (4 times in the owner's words), and both sides of a request waiting for each other ("frequently", 12-02).
//   None of them was a failure family before: the work came out right, so only time was lost, and no word in the owner's reply said so.
//   なぜ。（2026-12-10、オーナーの決め）おすすめ付きの選択を聞いて止まるのが、長い仕事が止まるいちばん多い形だった。
//   08-05〜12-10 の会話の記録で、オーナーが「おすすめで／進めて」と返した回は 452、その前の止まりは最大 146 時間（1 回 8 時間で頭打ち）。
//   同じ記録から形がもう 2 つ出た。AI ができる作業をオーナーの作業として残す（オーナーの言葉で 4 回）と、頼んだ側と頼まれた側が
//   互いを待って止まる（12-02「頻繁に」）。どれも失敗の族になっていなかった。出来上がりは正しく、失うのは時間だけで、
//   オーナーの返事にもそれを言う語が出ないから。
//
//   Stop
//       Reads the last reply (last_assistant_message) and gives it one rule, first match wins:
//         ask_reversible    the fixed question form of policy-manners (決めてほしいこと / おすすめ / 戻せるか) with a reversible answer
//         ask_irreversible  the same form, and it says the step cannot be undone (asking is right)
//         ask_off_form      not in the form, but the last paragraph asks a question and carries a recommendation
//         hand_back         the reply asks the owner to do a step by hand
//         peer_wait         the reply ends waiting for another session's answer
//         plain             none of these
//       Every rule is recorded as note (counted, not judged). Stopping comes later, after 30 of each are read for misses and over-catches.
//       The second Stop of the same turn (stop_hook_active) is recorded only. When the inside fails, it does not stop.
//       最後の返事（last_assistant_message）を読み、上から順に最初に当たった規則を 1 つ付ける（上の表）。
//       どの規則も note（数えただけ、判定していない）で記録する。止めるのは、規則ごとに 30 件を読んで空振りと取りこぼしを見た後。
//       同じターンの 2 回目（stop_hook_active）は記録だけ。中の処理が落ちても止めない。
//
// 発見者: オーナー —— 2026-12-10 デモの議論で、おすすめを付けて聞いて止まる形に門が無いことを指摘した
import { falsy, isEntry, PY_WS, recorder, run, type Payload } from "./lib/gate.mts";

const HOOK = "policy-guard";

export const DECISIONS = [
  "crash",   // the mechanism could not do its work / 機構が仕事をできなかった
  "deny",    // stopped / 止めた
  "idle",    // the premise does not hold / 前提が立たない
  "note",    // counted only (not judged) / 数えただけ（判定していない）
  "pass",    // judged and passed / 判定して通した
  "skip",    // out of scope (not judged) / 管轄外（判定しなかった）
] as const;
export const RULES = [
  "ask_reversible",     // the question form, reversible: a policy should have chosen / 問いの形で、戻せる。方針で選べたはず
  "ask_irreversible",   // the question form, cannot be undone: asking is right / 問いの形で、戻せない。聞くのが正しい
  "ask_off_form",       // a question with a recommendation, not in the form / 問いの形でないが、おすすめ付きで聞いている
  "ask_permission",     // asks leave or a choice with no recommendation, not in the form / 問いの形でなく、おすすめ無しで許しや選択を聞いている
  "owner_wait",         // ends waiting for the owner's answer / オーナーの返事を待って終わる
  "hand_back",          // asks the owner to do a step by hand / オーナーに手で何かをさせる
  "peer_wait",          // ends waiting for another session's answer / ほかのセッションの返事を待って終わる
  "plain",              // none of these / どれでもない
  "second_stop",        // the rewrite after a stop (not judged, only recorded) / 止めた後の書き直し（判定せず、記録だけ）
  "check_failed",       // the check failed (does not stop) / 確かめが落ちた（止めない）
  "not_applicable",     // another event / 行事が違う
  "undeclared",
  "decision_undeclared",
  "hook_crashed",
] as const;
export const record = recorder(HOOK, DECISIONS, RULES);

//   Python's str.splitlines() boundaries, and its str.strip() / Python の str.splitlines() の区切りと str.strip()
const LINES = /\r\n|[\n\r\x0b\x0c\x1c\x1d\x1e\x85\u2028\u2029]/u;
const STRIP = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "gu");
const lines = (msg: string): string[] => msg.split(LINES).map((l) => l.replace(STRIP, ""));

//   The fixed question form of policy-manners: a line that starts with the label, then a colon (full or half width) /
//   作法 policy-manners の問いの決まった形。見出しの語で始まり、全角か半角のコロンが続く行
const LABEL = (ja: string, en: string): RegExp => new RegExp(`^(?:[-*>]\\s*)?\\**(?:${ja}|${en})\\**\\s*[:：]`, "iu");
export const FORM = {
  decide: LABEL("決めてほしいこと", "To decide"),
  recommend: LABEL("おすすめ", "Recommended"),
  undo: LABEL("戻せるか", "Can it be undone"),
};
const NO_UNDO = /戻せない|元に戻らない|取り消せない|cannot be undone|not reversible|irreversible/iu;
//   A question that hands the owner a choice or asks leave, anywhere in the last six lines (measured on 2026-12-10: the last line alone caught
//   6 of 452 replies the owner answered only with "go ahead"; the last six lines caught 173) /
//   オーナーに選択か許しを渡す問い。最後の 6 行のどこか（2026-12-10 に測った: 最後の 1 行だけでは「進めて」だけが返った 452 件のうち 6 件、6 行なら 173 件）
const ASK = /て(?:も)?(?:よい|いい|よろしい)(?:です|でしょう)か|進めますか|しますか|どれ(?:に|を|から)|どちら(?:に|を|から|で)|お返事を(?:いただ|くださ)|ご判断|決めていただ|選んでください|いかがでしょうか|いかがですか|shall I|should I|which (?:one|do you)|let me know (?:which|if)/iu;
const RECOMMEND = /おすすめ|推奨|お勧め|\(Recommended\)|recommend/iu;
//   A request for the owner's hand: "please do X by hand / yourself", or the owner named as the one who runs a step /
//   オーナーの手を頼む文: 「手で／ご自身で〜してください」、またはオーナーを手順の担い手として名指す
const HAND = /(?:手で|ご自身で|ご自分で|お手数ですが).{0,40}(?:ください|お願いします)|(?:オーナー|あなた)(?:が|の手で).{0,30}(?:実行|操作|設定|入力|クリック|押して)(?:してください|ください|をお願いします)|please (?:run|do|click|set|type) .{0,40}yourself|by hand/iu;
//   Waiting for another session: "waiting for X's reply / answer" / ほかのセッションの返事を待つ文
const PEER = /(?:の|から)(?:返事|返信|答え|連絡)を待(?:って|ち|つ)|waiting for .{0,30}(?:reply|answer|response) from/iu;
//   The owner's answer is waited for: "さんの返事", "オーナーの答え", "your answer" / オーナーの返事を待つ
const OWNER = /(?:さん|オーナー|あなた)(?:の|から)(?:返事|返信|答え|お返事)|your (?:reply|answer)/iu;

/** The rule for one reply (first match wins) / 返事 1 つの規則（上から最初に当たったもの） */
export function classify(msg: string): (typeof RULES)[number] {
  const ls = lines(msg).filter((l) => l);
  const has = (re: RegExp): string | undefined => ls.find((l) => re.test(l));
  if (has(FORM.decide) && has(FORM.recommend)) {
    const undo = has(FORM.undo);
    return undo && NO_UNDO.test(undo) ? "ask_irreversible" : "ask_reversible";
  }
  const tail = ls.slice(-6).join("\n");
  if (ASK.test(tail)) return RECOMMEND.test(ls.join("\n").slice(-1500)) ? "ask_off_form" : "ask_permission";
  if (ls.some((l) => HAND.test(l))) return "hand_back";
  if (PEER.test(tail)) return OWNER.test(tail) ? "owner_wait" : "peer_wait";
  return "plain";
}

function main(d: Payload): void {
  if (d.hook_event_name !== "Stop") {
    record(d, "skip", "not_applicable");
    return;
  }
  const raw = falsy(d.last_assistant_message) ? "" : d.last_assistant_message;
  if (!falsy(d.stop_hook_active)) {
    record(d, "skip", "second_stop", { msg_len: typeof raw === "string" ? [...raw].length : 0 });
    return;
  }
  let rule: (typeof RULES)[number];
  try {
    if (typeof raw !== "string") throw new TypeError(`last_assistant_message is ${Array.isArray(raw) ? "array" : typeof raw}, not a string`);
    rule = classify(raw);
  } catch (e) {
    const why = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    record(d, "crash", "check_failed", { why: why.slice(0, 200) });
    return;
  }
  record(d, "note", rule, { msg_len: [...raw].length });
}

export { main };

if (isEntry(import.meta.url)) await run(HOOK, main);
