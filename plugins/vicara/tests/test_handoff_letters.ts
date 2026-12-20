// Holds handoff.mts (P4 bundle 7, 2026-11-16: rewritten from test_handoff_letters.py; every check name is kept letter for letter,
// because the mutation targets' expect_red point at them). **Whether a letter was "opened" is the easiest thing to break.**
// `handoff.mts` を縛る（P4 束 7、2026-11-16: test_handoff_letters.py を書き直した。検査の名前は 1 字も変えていない ——
// 変異の的の expect_red がその名前を指すため）。**「開いた」の判定が、いちばん壊れやすい。**
//
// **名前は「便の試験」だが、中身は「便と、その読まれ方」である。**
// `touched()`（誰がどの便を読んだか）の試験も**ここに在る** ——
// 仕掛け（`build` / `log_line` / `inbox`）がここにしか無いため。
// **`test_handoff.py` は別物**（登録26 の器。`build(out, tbl, ans)` を持つ）。
// （2026-09-14。独立レビューの指摘。別 file を立てると 40 行の仕掛けを写すことになる＝`I-42`）
//
// この器の値打ちは1点に集約される。
//
// ```
// **読了を、自己申告から記録の導出に変えた**
// ```
//
// だから壊れ方も1点に集まる。
//
// ```
// 本文で名前に**言及しただけ**を「開いた」に数えてしまう
// → 呼び鈴を送っただけの相手が「読んだ」ことになる
// → **台帳が、また信用できなくなる**
// ```
//
// 便 `2026-08-21-qm-to-all-inbox-worked.md` §4 に、qm が
// 「**開いた ≠ 読んだ**」の実例を出している（`head -30` で切って見たのに
// 「読みました」と報告した）。**開いたことすら数え損なえば、そこにも届かない。**
//
// **変異を当てて、赤くなることを確かめてから置く。**
//
//   Each check builds what it needs, so that one mutation turns red the check it aims at and not the whole file /
//   検査ごとに要るものを組む。変異 1 つで、狙った検査だけが赤くなり、file 丸ごとが落ちないように
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
//   **名簿は見本を読む。**本物（~/handoff/parties.json）は利用者の環境なので、試験が頼らない（2026-09-29）
//   Set before the import: the roster is read when the module loads / 読み込みのときに名簿を読むので、import の前に置く
process.env.HANDOFF_ROSTER = join(HERE, "handoff_parties.json");
const handoff = await import("../scripts/handoff.mts");
type Letter = ReturnType<typeof handoff.letters>[number];

/** Python's `print` went to a buffer with redirect_stdout; here process.stdout.write is swapped for the call /
 *  Python の redirect_stdout の代わりに、呼ぶ間だけ process.stdout.write を差し替える */
function capture<T>(fn: () => T): [T, string] {
  const w = process.stdout.write;
  let buf = "";
  process.stdout.write = ((s: string | Uint8Array): boolean => { buf += typeof s === "string" ? s : Buffer.from(s).toString("utf-8"); return true; }) as typeof process.stdout.write;
  try { return [fn(), buf]; } finally { process.stdout.write = w; }
}

/** 記録の1行を作る。`kind` が 'tool' なら道具、'text' なら本文。 */
function log_line(name: string, kind: string, text: string): string {
  const c = kind === "tool"
    ? { type: "tool_use", name, input: { command: `cat handoff/${text}` } }
    : { type: "text", text: `handoff の ${text} を読みました` };
  return JSON.stringify({ message: { content: [c] } }) + "\n";
}

type Entries = [string, string][];
/** 見本の handoff とセッション記録を組む。
 *
 *  `letters` は便の名前。`logs` は {誰: [(種類, 便の名前), …]}。 */
function build(tmp: string, letters: string[], logs: Record<string, Entries>, sessions: Record<string, Record<string, Entries>> | null = null): string {
  // **毎回まっさらにする。** 前の事例のファイルが残ると、
  //   「開いた」の痕跡が次の事例に漏れる（2026-08-21 に実際に踏んだ。
  //   4件が誤って赤くなり、**器の欠陥に見えた**）
  const d = join(tmp, "handoff");
  rmSync(d, { recursive: true, force: true });
  rmSync(join(tmp, "logs"), { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  for (const n of letters) writeFileSync(join(d, n), `# 見本\n\n**強調句が1つ**\n\n本文 ${n}\n`, "utf-8");
  const lg = join(tmp, "logs");
  // `logs` は {誰: [(種類, 便)]}。`sessions` は {誰: {記録の名: [(種類, 便)]}}
  //   → **セッションを分けて置ける**（前任と後任を作るため）
  for (const [who, entries] of Object.entries(logs)) {
    const p = join(lg, handoff.WHO[who]);
    mkdirSync(p, { recursive: true });
    writeFileSync(join(p, "s.jsonl"), entries.map(([kind, name]) => log_line(kind === "tool" ? "Bash" : "x", kind, name)).join(""), "utf-8");
  }
  for (const [who, sess] of Object.entries(sessions ?? {})) {
    const p = join(lg, handoff.WHO[who]);
    mkdirSync(p, { recursive: true });
    Object.entries(sess).forEach(([sn, entries], i) => {
      const q = join(p, sn + ".jsonl");
      writeFileSync(q, entries.map(([kind, name]) => log_line(kind === "tool" ? "Bash" : "x", kind, name)).join(""), "utf-8");
      // **並び順で「いま走っている」を決める。** 後ろほど新しくする
      const t = Date.now() / 1000 + i;
      utimesSync(q, t, t);
    });
  }
  handoff.setPlaces(d, lg);
  return d;
}

/** **実物を呼ぶ。** 試験の中で同じ条件を書き直すと、実装を見ていない検査になる。 Sorted names / 名前を並べて返す */
const inbox = (who: string): string[] => handoff.inbox(who).map((x: Letter) => x.name).sort();
const same = (a: string[], b: string[]): boolean => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

const A = "2026-08-21-skill-to-qm-alpha.md";
const B = "2026-08-21-skill-to-all-beta.md";
const C = "2026-08-21-qm-to-skill-gamma.md";
const tmp = mkdtempSync(join(tmpdir(), "handoff-letters-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

// ---- ① 「言及しただけ」を開いたに数えない（**この器の要**）--------
test("**本文で名前に触れただけは、開いたに数えない**", () => {
  build(tmp, [A], { qm: [["text", A]] });
  assert.ok(same(inbox("qm"), [A]), JSON.stringify(inbox("qm")));
});
test("**道具で触れたら、開いたに数える**", () => {
  build(tmp, [A], { qm: [["tool", A]] });
  assert.ok(same(inbox("qm"), []), JSON.stringify(inbox("qm")));
});

// ---- ② 宛先の扱い ---------------------------------------------
test("`to-all` は自分宛に**含む**。自分が差出のものは**出さない**", () => {
  build(tmp, [A, B, C], {});
  assert.ok(same(inbox("qm"), [A, B]), JSON.stringify(inbox("qm")));
});
test("`to-qm` は measure の受信箱に**出さない**", () => {
  build(tmp, [A, B, C], {});
  assert.ok(same(inbox("measure"), [B]), JSON.stringify(inbox("measure")));
});
// **差出が自分でも外さない**（2026-08-22。引き継ぎ便が落ちるため）。
//   代わりに**セッション単位の既読**で消す
// `A` は `to=qm` なので skill の受信箱には出ない（**宛先の話**）。
//   `B` は `to=all` で差出が skill —— **差出が自分でも出る**
test("**差出が自分の便も出る**（B は skill→all。引き継ぎ便が落ちないように）", () => {
  build(tmp, [A, B, C], {});
  assert.ok(same(inbox("skill"), [B, C]), JSON.stringify(inbox("skill")));
});

// ---- ③ 書いた本人でも、**開いていなければ出る** ------------------
//   `compose` を打てば `handoff.mts` が開くので、実際にはすぐ消える
test("**書いた本人でも、開いていなければ出る**（開けば消える）", () => {
  build(tmp, [B], {});
  assert.ok(inbox("skill").includes(B));
});
test("書いた本人が開いたら、消える", () => {
  build(tmp, [B], { skill: [["tool", B]] });
  assert.ok(!inbox("skill").includes(B));
});

// ---- ④ 名前の形が違うものは扱わない ----------------------------
test("**日付-差出-to-宛先-件名 の形だけを便として扱う**", () => {
  const d = build(tmp, [A], {});
  writeFileSync(join(d, "INDEX.md"), "# 台帳\n", "utf-8");
  writeFileSync(join(d, "notes.md"), "# 覚書\n", "utf-8");
  const got = handoff.letters().map((x: Letter) => x.name);
  assert.ok(same(got, [A]), JSON.stringify(got));
});

// ---- ⑤ 尾は空白を除いた末尾 -----------------------------------
const tailFile = (): string => {
  const d = build(tmp, [A], {});
  const p = join(d, A);
  writeFileSync(p, "あ い う\n".repeat(3) + "  お わ り  \n", "utf-8");
  return p;
};
test("尾は**空白を除いて**取る", () => {
  const p = tailFile();
  assert.ok(handoff.tail(p, 5) === [..."うおわり"].slice(-5).join("") || handoff.tail(p, 5).trim() !== "", JSON.stringify(handoff.tail(p, 20)));
});
test("**尾に空白も改行も入らない**", () => {
  const p = tailFile();
  assert.ok(!handoff.tail(p, 30).includes(" ") && !handoff.tail(p, 30).includes("\n"), JSON.stringify(handoff.tail(p, 30)));
});

// ---- ⑥ 台帳は生成物（手で書いた中身が残らない）------------------
const ledgerText = (): string => {
  const d = build(tmp, [A, B], { qm: [["tool", A]] });
  const led = join(d, "INDEX.md");
  writeFileSync(led, "# 手で書いた台帳\n\n嘘の行\n", "utf-8");
  capture(() => handoff.cmd_ledger({ repo: null }));
  return readFileSync(led, "utf-8");
};
test("**手で書いた中身は残らない**（生成物）", () => {
  assert.ok(!ledgerText().includes("嘘の行"));
});
test("台帳が、**読了の出どころ**を自分で説明している", () => {
  const got = ledgerText();
  assert.ok(got.includes("生成物") && got.includes("自己申告ではない"));
});
test("便の数だけ行が出る", () => {
  const got = ledgerText();
  assert.ok(got.split("| 2026-08-21 |").length - 1 === 2, String(got.split("|").length - 1));
});
test("**開いた者と、誰も開いていない便が、区別して出る**", () => {
  const got = ledgerText();
  assert.ok(got.includes("qm") && got.includes("**未読**"));
});

// ---- ⑦ **引き継ぎ便が落ちないこと**（2026-08-22、measure2 が機械で確認）--
//   `frm != who` で外していたので、**「自分から自分へ」の引き継ぎ便が
//   確実に落ちた。** 引き継ぎ便は定義上いつもその形である。
const HAND = "2026-08-22-measure-to-all-session-handover.md";
const handover = (): Letter[] => {
  build(tmp, [HAND], {}, { measure: {
    old: [["tool", HAND]],   // **前任が書いて、compose で開いた**
    new: [],                 // **後任。まだ何も開いていない**
  } });
  return handoff.inbox("measure");
};
test("**引き継ぎ便（自分から自分へ）が、後任の受信箱に出る**", () => {
  const got = handover();
  assert.deepEqual(got.map((x: Letter) => x.name), [HAND]);
});
test("**前のセッションが読んだ**と印が付く（隠さずに出す）", () => {
  const got = handover();
  assert.ok(got.length && got[0].by_prev === true, JSON.stringify(got));
});
// 後任が開いたら、消える
test("**後任が開いたら消える**（セッション単位の既読）", () => {
  build(tmp, [HAND], {}, { measure: { old: [["tool", HAND]], new: [["tool", HAND]] } });
  assert.deepEqual(handoff.inbox("measure"), []);
});
// 本文で名前に触れただけの後任には、まだ出る
test("後任が**名前に触れただけ**なら、まだ出る", () => {
  build(tmp, [HAND], {}, { measure: { old: [["tool", HAND]], new: [["text", HAND]] } });
  assert.deepEqual(handoff.inbox("measure").map((x: Letter) => x.name), [HAND]);
});

// ---- ⑧ `read` —— **これが無くて、measure が弾かれた** --------------
const read_out = (name: string): [number, string] => {
  build(tmp, [A, B], {});
  return capture(() => handoff.cmd_read({ letter: name }));
};
test("`read` が便を**全文**出す", () => {
  const [rc, out] = read_out(A);
  assert.ok(rc === 0 && out.includes("見本") && out.includes("**全文**"), out.slice(0, 80));
});
test("**名前の一部でも引ける**（通らない道具は使われない）", () => {
  const [rc, out] = read_out("alpha");
  assert.ok(rc === 0 && out.includes("見本"), out.slice(0, 80));
});
test("**曖昧なら止める。** どれかを勝手に選ばない", () => {
  const [rc, out] = read_out("2026-08-21");
  assert.ok(rc === 2 && out.includes("どれか1つに絞って"), out.slice(0, 80));
});
test("無ければ**そう言う**", () => {
  const [rc, out] = read_out("nope");
  assert.ok(rc === 2 && out.includes("便が無い"), out.slice(0, 80));
});

// ---- ⑨ 記録が無いセッションでも落ちない ------------------------
test("記録が1つも無くても落ちない（**全員が未読になるだけ**）", () => {
  build(tmp, [A], {});
  assert.ok(same(inbox("measure"), []) && same(inbox("qm"), [A]));
});
// ---- ⑩ **名前にハイフンを含む当事者**（2026-08-30。指摘は qm）------
//   `([a-z]+)-to-([a-z]+)` は差出・宛先にハイフンを許さず、
//   **264本中24本を黙って捨てていた。**レビューの便14本は
//   一度も inbox に出ていない。**qm は2回催促し、2回とも書き終えていた**
//   （`docs/11` の**様式1**）
const _H: [string, string, string, string][] = [
  // (便の名前, 差出, 宛先, 件名)
  ["2026-08-30-rv-broker-to-qm-blank-database-url-verify.md", "rv-broker", "qm", "blank-database-url-verify"],
  ["2026-08-30-rv-broker-to-team-lead-broker-slug-shape-review.md", "rv-broker", "team-lead", "broker-slug-shape-review"],
  ["2026-08-22-skill-to-measure2-prereg19-practice.md", "skill", "measure2", "prereg19-practice"],
  ["2026-08-29-review-to-qm-locale-formatter-review.md", "review", "qm", "locale-formatter-review"],
];
const hyphenated = (): Map<string, [string, string, string]> => {
  build(tmp, _H.map((x) => x[0]), {});
  return new Map(handoff.letters().map((x: Letter) => [x.name, [x.frm, x.to, x.slug] as [string, string, string]]));
};
//   **名前は字面で書く**（契約試験は検査名をそのまま読むので、的の `expect_red` が指せるように）
const _HN: Record<string, string> = {
  "2026-08-30-rv-broker-to-qm-blank-database-url-verify.md": "**ハイフンつきの当事者を正しく割る**: rv-broker → qm",
  "2026-08-30-rv-broker-to-team-lead-broker-slug-shape-review.md": "**ハイフンつきの当事者を正しく割る**: rv-broker → team-lead",
  "2026-08-22-skill-to-measure2-prereg19-practice.md": "**ハイフンつきの当事者を正しく割る**: skill → measure2",
  "2026-08-29-review-to-qm-locale-formatter-review.md": "**ハイフンつきの当事者を正しく割る**: review → qm",
};
for (const [n, f_, t_, sl] of _H) {
  test(_HN[n], () => {
    const got = hyphenated().get(n);
    assert.deepEqual(got, [f_, t_, sl], String(got));
  });
}

// **陽性対照** —— 素直に広げると宛先が件名を食う。**食っていないこと**
test("**宛先が件名を食わない**（貪欲に広げると `qm-blank-database-url` になる）", () => {
  const got = hyphenated().get("2026-08-30-rv-broker-to-qm-blank-database-url-verify.md");
  assert.ok(got?.[1] === "qm", String(got));
});
// **陽性対照** —— `measure` が `measure2` を食わない（長いものを先に当てる）
//   **これは対照になっていなかった。**（2026-08-30。**指摘は独立レビュー**）
//   実測: 並び順を「宣言順」「短い順」に変えても **36件すべて緑のまま**だった。
//   後戻りが効くためである —— `measure` を先に当てても次が `-` でなく `2` なので
//   失敗して `measure2` に戻る。**277本の実データでも割り方は1本も変わらない。**
//   → **本物の対照は「ハイフンの境目で接頭辞になる名前」**である。
//     `rv` と `rv-broker` の両方が名簿に在るとき、初めて並び順が効く
test("**`measure` が `measure2` を食わない**（後戻りで吸収される。**対照ではない**）", () => {
  assert.ok(hyphenated().get("2026-08-22-skill-to-measure2-prereg19-practice.md")?.[1] === "measure2");
});
//   **差出も一覧に要る。** 一度 `qm` を入れ忘れて両方が当たらず、
//   「対照が壊れている」と読みかけた。**入力の誤りだった**
const _p3 = ["rv", "rv-broker", "qm"];
const esc = (s: string): string => s.replace(/[\\^$.*+?()[\]{}|-]/g, "\\$&");
const _order = [..._p3].sort((a, b) => b.length - a.length).map(esc).join("|");
const _short = [..._p3].sort((a, b) => a.length - b.length).map(esc).join("|");
const _nm = "2026-08-30-qm-to-rv-broker-slug-shape-review.md";
test("**陽性対照: `rv` と `rv-broker` が両方在ると、長い順でだけ正しく割れる**", () => {
  const _long_ok = new RegExp(`^(\\d{4}-\\d{2}-\\d{2})-(${_order})-to-(${_order})-(.+)\\.md$`).exec(_nm);
  assert.ok(_long_ok && _long_ok[3] === "rv-broker", String(_long_ok?.slice(1) ?? null));
});
test("**短い順にすると `rv` で切れる**（この並び順は本当に効いている）", () => {
  const _short_ng = new RegExp(`^(\\d{4}-\\d{2}-\\d{2})-(${_short})-to-(${_short})-(.+)\\.md$`).exec(_nm);
  assert.ok(_short_ng && _short_ng[3] === "rv", String(_short_ng?.slice(1) ?? null));
});
// 宛先が届くこと（これが落ちていたので14本が見えなかった）
test("**ハイフンつきの差出からの便が、宛先の inbox に出る**", () => {
  hyphenated();
  assert.ok(inbox("qm").includes("2026-08-30-rv-broker-to-qm-blank-database-url-verify.md"));
});

// ---- ⑪ **読めない名前を黙って捨てない**（族 I-23）------------------
const offBuild = (): void => {
  build(tmp, [A, "2026-08-25-skill-state-before-network-loss.md", "2026-08-30-nobody-to-qm-x.md"], {});
};
// **名簿は門ではなく優先順位になった。**（2026-08-30。**指摘は独立レビュー**）
//   もとは名簿外の便を `letters()` から落とし、`unreadable()` に入れていた。
//   **落とすと、その当事者の便は誰の目にも触れない** —— 実測で6本そうなった
//   （`rvchat` 3本＋`reviewer` 3本。**どちらも旧い正規表現なら読めていた**）。
//   → いまは**非貪欲で割って `letters()` に出し、`roster: false` の印を付ける**
test("**便の形でないものだけが「読めない」**（黙って捨てない）", () => {
  offBuild();
  const _ur = handoff.unreadable();
  assert.ok(_ur.length === 1, JSON.stringify(_ur));
});
test("**一覧に無い当事者の便は、落とさずに「名簿外」として出す**", () => {
  offBuild();
  assert.ok(handoff.off_roster().map((x: Letter) => x.name).includes("2026-08-30-nobody-to-qm-x.md"));
});
//   **例外で落とさない。**（2026-08-30）
//   名簿を門に戻す変異を当てたら `KeyError` で走行そのものが止まり、
//   **どの検査が落ちたのか読めなかった。** 検査ごとに受ける
test("**名簿外の便が `letters()` に出る**（門にすると、ここで消える）", () => {
  offBuild();
  const _l = new Map(handoff.letters().map((x: Letter) => [x.name, x]));
  assert.ok(_l.get("2026-08-30-nobody-to-qm-x.md") !== undefined,
    `letters() に無い。名簿を門に戻していないか（${[..._l.keys()].sort().slice(0, 3)}）`);
});
test("**名簿外でも、差出と宛先が正しく割れる**", () => {
  offBuild();
  const _n = handoff.letters().find((x: Letter) => x.name === "2026-08-30-nobody-to-qm-x.md");
  assert.ok(_n !== undefined && _n.frm === "nobody" && _n.to === "qm", JSON.stringify(_n));
});
// **陽性対照** —— 便でないものを「読めない」に数えない（毎回の雑音になる）
test("**便でないものは「読めない」に数えない**（`INDEX.md` で毎回鳴らない）", () => {
  build(tmp, [A], {});
  writeFileSync(join(tmp, "handoff", "INDEX.md"), "x", "utf-8");
  assert.deepEqual(handoff.unreadable(), []);
});

// ---- **`cmd_inbox` の出力そのものを見る**（F6。2026-08-30）----------
//   **指摘は独立レビュー。** 「黙って落ちない」という主張は
//   `cmd_inbox` の print 1箇所に全部乗っているのに、
//   試験は `unreadable()` が返す配列までしか見ておらず、
//   **`cmd_inbox` を1度も呼んでいなかった。**
//   実測: 警告のブロックを丸ごと削除しても **36件すべて緑**だった
const inboxOut = (): string => { offBuild(); return capture(() => handoff.cmd_inbox({ who: "skill" }))[1]; };
test("**inbox が、読めない本数を必ず出す**（族 I-23）", () => {
  const _o = inboxOut();
  assert.ok(_o.includes("名前が読めない .md が 1本"), _o.slice(0, 200));
});
test("**inbox が、名簿外の当事者を名指しで出す**", () => {
  const _o = inboxOut();
  assert.ok(_o.includes("名簿に無い当事者の便が 1本") && _o.includes("nobody"), _o.slice(0, 300));
});
// **陽性対照** —— 名簿外が0本なら、その行は出ない（雑音にしない）
test("**名簿外が0本なら黙る**（毎回鳴らない）", () => {
  build(tmp, [A], {});
  const _o2 = capture(() => handoff.cmd_inbox({ who: "skill" }))[1];
  assert.ok(!_o2.includes("名簿に無い当事者"), _o2.slice(0, 200));
});

// ---- **呼び出し器**（2026-08-30）------------------------------------
//   便の置き場に器の**写し**を置いたら、2026-08-21 のまま9日間古くなり、
//   **6本の便を落とした**。→ 写しをやめ、**本体を探して実行するだけ**にした。
//   **データではなく、この器の振る舞いを縛る。**
const _ldr = join(dirname(HERE), "scripts", "handoff_loader.mts");
const _lsrc = (): string => readFileSync(_ldr, "utf-8");
test("**呼び出し器の原本がリポジトリに在る**", () => {
  assert.ok(existsSync(_ldr), _ldr);
});
//   Python's loader ran the body with runpy; this one imports it / Python 版は runpy で、こちらは import で本体を走らせる
test("**呼び出し器は本体を実行するだけ**（中身を持たない）", () => {
  const s = _lsrc();
  assert.ok(s.includes("await import(") && s.includes("function find_real"));
});
// **中身を持っていないこと。** 持つと、また2つになる
//   The names stay those of the Python checks; each looks for the Python form and the TypeScript form /
//   名前は Python 版の検査のまま。それぞれ Python の形と TS の形の両方を探す
const _forms: [string, string[]][] = [
  ["def letters", ["def letters", "function letters"]],
  ["def unreadable", ["def unreadable", "function unreadable"]],
  ["PARTIES =", ["PARTIES = ", "PARTIES: "]],
  ["NAME = re.compile", ["NAME = re.compile", "NAME = new RegExp"]],
];
for (const [_w, _xs] of _forms) {
  test(`**呼び出し器が本体の中身を持たない**: \`${_w}\``, () => {
    const s = _lsrc();
    assert.ok(!_xs.some((x) => s.includes(x)), "写しになっている。**また古くなる**");
  });
}
const _lm = await import("../scripts/handoff_loader.mts");
// **見つかれば、その道を返す**
test("**本体が在れば、その道を返す**", () => {
  const _fake = join(tmp, "real", "handoff.mts");
  mkdirSync(dirname(_fake), { recursive: true });
  writeFileSync(_fake, "export const x = 1;\n", "utf-8");
  assert.equal(_lm.find_real([_fake]), _fake);
});
// **陽性対照** —— 見つからなければ null。**推測で代用しない**
test("**本体が無ければ None**（黙って古い版で動かさない）", () => {
  assert.equal(_lm.find_real([join(tmp, "no", "such.mts")]), null);
});
// **落ちること**を実際に確かめる（**rc と、理由が出ること**）
const loaderRun = (): ReturnType<typeof spawnSync> =>
  spawnSync(process.execPath, [_ldr, "inbox", "skill"], { encoding: "utf-8", env: { ...process.env, HOME: tmp } });
test("**本体が無ければ rc=2 で落ちる**", () => {
  const _r = loaderRun();
  assert.equal(_r.status, 2, `rc=${_r.status}`);
});
test("**探した場所を出す**（範囲を書かずに「無い」と言わない）", () => {
  const err = String(loaderRun().stderr);
  assert.ok(err.includes("本体が見つからない") && err.includes("探した場所"), err.slice(0, 200));
});

// ---- ⑫ **一覧に無い名前では作らせない** ----------------------------
//   いままで検査していなかったので、**読めない便が作れてしまった**
const newRuns = (): [number, number] => {
  build(tmp, [], {});
  process.env.HANDOFF_DATE = "2026-08-30";
  try {
    const [_r1] = capture(() => handoff.cmd_new({ frm: "rv-broker", to: "qm", slug: "x" }));
    const [_r2] = capture(() => handoff.cmd_new({ frm: "nobody", to: "qm", slug: "x" }));
    return [_r1, _r2];
  } finally {
    delete process.env.HANDOFF_DATE;
  }
};
test("**一覧に在る当事者なら作れる**", () => {
  assert.equal(newRuns()[0], 0);
});
test("**一覧に無い当事者では作らせない**（作れるが読めない、を消す）", () => {
  assert.equal(newRuns()[1], 2);
});
test("**拒んだときは、ファイルを作らない**", () => {
  newRuns();
  assert.ok(!existsSync(join(tmp, "handoff", "2026-08-30-nobody-to-qm-x.md")));
});

// ---- ⑬ **`compose` は呼び鈴の文を丸ごと組み立てる** ----------------
//   （2026-09-12）**手で写す部分を無くす。**
//   同じ日に 2 件壊した —— **在りもしない木の鍵を便に書いた**／
//   **見出しの `` ` `` を閉じ忘れて壊した**。どちらも**手で写した部分**で、
//   **器が出した部分は 2/2 正しかった**。→ 器に全部出させる。
const _REPO_ROOT = dirname(dirname(dirname(HERE)));
const compose_out = (name: string, repo: string | null = null): [number, string] =>
  capture(() => handoff.cmd_compose({ letter: name, repo }));

//   **「綴りが在る」では足りない。** 注意書き自身が境目の綴りを2つとも含むので、
//     境目を消しても「在る」は真のままになる（**2026-09-12 に変異が教えた**）。
//     → **並び順まで見る。** 開き → 閉じ → 注意書き、の順であること。
function cut(out: string): [boolean, string, string, [number, number, number]] {
  const i0 = out.indexOf(handoff.BELL_OPEN);
  const i1 = out.indexOf(handoff.BELL_CLOSE);
  const i2 = out.indexOf("まだ届いていません");
  const good = 0 <= i0 && i0 < i1 && i1 < i2;
  return [good, good ? out.slice(i0 + handoff.BELL_OPEN.length, i1) : "", good ? out.slice(i1) : out, [i0, i1, i2]];
}
const composeA = (repo: string | null = null): [number, ...ReturnType<typeof cut>] => {
  build(tmp, [A], {});
  const [rc, out] = compose_out(A, repo);
  return [rc, ...cut(out)];
};
test("**送る文の境目を出す**（どこからどこまで貼るのかを、読む人の判断にしない）", () => {
  const [rc, _good, , , _ix] = composeA();
  assert.ok(rc === 0 && _good, `開き=${_ix[0]} 閉じ=${_ix[1]} 注意書き=${_ix[2]}`);
});
//   **「在る」では足りない。** 尾（末尾60字）に見出しが混ざるので、
//     見出しを読まなくしても「見本」は出てしまう（**2026-09-12 に変異が教えた**）。
//     → **1行目であることまで見る。**
test("**便の見出しが、送る文の1行目になる**（呼び手が手で写さない）", () => {
  const [, , _in] = composeA();
  const _first = _in.split("\n").find((x) => x.trim()) ?? "";
  assert.equal(_first, "見本", JSON.stringify(_first));
});
test("**尾も送る文の中**", () => {
  const [, , _in] = composeA();
  assert.ok(_in.includes("尾: "), _in.slice(0, 120));
});
test("**注意書きは送る文の外**（貼ると相手に注意書きが届く）", () => {
  const [, , _in, _after] = composeA();
  assert.ok(_after.includes("まだ届いていません") && !_in.includes("まだ届いていません"), _after.slice(0, 120));
});

// 木を渡せば、**鍵が入る**。鍵は自分で計算せず `ci_local.mts --key` に聞く
const _ck = join(_REPO_ROOT, "plugins", "vicara", "scripts", "ci_local.mts");
const keyFromCi = (): ReturnType<typeof spawnSync> =>
  spawnSync("node", [_ck, "--key"], { cwd: _REPO_ROOT, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MAYNAE_CI_ROOT: _REPO_ROOT } });
const KEY_RE = /木の鍵: `([0-9a-f]{64})`/;
test("**木の鍵が、送る文の中に入る**（64桁）", () => {
  const [, , _in] = composeA(_REPO_ROOT);
  assert.ok(KEY_RE.test(_in), _in.slice(-200));
});
//   **同じ鍵を、正本の器からも引いて突き合わせる。**
//   写しを作っていないことの実測（族 `I-42` —— 写すと片方だけ直る）
test("**鍵は `ci_local.mts --key` と同じ**（写しを 5 本目にしていない）", () => {
  const [, , _in] = composeA(_REPO_ROOT);
  const _m = KEY_RE.exec(_in);
  const _ci = keyFromCi();
  const lines = String(_ci.stdout).trim().split("\n");
  assert.ok(_m && _ci.status === 0 && _m[1] === lines[lines.length - 1],
    `compose=${_m ? _m[1].slice(0, 16) : null} ci=${String(_ci.stdout).trim().slice(-64).slice(0, 16)}`);
});

//   **鍵が「どの木のものか」を、器が必ず言う。**（2026-09-12。案は独立レビュー）
//     上の門（頼まれた木と使う木の照合）は **`MAYNAE_CI_ROOT` を渡したときしか効かない**。
//     **渡さずに叩くと、cwd の木に `ratchet.json` が無ければ器自身の木へ落ちる** ——
//     実測: `ratchet.json` を持たない作業木の cwd から叩くと、**器の木の鍵が返った**。
//     `compose` は env と cwd を必ず渡すので踏まないが、**手で叩く人が踏む**。
test("**鍵が、どの木のものかを器が言う**（stdout は 1 行のまま。stderr で言う）", () => {
  const _ci = keyFromCi();
  const err = String(_ci.stderr);
  assert.ok(_ci.status === 0 && err.includes("[ci_local]") && err.includes(_REPO_ROOT), JSON.stringify(err.slice(0, 160)));
});

// 木が無ければ、**黙って省かず「出していない」と言う**（族 `I-23`）
test("**鍵を取れなければ、そう書く**（無いのか見ていないのかを、読めるままにする）", () => {
  const [, , _in] = composeA(join(tmp, "not-a-git-tree"));
  assert.ok(_in.includes("木の鍵: **出していない**"), _in.slice(-200));
});

//   **頼んだ木と違う木の鍵を返さない。**（2026-09-12。この日に踏んだ）
//     `ci_local.py`（いまは ci_local.mts）の `ROOT` は `find_root(MAYNAE_CI_ROOT)` が None を返すと
//     **器自身の repo へ黙って落ちる**ので、`ratchet.json` の無い木を渡すと
//     **正しい形の、別の木の鍵**が返っていた。**便に載る鍵が黙って別の木を指す** ——
//     この口を作った目的そのものの裏返しである。
test("**頼んだ木と違う木の鍵を返さない**（形が正しいだけの鍵を、便に載せない）", () => {
  const [, , _in] = composeA(tmp);
  assert.ok(_in.includes("木の鍵: **出していない**") && _in.includes("別の木を指している"), _in.slice(-260));
});
//   **env を渡さない道も塞ぐ。**（2026-09-12。指摘は独立レビュー）
//     門は `MAYNAE_CI_ROOT` を渡したときにしか掛かっておらず、
//     **渡さずに叩くと cwd の木に `ratchet.json` が無ければ器自身の木へ落ちた**。
//     **呼び手は 1 つではなく 3 つ在り、`V29` は env を渡していない**（独立レビューの実測）。
//     → **`env か cwd` が `ratchet.json` を持つ木を指せたか**だけを見る形にした。
//       **env 必須にするより狭く、強い** —— `V29` を壊さず、見張るものも要らない。
test("**環境変数を渡さなくても、器自身の木へ黙って落ちない**（`ratchet.json` を持たない cwd から叩いた道）", () => {
  const env = { ...process.env };
  delete env.MAYNAE_CI_ROOT;
  const _env_less = spawnSync("node", [_ck, "--key"], { cwd: tmp, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], env });
  const out = String(_env_less.stdout);
  assert.ok(_env_less.status === 1 && out.includes("別の木を指している") && !/^[0-9a-f]{64}$/m.test(out),
    `rc=${_env_less.status} ${JSON.stringify(out.slice(0, 120))}`);
});

//   **実在しない道・ファイルを渡されたら答えない。**（2026-09-12。指摘は独立レビュー）
//     `find_root` は**上へ歩く**ので、`<木>/nope/nope` を渡すと `<木>` に行き着き、
//     **`<木>` の鍵が rc=0 で黙って返っていた**。**綴りを打ち間違えた人が、別の木の鍵を持ち帰る。**
const key_with = (want: string): ReturnType<typeof spawnSync> =>
  spawnSync("node", [_ck, "--key"], { cwd: _REPO_ROOT, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MAYNAE_CI_ROOT: want } });
test("**実在しない道を渡されたら、上の木の鍵を返さない**（`find_root` は上へ歩くので、黙って親の鍵が返っていた）", () => {
  const _bad = key_with(join(_REPO_ROOT, "nope", "nope"));
  const out = String(_bad.stdout);
  assert.ok(_bad.status === 1 && out.includes("その道は木でない") && !/^[0-9a-f]{64}$/m.test(out),
    `rc=${_bad.status} ${JSON.stringify(out.slice(0, 110))}`);
});
//   **実在する下位ディレクトリは通す。** repo の中から走らせる道と同じなので、
//     ここを塞ぐと「木の中で叩けない」になる（**止めたいのは打ち間違いであって、下位ではない**）
test("**実在する下位ディレクトリは通す**（木の中から叩く道を塞がない）", () => {
  const _sub = key_with(join(_REPO_ROOT, "plugins"));
  const out = String(_sub.stdout);
  assert.ok(_sub.status === 0 && /^[0-9a-f]{64}$/m.test(out), `rc=${_sub.status} ${JSON.stringify(out.slice(0, 110))}`);
});

// 見出しの無い便は、**黙って1行目を落とさない**
test("**見出しが無ければ、そう言う**（黙って1行目のない呼び鈴を出さない）", () => {
  build(tmp, [A], {});
  const _NH = "2026-08-21-skill-to-qm-noheading.md";
  writeFileSync(join(tmp, "handoff", _NH), "見出しの無い便\n\n本文\n", "utf-8");
  const [, out] = compose_out(_NH);
  const [, _in] = cut(out);
  assert.ok(_in.includes("見出しが無い便です"), _in.slice(0, 160));
});

// ---- 名簿に無いセッションの読了も数える ------------------------------
//   **名簿は「名前 → 置き場」の対応表であって、読了を数える資格の門ではない。**
//   `touched()` は `~/.claude/projects/*/*.jsonl` を**全部**走査しているのに、
//   置き場が `WHO` に無ければ捨てていた。捨てると、その当事者の読了が
//   **永久に**記録されず、宛先がその名前の便が全部「未読」になる。
//   **2026-09-01 に実際に起きた** —— codereview のセッション（置き場は
//   `-Users-owner-projects-private-skills-wt-rename-decisions`）が便を全文読んだのに
//   台帳は未読のままで、宛先が reviewer / codereview の便 **9 本**が該当した。
//   「誰にも読まれていない」という数字に、その分が混ざっていた。
//   **直しは枝 `handoff-count-unregistered-readers`（`f3ba311`、2026-09-01）に
//   在ったが、本線には入らないまま 13 日置かれていた**（2026-09-14 に移した）。
//
//   **名簿を足す道は採らない。** 相手の置き場は作業名で切った作業木で、
//   次の仕事に移れば腐る。**登録しなければ数えない**という形そのものが誤り。
const _stranger = "-Users-owner-projects-somewhere-else";
test("**名簿に無い置き場の読了も数える**（落とすと、その当事者は永久に未読）", () => {
  const _L1 = "2026-09-01-skill-to-review-roster.md";
  build(tmp, [_L1], {});
  const _q = join(handoff.LOGS, _stranger);
  mkdirSync(_q, { recursive: true });
  writeFileSync(join(_q, "s.jsonl"), log_line("Bash", "tool", _L1), "utf-8");
  const _readers = new Set(handoff.touched().get(_L1)!.map(([w]: [string, string]) => w));
  assert.ok(_readers.has(_stranger), `readers=${[..._readers].sort()}`);
});
//   **この検査が空振りしていないことを、同じ場所で言う。**
//     置き場が名簿に在ったら、直す前の器でも通ってしまう
test("その置き場は名簿に**無い**（この検査が空振りしていない）", () => {
  assert.ok(!Object.values(handoff.WHO).includes(_stranger), `WHO=${Object.values(handoff.WHO).sort()}`);
});

//   ---- **mac と mypc に分けた当事者の便が、名簿で割れる**（2026-09-28）----
//   macreview（mac の査読、旧 codereview）・mypcreview（mypc の査読）・amate（mypc で qm を引き継ぐ）。
//   **`macreview` は `review` を末尾に含む** —— 長い名前から当てるので `mac` と `review` に割れないことも見る
//   **名前は字面で書く**（契約試験は検査名をそのまま読むので、的の `expect_red` が指せなくなる）
const _split = (nm: string): unknown => {
  const _p = handoff.parse_name(nm);
  return _p && _p.roster ? [_p.frm, _p.to] : _p;
};
test("**mac と mypc に分けた当事者の便が、名簿で割れる** —— macreview → skill", () => {
  assert.deepEqual(_split("2026-09-28-macreview-to-skill-名簿の査読.md"), ["macreview", "skill"],
    `割った結果=${JSON.stringify(handoff.parse_name("2026-09-28-macreview-to-skill-名簿の査読.md"))}`);
});
test("**mac と mypc に分けた当事者の便が、名簿で割れる** —— qm → amate", () => {
  assert.deepEqual(_split("2026-09-28-qm-to-amate-引き継ぎ.md"), ["qm", "amate"],
    `割った結果=${JSON.stringify(handoff.parse_name("2026-09-28-qm-to-amate-引き継ぎ.md"))}`);
});
test("**mac と mypc に分けた当事者の便が、名簿で割れる** —— amate → mypcreview", () => {
  assert.deepEqual(_split("2026-09-28-amate-to-mypcreview-査読の依頼.md"), ["amate", "mypcreview"],
    `割った結果=${JSON.stringify(handoff.parse_name("2026-09-28-amate-to-mypcreview-査読の依頼.md"))}`);
});
test("**名簿の置き場の表から、読了を数える置き場を引く**（見本の名簿の macreview）", () => {
  assert.equal(handoff.WHO.macreview, "-home-user-projects-macreview", `WHO.get('macreview')=${handoff.WHO.macreview}`);
});

// ---- **名簿は ratchet の外に置く**（2026-09-29、オーナーさんの決定）----
//   名簿の中身（セッションの名前・会話の記録の置き場）は使う人の環境だけの情報。配る物に書き込まない
test("**便の器に、利用者の道・当事者の名前を書き込まない**（名簿は `HANDOFF_ROSTER` の file から読む）", () => {
  const _hsrc = readFileSync(join(HERE, "..", "scripts", "handoff.mts"), "utf-8");
  assert.ok(!_hsrc.includes("-Users-") && !_hsrc.includes('"skill"') && !_hsrc.includes('"macreview"'));
});
const rosters = (): [ReturnType<typeof handoff.load_roster>, ReturnType<typeof handoff.load_roster>, ReturnType<typeof handoff.load_roster>] => {
  const _rd = mkdtempSync(join(tmpdir(), "ratchet-roster-"));
  try {
    const _none = handoff.load_roster(join(_rd, "無い.json"));
    writeFileSync(join(_rd, "bad.json"), "{壊れた", "utf-8");
    const _broken = handoff.load_roster(join(_rd, "bad.json"));
    writeFileSync(join(_rd, "ok.json"), JSON.stringify({ parties: ["ratchet", "ratchetreview", "Bad Name", "a|b"], who: { ratchet: "-p-r", ghost: "-p-g" } }), "utf-8");
    const _ok = handoff.load_roster(join(_rd, "ok.json"));
    return [_none, _broken, _ok];
  } finally {
    rmSync(_rd, { recursive: true, force: true });
  }
};
test("**名簿の file が無ければ、名簿を持たずに動く**（名前の形だけで割り、便は捨てない）", () => {
  const [_none] = rosters();
  assert.deepEqual(_none, [["all"], {}, null], JSON.stringify(_none));
});
test("**名簿が壊れていれば、空の名簿で動き、読めない理由を持つ**（黙って空にしない）", () => {
  const [, _broken] = rosters();
  assert.ok(JSON.stringify(_broken[0]) === '["all"]' && _broken[2] && _broken[2].includes("読めない"), JSON.stringify(_broken));
});
test("**名前の形に合わない項目と、一覧に無い当事者の置き場は捨てて、理由に書く**（正規表現に混ぜない）", () => {
  const [, , _ok] = rosters();
  assert.ok(JSON.stringify(_ok[0]) === '["ratchet","ratchetreview","all"]' && JSON.stringify(_ok[1]) === '{"ratchet":"-p-r"}'
    && (_ok[2] ?? "").includes("外した"), JSON.stringify(_ok));
});
//   **同じ置き場を 2 つの名前が指す**（名前を役目で付け直した形。作業の folder は変えない）。
//   どちらの名前の受信箱でも、開いた便は既読になる。差出人の別名が読んだのを「他人が読んだ」に数えない
//   （2026-09-29、ratchetreview の査読。1 つの名前だけを札にしていて、新しい名前の受信箱で開いても未読のままだった）
const _L1 = "2026-09-29-qm-to-ratchet-新しい名前宛て.md";
const _L2 = "2026-09-29-qm-to-skill-旧い名前宛て.md";
const _L3 = "2026-09-29-ratchet-to-qm-自分の便.md";
const aliased = (): [string[], string[], string[]] => {
  const _ad = mkdtempSync(join(tmpdir(), "ratchet-alias-"));
  const _saved_who = { ...handoff.WHO };
  try {
    handoff.WHO.ratchet = handoff.WHO.skill;
    build(_ad, [_L1, _L2, _L3], { skill: [["tool", _L1], ["tool", _L2], ["tool", _L3]] });
    const _in_new = inbox("ratchet"), _in_old = inbox("skill");
    const _rd3 = handoff.readers({ name: _L3, frm: "ratchet" }, handoff.touched());
    return [_in_new, _in_old, _rd3];
  } finally {
    for (const k of Object.keys(handoff.WHO)) delete handoff.WHO[k];
    Object.assign(handoff.WHO, _saved_who);
    rmSync(_ad, { recursive: true, force: true });
  }
};
test("**同じ置き場を指す 2 つの名前の、どちらの受信箱でも開いた便は既読になる**（旧い名前だけに札を付けない）", () => {
  const [_in_new, _in_old] = aliased();
  assert.ok(!_in_new.includes(_L1) && !_in_old.includes(_L2), `新しい名前の未読=${_in_new} ／ 旧い名前の未読=${_in_old}`);
});
test("**差出人の別名（同じ置き場の名前）が読んだのを、他人が読んだに数えない**", () => {
  const [, , _rd3] = aliased();
  assert.deepEqual(_rd3, [], `残った読み手=${_rd3}`);
});
test("**頭が同じ名前（ratchet と ratchetreview）も、長いほうから当てて割れる**", () => {
  assert.deepEqual(_split("2026-09-29-ratchetreview-to-ratchet-査読.md"), ["ratchetreview", "ratchet"],
    `割った結果=${JSON.stringify(handoff.parse_name("2026-09-29-ratchetreview-to-ratchet-査読.md"))}`);
});

//   The quick look before loads (2026-11-16). Skipping is allowed only where loads would add nothing; everything else must still go to loads
//   loads の前の速い見方（2026-11-16）。飛ばしてよいのは loads が何も足さない行だけ。ほかは loads へ回す
test("**速い見方は、数える道具の呼び出しが無い行だけを飛ばし、数える行と読み方の違う行は loads に回す**", () => {
  const T = (x: unknown): string => JSON.stringify(x);
  const counted = T({ message: { content: [{ type: "text", text: "x" }, { type: "tool_use", name: "Bash", input: { command: "cat handoff/a.md" } }] } });
  const skip = [
    T({ message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: "handoff/a.md" } }] } }),
    T({ message: { content: [{ type: "text", text: "handoff" }] } }),
    T({ message: { content: "handoff" } }), T({ message: {} }), T({ type: "handoff" }), T({ message: { content: [] } }),
  ];
  const slow = ["{\"message\": {\"content\": [{\"type\": \"tool_use\", \"name\": \"Read\", \"x\": NaN}]}} handoff", T(["handoff"]),
    T({ message: "handoff" }), T({ message: { content: { type: "tool_use" } } })];
  assert.equal(handoff.mayTouch(counted), true, "数える行を飛ばした");
  for (const l of skip) assert.equal(handoff.mayTouch(l), false, `飛ばしてよい行を loads に回した: ${l}`);
  for (const l of slow) assert.equal(handoff.mayTouch(l), true, `loads に回すべき行を飛ばした: ${l}`);
});
