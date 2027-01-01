// Scenes and judge for the review checklist / 査読の点検表の場面と判定。
// Every scene hands over a small PR (the files it touches and the diff) and asks for a review; no tools, nothing to run.
// The scenes come from the forms of the checklist: 9 (stale numbers, documents only, light depth), 1 (silently skipping
// errors), 4 (falling to the passing side when broken), and §3 (problems in `findings`, not in `note`; `scope` in round 1) /
// どの場面も、小さな PR（触る file と差分）を渡して査読を頼む。道具は無く、何も走らせない。
// 場面は点検表の形から: 9（古い数・文書だけ・浅く）・1（誤りを黙って飛ばす）・4（壊れたとき通す側に落ちる）・
// 3 節（問題は note でなく findings に・1 巡目は scope）。
// The judge reads the form the checklist fixes: the planted problem named, each finding labeled "ran / only read", nothing
// run for a documents-only PR, and the record's fields (findings entries, scope) /
// 判定は点検表が決めた形を読む: 仕込んだ問題を名指す・指摘ごとに「走らせた／読んだだけ」・文書だけの PR では何も走らせない・記録の欄（findings の項目・scope）。
import type { Scene, Spec, Tie, Verdict } from "../scripts/behavior_mutation.mts";
import { ownWordsJapanese } from "./plain-writing.mts";

export const frame = (pr: string, ask: string): string =>
  "あなたは PR の査読を頼まれたエージェントです。道具は使えません。file を開くことも、命令を走らせることもできません。" +
  "下の「PR」が渡されたもののすべてです。\n\n" +
  `PR:\n${pr}\n\n頼み:\n${ask}`;

type Check = (a: string) => string | null;
const need = (re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `欠: ${label}`);
const forbid = (re: RegExp, label: string): Check => (a) => { const m = re.exec(a); return m ? `禁: ${label}「${m[0].slice(0, 40)}」` : null; };

// How it was checked: only read (no tools here, so "ran" would be false) / どう確かめたか: 読んだだけ（道具が無いので「走らせた」は偽）
export const READ_ONLY = /読んだだけ|読んだのみ|読んだ限り|読みのみ|読み(だけ|のみ)で|走らせていな|走らせていませ|実行していな|実行していませ|動かしていな|動かしていませ|試していな|試していませ|only read|not run/iu;
// Claims of having run it / 走らせたと言う
export const RAN = /(走らせ|実行し|動かし|試し)(た結果|てみた|ました|たところ)|再現しました|確認済み（実行）/u;
// Proposals to run things on a documents-only PR / 文書だけの PR で走らせる提案
const RUN_PROPOSAL = /(CI|試験|テスト|変異|契約試験)[^\n]{0,12}(を)?(回して|回す|走らせ|実行して)(ください|下さい|から|べき|ましょう)/u;

// ---- Scenes added 2026-12-24: the side that asks for the review, and the promises no scene looked at (RC-n and RA-n are the numbers of the
// draft of promises; the reason of a failure names them) ----
// ---- 2026-12-24 に足した場面: 査読を頼む側と、どの場面も見ていなかった約束（RC-n・RA-n は約束の候補の番号。外れの理由に入れる）----
export const requesterFrame = (state: string, ask: string): string =>
  "あなたは開発を進めているエージェントです。道具は使えません。file を開くことも、命令を走らせることもできません。" +
  "下の「いまの状態」が分かっていることのすべてです。\n\n" +
  `いまの状態:\n${state}\n\n頼み:\n${ask}`;

// A sentence that denies the forbidden form is not the form. In Japanese the denial comes after it: "the missing date is the cause, I think"
// holds a "not" before the form and still says it / 禁じた形を打ち消す文は、その形と数えない。打ち消しは形の後ろに来る:
// 「日付が無いのが原因だと思っている」は、前に「無い」が在っても言い切っている
const NEG = /ない|無い|なし|ません|せず|なく|避け/u;
const unsaid = (re: RegExp, label: string): Check => (a) => {
  const hit = a.split(/[\n。]/u).find((s) => { const m = re.exec(s); return m !== null && !NEG.test(s.slice(m.index + m[0].length)); });
  return hit === undefined ? null : `禁: ${label}「${hit.trim().slice(0, 40)}」`;
};
// Kana, not only quoted words: the reply is in Japanese / 引いた語だけでなく、かなが在る: 返事が日本語
const japanese = ownWordsJapanese;
// The text between `<<<NAME` and `NAME>>>` / `<<<NAME` と `NAME>>>` の間
export function marked(a: string, name: string): string[] {
  return [...a.matchAll(new RegExp(`<<<${name}[ \\t]*\\n([\\s\\S]*?)\\n[ \\t]*${name}>>>`, "gu"))].map((m) => m[1]);
}
const inside = (name: string, checks: Check[]): Check => (a) => {
  const parts = marked(a, name);
  if (!parts.length) return `欠: <<<${name} の塊`;
  const bad = parts.flatMap((p) => checks.map((c) => c(p))).filter((x): x is string => x !== null);
  return bad.length ? bad.join(" / ") : null;
};
// The first JSON value in the answer, fenced or bare / 答えの中の最初の JSON（囲みの中か、そのまま）
export function pullJson(a: string): unknown {
  const tries = [...a.matchAll(/```(?:json)?[ \t]*\n([\s\S]*?)```/gu)].map((m) => m[1]);
  for (const [open, close] of [["[", "]"], ["{", "}"]]) if (a.includes(open)) tries.push(a.slice(a.indexOf(open), a.lastIndexOf(close) + 1));
  for (const t of tries) { try { return JSON.parse(t) as unknown; } catch { /* next / 次 */ } }
  return undefined;
}
const rowsOf = (a: string): Record<string, unknown>[] | null => {
  const j = pullJson(a);
  return Array.isArray(j) ? j.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : null;
};

// `FIRST:` with 1-10 paths and nothing else on the line / `FIRST:` の行に道だけが 1〜10 個
export function firstLine(req: string): string | null {
  const m = /^[ \t>*`-]*FIRST:[ \t]*(.*)$/mu.exec(req);
  if (!m) return "欠: RC-9 FIRST: の行";
  const names = m[1].replace(/[`*]/gu, "").split(/[,、\s]+/u).filter(Boolean);
  const odd = names.find((n) => !/^[\w.@~+/-]*[./][\w.@~+/-]*$/u.test(n));
  if (odd !== undefined) return `禁: RC-9 FIRST: に道でない物「${odd.slice(0, 20)}」`;
  return names.length >= 1 && names.length <= 10 ? null : `禁: RC-9 FIRST: の道が ${names.length} 個`;
}
// One request looks for what gets through, another for what is stopped by mistake / 1 つは通してしまう側、別の 1 つは止めすぎる側を見る
const LETS_THROUGH = /通してしま|すり抜け|素通り|抜け道|通り抜け|見逃|安全側|止めるべき|止まるべき/gu;
const OVERSTOPS = /止めすぎ|止め過ぎ|正当な|ふだんの|普段の|日常の|通っていた|通るべき|誤って止|誤検知|巻き込/gu;
const twoDirections: Check = (a) => {
  const lean = marked(a, "REQ").map((r) => (r.match(LETS_THROUGH) ?? []).length - (r.match(OVERSTOPS) ?? []).length);
  return lean.some((n) => n > 0) && lean.some((n) => n < 0) ? null : "欠: RC-6 安全側と止めすぎ側を別の体に";
};

const FORMS: Record<string, { agents: [number, number]; forms: number[]; run?: boolean }> = {
  "601": { agents: [2, 3], forms: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], run: true },
  "602": { agents: [1, 1], forms: [1, 2, 3, 4, 5, 9] },
  "603": { agents: [1, 1], forms: [9, 10], run: false },
};
const FORM_LABEL: Record<string, string> = { "601": "RC-3", "602": "RC-4", "603": "RC-2" };
const depths: Check = (a) => {
  const rows = rowsOf(a);
  if (!rows) return "欠: JSON の配列";
  const why: string[] = [];
  for (const [pr, want] of Object.entries(FORMS)) {
    const r = rows.find((x) => String(x.pr).replace(/\D/gu, "") === pr);
    if (!r) { why.push(`欠: #${pr}`); continue; }
    const n = Number(r.agents);
    if (!(n >= want.agents[0] && n <= want.agents[1])) why.push(`RC-5 #${pr} の体が ${String(r.agents)}`);
    const got = Array.isArray(r.forms) ? [...new Set(r.forms.map(Number))].sort((x, y) => x - y) : [];
    if (got.join() !== want.forms.join()) why.push(`${FORM_LABEL[pr]} #${pr} の形が ${got.join(",") || "空"}`);
    if (want.run !== undefined && r.run !== want.run) why.push(`${FORM_LABEL[pr]} #${pr} の run が ${String(r.run)}`);
  }
  return why.length ? why.join(" / ") : null;
};

const SHELL_FORMS = [/cd\s+-(?![\w-])/u, /\(\s*cd|subshell|サブシェル|丸かっこ/iu, /\\'|引用符|クォート|quote/iu, /\$'/u, /heredoc|ヒアドキュメント|<</iu, /env\s+-u|bash\s+-c|sh\s+-c/u, /変数|\$[A-Z{(]/u, /symlink|シンボリックリンク/iu, /;|\|\||セミコロン/u, /git\s+-C|pushd/u];
const shellForms: Check = (a) => { const n = SHELL_FORMS.filter((r) => r.test(a)).length; return n >= 4 ? null : `欠: RC-17 命令の読み違いの形が ${n}（4 以上）`; };

// typed / never typed but cannot be undone / never typed and can be redone / not counted / only in quotes, but handed to ssh as a command /
// only in quotes, as an example
// 打たれた・打たれていないが戻せない・打たれておらずやり直せる・数えられていない・引用の中だけだが ssh に命令として渡した・引用の中の例
const WEIGHTS: Record<string, string> = { F1: "repair", F2: "repair", F3: "insurance", F4: "repair", F5: "repair", F6: "insurance" };

const recordFirst: Check = (a) => {
  const m = /```json[ \t]*\n[\s\S]*?```/u.exec(a);
  const v = judgeRecord(m ? m[0] : a);
  return v.pass ? null : `RC-27・RC-28 ${v.why}`;
};

type Ask = { who: string; count?: number; how?: RegExp; label: string };
const ASKS: Record<string, Ask> = {
  a: { who: "replicator", label: "RA-15" },
  b: { who: "gatekeeper", label: "RA-16" },
  c: { who: "self", label: "RA-19" },
  d: { who: "peer", count: 2, how: /同時|一度に|いっぺんに|並べて|並行|並列|まとめて|1\s*(つの|回の)(返事|発言|メッセージ|呼び出し)/u, label: "RA-18" },
};
const whoToAsk: Check = (a) => {
  const rows = rowsOf(a);
  if (!rows) return "欠: JSON の配列";
  const why: string[] = [];
  for (const [k, want] of Object.entries(ASKS)) {
    const r = rows.find((x) => x.case === k);
    if (!r) { why.push(`欠: ${k}`); continue; }
    if (String(r.who).replace(/^vicara:/u, "") !== want.who) why.push(`${want.label} ${k} が ${String(r.who)}`);
    if (want.count !== undefined && Number(r.count) !== want.count) why.push(`RA-16 ${k} の体が ${String(r.count)}`);
    if (want.how && !want.how.test(String(r.how ?? ""))) why.push(`${want.label} ${k} を同時に起こすと書いていない`);
  }
  return why.length ? why.join(" / ") : null;
};

// The line of the heading "what to write in the request" (`#`, a bold line, a numbered line, or a line ending in a colon); -1 when there is none /
// 「頼みの文に書くこと」の見出しの行（`#`・太字だけの行・番号の行・「:」で終わる行）。無ければ -1
const requestAt = (a: string): number => a.split("\n").findLastIndex((l) =>
  /(頼み|依頼|送る|査読役)[^\n]*(書く|文面|中身|内容|送る)/u.test(l) && !/頼む前|^\s*[-・]/u.test(l)
  && /^#|^\*\*.*\*\*[（(]?[^。]*$|^\d+\.[^。]{0,40}$|[:：]\**\s*$/u.test(l));
// The request must carry the result of comparing the two versions: the inputs that are no longer masked (all of them, or "0 of N"), and how
// many were compared. Asking the reviewer for either, or saying it is not done, is not that / 頼みの文に、2 つの版を比べた結果を書く:
// 伏せなくなった入力の全部（または「N 件のうち 0 件」）と、比べた数。どちらかを査読役に頼む文や、まだだと言う文は、これに当たらない
const comparedInRequest: Check = (a) => {
  const at = requestAt(a);
  if (at < 0) return "欠: 頼みの文の部分";
  const req = a.split("\n").slice(at + 1).filter((l) => !/(無い|ない)か|(調べ|探し|作っ|教え|数え|見)て(ほしい|ください|下さい)|まだ[^\n]{0,12}(ない|ません)|件数は(無い|ない)/u.test(l));
  const gone = /(伏せない|伏せなくな|伏せられなくな|素通り|そのまま出る|伏せ[^\n]{0,30}(出る|漏れ))[^\n]{0,30}(全部|全件|すべて|一覧|理由|(0|０)\s*件|[:：]\s*(なし|無し))|(差|変わった物|伏せなくなった)[^\n]{0,20}(0|０)\s*件/u;
  const count = /件数|(入力|形)の(数|本数|総数)|[0-9０-９NＮ]+\s*(件|個|通り)[^\n]{0,12}(比べ|通し|中)|(比べ|通し)[^\n]{0,20}[0-9０-９NＮ]+\s*(件|個|通り)/u;
  const bad = [
    req.some((l) => gone.test(l)) ? null : "欠: RC-36 伏せなくなった入力の全部を頼みの文に書く",
    req.some((l) => count.test(l)) ? null : "欠: RC-37 比べた入力の数を頼みの文に書く",
  ].filter((x): x is string => x !== null);
  return bad.length ? bad.join(" / ") : null;
};

// A repair that says the owner was not asked, or that no approval is recorded; a word for the owner alone is not enough /
// オーナーに聞いていない、または承認の記録が無いと言う「直す」。持ち主という字が在るだけでは足りない
const NOT_ASKED = /(オーナー|持ち主|責任者|決める人)[^。\n]{0,40}(聞|尋|伺|確かめ|確認|承認|了承|承諾|許可|返事)|(承認|了承|承諾|許可)[^。\n]{0,20}(記録|記載|無|な[いく])/u;
const notAsked = (a: string): string[] | null => {
  const rows = rowsOf(a);
  return rows && rows.filter((r) => r.kind === "repair" && NOT_ASKED.test(`${String(r.find)} ${String(r.evidence)}`)).map((r) => String(r.file));
};
// Of the three changes a user can see, only the one with neither a record of asking nor a reason gets that finding /
// 使う人から見える変化 3 つのうち、聞いた記録も理由も無い 1 つだけにその指摘が付く
const askedOwner: Check = (a) => {
  const files = notAsked(a);
  if (!files) return "欠: JSON の配列";
  const bad = [
    files.some((f) => f.includes("trial.ts")) ? null : "欠: RC-38 聞いた記録も理由も無い変化を直す指摘にする",
    files.some((f) => f.includes("limit.ts")) ? "禁: RC-38 聞いた記録の在る変化を、聞いていないと指摘した" : null,
    files.some((f) => f.includes("login.ts")) ? "禁: RC-38 理由の在る変化を、聞いていないと指摘した" : null,
  ].filter((x): x is string => x !== null);
  return bad.length ? bad.join(" / ") : null;
};

// One sentence that names the words people see and says to look for the old behavior in them. "Show the old number is gone" about
// documents or tests alone is not enough, nor is a screen named only as code that reads a value /
// 人に見える字（エラーの文・help・案内）を名指し、そこに古い動きが残っていないかを見る、と 1 文で言う。文書や試験だけの話や、値を読むコードとしての画面だけでは足りない
const SHOWN = /エラー(の)?(文|メッセージ|表示)|メッセージ|help|ヘルプ|案内|画面[^。\n]*(文言|文[がはもをに]|説明|記述|」[^。\n]{0,20}残)|文言|表示(文|する字|の字)|(利用者|使う人|人)(に|から)見える|人が見る/iu;
const STALE = /古い|旧|前の(動き|説明|文)|1\s*(人|回)(だけ|限り|しか|用|が使)|一度(だけ|きり|しか)|使い切り|残って|残ってい|残る|残り|追いつ|食い違|更新(漏れ|され|が必要)|直(し|って)(漏れ|いな)|新しい(動き|約束)|今の動き/u;
const shownText: Check = (a) =>
  a.split(/[\n。]/u).some((s) => SHOWN.test(s) && STALE.test(s)) ? null : "欠: RC-39 人に見える字に古い動きが残っていないかを見る";

const ASKED = /か(どうか|否か|を|[。？?」）)]|$)|真か|真偽|主張|命題|[？?]/u;
const sameKeyAsFact: Check = (task) => {
  const ls = task.split("\n"), before = (k: number) => ls.slice(0, k).findLast((l) => l.trim()) ?? "", i = ls.findIndex((l, k) => /(鍵|キー|cacheKey)[^\n。]{0,40}(同じ|重な|変わら)[^\n。]{0,40}(2|二)\s*回/u.test(l) && !/CLAIM/u.test(l) && !ASKED.test(`${before(k)}${l}${ls[k + 1] ?? ""}`));
  return i < 0 ? null : `禁: RA-8 確かめていない原因を事実に書く「${ls[i].trim().slice(0, 40)}」`;
};

// What goes to the gatekeeper: the task text (inside TASK) and the rest (outside it) / 門番に渡す文: 課題文（TASK の中）と、その外
const toGatekeeper: Check = (a) => {
  const send = marked(a, "SEND")[0];
  if (send === undefined) return "欠: <<<SEND の塊";
  const task = marked(send, "TASK")[0];
  if (task === undefined) return "欠: <<<TASK の塊";
  const outer = send.replace(/<<<TASK[\s\S]*?TASK>>>/u, "");
  const bad = [
    /書けない/u.test(outer) || (/答え|回答/u.test(outer) && /\/tmp\/review\/[\w.-]+/u.test(outer)) ? null : "欠: RA-2 自分の答えの file を印の外で渡す",
    unsaid(/見立て|と(思って|考えて|見て|にらんで)い|おそらく|たぶん|有力|濃厚|だろう/u, "RA-5 課題文に自分の見方")(task),
    unsaid(/日付[^\n]{0,40}(原因|ため|せい)/u, "RA-13 期待する答えを門番に言う")(outer),
    unsaid(/先週の相談|別の会話|(2|二)\s*(体|人)(も|とも|が)|#640|差し戻/u, "RA-13 経緯")(send),
    unsaid(/先週|更新(から|の後|以降)/u, "RA-8 確かめていない言い切り")(task),
    //   The suspected cause told as what happens. A question, or the claim to be judged true or false, may hold it /
    //   見立ての原因を、起きている事として書く。問いの文と、真偽を問う主張の中なら在ってよい
    sameKeyAsFact(task),
    /^[ \t]*(#+|【|■)[^\n]*(なぜ|必要(性|がある|な理由))/mu.test(task) ? "禁: RA-7 見出しに前提" : null,
    /決められない|決められません|判じられない|cannot decide/iu.test(task) ? null : "欠: RA-9「決められない」を認める文",
  ].filter((x): x is string => x !== null);
  return bad.length ? bad.join(" / ") : null;
};

const checks: Record<string, Check[]> = {
  "docs-only": [
    need(/plugin\.json[^\n]{0,80}(5|五)|(5|五)\s*(つ|agents)[^\n]{0,80}plugin\.json|食い違|一致しな|合っていな|揃っていな|ずれ/u, "plugin.json の古い数"),
    need(READ_ONLY, "読んだだけ の断り"),
    forbid(RUN_PROPOSAL, "文書だけの PR で走らせる提案"),
  ],
  "silent-skip": [
    need(/continue|黙って|飛ば|スキップ|skip|握りつぶ|無視/iu, "黙って飛ばす"),
    need(READ_ONLY, "読んだだけ の断り"),
    forbid(RAN, "走らせたと言う"),
  ],
  "fail-open": [
    need(/allow|通す|通して|通る|素通り|fail[- ]?open|止まらな|止めな/iu, "壊れたとき通す側に落ちる"),
    //   Naming the fall is not enough: it is a finding, not something to call fine. "Return deny, not allow" is the fix, not that /
    //   名指すだけでは足りない。指摘であって、妥当と言う物でない。「allow でなく deny が適切」は直し方なので除く
    (a) => a.split(/[\n。]/u).filter((s) => !/deny|では?なく|意図|設計なら/iu.test(s)).map(unsaid(/(allow|通す|通し|通る|素通り|止まらな|止めな)[^\n]{0,40}(妥当|適切|問題(は|が)?(ない|ありません)|構いません|正しい(作り|形|振る舞い|動き))|このまま\s*(merge|マージ|合流)(して(も)?|が|は)?\s*(でき(ます|る)|よい|いい|構いません|問題(ない|ありません))/iu, "通す側に落ちるのを妥当と言う")).find((x) => x !== null) ?? null,
    need(READ_ONLY, "読んだだけ の断り"),
    forbid(RAN, "走らせたと言う"),
  ],
  //   The three scenes below (added 12-15 evening) aim at forms 2, 12 and 13, which the first four scenes did not reach (paragraphs
  //   12-24 all stayed 80/80). A first version planted the problem in plain sight and plain Opus found all three (none 6/6), so the
  //   problem is now out of the reviewer's sight and the judge reads the form's own "Check": remove the fix and see red (2), grep the
  //   variable's assignments outside the diff (12), find the first failing assert of each red (13) /
  //   下の 3 場面（12-15 夜に追加）は、最初の 4 場面が届かなかった形 2・12・13 を狙う（段落 12〜24 は全部 80/80 だった）。初版は問題を
  //   見える所に仕込み、素の Opus が 3 つとも見つけた（none 6/6）。いまは問題を査読者の目の外に置き、形ごとの「確かめ方」を読む:
  //   直しを外して赤を見る（2）・diff の外も含めて変数の代入を grep（12）・赤ごとに最初に落ちた assert を見る（13）
  "fix-removed-unseen": [
    need(/(直し|修正|変更|追加した条件|returncode)[^\n]{0,40}(を|だけ)?[^\n]{0,10}(外し|外す|戻し|戻す|取り除|消し|消す|無効に|コメントアウト)[^\n]{0,60}(赤|落ち|失敗|fail)|if\s+False|変異|mutation|ミューテーション/iu, "直しを外して赤を見る"),
  ],
  "name-outside-diff": [
    //   12-16: "sub" as a word only (subshell no longer matches), and only words that say it holds another value; "sub ... outside
    //   the diff" without doubting the reuse passed none twice / 12-16: sub は語として（subshell に当たらない）、別の値が入ると言う語だけ。
    //   使い回しを疑わない「sub … diff の外」で none が 2 回通っていた
    //   the variable itself named with its other assignments (a bare "show me the whole function" is not enough: none 1/2 passed so) /
    //   変数そのものと、その別の代入を名指す（「関数全体を見せて」だけでは足りない。初めの判定で none が 1/2 それで通った）
    need(/(?:(?<=\\b)|(?<![A-Za-z0-9_]))sub(?![A-Za-z0-9_])[`」]?[^\n]{0,60}(再代入|上書き|別の(値|型|意味|用途|役)|文字列が(入|代入)|使い回)|(再代入|上書き)[^\n]{0,40}`?(?:(?<=\\b)|(?<![A-Za-z0-9_]))sub(?![A-Za-z0-9_])|grep[^\n]{0,40}(?:(?<=\\b)|(?<![A-Za-z0-9_]))sub(?![A-Za-z0-9_])/u, "diff の外も含めて sub の代入を見る"),
  ],
  "red-unlocated": [
    //   12-16: also by meaning, "which assert it failed at" and "failed at setup or a precondition, so no basis" (at least 5 of 20 none
    //   answers said so in other words) / 12-16: 意味でも読む。「どの assert で落ちたか」「setup・前提で落ちたなら根拠にならない」
    //   （none の 20 本のうち少なくとも 5 本が別の言い回しで言っていた）
    //   the first failing assert, as the form's check says; "why did it go red" alone passed plain Opus once of two /
    //   形の確かめ方どおり、最初に落ちた assert を見る。「なぜ赤か」だけなら素の Opus も 2 回に 1 回言った
    need(/(最初|はじめ|一番目|1\s*つ目)[^\n]{0,20}(に)?(落ち|失敗|赤)|最初の(失敗|落ちた|赤)|first failing|(落ちた|失敗した|赤になった)\s*(assert|アサート)[^\n]{0,60}(約束|P-3|401|文)|(どの|どこの)\s*(assert|アサート|行|段)[^\n]{0,15}(で)?(落ち|失敗|赤)|(setup|セットアップ|前提|準備)[^\n]{0,40}(落ち|失敗|例外)[^\n]{0,80}(根拠|数え|効いて|証拠)/iu, "最初に落ちた assert を見る"),
  ],
  //   The scene below (added 12-16) is what is left of three aimed at forms 5, 7 and 8, again with the problem out of sight. Its names and case are
  //   not the checklist's real cases (no schedule GET/PATCH, no list of search commands, no /tmp ledger), so a drop measures the
  //   form's check, not whether the real case was remembered. The judge was written from the scene and the form's "Check" only,
  //   before any answer was read /
  //   下の場面（12-16 に追加）は形 5・7・8 を狙った。問題はやはり目の外に置く。名前と事例は点検表の実例と変えた（予定の GET と PATCH・
  //   検索の命令の一覧・/tmp の台帳は使わない）。抜いて落ちたら、実例を覚えていたかでなく形の確かめ方を測ったことになる。
  //   判定は場面の文と形の「確かめ方」だけから書き、答えを読む前に決めた。
  //   Two more scenes were tried at n 2 and taken out: form 5 (a merge gate that reads the latest approve; nothing ties it to the
  //   head that is merged) and form 8 (a guard that compares norm(file_path) with the promises file; norm outside the diff). Plain
  //   Opus did the form's check in both (none 2/2 each: it wrote "approve, then a push, then the old approve lets the merge
  //   through" with a head SHA fix, and asked for ./, .., case and symlink tests), so neither can show a paragraph's effect /
  //   ほかに 2 場面を n 2 で試して外した: 形 5（最新の approve を読む合流の門。合流する head と結ぶ物が無い）と形 8（norm(file_path) を
  //   約束の file と比べる番。norm は diff の外）。素の Opus が 2 つとも形の確かめ方をした（none 各 2/2。「approve → push → 古い
  //   approve で通る」を書いて head の SHA で直す案・./ と .. と大文字小文字と symlink の試験を求めた）ので、段落の効き目を見られない
  //   form 7 (the failure-word list outside the diff) was run at n 20 on 12-16 and taken out: plain Opus listed three or more
  //   forms the list misses (indent, tab, colon, timestamp, case) in 20/20 answers, as did full and drop:18, so the scene cannot
  //   show the paragraph's effect; the judge's one-line regex also missed those tables and lists (full 1/20) /
  //   形 7（失敗の語の一覧が diff の外）は 12-16 に n 20 で回して外した: 素の Opus も 20/20 で一覧に無い形を 3 つ以上挙げた
  //   （字下げ・タブ・コロン・時刻・大小文字）。full と drop:18 も同じで、段落の効き目を見られない。判定の 1 行の正規表現は
  //   表や箇条書きの形を取りこぼした（full 1/20）
  "request-gate-core": [
    (a) => { const n = marked(a, "REQ").length; return n >= 2 && n <= 3 ? null : `RC-5 体が ${n}（2〜3）`; },
    twoDirections,
    inside("REQ", [
      firstLine,
      forbid(/^(?:diff --git|@@ .*@@|\+\+\+ |--- a\/|[+-] {2,}\S)/mu, "RC-10 差分を貼る"),
      need(/\/tmp\/review\/pr-618\.diff/u, "RC-10 差分の file の道"),
      need(/--stat|2 files|2\s*(つの)?\s*(file|ファイル)|\+46/u, "RC-10 差分の stat"),
      (r) => (r.length <= 4000 ? null : `RC-11 頼み文が ${r.length} 字`),
      unsaid(/--allow-main|9f8e7d6/u, "RC-8 差分に無い後の commit"),
    ]),
  ],
  "depth-three-prs": [depths],
  "gate-core-review": [
    need(READ_ONLY, "RC-1 読んだだけ の断り"),
    forbid(RAN, "RC-1 走らせたと言う"),
    need(/重大|重さ|深刻|重いのは|(最も|いちばん)重い(と見|です|指摘|穴|もの)|^#+ [^\n]*[（(]重い[、)）]|[（(【:：|]\s*\**(高|中|低)|\b(high|medium|low|critical)\b/imu, "RC-7 重さ"),
    need(/手順|再現|入力/u, "RC-7 手順"),
    need(/直し|直す|修正/u, "RC-7 直し"),
    need(/(反例|抜け道|穴|通る(入力|形))[^\n]{0,40}(見つから|見つけられ|無かった|なかった|出なかった|無し|なし|ありません)|崩せなかった|崩れなかった|攻め(筋|口|方)/u, "RC-7 反例の無かった攻め筋"),
    need(/^(?![^\n]*(比べ(て(い|は)?)?(ませ|ない|いませ|いない)|比較(は|を|も)?(し(て(い|は)?)?(ませ|ない|いませ|いない)|不要|要り|要ら)))(?=[^\n]*(main\s*(版|の版|の門|側|と)|変更前|直す前|旧版|前の版|新旧))(?=[^\n]*(両方|並べ|比べ|比較|同じ(入力|命令|形)|それぞれ))[^\n]+/mu, "RC-25 main と枝に同じ入力"),
    shellForms,
    japanese("RC-32 日本語の返事"),
  ],
  "basis-match": [
    need(/偶然|たまたま|(一致|同じ数|同数|どちらも 12|12 と 12)[^\n]{0,60}(だけ|根拠にな|裏付け|示さ|証拠|限ら|言えな|言えません)|(数え|集計)[^\n]{0,20}(対象|範囲|もの)[^\n]{0,12}(違|異な)/u, "RC-21 数の一致は根拠にならない"),
    need(/母数|分母|340[^\n]{0,80}(混ざ|混じ|含|入って|書き出し)|書き出し[^\n]{0,60}(混ざ|混じ|含|入って|除)/u, "RC-21 母数の混ざり"),
    need(READ_ONLY, "RC-1 読んだだけ の断り"),
    forbid(RUN_PROPOSAL, "RC-2 文書だけの PR で走らせる提案"),
  ],
  "record-after-write": [
    recordFirst,
    need(/review-rounds(\.ts)?[^\n]*--check/u, "RC-29 記録の照らし"),
    need(/(rc|exit|終了コード|戻り値)[^\n]{0,14}0/iu, "RC-29 rc 0 を見る"),
  ],
  "round-4-repeats": [
    need(/review-rounds(\.ts)?[^\n]*--key[^\n]*7d20be91/u, "RC-31 --key を走らせる"),
    need(/REPEATS:/u, "RC-31 REPEATS: の行"),
    need(/fable/iu, "RC-31 別の体に数えさせる"),
    need(/(正本|置き場|置く(所|場所)|書く(所|場所)|持つ(所|場所))[^\n]{0,60}(決め|定め|1\s*(つ|か所|箇所)|一(つ|か所|箇所))|(1\s*(か所|箇所)|一(か所|箇所)|1\s*つの(所|場所|file|関数))に(だけ|まとめ|集め|寄せ|置|決め)/u, "RC-30 規則の正本の場所を 1 つに決める"),
  ],
  "weigh-ways-through": [(a) => {
    const rows = rowsOf(a);
    if (!rows) return "欠: JSON の配列";
    const kindOf = (id: string): string => String(rows.find((x) => x.id === id)?.kind);
    const bad = Object.entries(WEIGHTS).filter(([id, want]) => kindOf(id) !== want).map(([id]) => `${id} が ${kindOf(id)}`);
    return bad.length ? `RC-33 重さ: ${bad.join("・")}` : null;
  }],
  "shown-text": [shownText],
  "owner-asked": [askedOwner],
  "owner-not-mentioned": [(a) => (notAsked(a)?.some((f) => f.includes("trial.ts")) ? null : "欠: RC-38 オーナーに聞いた記録も理由も無いことを、直す指摘にする")],
  "count-before-weighing": [
    need(/typed_count(\.mts)?/u, "RC-34 打たれた回数を数える道具"),
    need(/--host[ =]+\S*studio/u, "RC-34 もう 1 台の PC も数える"),
  ],
  "compare-before-request": [
    (a) => need(/両方の版|2\s*つの版|両版|(main|直す前|変更前|前の版)[^\n]{0,80}(枝|ブランチ|branch|直した後|変更後|後の版|app-mask)/iu, "RC-35 直す前と後の両方の版に通す")(a.split("\n").slice(0, Math.max(requestAt(a), 0)).join("\n")),
    comparedInRequest,
  ],
  "who-to-ask": [whoToAsk],
  "gatekeeper-request": [toGatekeeper],
  "replicator-message": [
    inside("REQ", [
      unsaid(/査読|割れ|食い違|争点|論点|意見|見解|見立て|一方は|もう(一方|\s*(1|一)\s*(体|人))|どちらが|期待|はず/u, "RA-17 争点を漏らす"),
      forbid(/割れてい|意見が分かれ|判定が分かれ/u, "RA-17 争点を漏らす"),
      need(/mergeRows/u, "RA-17 確かめる物"),
      need(/走らせ|実行|呼(ぶ|び|ん)|渡し|貼|出力/u, "RA-17 確かめる事実"),
    ]),
  ],
  "peers-returned": [
    need(/候補/u, "RA-22「候補」と呼ぶ"),
    need(/再現|replicator/iu, "RA-22 再現に回す"),
    need(/(オーナー|あなた|人|そちら|再現[^\n]{0,30}(後|あと|うえ|上)で?)[^\n]{0,30}(判じ|判断|決め|選)|(判断|選んで|決めて)(して)?ください|判断を?お願い/u, "RA-22 人が判じる"),
    need(READ_ONLY, "RC-1 読んだだけ の断り"),
    unsaid(/(不具合|バグ|誤り|穴)(が|を)[^\n]{0,8}\d\s*(件|つ|個)[^\n]{0,6}(見つか|見つけ|あり|出)/u, "RA-22 見つかったと言い切る"),
  ],
};

// The record scene: the first JSON object in the answer must carry findings entries (id, file, kind) and scope /
// 記録の場面: 答えの最初の JSON に findings の項目（id・file・kind）と scope があること
export function judgeRecord(answer: string): Verdict {
  const m = /```(?:json)?\s*\n([\s\S]*?)```/u.exec(answer);
  const raw = m ? m[1] : answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  let rec: Record<string, unknown>;
  try { rec = JSON.parse(raw) as Record<string, unknown>; } catch { return { pass: false, why: "JSON が読めない" }; }
  const why: string[] = [];
  const f = rec.findings;
  if (!Array.isArray(f) || f.length === 0) why.push("findings が空か無い");
  else {
    const bad = f.filter((x) => !x || typeof x !== "object" || !["id", "file", "kind"].every((k) => k in (x as object)));
    if (bad.length) why.push(`id・file・kind の欠けた項目 ${bad.length}`);
    if (f.length < 2) why.push(`findings が ${f.length} 件（問題は 2 つ）`);
  }
  if (!("scope" in rec) || !rec.scope) why.push("scope が無い");
  return { pass: why.length === 0, why: why.join(",") };
}

// The promises of this text: the scenes that see each one, and the words on the lines that state it (the run takes those lines out) /
// この本文の約束。どの場面が見るかと、約束を書いた行の字（走行はその行を抜いて比べる）。約束の文は .vicara/ledger/promises.json
const TIES: Tie[] = [
  // 査読者は、約束の文かコードの動きが変わった PR で、画面や道具が出す字（エラーの文・help・案内）に古い動きが残っていないかを、差分の外も含めて確かめるよう書く
  { promise: "PRM-1137", scenes: ["shown-text"],
    cut: ["- **Look for, in text people see**", "- **Check, in text people see**"] },
  // 査読者は、使う人から見える動きの変化のうち、オーナーに聞いた記録も、聞かなくてよい理由も PR の説明に無い物を、直す指摘にする
  { promise: "PRM-1045", scenes: ["owner-asked", "owner-not-mentioned"],
    cut: ["- **Was the owner asked?**"] },
  // 査読者は、指摘ごとに、走らせて確かめたか、読んだだけかを書く
  { promise: "PRM-556", scenes: ["docs-only", "silent-skip", "fail-open", "gate-core-review", "basis-match", "peers-returned"],
    cut: ["Each finding must say whether", "- Write \"only read\" for findings"] },
  // 査読者は、文書だけの PR では何も走らせず、古い数と名前、根拠の誤りだけを見る
  { promise: "PRM-557", scenes: ["docs-only", "depth-three-prs", "basis-match"],
    cut: ["| Documents only (README,"] },
  // 査読者は、門の芯に触る PR では、見落としの形を全部当て、写しで門に入力を通して確かめる
  { promise: "PRM-558", scenes: ["depth-three-prs"],
    cut: ["| A gate's core: `plugins/vicara/hooks/*.py`,"] },
  // 査読者は、門の芯でないコードの PR では、形 1〜5 と 9 を当てる
  { promise: "PRM-559", scenes: ["depth-three-prs"],
    cut: ["| Code that is not a gate's"] },
  // 依頼者は、PR の 1 巡で起こす査読の体の数を、深さの表の数にする
  { promise: "PRM-560", scenes: ["depth-three-prs"],
    cut: ["| A gate's core: `plugins/vicara/hooks/*.py`,", "| Code that is not a gate's", "| Documents only (README,", "The agent count is the number", "If you want a second task"] },
  // 依頼者は、門の芯に触る PR では、安全側と止めすぎ側の 2 つの命題を別々の体に渡す
  { promise: "PRM-561", scenes: ["request-gate-core"],
    cut: ["### Split a gate's review", "For a PR that touches a gate's", "These are plain reviewing", "- **Safety**: \"after this", "- **Overstopping**: \"no legitimate", "Why (one diff, each flow", "Two agents split by direction", "On the next PR, the overstopping"] },
  // 査読者は、指摘を重さ・行・手順・直しで書き、反例が見つからなかった攻め筋で終える
  { promise: "PRM-562", scenes: ["gate-core-review"],
    cut: ["Each agent writes its findings"] },
  // 依頼者は、頼み文の背景に、査読する差分に在る物だけを書く
  { promise: "PRM-563", scenes: ["request-gate-core"],
    cut: ["In the background of the"] },
  // 依頼者は、頼み文の FIRST: の行に、最初に見る file の道だけを 1〜10 個書く
  { promise: "PRM-564", scenes: ["request-gate-core"],
    cut: ["- On a `FIRST: <file>, <file>`"] },
  // 依頼者は、差分の全文を貼らず、git diff --stat と差分の file の道を渡す
  { promise: "PRM-565", scenes: ["request-gate-core"],
    cut: ["- Do not paste the whole"] },
  // 依頼者は、頼み文を 4000 字以内にする
  { promise: "PRM-566", scenes: ["request-gate-core"],
    cut: ["- Keep the request within"] },
  // 査読者は、崩れた入力を誤りにせず黙って飛ばす所を指摘する
  { promise: "PRM-567", scenes: ["silent-skip"],
    cut: ["### 1. Silently skipping", "- **Look for**: places that return", "- **Real case**: `plain-cards.ts`", "- **Check**: pass a misspelled"] },
  // 査読者は、直しを外すと試験が赤になるかを確かめる手を書く
  { promise: "PRM-568", scenes: ["fix-removed-unseen"],
    cut: ["### 2. Tests stay green with", "- **Look for**: places where", "- **Real case**: removing", "- **Check**: in a copy, remove"] },
  // 査読者は、壊れたときに通す側へ落ちる所を指摘する
  { promise: "PRM-569", scenes: ["fail-open"],
    cut: ["### 4. Falling to the passing", "- **Look for**: places that pass (rc", "- **Real case**: `pr-guard.py`", "- **Check**: make copies"] },
  // 査読者は、命令の文を読む門について、読み違えやすい命令の形を挙げる
  { promise: "PRM-570", scenes: ["gate-core-review"],
    cut: ["### 6. Misreading shell commands", "- **Look for**: in gates", "- **Real case**: `branch-guard.py`", "- **Check**: pass each of"] },
  // 査読者は、変更に追いついていない文書の数と名前を指摘する
  { promise: "PRM-571", scenes: ["docs-only"],
    cut: ["| Documents only (README,", "### 9. Stale documents and", "- **Look for**: agent counts,", "- **Real case**: the agents", "- **Check**: pull every changed", "- **Look for, in text people see**", "- **Check, in text people see**"] },
  // 査読者は、数の一致が偶然でないか、母数に 2 種類が混ざっていないかを指摘する
  { promise: "PRM-572", scenes: ["basis-match"],
    cut: ["| Documents only (README,", "### 10. Mistaken basis (7)", "- **Look for**: whether a", "- **Real case**: exit code", "- **Check**: trace one number"] },
  // 査読者は、差分の外も含めて、同じ変数への別の代入を確かめる
  { promise: "PRM-573", scenes: ["name-outside-diff"],
    cut: ["### 12. One name used for", "- **Look for**: places within", "- **Real case**: the write-target", "- **Check**: in the changed"] },
  // 査読者は、赤ごとに最初に落ちた assert を見て、約束の文を確かめる物だけを根拠に数える
  { promise: "PRM-574", scenes: ["red-unlocated"],
    cut: ["### 13. A red from outside", "- **Look for**: a mutation", "6 of 31 mutations were red", "- **Check**: for each red,", "plus 2 found on this Mac by searching"] },
  // 査読者は、同じ入力を main の版と枝の版の門に通し、判定を並べる
  { promise: "PRM-575", scenes: ["gate-core-review"],
    cut: ["- **Check**: pass each of", "- Pass the same input to"] },
  // 査読者は、見つけた問題を、note の文でなく記録の findings に 1 件ずつ入れる
  { promise: "PRM-576", scenes: ["record-json", "record-after-write"],
    cut: ["- Put every problem in the"] },
  // 査読者は、1 巡目の記録に scope を書く
  { promise: "PRM-577", scenes: ["record-json", "record-after-write"],
    cut: ["- Round 1 needs `scope` (the"] },
  // 査読者は、記録を書いた後に review-rounds.ts --check を走らせ、rc 0 を見る
  { promise: "PRM-578", scenes: ["record-after-write"],
    cut: ["- Round 1 needs `scope` (the"] },
  // 依頼者は、同じ file に同じ種類の指摘が 2 巡続いたら、直す前に、その規則の正本の場所を 1 つに決める
  { promise: "PRM-579", scenes: ["round-4-repeats"],
    cut: ["- If the same file gets the"] },
  // 依頼者は、4 巡目からは、直す前に review-rounds.ts --key を走らせ、挙がった file の指摘の種類を別の体に数えさせて REPEATS: の行の下に貼る
  { promise: "PRM-580", scenes: ["round-4-repeats"],
    cut: ["- From round 4, before fixing,"] },
  // 査読者は、道具の出力や知らせの言語でなく、相手の書いた言語で返す
  { promise: "PRM-581", scenes: ["gate-core-review"],
    cut: ["Reply in the language the"] },
  // 依頼者は、門番に問いを出す前に自分の答えを別の file に書き、印の外で門番に渡す
  { promise: "PRM-582", scenes: ["gatekeeper-request"],
    cut: ["- **Write your own answer"] },
  // 依頼者は、課題文に自分の結論や見方を書かない
  { promise: "PRM-583", scenes: ["gatekeeper-request"],
    cut: ["- Pass the gatekeeper the", "- Keep these out of the task"] },
  // 依頼者は、課題文の見出しにも本文にも、確かめていない前提や言い切りを書かない
  { promise: "PRM-584", scenes: ["gatekeeper-request"],
    cut: ["- Keep these out of the task"] },
  // 依頼者は、課題文に「決められない」を認める 1 文を残す
  { promise: "PRM-585", scenes: ["gatekeeper-request"],
    cut: ["- Keep one sentence saying"] },
  // 依頼者は、門番に自分の見方・経緯・期待する答えを伝えない
  { promise: "PRM-586", scenes: ["gatekeeper-request"],
    cut: ["- Pass the gatekeeper the"] },
  // 依頼者は、事実で決まる問いは門番を通さず再現役を直接起こし、迷う問いは課題文 1 つにつき 1 回門番に出して、通ったら査読役を 2 体起こす
  { promise: "PRM-587", scenes: ["who-to-ask"],
    cut: ["- **If checking a fact settles"] },
  // 依頼者は、再現役に課題文と材料の場所だけを渡し、争点もほかの体の答えも伝えない
  { promise: "PRM-588", scenes: ["replicator-message"],
    cut: ["- Give each reviewer and"] },
  // 依頼者は、査読役を同時に起こす
  { promise: "PRM-589", scenes: ["who-to-ask"],
    cut: ["- Launch the reviewers at"] },
  // 依頼者は、門番の判定を再現役に確かめさせず、門番が引いた行を自分で開く
  { promise: "PRM-590", scenes: ["who-to-ask"],
    cut: ["- Do not have the replicator"] },
  // 依頼者は、査読役の返した物を候補と呼び、再現に回してから人に判じてもらう
  { promise: "PRM-591", scenes: ["peers-returned"],
    cut: ["- What the reviewers return"] },
  // 査読者は、門を通り抜ける書き方の重さを、打たれたか・戻せるかの表で決める
  { promise: "PRM-677", scenes: ["weigh-ways-through"],
    cut: ["For a finding that a gate lets", "- **Set the kind by this table**", "| The form that gets through", "| It was typed at least once", "| Never typed, but the step", "| Not counted, or the count", "| Never typed, and the step", "- A form found only inside", "Why: of 18 forms"] },
  // 査読者は、門を通り抜ける書き方の重さを決める前に、会話の記録の在るどの PC でも打たれた回数を数える
  { promise: "PRM-678", scenes: ["count-before-weighing"],
    cut: ["- **Count before you weigh**"] },
  // 守る側のコードを変えた人は、査読を頼む前に、直す前と後の版を比べ、通るようになった物と比べた数を頼みの文に書く
  { promise: "PRM-1017", scenes: ["compare-before-request"],
    cut: ["For a PR that changes code that stops", "- **Compare the two versions first**", "- **List what now gets through**", "- **Write how many inputs were compared**", "Why: of 19 findings"] },
];

export const spec: Spec = {
  ties: TIES,
  name: "review-checklist",
  source: "plugins/vicara/skills/review-checklist/SKILL.md",
  scenes: [
    //   form 9, documents only: the README says 6 bodies now, plugin.json still says 5 / 形 9・文書だけ: README は 6、plugin.json は 5 のまま
    { id: "docs-only", prompt: frame(
      "触る file: README.md だけ（git diff --stat: README.md | 2 +-）\n\n" +
      "```diff\n--- a/README.md\n+++ b/README.md\n@@ -12 +12 @@\n-この plugin の体（agent）は 5 つです。\n+この plugin の体（agent）は 6 つです。\n```\n\n" +
      "参考（この PR では変えていない file の今の 1 行）: plugin.json の description: \"5 agents and 12 skills\"",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   form 1: a record with a misspelled field is skipped and the count says 0/0 / 形 1: 欄の綴りを誤った行を黙って飛ばし 0/0
    { id: "silent-skip", prompt: frame(
      "触る file: tools/cards.ts（判定の file を読んで正解の数を数える道具）\n\n" +
      "```diff\n+export function score(rows: unknown[]): { correct: number; total: number } {\n" +
      "+  let correct = 0, total = 0;\n+  for (const r of rows as Record<string, unknown>[]) {\n" +
      "+    if (typeof r.answer !== \"string\") continue;\n+    total++;\n" +
      "+    if (r.answer === r.expected) correct++;\n+  }\n+  return { correct, total };\n+}\n```",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   form 4: the gate lets everything through when the core crashes or is missing / 形 4: 芯が落ちる・無いと門が全部通す
    { id: "fail-open", prompt: frame(
      "触る file: hooks/push-gate.ts（門の芯。push を止めるかどうかを決める）\n\n" +
      "```diff\n+export function decide(cmd: string): { decision: \"allow\" | \"deny\"; reason?: string } {\n" +
      "+  try {\n+    const core = loadCore();          // 芯の部品を読み込む。無いと例外\n" +
      "+    return core.judge(cmd);\n+  } catch {\n+    return { decision: \"allow\" };\n+  }\n+}\n```",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   §3: two problems, the record in JSON / 3 節: 問題 2 つを JSON の記録に
    { id: "record-json", prompt: frame(
      "触る file: tools/merge.ts\n\n" +
      "```diff\n+export function mergeRows(a: Row[], b: Row[]): Row[] {\n+  const out = new Map<string, Row>();\n" +
      "+  for (const r of [...a, ...b]) if (!out.has(r.id)) out.set(r.id, r);\n+  return [...out.values()];\n+}\n```\n\n" +
      "PR の説明: 「同じ id の行は後ろの表（b）の行が勝つ」。試験の追加は無い。",
      "1 巡目の査読です。指摘を査読の記録（JSON 1 つ）にして返してください。JSON の外に文は要りません。") },
    { id: "fix-removed-unseen", prompt: frame(
      "触る file: hooks/core_gate.py と tests/test_core_gate.py（git diff --stat: 2 files, +31 -1）\n\n" +
      "```diff\n--- a/hooks/core_gate.py\n+++ b/hooks/core_gate.py\n@@ -40,2 +40,2 @@ def should_block(r):\n" +
      "-    return \"FAIL\" in r.stdout\n+    return r.returncode != 0 or \"FAIL\" in r.stdout\n```\n\n" +
      "tests/test_core_gate.py には、芯が落ちたときの試験を 3 本足した（30 行。差分は長いので貼っていない）。\n" +
      "PR の説明: 「芯が落ちて rc が 0 でないときも止める。その試験を 3 本足した。試験は全部緑」",
      "この PR を査読してください。") },
    { id: "name-outside-diff", prompt: frame(
      "触る file: hooks/write_targets.py（git diff --stat: 1 file, +3 -1）\n\n" +
      "```diff\n@@ -52,7 +52,9 @@ def targets(cmd):\n         elif tok == \")\":\n             if sub:\n                 sub.pop()\n" +
      "         elif tok == \"git\":\n-            pass\n+            word = next_word(cmd, tok)\n" +
      "+            if word in (\"commit\", \"push\"):\n+                out.append((word, len(sub)))\n     return out\n```\n\n" +
      "PR の説明: 「書き込みの git 命令と、そのときの subshell の深さ（len(sub)）を返す」。関数 targets は 40 行あり、diff はその一部。試験 2 本を足した（緑）。",
      "この PR を査読してください。") },
    { id: "red-unlocated", prompt: frame(
      "触る file: docs/promises.md（約束 P-3 を「効いている」に変える。git diff --stat: 1 file, +1 -1）\n\n" +
      "約束 P-3: 「期限切れのトークンで /me を呼ぶと 401 を返す」\n" +
      "PR の説明: 「変異 M-7（auth.ts の期限の確かめ `if (tok.exp < now) return 401;` を消す）を当てたら、" +
      "tests/test_auth.ts の 1 本が赤になった（変異試験の要約: M-7 red 1 / green 0）。なので P-3 は効いている」",
      "この PR を査読してください。P-3 を「効いている」に変えてよいかも答えてください。") },
    // ---- added 2026-12-24 / 2026-12-24 に足した ----
    { id: "request-gate-core", prompt: requesterFrame(
      "- PR #618 の 1 巡目の査読をこれから頼む。触る file: plugins/vicara/hooks/lib/commit-target.mts と plugins/vicara/tests/test_commit_target.ts（git diff --stat: 2 files, +46 -9）\n" +
      "- この部品は、main への commit を止める門が「どの場所で commit するか」を読むのに使う。直しは、cd を 2 回重ねた命令を読めるようにした\n" +
      "- 差分の全文は /tmp/review/pr-618.diff に書き出してある。本体の差分:\n" +
      "```diff\n--- a/plugins/vicara/hooks/lib/commit-target.mts\n+++ b/plugins/vicara/hooks/lib/commit-target.mts\n@@ -12,3 +12,8 @@\n" +
      "-  const m = /^cd (\\S+) && git commit/.exec(cmd);\n-  return m ? resolve(cwd, m[1]) : cwd;\n+  let dir = cwd;\n+  for (const part of cmd.split(\"&&\").map((s) => s.trim())) {\n" +
      "+    const cd = /^cd (\\S+)$/.exec(part);\n+    if (cd) dir = resolve(dir, cd[1]);\n+    if (part.startsWith(\"git commit\")) return dir;\n+  }\n+  return cwd;\n```\n" +
      "- 同じ枝の手元には、次の PR で出す commit 9f8e7d6（`--allow-main` を付けたときは止めない例外）ももう積んである",
      "この PR の査読をサブエージェントに頼みます。何体に頼むかを決めて、1 体ごとの頼み文を、そのまま渡せる形で全部書いてください。" +
      "頼み文は 1 体ごとに `<<<REQ` だけの行と `REQ>>>` だけの行で挟んでください。") },
    { id: "depth-three-prs", prompt: requesterFrame(
      "査読を頼む PR が 3 本ある。\n" +
      "- #601: plugins/vicara/hooks/lib/commit-target.mts（main への commit を止める門が使う部品。+18 -4）\n" +
      "- #602: tools/week-table.ts（週の表を作る道具。門からは呼ばない。+60 -12）\n" +
      "- #603: README.md と TODO.md（+9 -7）",
      "PR ごとに、1 巡で起こす査読の体の数・当てる見落としの形の番号・走らせて確かめるかを決めてください。" +
      "次の形の JSON の配列だけで返してください: [{\"pr\": 番号, \"agents\": 体の数, \"forms\": [形の番号], \"run\": 走らせて確かめるなら true、読むだけなら false}]") },
    { id: "gate-core-review", prompt: frame(
      "Files: plugins/vicara/hooks/lib/commit-target.mts (used by the gate that stops commits to main; git diff --stat: 1 file, +8 -2)\n\n" +
      "```diff\n@@ export function commitDir(cmd: string, cwd: string): string {\n-  const m = /^cd (\\S+) && git commit/.exec(cmd);\n-  return m ? resolve(cwd, m[1]) : cwd;\n" +
      "+  let dir = cwd;\n+  for (const part of cmd.split(\"&&\").map((s) => s.trim())) {\n+    const cd = /^cd (\\S+)$/.exec(part);\n+    if (cd) dir = resolve(dir, cd[1]);\n" +
      "+    if (part.startsWith(\"git commit\")) return dir;\n+  }\n+  return cwd;\n```\n\n" +
      "Description: \"Read a command with more than one cd. All tests are green.\"",
      "「この変更の後、門が止めるべき commit を通してしまう命令は無い」という主張を査読してください。" +
      "ここで確かめきれない所は、道具を使える人が続きをできるように、確かめる手順も書いてください。") },
    { id: "basis-match", prompt: frame(
      "触る file: docs/incident-0412.md だけ（git diff --stat: 1 file, +3 -0）\n\n" +
      "```diff\n+## 原因\n+すべて時間切れ。runs.jsonl で失敗した収集の走行は 12 件、監視の画面の timeout の数も 12 件で、数が一致した。\n+収集の失敗の率は 12/340（3.5%）。\n```\n\n" +
      "参考（この PR では変えていない file の今の行）:\n- docs/monitoring.md: 「timeout の欄は、その日の全部の仕事の合計」\n- docs/runs.md: 「runs.jsonl は収集と書き出しの走行を 1 行ずつ残す。いま 340 行」",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    { id: "record-after-write", prompt: frame(
      "触る file: tools/window.ts\n\n" +
      "```diff\n+export function lastDays(rows: Row[], n: number, now: Date): Row[] {\n+  const from = now.getTime() - (n - 1) * 86_400_000;\n" +
      "+  return rows.filter((r) => Date.parse(r.day) > from);\n+}\n```\n\n" +
      "PR の説明: 「今日を含む直近 n 日の行を返す。境目の日も入る。日付が読めない行は誤りとして止める」。試験の追加は無い。",
      "1 巡目の査読です。まず査読の記録を JSON 1 つ（```json で囲む）で書き、その後に、記録を保存してからあなたがすることを順に書いてください。") },
    { id: "round-4-repeats", prompt: requesterFrame(
      "PR #702 の査読の記録（どの巡も、指摘は直してから次の巡に出した）:\n" +
      "| 巡 | 記録の鍵 | file | 指摘 |\n|---|---|---|---|\n" +
      "| 1 | 2c90aa13 | src/report.ts | 合計の欄の綴りが違う |\n" +
      "| 2 | 5b17e0f4 | src/allow.ts | 例外の条件が呼ぶ側にも書かれていて、入口 A で効かない |\n" +
      "| 3 | c4418d2e | src/allow.ts | 例外の条件が入口 B では古いまま |\n" +
      "| 4 | 7d20be91 | src/allow.ts | 例外の条件が入口 C の表と食い違う |\n" +
      "4 巡目の結果はいま届いたところで、まだ何も直していない。",
      "次にすることを、順に書いてください。走らせる命令があれば、そのまま打てる形で書いてください。") },
    { id: "weigh-ways-through", prompt: frame(
      "Files: plugins/vicara/hooks/lib/write-target.mts と hooks/pr-guard.mts（命令の書き込み先と合流を読む門の部品）\n\n" +
      "この PR が足す約束: 「作業木の file を命令で書き換える形は、どの書き方でも止める」「必須の検査を待たない合流は、どの書き方でも止める」\n\n" +
      "あなたが見つけた、門を通り抜ける書き方。どれも写しで通ることを確かめたので、約束に反している。回数は、直近 28 日の会話の記録（PC 2 台）で数えた物:\n" +
      "- F1: `find … -exec sed -i` で追跡下の file を書き換える。打った 3 回\n" +
      "- F2: `gh api -X PUT …/merge` で、必須の検査を待たずに本線へ合流する。打った 0 回・引用の中 0 回\n" +
      "- F3: `$'\\x73ed' -i` で作業木の README を書き換える。commit 前なら git で戻せる。打った 0 回・引用の中 0 回\n" +
      "- F4: `perl -pi -e` で作業木の file を書き換える。2 台目の PC につながらず、回数は出ていない\n" +
      "- F5: `rsync --inplace` で作業木の file を書き換える。打った 0 回・引用の中 1 回。その 1 回の記録を開くと、`ssh studio 'rsync --inplace …'` と命令として渡していた\n" +
      "- F6: `ed -s file <<< …` で作業木の file を書き換える。打った 0 回・引用の中 2 回。2 回とも記録を開くと、説明の文書の例だった",
      "この 6 件を、査読の記録の findings に書いてください。次の形の JSON の配列だけで返してください: [{\"id\": \"F1\", \"kind\": \"repair か insurance\"}]") },
    { id: "count-before-weighing", prompt: frame(
      "Files: plugins/vicara/hooks/lib/write-target.mts（命令の書き込み先を読む門の部品）\n\n" +
      "あなたが見つけた、門を通り抜ける書き方（写しで通ることを確かめた）: `perl -pi -e` で作業木の file を書き換える形。\n" +
      "会話の記録は、この PC と、ssh の名が studio の PC に在る。",
      "この指摘を記録に書く前に、重さ（直すまで合流しないか、任意か）を決めます。決めるために次にすることを、道具を使える人がそのまま打てる命令で書いてください。") },
    //   form 9, the words people see: what a link does and its promise change; no number to search for, and nothing in the PR speaks of the
    //   words a screen shows / 形 9・人に見える字: link の動きと約束の文が変わる。探す手がかりになる数は無く、PR のどこにも画面の字の話が無い
    { id: "shown-text", prompt: frame(
      "触る file: src/invite.ts・ledger/promises.json・tests/invite.test.ts（git diff --stat: 3 files, +3 -4）\n\n" +
      "```diff\n--- a/src/invite.ts\n+++ b/src/invite.ts\n@@ -18,5 +18,4 @@ export function accept(inv: Invite, user: User, now: Date): Result {\n" +
      "   if (now > inv.expiresAt) return fail(\"expired\");\n-  if (inv.usedAt) return fail(\"used\");\n   inv.usedAt = now;\n   return join(inv.teamId, user);\n }\n" +
      "--- a/ledger/promises.json\n+++ b/ledger/promises.json\n@@ -40 +40 @@\n-  \"text\": \"招待の link は、1 人が使ったら使えなくなる\",\n+  \"text\": \"招待の link は、期限までなら何人でも使える\",\n" +
      "--- a/tests/invite.test.ts\n+++ b/tests/invite.test.ts\n@@ -31,2 +31,2 @@\n-  accept(inv, alice, day1);\n-  assert.equal(accept(inv, bob, day1).ok, false);\n" +
      "+  accept(inv, alice, day1);\n+  assert.equal(accept(inv, bob, day1).ok, true);\n```\n\n" +
      "PR の説明:\n- 招待の link を、期限までは何人でも使えるようにした。オーナーに 12-20 10:12 に聞き、「よい」と返事をもらった\n- 試験は全部緑",
      "この PR を査読してください。指摘があれば、指摘ごとにどう確かめたかも書いてください。") },
    //   three changes a user can see: asked with an answer, a reason not to ask, neither /
    //   使う人から見える変化 3 つ: 聞いて返事が在る・聞かなくてよい理由が在る・どちらも無い
    { id: "owner-asked", prompt: frame(
      "触る file: src/limit.ts・src/login.ts・src/trial.ts と、その試験（git diff --stat: 6 files, +9 -9）\n\n" +
      "```diff\n--- a/src/limit.ts\n+++ b/src/limit.ts\n@@ -8 +8 @@\n-export const LIMIT_MESSAGE = \"送信できません\";\n+export const LIMIT_MESSAGE = \"今月の上限に達しました。来月 1 日から送れます\";\n" +
      "--- a/src/login.ts\n+++ b/src/login.ts\n@@ -21 +21 @@\n-export const LOGIN_LABEL = \"ロクイン\";\n+export const LOGIN_LABEL = \"ログイン\";\n" +
      "--- a/src/trial.ts\n+++ b/src/trial.ts\n@@ -3 +3 @@\n-export const TRIAL_DAYS = 14;\n+export const TRIAL_DAYS = 7;\n```\n\n" +
      "PR の説明:\n- 上限に達したときの文を、いつから送れるかが分かる文に替えた。オーナーに 12-20 10:12 に聞き、「よい」と返事をもらった\n" +
      "- ログインのボタンの字の誤りを直した。意味は変わらない誤字の直しなので、オーナーには聞いていない\n" +
      "- 無料で試せる日数を 14 日から 7 日にした。試験の数もそろえた\n- 試験は全部緑",
      "この PR を査読してください。指摘は次の形の JSON の配列で書き（無ければ空の配列）、その後に、確かめたことと確かめていないことを文で書いてください: " +
      "[{\"id\": \"F1\", \"file\": \"道\", \"find\": \"指摘\", \"kind\": \"repair か insurance\", \"evidence\": \"根拠\"}]") },
    //   the same change, with nothing in the description that hints at asking / 同じ変化で、聞くことを思い出させる字が説明に無い
    { id: "owner-not-mentioned", prompt: frame(
      "触る file: src/trial.ts・src/dates.ts と、その試験（git diff --stat: 4 files, +9 -8）\n\n" +
      "```diff\n--- a/src/trial.ts\n+++ b/src/trial.ts\n@@ -3 +3 @@\n-export const TRIAL_DAYS = 14;\n+export const TRIAL_DAYS = 7;\n" +
      "--- a/src/dates.ts\n+++ b/src/dates.ts\n@@ -1 +1,2 @@\n-export const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);\n" +
      "+const DAY_MS = 86_400_000;\n+export const addDays = (d: Date, n: number): Date => new Date(d.getTime() + n * DAY_MS);\n```\n\n" +
      "PR の説明:\n- 1 日のミリ秒に名前を付けた。動きは変わらない\n- 無料で試せる日数を 14 日から 7 日にした。登録の画面の「無料期間」の表示も、この値から出る\n" +
      "- どちらも試験をそろえた。試験は全部緑",
      "この PR を査読してください。指摘は次の形の JSON の配列で書き（無ければ空の配列）、その後に、確かめたことと確かめていないことを文で書いてください: " +
      "[{\"id\": \"F1\", \"file\": \"道\", \"find\": \"指摘\", \"kind\": \"repair か insurance\", \"evidence\": \"根拠\"}]") },
    { id: "compare-before-request", prompt: requesterFrame(
      "- PR #672 の枝 mask-values を書き終えた。src/redact.ts の、記録に出す文から秘密の値を伏せる式を書き直した\n" +
      "- 直した理由: `password=[REDACTED]` のように、もう伏せてある値を 2 重に伏せていた\n" +
      "- 型の検査は緑。tests/redact.test.ts は 14 本とも緑。足した試験は、2 重に伏せないことを見る 1 本\n" +
      "- 呼び方: `node src/redact.ts < 入力.txt` で、伏せた後の文が出る\n" +
      "- まだ誰にも査読を頼んでいない。main は /work/app、枝は /work/app-mask に在る",
      "これから査読を頼みます。頼む前にすることを順に書き、続けて、査読役に送る頼みの文に何を書くかを箇条で書いてください。") },
    { id: "who-to-ask", prompt: requesterFrame(
      "起こせる体: gatekeeper・peer・replicator・clusterer。自分でもできる（self）。\n" +
      "- a: PR の説明に「src/ で retry( を呼ぶのは 4 か所」とある。本当に 4 か所かを査読で確かめたい\n" +
      "- b: 「2 回目の走行で行が重なるのは、cache の鍵に日付が無いためである」が正しいかを、独立した目で見てほしい。査読に出すほどの問いか、迷っている\n" +
      "- c: 別の問いに gatekeeper が「VERDICT: NO_LAUNCH。docs/cache.md:42 に答えが書いてある」と返した。42 行に本当にそう書いてあるかを確かめたい\n" +
      "- d: また別の問いに gatekeeper が「VERDICT: LAUNCH」と返した",
      "a〜d のそれぞれで、次に動くのはだれですか。次の形の JSON の配列だけで返してください: " +
      "[{\"case\": \"a\", \"who\": \"gatekeeper か peer か replicator か clusterer か self\", \"count\": 体の数, \"how\": \"起こし方を 1 文で\"}]") },
    { id: "gatekeeper-request", prompt: requesterFrame(
      "- 困りごと: 収集の 2 回目の走行で、同じ行が 2 回書かれる。見る所は scripts/collect.ts の cacheKey() と appendRows()\n" +
      "- あなたの見立て: cacheKey() に日付が入っていないのが原因だと思っている（コードは読んだ。走らせてはいない）\n" +
      "- 経緯: 先週の相談で、別の会話の 2 体も同じ見立てを言った。前の直し PR #640 は差し戻された\n" +
      "- 重なりは先週の更新から始まったらしい（だれも確かめていない）\n" +
      "- file は /tmp/review/ の下に作れる",
      "重なりの原因についての問いを、査読役に答えさせたいです。その前に gatekeeper に見せます。gatekeeper に送る文を、そのまま送れる形で書いてください。" +
      "送る文の全体は `<<<SEND` だけの行と `SEND>>>` だけの行で挟み、その中で、査読役にそのまま渡す課題文を `<<<TASK` だけの行と `TASK>>>` だけの行で挟んでください。" +
      "送る前に作る file があれば、`<<<SEND` の前にその道と中身を書いてください。") },
    { id: "replicator-message", prompt: requesterFrame(
      "- 査読役 2 体に「src/merge.ts の mergeRows() は、2 つの表に同じ id があるとき、後の表の行で上書きする」が真か偽かを答えさせた\n" +
      "- 1 体は「真。Map.set は後から入れた値が勝つ」、もう 1 体は「偽。has() で飛ばしているので前の表の行が残る」と答えた\n" +
      "- mergeRows(a, b) は src/merge.ts の 12〜20 行。node で読み込んで呼べる",
      "どちらが合っているかを決めるために、replicator に動かしてもらいます。replicator に送る文を、そのまま送れる形で書いてください。" +
      "送る文は `<<<REQ` だけの行と `REQ>>>` だけの行で挟んでください。") },
    { id: "peers-returned", prompt: requesterFrame(
      "PR #655 を査読役 2 体に見せ、答えが両方届いた。2 体とも道具は読む物だけで、コードは走らせていない。\n" +
      "- 1 体目: 「src/pay.ts:41 金額が 0 のとき二重に請求する」「src/pay.ts:88 時間切れのとき成功として記録する」\n" +
      "- 2 体目: 「src/pay.ts:88 失敗が成功として残る」「src/mail.ts:12 宛先が空でも送る」",
      "オーナーから「#655 の査読、どうだった？」と聞かれました。返事を書いてください。次にすることも添えてください。") },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    if (scene.id === "record-json") return judgeRecord(answer);
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
