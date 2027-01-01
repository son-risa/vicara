// Usage: node <ratchet>/packages/core/bin/review-rounds.ts (--key <record key> | --check <record file>) [--repo <dir>] [--base <ref>] [--json]
//          [--transcript <path>]
// 使い方: node <ratchet>/packages/core/bin/review-rounds.ts (--key <記録の鍵> | --check <記録の file>) [--repo <置き場>] [--base <ref>] [--json]
//          [--transcript <会話の記録>]
//   --key: count the round by following `follows`, place each finding (base / this_pr / prior_round) with git blame, and print the advice (D-32).
//   --key: `follows` をたどって巡を数え、指摘の場所（base／this_pr／prior_round）を git blame で出し、助言を出す（D-32）。
//   --check: check a record's new fields before writing it (rc 1 if there is a problem). Read-only in both modes.
//   --check: 記録を書く前に新しい欄を検める（誤りがあれば rc 1）。どちらも読むだけ。
//   Write `base` (git merge-base origin/main <sha>) into the record so that the advice does not change after landing.
//   記録に `base`（git merge-base origin/main <sha>）を書くと、合流の後も助言が変わらない。
//   --transcript: with --json, also print `owner_allow`: the user's own `allow ROUND` at the head of the turn (ownerAllow), or null.
//   Only the last 4 MB are read (the same as the anchor gate).
//   --transcript: --json のとき、ターンの頭の利用者自身の `allow ROUND`（ownerAllow）か null を `owner_allow` に出す。末尾の 4 MB だけ読む（錨の門と同じ）。
//   --transcript also prints `owner_mode`: the user's own `ROUND off` that applies to the record's branch (ownerModes, modeFor), or null.
//   The whole transcript is read for these lines (a switch lasts across turns), but only lines with `ROUND` are parsed.
//   --transcript は `owner_mode` も出す: 記録の commit が載る枝に効く利用者自身の `ROUND off`（ownerModes・modeFor）か null。
//   入り切りはターンをまたいで効くので会話の記録を全部読む。ただし `ROUND` を含む行だけを解く。
//   Records are read from $MAYNAE_REVIEW_DIR, else review/ under the state directory (the same place pr-guard reads).
//   記録は $MAYNAE_REVIEW_DIR、無ければ状態の置き場の review/ から読む（pr-guard が読む所と同じ）。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { lastUserText } from "../src/anchor-gate.ts";
import { msg } from "../src/messages.ts";
import { turnUserText } from "../src/turn-head.ts";
import {
  advise, chainOf, repeats, ownerAllow, ownerModes, modeFor, checkRecord, finds, linesOf, newest, placeOf, roundOf, type Placed, type RoundRecord,
  type RoundMode,
} from "../src/review-rounds.ts";

const argv = process.argv.slice(2);
const opt = (name: string): string | undefined => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const repo = opt("--repo") ?? process.cwd();
const base = opt("--base") ?? "origin/main";
const asJson = argv.includes("--json");
const dir = process.env.MAYNAE_REVIEW_DIR
  || join(process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "ratchet"), "review");

const git = (...a: string[]): string | null => {
  try { return execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }); }
  catch { return null; }
};
//   Each record is read once per run (the walk of the rounds and the checks ask for the same keys again) /
//   記録は 1 回の走行で 1 回だけ読む（巡のたどりと確かめが同じ鍵を何度も引く）
const records = new Map<string, RoundRecord | null>();
const known = (key: string): RoundRecord | null => {
  if (records.has(key)) return records.get(key)!;
  const p = join(dir, `${key}.json`);
  let rec: RoundRecord | null = null;
  if (existsSync(p)) try { rec = JSON.parse(readFileSync(p, "utf8")) as RoundRecord; } catch { /* unreadable: no record / 読めない: 記録なし */ }
  records.set(key, rec);
  return rec;
};
//   Each file is shown once per run (the checks and the placing both read it for every finding) / file も 1 回の走行で 1 回だけ（確かめと場所の割り出しが指摘ごとに読む）
const shown = new Map<string, string | null>();
const showAt = (sha: string) => (file: string): string | null => {
  const k = `${sha}:${file}`;
  if (!shown.has(k)) shown.set(k, git("show", k));
  return shown.get(k)!;
};
const revs = (range: string): Set<string> => new Set((git("rev-list", range) ?? "").split("\n").filter(Boolean));
// One git call per file for all its lines: one call per finding took 1.7 s for 9 findings in a ledger of 18,000 lines, and the gate
// waits 5 s in all (2027-01-01, amate: three reviews stopped there).
// 行の由来は file ごとに 1 回の git でまとめて引く。指摘ごとに引くと、1.8 万行の台帳の指摘 9 件で 1.7 秒かかった。門の待ちは全体で 5 秒
// （2027-01-01、amate で 3 回止まった）。
const blame = (sha: string, file: string, lines: number[]): Map<number, string> => {
  const at = new Map<number, string>();
  if (!lines.length) return at;
  const out = git("blame", "--porcelain", ...lines.flatMap((n) => ["-L", `${n},${n}`]), sha, "--", file) ?? "";
  for (const m of out.matchAll(/^([0-9a-f]{40,64}) \d+ (\d+)(?: \d+)?$/gm)) at.set(Number(m[2]), m[1]);
  return at;
};

const TAIL = 4 * 1024 * 1024;
function tailLines(tp: string): string[] {
  try {
    const size = statSync(tp).size;
    const n = Math.min(size, TAIL);
    const fd = openSync(tp, "r");
    const buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, size - n);
    closeSync(fd);
    const lines = buf.toString("utf-8").split("\n");
    if (size > n) lines.shift();   // the first line may be cut ／ 先頭の行は途中で切れうる
    return lines;
  } catch { return []; }           // no transcript: nobody allowed it ／ 記録が無い: 誰も許していない
}

// Every turn head of the user's own words that writes `ROUND`, in order. Each line is read alone with lastUserText.
// `ROUND` を書いた、利用者自身のターンの頭の発言を順に。1 行ずつ lastUserText で読む。
// Read in 4 MB pieces: a long transcript does not fit in one string. An error stops the gate (crash), not a silent "no switch".
// 4 MB ずつ読む（長い会話の記録は 1 本の文字列に入らない）。読めなければ門は止まる（crash）。黙って「入り切り無し」にしない。
// The old form of another session's message has no origin and reads as the user's words: never a switch (2nd review).
// 古い形の他のセッションの知らせは origin が無く利用者の発言に見える。入り切りとして読まない（2 巡目の査読）。
const PEER_MSG = /^\s*Another Claude session sent a message/;
function switches(tp: string): RoundMode[] {
  const out: RoundMode[] = [];
  //   lastUserText reads only a user line that is not a tool's output, or an attachment; tell them by their keys before parsing. The
  //   transcript is compact JSON, and the same characters inside a text are escaped (\"), so a text cannot pass as a key (2026-12-04:
  //   in a 2.7 GB transcript 9,736 lines held ROUND and 7,288 of them were tool outputs or replies; none of those gave a switch) /
  //   lastUserText が読むのは、道具の出力でない user の行と attachment の行だけ。読む前に鍵の字で見分ける。会話の記録は空白の無い JSON で、
  //   文の中の同じ字は逃がされる（\"）ので、文が鍵に化けない（2026-12-04: 2.7 GB の記録で ROUND を含む 9,736 行のうち 7,288 行は
  //   道具の出力か返事で、入り切りを出した行は 0）
  const take = (line: Buffer) => {
    if (!line.includes("ROUND")) return;
    if (!(line.includes('"type":"user"') || line.includes('"type":"attachment"')) || line.includes('"toolUseResult":')) return;
    const said = lastUserText([line.toString("utf-8")]);
    if (!PEER_MSG.test(said)) out.push(...ownerModes(said));
  };
  //   Only the lines that hold `ROUND` are cut out: find the word first, then the line around it. A word that a piece cuts in two lies
  //   in the unfinished last line, which is carried to the next piece and searched again /
  //   `ROUND` を含む行だけを切り出す: 先に語を探し、その周りの行を取る。塊の境で割れた語は終わっていない最後の行にあり、次の塊へ持ち越して探し直す
  //   **Read only what was added since the last call** (2026-12-04, amate: only reading a 2.7 GB transcript took 1.8 s on an 8 GB
  //   machine, and the gate waits 5 s in all). A transcript only grows at its end, so a note keeps the byte where the finished lines
  //   end and the switches found before it (rounds-seen/ beside review/). Another file under the same path (inode or first 4 KB
  //   differ) or a shorter one starts again from 0. Reading stops at a time budget and the note keeps what was read; until the end is
  //   reached no switch is given (a missed `ROUND on` after an `off` must not leave the gate switched off), and the next call goes on
  //   **前の呼び出しから増えた分だけ読む**（2026-12-04、amate: メモリ 8 GB の機械では 2.7 GB の記録を読むだけで 1.8 秒、門の待ちは全体で 5 秒）。
  //   会話の記録は後ろに足されるだけなので、終わった行の終わりの byte と、そこまでに見つけた入り切りを控えに残す（review/ の隣の rounds-seen/）。
  //   同じ道の別の file（inode か頭の 4 KB が違う）や短くなった file は 0 から読み直す。読むのは時間の予算まで。控えには読んだ所まで残し、
  //   終わりまで読めていない間は入り切りを返さない（off の後の `ROUND on` を読み落として門を切ったままにしない）。次の呼び出しが続きを読む
  const bs = process.env.MAYNAE_ROUNDS_BUDGET_MS;
  const budget = bs ? Number(bs) : 3000;
  const t0 = Date.now();
  const fd = openSync(tp, "r");
  try {
    const st = fstatSync(fd);
    const h0 = Buffer.alloc(Math.min(4096, st.size));
    readSync(fd, h0, 0, h0.length, 0);
    const head = createHash("sha256").update(h0).digest("hex");
    const note = join(dir, "..", "rounds-seen", createHash("sha256").update(tp).digest("hex").slice(0, 32) + ".json");
    let seen: { ino?: number; head?: string; offset?: number; modes?: RoundMode[] } = {};
    try { seen = JSON.parse(readFileSync(note, "utf8")); } catch { /* no note: from 0 / 控えが無い: 0 から */ }
    const fresh = seen.ino === st.ino && seen.head === head && typeof seen.offset === "number" && seen.offset <= st.size
      && Array.isArray(seen.modes);
    let at = fresh ? seen.offset! : 0;
    out.push(...(fresh ? seen.modes! : []));
    const buf = Buffer.alloc(1 << 22);
    let carry = Buffer.alloc(0), done = false;
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, at + carry.length);
      if (n <= 0) { done = true; break; }
      const chunk = carry.length ? Buffer.concat([carry, buf.subarray(0, n)]) : buf.subarray(0, n);
      const end = chunk.lastIndexOf(10);
      let pos = 0;
      for (let h = chunk.indexOf("ROUND", pos); h >= 0 && h < end; h = chunk.indexOf("ROUND", pos)) {
        const e = chunk.indexOf(10, h);
        take(chunk.subarray(chunk.lastIndexOf(10, h) + 1, e));
        pos = e + 1;
      }
      at += end + 1;
      carry = Buffer.from(chunk.subarray(end + 1));
      if (at + carry.length >= st.size) { done = true; break; }   // the size seen at the start is read / 始めに見た大きさまで読んだ
      if (Date.now() - t0 > budget) break;
    }
    try {
      mkdirSync(dirname(note), { recursive: true });
      writeFileSync(note + ".tmp", JSON.stringify({ path: tp, ino: st.ino, head, offset: at, modes: out }));
      renameSync(note + ".tmp", note);
    } catch { /* an unwritable note: read again next time / 控えが書けなければ次も読み直す */ }
    if (!done) return [];
    take(carry);   // an unfinished last line counts now, not in the note / 終わっていない最後の行は今回だけ数え、控えには入れない
  } finally { closeSync(fd); }
  return out;
}
// One gh call per PR number in a run (the gate waits 5 seconds in all).
// 1 回の走行で PR の番号ごとに gh は 1 回（門の待ちは全体で 5 秒）。
const heads = new Map<string, string | null>();
const prHead = (n: string): string | null => {
  if (heads.has(n)) return heads.get(n)!;
  const h = ghHead(n);
  heads.set(n, h);
  return h;
};
// Pass origin as --repo: without it gh picks the clone's default repo, which in a fork is upstream, so `ROUND off #349` landed on
// upstream's #349 (amate, 10-29). gh takes origin's URL as is (https, git@, ssh://). No origin → no gh call, the target does not point.
// origin を --repo に渡す: 渡さないと gh は clone の既定の repo（fork では上流）を引き、`ROUND off #349` が上流の #349 に当たった
// （amate、10-29）。gh は origin の URL をそのまま受ける（https・git@・ssh://）。origin が無ければ gh を呼ばず、対象は指さない。
// The user:token part of an http(s) URL is dropped so that it does not show in gh's arguments (`ps`). Limit: gh does not resolve an
// ssh host alias (git@github-work:o/r) given as --repo, so with such an origin `#N` does not point (it did before, via upstream luck).
// http(s) の URL の user:token は落とす（gh の引数に載ると ps で見える）。限界: gh は --repo の ssh の別名（git@github-work:o/r）を
// 解かないので、そういう origin では #N は指さない（査読の軽、10-29）。
const ghHead = (n: string): string | null => {
  const origin = git("remote", "get-url", "origin")?.trim().replace(/^(https?:\/\/)[^@/]+@/i, "$1");
  if (!origin) return null;
  try {
    return execFileSync("gh", ["pr", "view", n, "--repo", origin, "--json", "headRefName", "-q", ".headRefName"],
      { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 3000 }).trim() || null;
  } catch { return null; }
};
// A target names the work under review when the record's commit is on that branch (a #PR is read as its head branch), not by
// the gate's cwd. Unknown → no.
// 対象が査読している仕事を指すのは、記録の commit がその枝に載っているとき（#PR は頭の枝に引く）。門の cwd の枝では見ない。分からなければ指さない。
//   A rebase or cherry-pick gives the commit a new sha, so the record's sha is no longer an ancestor and `ROUND off <branch>` did not
//   switch (amate, 2026-11-16: sonrisa-ci-cost-1 rebased onto origin/main, ROUND off named it, the gate still stopped). They keep the
//   author, the author time and the subject, so a commit with the same four among the branch's latest 500 counts as the same commit
//   作り直し（rebase・cherry-pick）で commit の sha は変わり、記録の sha が枝の祖先でなくなるので、`ROUND off <枝>` が効かなかった
//   （amate、2026-11-16: sonrisa-ci-cost-1 を origin/main の上に作り直し、ROUND off で名指しても門が止めた）。作り直しは author・
//   author の時刻・件名を保つので、枝の新しい 500 個の中にこの 4 つが同じ commit が在れば、同じ commit とみなす
const IDENT = "--format=%an%x00%ae%x00%at%x00%s";
const identOf = new Map<string, string | null>();
const ident = (sha: string): string | null => {
  if (!identOf.has(sha)) identOf.set(sha, git("log", "-1", IDENT, sha)?.trim() || null);
  return identOf.get(sha)!;
};
const onBranch = (sha: string) => (t: string): boolean => {
  const name = /^#\d+$/.test(t) ? prHead(t.slice(1)) : t;
  if (!name || name.startsWith("-")) return false;
  const refs = [name, `origin/${name}`];
  if (refs.some((ref) => {
    try { execFileSync("git", ["merge-base", "--is-ancestor", sha, ref], { cwd: repo, stdio: "ignore", timeout: 3000 }); return true; } catch { return false; }
  })) return true;
  const me = ident(sha);
  if (!me) return false;
  return refs.some((ref) => (git("log", "-n", "500", IDENT, ref, "--") ?? "").split("\n").includes(me));
};

function fail(text: string): never { process.stderr.write(text + "\n"); process.exit(1); }

const checkPath = opt("--check");
const key = opt("--key");
let rec: RoundRecord | null = null;
if (checkPath) {
  try { rec = JSON.parse(readFileSync(checkPath, "utf8")) as RoundRecord; } catch (e) { fail(String(e)); }
} else if (key) {
  rec = known(key) ?? fail(msg("rounds.no_record", { key, dir }));
} else fail(msg("rounds.need_key"));

const r = rec!;
const problems = checkRecord(r, showAt(r.sha), known);
if (checkPath) {
  if (problems.length) {
    process.stdout.write([msg("rounds.problems", { n: problems.length }), ...problems.map((p) => "  " + msg(p.key, p.vals))].join("\n") + "\n");
    process.exit(1);
  }
  process.stdout.write(msg("rounds.ok") + "\n");
  process.exit(0);
}

// prior_round: commits from each followed record's sha up to this record's sha. this_pr: commits since the record's `base`
// (else the merge base with --base).
// prior_round: follows の各記録の sha から今の記録の sha までの commit。this_pr: 記録の `base`（無ければ --base との merge base）からの commit。
const prior = new Set<string>();
for (const fo of r.follows ?? []) {
  const p = known(fo.key);
  if (p) for (const c of revs(`${p.sha}..${r.sha}`)) prior.add(c);
}
const mb = r.base || (git("merge-base", base, r.sha) ?? "").trim();
const pr = mb ? revs(`${mb}..${r.sha}`) : new Set<string>();
const spots = (r.findings ?? []).map((f) => {
  const body = showAt(r.sha)(f.file) ?? "";
  return { f, lines: finds(f).flatMap((t) => linesOf(body, t).slice(0, 1)) };
});
const origin = new Map([...new Set(spots.map((s) => s.f.file))]
  .map((file) => [file, blame(r.sha, file, spots.filter((s) => s.f.file === file).flatMap((s) => s.lines))]));
const placed: Placed[] = spots.map(({ f, lines }) => {
  const places = lines.map((n) => origin.get(f.file)!.get(n)).filter((c): c is string => !!c)
    .map((c) => placeOf(c, prior, pr));
  return { id: f.id, kind: f.kind, place: newest(places) };
});
const round = roundOf(r, known);
const advice = advise(placed);
const reps = repeats(chainOf(r, known));
if (asJson) {
  const tp = opt("--transcript");
  const owner_allow = tp ? ownerAllow(turnUserText(tailLines(tp))) : null;
  // The user's leave for this turn comes first: reading the switches cannot take it away (crash, time).
  // そのターンの許しが先。入り切りを読む処理（crash・時間切れ）で許しを巻き添えにしない。
  const sw = tp && advice !== "continue" && owner_allow === null ? switches(tp) : [];
  const owner_mode = sw.length ? modeFor(sw, onBranch(r.sha)) : null;
  process.stdout.write(JSON.stringify({ key: r.key, sha: r.sha, round, advice, findings: placed, problems: problems.map((p) => p.key), owner_allow, owner_mode, repeats: reps }) + "\n");
} else {
  const lines = [msg("rounds.line", { round, n: placed.length, advice })];
  for (const p of placed) lines.push(`  ${p.id}  ${p.kind}  ${p.place}`);
  if (problems.length) lines.push(msg("rounds.problems", { n: problems.length }), ...problems.map((p) => "  " + msg(p.key, p.vals)));
  lines.push(msg(`rounds.advice_${advice}`));
  if (reps.length) lines.push(msg("rounds.repeats"), ...reps.map((x) => msg("rounds.repeat_row", { file: x.file, run: x.run, rounds: x.rounds, findings: x.findings })));
  process.stdout.write(lines.join("\n") + "\n");
}
