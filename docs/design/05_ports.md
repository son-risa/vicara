# Layer 3 —— ports for fields

<!-- maynae-private: true -->

> **This is pre-filing material for a patent application. Do not take this document outside the private repo** (decision A1 of 2026-10-02).

The canonical source for item numbers and states is the table in [00_index.md](00_index.md). This chapter says how the mechanisms of layers 0 to 2 are applied to each field. What changes by field is "the subject", "the checkpoints", and "the source of mutations". The way of measuring does not change.

## Items

### 〔D-22〕Gates for AI agents

**What**: Run gates at the checkpoints before and after an AI agent's actions (calling a tool, ending a reply, starting a subagent, and so on). A gate judges one or more promises and returns allow, stop, or ask. Examples: stop a command that reads a file containing secret values; stop a command that rewrites the working tree while tests are running; stop a reply that says "all" or "none" without having checked, and make it add the scope.

**Why**: AI agents act in a probabilistic way. If the stopping side is deterministic code, the same shape of failure can be stopped every time.

**How it works**: Gate function (action + state) → allow / stop / ask. How gates are tied to checkpoints is in the boundary chapter (D-01). A gate's rules are promise cards (D-03).

**State**:
- (a) Now: ○. Gates are in `plugins/vicara/hooks/`, the list is `registry.json`, and the rules are `plugins/vicara/evals/rules.json` (each is the canonical source for its own count).
- (b) Moving the ports to TypeScript is stage P3 (the P numbers were aligned on 2026-10-29 as P3 = gates, P4 = contract tests, P5 = evaluation tools).
- (c) None.

### 〔D-23〕The document port and promises about expression

**What**: A port that checks documents with a bundle of promises. The first subject is maynae's design document itself (this document), and next the patent outline. There are 2 kinds of promises. ① Promises about expression (clarity): check the content before rewording; define a word where it is first used; fit the words to the point at issue; write in order from premises to the conclusion and what it means for the reader; one meaning per word; do not bring in the writer's own history; fit the type of document; and so on. ② Promises for each kind of document: for a patent document, promises that come from the law (it is an invention, clarity, support in the specification, and so on; required promises, D-26), and promises that come from the company's goal (do not make it depend on another company's live patent (a "utilization invention" under Art. 72 of the Japan Patent Act), infringement can be found from outside, a form where one company carries out all of it, and so on).

**Why**: Failures of unclear expression lead from mixing up words (for example, calling the state where elements that support novelty are missing "saying too much") to errors in design. If we can measure the design document, we can apply the same promises to the claims written from it.

**How it works**: Check function (document, state) → pass or fail. Checks are split into ones that can be seen by a fixed procedure (words with no definition, drifting meaning of a word, support in the specification) and ones where a reader role (a person or an AI) is made to answer the main points. The latter are probabilistic, so they are backed by weights and repetition (D-18). The mutations are versions made unclear on purpose (moving the conclusion to the end, shifting words, and so on).

**State**:
- (a) Now: × (the data of our own documents' claims and ways of checking, `plugins/vicara/data/claims.json` and `checks.json`, exist).
- (b) Add it in G8.
- (c) Added examples of promises about expression and promises for patent documents. Candidates for the families of unclear expression will be made from the types on which two people's sorting agreed (TODO).

### 〔D-24〕The migration port (CardDemo)

**What**: A port that, when moving an old system to a new build, turns the business rules of the old system into promises and applies them to the migrated implementation and to spot checks. The unit of a promise is "an output field that appears on a screen or in data × a condition". Behavior that does not appear in the output is not made into a promise. The subject is CardDemo, a sample application published by AWS.

**Why**: Gaps in a migration are often found after the move. If we turn the old system's rules into promises and measure one-to-one, we can find gaps before the move. An overlap in who is in charge that remains even after rearranging the build is an overlap of promises, and an overlap that disappears is shared structure; the two can be told apart (D-13).

**State**:
- (a) Now: △. In the place for the CardDemo experiments (local `~/projects/sample-app/_run/`), there are a promise ledger and targets in the old form. It has not yet been run with maynae's runner.
- (b) In G3, align them to promise cards (recording approvals), and run them with the runner.
- (c) Added that the unit of a promise is "output field × condition".

### 〔D-25〕Mutations for a series of actions

**What**: Promises that bind a series of actions get mutations that break the scenario and the state, not a single input. 6 kinds: ① Changing the scenario (while replaying a past record in a copy, drop, swap, or repeat steps). ② Faking state (marking an unchecked node as achieved, and so on). ③ An outside failure at a chosen time (make a tool fail at a chosen move). ④ The goal changing midway. ⑤ Goals colliding at the same time. ⑥ A spot check at a handoff. Each one picks one promise to aim at and is measured one-to-one.

**Why**: Promises about steps and order cannot be checked just by breaking one action.

**State**:
- (a) Now: ×.
- (b) Add it in G6.
- (c) The conversation records used for mutations are limited to records after the external collection job (decision of 10-08).

### 〔D-27〕Asking people

**What**: A mechanism where the computer side asks people questions. The trigger for a question is found from the shape of the work record. A question has an addressee and whether answering is required. It records asked, answered, not answered, and stopped. The default is to stay silent.

**Why**: To draw out people's insights (material for promise candidates) without putting too much burden on them.

**State**:
- (a) Now: ×.
- (b) AMATE holds it (decision of 2026-10-07). maynae inspects whether there are questions and the form of the record.
- (c) Bundling into AMATE is put off (decision of 2026-10-08; boundary chapter D-02).
