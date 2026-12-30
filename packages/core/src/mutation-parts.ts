// The parts of the mutation tool that vicara's own programs call: how a target's key is made, how the ledger is read, how a copy of the repo is
// made. The code is in req-tools (2026-12-30: the copies kept here were removed); this reads it from the version mutation.yml names, so vicara
// and the tool cannot come to use two different formulas.
// 変異試験の道具のうち、vicara の側の道具が呼ぶ部品（的の鍵の作り方・台帳の読み方・repo の写しの作り方）。コードは req-tools に在り（2026-12-30: ここに
// 置いていた写しは消した）、mutation.yml が名指す版から読む。vicara と道具が、違う 2 つの式を使うことが起きない。
//
// Call part() inside the function that needs it, not at the top of a file: the first call on a machine fetches the tools, and a program that
// only prints its usage must not need the network. No gate reads this file.
// part() は、要る関数の中で呼ぶ（file の頭では呼ばない）。その機械で初めて呼ぶと道具を取りに行くので、使い方を刷るだけの道具にまで網が要るようになる。
// 門はこの file を読まない。
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toolsDir, version } from "../../../plugins/vicara/scripts/req_tools.mts";

type Rec = Record<string, unknown>;
/** The functions used here, by the file they are in. Only what vicara calls is written down / ここで使う関数だけを、在る file ごとに書く */
export interface Parts {
  ledger: {
    isEquivalent(m: { equivalent?: unknown }): boolean;
    equivalentBroke(m: { equivalent?: unknown }, result: string | undefined): boolean;
    pyJsonDumps(v: unknown): string;
    mkey(m: Rec): string;
    mutKey(m: Rec): string;
  };
  target: {
    ledgerDirIn(repo: string): string;
    problems(decl: { target?: Rec; runners?: Rec; tests?: Rec; mutations?: unknown; promises?: Rec }): string[];
  };
  runner: {
    copyRepo(repo: string, linkDirs?: string[]): { tmp: string; root: string };
    ownObjects(root: string): boolean;
    loadLedger(repo: string, dir: string): LoadedLedger;
  };
  record: { keepFor(mode: string): number; pruneList(names: string[], keep?: number): string[] };
  "contract-adapter": {
    parse(text: string): ParsedRun;
    translate(text: string, tests: Record<string, { name: string; runner: string }>, runner: string): { jsonl: string; lines: number };
  };
}
/** The four files of a ledger, read as the tool reads them / 道具と同じ読み方で読んだ、台帳の 4 つの file */
export interface LoadedLedger {
  target: Rec; runners: Rec; promises?: Rec;
  tests: Record<string, { name: string; runner: string }>;
  mutations: { key?: string; file: string; find: string; replace: string; expect_red: string[]; exact?: boolean; promise?: string }[];
}
/** What a run of the contract tests printed; no summary = it did not run to the end / 約束試験の束が刷った物。集計が無ければ走り切っていない */
export interface ParsedRun { checks: Map<string, boolean>; summary?: { count: number; failed: number } }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const load = createRequire(import.meta.url);
const dirs = new Map<string, string>();

/** One file of the tool, from the version the tree at `root` names. The folder is asked for once per version, so a test that moves the state
 *  folder later does not fetch again / 道具の file 1 つ。版は root の木が名指す物。folder は版ごとに 1 度だけ尋ねるので、後で状態の置き場を移す試験も取り直さない */
export function part<K extends keyof Parts>(name: K, root: string = ROOT): Parts[K] {
  const sha = version(root);
  let dir = dirs.get(sha);
  if (!dir) dirs.set(sha, dir = toolsDir(root));
  return load(join(dir, "mutation", "src", `${name}.ts`)) as Parts[K];
}
