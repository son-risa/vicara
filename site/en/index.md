---
title: vicara — break it on purpose, and see whether the checks notice
description: vicara checks that maynae's gates, bodies and manners still work, and finds the next ones to build. It runs as a Claude Code plugin.
---

# vicara

**A tool that mixes in mistakes on purpose, to see whether the checks that should catch them really work.**

It is built to apply to all three worlds: computers, AI, and the real world. Today it is applied to system requirements (world 1), to the code of the AI app AMATE (world 2), and to the gate code of [maynae](https://github.com/son-risa/maynae) (the entrance to world 3); AMATE gets the most. It is also being tried on AI behavior, by removing an AI agent's manners and instructions one paragraph at a time.

maynae's gates, bodies and manners keep an AI agent from repeating the failures it has already made. vicara checks that those mechanisms still work, and finds the next ones to build. It takes maynae in at a pinned version and tests it in its own CI.

[Source on GitHub](https://github.com/son-risa/vicara) · MIT License · Claude Code plugin

## What vicara does

### 1. Collect the records and change the mechanisms

vicara collects the records of maynae's gates, bodies and manners at work: audit logs, with sensitive information filtered out before they are sent. From them it lists candidates for new mechanisms and for fixes, and retires the mechanisms no longer needed.

A new gate is built and tried in vicara first. The ones chosen for publication go to maynae.

### 2. Check that the gates have not rotted

A gate has rotted when it still looks green but no longer guards anything.

Mutation testing breaks the code on purpose and checks that a test turns red. vicara is also trying the same idea on the AI's behavior: a skill's manners and a body's instructions are removed one paragraph at a time, and runs on the same scenes show which paragraphs still change what the AI does.

### 3. Check other systems' promises

Each system keeps a ledger of its requirements and promises in its own repository, under `.vicara/ledger/`. On every change, mutation testing checks that the tests bound to a promise do not miss a break in the code.

Whether a promise's wording matches the requirement is judged by a person, not by the machine.

## Install

```
claude plugin marketplace add son-risa/vicara
claude plugin install vicara@vicara
```

The check that keeps words out of published files reads its list from `~/.config/vicara/deny-words.txt`: one word per line, or name another file with `VICARA_DENY_WORDS`. Without the list, that check is skipped and says so.

## The gates

The gates live in `plugins/vicara/hooks/`. "Stops" means the tool call or the turn is sent back with the reason; "counts" or "notes" means it only records or tells, and never stops. The gates taken in from maynae are described in maynae's own documents.

| Gate | What it watches | Effect |
|---|---|---|
| `dispatch` | The single entry point for every hook event. `registry.json` decides which gates run, side by side, with a 10-second limit. When several stop, all reasons are shown. | (entry point) |
| `analogy-guard` | Analogies that a person has not judged sound, counted before and after Write/Edit. | Stops when the count grows |
| `anchor-guard` | Writes to the anchor files, the targets with a fixed answer that check the mutation harness. | Stops unless the user's own message allows it |
| `defer-guard` | Deferred mutation tests merged into main, before a push. | Stops when the oldest has waited too long |
| `idle-note` | Idle-check letters not yet read, at the start of a conversation. | Notes |
| `ledger-watch` | Fingerprints of the guarded ledgers, before and after each tool. | Stops on a change no gate saw or allowed |
| `policy-guard` | Replies that hand the owner a choice, work or a wait that the policies say the AI should carry. | Counts |
| `promise-guard` | Edits to the promise ledger. Adding is let through. | Stops a weakening edit unless the user's own message allows it |
| `promo-guard` | A landing that promotes a review candidate to a rule. | Stops without a full review record |
| `publish-guard` | The tree, commit messages, author addresses, and PR title and body, before a push or a PR to a public repository. | Stops on a word that must not go out, or when it runs out of time |
| `run-guard` | Git commands that would move the measured plugin trees while a measurement runs. | Stops |
| `shell-env` | The start of a conversation. | Makes zsh pass a `*` that matches no file as it is, only in Claude's own shell. Stops nothing |
| `usage-note` | How much of the 7-day usage is spent, at each message and after each tool call. | Tells each conversation when it is first known, at 80% and 90%, and when it will run out before the reset. |
| `usage-plan` | The pace of the 7-day usage, at each message. | Offers a free reset in hand when it would run out before the reset; past 130%, asks one conversation to notify your phone. Shows the stage of the week's usage and what to hold back |

One more gate (`fixit-guard`) has been resting since 2026-12-03, because it would not have stopped anything from 2026-11-19 to 12-03. Its code and tests stay. See the [README](https://github.com/son-risa/vicara/blob/main/README.md) for what it watches.

## About this repository

This repository is a snapshot of a private development repository, published without its history. Tests that need that history say so and skip.

The project was named ratchet (2026-09), then maynae (2026-10-11); the development repository became vicara on 2026-11-09, apart from the open-source maynae. Some file and environment variable names, such as `ratchet.json`, still carry the old name.

More: [README](https://github.com/son-risa/vicara/blob/main/README.md) · [plugin README](https://github.com/son-risa/vicara/blob/main/plugins/vicara/README.md) · [maynae](https://github.com/son-risa/maynae)

## License

MIT. See [LICENSE](https://github.com/son-risa/vicara/blob/main/LICENSE).
