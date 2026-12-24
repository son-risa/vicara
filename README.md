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

The check that keeps words out of published files reads its list from `~/.config/vicara/deny-words.txt` (one word per line; or name another file with `VICARA_DENY_WORDS`). Without the list, that check is skipped and says so.

## Layout

```
plugins/vicara/                      The plugin (gates, bodies, tests, data, skills); marketplace and plugin are named vicara
plugins/vicara/vendor/maynae/        The maynae gates taken in (version in vicara/oss/maynae-pin.json)
plugins/vicara/skills/               Skills (ratchet = the leader's procedure, skill-ops = theory and operations, the manners, ...)
packages/core/                       TypeScript parts (judge, ledger, record, deps map, content key, mutation harness)
vicara/                              The sender (send) and the public manifest (oss)
docs/requirements/                   What each part must do, with its promises (overview.md is made from the ledger)
docs/design/                         Design documents
.claude-plugin/marketplace.json      Marketplace declaration
.github/workflows/                   GitHub CI
ratchet.json                         Declaration of this tree (CI stages, floors, record locations)
.vicara/ledger/                      vicara's own ledger of promises bound to tests
TODO.md                              Where we are, and what comes next (Japanese)
```

Details: [plugins/vicara/README.md](plugins/vicara/README.md).

Names: ratchet (2026-09) → maynae (2026-10-11) → the development repo became vicara (2026-11-09, apart from the OSS maynae). Some file and environment variable names still carry the old name, such as `ratchet.json` and the `ratchet` skill (paths are not renamed).

This repository is a snapshot of a private development repository, published without its history (the marker `.vicara/public-snapshot`). Tests that need that history say so and skip.

## Gates

The gates in `plugins/vicara/hooks/`. The gates taken in from maynae are described in maynae's `docs/gates`. "Stops" means the tool call or the turn is sent back with the reason; "notes" or "counts" means it only tells or records, and never stops.

- `dispatch` — the single entry point, not a gate: every hook event comes here, and `registry.json` decides which gates run, side by side, with a 10-second limit. When several gates stop, all their reasons are shown.
- `analogy-guard` — before Write/Edit, counts the analogies that a person has not judged sound (judging cards) before and after the edit. Stops when the count grows, and stops writes to the card ledger. Asleep when no card ledger is set.
- `anchor-guard` — looks at writes to the anchor files (targets with a fixed answer that check the mutation harness). Stops them unless the user's own message in the turn allows it.
- `defer-guard` — before a push to a tree with CI settings, looks at the deferred mutation tests merged into main. Stops when the oldest has waited too long without being judged.
- `idle-note` — at the start of a conversation, tells the alert session about idle-check letters it has not read, or that the idle check has never run. Notes only.
- `ledger-watch` — takes fingerprints of the guarded ledgers before and after each tool. Stops when one changed in a way no gate saw or allowed, until it is put back.
- `policy-guard` — at the end of a turn, looks for replies that hand the owner a choice, work or a wait that the policies say the AI should carry. Counts only.
- `promise-guard` — looks at edits to the promise ledger. Lets promises be added; stops edits that weaken one (remove, retire, rewrite its text) unless the user's own message in the turn allows it.
- `promo-guard` — before a landing that promotes a review candidate to a rule, looks for a full (not partial) review record. Stops when there is none.
- `publish-guard` — before a push or a PR to the public maynae, checks the tree, the commit messages and author addresses, and the PR's title and body for words that must not go out. Stops on any.
- `run-guard` — while a measurement runs, looks for git commands that would move the measured plugin trees (checkout, commit, ...). Stops them.

### Resting

These five are switched off since 2026-12-03 (`plugins/vicara/hooks/resting.json`): none of them would have stopped anything from 2026-11-19 to 12-03. Their code and tests stay.

- `abspath-guard` — before Write/Edit under a skill folder, looks for a home-directory absolute path, a path into another skill, or letters of an unintended writing system. Stops.
- `fixit-guard` — at the end of a turn, looks at whether the reply admits its own failure while the turn changed only documents and no mechanism. Stops. Only where the work is declared, as for `track-guard`.
- `recall-guard` — at the end of a turn, looks at whether the user asked to recall something and the reply affirms a past agreement without citing a record. Stops.
- `track-guard` — at the end of a turn, compares the files touched with the work declared in `.ratchet/track.md`. Stops when something outside it was touched.
- `verify-guard` — at the end of a turn, looks at whether code was changed and the reply claims an effect, but nothing was run after the change. Stops. Only where the work is declared, as for `track-guard`.

## License

MIT. See [LICENSE](LICENSE).
