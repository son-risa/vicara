// Make a new skill and check it on the spot (P4, 2026-11-14: rewritten from new_skill.py; it now runs check_skill.mts).
// 新しいスキルを作り、その場で検査する。（P4、2026-11-14: new_skill.py を書き直した。検査は check_skill.mts を走らせる）
//
// なぜ検査まで一緒にやるのか:
//   雛形を置くだけだと、規約違反はしばらく経ってから見つかる。
//   作った直後なら直すのが一番安い。docs/00 の規約と、それを見る
//   check_skill.mts が同じスキルにあるので、1手で繋げられる。
//
// 使い方:
//   node new_skill.mts <出力先> --name <name> --description "<いつ使うか>"
//   node new_skill.mts <出力先> --name <name> --description "..." --runtime
//
// 発見者: 利用者 —— 2026-08-13T10:44「authoring は skill-ops に含めたいと思うのですがどうですか？」→ **14分後**
//
//   2026-11-14: new_skill.py still ran check_skill.py after #294 removed it, so the check right after making a skill did not run.
//   2026-11-14: #294 で check_skill.py を消した後も new_skill.py はそれを呼んでいて、作った直後の検査が走っていなかった。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TPL = join(HERE, "..", "templates", "skill", "SKILL.md.tpl");
const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/;

//   実行コードを持つスキル用。要求は下限だけを書く (docs/00 / docs/05)
const RUNTIME_TPL = `{
  "_comment": [
    "このスキルが動くために実行環境へ要求するもの。",
    "スキルにはバイナリを置けないので、依存は環境が供給する。",
    "バージョンは下限のみ。上を固定すると環境更新のたびに動かなくなる。",
    "検証は preflight で行い、実行前に必ず通すこと。"
  ],
  "node": ">=22",
  "modules": {},
  "env": {},
  "revision_file": null
}
`;

//   Wrapped as argparse wraps it at 80 columns / argparse が 80 桁で折る形
const USAGE = "usage: new_skill.mts [-h] --name NAME --description DESCRIPTION [--runtime]\n                     dest";
const HELP = `${USAGE}

positional arguments:
  dest                  作成先ディレクトリ

options:
  -h, --help            show this help message and exit
  --name NAME
  --description DESCRIPTION
                        どういう状況で使うかが分かる1〜2文
  --runtime             実行コードを持つスキル。runtime.json の雛形も置く
`;

type Args = { dest: string; name: string; description: string; runtime: boolean };
/** The argparse of the Python one, as far as it is used: errors go to stderr with rc 2 / Python 版の argparse の使う範囲。誤りは stderr・rc 2 */
function parse(argv: string[]): Args | number {
  const a: Partial<Args> = { runtime: false };
  const err = (m: string): number => { process.stderr.write(`${USAGE}\nnew_skill.mts: error: ${m}\n`); return 2; };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === "-h" || x === "--help") { process.stdout.write(HELP); return 0; }
    if (x === "--runtime") { a.runtime = true; continue; }
    const eq = x.match(/^(--name|--description)=(.*)$/s);
    if (eq) { a[eq[1] === "--name" ? "name" : "description"] = eq[2]; continue; }
    if (x === "--name" || x === "--description") {
      const v = argv[i + 1];
      if (v === undefined || (v.startsWith("-") && v.length > 1)) return err(`argument ${x}: expected one argument`);
      a[x === "--name" ? "name" : "description"] = v; i++; continue;
    }
    if (x.startsWith("-") && x.length > 1) return err(`unrecognized arguments: ${x}`);
    if (a.dest !== undefined) return err(`unrecognized arguments: ${x}`);
    a.dest = x;
  }
  const miss = [a.dest === undefined && "dest", a.name === undefined && "--name", a.description === undefined && "--description"].filter(Boolean);
  if (miss.length) return err(`the following arguments are required: ${miss.join(", ")}`);
  return a as Args;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const a = parse(argv);
  if (typeof a === "number") return a;

  //   名前は実行系をまたいで安全な最小公倍数に限る (docs/00)
  if (!SAFE_NAME.test(a.name)) {
    console.error(`name は英小文字・数字・ハイフンのみ: ${a.name}`);
    return 1;
  }
  if (existsSync(a.dest)) {
    console.error(`既に存在する: ${a.dest}`);
    return 1;
  }

  let tpl: string;
  try {
    tpl = readFileSync(TPL, "utf-8");
  } catch (e) {
    console.error(`雛形が読めない: ${TPL} (${(e as Error).message})`);
    return 1;
  }

  //   雛形の frontmatter を差し替える。本文の見出しも名前に合わせる
  let body = tpl.replace(/^name:.*$/m, () => `name: ${a.name}`);
  body = body.replace(/^description:.*$/m, () => `description: ${a.description}`);
  body = body.replace("# skill-template", () => `# ${a.name}`);

  mkdirSync(join(a.dest, "docs"), { recursive: true });
  writeFileSync(join(a.dest, "SKILL.md"), body, "utf-8");
  if (a.runtime) writeFileSync(join(a.dest, "runtime.json"), RUNTIME_TPL, "utf-8");
  console.log(`作成: ${a.dest}`);

  //   作った直後に検査する。ここで落ちるのが一番安い
  console.log("\n検査:");
  const r = spawnSync(process.execPath, [join(HERE, "check_skill.mts"), a.dest], { stdio: "inherit" });
  const rc = r.status ?? 1;
  if (rc) console.log("\n雛形のままだと未記入の項目が残る。埋めてから再検査すること");
  return rc;
}

//   Compare real paths: a link in the way (/var → /private/var) must not keep main from running / 実の道で比べる（途中の link で main が走らないことが無いように）
const isEntry = (): boolean => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (process.argv[1] && isEntry()) process.exitCode = main();
