// The standing allow's lines from before the transcript's tail (2026-11-22, the owner: an allow typed at 10:06 fell 4.35 MB back and silently
// stopped being read after about 6 hours).
// 会話の記録の末尾より前にある、期限つきの許しの行（2026-11-22、オーナー: 10:06 に打った許しが 4.35 MB 後ろへ下がり、約 6 時間で黙って読まれなくなった）。
//
//   The part before the tail is scanned once, a little at a time: an index keeps how far it was read and where the candidate lines are.
//   **The index holds offsets only.** Every call reads the bytes at each offset from the transcript again and keeps only a whole line that
//   still holds `allow PROMISE until`, so a forged index can only point at the transcript's own lines (which the reader then judges by
//   origin and date as before), or hide an allow (which closes, the safe way). An index that cannot be read or written is scanned again.
//   ledger-watch keeps the same reading (plugins/vicara/hooks/ledger-watch.mts); the contract test feeds both the same file.
//   末尾より前は少しずつ 1 回だけなめる。控えに、どこまで読んだかと候補の行の位置を残す。**控えは位置だけ**。毎回その位置の中身を記録から
//   読み直し、`allow PROMISE until` を含む丸ごとの行だけを残す。控えを偽っても記録の本物の行しか指せず（その行は今までどおり origin と日付で
//   読む）、隠せるのは許しだけ（閉じる向きで安全）。控えが読めない・書けないなら、なめ直す。見張りの門も同じ読み方を持ち、契約試験が
//   同じ file を両方に流す。
import { createHash } from "node:crypto";
import { closeSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHUNK = 8 * 1024 * 1024;
const KEEP = 64;
const NL = 0x0a;
//   The same pattern the readers look for, after NFKC / 読み手が探すのと同じ形（NFKC の後）
const WANT = /allow\s+PROMISE\s+until/u;

type Index = { ino: number; scanned: number; offs: [number, number][] };

/** The index file for a transcript (`dir` for tests) / 記録ごとの控えの file（試験では dir を渡す） */
export function indexPathOf(transcript: string, dir = join(tmpdir(), "vicara-standing")): string {
  return join(dir, "core-" + createHash("sha256").update(transcript).digest("hex").slice(0, 32) + ".json");
}

function pread(fd: number, off: number, len: number): Buffer {
  const b = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const m = readSync(fd, b, got, len - got, off + got);
    if (m <= 0) break;
    got += m;
  }
  return b.subarray(0, got);
}

//   "until" and the full-width letters of it (a line typed in a Japanese input mode), as bytes / "until" と、その全角の字（日本語入力のまま打った行）のバイト列
const NEEDLES = ["until", "ｕ", "ｎ", "ｔ", "ｉ", "ｌ"].map((x) => Buffer.from(x, "utf-8"));
const isDict = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const human = (x: unknown): boolean => isDict(x) && isDict(x.origin) && x.origin.kind === "human";

/** Whether the bytes are one whole line holding the pattern, written by a human (a user line or a queued command): quoted allows in
 *  Claude's text and tool results would push the real one out of the index (review, 2026-11-22) /
 *  形を含む丸ごとの 1 行で、人が書いた行（利用者の行か、待ち行列の命令）か。Claude の文や道具の結果が引用した許しで、本物が控えから
 *  押し出されないように（査読、2026-11-22） */
function wanted(b: Buffer): boolean {
  if (b.includes(NL)) return false;
  const t = b.toString("utf-8");
  if (!WANT.test(t.normalize("NFKC"))) return false;
  try {
    const d: unknown = JSON.parse(t);
    return isDict(d) && ((d.type === "user" && human(d)) || (d.type === "attachment" && human(d.attachment)));
  } catch { return false; }
}

/** The candidate lines that start at or before `tailStart` (the tail's reader drops its cut first line), oldest first /
 *  `tailStart` か、それより前に始まる候補の行（末尾の読み手は切れた最初の行を捨てる）。古い順 */
export function standingLinesBefore(transcript: string, tailStart: number, idxPath = indexPathOf(transcript)): string[] {
  let fd: number | null = null;
  try {
    fd = openSync(transcript, "r");
    const st = fstatSync(fd);
    let idx: Index = { ino: st.ino, scanned: 0, offs: [] };
    try {
      const j = JSON.parse(readFileSync(idxPath, "utf-8")) as Index;
      if (j && j.ino === st.ino && Number.isInteger(j.scanned) && j.scanned >= 0 && j.scanned <= st.size && Array.isArray(j.offs)) idx = j;
    } catch { /* no index: scan from the start / 控えが無い: 頭からなめる */ }
    const before = JSON.stringify(idx);
    //   Scan whole lines from `scanned` up to the last newline before tailStart / scanned から tailStart の前の最後の改行までの丸ごとの行
    let pos = idx.scanned;
    while (pos < tailStart) {
      const b = pread(fd, pos, Math.min(CHUNK, tailStart - pos));
      const last = b.lastIndexOf(NL);
      if (last < 0) {
        //   A line longer than a chunk is not a typed allow: skip to its end if that is before tailStart /
        //   1 塊より長い行は打った許しではない。その行の終わりが tailStart より前なら飛ばす
        let q = pos + b.length, end = -1;
        while (q < tailStart) {
          const c = pread(fd, q, Math.min(CHUNK, tailStart - q));
          if (c.length === 0) break;
          const e = c.indexOf(NL);
          if (e >= 0) { end = q + e; break; }
          q += c.length;
        }
        if (end < 0) break;
        pos = end + 1;
        continue;
      }
      const starts = new Set<number>();
      for (const nd of NEEDLES) for (let i = b.indexOf(nd); i !== -1 && i < last; i = b.indexOf(nd, i + 1)) starts.add(b.lastIndexOf(NL, i) + 1);
      for (const s of [...starts].sort((x, y) => x - y)) {
        const e = b.indexOf(NL, s);
        if (wanted(b.subarray(s, e)) && !idx.offs.some(([o]) => o === pos + s)) idx.offs.push([pos + s, e - s]);
      }
      pos += last + 1;
    }
    idx.scanned = pos;
    idx.offs = idx.offs.slice(-KEEP);
    //   The line that crosses tailStart is read each time and not indexed (it is not whole yet when the tail grows) /
    //   tailStart にまたがる行は毎回読み、控えに入れない
    let cross: string | null = null;
    if (pos <= tailStart && pos < st.size && (pos === 0 || pread(fd, pos - 1, 1)[0] === NL)) {
      const parts: Buffer[] = [];
      let whole = false;
      for (let q = pos; q < st.size && q - pos < CHUNK; ) {
        const b = pread(fd, q, Math.min(CHUNK, st.size - q));
        if (b.length === 0) break;
        const e = b.indexOf(NL);
        if (e >= 0) { parts.push(b.subarray(0, e)); whole = true; break; }
        parts.push(b); q += b.length;
      }
      const line = Buffer.concat(parts);
      if (whole && wanted(line)) cross = line.toString("utf-8");
    }
    //   Read every pointed line again from the transcript / 指した行を毎回記録から読み直す
    const out: string[] = [];
    for (const [o, n] of idx.offs) {
      if (!Number.isInteger(o) || !Number.isInteger(n) || o < 0 || n <= 0 || o >= pos) continue;
      //   A line's start is not checked: a piece from a line's middle is not valid JSON of a human line (wanted) / 行の頭は見ない。行の途中の切れ端は人の行の JSON として読めない
      const b = pread(fd, o, n + 1);
      if (b.length !== n + 1 || b[n] !== NL || !wanted(b.subarray(0, n))) continue;
      out.push(b.subarray(0, n).toString("utf-8"));
    }
    if (cross !== null) out.push(cross);
    if (JSON.stringify(idx) !== before) {
      try {
        mkdirSync(join(idxPath, ".."), { recursive: true });
        const tmp = idxPath + "." + process.pid + ".tmp";
        writeFileSync(tmp, JSON.stringify(idx), { flag: "wx" });   // never through a planted file or link (review) / 置かれた file やリンクを辿らない（査読）
        renameSync(tmp, idxPath);
      } catch { /* not saved: scanned again next time / 残せない: 次にまたなめる */ }
    }
    return out;
  } catch { return []; } finally {
    if (fd !== null) try { closeSync(fd); } catch { /* closing never stops the gate / 閉じ損ねで止めない */ }
  }
}
