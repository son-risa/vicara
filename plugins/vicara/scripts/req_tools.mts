#!/usr/bin/env node
// Where the mutation tools are. They live in the public repo req-tools (2026-12-30: vicara's own copy was removed), and vicara runs one fixed
// version of them: the commit that mutation.yml names. This fetches that commit once, keeps it, and prints its folder.
// 変異試験の道具の在りか。道具は公開の repo req-tools に在り（2026-12-30: vicara の写しは消した）、vicara は決めた 1 つの版を使う。版は mutation.yml が名指す
// commit。ここでその版を 1 度だけ取り、残しておき、その folder を刷る。
//
//   node "$(node plugins/vicara/scripts/req_tools.mts)/mutation/bin/run-mutation.ts" --repo . --production
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FROM = "https://github.com/son-risa/req-tools";
export const RUNNER = join("mutation", "bin", "run-mutation.ts");

/** The commit mutation.yml names. The version is written there only, so the nightly run and the runs started from here use the same tools /
 *  mutation.yml が名指す commit。版を書くのはそこだけなので、毎晩の走行と、ここから起こす走行が同じ道具を使う */
export function version(root: string): string {
  const f = join(root, ".github", "workflows", "mutation.yml");
  const m = /^ {2}REQ_TOOLS: ([0-9a-f]{40})$/mu.exec(readFileSync(f, "utf-8"));
  if (!m) throw new Error(`no commit of req-tools is named in ${f} / req-tools の版が書かれていない`);
  return m[1];
}

const keep = (): string => join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "vicara-req-tools");

/** The folder of that version, fetched if it is not kept yet. It is built beside its place and moved in whole, so a run that stops halfway, or
 *  two at a time, leave no half-made folder there / その版の folder。まだ無ければ取る。隣で作ってから丸ごと移すので、途中で止まっても、2 つ同時でも、
 *  作りかけの folder は残らない */
export function toolsDir(root: string, from: string = FROM, state: string = keep()): string {
  const sha = version(root), dir = join(state, sha);
  if (existsSync(join(dir, RUNNER))) return dir;
  mkdirSync(state, { recursive: true });
  const tmp = mkdtempSync(join(state, "new-"));
  const git = (...a: string[]): string => {
    //   A name or a password is never asked for, and a network that hangs ends here / 名や合言葉を尋ねて待たない。返らない網も、ここで終わる
    const r = spawnSync("git", ["-C", tmp, ...a], { encoding: "utf-8", timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    if (r.status !== 0) throw new Error(`req-tools ${sha.slice(0, 12)} could not be fetched / 取れない: git ${a[0]}: ${(r.stderr || String(r.error ?? "")).trim().slice(-300)}`);
    return r.stdout.trim();
  };
  try {
    git("init", "-q"); git("fetch", "-q", "--depth", "1", from, sha); git("checkout", "-q", "--detach", "FETCH_HEAD");
    if (git("rev-parse", "HEAD") !== sha || !existsSync(join(tmp, RUNNER))) throw new Error(`req-tools ${sha.slice(0, 12)} is not what was fetched, or has no ${RUNNER} / 取れた物が違うか、道具が無い`);
    //   Another run may have put it there first: that one is used. A folder without the tool is a broken one: moved aside, not deleted in place.
    //   When several runs repair at once, a whole one just put there can be gone for under a millisecond (measured with 6 at once) /
    //   先にほかの走行が置いたなら、それを使う。道具の無い folder は壊れた物なので、その場では消さず、別名へどかす。いくつもの走行が同時に直すと、
    //   いま置いた正しい folder が 1 ミリ秒未満だけ見えなくなることが在る（6 つ同時で測った）
    for (let n = 0; ; n++) {
      try { renameSync(tmp, dir); break; } catch (e) {
        if (existsSync(join(dir, RUNNER))) break;
        if (n > 4) throw e;
        const old = mkdtempSync(join(state, "old-"));
        try { renameSync(dir, join(old, "x")); } catch { /* another run moved it / ほかの走行がどかした */ }
        //   Between the look and the move another run may have finished its repair: put a whole one back / 見てからどかすまでに直し終わっていたら、戻す
        if (existsSync(join(old, "x", RUNNER))) { try { renameSync(join(old, "x"), dir); } catch { /* there is one again / もう在る */ } }
        rmSync(old, { recursive: true, force: true });
      }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  return dir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(toolsDir(resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", ".."))); }
  catch (e) { console.error((e as Error).message); process.exit(2); }
}
