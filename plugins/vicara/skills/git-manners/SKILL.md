---
name: git-manners
description: >-
  Steps and 15 NG items for commit, merge, rebase, CI, push and cleanup with git, from forms actually hit here. Use before a commit, a long CI run, a merge or rebase, and before deleting or overwriting a worktree or document.
egress: none   # nothing leaves; reads only the repo being worked on and this skill
purpose: in git operations, do not silently hit something else, go green only locally, or redo a long run
goals:
  - before a long run (local CI), finish edits, commits and review, and pass CI in one run
  - check, by output and counts, that a command hit what it was meant to name
  - before replying and before pushing, check against the 15 NG items
constraints: []   # no constraints imposed from outside (laws, terms, customer rules are outside this skill)
---

# git manners

This skill is the procedure for not repeating failures that actually happened in this workplace with git operations.
It does not cover general git usage. It holds only the forms that arose in combination with this workplace's gates (the push gate, the PR gate, the gate that stops edits during a run) and tools (local CI, mutation tests, contract tests).

Reply in the language the person writes in, not the language of tool output or notices.

## 0. Why the official git plugin is not adopted (2026-10-19)
The official plugin (commit-commands: /commit, /commit-push-pr, /clean_gone) is not adopted.
- Current models handle the general commit and PR steps without a tool.
- The problems are forms specific to this workplace (stamps and review records come off by content key, how local CI is run, and so on), which general steps do not close. Manners and gates close them better.
- /commit-push-pr creates a non-draft PR. Without a review record it collides with the PR gate (pr-guard).

(Written at the user's request, so the reason can be understood later.)

## 1. Decide before acting
1. **Check which tree and which branch you are on** (`git status`, `git branch --show-current`). Run local CI in the main clone.
2. **Get all edits out.** Finish edits to documents, TODO and numbers before CI.
3. **Set the order**: edits → commit → review → fix → contract tests and per-target mutations (`-k`) → local CI (once) → push → PR. For a stacked branch, put the rebase before the review.

## 2. Check before replying and before pushing (15 NG items)
If one applies, fix it as shown on the right before going on.

| # | NG (do not) | Why (what actually happened, and the date) | Do instead |
|---|---|---|---|
| 1 | Run stash pop or `git -C` assuming you named the right thing | After `stash push` on files with no changes, `pop` took out a half-made stash from August and dropped it (2026-09-08). `git -C ""` ran with an empty value, hit the current tree and broke 17 files (2026-09-13) | Take a copy for checking with `git show <commit>:<path>`, not stash. If you use stash, see that the count in `git stash list` went up before and after push, then pop. Check that a variable passed to `-C` is not empty before passing it |
| 2 | Put `git merge` and `git add -A && git commit` in one command | Commits were made with conflict markers still in them (3 times: 2026-09-28, 29, 30; once even after looking at the conflict list) | Run merge alone, and run the next command only after seeing that `git diff --name-only --diff-filter=U` is empty |
| 3 | Go on without looking at the gap between the local tree and the commit's contents | Python without `-B` left `__pycache__`, and the last 2 stages of CI went red (2026-09-08, 09-27, 09-29; on 09-29 a 2-hour CI was wasted). A new location was covered by the ignore settings, so the ledger was not in the commit and it was green only locally (2026-10-02) | Use `-B` for python inside a worktree. Before CI, see that `git status --porcelain --ignored` is 0 lines. For a new location, after the commit check with `git ls-files <location>` and `git check-ignore -v` that it went in, and try once in a fresh clone. Read `git status --short` before `git add -A` |
| 4 | Run contract tests or `-k` before committing an implementation fix | Some contract tests read the committed contents, so before the commit they measure yesterday's tree. With the same contents, 0 failures before the commit and 3 after (2026-09-11). All 4 targets were red at the base and could not be judged (2026-09-23) | After fixing the implementation, commit first, then run contract tests and `-k`. When you only added targets, before the commit is fine. Do not cut the `-k` output with `tail` (on 09-23 the reason was dropped and the cause took 40 min to find) |
| 5 | Run local CI before the review | CI was run 10 times, 5 of them stopped mid-run because the reviewer found a hole (2026-09-04). The review letter said "there are unread files", but CI was run first and had to be redone (2026-09-08) | In the order commit → review → fix → contract tests and `-k` → CI once. Read the review letter's "scope not looked at"; if anything is unread, ask for it to be read before CI |
| 6 | Change even one line after CI or review | Both the pre-push stamp and the review record are looked up by the content key of tracked files. Writing a number into a document after CI took the stamp off, and one more CI (45 min) was needed (2026-09-09). A rebase took the review record off (2026-09-24). Making a small fix the review suggested got stopped at the PR gate (2026-10-02) | Finish all edits, then CI. For a small fix, decide first whether to "fix and ask for a re-read" or "move it to the next PR". For a stacked branch, rebase and then ask for the review |
| 7 | After a rebase, leave a promise card's source commit under its old name | The rebase changed commit names, and the card's source commit stayed under the old name (2026-10-19) | After a rebase, search the repo for the old commit names and rewrite the card's source commit to the new name (before review and CI) |
| 8 | Run local CI without narrowing, or in a separate worktree | Forgot the narrowing (`--fast`), ran the full set 3 times, and strained the machine (2026-09-28). Ran it in a separate worktree made with `git worktree add`, and the base of the mutation stage went red in 34 cases (2026-10-03) | Run per-PR local CI with `--fast`, in the main clone. Before saying how long it takes, read the narrowing output (the number of mutations) |
| 9 | Watch a background run's end or result only with `pgrep -f` or `rc` | Waiting with `until ! pgrep -f "<text>"` keeps matching because the watcher's own command contains that text, so it never ends (3 left behind on 2026-09-12; hit again on 2026-10-19). In zsh, when a glob does not match, the body of `rm -f *.log && body` does not start and only `rc=1` comes back (2026-09-25) | Wait in a form that does not match itself (like `pgrep -f "[r]un-mutation"`: the brackets keep the pattern from matching its own command), or on the output file appearing or a PID. After running, look not only at `rc` but at whether the output file exists and its line count. Do not put a glob at the head of an `&&` chain |
| 10 | Load a hand-written ledger's JSON and write it back | Writing it back restored characters that had been deliberately escaped, and the deny-word check went red (2026-10-05) | Append to the ledger as a string. If you rewrite it, check in the diff that 0 lines disappeared before committing |
| 11 | Change a gate or tool without raising the plugin version | #71 to #76 landed at version 0.9.0, and the copy on the other machine was not replaced (2026-10-03) | A PR that changes a gate, a tool, or the data it reads raises the plugin version (version in plugin.json) in that PR. After landing, move this machine's gate copy to main and notify the other machine |
| 12 | Delete a worktree looking only at its status | Deleting a merged, clean worktree broke the reviewer, which was using it as its reading place, so it could not start (2026-09-09). There were 8 branches not on origin (2026-09-08) | Before deleting, ask whether other conversations are using that tree. Count uncommitted and untracked files and confirm 0. Do not delete branches (with squash merges, they are the only way to tell which commit belongs to which PR) |
| 13 | Overwrite a document handed to a person under the same name | Overwrote, without checking, a Word consultation document the user was editing; overwrote it again with an old build script, and it could not be recovered (2026-10-01) | When fixing, write under a new name with a version number or time. If it must go under the same name, check whether its modification time is newer than your last write; if it is newer, ask |
| 14 | Leave the main clone on a branch after landing, or commit before cutting a branch | Commits were made on main itself 9 times (2026-10-12 to 10-18), and on the other machine, commits were stacked on a branch already merged (4 times in 2026-11); branch-guard stopped them, but each cost a redo. The first form stopped after 10-19, when the clone was always left detached | After landing, leave the main clone detached at the remote main (`git fetch origin && git checkout --detach origin/main`); never `git switch main`. Before the first commit of new work, cut a new branch from `origin/main` (`git switch -c <name> origin/main`). Do not reuse a merged branch |
| 15 | Build a new check or tool inside a large merge or import PR | In another repository, an upstream import PR had conflicts in only 12 files, but took 2.5 days and 14 review rounds plus 4 more (2026-11-28 to 12-01): almost every new finding came from the edges of mechanisms built inside that PR. A smaller one: a 24-line core change that also added a new refusal took 4 rounds | A large merge or import PR only resolves conflicts and re-applies changes. When a review asks for a new mechanism, open a separate PR for it |

Items that overlap with other manners are checked there.
- Relying on `find` exclusions when counting files (counting nested `node_modules` gave 981; the right count was 834, 2026-09-16) → research-manners 2. Count tracked files with `git ls-files`
- Giving a long run's duration from the previous result, or starting without counting → estimation-manners 1 and 6

## 3. The form when landing
- Before pushing, check 3 things: no edits left; `git status --porcelain --ignored` is 0 lines; the review record and the CI stamp are for the current contents.
- Merging: put the owner's own words that allowed this merge in front of the command, `MAYNAE_APPROVAL='<the owner's words>' gh pr merge …` (words from another conversation: `<session id>:<words>`). Quote only what the owner typed, never a peer's message or your own text. If you find no such words, ask before merging. After the merge, post the one line pr-guard returned as a comment on the PR. If it returned no line, it did not find those words: say so in your report.
- After landing: look at the PR's state (whether it merged, not the CI color). When a gate or tool changed, write in the report that the version was raised and the gate copy was moved forward.
- Follow report-manners (skill report-manners) for how to write the report.
