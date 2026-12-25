// Before the long local CI, run the short checks side by side and **list every red at once**.
// 長い手元 CI の前に、短い検査を並べて走らせ、**赤を 1 度に全部並べる**。
//
// ## Why / なぜ
//   Of the reviews' fixes sorted on 2026-12-24, the largest group (17) was "a list and its pair were not brought in line". Checks for them
//   already exist; they only spoke late, one per CI run of about an hour. This tool adds no check: it runs the ones that exist, sooner.
//   2026-12-24 に仕分けた査読の直しで、いちばん多い束（17 件）は「対になる名簿を合わせていない」だった。検査は既に在り、約 1 時間の CI で
//   1 つずつ、遅く言うだけだった。この道具は検査を足さない。在る検査を早く走らせる。
//
// ## What it runs / 何を走らせるか
//   The command stages of the declaration (ratchet.json) and every test_* file, as ci_local does. **Not run**: the contract run (the same
//   files, bundled), the stages that are not a command (the mutation test and others), and a file whose last recorded run took longer than --max-sec. What was not run is named at the end,
//   so a green here is not read as a green CI. It writes no stamp.
//   宣言（ratchet.json）の命令の段と、test_* の file を全部、ci_local と同じ起こし方で。**走らせない物**: 契約試験の束ね（同じ file を束ねた物）・
//   命令でない段（変異試験など）・前の記録で --max-sec より長かった file。走らせなかった物は終わりに名指すので、ここの緑を CI の緑と読まない。印は書かない。
//
// ## Use / 使い方
//     node precheck.mts [--jobs N] [--max-sec N] [--list]
//     exit 0 = all green / 1 = something is red / 2 = a bad argument
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { DECL, ROOT, dumpFull, knobs, run, stampPath, testCwdAndArg, tests } from "./ci_local.mts";

export interface Job { name: string; cmd: string[]; cwd: string | null; ok: number[] }
export interface Done { job: Job; name: string; good: boolean; rc: number; secs: number; out: string }

/** The jobs to run and the names of everything left out / 走らせる物と、外した物の名の全部 */
export function plan(root: string, stages: { name: string; cmd?: string[]; kind?: string | null; contract?: unknown; ok?: unknown }[],
  secs: Record<string, number>, maxSec: number): { jobs: Job[]; skipped: string[] } {
  const jobs: Job[] = [], skipped: string[] = [];
  for (const s of stages) {
    //   A stage that is not a command is not run here: it is named, whatever its kind / 命令でない段は走らせない。どの種類でも名を残す
    if (s.kind === "tests") { if (s.contract) skipped.push("契約試験の束ね"); continue; }
    if (s.kind || !s.cmd) { skipped.push(`段「${s.name}」`); continue; }
    jobs.push({ name: s.name, cmd: s.cmd.map((x, i) => (i === 1 ? join(root, x) : x)), cwd: root, ok: (s.ok as number[] | undefined) ?? [0] });
  }
  const [py, js] = tests(root);
  for (const t of [...js, ...py]) {
    const rel = relative(root, t);
    if ((secs[rel] ?? 0) > maxSec) { skipped.push(`${rel}（前の記録で ${maxSec} 秒より長い）`); continue; }
    if (t.endsWith(".py")) { const [cwd, arg] = testCwdAndArg(t); jobs.push({ name: rel, cmd: ["python3", "-B", arg], cwd, ok: [0] }); }
    else jobs.push({ name: rel, cmd: ["node", t], cwd: root, ok: [0] });
  }
  //   The longest first, so that one long file does not start last / 長い物から。1 本だけ最後に残らないように
  jobs.sort((a, b) => (secs[b.name] ?? 0) - (secs[a.name] ?? 0));
  return { jobs, skipped };
}

/** Run every job, `width` at a time. **A red does not stop the rest** / 全部を width 本ずつ走らせる。**赤でも残りを止めない** */
export async function runAll(jobs: Job[], width: number, one: (j: Job) => Promise<[number, string, number]>,
  tell: (d: Done) => void = () => {}): Promise<Done[]> {
  const out: Done[] = [];
  let i = 0;
  const worker = async (): Promise<void> => {
    while (i < jobs.length) {
      const j = jobs[i++];
      let d: Done;
      try { const [rc, o, secs] = await one(j); d = { job: j, name: j.name, good: j.ok.includes(rc), rc, secs, out: o }; }
      catch (e) { d = { job: j, name: j.name, good: false, rc: -1, secs: 0, out: e instanceof Error ? e.message : String(e) }; }
      out.push(d); tell(d);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, width) }, worker));
  return out;
}

/** The lines of a red run worth reading first / 赤の出力のうち、先に読む行 */
export function redLines(out: string, n = 6): string[] {
  const all = out.split("\n").map((x) => x.trim()).filter(Boolean);
  const hit = all.filter((x) => /^(not ok|✗|✖|\*\*✗|error:|Error|AssertionError|FAIL|NG)/u.test(x));
  return (hit.length ? hit : all.slice(-n)).slice(0, n);
}

/** The seconds per file of the last local CI, or none / 前の手元 CI の file ごとの秒。無ければ空 */
function lastSecs(): Record<string, number> {
  try { return (JSON.parse(readFileSync(stampPath(), "utf-8"))["秒"] ?? {}) as Record<string, number>; } catch { return {}; }
}

export async function main(argv: string[]): Promise<number> {
  let jobs = 3, maxSec = 300, list = false;
  for (let i = 0; i < argv.length; i++) {
    const n = Number(argv[i + 1]);
    if (argv[i] === "--list") list = true;
    else if ((argv[i] === "--jobs" || argv[i] === "--max-sec") && Number.isInteger(n) && n > 0) { if (argv[i] === "--jobs") jobs = n; else maxSec = n; i++; }
    else { console.error(`precheck: 知らない引数か、値が正の整数でない: ${argv[i]}`); return 2; }
  }
  const p = plan(ROOT, DECL.ci.stages as Parameters<typeof plan>[1], lastSecs(), maxSec);
  if (list) { for (const j of p.jobs) console.log(j.name); console.log(`走らせない物: ${p.skipped.join("、")}`); return 0; }
  //   The caller's author variables turned test_export red on 2026-12-24 / 呼ぶ側の作者の変数が test_export を赤にした
  for (const k of Object.keys(process.env)) if (/^GIT_(AUTHOR|COMMITTER)_/u.test(k)) delete process.env[k];
  const state = mkdtempSync(join(tmpdir(), "precheck-state-"));
  //   A place of its own for the first run and for each run alone: what the first run left must not turn a red green /
  //   1 回目と、単独の走らせ直しのたびに、別の置き場。1 回目が残した物で赤が緑に変わらないように
  let n = 0;
  const fresh = (): Record<string, string> => {
    const d = join(state, String(n++));
    mkdirSync(join(d, "state"), { recursive: true });
    return { MAYNAE_STATE_DIR: join(d, "state"), XDG_STATE_HOME: join(d, "xdg"), NODE_COMPILE_CACHE: join(state, "cache") };
  };
  const one = (env: Record<string, string>) => (j: Job) => run(j.cmd, env, j.cwd, basename(j.name));
  knobs.HEARTBEAT_S = 3600;   // the lines of several jobs would mix / 並べた物の鼓動が混ざる
  const t0 = Date.now();
  let done: Done[];
  const beside: string[] = [];
  try {
    //   A name as the 4th argument makes run() start the child without blocking / 4 つ目に名を渡すと run() は待たずに起こす
    done = await runAll(p.jobs, jobs, one(fresh()), (d) => { if (!d.good) console.log(`  **✗** ${d.name}`); });
    //   The CI runs them one by one. A red that is green alone came from running side by side: say so, and do not count it as a red
    //   (2026-12-25: one of the first 111 was such a red) / CI は 1 本ずつ走らせる。単独で緑になる赤は、並べたせい。そう言い、赤に数えない
    for (const d of done.filter((x) => !x.good)) {
      const [again] = await runAll([d.job], 1, one(fresh()));
      if (!again.good) { Object.assign(d, again); continue; }
      d.good = true;
      beside.push(`${d.name}（1 回目の全文: ${dumpFull(`precheck-beside-${done.indexOf(d) + 1}-${d.name}`, d.out) ?? "残せなかった"}）`);
    }
  } finally { rmSync(state, { recursive: true, force: true }); }
  const red = done.filter((d) => !d.good);
  console.log(`\n${done.length} 本中 ${done.length - red.length} 本が緑、赤 ${red.length} 本（${Math.round((Date.now() - t0) / 1000)} 秒、${jobs} 本ずつ）`);
  if (beside.length) console.log(`並べたときだけ赤で、単独では緑（赤に数えていない）: ${beside.join("、")}`);
  if (red.length && existsSync(join(ROOT, "packages", "core", "package.json")) && !existsSync(join(ROOT, "packages", "core", "node_modules")))
    console.log("packages/core/node_modules が無い木なので、型の検査に関わる赤はそのせいかもしれない（本来の clone で走らせる）");
  for (const d of red) {
    console.log(`\n**✗** ${d.name}（rc=${d.rc}）`);
    for (const l of redLines(d.out)) console.log(`    ${Array.from(l).slice(0, 240).join("")}`);
    //   The number keeps two names apart: the file name drops Japanese letters / 番号で分ける。file の名は日本語の字を落とすので、2 つの段が同じ名になる
    const f = dumpFull(`precheck-${done.indexOf(d) + 1}-${d.name}`, d.out);
    if (f) console.log(`    全文: ${f}`);
  }
  console.log(`\n走らせていない物: ${p.skipped.join("、")}`);
  return red.length ? 1 : 0;
}

if ((import.meta as { main?: boolean }).main) process.exitCode = await main(process.argv.slice(2));

// Trial line for the check that a code change carries its promise. Never merged.
