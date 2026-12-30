# Layer 1 —— the measuring core

<!-- maynae-private: true -->

The canonical source for item numbers and states is the table in [00_index.md](00_index.md). This chapter says how a computer measures whether a bundle of promises works "with no gaps, no waste, and no overlap in who is in charge".

Words in this chapter:
- **Mutation**: a version made worse on purpose in exactly one place. In the ledger it is called a "target" and is declared in `plugins/vicara/tests/mutations.json` (which file, where, how it is rewritten, and which check should turn red).
- **Turn red**: a check judges "not kept".
- **Contract tests**: tests that use sample subjects to check that a check judges as its promise says (in maynae, the runner `plugins/vicara/tests/run_contract.mts` runs the TS tests).
- **Mutation testing**: tests that apply mutations and measure whether the checking mechanism has gaps, parts that exist only in form, or overlap in who is in charge. They are "tests of the tests" that check the contract tests.

## Items

### 〔D-08〕Put first-kind mutations in the ledger as mutations aimed at promises

**What**: a first-kind mutation breaks the work product or the doing (it gets the answer wrong on purpose). Examples: make it read a secret file after renaming the file; remove one element from a patent claim. Decide which promise it was made to break, and put it in the ledger.

**Why**: if a mutation is caught by no promise, that bundle of promises has a gap (a missing promise). To name it, the mutation must be in the ledger and its aim must be fixed.

**How it works**: check function(broken subject, state) → judgment. If only the check of the aimed promise turns red, that promise works.

**State**:
- (a) Now: △. The contract tests contain many samples that hand a gate "a scene it should stop". They are not in the ledger as mutations aimed at promises.
- (b) Put in the ledger in G2.
- (c) The rules for making mutations (D-10).

### 〔D-09〕Second-kind mutations (breaking the check itself)

**What**: break the check's procedure itself in one place (delete one line of the scoring rule). If the judgment does not change after breaking it, the broken place was doing nothing (a check that does not react).

**Why**: that a check exists does not mean it reacts when something is broken.

**How it works**: broken check function(subject, state) → judgment. In maynae, the contract tests run on a copy where one place in a gate's or harness's code is rewritten, and we see whether the aimed check turns red (`mutation/src/runner.ts` in req-tools).

**State**:
- (a) Now: ○. The canonical source for the number of targets is `plugins/vicara/tests/mutations.json`.
- (b) No change.
- (c) None.

### 〔D-30〕Running the measuring harness (copies, marks, narrowing, parallelism, keys, progress and records, CI stages)

**What**: the mechanisms for running the harness that applies mutations. A copy that does not change the original, the mark during a run and the cleanup after, narrowing which targets are applied, how many are applied at the same time, the target keys, writing out progress and each target's judgment, and the CI stages on the local machine and on GitHub. These are held apart from the mutations themselves (D-09) and from how judgments are read (D-11).

**Why**: if these are pushed into D-09, D-09 becomes "the whole harness", and what the item says gets thin (the S4 review, 2026-10-08). Running it affects both the correctness of the measurement (do not dirty the original; compare on the same version) and the cost (the big goal of making CI light).

**How it works**: since 2026-12-30 the entry is `mutation/bin/run-mutation.ts` in the public repo req-tools, at the version `REQ_TOOLS` names in `.github/workflows/mutation.yml` (`plugins/vicara/scripts/req_tools.mts` fetches it). The local CI uses the same version's `copyRepo` (`packages/core/src/mutation-parts.ts` reads it). The canonical source for which promises fall under this item is the promise card's `spec`.

**State**:
- (a) Now: ○.
- (b) No change (improvements to make CI light are TODO).
- (c) None.

### 〔D-10〕How to make mutations

**What**: 3 rules for making mutations. ① One mutation changes only one small place. ② Make several mutations from one promise. ③ Also mix in outside spot checks that aim at no promise.

**Why**: if one mutation breaks 2 places, then when 2 checks turn red, you cannot tell whether the promises overlap in who is in charge or the mutation is just coarse. If only one mutation is made from one promise, it may happen to take a form that does not touch the neighbouring promise, and the overlap does not show. Outside spot checks find gaps that the person who wrote the promises did not think of.

**How it works**: ① The check of the ledger's declarations (`problems` in `mutation/src/target.ts` in req-tools) requires a `wide` reason for any target whose remaining lines (the one continuous changed place), after removing the shared head and tail of find and replace, exceed 2 lines (`WIDE_LINES`). ② The report (`singleBreakers`) lists active promises aimed at by exactly one target. ③ The report gives the number of spot checks (targets that aim at no promise).

**State**:
- (a) Now: △ (G2-5). ① is enforced by the ledger check (on 2026-10-09, reasons were written for the 11 targets over 2 lines). ② puts candidates in the report (32 that day). ③ gives the number, but maynae's own ledger has 0 spot checks, and it is not part of how mutations are made.
- (b) None.
- (c) Added on 10-08. In G2-5, ① was put into the check and ② and ③ into the report.

### 〔D-11〕One-to-one measurement

**What**: apply the mutations made for each promise to the checks of all promises, running to the end. The result is a "mutation × check" table. The state where one mutation turns red only the check of the aimed promise is called one-to-one.

**Why**: wherever a promise is written in a document, overlap in who is in charge shows up in the table (no person needs to compare and notice).

**How it works**: a full run runs all checks without stopping early (without `--early` on req-tools' `run-mutation.ts`). The result stays in the run record (`runs/generic/` in the state location).

**State**:
- (a) Now: ○. There is a run record that applied all of them one-to-one (the record is the canonical source for the result numbers).
- (b) In G2, rerun all of them after the added improvements are in.
- (c) Added as explanation that the table shows overlap in who is in charge mechanically.

### 〔D-12〕Naming per promise

**What**: from the measured results, name missing promises, checks that do not react, and promises that overlap in who is in charge, by the promise's name.

**Why**: what the person fixing it wants to know is not "which check is red" but "which promise is missing or overlapping".

**How it works**: the report harness (`buildReport` and `buildPromiseReport` in `packages/core/src/report.ts`, entry `packages/core/bin/report-promises.ts`) names them from the ledger and the run records. There are 4 verdicts per promise: reacts (at least one of the targets aimed at it turned the aim red), does not react (every target aimed at it has a record, and none turned red), not yet tried, no mutation made yet ("no mutation" is written as "not made yet", because "there is no mutation" can be misread the other way as "it cannot be broken". The verdict names do not use "works" (効く), because it can be misread the other way as "is useful". The user's decision of 2026-10-10). Checks hit as side effects are traced back to promises by the check declaration's `promises`, or if that is missing, by the card's `check`, and become promise × promise overlaps.

**State**:
- (a) Now: ○ (G2-1). Naming per check is also kept.
- (b) In G2, moved to the unit of promises using the target's `promise` field (D-03) (G2-1).
- (c) Add granularity fixes (D-15) and the 4 causes (D-13) to this report.

### 〔D-13〕The 4 causes of overlap in who is in charge

**What**: when one mutation turns 2 or more checks red, split the cause into 4. ① The mutation is coarse → split the mutation into smaller ones. ② The check is coarse (one check looks at a lot) → split the check. ③ The promises overlap → merge them, or split who is in charge again. ④ Shared structure (parts are shared, so others are hit as a side effect) → declare it as a side effect.

**Why**: the fix differs by cause. If you only say "overlap" without splitting, the person fixing it has to investigate again every time.

**How it works**: clues for ① to ④ come from applying in the reverse direction (applying a mutation made from B to A) and from reapplying smaller mutations. An overlap that stays after the structure is rearranged reads as ③, and one that disappears reads as ④ (one example in CardDemo).
The report (`overlapCandidates` in `packages/core/src/report.ts`) attaches, for each named pair, the candidates that the material supports: ① the pair's mutation changes 2 or more lines, ② the check on the reacting side also reacts to mutations of 3 or more other promises, ③ the pair overlaps in both directions, ④ the file that was broken is also broken by targets of the reacting side's promise. A person decides, and confirms by reapplying.

**State**:
- (a) Now: △ (G2-4). Candidates are given. There is no flow that confirms by reapplying (reapplying with finer mutations, split checks, or rearranged structure).
- (b) None.
- (c) Added on 10-08. In G2-4, candidates were put in the report.

### 〔D-14〕Declaring intended overlap

**What**: in the field of defense, who is in charge is overlapped on purpose so that one attack is stopped twice or three times (defense in depth). The bundle of promises declares "pairs where several promises may react to the same mutation". Overlap in a declared pair is left out of naming, and only overlap in undeclared pairs is named.

**Why**: if intended overlap is treated the same as overlap in who is in charge, the report recommends fixes that thin the defense.

**How it works**: declared with the promise card's `overlaps` (a list of the other promise `with` and the reason `reason`). `cardProblems` checks the shape (the other promise is in the ledger, is not itself, and has a reason). The report (`buildPromiseReport`) marks overlap in a pair declared by either card with `intended`, leaves it out of the named pairs, and counts it separately. The first declaration is the core and the port of the promise gate (PRM-117 and PRM-118).

**State**:
- (a) Now: ○ (G2-3).
- (b) None.
- (c) Added on 10-08 (from studying vulnerability testing as an embodiment). In G2-3, the declaration field was added to cards.

### 〔D-15〕Granularity fixes

**What**: from the measured results, the computer gives candidates to "merge, split, widen the scope of, or declare dependencies of" promises. It reapplies mutations to the fixed bundle, and adopts a change only when one-to-one is kept.

**Why**: if the size (granularity) of promises does not fit, the size of one piece of work given to an AI and the fineness that narrows down the cause of a failure both break down.

**How it works**: a pair where each also turns red by the other's mutations is a candidate to merge. A check that turns red by many mutations of different nature is a candidate to split. There is no clue that directly shows "too fine".
The report (`granularity` in `overlapCandidates`) gives pairs in both directions as candidates to "merge", and the promise of a check that reacts to mutations of 3 or more other promises as a candidate to "split". Pairs of intended overlap (D-14) are not made candidates.

**State**:
- (a) Now: △ (G2-4). Candidates to merge and split are given. Candidates to widen the scope or declare dependencies, and the flow that reapplies to the fixed bundle and adopts, do not exist.
- (b) None.
- (c) Added on 10-08. In G2-4, candidates were put in the report.

### 〔D-16〕Naming promises that cannot both hold (conflicts)

**What**: when mutations are applied, a pair of 2 promises that cannot both be met at the same time is named as promises that cannot both hold. Example: "go ahead with the work without waiting" and "do not move the version while a test is running".

**Why**: a conflict does not disappear by fixing either check. You need to set a priority (D-26) or rewrite a promise.

**How it works**: declared with the promise card's `conflicts` (a list of the other promise `with` and the reason `reason`). `cardProblems` checks the shape. The report (`activeConflicts`) names, once and without direction, each pair declared by either side where both are active. If one is held or retired, it is resolved. The promise gate does not count adding a declaration as weakening (more pairs get named). It counts removing one (the pair disappears from naming; 2026-10-10).

**State**:
- (a) Now: △ (G2-6). Declaring and naming exist. Finding conflicts without a declaration (finding, from mutation results, pairs whose checks cannot both be green at the same time) does not exist. maynae's own ledger has 0 declared pairs so far.
- (b) Naming in G2 (G2-6); priority and holding in G9.
- (c) A real example where a promise from a law and a promise from a company's goal collide (the document port, D-23).

### 〔D-17〕Anchors (targets with a fixed answer) and the anchor gate

**What**: an anchor is a target whose answer is fixed by construction (must always turn red / must never turn red). Anchors are applied every time before mutations are applied, to check that the measuring mechanism itself is not off. Rewriting (weakening) an anchor file needs the words `allow ANCHOR` from the user themselves in that turn (the anchor gate).

**Why**: if the measuring mechanism and the anchors break at the same time in the same direction, wrong judgments slip through. Adding an anchor is free; weakening one needs a person's approval.

**State**:
- (a) Now: ○. Since 2026-12-30 the anchors (`mutation/data/anchors.json`) and the mechanism (`mutation/src/anchors.ts`) are in the public repo req-tools; vicara's copies are gone. A test there compares every anchor with a kept list (PRM-193 of req-tools, on its main since 2026-12-30, later than the version vicara runs), so weakening one shows as an edit to that list. The anchor gate here is `packages/core/src/anchor-gate.ts` and `plugins/vicara/hooks/anchor-guard.mts`. The canonical source for the number of anchors is `anchors.json`.
- (b) No change.
- (c) None.

### 〔D-18〕Weights and repetition when the reviewer is probabilistic

**What**: measures for when the reviewer, like an AI, can give different answers to the same input. Mix in weights (samples with a fixed answer) every time to check the reviewer itself. Apply it to the same subject several times, and judge by the ratio that reacted.

**Why**: gates are deterministic, but a document reviewer can be probabilistic. Left as is, the one-to-one table wobbles.

**State**:
- (a) Now: × (all current checks are deterministic code).
- (b) None.
- (c) Added on 10-08. Added in G8 (the document port) when the reviewer becomes an AI.

### 〔D-31〕Declaring equivalent mutations

**What**: for a mutation known not to change the output when rewritten, write the reason in the target's `equivalent` field to declare it. For a declared target, not turning red is the correct answer.

**Why**: for an equivalent mutation (for example, whether an amount of 0 is added to the credit or the debit side), it is correct that no check turns red. Without a declaration, the run counts it as a failure every time, and the report counts it as a mutation that does not react. If a notice comes out every time for a correct result, notices of real holes stop being read. If it is deleted from the ledger, the record that someone thought about it and decided it was fine is lost, and you cannot notice when the structure changes and it is no longer the same.

**How it works**: the check of the ledger's declarations (`problems`) requires a reason text in `equivalent` (a bare true is named). The runner (req-tools' `run-mutation.ts`) counts a declared target on a separate line without failing the run if it does not turn red. If it turns red, it fails the run as "the declaration is wrong, or the structure changed so they are no longer the same" (`failsRun`). The report (`buildReport`, `buildPromiseReport`) does not count declared mutations as dead checks, mutations that do not react, or a promise's targets. It shows them on a separate line with their number and the ones that turned red.

**State**:
- (a) Now: ○ (G3-3, 2026-10-11). One CardDemo target (where a transaction with an amount of 0 is added) has the declaration. maynae's own ledger has 0.
- (b) None.
- (c) Found in G3-3 by applying mutations to CardDemo. Since a person adds the declaration, it can be used to hide holes. A reason must always be written, and the number is shown in the report every time so that misuse is visible.

