#!/usr/bin/env node
// bindings.json: which promise tests (約束試験) state each promise (owner's decision, 2026-12-14) /
// bindings.json: 約束ごとに、それを言い表す約束試験を並べる（オーナーの決め、2026-12-14）。
//
// The ledger keeps three maps and never says the same thing twice /
// 台帳は 3 つの地図を持ち、同じことを二度書かない:
//   promises.json  : the promise cards (human fields only) / 約束カード（人の欄だけ）
//   bindings.json  : promise → its promise tests (TST ids) / 約束 → 約束試験
//   mutations.json : target → the promise it breaks (`promise`) and the test that must go red (`expect_red`) / 的 → 約束と赤になる試験
// A test in tests.json that no promise binds is an operation test (稼働試験) that states no promise /
// tests.json にあって、どの約束にも結ばれていない試験は、約束と結ばない稼働試験。
//
// check (exit 1 on any error) / 検査（誤りがあれば rc 1）:
//   - every target's expect_red is in its promise's bindings / 的の expect_red は、その約束の結びに入っている
//   - every bound test exists in tests.json / 結んだ試験は tests.json に在る
//   - every bound promise exists and is not retired or rejected / 結んだ約束は在り、引退・却下でない
// report (never an error) / 報告（誤りにしない）: active promises without bindings, targets without a promise, unbound tests.
//
// usage: bindings.ts derive|check [--ledger <dir>]   (default <cwd>/.vicara/ledger)
//   derive: write bindings.json from the targets (promise → the union of their expect_red). Keeps bindings that are already there /
//   derive: 的から bindings.json を書く（約束 → 的の expect_red の和）。すでに在る結びは残す。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type Bindings = Record<string, string[]>;
type Mutation = { key: string; promise?: string | null; expect_red?: string[] };
type Card = { state?: string };

const DEAD = new Set(["retired", "rejected"]);
const ids = (o: Record<string, unknown>, prefix: string): string[] => Object.keys(o).filter((k) => k.startsWith(prefix));

export function derive(muts: Mutation[], old: Bindings = {}): Bindings {
  const out = new Map<string, Set<string>>();
  const notes: Bindings = {};   // keys starting with "_" are a person's notes: kept as they are / 「_」で始まる鍵は人の書き添え。そのまま残す
  for (const [p, ts] of Object.entries(old)) if (p.startsWith("_")) notes[p] = ts; else out.set(p, new Set(ts));
  for (const m of muts) {
    if (!m.promise) continue;
    const s = out.get(m.promise) ?? new Set<string>();
    for (const t of m.expect_red ?? []) s.add(t);
    out.set(m.promise, s);
  }
  const num = (k: string): number => Number(k.replace(/\D+/gu, "")) || 0;
  const res: Bindings = { ...notes };
  for (const p of [...out.keys()].sort((a, b) => num(a) - num(b) || a.localeCompare(b)))
    res[p] = [...out.get(p)!].sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  return res;
}

export type Report = { errors: string[]; unboundPromises: string[]; targetsWithoutPromise: number; unboundTests: string[] };

export function check(bindings: Bindings, promises: Record<string, Card>, tests: Record<string, unknown>, muts: Mutation[]): Report {
  const errors: string[] = [];
  const testIds = new Set(ids(tests, "TST-"));
  for (const [p, ts] of Object.entries(bindings)) {
    if (p.startsWith("_")) continue;
    const card = promises[p];
    if (!card) errors.push(`結びの約束 ${p} が promises.json に無い`);
    else if (DEAD.has(card.state ?? "")) errors.push(`結びの約束 ${p} は ${card.state}`);
    for (const t of ts) if (!testIds.has(t)) errors.push(`${p} に結んだ ${t} が tests.json に無い`);
  }
  let targetsWithoutPromise = 0;
  for (const m of muts) {
    if (!m.promise) { targetsWithoutPromise++; continue; }
    const bound = new Set(bindings[m.promise] ?? []);
    for (const t of m.expect_red ?? [])
      if (!bound.has(t)) errors.push(`的 ${m.key} の ${t} が、約束 ${m.promise} の結びに無い`);
  }
  const boundTests = new Set(Object.entries(bindings).filter(([p]) => !p.startsWith("_")).flatMap(([, ts]) => ts));
  const unboundPromises = ids(promises, "PRM-").filter((p) => promises[p].state === "active" && !(bindings[p]?.length));
  const unboundTests = [...testIds].filter((t) => !boundTests.has(t));
  return { errors, unboundPromises, targetsWithoutPromise, unboundTests };
}

const readJson = <T>(path: string, dflt: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf-8")) as T) : dflt);

export function main(argv: string[], log = console.log): number {
  const [cmd] = argv;
  const k = argv.indexOf("--ledger");
  const dir = resolve(k >= 0 ? argv[k + 1] : join(process.cwd(), ".vicara", "ledger"));
  const muts = readJson<Mutation[]>(join(dir, "mutations.json"), []);
  const path = join(dir, "bindings.json");
  const old = readJson<Bindings>(path, {});
  if (cmd === "derive") {
    const b = derive(muts, old);
    writeFileSync(path, JSON.stringify(b, null, 2) + "\n");
    log(`bindings.json: 約束 ${Object.keys(b).length} 本・結び ${Object.values(b).reduce((a, x) => a + x.length, 0)} 本`);
    return 0;
  }
  if (cmd === "check") {
    //   A missing file must not read as an empty, clean ledger (a mistyped --ledger passed with 0 errors; review of f1d82a37) /
    //   file が無いのを空のきれいな台帳と読まない（--ledger の打ち違いが誤り 0 で通った。f1d82a37 の査読）
    const missing = ["mutations.json", "promises.json", "tests.json", "bindings.json"].filter((f) => !existsSync(join(dir, f)));
    if (missing.length) { log(`✗ ${dir} に ${missing.join("・")} が無い`); return 2; }
    const r = check(old, readJson(join(dir, "promises.json"), {}), readJson(join(dir, "tests.json"), {}), muts);
    for (const e of r.errors) log(`✗ ${e}`);
    log(`誤り ${r.errors.length}・結びの無い有効な約束 ${r.unboundPromises.length}・約束を指さない的 ${r.targetsWithoutPromise}・約束と結ばない稼働試験 ${r.unboundTests.length}`);
    return r.errors.length ? 1 : 0;
  }
  log("usage: bindings.ts derive|check [--ledger <dir>]");
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
