# Layer 0 —— the shape of promises

<!-- maynae-private: true -->

> **This is pre-filing material for a patent application. Do not take this document outside the private repo** (decision A1 of 2026-10-02).

The canonical source for item numbers and states is the table in [00_index.md](00_index.md). This chapter says in what shape maynae holds the "promises" it handles.

Words in this chapter:
- **Promise**: one small rule that a piece of work must keep. It is written in a form a computer can judge.
- **Bundle of promises**: the promises of one piece of work, gathered together.
- **Check**: the procedure that judges whether one promise is kept (a function on a computer, or a review by a person or an AI).
- **Ledger**: the set of files where promises, checks and targets (mutations) are declared. It is placed in the target repo's `.ratchet-ledger/` (default).

## Items

### 〔D-03〕The promise card (text, state, kind, source, origin)

**What**: the shape that holds a promise as one card. A card holds the promise's text, state, kind (whose approval is needed to weaken it), source, and origin (the commit where it first came in). Its number is `PRM-<number>` and is never reused. A card names exactly one check that expresses it (`check`). It does not list mutations (targets). The target side points to "which promise it protects" (one direction).

**Why**: if promises have a different shape in each place, retirement and naming cannot be handled in one way. If numbers are reused, it is no longer clear which promise a past record talks about.

**How it works**: when the ledger's `promises.json` declares `"_schema": 2`, the card rules (`cardProblems` in `packages/core/src/promises.ts`) apply. An old ledger without the declaration gets only the rule on the number's shape.

**State**:
- (a) Now: ○. `packages/core/src/promises.ts`, ledger `.ratchet-ledger/promises.json`. maynae's own promises (what the mutation harness must keep) and the gates' articles (the `"規則"` (rules) in `plugins/vicara/evals/rules.json`) are cards. The ledger is the canonical source for the count. CardDemo's promises are still in the old shape.
- (b) When the G stages are done: every promise is in this shape (CardDemo is aligned in G3).
- (c) Added on 10-07 to 08: a field that links a design-document item to a card (`spec`; stage S4).

### 〔D-04〕The rules for state changes and for how the ledger changes

**What**: a promise has 5 states: candidate, active, held, retired, rejected. The only allowed moves are candidate → active / rejected, active ↔ held, and active or held → retired. When the ledger is rewritten: do not delete a promise, do not reuse a number, do not rewrite the text of a promise that is not a candidate, do not move to a state that cannot be reached, do not silently make the kind lighter, and do not lower `_schema`.

**Why**: so that changing a promise is always a pair of "retire the old one" and "add a new one". If the text is rewritten directly, the content that past judgment records point to changes.

**How it works**: the change rules (`changeProblems`) compare the ledger at the fork point from the main line (merge-base) with the current ledger, and return any disagreement as text. The contract tests run this every time.

**State**:
- (a) Now: ○. `changeProblems` in `packages/core/src/promises.ts`, and the contract-test check "約束の一覧: 台帳は schema 2 で、本線からの変わり方が決まりに合う" (promise list: the ledger is schema 2, and its changes from the main line follow the rules).
- (b) When the G stages are done: no change.
- (c) None.

### 〔D-05〕The 3 kinds of approval for retirement, and the allow PROMISE gate

**What**: an operation that weakens a promise (moving it to held, retiring it, making its kind lighter) needs an approval that fits the promise's kind. There are 3 kinds. own = the person in charge (the default for maynae's own promises). expert = an expert approves with a reason (the default for promises that come from laws or standards). dual = approval by both the person who made it and a different person (the default for rules of a customer's business). An own approval is given when the user's own message in that turn contains the words `allow PROMISE`. Adding a promise is free.

**Why**: if a promise can be weakened silently, a gap that was once found comes back. Splitting who can approve by the weight of the promise lets light promises move fast and heavy promises be handled with care.

**How it works**: a retirement card holds the reason, the date, the approval (kind, who approved) and the successor promise (or the reason there is none). The rules (`cardProblems`) check that these fields are all there. The promise gate (`packages/core/src/promise-gate.ts`, port `plugins/vicara/hooks/promise-guard.py`) compares the ledger before and after a Write or Edit. For a weakening change (the changes that `weakened` in `promises.ts` reports, plus rewriting the text of a promise that is not a candidate, plus lowering `_schema`), it requires `allow PROMISE` in the user's own message in that turn. A rewrite whose result cannot be known (Bash and so on) also requires the words.

**State**:
- (a) Now: ○ (G2-2). The gate is built the same way as the anchor gate (D-17). expert and dual approvals are held in the fields of the retirement record. For every kind, the gate requires the user's words.
- (b) When the G stages are done: the gate was added in G2 (G2-2).
- (c) None.

### 〔D-06〕The function formulas and the 2-layer structure

**What**: what is checked is written with the 2 formulas below.
- check(promise) → check function —— given a promise, a function that checks it is made.
- check function(subject, state) → judgment —— given a subject and its state at that moment, a judgment comes out.

The subject is one of: a work product (a document, image, video, audio, sensor values), an action (an operation about to be done, or already done), a record of actions, or the script itself (a system prompt, a skill). The judgment is pass / fail for a work product, and allow / stop / ask for an action. When it is called is decided by the checkpoint (the boundary chapter, D-01).

Work runs in 2 layers. **The doing layer**: a doer (a person, an AI, a program) receives the instructions and the script, acts on tools and the environment, and makes a work product. The doer may behave probabilistically. **The checking layer**: the gates at the checkpoints, and the review of work products. A gate always returns the same judgment for the same input (deterministic). If the reviewer is probabilistic like an AI, the measures in D-18 make up for it.

**Why**: documents, AI agents, people's work and robots can be explained in the same way and checked with the same mechanism.

**State**:
- (a) Now: ○. It is implemented in the form where gates are deterministic code and AI agents behave probabilistically.
- (b) No change.
- (c) Added on 10-08 as a way of writing the formulas and the 2 layers. It is only written in this design document. There is no difference in the implementation.

### 〔D-07〕The goal tree and the progress of nodes

**What**: a goal is split into a tree of sub-goals, procedures and single actions (the root is the goal, the leaves are single actions). A promise can be attached to any node of the tree, and the depth of the node is the promise's granularity. A node has a progress (not started, in progress, achieved, failed, held). Sibling nodes have priorities and can be grouped as "all are needed" or "any one is enough". A promise's state (D-04) and a node's progress are held separately.

**Why**: so that a failure that only shows at the end of a series of actions can be traced back to the node where it should have been stopped. Promises about time order (do not repeat the same move too often; do not move on before a child is achieved) can be written as promises about how a node's progress changes.

**How it works**: for a failure found late, walk down the tree from the root, find the first node that made a wrong change (such as a child that became achieved without being checked), and take the checkpoint that judges that node's achievement as the earliest checkpoint that could have stopped it (the candidate loop, D-21).

**State**:
- (a) Now: ×.
- (b) Added in G5.
- (c) None.

### 〔D-26〕Properties of promises (priority, required, irreversible, time limit)

**What**: 4 properties a promise can have.
- **Priority and conflict**: for 2 promises that cannot both be met at the same time, meet the higher one and hold the lower one.
- **Required promises**: promises that come from laws, rules, standards or contracts. They are not retired even when the business goal changes. They are retired only when the source rule changes.
- **Irreversible failures**: for a failure that cannot be undone once it happens, do not wait for experience. Place a gate first, from prediction and from records of other people's accidents. Mutations are applied to a copy (a test environment), not to production.
- **Time limit and wobble**: split into 2 tiers: a gate that makes a fixed judgment within the time limit, and a mechanism that breaks the gate outside the time limit to check it. When a judgment wobbles, apply the same mutation repeatedly and judge by the ratio that reacted.

**Why**: so that the same way of measuring applies even to work with multiple goals (an AI agent's business work, robots).

**State**:
- (a) Now: ×.
- (b) Added in G9 (naming of conflicts in G2, D-16).
- (c) As an example of required promises, added promises that come from the law on patent documents (it is an invention, clarity, support and so on) (the document port, D-23).
