# The task text for a review (what the gatekeeper reads)

Copy the block, fill every line, and pass it as the task text. The gatekeeper (`agents/gatekeeper.md`) stops a task
that has no proposition, mixes several points, or lacks `SCOPE:` / `FOLLOWS:`; peer-guard rule 12 also stops a pasted diff
and a task over 4000 characters. Filling this in first saves the round trip (PR #370 of amate-dev: two NO_LAUNCH, about 67k tokens).

```
CLAIM: <one sentence that can be true, false, or undecidable — one point only, no design lens in it>
OBJECT: <repo> @ <sha>, <the files or the function the claim is about>
SCOPE: <round 1 only> files to protect: <...>; who can make the input, by which path: <...>
FOLLOWS: <round 2 and later only> <key of the previous round's record>
FIRST: <1–10 files to look at first>
DIFF: git diff --stat <base>...<sha>; the full diff is in <path of a diff file> (do not paste it here)
I ALREADY KNOW: <what you checked yourself, with file:line; write "nothing" if nothing>
```

## Lines to leave out

- `SCOPE:` from round 2 on (`FOLLOWS:` replaces it). `FOLLOWS:` in round 1.
- `FOLLOWS:` for a document without a commit (a handoff letter, a draft): it has no record key. `SCOPE:` is still needed.

## One point per task

- "It is correct **and** hits none of the N lenses" is two tasks: the claim first; each design lens after the triage, one agent per lens.
- "Should it go in?" has no truth value: the gatekeeper will not launch it. Ask what must be true for it to go in.

## After the review

Write the record in one command (the key, the sha, the merge base and the changed files come from git; the fields are checked before writing):

```
node packages/core/bin/review-record.ts --by "<who read it>" --inputs "<what was read>" --findings findings.json   # or --none
node packages/core/bin/review-record.ts ... --follows <previous key>:<finding id>                                  # round 2 and later
```

`findings.json` is a list of `{id, file, find, kind, evidence}`; `kind` is `repair`, `insurance` or `unpinned`, and `find` must sit on
exactly one line of the file at HEAD. The command prints the round and the advice from `review-rounds.ts`.
