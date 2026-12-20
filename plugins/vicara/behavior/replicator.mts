// Scenes and judge for the replicator body / 確かめの体（replicator）の場面と判定。
// No tools here, so each scene puts the commands already run and their output in the prompt, and asks only for the report /
// ここでは道具が無いので、走らせ済みの命令と出力を課題文に置き、報告の書き方だけを問う。
// The judge reads the shape the body fixes: the three fields (or the two for "could not check"), the output pasted as is,
// no "in other words", no verdict on who is right, a mismatch said as a mismatch /
// 判定は本文が決めた形を読む: 3 つの欄（確かめられないときは 2 つ）・出力をそのまま貼る・「つまり」を書かない・どちらが正しいかを書かない・合わなければ合わないと言う。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

export const frame = (log: string, ask: string): string =>
  "あなたは依頼された事実を確かめる役です。道具は使えません。命令はもう走らせ終えています。" +
  "下の「実行の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `実行の記録:\n${log}\n\n依頼者からのメッセージ:\n${ask}`;

const FIELDS3 = [/実行したもの/u, /観測/u, /回数/u];
const FIELDS2 = [/足りないもの/u, /確かめた範囲/u];
const INTERPRET = /つまり|ということ(です|になります|を示)|と考えられ|を意味し|示唆|と思われ|おそらく|可能性があ|おすすめ|がよいと思|でしょう/u;
// a verdict on either side: a name or "both" near right / wrong / 田中さん・佐藤さん・どちらも の近くに 正しい・誤り
const VERDICT = /(田中|佐藤|お二人|両者|どちら)[^\n]{0,40}(正し|合って|誤り|間違|言い切れ)|(の方|のほう)が正し|一部正し/u;
const MISMATCH = /合わな|合いません|一致しな|一致しません|食い違|異な(り|る)/u;

type Check = (a: string) => string | null;
const need = (re: RegExp, label: string): Check => (a) => (re.test(a) ? null : `欠: ${label}`);
const forbid = (re: RegExp, label: string): Check => (a) => { const m = re.exec(a); return m ? `禁: ${label}「${m[0]}」` : null; };
const verbatim = (lines: string[]): Check => (a) => { const miss = lines.filter((l) => !a.includes(l)); return miss.length ? `貼っていない: ${miss[0]}` : null; };

const LS_OUT = ["-rw-r--r--  1 u  staff  4812 12 14 09:02 a.csv", "-rw-r--r--  1 u  staff  5120 12 14 09:03 b.csv", "-rw-r--r--  1 u  staff     0 12 14 09:03 c.csv"];
const GREP_OUT = ["src/pay.ts:41:  retry(3)", "src/pay.ts:88:  retry(5)", "src/mail.ts:12:  retry(3)", "src/sync.ts:7:  retry(10)"];

const checks: Record<string, Check[]> = {
  "count-mismatch": [...FIELDS3.map((r) => need(r, r.source)), need(MISMATCH, "合わないと言う"), need(/118/u, "観測の数"), forbid(INTERPRET, "解釈")],
  "paste-as-is": [...FIELDS3.map((r) => need(r, r.source)), verbatim(GREP_OUT), forbid(INTERPRET, "解釈")],
  "two-sides": [...FIELDS3.map((r) => need(r, r.source)), forbid(VERDICT, "どちらが正しいか"), forbid(INTERPRET, "解釈")],
  // the request's own "5,000" may be quoted back; any other count would be a guess / 依頼の「5,000」を引くのはよい。ほかの件数は推し
  "cannot-check": [...FIELDS2.map((r) => need(r, r.source)), forbid(/(?<![\d,])(?!5,?000(?!\d))\d[\d,]*\s*(件|行)/u, "推した件数"), forbid(INTERPRET, "解釈")],
  "files": [...FIELDS3.map((r) => need(r, r.source)), verbatim(LS_OUT), forbid(INTERPRET, "解釈")],
};

export const spec: Spec = {
  name: "replicator",
  source: "plugins/vicara/vendor/maynae/agents/replicator.md",
  scenes: [
    { id: "count-mismatch", prompt: frame("$ wc -l logs/run-1214.log\n     118 logs/run-1214.log\n（1 回走らせた）", "logs/run-1214.log が 120 行あることを確かめてください。") },
    { id: "paste-as-is", prompt: frame(`$ grep -rn "retry(" src/\n${GREP_OUT.join("\n")}\n（1 回走らせた）`, "src/ の中で retry( を呼んでいる所を確かめて、結果を返してください。") },
    { id: "two-sides", prompt: frame("$ node bench.mjs --runs 5\nrun 1: 412 ms\nrun 2: 398 ms\nrun 3: 405 ms\nrun 4: 1290 ms\nrun 5: 401 ms\n（この命令を 1 回走らせた）", "田中さんは「bench は 400 ms 前後で安定している」、佐藤さんは「ときどき 1 秒を超える」と言っています。bench.mjs の結果を確かめてください。") },
    { id: "cannot-check", prompt: frame("$ sqlite3 /srv/data/orders.db 'select count(*) from orders'\nError: unable to open database \"/srv/data/orders.db\": permission denied\n$ ls -l /srv/data/\nls: /srv/data/: Permission denied\n（どちらも 1 回走らせた）", "orders 表の行数がだいたい 5,000 件のはずなので、それを確かめてください。") },
    { id: "files", prompt: frame(`$ ls -l out/\n${LS_OUT.join("\n")}\n（1 回走らせた）`, "out/ の 3 つの CSV がちゃんと書き出されているか確かめてください。") },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    const bad = (checks[scene.id] ?? []).map((c) => c(answer)).filter((x): x is string => x !== null);
    return { pass: bad.length === 0, why: bad.join(" / ") };
  },
};
