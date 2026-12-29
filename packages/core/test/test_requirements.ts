// The overview equals the ledger, the list of ways in leaves none out, and CI runs req-tools' check that code does not change without its promise /
// 要件の覧は台帳と同じ。入口の表に落ちが無い。コードだけが変わる PR を名指す req-tools の検査を、CI が走らせる
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main, overview, partProblems, type Ledger, type Parts } from "../bin/requirements.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const real = (p: string) => JSON.parse(readFileSync(join(ROOT, p), "utf-8"));
const quiet = <T>(f: () => T): T => {
  const log = console.log, err = console.error;
  console.log = console.error = () => {};
  try { return f(); } finally { console.log = log; console.error = err; }
};
const T = (s: string) => ({ en: s, ja: s });
const PARTS: Parts = { groups: { g: T("G") }, parts: { a: { group: "g", title: T("A"), req: T("does a") }, b: { group: "g", title: T("B"), req: T("does b") } } };
const FA = "packages/core/src/a.ts", FB = "packages/core/src/b.ts";
const led = (extra: Ledger["promises"] = {}): Ledger => ({
  promises: { "PRM-1": { state: "active", module: "a", text: "一（甲。乙）丙。二", spec: ["D-30"] }, "PRM-2": { state: "active", module: "b", text: "b" }, "PRM-3": { state: "retired", module: "a", text: "old" }, ...extra },
  bindings: { "PRM-1": ["TST-1", "TST-2"], "PRM-2": ["TST-3"] },
  targets: [{ file: FA, promise: "PRM-1" }, { file: "packages/core/test/x.ts", promise: "PRM-1" }, { file: FB, promise: "PRM-2" }, { file: FB }],
});

test("要件の覧: 本物の頁は、いまの台帳から作り直した物と同じで、有効な約束を持つどの部品にも要件が在る", () => {
  const l = { promises: real(".vicara/ledger/promises.json"), bindings: real(".vicara/ledger/bindings.json"), targets: real(".vicara/ledger/mutations.json") };
  assert.deepEqual(partProblems(real("docs/requirements/parts.json"), l), []);
  assert.equal(quiet(() => main(["overview"], ROOT)), 0);
});

test("要件の覧: 要件の無い部品・約束の無い部品・片方の言語だけの要件を名指す", () => {
  const bad = (p: Parts, l = led()) => partProblems(p, l).map((s) => s.split(":")[0]);
  assert.deepEqual(bad(PARTS), []);
  assert.deepEqual(bad({ ...PARTS, parts: { a: PARTS.parts.a } }), ["b"]);
  assert.deepEqual(bad({ ...PARTS, parts: { ...PARTS.parts, c: PARTS.parts.a } }), ["c"]);
  assert.deepEqual(bad({ ...PARTS, parts: { ...PARTS.parts, b: { ...PARTS.parts.b, req: { en: "x", ja: " " } } } }), ["b"]);
});

test("要件の覧: 約束が変わって頁が古くなれば rc 1、作り直せば rc 0", () => {
  const d = mkdtempSync(join(tmpdir(), "req-overview-"));
  const put = (f: string, v: unknown) => { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), JSON.stringify(v)); };
  const run = (...a: string[]) => quiet(() => main(["overview", ...a], d));
  try {
    const l = led();
    put("docs/requirements/parts.json", PARTS); put(".vicara/ledger/promises.json", l.promises);
    put(".vicara/ledger/bindings.json", l.bindings); put(".vicara/ledger/mutations.json", l.targets);
    assert.equal(run(), 1);   // no page yet / 頁がまだ無い
    assert.equal(run("--write"), 0);
    assert.equal(run(), 0);
    put(".vicara/ledger/promises.json", { ...l.promises, "PRM-2": { ...l.promises["PRM-2"], text: "changed" } });
    assert.equal(run(), 1);
    assert.equal(run("--write"), 0);
    assert.equal(run(), 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("要件の覧: 引退した約束を数えず、約束に結んでいない的の数を出す", () => {
  const ja = overview(PARTS, led(), "ja"), en = overview(PARTS, led(), "en");
  assert.match(ja, /- 約束 1・試験 2・的 2\n\n  - PRM-1: 一（甲。乙）丙\n/u);
  assert.doesNotMatch(ja + en, /PRM-3/u);
  assert.match(ja, /約束にまだ結んでいない的が 1 あります/u);
  assert.match(en, /- Files the targets break: `packages\/core\/src\/a\.ts`\n/u);
});

test("要件の追従: 設定 .vicara/follow.json は赤で止める形で、門・配線・台本・workflow・packages/core・vicara/oss・vicara/send を全部見る（試験と、取り込んだ maynae のコードは見ない）", () => {
  const c = real(".vicara/follow.json") as { mode: string; units: { code: string; name: string; needs: unknown }[] };
  assert.equal(c.mode, "fail");
  assert.deepEqual([c.units[0].name, c.units[0].needs], ["$0", { promise: { by: "targets", part: "module" } }]);
  const code = new RegExp(c.units[0].code, "u");
  for (const f of [FA, "packages/core/bin/a.ts", "plugins/vicara/hooks/hooks.json", "plugins/vicara/hooks/registry.json", "plugins/vicara/hooks/a.mts", "plugins/vicara/scripts/a.mts",
    "plugins/vicara/evals/a.mts", "plugins/vicara/behavior/a.mts", "plugins/vicara/scripts/a.mts", "vicara/oss/a.mts", "vicara/send/a.sh", ".github/workflows/a.yml"]) assert.match(f, code);
  for (const f of ["README.md", "packages/core/test/x.ts", "plugins/vicara/tests/a.ts", "plugins/vicara/vendor/maynae/hooks/a.mts"]) assert.doesNotMatch(f, code);
});

test("要件の追従: 設定 .vicara/follow.json は、約束の文が変わったのに、的で結ばれた file が変わらない PR も赤にする", () => {
  assert.equal((real(".vicara/follow.json") as { textNeedsCode?: unknown }).textNeedsCode, true);
});

//   Few of a skill's words can be broken so that a test turns red; the scenes in behavior/ name the promises instead /
//   本文の言葉は、壊しても試験が赤くなる物がほとんど無く、的では結べない。約束の番号は behavior/ の場面が持つ
test("要件の追従: スキルと係の本文は、vicara 自身の物も取り込んだ maynae の物も、behavior の同じ名の file に番号の書いてある約束で見る。その file はどの本文にも在り、有効な約束を持つ", () => {
  const c = real(".vicara/follow.json") as { units: { code: string; name: string; ifFile?: string; needs: unknown }[] };
  assert.equal(c.units.length, 2);
  const { code, name, ifFile, needs } = c.units[1];
  const scenes = "plugins/vicara/behavior/$1$2.mts";
  assert.deepEqual([name, ifFile, needs], ["$0", scenes, { promise: { by: "named", in: scenes } }]);
  const p = real(".vicara/ledger/promises.json") as Record<string, { state?: string }>;
  const dirs = ["plugins/vicara", "plugins/vicara/vendor/maynae"];
  const files = dirs.flatMap((d) => [
    ...readdirSync(join(ROOT, d, "skills"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `${d}/skills/${e.name}/SKILL.md`),
    ...readdirSync(join(ROOT, d, "agents")).filter((n) => n.endsWith(".md")).map((n) => `${d}/agents/${n}`),
  ]);
  for (const d of dirs) for (const k of ["skills", "agents"]) assert.ok(files.some((f) => f.startsWith(`${d}/${k}/`)), `${d}/${k}`);
  for (const f of files) {
    const m = new RegExp(code, "u").exec(f);
    assert.ok(m, f);
    const ids = readFileSync(join(ROOT, scenes.replace("$1", m[1] ?? "").replace("$2", m[2] ?? "")), "utf-8").match(/PRM-\d+/gu) ?? [];
    assert.ok(ids.some((id) => p[id]?.state === "active"), f);
  }
});

test("要件の追従: GitHub の CI が PR のたびに、版を決めた req-tools の drift.ts --pr を走らせる", () => {
  const yml = readFileSync(join(ROOT, ".github/workflows/check-skills.yml"), "utf-8");
  const step = /- name: 要件がコードに付いてきているか\n([\s\S]*?)\n\n/u.exec(yml)?.[1] ?? "";
  assert.match(step, /^\s+if: github\.event_name == 'pull_request' && matrix\.part == 'rest'\n/u);
  assert.match(step, /\n\s+node "\$RUNNER_TEMP\/req-tools\/drift\.ts" --pr "origin\/\$\{GITHUB_BASE_REF\}" --root \.\n/u);
  assert.match(step, /\n\s+REQ_TOOLS: [0-9a-f]{40}$/u);
});

test("要件の表: GitHub の CI が PR のたびに、穴が上限を超えたか、在処が無いか、行番号が目印とずれた変更を赤にする（req-tools の links.ts と places.ts を、版を決めて走らせる）", () => {
  const yml = readFileSync(join(ROOT, ".github/workflows/check-skills.yml"), "utf-8");
  const step = (yml.split("- name: 要件の表が保たれているか\n")[1] ?? "").replace(/^ *#.*\n?/gmu, "").split(/\n {6}- /u)[0]!;
  //   The condition and three lines under `run: |`, nothing else: no `|| true` / 条件と、`run: |` の下の 3 行だけ。`|| true` も無い
  assert.deepEqual(step.trim().split(/\n\s*/u), ["if: github.event_name == 'pull_request' && matrix.part == 'rest'", "run: |",
    ...["links.ts\" --holes", "links.ts\" --places", "places.ts\" --check"]
      .map((c) => `node "$RUNNER_TEMP/req-tools/${c} --config docs/requirements/data/links.json --root .`)]);
  assert.ok(yml.indexOf("- name: 要件がコードに付いてきているか\n") < yml.indexOf("- name: 要件の表が保たれているか\n"));
});

//   Lower it when targets get a promise; never raise it / 的を約束に結んだら下げる。上げない
const LOOSE_TARGETS = 0;
test("的の約束: 約束に結んでいない的は、決めた数から増えない（減ったら、この数も下げる）", () => {
  const loose = (real(".vicara/ledger/mutations.json") as { promise?: string }[]).filter((t) => !t.promise);
  assert.equal(loose.length, LOOSE_TARGETS, "増えたなら新しい的に promise を書く。減ったなら LOOSE_TARGETS を下げる");
});

//   run_contract.mts takes the marks out of the names that ran, not out of the check; only the whole run (GitHub CI) saw the difference /
//   束ね役は走った名からだけ印を外す。違いが見えるのは丸ごとの走行（GitHub の CI）だけなので、短い試験でも見る
test("約束の check に太字の印を書かない（束ね役は、走った試験の名から印を外して照らす）", () => {
  const p = real(".vicara/ledger/promises.json") as Record<string, { state?: string; check?: string }>;
  assert.deepEqual(Object.entries(p).filter(([k, v]) => !k.startsWith("_") && v.state === "active" && v.check?.includes("**")).map(([k]) => k), []);
});

//   The ways in (docs/requirements/data) / 入口の表
type Mark = { file: string; find: string };
type Way = { name: string; at_mark: Mark[] };
const DATA = "docs/requirements/data/";
const rowsOf = () => (real(DATA + "rows.json") as { ROWS: { id: string; children: Way[] }[] }).ROWS;
const outsideOf = () => (real(DATA + "rows.json") as { outside: { entry: string; why: string; at_mark: Mark[] }[] }).outside;

test("入口の表: 目録の入口はどれも、行か理由つきの outside にちょうど 1 回在り、頁の一覧は行と同じ", () => {
  const r = spawnSync("bash", [join(ROOT, "docs/requirements/inventory.sh")], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  let head = "";
  const listed = r.stdout.split("\n").flatMap((l) => {
    if (l.startsWith("## ")) head = l;
    if (!l.startsWith("- ")) return [];
    const file = l.slice(2).split(" ")[0]!;
    if (head.includes("workflow")) return l.split("/ job: ")[1]!.trim().split(" ").map((j) => `job ${file.split("/").at(-1)}#${j}`);
    if (head.includes("作法と体")) return [file.includes("/skills/") ? `skill ${file.split("/").at(-2)}` : `agent ${file.split("/").at(-1)!.replace(".md", "")}`];
    return [`${head.includes("（門）") ? "hook" : head.includes("台本") ? "sh" : "cli"} ${file}`];
  });
  for (const k of ["cli", "sh", "job", "hook", "skill", "agent"]) assert.ok(listed.some((e) => e.startsWith(k + " ")), k);
  const rows = rowsOf().flatMap((x) => x.children.map((c) => c.name));
  assert.deepEqual([...rows, ...outsideOf().map((o) => o.entry)].sort(), listed.sort());
  assert.deepEqual(outsideOf().filter((o) => !o.why.trim()).map((o) => o.entry), []);
  for (const page of ["routes.md", "routes_ja.md"]) {
    const text = readFileSync(join(ROOT, "docs/requirements", page), "utf-8");
    assert.deepEqual([...text.matchAll(/^\| `([^`]+)` \|$/gmu)].map((m) => m[1]), rows, page);
  }
});

test("入口の表: 要件詳細は parts.json の部品ごとにちょうど 1 件で、from は在る行だけを指し、部品の無い入口は決めた数から増えない", () => {
  const rd = (real(DATA + "details.json") as { RD: { id: string; part: string; from: string[] }[] }).RD;
  assert.deepEqual(rd.map((d) => d.part).sort(), Object.keys((real("docs/requirements/parts.json") as Parts).parts).sort());
  assert.equal(new Set(rd.map((d) => d.id)).size, rd.length);
  const ids = rowsOf().map((r) => r.id), from = new Set(rd.flatMap((d) => d.from));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...from].filter((i) => !ids.includes(i)), []);
  const { unlinked } = real(DATA + "rows.json") as { unlinked: number };
  assert.equal(ids.filter((i) => !from.has(i)).length, unlinked, "減ったなら rows.json の unlinked と links.json の holesMax を下げる。増えたなら部品に結ぶ");
});

//   A big part's detail is split into groups; the longest head that fits a promise's check decides its group /
//   大きい部品の要件詳細は組に分ける。約束の組は、check にいちばん長く合う頭で決まる
type Group = { id: string; en: string; ja: string; tests: string[]; from: string[] };
test("入口の表: 組に分けた要件詳細では、部品の約束がどれも 1 つの組に入り、的が壊す入口はその組に在り、空の組が無く、組の入口を合わせると要件詳細の入口と同じ", () => {
  const rd = (real(DATA + "details.json") as { RD: { part: string; from: string[]; split?: Group[] }[] }).RD.filter((d) => d.split);
  assert.deepEqual(rd.map((d) => d.part).sort(), ["behavior", "publish-guard"]);
  const cards = Object.entries(real(".vicara/ledger/promises.json") as Record<string, { state?: string; module?: string; check?: string }>);
  const targets = real(".vicara/ledger/mutations.json") as { promise?: string; file: string }[];
  //   the file of a way in -> its row / 入口の file → 行
  const wayOf = new Map(rowsOf().flatMap((r) => r.children.flatMap((c) => c.at_mark.map((m) => [m.file, r.id] as const))));
  for (const d of rd) {
    const groups = d.split!, heads = groups.flatMap((g) => g.tests);
    assert.equal(new Set(groups.map((g) => g.id)).size, groups.length, d.part);
    assert.equal(new Set(heads).size, heads.length, d.part);
    assert.ok(groups.every((g) => g.en.trim() && g.ja.trim() && g.tests.length), d.part);
    const used = new Set<string>(), left: string[] = [], off: string[] = [];
    for (const [id, c] of cards) {
      if (c.state !== "active" || c.module !== d.part) continue;
      const fit = heads.filter((h) => (c.check ?? "").startsWith(h)).sort((a, b) => b.length - a.length)[0];
      if (!fit) { left.push(c.check ?? ""); continue; }
      used.add(fit);
      const group = groups.find((g) => g.tests.includes(fit))!;
      for (const t of targets) {
        const way = t.promise === id ? wayOf.get(t.file) : undefined;
        if (way && d.from.includes(way) && !group.from.includes(way)) off.push(`${id} (${group.id}): ${way}`);
      }
    }
    assert.deepEqual(left, [], `${d.part}: どの組にも入らない約束。details.json の組の tests に、試験の名の頭を足す`);
    assert.deepEqual([...new Set(off)], [], `${d.part}: 的が壊す入口が、約束の組に無い`);
    assert.deepEqual(heads.filter((h) => !used.has(h)), [], `${d.part}: 約束が 1 つも入らない頭`);
    assert.deepEqual([...new Set(groups.flatMap((g) => g.from))].sort(), [...d.from].sort(), d.part);
  }
});

test("入口の表: 在処の目印の字は、名指す file にちょうど 1 回在る", () => {
  const bad: string[] = [];
  const ways = [...rowsOf().flatMap((r) => r.children), ...outsideOf().map((o) => ({ name: o.entry, at_mark: o.at_mark }))];
  for (const w of ways) {
    if (!w.at_mark.length) bad.push(w.name);
    for (const m of w.at_mark) if (!m.find || readFileSync(join(ROOT, m.file), "utf-8").split(m.find).length !== 2) bad.push(`${w.name}: ${m.find}`);
  }
  assert.deepEqual(bad, []);
});

//   The other lists / ほかの覧
type Item = { id: string; name?: string; ops?: string[]; writers?: string[]; readers?: string[]; at_mark?: Mark[]; system?: string };
const listsOf = (): { ST: Item[]; XS: Item[]; XO: Item[]; DMR: Item[]; steps: Item[]; outsideEnv: { name: string; why: string }[] } => {
  const st = real(DATA + "settings.json"), ex = real(DATA + "external.json"), dm = real(DATA + "dmodel.json"), tj = real(DATA + "steps.json");
  return { ST: st.ST, outsideEnv: st.outsideEnv, XS: ex.XS, XO: ex.XO, DMR: dm.DMR, steps: (tj as { steps: Item[] }[]).flatMap((t) => t.steps) };
};

test("要件の表: コードが直に読む環境変数はどれも、設定の表か理由つきの outsideEnv にちょうど 1 回在り、読まれない名は無い", () => {
  const r = spawnSync("git", ["-C", ROOT, "ls-files", "*.ts", "*.mts"], { encoding: "utf-8" });
  assert.equal(r.status, 0, r.stderr);
  const files = r.stdout.trim().split("\n").filter((f) => !/vendor\/|(^|\/)tests?\//u.test(f));
  assert.ok(files.length > 50, String(files.length));
  const read = new Set(files.flatMap((f) => [...readFileSync(join(ROOT, f), "utf-8").matchAll(/\benv(?:\.|\["|\(")([A-Z][A-Z0-9_]+)\b/gu)].map((m) => m[1]!)));
  const { ST, outsideEnv } = listsOf();
  const listed = [...ST.filter((s) => s.name!.startsWith("env:")).map((s) => s.name!.slice(4)), ...outsideEnv.map((o) => o.name)];
  assert.deepEqual(listed.sort(), [...read].sort());
  assert.deepEqual(outsideEnv.filter((o) => !o.why.trim()), []);
});

test("要件の表: 設定・外部・データ・手順の行は番号が重ならず、在る入口だけを指し、目印の字は file にちょうど 1 回在り、穴の合計は links.json の holesMax と同じ", () => {
  const l = listsOf(), items = [...l.ST, ...l.XS, ...l.XO, ...l.DMR, ...l.steps], ids = items.map((i) => i.id), ways = rowsOf().map((r) => r.id);
  const of = (i: Item) => [...(i.ops ?? []), ...(i.writers ?? []), ...(i.readers ?? [])];
  assert.deepEqual(ids.filter((x, n) => ids.indexOf(x) !== n), []);
  assert.deepEqual(items.flatMap((i) => of(i).filter((w) => !ways.includes(w)).map((w) => `${i.id}: ${w}`)), []);
  assert.deepEqual(l.XO.filter((x) => !l.XS.some((s) => s.id === x.system)).map((x) => x.id), []);
  const bad: string[] = [];
  for (const i of [...l.ST, ...l.XO, ...l.DMR]) {
    if (!i.at_mark?.length) bad.push(i.id);
    for (const m of i.at_mark ?? []) if (!m.find || readFileSync(join(ROOT, m.file), "utf-8").split(m.find).length !== 2) bad.push(`${i.id}: ${m.find}`);
  }
  assert.deepEqual(bad, []);
  const from = new Set((real(DATA + "details.json") as { RD: { from: string[] }[] }).RD.flatMap((d) => d.from));
  const settled = (real(DATA + "no_detail.json") as { ND: { id: string; ja: string }[] }).ND;
  assert.deepEqual(settled.filter((n) => !n.ja.trim() || !(ids.includes(n.id) || (ways.includes(n.id) && !from.has(n.id)))), []);
  const holes = items.filter((i) => !of(i).some((w) => from.has(w)) && !from.has(i.id) && !settled.some((n) => n.id === i.id)).length;
  //   links.ts counts a way in without a part twice, as a row and as a route, unless a reason is written /
  //   links.ts は、部品の無い入口を、行と経路で 2 回数える。理由を書いた入口は数えない
  const open = ways.filter((w) => !from.has(w) && !settled.some((n) => n.id === w)).length;
  assert.equal(holes + open * 2, (real(DATA + "links.json") as { holesMax: number }).holesMax, "減ったなら holesMax を下げる。増えたなら要件に結ぶか、理由を no_detail.json に書く");
});
