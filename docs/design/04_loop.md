# Layer 2 —— the candidate loop

<!-- maynae-private: true -->

> **This is pre-filing material for a patent application. Do not take this document outside the private repo** (decision A1 of 2026-10-02).

The canonical source for item numbers and states is the table in [00_index.md](00_index.md). This chapter says where promise candidates come from and how we adopt them. The measuring core (chapter 03) "measures the current bundle". The candidate loop "grows the bundle".

Words in this chapter:
- **Experience**: the material for promise candidates. What is happening now (present), and what has happened or what people know (past).
- **Cell**: one box in the table "slice of the subject × way of checking".
- **Family**: a group of failures with the same shape (when a second case appears, we make a family). **Tactic**: the way to fix or stop each family. Both live in the theory documents `plugins/vicara/skills/skill-ops/docs/` and in the ledgers `plugins/vicara/data/`.

## Items

### 〔D-19〕The input of experience

**What**: The material for promise candidates is a goal (required) and experience. Experience has 4 sources. ① Records of the judgments taken at checkpoints (present). ② Failure records written by people, and outside records (court cases, notices from examiners, accident reports, and so on) (past). ③ Lists drawn from forecasts, standards, or templates. ④ Behavior read from existing work products (code, running systems).

**Why**: Without a goal, we cannot decide what is a failure and what is a result. Present experience does not come in unless there is a record of judgments.

**How it works**: A gate leaves one line in the judgment record each time it runs (also for times it passed, and times it did not look, because these are the denominator of the rates; boundary chapter D-01). Experience that people write comes in from one place in the conversation.

**State**:
- (a) Now: △. The judgment record (`guard.jsonl` in the state location) and the ledger of failure types (`plugins/vicara/data/families.json`) exist. For ④, there is a drafting reader that uses no tools (subagent `drafter`), and a harness that matches the drafts against a person's items and counts them (`packages/core/bin/draft-report.ts`). We first tried this on one CardDemo program (CBTRN03C) (2026-10-13).
  - How to make the task text (④): The material (the code body and the copybooks) is embedded in the body of the task text, with file names and line numbers. The reader cannot use tools, so it cannot read anything outside the material (the person's answer). We make it write each basis as "file, line number, and the text of that line", and the harness checks that this is inside the material. Things close to the answer (promise cards, tests, the correct output, the fixed version, the migrated version, the name of the case folder, the mutations, how the cells are filled) are not put in the material. The way of asking changes for each reader (two subagents given the same task text miss the same places).
  - How to hide things when matching (④): Candidates and the person's items are reduced to the text only, their IDs are hidden, their order is shuffled, and the key of the mapping is written before matching. The ending characters and the length are also made the same (in the first trial, the source could be told apart just by whether the sentence ended with "。"). The line in the task text "do not fill in with knowledge that is not in the material" may keep the reader away from ways of expressing things that need knowledge from outside the material (in the first trial, there is no example of this yet). Items that were not picked up are counted in groups: "could not be read", "cannot be known without running it", "different way of expressing", and "different granularity" (the reader wrote as separate items what the person had put together as one).
- (b) In G4, put the 4 sources into the same cells.
- (c) A conversation pattern for gathering families from people's remarks (the conversation template for collecting tactics). TODO.

### 〔D-20〕Cells, and computing the empty cells

**What**: One axis of the cells is the slice of the subject (for an action, the slices from when the material for the judgment is ready until it can no longer be fixed; for a work product, slices by part or by business meaning). The other axis is the way of checking (refuse, record and compare, separate and isolate, test before shipping, and so on) or the kind of breakage. Both are finite sets decided by the subject. Failure types have no fixed number, so they are not an axis; they are the content of the cells. An empty cell (a cell where no promise known to work has been placed yet) becomes a candidate for the next promise.

**Why**: In any field, a finite set of cells lets us narrow down "where to add next". A person makes the final decision on what to add. The computer shows the place.

**State**:
- (a) Now: △. The axis data for AI agents exists (enforcement points `enforcement.json`, mechanisms `mechanisms.json`, patterns `patterns.json`, all in `plugins/vicara/data/`). There is no computation of empty cells.
- (b) In G4, add axes for each field and the computation of empty cells.
- (c) None.

### 〔D-21〕Adopting or rejecting candidates, and pairing retirement with addition

**What**: A candidate is adopted only when it meets the conditions of chapter 03's way of measuring (make a mutation for each promise, and check that only the aimed promise reacts). For candidates that are rejected, the reason is also kept (a decision not to add). When the goal changes, a promise is changed by a pair of retirement and addition. The mutations of the retired promise are applied again to the new bundle, to check whether a successor reacts, or whether it is fine that none reacts. A failure found late is traced back through the judgment record and put in the cell of the earliest checkpoint that could have stopped it (if there is a goal tree, go down the tree to the first node that went wrong, D-07).

**Why**: By not quietly undoing an adopted promise (a ratchet), the bundle moves toward being enough over time.

**State**:
- (a) Now: △. The candidate ledger (`plugins/vicara/data/candidates.json`) and the retirement form for promise cards (D-05) exist. The flow that adopts or rejects by measuring, and the re-application at retirement, do not exist.
- (b) Add them in G2 (re-application at retirement) and G4 (adopting or rejecting candidates).
- (c) None.

### 〔D-32〕Records and advice for the review loop

**What**: Add 4 fields to the review record (`review/<tree key>.json` in the state location). A tool counts the rounds and advises whether to go on to the next round.
- `follows`: which finding of which earlier record this branch fixes (`[{key, finding}]`). The side that writes the request letter writes it, and the reviewer copies it into the record. A round started by CI going red after a round that closed with no findings writes `{key, cause: "ci"}` instead of a finding (2026-12-05, amate PR #499): the chain and its count are kept, and neither emptying `follows` nor adding a finding to the old record is needed.
- `findings`: for each finding, `id`, `file`, `find` (the literal text of that line; a list if it spans 2 places), `kind`, `evidence`.
- `scope`: needed only in round 1. The files to protect, and who can make input by which route.
- `base`: needed if there are findings. The merge base with the main line at the time the record is written (`git merge-base origin/main <sha>`). After the merge, the merge base becomes the record's sha itself and the commits of this PR disappear, so we write it down so that the advice is the same whenever it is looked up.

`kind` has 3 values. repair: one can show a wrong output produced from an input inside the protected scope. insurance: a guard against a tampering one can imagine (inputs outside the scope also go here). unpinned: deleting that line turns no test and no target red (the code is correct for now).

**Why**: AMATE's PR #274 took 7 rounds of review. From round 2 on, the fixes were for insurance, and the findings of rounds 5 and 6 were all about code added in earlier rounds. The policy decided on 09-26 (③ separate repair from insurance, ⑤ shrink if it is about what the earlier round added) was only in memory, and did not work. If rounds are grouped by PR, a loop that comes back on another branch or another PR cannot be seen (#124→#125, #126→#127).

**How it works**: The entry `review-rounds.ts --key <key>` counts the rounds by the longest chain of `follows`. It finds each finding's line by its literal text in the tree of the record's sha, and uses git blame to get the commit that last touched that line. If that commit lies between the record's `base` and the current record's sha, it is a commit of this PR. Among those, the ones that are also after the sha of the follows record are prior_round, the rest are this_pr, and if it is not in this PR it is base. A commit of another PR that entered the main line between rounds is base, even if it is after the sha of the follows record, because it is not in this PR (this rule came from a repair finding in review: on a branch that fixes, later, findings sent to stocktaking, such commits from other PRs pile up the further the main line moves). For the advice, apply the following table from the top and take the first row that matches.
1. 0 findings → closed
2. Even one repair → go on
3. Even one unpinned in this_pr → go on (in a fixing branch, the whole diff is a fix of the earlier round, so this appears only in round 1)
4. All are unpinned in prior_round → stop and send to stocktaking (TODO)
5. All are insurance → stop (if you do it, do it in another PR)
6. All are prior_round → shrink
7. None of these → stop

`--check <file>` inspects the fields before the record is written (the literal text is on exactly 1 line of the tree of the record's sha, kind, non-empty evidence, the record that follows points to exists, scope in round 1).

**Limits**:
- The tool does not check the boundary of repair (whether it can be shown). A person reads the text written in evidence. A finding that was only found by reading becomes insurance (if the reviewer wants to write repair, they must show it).
- The location is git blame's answer, so a commit that only moved a line is also counted as "touched".
- Even if a gate stops on whether the advice line is present, what it can check is only that the writer saw the advice, not that they actually shrank.
- The loop that starts subagents (the gatekeeper starts an Agent) and the loop of letters and doorbells (maynae and the reviewer) pass through different gates. The first is covered by peer-guard; the second only when pr-guard reads the record.

**State**:
- (a) Now: ○ (2026-10-11). Record fields, the inspection, rounds, locations, the advice table, and the entry. Tests are in `packages/core/test/test_review_rounds.ts`.
- (b) None (added by A, B, and branch 3).
- Branch 3 (2026-10-11): The loop of letters and doorbells does not start the gatekeeper, so the landing gates (pr-guard's `gh pr create`, `ready`, `merge`) read the review record of the current tree. If the record is in the new form (with findings) and kind: repair is left, it stops (meaning "fix it first"). Whether to stop is decided only from the record's JSON, without git or the core (because if the tool fails at a landing gate, the landing itself stops). The way out is `allow REPAIR` outside a quote (looked at after the record is read; kept apart in the ledger from `allow NOREVIEW`, which is for when there is no record), and the ids of the repairs let through are left in the ledger. When letting it through, the round, the advice, and the counts by kind are copied to the `reviewed` row of the ledger. If the tool fails, `x_round_error` is set.
- How branch 3 counts: the number of landings is counted by the `reviewed` rows in the ledger. `allow_repair` is a marker (one landing gives 2 rows, `allow_repair` and `reviewed`; the same form as the promotion gate). When a record with repairs left is passed by `allow NOREVIEW`, the repair ids are also copied to the `allow_noreview` row. For a record whose findings is not a list, `malformed` is copied to `x_findings`. The wait for the tool is 5 seconds (because the dispatch that runs the gates together cuts off each gate at 10 seconds, and a gate that is cut off is treated as not stopping the call; rule 11 is the same).
- Limits of branch 3: the reviewer writes kind, so writing a repair as insurance passes. There is one record file per key and anyone may write it, so writing over it with a record without repairs under the same key passes (this can be counted by picking up, in the ledger, landings that passed under the same key after repair_left). On machines with an old node, rule 11 stops with a tool failure every time FOLLOWS is written, and allow ROUND does not get through it either (the way out is to fix node, or to not write FOLLOWS and rely on the gatekeeper's reading).
- B (2026-10-11): If the task text for starting the gatekeeper has `FOLLOWS: <key of the earlier round's record>`, rule 11 of peer-guard passes that record through the tool, and stops the start unless the advice is "go on" (the gatekeeper is a cheap subagent, so this is checked before the cost exit). A line `allow ROUND: <reason>` lets it through, and the reason is left in the ledger (the writer could write it themselves; on 2026-10-22 this was changed to "only the user", below). It stops when the record does not exist, when a field has an error (it does not read the tool's rc; it looks at problems), or when the record's commit is not in the working tree. In a place with no core (packages/core), it lets it through and writes `core: missing`. The gatekeeper, in stage 1, asks for `SCOPE:` in round 1 of a review of a change, and `FOLLOWS:` in a re-review of a fix of the earlier round, and may read the location of review records.
- Only the user sets the limit on rounds (2026-10-22, owner-san: "The limit on review rounds belongs to the user, not the AI. In AMATE, only the owner can set it."): The stop from rule 11's advice can be got through only when the user's own words at the head of that turn (the same lastUserText as allow PROMISE) contain `allow ROUND`. The text after it is taken as the reason, and `by: user` is left in the ledger. Words inside task texts, letters, tool output, other sessions, or automatic notices are not counted. The conversation record is read by the tool that counts rounds (`--transcript` of review-rounds.ts). Limit: it has no limit number per kind of work (maynae's rule 11 stops by the advice table, not by a number; kinds and numbers are held by AMATE's gates).
- On and off (2026-10-22, owner-san: "You may put switching the round limit on and off into maynae's gate (rule 11 of peer-guard)."): On a branch where the user themselves wrote `ROUND off [branch name or #PR]` at the head of a line in their words at the head of a turn, the advice stop is skipped across turns until `ROUND on`, and each time `round_off` and `by: user` are left in the ledger. It keeps no state file. Only when the advice stops does it read the whole conversation record, 1 MB at a time (only lines containing `ROUND`, checking each line with lastUserText to see if it is the user's words; if it cannot read it, the gate stops). The branch it applies to is not judged from the gate's cwd. It is judged by whether the commit of the earlier round's record is on that branch (or on origin's branch of the same name). A #PR is resolved to its head branch by `gh pr view --repo <origin>` (without passing it, on a fork it looked up the same number upstream; 2026-10-29, amate). If there is no origin, or it cannot be resolved, it does not take effect (the stopping side). If what follows is not a name, as in `ROUND on。`, it is read as applying to no particular branch (all branches). Limits: on and off work only inside that conversation record (they do not carry over to another conversation). The main agent can append to the conversation record file with Bash, and appended lines work across turns (allow PROMISE works only for that turn, so this gap is specific to on and off). A `ROUND off` at the head of a line of pasted text is also counted as the user's words.
- The form of the task text (2026-10-22, rule 12 of peer-guard): If the task text has a `SCOPE:` or `FOLLOWS:` line, then before starting the gatekeeper or a subagent, it stops if any of these hold: there is no `FIRST:` line (1 to 10 files to look at first), a diff chunk is pasted (lines `diff --git`, `@@ -n +m`, `--- a/`, `+++ b/`), or it is over 4000 characters (`MAYNAE_TASK_MAX_CHARS`). The character limit was decided because of 2057 starts with SCOPE on amate over 7 days, 21 (about 1%) were over it. Limits: reviews that do not write `SCOPE:` or `FOLLOWS:` are not bound (stage 1 of the gatekeeper asks for them). It does not check whether the `FIRST:` files are in the diff. The number of subagents per PR is not counted by machine; it is decided by the depth table in review-checklist (owner-san's decision). Whether it works is checked by comparing before and after in both quantity and quality (owner-san's condition "if quality drops it defeats the purpose, so measure quality too", via amate): quantity is the context and the number of tool calls per subagent; quality is the number of findings per review round of a PR, and the number of misses (findings that first appeared in a later round or in a fix after the merge). If quantity goes down but misses go up, loosen the rule or go back to the earlier number of subagents.
- Limits of B: if `FOLLOWS:` is not written, the machine does not bind, and we rely on the gatekeeper's reading. It does not check whether the `FOLLOWS:` key is tied to the current change (writing an unrelated "go on" record passes; the hook does not know the HEAD under review). It does not work on a loop that has no flow of writing a record with the new fields after each round (AMATE's current loop).
- (c) From AMATE's request (10-11), and 3 opinions from reviewers (use follows as the key of a round; separate location from cause; make unpinned the third kind; point by literal text; apply the table from the top).
