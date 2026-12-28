# Notion tracker reference

The exact Notion operations every playbook uses. Tickets are rows in the Tickets database (`ENG-n`); projects are rows in Projects. Schema: `docs/schema.md`.

Use the Notion connector. Property names below are exact. Checkbox values are `"__YES__"` and `"__NO__"`.

## IDs

Page, data source and view IDs are in `config/notion.local.json`, which is git-ignored and exists only in the main checkout. From a worktree, read it there:

```bash
cat "$(git rev-parse --path-format=absolute --git-common-dir)/../config/notion.local.json"
```

If the file is missing, search Notion for the Tickets database under the Engineering page and tell the owner the file needs creating from `config/notion.example.json`. Never write an ID into a committed file.

## Find a ticket

By number: query the Tickets data source in rows mode with a filter on `Ticket ID` (`propertyType: "auto_increment_id"`, `number_equals`). Then fetch the page URL it returns. The fetch gives the properties, the body, and the parent data source URL.

## Queue

One SQL query returns one compact row per candidate. Substitute the two data source URLs and this repository's `owner/name`:

```sql
SELECT t."Ticket ID" AS id, t."Title" AS title, t."Status" AS status,
       t."Route" AS route, t."Priority" AS priority, t."Attempts" AS attempts,
       t."Branch" AS branch, t."PR" AS pr, t.url AS url,
       (SELECT COUNT(*) FROM "<tickets>" b, json_each(t."Blocked by") j
         WHERE b.url = j.value
           AND b."Status" NOT IN ('Done','Canceled','Duplicate')) AS open_blockers
FROM "<tickets>" t, json_each(t."Project") pj
JOIN "<projects>" p ON p.url = pj.value
WHERE p."Repo" = ?
  AND t."Authorized" = '__YES__'
  AND t."Runner" = ?
  AND t."Route" IS NOT NULL
  AND t."Status" IN ('Ready for Agent','Rework','In Progress')
```

Parameters: the repo, then the runner (`Claude` or `Codex`).

A row is startable when its status is Rework or In Progress, or when it is Ready for Agent with `open_blockers` = 0. This mirrors the `Dispatchable` formula, which the connector cannot read: it returns formula values as references.

If the workspace plan refuses a query over two data sources, drop the join, and filter by project instead: first list this repo's project URLs from Projects (rows mode, `Repo` equals the repo), then keep tickets whose `Project` is one of them.

## Claim

Update the ticket's properties in one call:

- `Status`: `In Progress`
- `Agent status`: `<tool>: <one line>` (for example `claude: planning`)
- `Attempts`: previous value plus 1
- `Branch`: the branch name

Then write the plan into the Workpad.

## Workpad

The ticket body ends with a collapsed `Workpad` section. It is the ticket's durable state: a different agent must be able to continue from it alone.

```markdown
Tool / route / attempt: <claude|codex> / <route> / <n>
Branch: <branch> @ <short sha>
Plan
- <3 to 6 bullets>
Verification: <how each acceptance check will be checked>
Progress
- <verified facts, not intentions>
PR: <url>
Review: <feedback id or thread> -> <what was done>
Stop reason / next owner action: <or "none">
```

Edit it with targeted search-and-replace on the ticket page. Never replace the whole page body, and never create a separate page for a plan, a diff or a run.

## Hand off for review

- `PR`: the pull request URL
- `Agent status`: `<tool>: PR ready` plus anything the owner should look at
- `Status`: `In Review`, but only in a repository with no `scripts/pr-status.mjs`. Where that script exists, leave the status alone; the dispatcher sets In Review once the PR is merge-ready.

## Blocked

- `Agent blocked`: `"__YES__"`
- `Agent status`: `<tool>: blocked: <reason and the exact owner action>`
- Record the same in the Workpad, then stop. Do not wait or poll for a reply.

Untick `Agent blocked` when you pick the ticket up again.

## Follow-up ticket

Create a page whose parent is the Tickets data source. Never omit the parent.

- `Title`, `Project` (same project), `Type`, `Workstream`
- `Status`: `Backlog`
- `Source`: `Worker follow-up`
- `Blocked by`: only real dependencies
- Leave `Authorized`, `Runner` and `Route` unset. Put a recommended route in the body.

Body: the same headings as the Ticket template (Goal, Scope and exclusions, Acceptance checks, Validation, Dependencies and routing, Workpad).

## Session log

Post a comment on the project's row page. One comment per session, using the template in `handoff.md`.

## Never

Tick `Authorized`. Set `Runner` or `Route`. Set `Status` to Ready for Agent, Done, Canceled or Duplicate. Create a page without a parent. Create a page outside the two databases, other than a doc under your project's row. Assign a ticket to a person.
