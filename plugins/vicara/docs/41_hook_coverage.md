# 41. Coverage of hook events —— how much of "the denominator of improvement" is missing (2026-09-14)

**The user's question**: if a large number of events are left unwired, then the **denominator of improvement feedback**
is missing by that much, isn't it? How does it affect **automatic discovery of families and tactics**, **the structure of agents**,
and **extension to codex**? **How essential is it?**
And if "**7 is enough (sufficient)**" can be measured from past logs, measure it.

**The conclusion first.**

```
① The number of "events that exist" **changes to 33 / 25 / 10 depending on what it is counted with**.
   And **the ledger refuted the two narrow ones** (12,749 lines appear for an event that should not exist).
② "ratchet wires 9 events" is **inaccurate**. There are 9 keys, but **only 5 have tools behind them**.
③ Of the 404,834 ledger lines, **the 2,647 lines that actually stopped appear in only 3 events.**
   → **The denominator of improvement is not 33, 9 or 5, but effectively 3.**
④ The 33 events **fall only into E1–E6. E7 (design point) gets 0.**
   → **The 7 enforcement points do not come out of the environment's events.**
⑤ "7 is enough (sufficient)" **cannot be measured**. What could be measured were 2 other things (§41.5).
```

---

## 41.0 Scope —— what was looked at, and what was not

```
Distribution  `~/.local/share/claude/versions/2.1.267` (**only 1**. 200,489,184 bytes)
              Method: **full scan** with `strings -n 6` (357,360 lines)
              **The other versions (2.1.259 / .260 / .266 are in the same place) were not opened.**
              **The other PC (mypc) was not looked at either.**
Ledger        `~/.local/state/peer-review/guard.jsonl`  **404,834 lines**
              **It grows while things run**, so **one copy was taken first, then everything was counted**
              (`ledger.snap`. 2026-09-14 11:3x). **0 broken lines. 10 lines without an `event` field.**
Wiring        **all of** `plugins/vicara/hooks/hooks.json` (keys) and `registry.json` (tools)
codex         the official docs `https://learn.chatgpt.com/docs/hooks` **only**.
              **The codex CLI was not installed. Nothing was checked by running it.**
```

**Not measured**: **whether the 33 events actually fire**. `strings` only shows that the spelling exists.
**What happens in the 24 unwired events** (they are not wired, so there is not a single line of record).

---

## 41.1 "Events that exist" change with the yardstick —— and the narrow 2 were refuted

**Three ways of counting were applied to the same single distribution.**

```
① full scan of spellings (`strings`)                     **33**
② names of executing functions (`execute…Hooks`)         **25**
③ the description table embedded in the distribution (`### Hook Events`) **10**

Inclusion  **③ ⊂ ② ⊂ ①** (measured. 10 are in all three)
```

**Up to here, "① is the upper bound, ③ is a sure lower bound" would do. It did not.**

```
② **has no `SubagentStop`** (`executeSubagentStopHooks` does not exist)
③ **has neither `SubagentStop` nor `SessionEnd`**

Yet the ledger has **12,749 lines of `SubagentStop`**. **44 of them actually stopped.**
```

→ **Both ② and ③ miss events that fire. They cannot be used as evidence of "absent".**
→ It is as the independent review pointed out ——
  **for a claim of "present", `strings` is an upper bound; for a claim of "absent", it is a lower bound.**
→ The wording is **"not among the 33 names picked up (names built dynamically cannot be picked up)"**.
  **Do not write "that event does not exist".**

**This is the 10th example of family `N-104` 「何で絞るかで、見えるものが決まる」 ("what you narrow by decides what you see")**.
What is new here is that **a record from another line (the ledger) refuted the error of the narrow yardstick**.

---

## 41.2 ratchet's wiring is 5, not 9 —— **4 are connected to empty tools**

**`hooks.json` has 9 keys. All of them point to `dispatch.py`.**
**Counting the `registry.json` that `dispatch.py` reads, only 5 had tools.**

| Event              | key in `hooks.json` | tools in `registry.json` | ledger lines |
| --- | :---: | ---: | ---: |
| `PreToolUse` | ○ | 15 | 286,657 |
| `Stop` | ○ | 10 | 58,378 |
| `PostToolUse` | ○ | 7 | 46,899 |
| `SubagentStop` | ○ | 4 | 12,749 |
| `UserPromptSubmit` | ○ | 2 | 141 |
| `SessionStart` | ○ | **0** | **0** |
| `SessionEnd` | ○ | **0** | **0** |
| `PreCompact` | ○ | **0** | **0** |
| `Notification` | ○ | **0** | **0** |
| **Total** | **9** | **38** | **404,824** |

**The three numbers match exactly** ——
**5 with tools = 5 appearing in the ledger** (excluding the 10 lines without an `event` field).
**The 4 with 0 tools have not a single line in the ledger either.**

→ **The phrase "wires 9 events" over-declared by 4 on our side.**
  Putting a key in `hooks.json` and having a tool that judges are **different things**.
→ **We have been writing "24 are unwired", but the correct number is 28** (33 − 5).

**This is not `I-42` (as copies multiply, one goes stale)** (2026-09-14. The independent review's distinction):

```
`I-42`     **the same thing has several names** (copies drift)
This time  **one name points to two things** ("wired" = key placed / tool present)
```

**It was not that copies drifted; the predicate was not decided**, so **the counted set disagreed with the name.**
→ **This is on the side of `N-103` (a number is not settled until the unit is decided).**
  Had we first asked **"is the window we name the same as the window we counted?"**, it would not have happened.

(**Writing the ledger as 6 kinds earlier was also inaccurate** —— `PreToolUse/body` and `PreToolUse/payload` are
labels for breakdowns of `PreToolUse`, not event names. **There are 5 event names.**)

---

## 41.3 Cross-check against the 12 events of the codex CLI

**The official docs list 12 events.**

```
SessionStart  SessionEnd  SubagentStart  SubagentStop  PreToolUse  PermissionRequest
PostToolUse   PreCompact  PostCompact    UserPromptSubmit  Stop  Interrupt

Location  `~/.codex/hooks.json` or `[hooks]` in `config.toml`. A per-repository `.codex/` also works.
          Can be bundled in a plugin. **Unmanaged hooks need a trust confirmation.**
Status    **Experimental**. Does not work on Windows. **First appeared in v0.114.**
```

**Overlaid with ratchet's 9 keys** (as counted then; `SubagentStart` was wired on 2026-12-30, to hand text to a starting body, not to stop it):

```
Of the 9, also in codex         **8** —— all except Notification
Of the 9, not in codex          **1** —— `Notification`
In codex, unwired in ratchet    **4** —— `PermissionRequest` `SubagentStart` `PostCompact` `Interrupt`
   of which Claude Code also has the name **3**
   **codex only: 1 —— `Interrupt` (not among the 33)**
Claude Code only                **22**
```

→ **The outlook for porting is better than expected.**
  **8 of the 9 keys are also in codex**, and moreover
  **the 2 that ratchet wants next (`PermissionRequest` and `SubagentStart`) are in both environments.**
→ **But only the "names" overlap.** The shape of the JSON passed in
  and the way of stopping (the format of the return value) have **not been checked at all.**
  **"8 exist" is not "8 work".**

**`Interrupt` (the user interrupted) exists only in codex.**
It corresponds to **E5 exit point**, but **Claude Code has no counterpart** (the spelling is not among the 33).

---

## 41.4 Assigning the 33 events to enforcement points E1–E7

**The assignment below is a judgment, not a measurement.** (The meaning of event names was only read from the docs;
what is actually passed in was not checked.)

| Enforcement point | Name                         | events (of 33) | 9 keys | **5 tools** | codex 12 | 36 tactics |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| E1 | 入場点 (entry point) | 6 | 1 | **0** | 2 | 7 |
| E2 | 呼び出し点 (call point) | 6 | 2 | **2** | 3 | 4 |
| E3 | 受け渡し点 (handover point) | 8 | 3 | **2** | 4 | 8 |
| E4 | 提出点 (submission point) | 3 | 1 | **0** | 0 | 3 |
| E5 | 終了点 (exit point) | 4 | 2 | **1** | 2 | 7 |
| E6 | 配布点 (distribution point) | 6 | 0 | **0** | 0 | 6 |
| E7 | 設計点 (design point) | **0** | 0 | **0** | 0 | 1 |
| **Total** | | **33** | **9** | **5** | **11** | **36** |

**What is in the assignment**

```
E1  SessionStart  SubagentStart  Setup  InstructionsLoaded  TaskCreated  WorktreeCreate
E2  PreToolUse  PostToolUse  PostToolUseFailure  PostToolBatch  PermissionRequest  PermissionDenied
E3  SubagentStop  PreCompact  PostCompact  UserPromptSubmit  UserPromptExpansion
    Elicitation  ElicitationResult  TaskCompleted
E4  FileChanged  MessageDisplay  Notification
E5  Stop  StopFailure  SessionEnd  TeammateIdle
E6  ConfigChange  PreModelSwitch  PostModelSwitch  CwdChanged  DirectoryAdded  WorktreeRemove
E7  (none)
```

**Three things that can be read**

```
① **Not a single event corresponds to E7.**
   The design point applies "**before running**". **The environment's events only fire after running starts.**
   → **That the main force of E7 is a body (`blind-reader`) and not a hook was not a substitute but a necessity.**
   → **7 cannot be made by regrouping the set of events. One axis came from outside the events.**
   **Stop here.** We **cannot** go as far as "therefore 7 was not derived from events"
   (2026-09-14. The independent review pointed out that this is too strong) —— **other origins are not ruled out**
   (6 from events + 1 added independently / 7 made after looking at the events and noticing a gap, etc.).
   **For our conclusion, the weaker one suffices.**

② **There are 4 enforcement points with 0 tools** —— **E1, E4, E6, E7.**
   This **matched** what the `seam` field of `enforcement.json` already says:
     E1 「代用 `PreToolUse`(`Agent`)（`SubagentStart` は在るが未配線）」 (substitute; present but unwired)
     E4 「**直接対応が無い。代用 `PreToolUse`(`Bash`)** —— `gh pr create` の字面」 (no direct counterpart)
     E6 「**直接対応が無い。代用 `PreToolUse`(`Bash`)** —— `git push` の字面」 (no direct counterpart)
   → **3 of the 7 axes are substituted by reading the surface text of `PreToolUse`.**
   → **This is where `N-106` 「許可名簿は、シェルの文字列に対しては閉じない」 ("an allowlist does not close over shell strings") applies.**

③ **In codex, E4 and E6 stay at 0** (`PreToolUse` exists, so the surface-text substitute is equally possible).
```

---

## 41.5 「7 つで足りる（十分）」 ("7 is enough (sufficient)") cannot be measured —— 2 things could be measured

**What cannot be measured comes first.**

```
Cannot show  **that axis is needed** (necessary)   —— no world with one axis removed was run
Cannot show  **7 is enough** (sufficient)          —— that "a failure needing an 8th" has not appeared
                                                     **only means it has not appeared**; it is no evidence of absence
```

**Two things could be measured.**

### ① **「遊んでいる軸は無い（冗長でない）」 ("no axis is idle (not redundant)")**

```
確認: `node --input-type=module -e "const T=await import('./plugins/vicara/scripts/topology_data.mts');const P=T.load('pattern');const f=(v)=>typeof v.point==='string'?[v.point]:v.point;console.log(T.ids('point').map((e)=>e+':'+Object.values(P).filter((v)=>f(v).includes(e)).length).join(' '))"` → `E1:7 E2:3 E3:8 E4:3 E5:7 E6:7 E7:1`
```

**All 7 have at least 1 tactic.** → **No axis is idle.**
**But E7 has only 1**, and was just promoted from candidate on 2026-09-01.

### ② **The denominator of improvement is effectively only 3 events**

**Only "records of stopping" become material for improvement.** Those were counted.

```
Ledger                          **404,834 lines**
Lines that stopped              **2,647 lines (0.65%)**
Events where stops appeared     **3** ——  Stop 1,480 / PreToolUse 1,123 / SubagentStop 44

**`PostToolUse` 46,899 lines and `UserPromptSubmit` 141 lines never stopped once.**
distinct decisions **118** / distinct (hook, decision, rule) **96** / hooks **21**
```

→ **The situation is narrower than "only 5 of 33 are wired".**
  **What actually produces improvement is 3 events.**
→ Of those, **`PreToolUse` also doubles as the substitute for E1, E4 and E6** ——
  **4 roles ride on one event.**

---

## 41.6 Impact on the 4 viewpoints

**What has numbers behind it and what is only an estimate are written separately.**

### ② Improvement feedback —— **of the 4, this is the most essential**

```
`PermissionDenied` is unwired. **The fact that the user refused is not in the ledger even once.**

Denominator present   times the model was stopped   **2,647** (measured)
Denominator absent    times the user refused        **0 lines** (no record, so it cannot even be measured)
```

→ **There is a ledger of "what the mechanisms disliked", but no ledger at all of "what people disliked".**
→ **Wiring is cheap** (add one event name, and one tool to `registry.json`).
  **What it gains is a kind of denominator that does not exist now.**
**Backing**: 2,647 is measured. **The number of refusals is unmeasured in principle.**

### ① Automatic discovery of families and tactics —— **the effect is large, but it points in a different direction**

```
Now             families are named by people and put in the ledger (`candidates.json` **77 items**)
If automated    a machine counts "the same shape twice" → **the denominator is the ledger lines**
Measured        events that appear in the ledger **5**, events that stopped **3**
```

→ **Failures that happen in the 28 unwired events look like 0, now and in the future.**
→ **The effect is not "families increase" but "we learn the range we are not seeing".**
  If automatic discovery is built first, **the bias gets fixed in along with it.**
**Backing**: 404,834 lines, 5 events, 3 events are measured. **What happens in the 28 is unmeasured.**

### ③ Structure of agents —— **not a replacement but "stop substituting"**

```
`SubagentStart` exists but is unwired → E1 is now substituted by the **surface text** of `PreToolUse`(`Agent`)
`WorktreeCreate` / `WorktreeRemove` exist but are unwired → **M6 (isolation) has not become a mechanism**
```

→ **Today's hole in `replicator` (Bash can get outside) is exactly this shape** ——
  **we want a different binding for each body, but the only place to attach it is the surface text of `PreToolUse`.**
  If tools could be narrowed at `SubagentStart`, **it could be bound by permissions at start-up, not by a list** (M2).
→ **The fundamental fix for `N-106` is here.**
**Backing**: that it is a substitute is measured from `registry.json` and the `seam` field. **The effect is unmeasured.**

### ④ Extension to codex —— **§41.3 produced the material. The outlook is good**

```
**Before**: searched all tracked files for `codex` `Codex` `CODEX` → **4 hits. All in other contexts.**
            **There was no material at all.**
**Now**:    got the 12 events from the official docs. **8 of the 9 keys are also in codex.**
            **The 2 we want (`PermissionRequest` `SubagentStart`) are in both environments.**
```

→ **"Do they overlap?" has an answer. They do.**
→ **"Do they work?" is not started** —— neither the JSON shape nor the return-value format has been checked.
  The codex side is **experimental** and **does not work on Windows.**
**Backing**: 12 and 8 are measured from the official docs (spelling match). **Behavior is unmeasured.**

---

## 41.7 The order to do things in (**revised**. Not starting yet)

```
0  ~~give it a `seam` field~~  **already done.** Present in all 7 items of `enforcement.json` (measured)
   → **instead, reflect this document's §41.2 correction (9 → 5) in the `seam` field**

1  **Wire `PermissionDenied`** (②. Fills **a denominator that is entirely missing**. The cheapest essential)
2  **Wire `SubagentStart`** (③. Stops the surface-text substitute for E1. **The fundamental fix for `N-106`**)
3  **`WorktreeCreate` / `WorktreeRemove`** (③. Makes M6 isolation a mechanism)
4  **Actually run codex** (④. We know the names overlap. **Check the shapes**)
5  **Automatic discovery of families** (①. **Only after 1–4 are done.** Automating with a biased denominator fixes the bias)
```

**What not to do**: **wire all 33.**
The reason is the 「閉じない決め事」 ("decisions that do not close") in `TODO.md` §1 ——
**that a surface exists is not a reason to block it.**

**E4 and E6 do not enter this order anywhere.**
That is because **the environment's events have no direct counterpart, and the only means is the surface-text substitute of `PreToolUse`**
(§41.4 ②). **That cannot be solved by wiring.**

---

## 41.8 What was run

```
full scan of 2.1.267 with `strings -n 6` (357,360 lines)              → 33 event names / 25 `execute…Hooks` / 10 in the description table
cross-check of the 9 keys in `hooks.json` with the tools in `registry.json` → **only 5 have tools**
full count of the 404,834 ledger lines by `event` / `decision` / `hook`  → 5 events, 2,647 stops, 3 events
the `seam` field of the 7 items of `topology_data.load('point')`         → **all 7/7 already filled**
number of tactics per enforcement point                                → `E1:7 E2:3 E3:8 E4:3 E5:7 E6:7 E7:1`
official docs `learn.chatgpt.com/docs/hooks`                           → 12 codex events
```

## What was not run

```
**The 33 events were not actually fired.** Only the existence of the spellings was checked.
**codex was not installed.** Behavior, JSON shape and return-value format were not checked at all.
**The other versions (2.1.259 / .260 / .266) and mypc were not opened.**
**The assignment to E1–E7 is a judgment**, not backed by what is actually passed in.
```

---

## 41.9 **Why are "the events that actually stop only 3"?** (2026-09-14. From the user's question)

**The cause is not 1 but 2; one is a constraint, the other a choice.**

### Adding one more stage explains 5 → 4 → 3

```
33  the name exists (spelling in the distribution. Upper bound)
 ↓
 9  ratchet placed a key (`hooks.json`. All point to `dispatch.py`)
 ↓
 5  a tool is behind it (`registry.json`)
 ↓
 4  **a form for stopping exists** (`CLOSE_ON` in `hooks/_base.py`)
      `PreToolUse`→`deny` / `Stop`, `SubagentStop`, `UserPromptSubmit`→`block`
 ↓
 3  **actually stopped** (the ledger)
```

**`CLOSE_ON` already writes the reason** (`_base.py:131-134`):

```
**Event names let through** (no form for stopping / letting through is correct)
  PostToolUse                the next PreToolUse would refuse because it cannot judge
  SessionStart / SessionEnd / PreCompact / Notification
                             the harness has no form for stopping
```

### Cause ① **`PostToolUse` cannot stop** —— a constraint (46,899 lines / 0 stops)

**It comes after the tool has finished running, so there is nothing left to stop.** In fact, the decisions in this event are **all accumulate or record**:

```
verify_asleep 21,813+3,233 / idle 18,221 / observe_pass 2,363 / fixit_asleep 420+61
/ fixit idle 499 / gate_recorded 267 / pending_bump 7 / gate_unparsed 11 / note 4
**Not a single word of judgment.**
```

→ **ratchet's mechanism has two stages** —— **accumulate in `PostToolUse`, judge in `Stop`.**
  **The accumulating side never stops, by design.**

**Here, the very file used as evidence had stepped into the same trap** (2026-09-14. Found by the independent review):

```
Of the 7 tools on `PostToolUse`, **2 have the role 「判定」 (judge)** (`fixit-guard` / `verify-guard`; verify-guard was deleted on 2026-12-16)
Yet `PostToolUse` is **not in `CLOSE_ON`** → **no form for stopping**
The 46,899 ledger lines also have 0 words of judgment
```

→ **The 「判定」 (judge) in `registry.json` also pointed to two things** ——
  in `Stop` it **judges and closes**, in `PostToolUse` it **judges and records**.
→ **The same shape as "wired" in §41.2 was in the same file** (on the side of `N-103`).
  **The conclusion (① is a constraint) does not change** —— rather, **not being in `CLOSE_ON` works as the reason.**
  **Splitting the role labels** ("judge and close", "judge and record") makes this section self-contained.
  **The labels have not been split** (changing the vocabulary of `registry.json` would spread to the contract tests.
  **Moved to `TODO.md`**).

### Cause ② **`UserPromptSubmit` can stop, yet not one judging tool is placed there** —— a choice (141 lines / 0 stops)

**It is in `CLOSE_ON`** (it can emit `block`). **It is still 0 because the tools have different roles:**

```
`registry.json` has **2** tools. Roles **{accumulate 1, count 1}**. **judge 0** (role values in `registry.json` stay Japanese: 判定 = judge, 溜める = accumulate, 数える = count)
  `recall-guard`     **accumulate**  pass 49 / recall_asked 41 (judging is on the `Stop` side. 1 `deny_recall`. Deleted on 2026-12-16)
  `review-recorder`  **count**       review_recorded 1
(The ledger also shows observe_pass 36 from `dispatch`, but
 **`dispatch` is the dispatcher, not an entry in the registry** —— corrected by the independent review on 2026-09-14.
 We had written "3 tools" in a letter. **The conclusion (judge 0) does not change**)

**Comparison** (likewise, all of `registry.json`)
  `Stop` 10 (**judge 10**) / `PreToolUse` 15 (judge 13, count 2)
  `SubagentStop` 4 (judge 3, accumulate 1) / `PostToolUse` 7 (accumulate 5, **judge 2**)
```

**It has existed for 25 days since 2026-08-20, with 141 lines. It is not 0 because it is young.**

### ★ This is the entrance for improvement

```
**`UserPromptSubmit` is the only place that judges before a turn begins.**
The judgments in `Stop` are **all after the fact** —— **the text has already been written.**
(`patterns.md` P34 already says: 「**止められるのは報告の段だけである**」 ("only the reporting stage can be stopped"))

And **the `seam` of E7 (design point) is `UserPromptSubmit`.**
**E7 has only 1 tactic, and it is `blind-reader` —— a body, not a hook.**
→ **The hook side of E7 is empty.**
```

**There are already 2 candidates that need this shape** (both stuck at "there is no tactic"):

```
`N-49` 「母集団を確かめずに数え始める」 (starting to count without checking the population)  note to `patterns.md` P34:
      「報告の段（E5）でしか掛からない。**数え始める前に母集団を宣言させる器（E1／E7）は無い**」 (only caught at the reporting stage; no tool makes you declare the population before counting)
`N-83` (back a claim of direction with lines where the direction can be read)  `candidates.json`:
      「**書いた後ではなく書くときの失敗**なので、条（E5）ではなく手筋（E1 か E7）が合う」 (a failure while writing, not after, so a tactic fits rather than an article)
```

→ **The 2 items write "there is no tool", but the hook point for a tool did exist.**
  **`UserPromptSubmit` is wired and has a form for stopping. There is just no tool that judges.**

### Caveats

```
**This is not "add wiring".** What to add is a tool (a judge), not an event.
**What to judge is not decided.** For both N-49 and N-83, "can a machine tell them apart" is unresolved,
and that will be discussed with the user (stated in N-83 of `candidates.json`).
**The 0 of `PostToolUse` cannot be fixed.** It is a constraint of the harness, and the two-stage setup is the right design.
```

---

## 41.10 **The problem is not "stopping"** —— the user's reframing, and its backing (2026-09-14)

**The user's words**:

> フックのすべてを使っていないことの問題は止めることにあらず、 (the problem with not using all the hooks is not stopping;
> **現状把握の判断の箇所が減ること**と**詳細な監査ログが取れなくなること**ですかね？ it is that the places for judging the current state decrease and detailed audit logs cannot be taken?)

**As measured, this reframing is the more correct one. And the numbers say something even harsher.**

### ① Our way of setting up "the denominator" was too narrow

In §41.5 we wrote "**the denominator of improvement is effectively 3**" because **only lines that stopped were treated as material**.
**That view disagrees with our own 4 viewpoints** ——

```
What we called the most essential of the 4 viewpoints is `PermissionDenied`.
**It cannot stop** (it only fires after the user has already refused). **It is purely a record.**
```

→ **Our own ranking already put "recording", not "stopping", on top.**
  **It was the definition of the denominator that did not match the ranking.**

### ② **That the places to stop are limited is, structurally, rather correct**

```
Work **starts from the user's input** (even with scheduled runs, the entrance is `UserPromptSubmit`)
→ **only one entrance is needed**
Failures are often **found only after they have been done**
→ **the after-the-fact record is the main body; only part can be stopped beforehand**
```

→ **That `PostToolUse` cannot stop is not a lack but one side of the two-stage setup.**
  **That `CLOSE_ON` holds only 4 is not a problem either.**

### ③ ★ **Yet the audit side drops things even for "the current 5 events"**

**This is the strongest fact that came out of measuring.**
Of the 404,833 ledger lines, **the rate at which what was there at the moment is kept**:

### ★ **The rates first given spanned versions and were false**

**At first we wrote this** (`decision` 100% / `rule` **47.3%** / `tool` 20.3% /
`agent_id` 1.5% / `cmd` 0.167%).
**The independent review pointed out: "all 4 current writers always write `rule`. It should be 100%"**
(2026-09-14. **They guessed it from the writers' side without reading a single line of our ledger**).

**Cut by day, it was exactly so:**

```
–2026-09-02    `rule` **0%** (16 days' worth, all 0)
 2026-09-03    **67%**   ← **the day the field was added**
 2026-09-04–   **99–100%**
```

→ **`rule` 47.3% does not mean "only half of the reasons are kept".**
  **It only means "the field was created 11 days ago".** The denominator **spanned versions of the writers.**

### The table re-cut by writer version (**this one is correct**)

| Field | What it keeps | **old 224,066 lines**<br>(–09-03) | **new 176,290 lines**<br>(09-04–. current writers) |
| --- | --- | ---: | ---: |
| `decision` | **how it was judged** | 100% | **100%** |
| `rule` | **why it was judged so** | 6.8% | **100%** |
| `tool` | **which tool** | 21.4% | **19.3%** |
| `agent_id` (non-null) | **which body** | 2.4% | **0.3%** |
| `cmd` | **what was actually typed** | 0.2% | **0.2%** |

(The 4,478 lines without an `at` field are in neither.)

### ★ **The version should have been decided by "the shape of the line", not "the day"** (2026-09-14. Pointed out by the independent review)

**The table above cuts by day. That is not enough.** Result of applying it:

```
① **`rule` is "absent along with its key". Not a single line has it as `null`**
     key absent    old 208,854 / no `at` 4,478 / **new 4**
     key present but null  **0**
   → **One line, `'rule' in d`, reads the version without guessing.**

② **The 4,478 lines without an `at` field all lack `rule`, every one of the 4,478**
   → **Lines that could not be classified by day can be classified by shape. They return to the table.**

③ **`tool` has a boundary separate from that of `rule`**
     08-17–08-23   **0–3%**
     08-24         **16%**   ← the step goes up here
     08-27         **37%** (a day with many `Agent` calls)
     after that    flat at **15–22%**
   → **Inside the "old" cut by `rule`, 2 versions of `tool` were still mixed.**
     **As long as we cut by day, we keep looking for a boundary for each field, one by one.**
```

### ★★ ④ **On the same day, 2 versions of the distribution ran side by side**

**The 4 lines without `rule` among the new 176,290 lines** were opened. **All 4 had the same shape:**

```
`hook: review-recorder` / `session: d9de3a28…` (**qm's session**)
2026-09-04 ×2 / **2026-09-13 ×2**
```

**`review-recorder.py:181` in the current tree always writes `rule`.**
→ **These 4 lines were written by an old version of the distribution.**
→ **Even 10 days (09-13) after `rule` came in on 09-03, the old version was running.**

**Here we once wrote "it is a distribution lag", but that was wrong** (2026-09-14. The independent review opened the 2
real files and corrected it, and we checked it too). **The distribution is new. What is old is another worktree.**

```
**Search range**: **all 9** `review-recorder.py` under `~/` (excluding `.git` and `.Trash`)

**Version 1 (writes `rule`): 7**
  `~/.claude/plugins/local/private-skills` (the distribution. Updated 09-10. HEAD `7aff451` [main])
  6 worktrees (actions-nightly / codereview / collector-skill / gate-followups /
               candidates-0909 / qm-unread)
**Version 0 (does not write `rule`. `def record(d, decision, extra)` has no `rule` argument): 2**
  `~/projects/private-skills` (**08-30**. Branch `handoff-count-unregistered-readers`. 2 uncommitted)
  `~/projects/private-skills-wt/merge-generations` (**08-30**. HEAD `106bc50`)
```

**It does not come from the distribution.** `review-recorder` started writing `rule` in **`ac47562` (2026-09-01)**,
**before the 2 lines of 09-04** (identified with `git log -S'"rule": rule'`).

**Which copy wrote them has not been tracked down.** What we know goes only as far as **there being 2 instances of code that can write**.

→ **The mechanism was this**:

```
The ledger path is `_base.log_path()` (`hooks/_base.py:79`).
**Unless `MAYNAE_GUARD_LOG` is swapped, it writes to the real ledger.**
The current tests swap it (`test_contract.py` `test_ci_declaration.ts` and others.
30 files in all have `MAYNAE_GUARD_LOG`), but
**calling a hook directly by hand does not swap it** (we did that once ourselves that day).
```

→ **The ledger is "one place that can be written from any tree".**
  **On the same machine, 2 versions of the same tool are alive. Distribution is just 1 route among them.**
→ **So the version is not decided by time. Cut by shape, and each line gets it right.**

### What was decided (**not implementing. To `TODO.md`**)

```
**Version = the set of fields the line has** (not a guess, but an observation of the line's shape)
Place it at **one spot on the reading side** —— **44** `.py` files read the ledger (measured by the independent review).
   "Cut by version every time a rate is computed" becomes **a discipline to remember in 44 places**, and gets forgotten
   → **make the return shape "counts per version", so that a rate ignoring versions cannot be written.**
     **A shape that cannot be written is stronger than a discipline to remember.**
**Keep the old 224,066 lines** —— `decision` is 100% in the old ones too, and
   the "2,647 lines that stopped" of §41.5 are in the old ones too. **If they can be cut by version, the harm of mixing disappears.**

**There are 3 axes; do not make one serve as another** (independent review):
   **shape** (set of fields) → **rate**  /  **`at`** → **time series**
   **instance of code** (which copy wrote it) → **"is it getting better"**. **Nowhere in the current lines**
   **Shape is only a lower bound of instance** (it does not separate whether a version-0 line is "an old instance" or "an instance on an old branch")
   → **Combine as "narrow by shape, then order by `at`"** ——
     **the time series becomes a question inside one shape**, and **the reading side only needs to return "counts per shape".**
   → **Keeping the body from now on is cheap** (writers already have `_HOOK`.
     **one word for that copy's HEAD or path** next to `hook`). **It cannot go back into the past.**
```

→ **The conclusion did not weaken; it got sharper:**
  **Judgments are 100% kept (both how and why). Circumstances are hardly kept at all**
  (which tool 19.3% / which body 0.3% / what was actually typed **0.2%**).

### **The 19.3% of `tool` has a different reason from `cmd`**

**Measured by the independent review**: **only 2 always write `tool` —— `dispatch` and `body-guard`**;
**for the other gates it depends on `extra`**.

→ **For `cmd`, "we decided to drop it", but for `tool`, "it differs by writer".**
  **"Whether to drop it is our choice" in §41.10 applies to `cmd`, but only half applies to `tool`.**
→ **Not a single line of the 46,899 `PostToolUse` lines has `cmd`** ——
  this event **does not judge, so recording is its very job**, yet **the record is thin.**

**And the ceiling is even higher.**
**Hooks receive `tool_input` / `tool_response` from the harness** (`_base.py` reads them).
**Whether to drop them into the ledger is our choice.**

```
calls to `record()` / `_rec()`         **176** (21 files `hooks/*.py`. **All counted by AST**)
of which pass `extra`                  **121** (69%)
distinct fields of `extra`             **95**
**places that put in `cmd`**           **6**
   `hearsay-guard:503` / `rc-guard:239` / `run-guard:703 / 709 / 730 / 793`
```

**The tools are not thin. What is thin is how we choose what to keep at which place.**
**With 95 kinds of fields, `cmd` is in only 6 of 176 places (3.4%).**

> **These 2 numbers were first written wrongly as `20` and `3`** (2026-09-14).
> Counting with `grep -c "record(.*extra="` **only picked up calls where `extra=` is on the same line
> as `record(`** (many span several lines or pass it positionally).
> **What stopped it was our own watchman** (form 2 of `hearsay-guard`. We had read "3" from output
> cut with `head -25`). **One more real example of family `T-2`.**

### ④ So the ranking becomes this

```
**Stopping**       can stay limited. ① is impossible in principle, ② has an unresolved predicate (§41.9)
                   **thickening this probably gains little**
**Grasping state** helps. Fewer places that judge mean fewer places that see the state
                   → `SubagentStart` (body start-up) and `WorktreeCreate` (isolation) apply
**Audit**          **helps most. And it has 2 levels**
                   (a) **the 28 unwired** —— `PermissionDenied` and others, not a single line to begin with
                   (b) **the 5 wired** —— **the lines exist, but the circumstance fields are thin** (the table above)
                   → **(b) can be fixed without adding a single wire.**
                     ~~the cheapest~~ **cheapness was not measured** (see "the path" below)
```

**→ Move the order up by one** (reflected in `TODO.md`):
**Put "thicken the ledger's fields" before `PermissionDenied`.**
**Before adding events, take everything from the events we already capture.**

### The path —— **not adding fields, but gathering `record` into `_base`**

**The estimate "touching 17 places will do" was wrong** (2026-09-14. The independent review recounted):

```
gates that **define `record` themselves**   **20**
   `record(d, decision, rule, extra=None)`         **18 (exactly the same shape)**
   `record(d, decision, rule, extra=None, ti, st)`   1
   **`record(decision, rule, extra=None)` (does not take `d`)** 1 = `dispatch.py`
call sites (AST. all 21 gates)              **176**
boilerplate `_base.py` has                  `state_dir` `log_path` `note_crash` `close` …
                                            → **only `record` is not in `_base`**
gates that touch `tool_input`               **18** (`d` is at hand in each gate)
```

→ **`record` is the only one of the 2026-08-23 boilerplate not moved into `_base`.**
→ **The shortest route is not "add fields in 20 places" but gathering `record` into `_base`.**
  **Once gathered, adding fields afterwards takes only 1 place.**
  **Only `dispatch.py` does not take `d`**, so it needs separate treatment.
→ **"Works without adding a single wire" is true** (no new events or tools needed).
  **"The cheapest" cannot be said until the cost of gathering is measured.**
  **It was the kind of conclusion we like, so it was doubted, and the numbers moved 17 → 20 (+176 calls).**

### ★ A tool to measure the entrance side already existed (into the mainline on 2026-09-14)

**Up to here, §41.10 measured only "what was written to the ledger" = the exit.**
**A tool to measure the entrance —— what the tools could read but do not —— had been in a worktree for 10 days.**

```
`plugins/vicara/evals/unread_fields.py` (2026-09-04. **Does not stop. Only counts**)
   payload layer   fields the hook receives on stdin that no tool reads
   material layer  fields of files the tools open (records, stamps, `ci-local.json`) that are not read
```

**The reason it was made has the same shape as today's story** —— 2 holes came out on the same day:

```
`pr-guard`   a withdrawn diagnosis was left in the docstring (the tool was right; the **text of the reason** had drifted)
`run-guard`  **the stamp had the PID, yet the judgment only looked at mtime**
In both, **the material was there. It just was not read**
```

**Run in the current tree** (`rc=0`):

```
Per field (tools that read it / tools that can read it)
  effort                 **0 / 19**      permission_mode  **0 / 19**
  tool_use_id            **0 / 18**      agent_type          1 / 18
  tool_response            1 /  7        transcript_path     2 / 19
  prompt_id                4 / 19        agent_id            6 / 18
  last_assistant_message   6 / 10        stop_hook_active   10 / 10
  cwd                     13 / 19        tool_name          16 / 18
  tool_input              18 / 18        session_id         19 / 19

material layer
  `review/<key>.json`   → `pr-guard`    reads 5 / 8    not read: key note sha
  `ci-local.json`       → `push-guard`  reads 6 / 10   not read: 機械前 機械差 機械後 秒
  `mutation-run-*.txt`  → `run-guard`   reads 2 / 2    **not read: none** (2026-11-20: run-guard no longer reads it; ci_local's overlap guard borrows its mutationPick)
```

→ **Exit and entrance are now both there.** The table in §41.10 (what was written) and this table (what is not read) are **two sides of one coin**.
→ **`permission_mode` at 0/19** is **another face of the same hole** as `PermissionDenied` in §41.6 ②
  —— **not only is the event unwired, the fields we already receive are not read either.**
→ **Only `mutation-run-*.txt` has "0 not read"** ——
  because it is **the very thing fixed on 2026-09-04 to read the PID**.

**And this tool has no third face** (2026-09-14. Pointed out by the independent review):

```
can read  →  used for judging  →  **shown in the text**
                                   ↑ this is not counted
```

**Today's deny text of `run-guard` is exactly that** —— **it uses the pid for judging but does not show it in the text.**
**"It stopped" and "only the parent stopped and the child remained" look the same to the user.**
→ **Moved to `TODO.md`.**

### Caveats

```
**The costs of thickening the fields were not measured** —— how many times larger the ledger gets if `cmd` goes into every line,
and **whether secrets get mixed in** (`secret-guard` exists because keys ride on the surface text of commands) were not looked at.
**Dropping `tool_input` whole is probably wrong.** What to keep will be decided separately.
**The effect of "fewer places to grasp the state" was not measured** (unwired, so no record. The same wall as §41.6 ①).
**The cost of gathering `record` into `_base` was not measured either.**
**Whether to discard or keep the old 224,066 lines is not decided either** —— whether to **cut by version every time a rate is computed**,
or to **hold 1 field for "which version of writer wrote the line"**. **The latter also works the next time fields increase.**
```
