// The original of the loader, handed out to the letters' folder (HANDOFF_DIR) (P4 bundle 7, 2026-11-16: rewritten from handoff_loader.py).
// **呼び出し器の原本。** 便の置き場（`HANDOFF_DIR`）へ配る。（P4 束 7、2026-11-16: handoff_loader.py を書き直した）
//
// **ここが出所である。** 配った先を直さない —— 直すとまた2つになる。
//
//     原本  plugins/vicara/scripts/handoff_loader.mts   ← **契約試験が縛る**（2026-09-08 に skill-ops から移した）
//     配布先 <HANDOFF_DIR>/handoff.mts                  ← 生成物。手で書かない
//
// 配り方:
//
//     cp plugins/vicara/scripts/handoff_loader.mts <便の置き場>/handoff.mts
//
// **この file は単独で置かれる。** だから相対の import を持たない（配布先の横には何も無い）。
//
// ---
//
// 本体は vicara の repo（`son-risa/vicara`）に在る。便の置き場には置かない。
//
// ## なぜこれが在るか（2026-08-21 → 2026-08-30）
//
// 器を最初にここへ置いたのは**一時しのぎ**だった。当時の便に理由が書いてある。
//
//     2026-08-21-skill-to-all-inbox.md「5. 置き場について」
//       いま   <便の置き場>/handoff.py（置き場は git にしてあります）
//       なぜ   **measure が第0便を走行中**で、private-skills の HEAD を動かせない
//       あとで scripts/ へ**移し**、**契約試験に載せる**（いまは plugins/vicara/scripts/）
//
// 移動は同じ日に起きた（`ec86911`）。**ところが実際にやったのは「移す」ではなく
// 「写す」で、元が残った。** 写しは 2026-08-21 21:48 のまま一度も更新されず、
// **9日ぶんの直しが1つも届かなかった。**
//
//     旧い `NAME`（`([a-z]+)`）        → 差出・宛先にハイフンを許さない
//     `parse_name` が無い              → 名簿外の当事者の便を黙って落とす
//     `cmd_new` の名簿検査が無い        → 名簿に無い当事者の便が作り放題
//
// 実測（2026-08-30）: 名簿を書いた3時間後に `rvchat` の便が3本、その数時間後に
// `reviewer` が3本現れた。**合計6本。この写しが最も疑わしい経路だった。**
//
// ## この形にした理由 —— **出所を1つにする**
//
// 配り直す形（写しを新しくする）は、**また古くなる**。8日で9日ぶんの差が出た。
// → **ここは本体を探して実行するだけにする。** 呼び方は変わらない。
//
//     node <便の置き場>/handoff.mts inbox qm
//
// **見つからなければ、黙って古い版で動かず、大きな声で落ちる。**
// 「動いているように見えて古い」が、いちばん高くついた。
//
// 発見者: 独立レビュー（2026-08-30、F8）。**便の置き場の写しが9日間古かった**
import { opendirSync, realpathSync, statSync } from "node:fs";
import { userInfo } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

// **単調な印。変えるたびに 1 つ上げる。**（2026-09-12。独立レビューの案）
//   **file system に聞かず、file 自身に持たせる。**
//   もとは `V28` が **mtime** で「配布先と原本のどちらが新しいか」を決めていたが、
//   **`git worktree add` / `git checkout` は書き出した file の mtime を「いま」にする**。
//   実測（2026-09-12。独立レビューが実演し、こちらでも再現）:
//     commit `0348268`（**98 行**、commit の日付 09-09 11:49）を**新しく checkout** すると
//     原本の mtime が **09-12 06:58** になり、配布先（06:47、**120 行**）より新しく見える
//     → `V28` が「**STALE 配布先が古い。cp で直す**」と言う。**98 行で 120 行を上書きする向き。**
//   **mtime が測るのは「この disk にいつ書かれたか」で、「どちらの版が歴史で後か」ではない。**
//   → **印を中に持つ。** 木にも disk にも依らない全順序になる。
//   7 (2026-11-16): the body and the loader are TypeScript; the candidates name handoff.mts / 本体と呼び出し器を TS にし、候補は handoff.mts を指す
export const LOADER_VERSION = 11;   // 2026-12-23: 案内の repo の名前を son-risa/vicara に（10 は 2026-12-20: 公開の repo が正本になり、注の名前が変わった版を配り直した。9 は 0.65.41: 改名の切り替えの間だけ足していた旧い置き場（local/ratchet・plugins/ratchet）を外した（8 は 2026-11-17: 探す置き場を plugins/vicara・local/vicara・projects/vicara に（7 は 11-16 に TS に、6 は 10-26 に環境変数を MAYNAE_ に）））

/** os.path.join / os.path.join と同じ（"/" で始まる部分からやり直す） */
function join(...ps: string[]): string {
  let out = "";
  for (const p of ps) out = p.startsWith("/") ? p : !out || out.endsWith("/") ? out + p : `${out}/${p}`;
  return out;
}
/** os.path.isfile / os.path.isfile */
const isFile = (p: string): boolean => { try { return statSync(p).isFile(); } catch { return false; } };
const isDir = (p: string): boolean => { try { return statSync(p).isDirectory(); } catch { return false; } };
/** sorted() of str: by code point / 文字の番号の順 */
const cmpCp = (a: string, b: string): number => {
  const x = [...a], y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].codePointAt(0)! - y[i].codePointAt(0)!;
  return x.length - y.length;
};

// **本体の候補。** 増やすときは、**必ず契約試験にも足すこと**
//   （`plugins/vicara/tests/test_handoff_letters.ts` の「呼び出し器」の節）
//   os.path.expanduser("~"): HOME without its trailing "/", else the passwd entry / HOME（末尾の / を落とす）、無ければ passwd
const HOME = process.env.HOME === undefined ? userInfo().homedir : process.env.HOME.replace(/\/+$/, "") || "/";
// **置き場を直書きしない。**（2026-08-30。**`check_skill` の ABS_PATH が捕まえた**）
//   もとは利用者の家の下を直に書いており、**このリポジトリ自身が
//   禁じている形**だった（規約 `docs/00`「絶対パスを書かない」）。
//   別の機械では動かない。→ **環境変数で渡せるようにし、既定は組み立てる**
//   **2026-09-26（段2）: 探す置き場を新しい ratchet の repo へ移した。**private-skills はアーカイブになり、
//     そこの導入済みプラグイン（`local/private-skills`）は **止めた古い版**なので、候補に残すと古い本体を当てる ——
//     下の 2026-09-12 の実害と同じ形。**旧い置き場は候補から外した**（旧い環境変数の名前も読まない）
const _REPO = process.env.MAYNAE_REPO_DIR || join(HOME, "projects", "vicara");
// **導入済みプラグインを先に当てる。**（2026-09-12。**実害が出た**）
//   `~/projects/private-skills` は**利用者の checkout で、遅れうる**。実測 2026-09-12: **遅れ 54**。
//   そこに**移行（#291〜#295）で消したはずの旧い本体が残って**おり、
//   配布された呼び出し器がそれを当てて走っていた（328 行。本体は 565 行）。
//   → **qm の `ledger` と、こちらの `ledger` が、同じ器で違う数を出した。**
//     **ここに書いていた `931/334` と `970/723` は、どちらも再現できない**（2026-09-12 夕に取り消した）。
//     いま 3 者が走らせると **便 988 / 誰にも読まれていない 598** で一致する（差出ごとの内訳まで）。
//     **同じ測定が、便では `971/724`、ここでは `970/723`** —— **分子も分母もちょうど 1 違う。**
//     **手で写した数の署名である**（候補 `N-97`）。**器の締めの行を貼ること。**
//   **導入済みプラグインは「いま効いている版」なので、ここを先に見る。**
const _PLUGIN = process.env.MAYNAE_PLUGIN_DIR || join(HOME, ".claude", "plugins", "local", "vicara");
export const CANDS: string[] = [join(_PLUGIN, "plugins", "vicara", "scripts", "handoff.mts"),
  join(_REPO, "plugins", "vicara", "scripts", "handoff.mts")];
// 作業ツリー（`git worktree`）でも動くように。**本体と同じ道の並び**
const _WT = process.env.MAYNAE_WT_DIR || (_REPO + "-wt");
if (isDir(_WT)) {
  const names: string[] = [];
  const d = opendirSync(_WT);
  try { for (let e = d.readSync(); e; e = d.readSync()) names.push(e.name); } finally { d.closeSync(); }
  for (const _d of names.sort(cmpCp)) {
    CANDS.push(join(_WT, _d, "plugins", "vicara", "scripts", "handoff.mts"));
  }
}

/** 本体を探す。**見つからなければ null。** 推測で代用しない。 */
export function find_real(cands: string[] | null = null): string | null {
  for (const p of (cands !== null ? cands : CANDS)) {
    if (isFile(p)) return p;
  }
  return null;
}

/** Returns 2 when the body is missing; otherwise null, and the body sets the exit code /
 *  本体が無ければ 2。在れば null を返し、終わりの値は本体が決める */
export async function main(): Promise<number | null> {
  const real = find_real();
  if (!real) {
    process.stderr.write(
      "**本体が見つからない。**\n\n"
      + "  この器は呼び出し器で、中身を持っていない。\n"
      + "  探した場所:\n"
      + CANDS.map((p) => `    ${p}\n`).join("")
      + "\n**古い版で動かすより、落ちるほうがよい。**\n"
      + "  9日ぶんの直しが届かないまま動き、便を6本落とした\n"
      + "  （2026-08-30 の実測）。\n\n"
      + "  vicara の repo（son-risa/vicara）を取得してから、もう一度。\n");
    return 2;
  }
  // **どれを走らせたかを言う。**（2026-09-12。指摘は独立レビュー）
  //   **問題は順番ではなく沈黙だった。** `find_real()` は最初に在ったものを返し、
  //   **何も印字しない**。候補は実測 **9 本中 5 本が実在**（プラグイン／本 repo／`-wt` 配下を
  //   アルファベット順に全部）で、**どれが走ったかは誰にも分からなかった**。
  //   **いま直した故障そのものが、同じ列の 1 つ下に残っていた** ——
  //   `~/handoff/handoff.py` が古く、**遅れ 54 の checkout の 328 行版**を当てて走り、
  //   **3 者が同じ器で 3 つの数を出した**（931/334・958/712・959/587）。
  //   **失敗は声が出るのに、成功が無言**という非対称だった（上の `if (!real)` は印字する）。
  //   「**推測で代用しない**」とも逆向き —— 代用はしていないが、**黙って選んでいた**。
  //   → **stderr に出す**（stdout は本体の出力なので汚さない）。
  const _n = CANDS.filter((_p) => isFile(_p)).length;
  process.stderr.write(`[handoff] 本体: ${real}\n`
    + `[handoff] 候補 ${CANDS.length} 本中 ${_n} 本が実在。**先頭を採った**\n`);
  // **本体をそのまま走らせる。** ここで何も足さない・何も引かない
  //   The body runs its main when argv[1] is itself; it sets process.exitCode / 本体は argv[1] が自分なら main を走らせ、終わりの値を決める
  process.argv[1] = real;
  await import(pathToFileURL(real).href);
  return null;
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) {
  const rc = await main();
  if (rc !== null) process.exitCode = rc;
}
