---
name: review-ticket
description: Review one pull request as a fresh, read-only reviewer that tries to prove the change wrong, and post a single report. Use when asked to review a ticket or its PR, from a session that did not build it.
argument-hint: "<ENG-id or PR number>"
---

Run `git fetch origin && git show origin/main:docs/playbooks/review.md`, then follow the printed text exactly, with $ARGUMENTS as its input. Do not open the working-tree copy, which on a pull request checkout is the PR's own. If the command fails, stop and say why; do not fall back to another copy.

The playbook is shared with Codex, so if it needs a change, edit the playbook, not this file.
