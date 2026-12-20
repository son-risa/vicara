// Fingerprint of the working tree's contents (the key for review records and the pre-push stamp).
// 作業木の中身の指紋（査読の記録・押す前の印の鍵）。
//
// The counting is identical to the 3 other copies (contentKey in `plugins/vicara/vendor/maynae/hooks/review-recorder.mts`, in TS since 2026-10-31,
// 数え方はほかの 3 つの写しと同一（`plugins/vicara/vendor/maynae/hooks/review-recorder.mts` の contentKey（2026-10-31 から TS）、
// _content_key in `hooks/push-guard.py`, contentKey in `scripts/ci_local.mts`, which calls this one since 2026-11-11):
// `hooks/push-guard.py` の _content_key、`scripts/ci_local.mts` の contentKey。2026-11-11 からはこの関数を呼ぶ）:
//   In git ls-files -z order, feed each name's bytes and the sha256 of its contents ("?" if unreadable) into a sha256.
//   git ls-files -z の順に、名前の bytes と、中身の sha256（読めなければ "?"）を sha256 に積む。
// The key is made from contents, not HEAD, so merely committing does not invalidate it.
// HEAD でなく中身で鍵づくので、コミットしただけでは外れない。
//
// ★ Why it was cut out as a read-only command (2026-09-28, at qm's request):
// ★ 読むだけのコマンドとして切り出した理由（2026-09-28、qm の依頼）:
//   While a mutation test is running, run-guard blocks heredocs that name the tree being run.
//   変異試験の走行中は、run-guard が走行中の木を名指しする heredoc を止める。
//   The review record's key was computed from the harness via a heredoc, so for the whole run (about 3.5 hours) no record could be placed.
//   査読の記録の鍵を heredoc で器から計算していたので、走行中（約 3.5 時間）ずっと記録が置けなかった。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Fingerprint of the working tree at `root` (sha256 in hex). null if git is unavailable or there are 0 tracked files
 *  `root` の作業木の指紋（sha256 の 16 進）。git が使えない・追跡下の file が 0 なら null */
export function contentKey(root: string): string | null {
  let out: Buffer;
  try {
    out = execFileSync("git", ["ls-files", "-z"], {
      cwd: root, timeout: 30_000, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28,
    });
  } catch {
    return null;
  }
  if (out.length === 0) return null;
  const h = createHash("sha256");
  let start = 0;
  for (let i = 0; i <= out.length; i++) {
    if (i < out.length && out[i] !== 0) continue;
    const name = out.subarray(start, i);
    start = i + 1;
    if (name.length === 0) continue;
    h.update(name);
    try {
      // Open the name as raw bytes (turning a non-utf8 name into replacement characters would open a different file and feed "?",
      // 名前は bytes のまま開く（utf8 でない名前を置き換え文字にすると、別の file を開いて "?" を積み、
      // giving a key that does not change even when the contents change. From codereview's review)
      // 中身が変わっても変わらない鍵になる。codereview の査読）
      h.update(createHash("sha256").update(readFileSync(Buffer.concat([Buffer.from(join(root, "/")), name]))).digest());
    } catch {
      h.update("?");
    }
  }
  return h.digest("hex");
}
