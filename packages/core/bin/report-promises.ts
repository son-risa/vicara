// The promise report entry point (2026-10-06; step 1 of the plan for what an earlier outline described but ratchet did not yet do).
// 約束の報告の入口（2026-10-06。骨子に書いたが ratchet が動かしていなかったことの計画の 1 番）。
//
//   node packages/core/bin/report-promises.ts [--repo <path>] [--ledger <dir>] [--state <dir>] [--json] [--top <n>]
//
// Reads the ledger (tests.json, mutations.json) and every generic runner record under <state>/runs/generic (and its per-selection folders),
// and prints the three named findings of src/report.ts. Read-only: it applies nothing and writes nothing. Exit code 0 (a report, not a gate).
// 台帳（tests.json・mutations.json）と、<state>/runs/generic（と選び方ごとの下の置き場）の汎用の走らせ役の記録を全部読み、
// src/report.ts の 3 種の名指しを出す。読むだけ: 何も当てず、何も書かない。終了値 0（報告であって門ではない）。
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { ledgerDirIn } from "../src/target.ts";
import { loadLedger } from "../src/runner.ts";
import { activeConflicts, buildReport, buildPromiseReport, cutNote, overlapCandidates, singleBreakers, type Rec } from "../src/report.ts";
import { msg } from "../src/messages.ts";

const args = process.argv.slice(2);
const opt = (name: string, dflt: string) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const repo = resolve(opt("--repo", "."));
let ledger = opt("--ledger", "");
const state = opt("--state", process.env.MAYNAE_STATE_DIR || join(process.env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "ratchet"));
const top = Number(opt("--top", "10"));
//   A list cut at --top ends with how many it left out (G3-2, 2026-10-11) ／ --top で切った一覧は、残した数で終える（G3-2、2026-10-11）
const more = (total: number) => { const t = cutNote(total, top); if (t) console.log("  " + t.trim()); };

function records(dir: string): Rec[] {
  if (!existsSync(dir)) return [];
  const out: Rec[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { out.push(...records(p)); continue; }
    if (!f.endsWith(".json")) continue;
    try { out.push(JSON.parse(readFileSync(p, "utf-8")) as Rec); } catch { /* an unreadable record is skipped ／ 読めない記録は飛ばす */ }
  }
  return out;
}

//   Read the ledger through loadLedger, the same door as run-mutation: amate's ledger keeps the key in `id` and is translated there.
//   Reading the files raw made every amate check look as if no mutation aimed at it (ratchetreview review, 10-06: 344 of 344)
//   台帳は run-mutation と同じ口（loadLedger）で読む: amate の台帳は鍵を `id` に持ち、そこで訳される。
//   生のまま読むと amate の検査が全部「狙う的が無い」に見えた（ratchetreview の査読、10-06: 344 本中 344 本）
let decl: ReturnType<typeof loadLedger>;
try { ledger ||= ledgerDirIn(repo); decl = loadLedger(repo, ledger); } catch (e) {
  console.error(msg("run.ledger_unreadable", { ledger, error: (e as Error).message }));
  process.exit(2);
}
const tests = decl.tests as Record<string, { name: string }>;
const muts = decl.mutations;
const recs = records(join(state, "runs", "generic"));
const r = buildReport(tests, muts, recs);
//   Per promise (G2-1), when the ledger has promise cards ／ 約束ごと（G2-1）。台帳に約束カードがあるとき
const pr = decl.promises ? buildPromiseReport(tests, muts, decl.promises as Record<string, unknown>, recs) : null;
//   Candidate causes and granularity (G2-4) ／ 原因の候補と粒度の候補（G2-4）
const oc = pr ? overlapCandidates(pr, tests, decl.promises as Record<string, unknown>, muts, recs) : null;
if (args.includes("--json")) {
  console.log(JSON.stringify({ ...r, records: recs.length, ...(pr ? { by_promise: pr } : {}), ...(oc ? { candidates: oc } : {}) }, null, 1));
} else {
  const name = (id: string) => tests[id]?.name ?? id;
  console.log(msg("report.head", { checks: r.checks, mutations: r.mutations, recorded: r.recorded, unrecorded: r.unrecorded.length, records: recs.length }));
  console.log(msg("report.dead", { n: r.dead.length }));
  for (const d of r.dead.slice(0, top)) console.log(`  ${d.id} ${d.name}（${d.heads.map((h) => (h ?? "?").slice(0, 7)).join(" ")}）`);
  more(r.dead.length);
  console.log(msg("report.retired", { n: r.retired.length }));
  const certain = r.overlap.filter((o) => o.certain).length;
  console.log(msg("report.overlap", { n: r.overlap.length, certain, lower: r.overlap.length - certain }));
  const pairs = new Map<string, number>();
  for (const o of r.overlap) for (const c of o.collateral) { const k = `${o.aim.map(name).join(" | ")}\u0000${name(c)}`; pairs.set(k, (pairs.get(k) ?? 0) + 1); }
  for (const [k, n] of [...pairs].sort((a, b) => b[1] - a[1]).slice(0, top)) {
    const [aim, coll] = k.split("\u0000");
    console.log(msg("report.pair", { n, aim: aim.slice(0, 60), coll: coll.slice(0, 60) }));
  }
  more(pairs.size);
  console.log(msg("report.silent", { n: r.missing.length, unaimed: r.unaimed, note: r.unaimed ? "" : msg("report.silent_note") }));
  console.log(msg("report.silent_aimed", { n: r.silentAimed.length }));
  const eqRed = r.equivalent.filter((e) => e.red);
  if (r.equivalent.length) console.log(msg("report.equivalent", { n: r.equivalent.length, red: eqRed.length, list: eqRed.length ? " " + eqRed.slice(0, top).map((e) => e.key.slice(0, 12)).join(" ") + cutNote(eqRed.length, top) : "" }));
  if (pr) {
    const act = pr.promises.filter((p) => p.verdict !== null);
    const n = (v: string) => act.filter((p) => p.verdict === v).length;
    console.log(msg("report.by_promise", { active: act.length, effective: n("effective"), dead: n("dead"), unmeasured: n("unmeasured"), no_target: n("no_target"), other: pr.promises.length - act.length }));
    for (const p of act.filter((x) => x.verdict === "dead").slice(0, top)) console.log(msg("report.promise_dead", { id: p.id, targets: p.targets, text: p.text.slice(0, 60) }));
    more(n("dead"));
    const cf = activeConflicts(decl.promises as Record<string, unknown>);
    console.log(msg("report.conflicts", { n: cf.length, pairs: cf.slice(0, top).map((x) => x.join("×")).join(" ") + cutNote(cf.length, top) }));
    const one = singleBreakers(pr);
    console.log(msg("report.single_breakers", { n: one.length, ids: one.slice(0, top).join(" ") + cutNote(one.length, top) }));
    const named = pr.pairs.filter((x) => !x.intended);
    console.log(msg("report.promise_pairs", { n: named.length, orphan: pr.orphanCollateral.length, untraced: pr.untraced.length }));
    for (const x of named.slice(0, top)) {
      console.log(msg("report.promise_pair", { from: x.from, to: x.to, n: x.mutations, certain: x.certain }));
      const c = oc?.pairs.find((y) => y.from === x.from && y.to === x.to)?.causes ?? [];
      if (c.length) console.log(msg("report.causes", { causes: c.join("・") }));
    }
    more(named.length);
    if (oc) console.log(msg("report.granularity", { merge: oc.granularity.merge.map((m) => m.join("+")).join(" ") || "-", split: oc.granularity.split.join(" ") || "-" }));
    console.log(msg("report.promise_intended", { n: pr.pairs.length - named.length }));
    //   Declared pairs are listed with their mutation counts, so a growth past the declaration can be read (G2-3 review)
    //   宣言した組も的の数つきで並べる（宣言の範囲を超えて増えたことを人が読める。G2-3 の査読）
    for (const x of pr.pairs.filter((y) => y.intended).slice(0, top)) console.log(msg("report.promise_pair_intended", { from: x.from, to: x.to, n: x.mutations, certain: x.certain }));
    more(pr.pairs.length - named.length);
  }
}
