# Insights

`insights`: how many authorized tickets got through, how long they took and how many fix rounds they needed. The requirements are [specs/ENG-66](../../specs/ENG-66/spec.md).

**It only reads.** Change no ticket, make no page, view or property, and commit nothing. The report is shown in the session and not saved. The query result stays in `.scratch/`, which is git-ignored.

## 1. Query the tickets

One query over Tickets and Projects, with the Notion connector's query tool in SQL mode. The data source URLs come from `config/notion.local.json` ([IDs](tracker.md#ids)). The parameter is `0`.

```sql
SELECT t."Ticket ID" AS id, t."Authorized" AS authorized, t."Status" AS status,
       t."Route" AS route, t."Runner" AS runner, t."Type" AS type,
       (SELECT group_concat(p."Name", ', ') FROM "<projects>" p, json_each(t."Project") j
         WHERE p.url = j.value) AS project,
       t."Attempts" AS attempts, t."PR" AS pr, t."Activity" AS activity
FROM "<tickets>" t
WHERE t."Authorized" = '__YES__' AND t."Ticket ID" > ?
ORDER BY t."Ticket ID"
```

- Keep the column names and the `ORDER BY`: the script refuses a result without them.
- Save each result, the whole JSON with its `has_more`, as `.scratch/insights-1.json`. If the tool saved a large result to a file, copy that file. Otherwise write it exactly as returned: every row, with no value trimmed or repaired.
- While a result says `has_more: true`, run the query again with the highest `id` of that result as the parameter, and save it as the next number.

## 2. Run the script

From the repository, so that `gh` reads its pull requests. Name every page, in order:

```bash
node scripts/insights.mjs .scratch/insights-1.json
```

## 3. Show the output

Show what it printed, every line, in a code block. Compute no figure yourself: no sum, average or percentage, and nothing from memory. Remarks in words are fine. If it printed `No report.`, show that line and the one under it, and stop. Do not report from the query result by hand.

## What the figures count

- Only tickets with `Authorized` ticked. One that was unticked later drops out.
- Each ticket is counted once, by the first of these that holds:

| Count | When |
| --- | --- |
| merged | The pull request in `PR` is merged, whatever `Status` says, `In Review` included |
| canceled | `Status` is Canceled or Duplicate |
| done without a merge | `Status` is Done |
| open | Anything else |

- **Times** end at GitHub's merge time. "Authorized to merged" starts at the first `gate` line in `Activity` that says yes, so "n of m" says how many merged tickets have one.
- **Fix rounds** are `Attempts` minus 1, on merged tickets. Above two shows as 3+.
- **Not recorded** lists what could not be read, figure by figure. Canceled tickets aside, a `PR` of another repository counts only there, because whether it merged cannot be read.
- Runner and project rows appear once there is more than one value.
