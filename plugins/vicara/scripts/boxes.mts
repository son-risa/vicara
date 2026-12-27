#!/usr/bin/env node
// The roster of boxes (data/boxes.json) held against the places the boxes really live in.
// 箱の名簿（data/boxes.json）を、箱が本当に在る所と突き合わせる。
//   A box is something that changes what the AI does while it works, with no person's hand: a manner (skill), a gate (hook), a body
//   (agent), a policy. One gate script is one box **per event** it runs on.
//   箱は、走っている間に人の手なしで AI の動きを変える仕掛け: 作法・門・体・方針。門は、台本 1 本 × 効く時点で 1 箱。
//
//   node plugins/vicara/scripts/boxes.mts check    say what the roster misses or misstates; exit code 1 when there is any
//                                                  名簿のもれと書き誤りを出す。1 つでもあれば終了値 1
//                                                  (and what the list of CI rules, data/ci_rules.json, misses)
//                                                  （CI の決まりの一覧 data/ci_rules.json のもれも出す）
//   node plugins/vicara/scripts/boxes.mts count    rows of each kind, and how many cells still say まだ
//                                                  種類ごとの行数と、「まだ」と書いた欄の数
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type Box = { kind: string; repo: string; where: string; point: string; how: string; families: string[];
  pattern: string[]; target: string; runs: string; line: string; state: string };
export type Place = Pick<Box, "kind" | "repo" | "where" | "point">;

export const KINDS = ["作法", "門", "体", "方針"];
export const HOWS = ["止める", "書き直す", "知らせる", "読ませる", "数えるだけ"];
export const STATES = ["有効", "試し", "引退"];
/** A cell nobody has settled begins with this word / まだ決まっていない欄は、この語で始める */
export const YET = "まだ";
const OPEN_CELLS = ["target", "runs", "line"] as const;

const VENDOR = "vendor/maynae";
//   The copies taken in from maynae are counted once, under the path they have in maynae /
//   maynae から取り込んだ写しは 1 回だけ、maynae の中の道で数える
const UPSTREAM = { skills: "packages/manners/skills", agents: "packages/bodies/agents", hooks: "packages/core/hooks" };

const readJson = (path: string): any => JSON.parse(readFileSync(path, "utf-8"));
const list = (dir: string): string[] => existsSync(dir) ? readdirSync(dir).sort() : [];
const skillsIn = (dir: string): string[] => list(dir).filter((n) => existsSync(join(dir, n, "SKILL.md")));
const agentsIn = (dir: string): string[] => list(dir).filter((n) => n.endsWith(".md"));

/** The first word of `point` is what the box is matched by: a hook event, or how it is reached /
 *  突き合わせに使うのは `point` の最初の語（門は hook の時点、ほかは呼ばれ方） */
export const eventOf = (point: string): string => point.split("（")[0];
export const keyOf = (p: Place): string => [p.kind, p.repo, p.where, eventOf(p.point)].join(" ");

/** Every box in the repository, read from where it lives. A missing source throws: no source is not "no boxes" /
 *  repo に在る箱の全部を、在る所から読む。元が無ければ落ちる（元が無いのは「箱が無い」ではない） */
export function found(root: string): Place[] {
  const out: Place[] = [];
  const add = (kind: string, repo: string, where: string, point: string): void => { out.push({ kind, repo, where, point }); };
  const plugins = list(join(root, "plugins"));
  if (!plugins.length) throw new Error(`no plugins/ in ${root} / plugins/ が無い`);
  for (const plugin of plugins) {
    const base = join(root, "plugins", plugin);
    const theirs = join(base, VENDOR);
    for (const n of skillsIn(join(base, "skills"))) add("作法", "vicara", `plugins/${plugin}/skills/${n}/SKILL.md`, "仕事の前");
    for (const n of skillsIn(join(theirs, "skills"))) add("作法", "maynae", `${UPSTREAM.skills}/${n}/SKILL.md`, "仕事の前");
    //   A body that has the same name in both places is maynae's: agents/ holds a copy, because Claude Code reads only that folder /
    //   両方に同じ名前で在る体は maynae の物。Claude Code が agents/ しか読まないので、写しを置いている
    const upstream = new Set(agentsIn(join(theirs, "agents")));
    for (const n of upstream) add("体", "maynae", `${UPSTREAM.agents}/${n}`, "起動のとき");
    for (const n of agentsIn(join(base, "agents"))) if (!upstream.has(n)) add("体", "vicara", `plugins/${plugin}/agents/${n}`, "起動のとき");
    if (!existsSync(join(base, "hooks"))) continue;
    const registry = readJson(join(base, "hooks", "registry.json")) as Record<string, { script: string }[]>;
    for (const [event, rows] of Object.entries(registry)) for (const { script } of rows) {
      if (script.includes(VENDOR)) add("門", "maynae", `${UPSTREAM.hooks}/${basename(script)}`, event);
      else add("門", "vicara", `plugins/${plugin}/hooks/${script}`, event);
    }
    //   A gate wired straight into hooks.json, past the one entry, is a box too / 入口を通らず hooks.json に直につないだ門も箱
    const wired = readJson(join(base, "hooks", "hooks.json")).hooks as Record<string, { hooks: { command?: string }[] }[]>;
    for (const [event, groups] of Object.entries(wired)) for (const h of groups.flatMap((g) => g.hooks)) {
      const command = h.command ?? JSON.stringify(h);
      if (!command.includes("/hooks/dispatch.mts")) add("門", "vicara", command, event);
    }
  }
  for (const p of readJson(join(root, ".vicara", "policies.json")).policies as { id: string }[]) add("方針", "vicara", `.vicara/policies.json#${p.id}`, "選ぶ前");
  return [...new Map(out.map((p) => [keyOf(p), p])).values()];
}

/** `missing`: in the repository, with no row in force. `gone`: a row in force whose box is not in the repository. A retired row
 *  answers for nothing, so a retired box that is still wired is missing.
 *  `missing` は repo に在るのに、生きている行が無い箱。`gone` は生きている行なのに、repo に箱が無い物。引退の行は何の代わりにもならない
 *  ので、引退と書いたのにまだつながっている箱は `missing` に出る */
export function compare(places: Place[], rows: Record<string, Box>): { missing: string[]; gone: string[]; twice: string[] } {
  const live = Object.entries(rows).filter(([, b]) => b.state !== "引退");
  const have = new Set(places.map(keyOf)), named = new Set(live.map(([, b]) => keyOf(b)));
  const seen = new Set<string>(), twice: string[] = [];
  for (const [id, b] of live) { if (seen.has(keyOf(b))) twice.push(`${id} ${keyOf(b)}`); seen.add(keyOf(b)); }
  return { missing: [...have].filter((k) => !named.has(k)), gone: live.filter(([, b]) => !have.has(keyOf(b))).map(([id, b]) => `${id} ${keyOf(b)}`), twice };
}

/** Rows that use a word or a number nobody defined / 決めていない語か、表に無い番号を使っている行 */
export function misstated(rows: Record<string, Box>, families: string[], patterns: string[]): string[] {
  const out: string[] = [];
  for (const [id, b] of Object.entries(rows)) {
    if (!KINDS.includes(b.kind)) out.push(`${id} kind: ${b.kind}`);
    if (!HOWS.includes(b.how.split("（")[0])) out.push(`${id} how: ${b.how}`);
    if (!STATES.includes(b.state)) out.push(`${id} state: ${b.state}`);
    for (const f of b.families) if (f !== "無し" && !families.includes(f)) out.push(`${id} families: ${f}`);
    for (const p of b.pattern) if (p !== "無し" && !patterns.includes(p)) out.push(`${id} pattern: ${p}`);
    if ((b.families.includes("無し") && b.families.length > 1) || (b.pattern.includes("無し") && b.pattern.length > 1)) out.push(`${id}: 無し beside a number / 無し と番号が並んでいる`);
  }
  return out;
}

/** The ledger of targets of vicara's gates / vicara の門の的の台帳 */
const AIMS = "plugins/vicara/tests/mutations.json";
/** Rows of this repository that name a target where there is none: a gate with no row in the target ledger, a manner or body whose
 *  scene file is missing or cuts no line. maynae's gates are left out: their ledger is in maynae.
 *  的が在ると書いたのに無い行: 的の台帳に 1 本も無い門と、場面の file が無いか、行を 1 つも抜かない作法・体。maynae の門は見ない
 *  （的の台帳が maynae に在る） */
export function withoutTarget(rows: Record<string, Box>, root: string): string[] {
  const aimed = new Set((readJson(join(root, AIMS)) as { file: string }[]).map((m) => m.file));
  return Object.entries(rows).filter(([, b]) => {
    if (b.state === "引退" || b.target.startsWith(YET)) return false;
    if (b.kind === "門") return b.repo === "vicara" && !(b.target.split("（")[0] === AIMS && aimed.has(b.where.replace("plugins/vicara/", "")));
    const scenes = join(root, b.target.split("（")[0]);
    return !existsSync(scenes) || !/\bcut: \[/.test(readFileSync(scenes, "utf-8"));
  }).map(([id, b]) => `${id} ${b.target}`);
}

export type CiRule = { where: string; red: string; target: string; promise: string; runs: string; line: string; state: string };
const CI_LIST = "ci_rules.json";
const WORKFLOWS = ".github/workflows";
/** Every named step of the repository's workflows, as `<file>#<name>`. A step with no name (checkout, setup) is not a rule /
 *  repo の workflow の、名前の付いた段の全部（`<file>#<名>`）。名前の無い段（checkout・setup）は決まりではない */
export function ciSteps(root: string): string[] {
  return list(join(root, WORKFLOWS)).filter((f) => /\.ya?ml$/.test(f)).flatMap((f) =>
    [...readFileSync(join(root, WORKFLOWS, f), "utf-8").matchAll(/^ +- name: *(.+?) *$/gm)].map((m) => `${WORKFLOWS}/${f}#${m[1]}`));
}
/** What the list of CI rules misses or misstates: a step with no row, a row with no step, a row whose target is not in the ledger /
 *  CI の決まりの一覧のもれと書き誤り: 行の無い段・段の無い行・的の台帳に無い的を書いた行 */
export function ciWrong(root: string, rows: Record<string, CiRule>): string[] {
  const steps = ciSteps(root), live = Object.entries(rows).filter(([, r]) => r.state !== "引退");
  const named = live.map(([, r]) => r.where);
  const aims = existsSync(join(root, AIMS)) ? readJson(join(root, AIMS)) as { file: string; promise?: string }[] : [];
  return [
    ...steps.filter((s) => !named.includes(s)).map((s) => `no CI row / CI の一覧に行が無い: ${s}`),
    ...live.filter(([, r]) => !steps.includes(r.where)).map(([id, r]) => `no such CI step / CI の段がもう無い: ${id} ${r.where}`),
    ...named.filter((w, i) => named.indexOf(w) !== i).map((w) => `two CI rows / CI の行が 2 つ在る: ${w}`),
    ...live.filter(([, r]) => !r.target.startsWith(YET) && !(r.target === AIMS && aims.some((m) => m.promise === r.promise
      && m.file.endsWith(r.where.split("#")[0])))).map(([id, r]) => `no CI target there / 書いた的が台帳に無い: ${id} ${r.promise}`),
  ];
}

/** Rows in force of each kind, and the cells among them that begin with まだ / 種類ごとの生きている行の数と、「まだ」で始まる欄の数 */
export function count(rows: Record<string, Box>): Record<string, Record<string, number>> {
  return Object.fromEntries(KINDS.map((kind) => {
    const of = Object.values(rows).filter((b) => b.kind === kind && b.state !== "引退");
    return [kind, { rows: of.length, ...Object.fromEntries(OPEN_CELLS.map((c) => [c, of.filter((b) => b[c].startsWith(YET)).length])) }];
  }));
}

const isEntry = !!process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isEntry) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const data = (name: string): Record<string, any> =>
    Object.fromEntries(Object.entries(readJson(join(root, "plugins/vicara/data", name))).filter(([k]) => !k.startsWith("_")));
  const rows = data("boxes.json") as Record<string, Box>;
  const command = process.argv[2];
  if (command === "count") {
    for (const [kind, n] of Object.entries(count(rows))) console.log(`${kind} ${n.rows} 行 / rows — まだ: 的 target ${n.target}・回数 runs ${n.runs}・合格の線 line ${n.line}`);
  } else if (command === "check") {
    const places = found(root);
    const { missing, gone, twice } = compare(places, rows);
    const wrong = misstated(rows, Object.keys(data("families.json")), Object.keys(data("patterns.json")));
    for (const k of missing) console.log(`no row / 名簿に行が無い: ${k}`);
    for (const k of gone) console.log(`no such box / 箱がもう無い: ${k}`);
    for (const k of twice) console.log(`two rows / 行が 2 つ在る: ${k}`);
    const bare = withoutTarget(rows, root);
    for (const k of bare) console.log(`no target there / 書いた所に的が無い: ${k}`);
    for (const k of wrong) console.log(`undefined word or number / 決めていない語か番号: ${k}`);
    const ci = existsSync(join(root, "plugins/vicara/data", CI_LIST)) ? data(CI_LIST) as Record<string, CiRule> : {};
    const ciBad = ciWrong(root, ci);
    for (const k of ciBad) console.log(k);
    console.log(`${places.length} boxes found, ${Object.keys(rows).length} rows / 在る箱 ${places.length}・名簿の行 ${Object.keys(rows).length}`);
    process.exitCode = missing.length + gone.length + twice.length + wrong.length + bare.length + ciBad.length ? 1 : 0;
  } else {
    console.error("usage / 使い方: node plugins/vicara/scripts/boxes.mts check|count");
    process.exitCode = 2;
  }
}
