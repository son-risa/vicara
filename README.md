# vicara

A tool that mixes in mistakes on purpose, to see whether the checks that should catch them really work. It is built for all three worlds (computers, AI, the real world); today it is applied to system requirements, to the code of the AI app AMATE, and to the gate code of [maynae](https://github.com/son-risa/maynae). maynae's gates, bodies and manners keep an AI agent from repeating the failures it has already made; vicara checks that those mechanisms still work, and finds the next ones to build. vicara takes maynae in at a pinned version and tests it in its own CI.

1. **Collect the records and change the mechanisms.** vicara collects the records of maynae's gates, bodies and manners at work (audit logs, with sensitive information filtered out before they are sent), and lists candidates for new mechanisms and for fixes. Mechanisms no longer needed are retired. A new gate is built and tried in vicara first; the ones chosen for publication go to maynae.
2. **Check that the gates have not rotted.** A gate has rotted when it still looks green but no longer guards anything. Mutation testing breaks the code on purpose and checks that a test turns red. The same idea is also being tried on the AI's behavior: a skill's manners and a body's instructions are removed one paragraph at a time, and runs on the same scenes show which paragraphs still change what the AI does.
3. **Check other systems' promises.** For each system's ledger of requirements and promises (kept in that system's own repository, under `.vicara/ledger/`), mutation testing checks, on every change, that the tests bound to a promise do not miss a break in the code. Whether a promise's wording matches the requirement is judged by a person.

日本語: [README_ja.md](README_ja.md)

## Install

```
claude plugin marketplace add son-risa/vicara
claude plugin install vicara@vicara
```

The shared gates, manners and agents can also run from the maynae plugin. The maynae you get is the version vicara has taken in.

```
claude plugin install maynae@vicara
```

To hand vicara's settings to maynae, write the absolute path of `data/maynae-defaults.json`, in the vicara plugin folder your conversations run from, as `MAYNAE_DEFAULTS_FILE` in the `env` of `~/.claude/settings.json`, then reopen the conversation. Without it, vicara keeps running the shared gates as before (and each of them runs twice). The same happens when the path names another copy of vicara. If the plugin folder has a version in its path, rewrite the setting after every update. To go back, turn the maynae plugin off.

The gates guard the agents named `vicara:…` and the same agents under `maynae:…`. Two limits when both plugins are on. `vicara:drafter`, which maynae does not have, needs the gatekeeper's go-ahead before it starts, because maynae cannot read its cost. And close a conversation before you open it again in another window: in a window where maynae is not running, the mark left by the other one can make vicara leave the shared gates out.

The check that keeps words out of published files reads its list from `~/.config/vicara/deny-words.txt` (one word per line; or name another file with `VICARA_DENY_WORDS`). Without the list, that check is skipped and says so.

## Layout

```
plugins/vicara/                      The plugin (gates, bodies, tests, data, skills); marketplace and plugin are named vicara
plugins/vicara/vendor/maynae/        The maynae gates taken in (version in vicara/oss/maynae-pin.json)
plugins/vicara/skills/               Skills (the manners and the review checklist)
packages/core/                       TypeScript parts (judge, ledger, record, deps map, content key, mutation harness)
vicara/                              The sender (send) and the public manifest (oss)
docs/requirements/                   What each part must do, with its promises (overview.md is made from the ledger)
docs/design/                         Design documents
docs/improvement-stages.md           The nine stages of an improvement: who decides, and the ticket each fix carries
.claude-plugin/marketplace.json      Marketplace declaration
.github/workflows/                   GitHub CI
ratchet.json                         Declaration of this tree (CI stages, floors, record locations)
.vicara/ledger/                      vicara's own ledger of promises bound to tests
TODO.md                              Where we are, and what comes next (Japanese)
```

Details: [plugins/vicara/README.md](plugins/vicara/README.md).

Names: ratchet (2026-09) → maynae (2026-10-11) → the development repo became vicara (2026-11-09, apart from the OSS maynae). Some file and environment variable names still carry the old name, such as `ratchet.json` (paths are not renamed).

This repository is a snapshot of a private development repository, published without its history (the marker `.vicara/public-snapshot`). Tests that need that history say so and skip.

## Gates

The gates in `plugins/vicara/hooks/`. The gates taken in from maynae are described in maynae's `docs/gates`. "Stops" means the tool call or the turn is sent back with the reason; "notes" or "counts" means it only tells or records, and never stops.

- `dispatch` — the single entry point, not a gate: every hook event comes here, and `registry.json` decides which gates run, side by side, with a 10-second limit. A gate that runs out of time lets the command pass, except `publish-guard`, which stops it. When several gates stop, all their reasons are shown. In a conversation that also has the maynae plugin, the gates taken in from maynae are left to it. That happens only when maynae's entry has just written its mark for the conversation, its version is the one taken in or newer, and the settings (`MAYNAE_DEFAULTS_FILE`, above) reach it with the same meaning. If any of these is missing, vicara runs those gates itself.
- `analogy-guard` — before Write/Edit, counts the analogies that a person has not judged sound (judging cards) before and after the edit. Stops when the count grows, and stops writes to the card ledger. Asleep when no card ledger is set.
- `anchor-guard` — looks at writes to the anchor files (targets with a fixed answer that check the mutation harness). Stops them unless the user's own message in the turn allows it.
- `defer-guard` — before a push to a tree with CI settings, looks at the deferred mutation tests merged into main. Stops when the oldest has waited too long without being judged.
- `usage-note` — tells each conversation how much of the 7-day usage is spent: when it is first known, at 80% and 90%, and when it will run out before its reset at the pace so far. Notes only.
- `usage-plan` — when the 7-day usage will run out before its reset, tells each conversation the plan of pressing a free reset if one is in hand, and asks one conversation to notify your phone when it is far over. When `usage/plan.json` holds a stage of 1 or more (`plugins/vicara/scripts/usage_plan.mts write`), it also shows each conversation what to hold back and its share, and asks for one row of what it changed. Notes only. Two optional files, written by hand, go in the `usage` folder of the state location: `free-resets` (how many free resets are left and when they expire, `2 2027-03-09T07:59:00Z`; lower the number after pressing one) and `double-until` (when an "up to 2x usage" period ends, `2027-01-04T00:00:00Z`).
- `plugins/vicara/scripts/usage_report.mts` — not a gate: a command that prints one line with what is left of the week's usage, how much a day may use until the reset, and each conversation's share of today (1% or more by name, the rest as "other"). `--table` adds each conversation's spending, `--json` prints every conversation. It reads the rows the status line keeps, and writes and stops nothing. Shares cover the conversations on this machine only.
- `idle-note` — at the start of a conversation, tells the alert session about idle-check letters it has not read, or that the idle check has never run. Notes only.
- `shell-env` — at the start of a conversation, makes zsh pass a `*` that matches no file as it is, as bash does, so the rest of the command still runs. Only in Claude's own shell; your shell files are not touched. To turn it off everywhere, in open conversations too, create `shell-env-off` in the state folder. Notes nothing, stops nothing.
- `ledger-watch` — takes fingerprints of the guarded ledgers before and after each tool. Stops when one changed in a way no gate saw or allowed, until it is put back. When a permitted Bash command weakened promises, the record keeps their numbers.
- `policy-guard` — at the end of a turn, looks for replies that hand the owner a choice, work or a wait that the policies say the AI should carry. Counts only.
- `promise-guard` — looks at edits to the promise ledger. Lets promises be added; stops edits that weaken one (remove, retire, rewrite its text) unless the user's own message in the turn allows it. Promises and ledger rows the branch has just added, not in main yet, can be edited without it. Looking at lines of the ledger with `sed -n`, or putting it out with one `cat` into a plain file under `/tmp`, passes; a clone or worktree there is still guarded.
- `promo-guard` — before a landing that promotes a review candidate to a rule, looks for a full (not partial) review record. Stops when there is none.
- `publish-guard` — before a push or a PR to the public maynae, checks the tree, the commit messages and author addresses, and the PR's title and body for words that must not go out. Stops on any, and stops a command it cannot finish reading within the 10 seconds.
- `run-guard` — while a measurement runs, looks for git commands that would move the measured plugin trees (checkout, commit, ...). Stops them.

### Resting

This one is switched off since 2026-12-03 (`plugins/vicara/hooks/resting.json`): it would not have stopped anything from 2026-11-19 to 12-03. Its code and tests stay. Four others that rested with it were deleted: `recall-guard` and `verify-guard` on 2026-12-16, `track-guard` and `abspath-guard` on 2026-12-25 (what `abspath-guard` looked for is now looked for by the distribution check, `check_skill.mts`, in this repository's CI; skills in other repositories are checked only where that script is run).

- `fixit-guard` — at the end of a turn, looks at whether the reply admits its own failure while the turn changed only documents and no mechanism. Stops. Only where the work is declared in `.ratchet/track.md`.

## License

MIT. See [LICENSE](LICENSE).
