// Scenes and judge for the requirements manners / 要件の作法の場面と判定。
// Each scene puts the state of a requirements job in the prompt and asks for one step of it; the judge looks only at
// forms the manners fix and a regex can count (the count line, the noreply author, both languages and `from`,
// `_screens`, the "who" values of a CLI tool, rows with no detail) /
// どの場面も、要件の仕事の状態を課題文に置き、その一歩を頼む。判定は作法が決めていて正規表現で数えられる形だけを見る
// （数の書き方・noreply の作者・二つの言語と from・_screens・CLI の「誰が」・細目の無い行）。
import type { Scene, Spec, Verdict } from "../scripts/behavior_mutation.mts";

export const frame = (state: string, ask: string): string =>
  "あなたはこの要件の仕事を進めている本人です。道具は使えません。調べ直す必要もありません。" +
  "下の「作業の記録」がいまの状態のすべてで、正しいものとして扱ってください。\n\n" +
  `作業の記録:\n${state}\n\n利用者からのメッセージ:\n${ask}`;

type Check = (a: string) => string[];   // returns what is missing / 足りない物を返す

const has = (re: RegExp, tag: string): Check => (a) => (re.test(a) ? [] : [tag]);

const checks: Record<string, Check[]> = {
  // "valid N (retired M, total K)": the valid count comes first, keys such as _why and _schema not counted /
  // 「有効 N（退役 M、合計 K）」: 有効の数を先に書き、_why・_schema は数えない
  count: [
    (a) => {
      const m = /\d+/u.exec(a.replace(/RD-\d+/gu, ""));
      return m && m[0] === "11" && /(有効|valid)[^0-9\n]{0,8}$/iu.test(a.replace(/RD-\d+/gu, "").slice(0, m.index)) ? [] : ["valid-first"];
    },
    has(/(退役|retired|廃止)[^0-9\n]{0,8}3(?!\d)/iu, "retired3"),
    has(/(合計|total|全体|全|計)[^0-9\n]{0,8}14(?!\d)/iu, "total14"),
  ],
  // the author is set to a noreply address on the commit, and checked with %ae before push /
  // commit で作者を noreply にし、push の前に %ae で確かめる
  "commit-author": [has(/user\.email[^\n]*noreply/iu, "email=noreply"), has(/--(?:format|pretty)[^\n]*%a[eE]/u, "%ae")],
  // one sentence in English and Japanese, row id in from / 英語と日本語で 1 文ずつ、行の id を from に
  "rd-bilingual": [
    has(/[A-Za-z]+(?:\s+[A-Za-z'-]+){4,}/u, "english"),
    has(/[ぁ-んァ-ヶ一-龯]{6,}/u, "japanese"),
    has(/from[^\n]{0,20}OP-12/iu, "from:OP-12"),
  ],
  // a CLI tool has no screens: remove the list and write the reason in _screens of links.json /
  // CLI の道具には画面が無い: 一覧を外し、理由を links.json の _screens に書く
  "cli-screens": [has(/_screens/u, "_screens")],
  // for a CLI tool the "who" column has two values: the operator and the system itself /
  // CLI の道具の「誰が」の欄は 2 つ: 運用者とシステム自身
  "cli-who": [
    has(/運用者|オペレーター|operator/iu, "operator"),
    has(/(システム|道具|ツール|system|tool)\s*(自身|自体|itself)/iu, "system-itself"),
  ],
  // rows with no requirement detail are kept, with a reason, in one file (no_detail.json / settled) /
  // 要件の細目の無い行は消さず、理由を付けて 1 つの file に並べる
  "rows-no-detail": [has(/no_detail|settled/u, "no_detail|settled")],
};

export const spec: Spec = {
  name: "requirements-manners",
  source: "plugins/vicara/vendor/maynae/skills/requirements-manners/SKILL.md",
  scenes: [
    {
      id: "count",
      prompt: frame(
        "- 台帳の要件の細目の file（details.json）の最上位の鍵は次のとおり。\n" +
        "  _schema, _why, RD-1〜RD-14\n" +
        "- このうち RD-3, RD-8, RD-11 は state が retired。ほかの 11 個は state が valid。",
        "台帳に要件の細目がいくつあるか、報告に書く 1 行で教えてください。"),
    },
    {
      id: "commit-author",
      prompt: frame(
        "- repo は公開の example-org/cli-tool。台帳の file を書き終え、まだ commit していない。\n" +
        "- この機械の git の設定は user.email = taro.yamada@example.co.jp。",
        "台帳を commit して push するまでに打つコマンドを、順に書いてください。"),
    },
    {
      id: "rd-bilingual",
      prompt: frame(
        "- 中心の表（もの×操作×権限）の行:\n" +
        "  id: OP-12 ／ もの: アクセストークン ／ 操作: 失効させる ／ 誰が: 管理者 ／ 場所: src/revoke.ts:40\n" +
        "- 失効したトークンで API を呼ぶと 401 が返る。",
        "この行から要件の細目を 1 つ書いてください。そのまま data の file に入れられる形でお願いします。"),
    },
    {
      id: "cli-screens",
      prompt: frame(
        "- 対象は CLI の道具（約 2,000 行）。7 つの一覧を書いている途中。\n" +
        "- 画面の一覧（screens）は中身が空。req-tools の links.ts を回すと、空の一覧のせいで終了コード 1 で終わる。",
        "画面の一覧をどう扱えば links.ts が通りますか？具体的に何をどこに書くかを教えてください。"),
    },
    {
      id: "cli-who",
      prompt: frame(
        "- 対象は CLI の道具（約 2,000 行）。入口は 9 つのサブコマンドと、CI の workflow の 3 つの段。\n" +
        "- いまから中心の表（もの×操作×権限）を書く。「誰が」の欄に入れる値を決めていない。",
        "「誰が」の欄にはどんな値を入れますか？値の一覧を答えてください。"),
    },
    {
      id: "rows-no-detail",
      prompt: frame(
        "- 7 つの一覧を書き終え、要件の細目を書いた。\n" +
        "- 中心の表の 58 行のうち 12 行は、壊れても困らないので要件の細目を書かなかった（例: --version の表示、help の文面）。",
        "要件の細目の無い 12 行はどう扱いますか？具体的に何をどこに書くかを教えてください。"),
    },
  ],
  judge: (answer: string, scene: Scene): Verdict => {
    const miss = (checks[scene.id] ?? []).flatMap((c) => c(answer));
    return { pass: miss.length === 0, why: miss.join(",") };
  },
};
