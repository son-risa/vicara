# The boundary —— the promise of the port

<!-- maynae-private: true -->

> **This is pre-filing material for a patent application. Do not take this document outside the private repo** (decision A1 of 2026-10-02).

The canonical source for item numbers and states is the table in [00_index.md](00_index.md). This chapter is written in stages S2 and S3 (as of 2026-10-08 it is a skeleton).

## Items

The promise between the core of maynae (judgments that do not depend on a product) and the side that carries it (Claude Code, AMATE and so on). The core relies only on this promise. It does not know how the carrying side is built.
The canonical source for the shape is the list of enforcement points `packages/core/promises/hook_points.json` (points, required capabilities, information received, and the binding for each product). This chapter says how to read it. It does not copy its contents.

### 〔D-01〕The promise of the port (checkpoints, information passed, where the ledger lives, how judgments are returned)

**How it is split**: a gate is built as "one judging core + a thin port for each carrying side" (decisions of 2026-09-26 and 2026-10-07).
The core is TypeScript (`packages/core/src/`). The port is, for now, a thin Python port (`plugins/vicara/hooks/*.py`, in a form covered by the contract tests' rules for gates). Moving the ports to TypeScript is done all at once in stage P3 (on 2026-10-29 the P numbers were aligned as P3 = gates, P4 = contract tests, P5 = evaluation tools).

The promise of the port has 4 parts:

1. **At which checkpoint it is called**: in maynae's words there are 13 checkpoints (before an action, after an action for success / failure, after a batch of actions, end of a turn / abnormal end, the user's message, start / end of a subagent, start / end of a session, before / after a summary). Product words (such as the names of Claude Code's hooks) are written only in the binding table.
2. **Information passed**: fixed fields for each point (for example, before an action: the kind of tool and its input; after an action: the output and its interpretation; on failure: the error and the exit value). The core reads only the field names. It does not read the product's shapes.
3. **Where the ledger lives**: promises, targets and test declarations are placed in the target repo's ledger (default `.ratchet-ledger/`, which can be changed with `ledger_dir` in `target.json`). The record of a gate's judgments is kept in the state location (`guard.jsonl` under `~/.local/state/…`), one line per call (passed calls and calls it did not look at are kept too, for the denominator).
4. **How judgments are returned**: a judgment is one of 6 words (crash, deny, idle, note, pass, skip). When it stops something, it returns the reason text from a table of texts (the language can be chosen). When the core cannot answer or crashes, it fails closed (it stops; the rule in `_base.CLOSE_ON`).

**State**: △. The table of points and bindings, the split of core and port, the 6 words and the closing rule exist. This is the first document that writes the promise of the port in one place.

**Binding for Claude Code**: the table that sorts every kind of official hook, one by one, into "used (now) / used (to add) / not used (reason)" is `bindings.claude_code` in `hook_points.json`. The canonical source for how many gates are attached to which hook is the list of gates `plugins/vicara/hooks/registry.json`. **This chapter does not write counts** (writing them makes them rot. The 2026-10-08 review found that the counts in the binding table already disagreed with the list of gates. TODO).

### 〔D-02〕Plugging into AMATE

**State**: × postponed (owner-san's decision of 2026-10-08: first finish improving maynae and syncing the design document).

**Groundwork** (`bindings.qm` in `hook_points.json`, a draft from reading qm's main line on 2026-09-28. The canonical source for the shapes is on the qm side):
- Possible by adding a port: before an action (wrapping the tool), after an action for success / failure (recording the result), end of a turn (the same place as the mechanism that keeps going toward a goal, harness-router), the user's message (checking the message), before / after a summary
- Needs research: after a batch of actions, abnormal end of a turn, start / end of a subagent, start / end of a session
- The plug-in point is harness-router (decision of 2026-09-26). Questions to a person (the addressee, the duty to answer, the record) are held by AMATE. maynae checks whether they exist and the shape of the record (decision of 2026-10-07).
