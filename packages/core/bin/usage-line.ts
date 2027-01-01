// Usage (settings.json): "statusLine": {"type": "command", "command": "node <vicara>/packages/core/bin/usage-line.ts", "refreshInterval": 600}
// 使い方（settings.json）: "statusLine": {"type": "command", "command": "node <vicara>/packages/core/bin/usage-line.ts", "refreshInterval": 600}
//   Measuring, the line shown and the rows kept are all maynae's (plugins/vicara/vendor/maynae/usage/usage-line.ts; what it does is written there).
//   This entry adds only what differs here: which folder is the state directory, and a copy of the newest value for maynae's gate.
//   測る・1 行を出す・行を残すのは、全部 maynae の物（plugins/vicara/vendor/maynae/usage/usage-line.ts。することはそこに書いてある）。
//   この入口が足すのは、ここだけ違う 2 つ: 状態の置き場と、maynae の門のための「いちばん新しい値」の写し。
//   The state directory is $MAYNAE_STATE_DIR, else $XDG_STATE_HOME/ratchet, else ~/.local/state/ratchet (the same as vicara's hooks).
//   状態の置き場は $MAYNAE_STATE_DIR、無ければ $XDG_STATE_HOME/ratchet、無ければ ~/.local/state/ratchet（vicara のフックと同じ）。
//   With no $MAYNAE_STATE_DIR, maynae's gate usage-note reads another folder (…/maynae/usage), so the same latest.json is put there too.
//   $MAYNAE_STATE_DIR が無いと、maynae の門 usage-note は別の置き場（…/maynae/usage）を読むので、同じ latest.json をそこにも置く。
//   **Never fails**: when maynae's part is missing or broken, it still prints a line and exits 0.
//   **決して落ちない**: maynae の部分が欠けても壊れていても、1 行を出して 0 で終わる。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const states = process.env.XDG_STATE_HOME || join(homedir(), ".local", "state");
const copyTo = process.env.MAYNAE_STATE_DIR ? null : join(states, "maynae", "usage");
process.env.MAYNAE_STATE_DIR ||= join(states, "ratchet");
const kept = join(process.env.MAYNAE_STATE_DIR, "usage", "latest.json");

const part = new URL("../../../plugins/vicara/vendor/maynae/usage/usage-line.ts", import.meta.url);
//   maynae's file runs only when it is the command itself, so it is named as the command / maynae の file は、命令として呼ばれたときだけ走るので、命令の名にする
process.argv[1] = fileURLToPath(part);
try {
  await import(part.href);
} catch {
  process.stdout.write("usage ―\n");
}

if (copyTo) {
  try {
    const body = readFileSync(kept);
    mkdirSync(copyTo, { recursive: true });
    const tmp = join(copyTo, `latest.json.${process.pid}.tmp`);
    writeFileSync(tmp, body);
    renameSync(tmp, join(copyTo, "latest.json"));
  } catch { /* no value yet, or no place to put it: the next redraw tries again / まだ値が無いか、置けない。次の描き直しで置く */ }
}
