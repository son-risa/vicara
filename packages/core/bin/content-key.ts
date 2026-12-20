// Usage ([作業木] = working tree):
// 使い方: node <ratchet>/packages/core/bin/content-key.ts [作業木]
//   Print the working tree's fingerprint on one line (default is the current directory). Read-only. If it cannot be obtained, rc 1 and the reason.
//   作業木の指紋を 1 行で出す（既定はいまの場所）。読むだけ。取れなければ rc 1 と理由。
//   Usable even while a mutation test run is in progress without being stopped by run-guard (no heredoc, and no need to name the tree being run)
//   変異試験の走行中でも、run-guard に止められずに使える（heredoc も、走行中の木の名指しも要らない）
import { contentKey } from "../src/content-key.ts";
import { msg } from "../src/messages.ts";

const root = process.argv[2] ?? process.cwd();
const key = contentKey(root);
if (key === null) {
  process.stderr.write(msg("content_key.unavailable", { root }) + "\n");
  process.exit(1);
}
process.stdout.write(key + "\n");
