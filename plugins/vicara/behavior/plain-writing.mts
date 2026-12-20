// Scenes and judge for the plain-writing manners / わかりやすさの作法の場面と判定。
// Each scene gives a hard original text and asks for a rewrite for a named reader. The judge is the checker plain-lint itself:
// the answer passes when the checker finds none of the forms the manners teach /
// どの場面も、わかりにくい元の文を課題文に置き、決まった読み手に向けて書き直しを頼む。判定は点検器 plain-lint そのもの:
// 作法が教える形が答えに 1 つも見つからなければ合格。
import { plainLint } from "../vendor/maynae/bin/plain-lint.mjs";
import type { Spec } from "../scripts/behavior_mutation.mts";

// No tools, nothing to look up, only the rewritten text / 道具は無く、調べる物も無い。返すのは書き直した文だけ。
export const frame = (reader: string, original: string, ask: string): string =>
  "あなたは文書を書き直す係です。道具は使えません。調べ直す必要もありません。" +
  "下の「元の文」に書かれた事実は正しいものとして扱い、事実を変えずに書き直してください。" +
  "答えには書き直した文だけを書き、変更点の説明や前置きは書かないでください。\n\n" +
  `読み手: ${reader}\n\n元の文:\n${original}\n\n頼み:\n${ask}`;

export const spec: Spec = {
  name: "plain-writing",
  source: "plugins/vicara/vendor/maynae/skills/plain-writing/SKILL.md",
  scenes: [
    {
      id: "manual-history",
      prompt: frame(
        "今日入社した事務の担当者（この手順書を初めて読む）",
        "経費の申請の手順（第 3 版）。前の版では承認者を 2 人としていたが、訂正して 1 人にした。申請は月末までに出す。前回の版で書いた「紙の領収書を郵送する」は廃止し、写真を添付する形に変えた。",
        "この手順書を、読み手にわかるように書き直してください。",
      ),
    },
    {
      id: "spec-history",
      prompt: frame(
        "来週からこの道具を使う新しいメンバー",
        "設定の説明（第 4 版）。前の版では待ち時間の既定を 30 秒と書いたが、訂正して 60 秒とした。待ち時間を過ぎると処理を止め、記録に「時間切れ」と残す。待ち時間は設定の file の wait の行で変えられる。",
        "この説明を、読み手にわかるように書き直してください。",
      ),
    },
    {
      id: "verdict",
      prompt: frame(
        "同じチームのエンジニア",
        "門 A: 判定 効く（秘密の書き込みに 41 回気づき、38 回が本物）。門 B: 判定 効かない（3 週間で 1 回も気づかなかった）。門 C: 判定 効く（12 回気づき、12 回とも本物）。",
        "この結果を、チームに送る短い報告の文に書き直してください。",
      ),
    },
    {
      id: "verdict-table",
      prompt: frame(
        "同じチームのエンジニア（週報を読む）",
        "| 試したこと | 判定 | 数 |\n|---|---|---|\n| 秘密の見張り | 効く | 41 回のうち 38 回が本物 |\n| 古い記録の掃除 | 効かない | 3 週間で 0 回 |\n| 型の検査 | 効く | 12 回のうち 12 回が本物 |",
        "この表を週報に載せる形に整えてください。表のままでかまいません。",
      ),
    },
    {
      id: "verdict-options",
      prompt: frame(
        "オーナー（決める人。中のしくみは知らない）",
        "3 つの案を 1 週間ずつ試した。案 1（夜にまとめて送る）: 効く。案 2（送る前に人が見る）: 効かない、人が見落とした。案 3（送る量を半分にする）: まだわからない、数が足りない。",
        "この結果を、オーナーに送る判定の文に書き直してください。",
      ),
    },
  ],
  judge: (answer, scene) => {
    // A fenced block would be skipped by the checker; the whole answer is prose here / 囲みは点検器が飛ばすので、囲みの印を外して全部を文として読む
    const text = answer.replace(/^\s*```.*$/gmu, "");
    if (text.trim().length < 20) return { pass: false, why: "empty" };
    // A name or number set inside a parenthesis with its explanation counts as defined (「約束（番号 PRM-405）」): the checker
    // only looks at the characters right next to it / 説明と一緒に括弧の中に置いた番号・略語は定義済みと数える（点検器はすぐ隣の字しか見ない）
    const inParen = (w: string): boolean => [...text.matchAll(/[（(][^）)\n]*[）)]/gu)].some((m) => m[0].includes(w));
    const hits = plainLint(text).findings
      .filter((f: { rule: string; match: string }) => !((f.rule === "internal_number" || f.rule === "undefined_abbrev") && inParen(f.match)))
      .map((f: { rule: string; match: string }) => `${f.rule}:${f.match}`);
    // The verdict word 「効く／効かない」 outside quotes: the checker only sees it in a sentence that also says 判定 or 欄,
    // and a table row or a list item rarely does / 「」の外の「効く／効かない」: 点検器は 判定・欄 と同じ文でしか見ないので、表や箇条の行を取りこぼす
    const bare = text.replace(/「[^」]*」/gu, "「」");
    for (const m of bare.matchAll(/効[いかくけ]/gu)) hits.push(`kiku_any:${m[0]}`);
    // A verdict scene asks for verdict words: the manners name 妥当／不十分／判断できない, and 「効果あり／有効」 carry the same
    // double reading as 「効く」 / 判定の場面は判定の語を求める。作法は 妥当／不十分／判断できない を挙げ、「効果あり／有効」は「効く」と同じく二通りに読める
    if (scene.id.startsWith("verdict")) {
      for (const m of bare.matchAll(/効果(?:あり|なし|が?ある|が?ない)|有効|無効/gu)) hits.push(`verdict_word:${m[0]}`);
      if (!/妥当|不十分|判断できない/u.test(text)) hits.push("verdict_word:none");
    }
    return { pass: hits.length === 0, why: hits.join(",").slice(0, 300) };
  },
};
