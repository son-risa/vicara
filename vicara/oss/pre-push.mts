// maynae-private: true  (vicara: mode 2, never copied to OSS maynae / OSS の maynae に写さない)
// pre-push — **git's own check at the moment a push leaves: if it goes to a public repo, check what goes out, and stop it (rc 1).**
// pre-push —— **push が出ていく瞬間の git 自身の点検: 行き先が公開の repo なら、出ていく物を確かめ、当たれば止める（rc 1）。**
//
//   What it does not guard. (2026-12-17, the owner: (a) after five reviews) This is a net against accidents, not a lock. The sender
//   owns the clone and can skip the hook (--no-verify) or rewrite it; it trusts only what git passes and what was fixed at install, and
//   it must never open silently by accident (a read that fails stops). Findings of a sender working around it on purpose go to TODO;
//   the firm guard belongs on the public repo's side /
//   守らない物。（2026-12-17、オーナー: 5 巡の査読の後の (a)）これはうっかりを止める網で、鍵ではない。送る人は clone を持ち、フックを飛ばせる（--no-verify）
//   し書き換えられる。信じるのは git が渡す値と入れた時に決めた値だけで、うっかりで黙って開いてはならない（読めなければ止める）。わざと回り道をする送り手の
//   指摘は TODO へ。固い守りは公開の repo の側に置く
//
//   Why. (2026-12-16, the owner) The gate publish-guard reads the command's text to find where a push goes. Four reviews in a row
//   found another shape it did not read (wrappers, insteadOf, --git-dir, GIT_DIR …): reading a command's text never closes. git knows
//   where it really sends: it calls this hook with the remote's name and the URL it uses, and the refs it sends on standard input,
//   whatever the command looked like. The gate keeps its floor: a push from a clone to a public repo without this hook is stopped.
//   なぜ。（2026-12-16、オーナー）門 publish-guard は命令の文から送り先を読む。査読が 4 回続けて、読めない別の形（包み・insteadOf・--git-dir・
//   GIT_DIR …）を見つけた。命令の文を読むやり方は閉じきらない。本当の送り先は git が知っている: 命令の形を問わず、remote の名前と使う URL を
//   引数に、送る ref を標準入力に渡してこのフックを呼ぶ。門は床を持つ: このフックの無い clone から公開の repo へ送るなら止める。
//
//   git calls `.git/hooks/pre-push <remote name> <url>` with lines `<local ref> <local oid> <remote ref> <remote oid>` on stdin.
//   The destination is public when the URL, the name, or any URL the name reaches (url, pushurl, insteadOf, pushInsteadOf) is one.
//   The rows are read as the gate reads them (.vicara/publish.json, the floor). The check is publish-config's checkTarget (the same one the gate uses): the tree and the commits that go out (deny words, secret
//   shapes, the real home, non-noreply authors). The public vicara with no word list outside the repo → stop.
//   git は `.git/hooks/pre-push <remote の名前> <url>` を呼び、標準入力に `<手元の ref> <手元の oid> <向こうの ref> <向こうの oid>` を並べる。
//   URL・名前・名前が届く URL（url・pushurl・insteadOf・pushInsteadOf）のどれかが公開なら、行き先は公開。点検は publish-guard の checkTarget
//   （門と同じ）: 木と出ていく commit（出さない語・秘密の値の形・本物の家の道・noreply でない作者）。公開の vicara で repo の外の語の一覧が無ければ止める。
//
//   What is read (review e0f810c5 J1): every commit that goes out (from git's stdin lines) with its whole tree, paths and file bytes, so
//   a word added and removed again inside the sent commits, or a branch other than the checked-out one, is seen. The working tree is
//   read too (as the gate; the manifest check of the public maynae reads it). With --git-dir or GIT_DIR git treats the current folder as
//   the work tree, so both that folder and the folder of the repo's .git are read (closed). A bare repo has no tree to read: stopped.
//   読む物（査読 e0f810c5 J1）: 出ていく commit を全部（git の標準入力の行から）、その木ごと（道と file の中身）。送る commit の途中で足して消した語や、
//   checkout していない枝も見える。作業木も読む（門と同じ。公開の maynae の名簿の点検は作業木を読む）。--git-dir・GIT_DIR のとき git は今の folder を
//   作業木とみなすので、その folder と repo の .git の folder の両方を読む（閉じる向き）。bare の repo には読む作業木が無いので止める。
//
//   Installed by install-pre-push.sh next to this file (into .git/hooks/pre-push; core.hooksPath is not used).
//   入れるのは隣の install-pre-push.sh（.git/hooks/pre-push に置く。core.hooksPath は使わない）。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isEntry } from "../../plugins/vicara/hooks/lib/gate.mts";
import { FLOOR, pushUrls } from "../../plugins/vicara/hooks/publish-guard.mts";
import { denyHits, loadDenyWords, vicaraHits } from "./check_oss.mts";
import { checkTarget, configError, repoNameOfUrl, targetError, targetOf, targetWords, wordsPath, type Root, type Target } from "./publish-config.mts";

//   vicara's root (this file is vicara/oss/pre-push.mts) / vicara の根
const VICARA = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Where the hook looks for settings: the sending tree, then vicara's own. `fixed` is the file the installer wrote into the hook line
 *  (the --fixed-config argument, so not from the send command); the gate's VICARA_PUBLISH_CONFIG is never read here
 *  (review of the combined branch R1: a send command swapped the gate's rows with it) /
 *  フックが設定を探す所: 送る木、次に vicara の物。fixed は入れる台本がフックの行に書いた file（引数 --fixed-config。送る命令から
 *  ではない）。門の VICARA_PUBLISH_CONFIG はここでは読まない（まとめた枝の査読 R1: 送る命令がそれで門の側の行を差し替えた） */
export function hookRoots(top: string, fixed: string | undefined): Root[] {
  const own: Root = fixed ? { root: VICARA, file: fixed } : { root: VICARA };
  return top ? [{ root: top }, own] : [own];
}

/** git in the hook's own place (its cwd and GIT_DIR), stdout trimmed, null on failure / フックの場所（cwd と GIT_DIR）で git を呼ぶ */
//   The git fixed at install (third review T2: a PATH in the send's environment could put a false git first). The entry sets it from
//   --fixed-git; "git" only for an old hook line / 入れる時に決めた git（3 巡目の査読 T2: 送る環境の PATH で偽の git を先に置けた）。入口が
//   --fixed-git から置く。"git" は古いフックの行だけ
let GIT = "git";
export function setGit(p: string | undefined): void { GIT = p || "git"; }
function git(...a: string[]): string | null {
  const r = spawnSync(GIT, a, { encoding: "utf-8", timeout: 10_000 });
  return r.status === 0 ? (r.stdout ?? "").trim() : null;
}

/** git's output as bytes (the hook's own place), null on failure / git の出力を bytes で。失敗なら null */
function gitBuf(input: string | null, ...a: string[]): Buffer | null {
  const r = spawnSync(GIT, a, { timeout: 120_000, maxBuffer: 1 << 30, ...(input === null ? {} : { input }) });
  return r.status === 0 ? r.stdout : null;
}
const ZERO = /^0+$/u;

/** The values the installer wrote into the hook line as arguments (`--fixed-list=…`, `--fixed-config=…`, `--fixed-manifest=…`, before
 *  git's own two). The hook reads no VICARA_ variable from its environment (second review S2: VICARA_OSS_MANIFEST in the send's
 *  environment swapped the manifest) / 入れる台本がフックの行に引数で書いた値（git の 2 つの前）。フックは環境の VICARA_ の変数を読まない
 *  （2 巡目の査読 S2: 送る環境の VICARA_OSS_MANIFEST が名簿を差し替えた） */
export type Fixed = { list?: string; config?: string; manifest?: string; git?: string };
export function fixedArgs(argv: string[]): { fixed: Fixed; rest: string[] } {
  const fixed: Fixed = {};
  let i = 0;
  for (; i < argv.length; i++) {
    const m = /^--fixed-(list|config|manifest|git)=([\s\S]*)$/u.exec(argv[i]);
    if (!m) break;
    if (m[2]) fixed[m[1] as keyof Fixed] = m[2];
  }
  return { fixed, rest: argv.slice(i) };
}
/** The account the hook runs as, from the system's user database, never from HOME or USER (third review T1: the send's HOME and USER
 *  made the real-home forms) / フックが走るアカウント。HOME・USER でなくシステムの利用者の台帳から（3 巡目の査読 T1: 送る環境の HOME・USER が
 *  本物の家の道の形を作った） */
export function account(): { home: string; user: string } {
  const u = userInfo();
  return { home: u.homedir || homedir(), user: u.username };
}
/** The environment the checks get: named values only (the account's home and name, the PATH and the maynae list the hook line passed
 *  through env -i, LANG=C), and the manifest fixed at install. Nothing else from the hook's own environment /
 *  点検へ渡す環境: 名指した値だけ（アカウントの家と名前、フックの行が env -i で渡した PATH と maynae の一覧、LANG=C）と、入れた時に決めた名簿。
 *  フックの環境のほかの物は渡さない */
/** git reads the objects as they are, not through the clone's own swaps: replace refs and the graft file can make a dirty commit look
 *  clean to every reader, while the send packs the real one (fourth review U1) /
 *  git は物をそのまま読み、clone の中の差し替えを通さない。replace の ref と graft の file は、汚れた commit を読む側にだけ清く見せ、
 *  送りは本物を詰める（4 巡目の査読 U1） */
export const NO_SWAP = { GIT_NO_REPLACE_OBJECTS: "1", GIT_GRAFT_FILE: "/dev/null" } as const;
export function checkEnv(home: string, user: string, fixed: Fixed): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { HOME: home, USER: user, LANG: "C", PATH: process.env.PATH || "/usr/bin:/bin" };
  if (process.env.MAYNAE_DENY_WORDS !== undefined) out.MAYNAE_DENY_WORDS = process.env.MAYNAE_DENY_WORDS;
  if (fixed.manifest) out.VICARA_OSS_MANIFEST = fixed.manifest;
  Object.assign(out, NO_SWAP);
  return out;
}

/** Bytes as text for the word check: a UTF-16 or UTF-32 BOM is read in its order (review ade3f2e8 K2: a UTF-16 file's words were not
 *  seen); anything else as it is (a NUL-holding blob without a BOM stays binary, as images) /
 *  語を当てる前の文字: UTF-16・UTF-32 の BOM があればその向きで読む（査読 ade3f2e8 K2: UTF-16 の file の語を見なかった）。ほかはそのまま
 *  （BOM の無い NUL 入りの blob は、画像などと同じく binary のまま） */
export function decodeBom(b: Buffer): Buffer {
  const at = (i: number): number => b[i] ?? -1;
  const u32 = (le: boolean): Buffer => {
    let s = "";
    for (let i = 4; i + 3 < b.length; i += 4) { const c = le ? b.readUInt32LE(i) : b.readUInt32BE(i); s += c <= 0x10ffff ? String.fromCodePoint(c) : "�"; }
    return Buffer.from(s, "utf-8");
  };
  if (at(0) === 0xff && at(1) === 0xfe && at(2) === 0 && at(3) === 0) return u32(true);
  if (at(0) === 0 && at(1) === 0 && at(2) === 0xfe && at(3) === 0xff) return u32(false);
  if (at(0) === 0xff && at(1) === 0xfe) return Buffer.from(new TextDecoder("utf-16le").decode(b.subarray(2)), "utf-8");
  if (at(0) === 0xfe && at(1) === 0xff) return Buffer.from(new TextDecoder("utf-16be").decode(b.subarray(2)), "utf-8");
  return b;
}

/** The commits one push sends, from git's stdin lines `<local ref> <local sha> <remote ref> <remote sha>`: remote..local when the
 *  destination's commit (the sha git got over the real push connection) is here, else every commit the tip reaches. A delete (local sha 0)
 *  sends nothing. null when a line cannot be read (closed) /
 *  1 回の送りで出ていく commit。送る先の commit（git が本物の送りの接続で得た sha）が手元に在れば その先..手元、無ければ（新しい枝・手元に無い）
 *  先端から届く commit 全部。消す送り（手元の sha が 0）は何も出さない。行が読めないなら null（閉じる向き） */
export function sentCommits(lines: string[], published: string[] = []): string[] | null {
  const out = new Set<string>();
  for (const l of lines) {
    const f = l.trim().split(/\s+/u);
    if (f.length !== 4 || !/^[0-9a-f]{40,64}$/u.test(f[1]) || !/^[0-9a-f]{40,64}$/u.test(f[3])) return null;
    const [, local, , remote] = f;
    if (ZERO.test(local)) continue;
    //   No tracking ref, ls-remote or reflog narrows the range (second review S1: ls-remote follows insteadOf, so with insteadOf and
    //   pushInsteadOf the send went to the public repo while ls-remote read elsewhere, and a ref fetched from there emptied the range).
    //   Only git's own remote sha narrows it / 追跡 ref・ls-remote・reflog で範囲を狭めない（2 巡目の査読 S1: ls-remote は insteadOf に従うので、
    //   insteadOf と pushInsteadOf を置くと送りは公開へ、ls-remote は別の場所を読み、そこから取った ref が範囲を空にした）。狭めるのは git が渡す送る先の sha だけ
    const known = !ZERO.test(remote) && git("cat-file", "-e", `${remote}^{commit}`) !== null;
    //   A new branch (or a destination sha not here) stops at the public repo's own branch tips that are here (publicTips: asked of
    //   github.com with no local config) / 新しい枝（送る先の sha が手元に無い）は、手元に在る公開の repo の枝の先端で止める（publicTips: 手元の設定なしで github.com に聞く）
    const base = known ? [remote] : published.filter((s) => git("cat-file", "-e", `${s}^{commit}`) !== null);
    const revs = base.length ? [local, "--not", ...base] : [local];
    const r = git("rev-list", ...revs);
    if (r === null) return null;
    for (const c of r.split("\n")) if (c) out.add(c);
  }
  return [...out];
}

/** The branch tips of the public `owner/name` on github.com, asked by git itself over https with no local config: run outside the repo,
 *  no global or system config (so no insteadOf, proxy or helper from them), no GIT_* or proxy variable from the send. Empty on any
 *  failure (the range then is everything, closed). A local tracking ref is never used (second review S1) /
 *  github.com の公開の `owner/name` の枝の先端。git 自身が https で、手元の設定なしで聞く: repo の外で走らせ、global・system の設定を読まず
 *  （insteadOf・proxy・helper が効かない）、送る環境の GIT_*・proxy の変数を渡さない。失敗なら空（範囲は全部で閉じる向き）。手元の追跡 ref は使わない（2 巡目の査読 S1） */
export const githubUrl = (repo: string): string => `https://github.com/${repo}.git`;
export function publicTips(repo: string, url = githubUrl(repo)): string[] {
  if (!/^[a-z0-9._-]+\/[a-z0-9._-]+$/iu.test(repo)) return [];
  //   Run at `/` with HOME `/` (review 779018a9 P1: under tmpdir() anyone could place a .git whose insteadOf moved the question) /
  //   `/` で走らせ HOME も `/`（査読 779018a9 P1: tmpdir() の下には誰でも .git を置け、その insteadOf で聞く先が動いた）
  const env: Record<string, string> = { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: "/", GIT_CEILING_DIRECTORIES: "/", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0" };
  const r = spawnSync(GIT, ["ls-remote", "--heads", url], { cwd: "/", env, encoding: "utf-8", timeout: 20_000 });
  if (r.status !== 0) return [];
  return (r.stdout ?? "").split("\n").map((l) => l.split("\t")[0]).filter((s) => /^[0-9a-f]{40,64}$/u.test(s));
}

/** Every commit's tree, not the working tree: each path and each file's bytes once (a blob seen in an earlier commit is not read again) /
 *  作業木でなく、各 commit の木: 道と file の中身を 1 回ずつ（前の commit で見た blob は読み直さない） */
export function treeProblems(t: Pick<Target, "kind" | "repo">, commits: string[], words: string[]): string[] {
  const hits = (path: string, b: Buffer): [number, string][] => (t.kind === "words" ? vicaraHits(b, words) : denyHits(path, b, words, t.repo));
  const paths = new Map<string, string>();
  const blobs = new Map<string, { path: string; commit: string }>();
  const probs: string[] = [];
  for (const c of commits) {
    const ls = gitBuf(null, "ls-tree", "-r", "-z", c);
    if (ls === null) { probs.push(`commit ${c.slice(0, 7)}: its tree cannot be read / 木が読めない`); continue; }
    for (const e of ls.toString("utf-8").split("\0")) {
      const m = /^\d+ (\w+) ([0-9a-f]+)\t([\s\S]+)$/u.exec(e);
      if (!m || m[1] !== "blob") continue;
      if (!paths.has(m[3])) paths.set(m[3], c);
      if (!blobs.has(m[2])) blobs.set(m[2], { path: m[3], commit: c });
    }
  }
  for (const [p, c] of paths) for (const [, w] of hits("", Buffer.from(p, "utf-8"))) probs.push(`commit ${c.slice(0, 7)} ${p}: deny word in path: ${w}`);
  const shas = [...blobs.keys()];
  if (!shas.length) return probs;
  const all = gitBuf(shas.join("\n") + "\n", "cat-file", "--batch");
  if (all === null) return [...probs, "the files of the commits cannot be read / commit の file が読めない"];
  let at = 0;
  for (const sha of shas) {
    const nl = all.indexOf(0x0a, at);
    const head = all.subarray(at, nl).toString("utf-8").split(" ");
    const size = Number(head[2]);
    if (head[0] !== sha || !Number.isInteger(size)) return [...probs, `the file ${sha.slice(0, 7)} cannot be read / file が読めない`];
    const b = decodeBom(all.subarray(nl + 1, nl + 1 + size));
    at = nl + 1 + size + 1;
    const { path, commit } = blobs.get(sha)!;
    for (const [line, w] of hits(path, b)) probs.push(`commit ${commit.slice(0, 7)} ${path}:${line}: ${w}`);
  }
  return probs;
}

/** The decision for one pre-push call: rc 0 lets the push go, rc 1 stops it; out is what to print on stderr /
 *  pre-push 1 回の判じ: rc 0 なら送らせ、rc 1 なら止める。out は標準エラーに出す行 */
export function prePush(name: string, url: string, lines: string[], fixed: Fixed = {}): { rc: number; out: string[] } {
  const common = git("rev-parse", "--path-format=absolute", "--git-common-dir");
  const shown = git("rev-parse", "--show-toplevel");
  //   The trees to read: the work tree git uses, and the folder of the repo's .git / 読む木: git が使う作業木と、repo の .git の folder
  const tops = [...new Set([shown, common && basename(common) === ".git" ? dirname(common) : null].filter((t): t is string => !!t))];
  //   The destination's rows, as the gate reads them (.vicara/publish.json through publish-config, the floor in the gate): a floor name
  //   with no row, or a config that cannot be read, stops (closed) / 行き先の行は門と同じに読む（publish-config で .vicara/publish.json、床は門の中）。
  //   床の名で行が無い・読めない設定なら止める（閉じる向き）
  const roots = hookRoots(tops[0] ?? "", fixed.config);
  const targets = new Map<string, Target>();
  for (const u of [url, name, ...(tops.length ? pushUrls(tops[0], [], name) : [])]) {
    const t = targetOf(u, roots, FLOOR);
    if (t === null) continue;
    const n = repoNameOfUrl(u);
    if (t === "no_config") return { rc: 1, out: [`publish-guard pre-push: the public ${n} has no row in .vicara/publish.json / 公開の ${n} の行が .vicara/publish.json に無い`] };
    if (t === "bad_config") return { rc: 1, out: [`publish-guard pre-push: the publish config for the public ${n} cannot be used: ${targetError(u, roots, FLOOR) ?? configError(roots) ?? ""} / 公開の ${n} の設定が使えない`] };
    targets.set(t.repo, t);
  }
  if (!targets.size) return { rc: 0, out: [] };
  const repo = [...targets.keys()].join("・");
  if (!tops.length) return { rc: 1, out: [`publish-guard pre-push: no tree to check before sending to the public ${repo} (a bare repo?) / 公開の ${repo} へ送る前に確かめる木が無い（bare の repo？）`] };
  const probs: string[] = [];
  for (const t of targets.values()) {
    //   The list is the one fixed when the hook was installed (review 88e553fd L2: a send command pointed VICARA_DENY_WORDS at another file
    //   and the hook judged by it). A `~/…` row is read under the account's own home, not $HOME. A words row whose list is not the fixed
    //   one (an old hook with no fixed list: the default under the account's home) stops /
    //   一覧は、フックを入れた時に決めたもの（査読 88e553fd L2: 送る命令で VICARA_DENY_WORDS を別の file に向けると、フックはその一覧で判じた）。
    //   `~/…` の行は $HOME でなくアカウントの本当の家の下で読む。words の行の一覧が決めたものと違えば止める（決めた一覧の無い古いフックは本当の家の下の既定）
    const { home: realHome, user } = account();
    const env = checkEnv(realHome, user, fixed);
    let w: { words: string[] } | { missing: string };
    if (t.kind === "words") {
      //   A `$NAME` row is not read from the environment (second review S2): the list is the one fixed at install. A `~/…` row must name
      //   that same list / `$NAME` の行は環境から読まない（2 巡目の査読 S2）: 一覧は入れた時に決めた物。`~/…` の行はその一覧を名指していなければ止める
      const want = fixed.list || join(realHome, ".config", "vicara", "deny-words.txt");
      const path = t.words.startsWith("$") ? want : wordsPath(t.words, env);
      if (!path || resolve(path) !== resolve(want)) return { rc: 1, out: [`publish-guard pre-push: the word list for the public ${t.repo} is not the one fixed when the hook was installed: ${path ?? t.words} (fixed: ${want}). Install the hook again / 公開の ${t.repo} へ当てる語の一覧が、フックを入れた時に決めたものと違う。フックを入れ直す`] };
      const words = loadDenyWords(want);
      w = words ? { words } : { missing: want };
    } else w = targetWords(t, env);
    if ("missing" in w) return { rc: 1, out: [`publish-guard pre-push: the word list for the public ${t.repo} is missing or empty / 公開の ${t.repo} へ当てる語の一覧が無いか空: ${w.missing}`] };
    //   The commits that go out, from git's own lines (review e0f810c5 J1: the working tree was read, not what is sent) /
    //   出ていく commit は git が渡す行から出す（査読 e0f810c5 J1: 作業木を読み、送る物を読んでいなかった）
    const commits = sentCommits(lines, publicTips(t.repo));
    if (commits === null) return { rc: 1, out: [`publish-guard pre-push: which commits go to the public ${t.repo} cannot be told (a ref line git gave cannot be read) / 公開の ${t.repo} へ出ていく commit の範囲が分からない（git の行が読めない）`] };
    probs.push(...treeProblems(t, commits, w.words));
    //   The working tree too (as the gate), and each commit's message and author / 作業木も（門と同じ）。commit の文と作者も
    for (const top of tops) probs.push(...checkTarget(top, t, commits.length ? [...commits, "--no-walk"] : null, w.words, env));
  }
  if (!probs.length) return { rc: 0, out: [] };
  return { rc: 1, out: [`publish-guard pre-push: what goes to the public ${repo} holds something that must not go out (${probs.length}) / 公開の ${repo} へ出ていく物に、出してはいけない物がある（${probs.length} 件）`,
    ...probs.slice(0, 30).map((p) => "  - " + p)] };
}

if (isEntry(import.meta.url)) {
  const { fixed, rest } = fixedArgs(process.argv.slice(2));
  const [name = "", url = ""] = rest;
  setGit(fixed.git);
  //   The checks that read HOME and USER themselves (the real-home forms) see the account, not the send's values (T1) /
  //   HOME・USER を自分で読む点検（本物の家の道の形）は、送る環境の値でなくアカウントを見る（T1）
  const me = account();
  process.env.HOME = me.home;
  process.env.USER = me.user;
  for (const [k, v] of Object.entries(NO_SWAP)) process.env[k] = v;
  let input = "";
  try { input = readFileSync(0, "utf-8"); } catch { input = ""; }
  const { rc, out } = prePush(name, url, input.split("\n").filter(Boolean), fixed);
  for (const l of out) process.stderr.write(l + "\n");
  process.exit(rc);
}
