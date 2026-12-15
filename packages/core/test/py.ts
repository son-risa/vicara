// A small helper for calling the Python harness in old/new comparisons (used only by tests).
// 新旧の比較で Python の器を呼ぶための小さな手伝い（試験だけが使う）。
//
// ★ **Pass data via a temporary file, not stdin. Give the child a time limit.** (2026-10-01)
// ★ **データは標準入力でなく、一時の file で渡す。子には時間の上限を付ける。**（2026-10-01）
//   In the local CI's mutation stage (heavy load), Python given all ledger entries (about 300k characters) via `spawnSync`'s `input`
//   sat waiting for the end of stdin (EOF) for over 16 minutes, node kept waiting for that Python, and the whole CI stalled
//   (seen with `sample`: Python inside read, node inside uv__io_poll). It usually passes in seconds, so it is a flaky deadlock.
//   Passing a file removes the place that waits for EOF, and with a limit, even if it does stall the CI does not stop; that test fails instead.
//   手元の CI の変異の段（負荷が高い）で、`spawnSync` の `input` に台帳の全項目（約 30 万字）を渡した Python が、
//   標準入力の終わり（EOF）を待ったまま 16 分以上止まり、node もその Python を待ち続けて CI 全体が止まった
//   （`sample` で見ると Python は read の中、node は uv__io_poll の中）。いつもは数秒で通るので、揺れる行き詰まり。
//   file で渡せば EOF を待つ所が無くなり、上限を付ければ万一止まっても CI は止まらず、その試験が落ちる。
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

export const PY_TIMEOUT_MS = 120_000;

/** Run `code` in Python. `data` is passed as JSON in a file, read on the Python side from the path `sys.argv[2]`. Returns stdout. / `code` を Python で走らせる。`data` は JSON にして file で渡し、Python 側では `sys.argv[2]` の道で読む。stdout を返す */
export function runPy(code: string, repo: string, data?: unknown): string {
  const d = mkdtempSync(join(tmpdir(), "ratchet-py-"));
  try {
    const f = join(d, "in.json");
    writeFileSync(f, JSON.stringify(data ?? null));
    const p = spawnSync("python3", ["-B", "-c", code, repo, f], {
      encoding: "utf8", maxBuffer: 1 << 28, timeout: PY_TIMEOUT_MS, stdio: ["ignore", "pipe", "pipe"],
    });
    assert.ok(!p.error, `Python を走らせられない（上限 ${PY_TIMEOUT_MS / 1000} 秒を超えたか、起動の失敗）: ${p.error}`);
    assert.equal(p.status, 0, p.stderr);
    return p.stdout;
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
