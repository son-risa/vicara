// Usage (settings.json): "statusLine": {"type": "command", "command": "node <ratchet>/packages/core/bin/usage-line.ts", "refreshInterval": 600}
// 使い方（settings.json）: "statusLine": {"type": "command", "command": "node <ratchet>/packages/core/bin/usage-line.ts", "refreshInterval": 600}
//   The language follows MAYNAE_LANG → LC_ALL・LC_MESSAGES・LANG → English (the same as the gates).
//   言語は MAYNAE_LANG → LC_ALL・LC_MESSAGES・LANG → 英語（門と同じ）。
//   Read the status line JSON on stdin, print one line (7-day usage, and 5-hour usage when the input carries it), and append a row to
//   <state>/usage/rate-<YYYY-MM-DD>.jsonl (UTC date) at most once per session per minute.
//   status line の JSON を標準入力で読み、1 行（7 日枠の使用率と、入力に載っていれば 5 時間枠の使用率）を出し、
//   <状態の置き場>/usage/rate-<YYYY-MM-DD>.jsonl（UTC の日付）に、1 つの会話で 1 分に 1 行まで足す。
//   **Never fails**: whatever goes wrong, it still prints a line and exits 0 (the status line must not break the screen).
//   **決して落ちない**: 何が起きても 1 行を出して 0 で終わる（status line が画面を壊さないため）。
//   "At most once per minute" holds for one process at a time; two status lines started at the same moment may both write.
//   「1 分に 1 行まで」は 1 つずつ走るときの話で、同時に起きた 2 つは両方とも書きうる（読む側で会話と分で重複を除く）。
//   When this session spent more than $10 (Claude Code's cost.total_cost_usd: API prices of the models the session used) over the last hour,
//   the line says so (candidate 4; $MAYNAE_USAGE_HOURLY_USD changes the limit). The hour is read from this machine's rows of today and
//   yesterday (UTC). Rows exist only when the input carries a usage window, so with an API-key login (no windows) nothing is said.
//   この会話がこの 1 時間に $10（Claude Code の cost.total_cost_usd。会話で使ったモデルの API の値段）を超えて使ったら、行にそう添える
//   （候補 4。目安は $MAYNAE_USAGE_HOURLY_USD で変えられる）。1 時間は、この機械の今日と昨日（UTC）の行から読む。
//   行は入力に枠の使用率があるときだけ書くので、API キーのログイン（枠が無い）では知らせない。
//   It also keeps <state>/usage/latest.json, the newest 7-day value on this machine (t, seven, seven_resets, session, and the pace: projected, from,
//   suggest_usage; <state>/usage/double-until holds the ISO time an "up to 2x usage" period ends, if any), replaced whole
//   (written beside it, then renamed). Only a session that has spent since its last row replaces it: an idle session redraws an old value.
//   <状態の置き場>/usage/latest.json に、この機械でいちばん新しい 7 日枠の値（t・seven・seven_resets・session と、ペース: projected・from・suggest_usage）も 1 つ置く。
//   「最大 2 倍使える」期間が在れば、終わりの時刻（ISO）を <状態の置き場>/usage/double-until に置く。丸ごと
//   置き換える（隣に書いてから名前を替える）。置き換えるのは前の行から費用が増えた会話だけ（止まっている会話は古い値を描き直す）。
//   With no $MAYNAE_STATE_DIR, maynae's gate usage-note reads another folder (…/maynae/usage), so the same latest.json is put there too.
//   $MAYNAE_STATE_DIR が無いと、maynae の門 usage-note は別の置き場（…/maynae/usage）を読むので、同じ latest.json をそこにも置く。
//   $MAYNAE_USAGE_NOW (ISO time) fixes the clock, for tests only / $MAYNAE_USAGE_NOW（ISO の時刻）で時計を固定する（試験のため）。
//   The state directory is $MAYNAE_STATE_DIR, else $XDG_STATE_HOME/ratchet, else ~/.local/state/ratchet (the same as the hooks).
//   状態の置き場は $MAYNAE_STATE_DIR、無ければ $XDG_STATE_HOME/ratchet、無ければ ~/.local/state/ratchet（フックと同じ）。
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { msg } from "../src/messages.ts";
//   The value from before a free reset is told by maynae's own rule / 無料リセットの前の値の見分けは maynae の決まりを使う
import { beforeReset } from "../../../plugins/vicara/vendor/maynae/usage/usage-line.ts";
import { hourlyLimit, hourlyNote, hourlySpend, label, latest, minuteKey, row, usageOf, withPace } from "../src/usage-line.ts";

const home = homedir();
const states = process.env.XDG_STATE_HOME || join(home, ".local", "state");
const dir = join(process.env.MAYNAE_STATE_DIR || join(states, "ratchet"), "usage");
const maynaeDir = process.env.MAYNAE_STATE_DIR ? null : join(states, "maynae", "usage");

let text = msg("usage.unknown");
try {
  const input: unknown = JSON.parse(readFileSync(0, "utf8"));
  const u = usageOf(input);
  text = label(u);
  const now = process.env.MAYNAE_USAGE_NOW ? new Date(process.env.MAYNAE_USAGE_NOW) : new Date();
  const r = row(input, u, now, hostname().split(".")[0]);
  if (r) {
    //   The rows of today and yesterday (UTC), read before this row is added / 今日と昨日（UTC）の行。この行を足す前に読む
    const rows: unknown[] = [];
    for (const d of [new Date(now.getTime() - 86400_000), now]) {
      try {
        for (const l of readFileSync(join(dir, `rate-${d.toISOString().slice(0, 10)}.jsonl`), "utf8").split("\n")) {
          try { if (l.trim()) rows.push(JSON.parse(l)); } catch { /* a broken row / 壊れた行 */ }
        }
      } catch { /* no file yet / まだ無い */ }
    }
    text += hourlyNote(hourlySpend(rows, r.session, r.session_cost_usd as number | null, now), hourlyLimit());
    mkdirSync(dir, { recursive: true });
    const newest = latest(rows, r);
    if (newest) {
      //   Its own try: a failure here must not lose the row / 自分の try に入れる: ここの失敗で行を失わない
      try {
        const tmp = join(dir, `latest.json.${process.pid}.tmp`);
        let prev: unknown = null;
        try { prev = JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")); } catch { /* none yet, or broken / まだ無いか壊れている */ }
        let until = NaN;
        try { until = Date.parse(readFileSync(join(dir, "double-until"), "utf8").trim()); } catch { /* not in such a period / その期間でない */ }
        if (!beforeReset(newest, prev)) {
          const body = JSON.stringify(withPace(newest, prev, Number.isFinite(until) ? until : null)) + "\n";
          writeFileSync(tmp, body);
          renameSync(tmp, join(dir, "latest.json"));
          if (maynaeDir) {
            mkdirSync(maynaeDir, { recursive: true });
            const copy = join(maynaeDir, `latest.json.${process.pid}.tmp`);
            writeFileSync(copy, body);
            renameSync(copy, join(maynaeDir, "latest.json"));
          }
        }
      } catch { /* the next reply writes it / 次の返事で書く */ }
    }
    const lastPath = join(dir, "last-minute.json");
    let last: Record<string, string> = {};
    try {
      const v: unknown = JSON.parse(readFileSync(lastPath, "utf8"));
      //   A broken ledger (null, a number, an array) must not stop the rows for good / 壊れた帳簿（null・数・配列）で行を書くのを永久に止めない
      if (v && typeof v === "object" && !Array.isArray(v)) last = v as Record<string, string>;
    } catch { /* first run / 初回 */ }
    const key = minuteKey(r.session, now);
    const sid = String(r.session ?? "-");
    if (last[sid] !== key) {
      appendFileSync(join(dir, `rate-${now.toISOString().slice(0, 10)}.jsonl`), JSON.stringify(r) + "\n");
      last[sid] = key;
      const keep = Object.entries(last).slice(-50);   // only the recent sessions / 最近の会話だけ
      writeFileSync(lastPath, JSON.stringify(Object.fromEntries(keep)));
    }
  }
} catch { /* never fail / 落ちない */ }
process.stdout.write(text + "\n");
