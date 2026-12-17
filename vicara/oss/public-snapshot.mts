// public-snapshot — **the marker of the public copy, and the tests that only make sense in the private repo.**
// public-snapshot —— **公開の写しの印と、非公開の repo でだけ意味のある試験。**
//
//   Why. (2026-12-16) The public son-risa/vicara is a snapshot of this repo without its history and without the word lists. Seven checks
//   were red on its CI from the first run (12-15): one looks for the promise cards' commits in the history, three count the deny words
//   of a list the snapshot does not carry, three test check_oss's words. The export script (export.mts) writes the marker; the tests named
//   here skip when they see it and say why, and the export drops the mutation targets aimed at them (they cannot turn red there).
//   The words are checked before every push instead: the export and the watcher run the gate's checkTarget with the owner's list.
//   なぜ。（2026-12-16）公開の son-risa/vicara はこの repo の写しで、履歴も語の一覧も持たない。写しの CI は 1 回目（12-15）から 7 件が赤だった:
//   約束カードの commit を履歴に探す 1 件、写しに無い一覧の語を数える 3 件、check_oss の語を試す 3 件。書き出しの台本（export.mts）が印を書く。
//   ここに名を挙げた試験は、印を見たら理由を言って飛ばす。台本は、それらを狙う変異の的を写しから外す（そこでは赤にならない）。
//   語は代わりに push の前に毎回確かめる: 台本と見張りが、門と同じ checkTarget をオーナーの一覧で当てる。
import { existsSync } from "node:fs";
import { join } from "node:path";

/** The marker the export writes at the copy's root / 台本が写しの根に書く印 */
export const SNAPSHOT_MARK = ".vicara/public-snapshot";
export const SNAPSHOT_TEXT = "This tree is a public snapshot of the private development repo. It carries no history; the commits that promise cards name live there.\n";

/** Parts of the titles of the tests that skip in the copy. The export drops the targets whose expect_red holds one of them /
 *  写しで飛ばす試験の題の一部。台本は、expect_red にこのどれかを含む的を外す */
export const PRIVATE_ONLY: readonly string[] = [
  "約束カードの origin.commit は、いまの履歴に在る",   // the copy has no history / 写しは履歴を持たない
  "禁止語を含む行が、天井と同じ数",                    // the list (data/deny_words.txt) is not copied / 一覧は写さない
  "門が画面に出す文に、禁止語が 0",
  "配るスキル（skills/ の下）に、禁止語が 0",
];

/** Whether a tree is the public copy / 木が公開の写しか */
export const inSnapshot = (repo: string): boolean => existsSync(join(repo, SNAPSHOT_MARK));

/** Whether a mutation target aims at a test that skips in the copy / 的が写しで飛ぶ試験を狙うか */
export const privateOnlyTarget = (expectRed: unknown): boolean => typeof expectRed === "string" && PRIVATE_ONLY.some((p) => expectRed.includes(p));

/** In a test: true (after t.skip) when the tree is the copy. A test that calls this without being on the list throws, so the list and the
 *  tests cannot drift apart (a skipped test whose targets stay in the copy would leave the copy's mutation stage red) /
 *  試験の中で: 木が写しなら t.skip して true。表に無い試験が呼べば例外（表と試験がずれない。飛ぶ試験の的が写しに残ると、写しの変異の段が赤になる） */
export function skipInSnapshot(t: { name: string; skip: (why?: string) => void }, repo: string): boolean {
  if (!PRIVATE_ONLY.some((p) => t.name.includes(p))) throw new Error(`skipInSnapshot: "${t.name}" is not on PRIVATE_ONLY (vicara/oss/public-snapshot.mts)`);
  if (!inSnapshot(repo)) return false;
  t.skip(`公開の写し（${SNAPSHOT_MARK}）: 非公開の repo でだけ測る。語は書き出しの前にオーナーの一覧で確かめる / public snapshot: measured in the private repo only`);
  return true;
}
