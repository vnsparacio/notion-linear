# Spec `<ENG-n>` `[notes]`

Draft a short spec, get the owner's decision on it, stop. The owner reviews intent once, before any code. One approved spec can cover several small tickets.

A spec lives at `specs/<ticket-id>/`, for example `specs/ENG-12/`, and arrives as its own pull request with no code in it. Templates are in [specs/_template](../../specs/_template/spec.md). A finished one is in [specs/_example](../../specs/_example/spec.md).

## 1. Does this need a spec?

| The change | Do this |
| --- | --- |
| Already covered by an approved spec | No new spec. Cite the path and requirement id in the ticket and the PR: `specs/ENG-12 F3` |
| Mechanical: a rename, a typo, a version bump with no behavior change | No spec |
| One component, one implementation ticket, and no new dependency, interface or stored data | `small.md`, copied to `specs/<ticket-id>/spec.md` |
| Anything else | All four files: `spec.md`, `design.md`, `checks.md`, `plan.md` |

If a change seems covered but no requirement id fits it, it is not covered.

## 2. Draft

The spec ticket is worked like any other: gate, claim and branch as in [work-ticket.md](work-ticket.md). Its only deliverable is the spec. If there is no ticket yet, propose one as in [decompose.md](decompose.md) and wait.

1. Read the ticket, the notes, the code involved, and every approved spec that touches the same behavior.
2. Observe the current behavior. Do not describe it from memory.
3. Copy the templates and fill in `spec.md` first. Keep the "Owner's test" line in each file; it is what the owner reads against. Remove unused placeholders.
4. Look for the disputed case: where could two reasonable engineers build different things? Put each one under Decisions.
5. Write `checks.md` before `design.md`. For each check, name a plausible wrong version that it would catch. If you cannot, rewrite the check.
6. Write `design.md` and `plan.md`. Mark each constraint as binding or a preference (section 4).
7. Cross-check. Every example and failure state is covered by a check row with a requirement id. Every id appears in a step of the plan. Every binding item has a check that would catch a breach, or is listed under Needs judgment.

With `small.md`, work through its sections in the same order.

Keep it short. If the owner cannot read it in one sitting, propose a split.

## 3. Ask, do not decide

Put these to the owner:

- A disputed case where the options look different to the user.
- Exact copy, when the wording changes what the user understands or does.
- Anything existing users or old clients would lose.
- A new dependency, service or recurring cost.
- Deleting, migrating or exposing data.
- Leaving out something the ticket asks for, or adding something it does not.
- A risk someone has to accept.
- A conflict with an approved spec.

For each: the question, the options with what each one costs, and your recommendation. Ask in the session if the owner is there. Record an answer under Decisions with the role of whoever gave it, such as "the owner", never a name; it settles that question, not the spec. If the owner is not there, write `open` under Decisions and list it under Unresolved questions in the approval record. Never write a recommendation as if it were a decision.

Decide the rest yourself and say so in the spec: internal names, file layout, test structure.

## 4. What approval settles

**Product and design.** The happy path, at least one failure path, and exact copy, empty states, navigation and accessibility where they matter. If a visual choice is hard to put in words, attach a picture.

**Architecture and method.** Every item is marked as one of two kinds:

| Kind | Meaning | Example |
| --- | --- | --- |
| Binding requirement | Must hold in the merged code. Departing from it needs an amended spec | "Use the shared date helper" |
| Preference | A suggested way. The worker may do something simpler and say why in the PR | "Prefer a pure function for the parser" |

An unmarked item is a gap in the spec: mark it before asking for approval. A rule that should outlive this change is proposed for `docs/decisions.md` as a follow-up ticket.

**The decision itself.** The owner does one of four things: approve this exact revision, ask for a specific change, split it, or decline it.

## 5. Open the pull request

Follow Ship and hand off in [work-ticket.md](work-ticket.md), with the approval record in the PR description. The planner drafts all eight fields. The decision stays `pending`; only the owner makes it. Merging closes the spec ticket, and the implementation gets its own tickets.

- **Spec path and revision**: `specs/<ticket-id>/` and the full commit SHA of the PR head. Update it after every push.
- **Owner and decision**: the role that decides, never a name, and `pending`.
- **Mandatory constraints**: the binding items.
- **Permitted choices**: the preferences, and what else the worker may choose.
- **Accepted risks**: the risks the owner takes on by approving.
- **Required checks**: requirement ids, validation commands, and anything under Needs judgment.
- **Merge path**: who may merge the implementation, and after what.
- **Unresolved questions**: each with the role that answers it and the requirement ids it blocks, or "none".

The record is not a file in the spec folder, because a commit cannot contain its own SHA. [approval.md](../../specs/_example/approval.md) in the example shows one filled in.

Then stop. Do not start the implementation.

## 6. After the owner decides

- **Approve**: the owner merges the PR. The merge is the approval, and it covers the revision that was merged. A comment is not approval, because agents may post from the owner's account.
- **Ask for a change**: one round of [address-review.md](address-review.md). Update the revision in the record.
- **Split**: narrow this PR to the first part, and propose a ticket for each of the others.
- **Decline**: the owner closes the PR. Nothing is built from it, and the owner decides what happens to the ticket.

**A merged spec permits ticket creation, nothing more.** Create the tickets listed in `plan.md` as in [decompose.md](decompose.md); the merged plan stands in for its proposal table. A small spec has no `plan.md`: create one implementation ticket, separate from the spec ticket, from its Plan section. Each ticket names the spec path, its requirement ids and the approved commit on `main`. Fetch first, so the answer does not come from an old copy:

`git fetch origin && git cat-file -e origin/main:specs/<ticket-id>/spec.md && git log -1 --format=%H origin/main -- specs/<ticket-id>`

If it fails or prints no commit, stop: create no ticket and report it.

Only the owner authorizes execution. Do not create a ticket whose requirement ids are blocked by an unresolved question. The answer changes the spec, so it goes through section 7.

## 7. Changing an approved spec

- Any change to the meaning needs fresh approval: a new ticket and pull request that edits the same folder, with a new approval record.
- Say which requirement ids changed. Never renumber or reuse an id; mark a dropped one `withdrawn`.
- List the open tickets that cite those ids. They should not continue until the owner has merged the change and the tickets name the new commit.
- A worker who finds the spec wrong stops and reports it. The code does not quietly depart from the spec.

## Never

Put code in a spec PR, record a decision the owner did not make, merge, authorize a ticket, or put a Notion page, data source or view ID, private name, email address or token in a spec.

End with 2 lines at most: the PR link, and the number of questions waiting for the owner.
