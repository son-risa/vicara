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
//   The steps of the CI that use req-tools run too (from 2026-12-29), with the commands and the version the workflow names: they fetch
//   req-tools, so they need the network. Commit first: the ledger step looks at commits, and the table step at the files as they are now, so a
//   table fixed but not committed is green here and red in the CI.
//   req-tools を使う CI の段も走らせる（2026-12-29 から）。命令と版は workflow の物。req-tools を取りに行くので網が要る。先に commit する: 追従の段は commit を見て、表の段はいまの file を
//   見るので、直して commit していない表は、ここで緑、CI で赤になる。
//
// ## Names against the ledger / 名と台帳の照らし
//   The names the tests just printed are held against the targets, the promises and test_binds.json, by the functions of the contract run and
//   ledger-fit. Those two speak about 20 minutes into the CI; here the names are already at hand. A name that does
//   not match turns the exit code red (from 2027-01-02: of 35 runs, 34 had none and the 15 of the other were all real), and so does a
//   ledger that could not be read.
//   いま走った試験が刷った名を、的・約束・test_binds.json と照らす。使う関数は束ね役と ledger-fit の物。その 2 つは CI の約 20 分後に言うが、
//   名はここでもう手元に在る。合わない名が在れば、終了コードは赤（2027-01-02 から。35 回のうち 34 回は 0 件、残る 1 回の 15 件は全部本物だった）。
//   台帳を読めなかったときも赤。
//
// ## Use / 使い方
//     node precheck.mts [--jobs N] [--max-sec N] [--list]
//     exit 0 = all green / 1 = something is red, or a name does not match the ledger / 2 = a bad argument
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { DECL, ROOT, dumpFull, knobs, run, stampPath, testCwdAndArg, tests } from "./ci_local.mts";

export interface Job { name: string; cmd: string[]; cwd: string | null; ok: number[] }
export interface Done { job: Job; name: string; good: boolean; rc: number; secs: number; out: string }

const TABLES = "要件の表と追従（req-tools を使う CI の段";
/** The steps of the CI that use req-tools (does the ledger follow the code, are the requirement tables whole), as one job. The commands and
 *  the version are read from the workflow, so there is no second copy to keep in line. Each step runs under `bash -e` as on GitHub, and a red
 *  one does not stop the next. null = there is no such step, or one of them is written in a form not read here /
 *  req-tools を使う CI の段（台帳がコードに付いてきているか・要件の表が保たれているか）を 1 つにまとめる。命令と版は workflow から読むので、
 *  合わせ続ける写しは無い。段ごとに GitHub と同じ `bash -e` で走らせ、赤でも次の段を止めない。null = そういう段が無いか、1 つでもここで読めない書き方が在る */
export function tableJob(root: string): Job | null {
  const f = join(root, ".github", "workflows", "check-skills.yml");
  if (!existsSync(f)) return null;
  const steps = readFileSync(f, "utf-8").split(/^(?= {6}- )/mu).map((s) => s.replace(/^ *#.*\n/gmu, "")).filter((s) => s.includes("req-tools"));
  const runs = steps.map((s) => (/^ {8}run: \|\n((?: {10}.*\n| *\n)+)/mu.exec(s)?.[1] ?? "").replace(/^ {10}/gmu, "").trim());
  const envs = steps.map((s) => [...(/^ {8}env:\n((?: {10}.*\n)+)/mu.exec(s)?.[1] ?? "").matchAll(/^ {10}(\w+): ([\w./-]+)$/gmu)].map((m) => `${m[1]}=${m[2]}`));
  //   A step written in a form not read here is not passed over in silence: no commands, a value the commands use but the step does not give
  //   in plain letters, a key that changes how it runs / 読めない書き方の段を、黙って飛ばさない: 命令が無い・命令の使う値が、その段に素の字で無い・走り方を変える鍵
  const given = (i: number, v: string): boolean => ["RUNNER_TEMP", "GITHUB_BASE_REF"].includes(v) || envs[i].some((e) => e.startsWith(`${v}=`));
  const plain = (s: string, i: number): boolean => runs[i] !== "" && !runs[i].includes("${{") && !/^ {8}(?:shell|working-directory):/mu.test(s)
    && [...runs[i].matchAll(/\$\{?([A-Z]\w*)/gu)].every((m) => given(i, m[1]));
  if (!steps.length || !steps.every(plain)) return null;
  const env = [...new Set(envs.flat())];
  //   One name with two values: one job cannot give each step its own / 同じ名に 2 つの値。1 つの仕事では、段ごとに渡し分けられない
  if (new Set(env.map((e) => e.split("=")[0])).size !== env.length) return null;
  const all = 'export RUNNER_TEMP="$TMPDIR"; rc=0; for s; do bash -e -c "$s" || rc=1; done; exit $rc';
  return { name: `${TABLES} ${runs.length} つ、${env.map((e) => e.slice(0, 18)).join("・")}）`, cmd: ["env", "GITHUB_BASE_REF=main", ...env, "bash", "-c", all, "ci-steps", ...runs], cwd: root, ok: [0] };
}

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
  const tables = tableJob(root);
  if (tables) jobs.push(tables); else skipped.push(`${TABLES}。workflow から読めなかった）`);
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

/** These tests are named by whether pgrep has -c: on a Mac the names differ from the ones the ledger holds, which are GitHub's /
 *  pgrep に -c が在るかで名が変わる試験。Mac では、台帳に在る GitHub の名と違う */
const BY_OS = /TS の試験 test_wiring\.ts: (?:在らない旗: |\*\*陽性対照: `pgrep -c`)/u;

/** What the CI would say about names, from the output of the tests that just ran /
 *  いま走った試験の出力から、CI が名について言うことを先に言う */
export async function nameLines(root: string, done: { name: string; good: boolean; out: string }[]): Promise<{ off: number; lines: string[] }> {
  const bundle = join(root, "plugins", "vicara", "tests", "run_contract.mts"), fit = join(root, "packages", "core", "bin", "ledger-fit.ts");
  if (!existsSync(bundle) || !existsSync(fit)) return { off: 0, lines: ["名と台帳の照らしはしていない: この木には束ね役（run_contract.mts）か ledger-fit.ts が無い"] };
  const c = await import(pathToFileURL(bundle).href) as typeof import("../tests/run_contract.mts");
  const f = await import(pathToFileURL(fit).href) as typeof import("../../../packages/core/bin/ledger-fit.ts");
  const json = (...p: string[]) => JSON.parse(readFileSync(join(root, ...p), "utf-8"));
  const by = new Map(done.map((d) => [d.name, d]));
  //   A red or skipped file did not print all its names: nothing is said about them / 赤い file と走らせなかった file は名が揃わないので、何も言わない
  const unread = new Set<number>(), names: string[] = [];
  c.TABLE.forEach((row, i) => {
    const ds = row.files.map((x) => by.get(x));
    if (ds.some((d) => !d?.good)) unread.add(i);
    else for (const [, n] of ds.flatMap((d, k) => c.rowNames(row, d!.out, 0).slice(k ? 1 : 0))) names.push(n);
  });
  //   A promise's check may leave out its file, so with files unread it may belong to one of them. A target may not: a name no row can print is
  //   wrong whatever was read (#105) / 約束の check は file を言わなくてよいので、読んでいない file の物かもしれない。的の名は違う: どの行も
  //   刷れない名は、何を読んでいても誤り（#105）
  const known = (needle: string, bare: boolean): boolean => { const at = c.rowsFor(needle, c.TABLE); return !at.some((i) => unread.has(i)) && (!bare || !unread.size || at.length > 0); };
  //   The checks the contract run prints by itself have no test file; their names are read from its text / 束ね役が自分で刷る検査は試験の file が無い。名は本文から読む
  const own = [...readFileSync(bundle, "utf-8").matchAll(/"機構",\s*(["`])(\*\*(?:\\.|(?!\1|\$\{).)*)/gu)].map((m) => m[2].replaceAll("\\", ""));
  const all = [...names, ...own], plain = all.map((n) => n.replaceAll("**", ""));
  const targets = [...new Set((json("plugins", "vicara", "tests", "mutations.json") as { expect_red: string }[]).map((m) => m.expect_red))];
  const promises = json(".vicara", "ledger", "promises.json") as Record<string, { state?: string; check?: string }>;
  const bad: string[] = [];
  const hit = (label: string, needle: string, among: string[], bare: boolean): void => {
    const n = among.filter((x) => x.includes(needle)).length;
    if (n !== 1 && known(needle, bare)) bad.push(`${label}: ${n} 本に当たる（1 本でない）: ${needle}`);
  };
  for (const t of targets) hit("mutations.json の expect_red", t, all, false);
  for (const [id, p] of Object.entries(promises)) if (!id.startsWith("_") && p.state === "active") hit(`promises.json の ${id}`, p.check ?? "", plain, true);
  for (const n of c.dupNames(names)) bad.push(`同じ名の試験が 2 本以上: ${n}`);
  const free = f.looseTests({ tests: json(".vicara", "ledger", "tests.json"), mutations: json(".vicara", "ledger", "mutations.json"), promises }, all);
  const { held, errors } = f.readBinds(json(".vicara", "ledger", "test_binds.json"), promises, all, free);
  for (const t of free) if (!held.has(t) && !BY_OS.test(t)) bad.push(`どの約束にも届かない試験（約束か test_binds.json に 1 行）: ${t}`);
  if (!unread.size) for (const e of errors) if (!BY_OS.test(e)) bad.push(`test_binds.json: ${e}`);
  return { off: bad.length, lines: [`${bad.length ? "**✗** " : ""}名と台帳の照らし: 試験の名 ${names.length} 個・的の名 ${targets.length} 種、合わない物 ${bad.length} 件（OS で名が変わる試験は、約束への届きを見ていない）`
    + (unread.size ? `（赤か走らせていない ${unread.size} 行の試験は照らしていない）` : ""), ...bad.map((b) => `    ${b}`)] };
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
      //   The red run may have stopped half way; the names are read from the run that ended / 赤の回は途中で落ちたかもしれない。名は走り切った回から読む
      d.out = again.out;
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
  //   A comparison that could not be made is not a green one / 照らせなかったことは、緑ではない
  let off = true;
  try { const n = await nameLines(ROOT, done); off = n.off > 0; for (const l of n.lines) console.log(l); }
  catch (e) { console.log(`**✗** 名と台帳の照らしはできなかった: ${e instanceof Error ? e.message : String(e)}`); }
  console.log(`\n走らせていない物: ${p.skipped.join("、")}`);
  return red.length || off ? 1 : 0;
}

if ((import.meta as { main?: boolean }).main) process.exitCode = await main(process.argv.slice(2));
