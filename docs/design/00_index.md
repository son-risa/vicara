# maynae's design document —— contents and correspondence table

<!-- maynae-private: true -->

> **This is pre-filing material for a patent application. Do not take this document outside the private repo** (owner-san's decision A1, 2026-10-02). The patent parts (the claims, the differences from prior art, the steps toward filing) are not written here. They stay in the outline (in the local folder, `取りやめた計画出願の骨子_たたき台_…_7案17` and later).

The name was changed from ratchet to maynae on 2026-10-11 (owner-san's decision). Earlier decisions and records that say ratchet mean today's maynae. The names of the plugin and the marketplace, the environment variables, and file names are still ratchet (they will be changed before release).

This design document holds, in sync with the implementation, the part of the patent outline that is "what maynae implements" (2026-10-08, owner-san's decision: the outline becomes ratchet's design document).
It holds 3 designs separately:
- **(a) The current implementation**
- **(b) The design when the generalization stages G1 to G9 are done** (the generalization design of 2026-10-07)
- **(c) Improvements added while putting the outline together on 2026-10-07 to 08**

How the differences are sorted out and how to proceed is in the local handoff letter `~/handoff/2026-10-08-ratchet-3つの設計の差分と進め方.md`.

## Chapters

| file | layer | content |
|---|---|---|
| [01_boundary.md](01_boundary.md) | boundary | The promise of the port (checkpoints, information passed, where the ledger lives, how judgments are returned). Binding to Claude Code and to qm (AMATE) |
| [02_model.md](02_model.md) | layer 0 | The shape of a promise (promise cards, states, kinds of approval, the function formulas, the 2-layer structure, where the goal tree lives) |
| [03_measure.md](03_measure.md) | layer 1 | The measuring core (mutations, one-to-one, naming, overlap, granularity, anchors) |
| [04_loop.md](04_loop.md) | layer 2 | The candidate loop (input of experience, cells, empty cells, adopt or reject, retirement and addition) |
| [05_ports.md](05_ports.md) | layer 3 | Ports for each field (gates for AI agents, documents, migration, robots) |
| [06_observable.md](06_observable.md) | cross-cutting | Forms observable from outside (ledger files, gate display, report output, CI stages) |

Existing documents are not copied but pointed to: `plugins/vicara/docs/` (requirements and plans of the CC plugin), `plugins/vicara/skills/skill-ops/docs/` (theory: failure types, tactics, structure), `packages/core/README_ja.md` (the core).

## Correspondence table of items and states

A number `D-xx` is never reused. States: ○ implemented ／ △ partly ／ × not implemented. "Step" is the stage that implements the item (generalization stage G, design document stage S, observability stage X; 後 means later). The cells of row D-27 are read by a mutation target, so its state and step stay in Japanese (× "left to AMATE (2026-10-07)", step 後).
Promise cards (`.ratchet-ledger/promises.json`) are linked to this document through the card's `spec` field (stage S4; the rule is 〔D-29〕 below).

| number | item | chapter | origin | state | step |
|---|---|---|---|---|---|
| D-01 | The promise of the port (checkpoints, information passed, where the ledger lives, how judgments are returned) | 01 | (a)(b) | △ The list of enforcement points and the bindings exist (`packages/core/promises/hook_points.json`). The promise of the port is written in chapter 01 (S2) | S2 |
| D-02 | Plugging into AMATE | 01 | (b) | × postponed (2026-10-08) | 後 |
| D-03 | The promise card (text, state, kind, source, origin) | 02 | (b) | ○ `packages/core/src/promises.ts` (#101). CardDemo's promises are still in the old form | G1 (CardDemo in G3) |
| D-04 | The rules for state changes and for how the ledger changes (do not delete, do not reuse, do not rewrite the text of an active card, do not lower the schema) | 02 | (b) | ○ `changeProblems` and the contract checks (#101) | G1 |
| D-05 | The 3 kinds of approval for retirement (own, expert, dual) and the allow PROMISE gate | 02 | (b) | ○ The shape of approval and the promise gate (`src/promise-gate.ts`, G2-2) | G2 |
| D-06 | The function formulas (check(promise) → check function, check function(subject, state) → judgment) and the 2-layer structure (the doing may be probabilistic, the gate is deterministic) | 02 | (c) | ○ The implementation already has this shape. Only needs writing in the design document | S3 |
| D-07 | The goal tree and the progress of nodes | 02 | (b) | × | G5 |
| D-08 | Put first-kind mutations (breaking the work product or the doing) in the ledger as mutations aimed at promises | 03 | (b) | △ They are inside the contract tests but not in the ledger | G2 |
| D-09 | Second-kind mutations (breaking the check itself) | 03 | (a) | ○ The canonical source for targets is `plugins/vicara/tests/mutations.json` | ― |
| D-10 | How to make mutations (one small change in one place, many from one promise, mixed with spot checks) | 03 | (c) | △ ① is a ledger check, ②③ are shown in the report. Spot checks: 0 (G2-5) | G2 |
| D-11 | One-to-one measurement (the table of mutations × checks, run to the end) | 03 | (a) | ○ Run once on the full set on 2026-10-07 (run records in `runs/generic/full/`) | ― |
| D-12 | Naming per promise (missing, not reacting, overlap) | 03 | (b) | ○ Judgment per promise and overlap of promise × promise (`src/report.ts`, G2-1) | G2 |
| D-13 | The 4 causes of overlap (coarse mutation, coarse check, duplicate promises, shared structure) | 03 | (c) | △ Candidates are shown in the report (G2-4). No flow to re-apply and confirm | G2 |
| D-14 | Declaring intended overlap (defense in depth) | 03 | (c) | ○ The card's `overlaps` and the report's `intended` (G2-3) | G2 |
| D-15 | Granularity fixes (propose merging, splitting, widening the range, declaring dependencies; confirm with mutations and adopt) | 03 | (c) | △ Merge and split candidates are shown in the report (G2-4) | G2 |
| D-16 | Naming promises that cannot both hold (conflicts) | 03 | (b) | △ Declaring (the card's `conflicts`) and naming exist. Finding them without a declaration does not (G2-6) | G2・G9 |
| D-17 | Anchors (targets with a fixed answer) and the anchor gate | 03 | (a) | ○ The canonical source for anchors is the anchor ledger in `packages/core/data/`, with the allow ANCHOR gate (#99) | ― |
| D-18 | Calibration weights and repetition when the reviewer is probabilistic | 03 | (c) | × | G8 |
| D-19 | The input of experience (records of current judgments, records of past failures, lists, existing work products) | 04 | (b) | △ The judgment record exists (`guard.jsonl` in the state location). Candidates got fields for the cell position and the source, and the cell tool lists the waiting candidates for each empty cell (G4-2). Candidates placed in a cell: still 0 | G4 |
| D-20 | Cells (slice of the subject × way of checking) and computing the empty cells | 04 | (b) | △ Declaring cells (`plugins/vicara/data/grids.json`) and computing the empty cells (`packages/core/bin/ratchet-grid.ts`, G4-1). Only one field is declared: AI agents | G4 |
| D-21 | Adopting or rejecting candidates, and pairing retirement with addition | 04 | (b) | △ The candidate ledger exists. The record of adopt or reject is checked (promotion has an existing destination, and when it goes to a promise card that card is active and has targets; a rejection has a reason) (`packages/core/src/candidates.ts`, G4-3). No re-application on retirement | G2・G4 |
| D-22 | Gates for AI agents (gates at the checkpoints) | 05 | (a) | ○ The canonical source for gates is `plugins/vicara/hooks/registry.json`, and the clauses are promise cards (#102) | ― |
| D-23 | The document port (from our own design document and the patent outline) and promises about expression | 05 | (b)(c) | △ Promises about expression are the family candidates (N-111, N-114 to 122) and the skill plain-writing, plus plain-lint, a checker for the forms a machine can find (G8-1). There is no tool that measures whether promises about expression are kept, and no step where a person chooses | G8 |
| D-24 | The migration port (CardDemo; the unit of a promise is output field × condition) | 05 | (b)(c) | △ 3 ported CardDemo programs run with the declarations of the general-purpose runner (29 promise cards, 27 checks, 34 targets) and produce the per-promise report (G3-1; the declarations are inside the local CardDemo copy). The port that reads an outside ledger with no key was fixed. The promise report and the cell tool also worked without changing maynae (G3-2; fixed the column widths of the cell table and a place that silently cut the report list). The switch to the side that fixes the original error #64 (retiring 2 promises and adding 1 successor) also went through the promise gate with allow PROMISE (G3-3; the fix found was a declared equivalent mutation, D-31). The 4th program, CBTRN03C (a report), ran without changing maynae (G3-4; 9 promises, 10 checks, 14 targets; fixes 2 of the original habits and keeps 1. A mutation found a missing case for the field length, and 1 is declared an equivalent mutation) | G3 |
| D-25 | Mutations for a series of actions (6 kinds) | 05 | (b) | × | G6 |
| D-26 | Properties of promises (priority, required, irreversible, time limit) | 02 | (b) | × | G9 |
| D-27 | Asking people (addressee, duty to answer, record) | 05 | (b) | × AMATE に任せる（2026-10-07） | 後 |
| D-28 | Forms observable from outside (ledger files, gate display, report output, CI stages) | 06 | (c) | △ They exist, but have not been decided on and aligned as such | X |
| D-29 | Syncing the design document and the promise cards (the `spec` field and the contract checks) | 00 | (c) | ○ Promise card PRM-115 (〔D-29〕 below) | S4 |
| D-30 | Running the measuring tool (copies, marks, narrowing, parallelism, keys, progress and records, CI stages) | 03 | (a) | ○ Entry point `packages/core/bin/run-mutation.ts`. Split from D-09 (S4 review) | ― |
| D-31 | Declaring equivalent mutations (a reason, not counted as a failure, red means the declaration is wrong) | 03 | (a) | ○ The target's `equivalent` field (G3-3; found in CardDemo) | G3 |
| D-32 | Records and advice for the review loop (counting rounds with follows, pointing at findings by their text, place by blame, the advice table) | 04 | (b) | ○ Record fields and the entry point `packages/core/bin/review-rounds.ts` (review loop A; from the 7 rounds of AMATE's PR #274). The gatekeeper and pr-guard do not read the advice yet | ― |
| D-33 | The mark for things not released to OSS, and the check for leaks into the OSS tree | 06 | (a) | ○ How the mark `maynae-private` is read, and the contract check "出願前の印" (pre-filing mark) (2026-10-19, PRM-167 to 169). A check for variations of the mark. The mark is on the 7 design documents | ― |

## Items

### 〔D-29〕設計書と約束カードの同期 (syncing the design document and the promise cards)

**What**: Every active promise card names, in its `spec` field, the design document items it implements (a list of `D-<number>`). A contract check matches the table and the cards in 2 directions.
- Design document → cards: a ○ item is pointed to by one or more active cards. A △ or × item names the stage that implements it. If an active card points to a × item, the state column is stale.
- Cards → design document: every active card has `spec`. The numbers it points to are in the table. Each item has a section (〔D-xx〕) in its chapter file.

**Why**: If only one side moves, the design document keeps saying "implemented" and the implementation holds promises that are not in the design document. The outline becomes ratchet's design document and is kept in sync with the implementation (owner-san's decision, 2026-10-08).

**How it works**: The shape of `spec` (a list of D-<number> with no duplicates) is checked by `cardProblems` in `packages/core/src/promises.ts`. The matching is the contract test section "設計書と約束カードがつながっている" (the design document and the promise cards are linked). The map stays one-way (a card points to items; an item does not list cards).

**State**:
- (a) Now: ○ (stage S4). Promise card PRM-115; its targets are the 5 in `plugins/vicara/tests/mutations.json` aimed at "設計書と約束カード" (the design document and the promise cards) and 1 aimed at the shape of `spec`.
- Not looked at: the check does not look at whether the text of a △ item ("how far it exists") is correct (it only looks at the direction of the state column). Whether a card that points to a ○ item really implements that item's content is also decided by a person reading it.
