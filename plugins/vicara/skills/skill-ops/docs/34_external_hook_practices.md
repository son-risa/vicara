# 34. Matching against outside hook practices (2026-08-27)

**On the user's instruction, we matched the 6 hook implementation points an outside article lists against our 18.**

```
Source  Lifehacker Japan editorial team (ライフハッカー・ジャパン編集部)
        original "5 Claude Code hooks that stop costly mistakes before they leave the terminal"
        MakeUseOf
        https://news.yahoo.co.jp/articles/aa9136a5a638d4beaf34c3cb8435c69cc937701d
        (4 pages in all. **All 4 pages were fetched and read**)
```

**Search scope**: **this whole repository** (**245 files**, excluding `node_modules`)
+ `<home>/.claude/settings*.json` + `<home>/.claude/plugins/`

---

## 34.1 Result —— **2 of the 6 points were present, and 1 was added**

| Article's point | Before matching | Now |
| --- | --- | --- |
| ① Block dangerous actions in advance | Absent | **Absent** (§34.4) |
| ② **Protect environment variables and secrets** | **Absent. 0 places in all** | **○ added `secret-guard.py`** |
| ③ force push / Git disasters | **○ thicker than the article (8 kinds)** | ○ |
| ④ Refuse destructive SQL | Absent | **Absent** (not needed, since we touch no DB) |
| ⑤ Consistency of package manager and CI settings | Absent | **Absent** (no matching configuration) |
| ⑥ Commit the settings and distribute them | **○ (once misreported as "absent")** | ○ |

---

## 34.2 ③ is thicker than the article —— **the axis of division differs**

```
article  `push --force` / pushing directly to main / `reset --hard`
ours     **8 kinds**
  deny_commit_on_trunk        a commit on main
  deny_merged_branch          work on an already-merged branch
  deny_discard_uncommitted    discarding uncommitted work
  **deny_push_unchecked**     a push that has not passed CI locally
  **deny_push_ci_running**    a push while CI is running
  **deny_push_held**          ending while holding commits that have not been pushed
  deny_push_merged_branch     a push to an already-merged branch
  deny_run_in_progress        moving the version during a run
```

**The article divides by "what it breaks"; we divide by "when it breaks (the order of steps)".**
**The 3 in bold have no counterpart in the article.** All of them bind "the preparation before something breaks".

---

## 34.3 The misreport on ⑥ —— **we once wrote "absent". We withdrew it**

```
first report  "Neither `.claude/` nor `settings.json` is in the repository.
               The hooks only work on this terminal"  → **wrong**
cause         the search scope was only `plugins/vicara/hooks/*.py`
              (**a mechanism stopped it with "write where you searched"**)
```

**Where they actually were, found by widening the search**

```
hooks in `<home>/.claude/settings.json`  → **0** (we do not use the article's method)
actually:
  `./.claude-plugin`
  `./plugins/vicara/.claude-plugin/plugin.json`
  **`./plugins/vicara/hooks/hooks.json`**   ← **inside the repository**

marketplace source = **directory: the root of this repository** (where the repository was placed)
enabledPlugins     = **`ratchet@private-skills`**
```

**It was already satisfied in a form one level above the article's "commit settings.json" (a plugin).**

**Grounds that what runs is the working tree, not a copy**:
`<home>/.claude/plugins/cache/private-skills/ratchet/0.8.0` **does not exist**.
And on the same day, **we stepped 4 times on false fires caused by `WRITES` written in the working tree.**

---

## 34.4 What we did not add, and why

```
**①** dangerous actions (`rm -rf` / `sudo` / `chmod`)
      → **the scope is too broad.** They should be judged case by case; in bulk, false fires win
      → `run-guard`'s `WRITES` watched them **only during a mutation run** (removed on 2026-11-20: the mutation run now works on its own copy of the tree)
**④** destructive SQL
      → **we do not touch a single DB.** There is no cell to fill
**⑤** package manager and CI settings
      → there is no configuration equivalent to `pnpm-lock`. The CI settings are
        **already bound by the stages of `ci_local.mts` and by the contract test**
```

**Write "absent" and "not needed" separately.** If they are mixed, later you cannot read why a cell is unfilled.

---

## 34.5 ②, which we added —— **there is 1 point where we differ from the article**

```
article  stops **writes** (looks at the file path of Edit/Write)
ours     **also stops reads**

  write  the file breaks. **It can be undone**
  read   the value **enters the conversation record**. **It cannot be undone**
```

**For a long-running agent, the latter weighs more.**

**We decided after measuring the estimate of false fires.**

```
the whole repository (245 files)                       **0**
**the collection side (the reputation collection workspace)**  **0**
`<home>/.ssh`                                          **4 keys** (the `id_ed25519` family)
→ **what it stops does not appear even once in normal work.** So it stops both reads and writes
```

**We checked 12 cases by feeding inputs, and fixed them with 13 contract-test checks** (the manners of `docs/32`).
**Public keys (`.pub`) and templates (`.example` / `.sample`) are let through.**
The escape hatch is `allow SECRET`, written by the user in their own message in this turn (the word inside the command does not count). **Using it leaves a record in the ledger.**

---

## 34.6 The difference in direction this matching revealed

```
**article**   stops **the dangers of the tool itself**
              secrets leak / a DB disappears / history vanishes with force push

**ours**      stops **the correctness of what was said**
              of the **476** stops, **67%** are "discipline of claims"
              (claiming completeness from cut output / not writing the scope searched /
                running only part and saying "it passed")
```

**The same tool (hooks), looking at different families.**

**This difference is not a defect.** But **a cell that is "needed but absent", like ②,
would not have been found without matching against outside practice.**
It is the **2nd case**, following what `docs/33` §13 wrote: "**the first time an outside case pointed to a hole in our mechanisms**".

---

## 34.7 Limits (**written first**)

```
**the article is 5 points + talk of distribution**, not a complete survey of hook design
**for ① "dangerous actions", only the article's 1st page could be fetched** (summary only)
**② can only tell by name.** A `notes.txt` with a key inside is not stopped
**environment variables themselves** (`echo $AWS_SECRET_KEY`) are not looked at. Another means is needed
```


---

# 35. **Unwrap first, then match** (2026-08-27. From qm's `command-policy.ts`)

**We traced this from the user's remark, "in qm I think we built the guards on the semantics of operations".**

**Search scope**: **qm's whole repository** (excluding `node_modules`) / all letters / all 2,440 records.
**At first we could not find it** —— because we searched for a shell-parsing library.
**qm's is handwritten.**

```
`src/policy/command-policy.ts`  **1,355 lines**
  `scanShell` / `shellPipelines` / `splitWrittenHeredocs` /
  `segmentShellPayloads` / `segmentConsumesShellStdin` /
  `splitStringPayload` / `wordSplitEffect` / `scanCommand` (**recursive at depth ≤ 8**)
```

## 35.1 **"Judge by semantics" is only half right** (qm's account)

```
the rules themselves   `rule.pattern` + `compileSafeRegex` → **still regular expressions**
what is semantic       **the normalization before matching**
                       **unwrap the command fully** into "the shapes of meaning it can take", then match the rules against each one

→ **not "we stopped using regular expressions" but "we changed what is matched, from the spelling to the shape of meaning"**
```

## 35.2 Today's 5 false fires are **all explained by this**

```
`2>&1` / `2>/dev/null`       **read a redirect as "a write target"**
`grep "rm -rf"`              **read a word inside quotes as "a command"**
`python3 - <<PY` (analysis)  **read a heredoc as "an edit"**
```

**All 5 were read-only commands.**

## 35.3 We brought `run-guard` toward that shape

```
**word judgment**    split with `shlex`, and look **only at the head of each segment (the command position)**
**shape judgment**   redirects and heredocs **stay as regular expressions**
                     (`shlex` is a tokenizer and returns `>` as an ordinary word.
                       in 11 measured cases it got **10/11**; the one it missed was `echo x > file`)
**unwrapping stage** take out the contents of `bash -c "..."` / `eval "..."` and
                     **match them against the same judgment again** (**depth ≤ 8**. Same as qm)
**when unreadable**  `shlex` raises `ValueError` → **leave `run_unparsable` and let it through**
                     (do not stop on a guess)
```

## 35.4 **We made the same hole once ourselves**

**We reproduced on our side the hole that qm's arm found.**

```
`BASH -c "..."` → `executable = "BASH"` → does not match the list → **the contents are not taken out**
**macOS does not distinguish case in file names**, so `/bin/bash` runs even for `BASH` (measured)

qm's implementation  of the **13 places** that take out the executable name, **8 lowercase it**
                     **5 do not** (231 / 532 / 604 / 809 / 842)
                     none of the **28 call sites** lowercase it either
                     **0 of 83 tests exercise case**
```

**On our side, before the unwrapping stage was added, `BASH -c "rm -rf x"` got through.**
**The same shape was held independently by 2 implementations, on the same day.**

**Our view of the fix** (passed to qm): **gather it into 1 function, `executableName(word)`.**
Because 13 places write the same expression, **a form where only one side gets fixed occurs structurally** ——
exactly the **"one thing, many shapes"** that qm itself lists (1 of the 5 root causes in `why_so_many_incidents`).

## 35.5 Verification

```
fed inputs     **15 cases** (7 read-only / 8 writing) → with the unwrapping stage, **10/10**
contract test  **+6 checks** (uppercase / with a path / nested / `eval` / contents read-only / a word inside quotes)
```
