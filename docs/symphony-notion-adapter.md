# Symphony tracker adapter for Notion

Status: built and merged on the owner's fork of Symphony ([D12](decisions.md#d12-the-symphony-adapter-lives-on-the-owners-fork)). Tested against stubs only: it has not made a live call to Notion, and the smoke test has not been run.

## Why an adapter

[Symphony](https://github.com/openai/symphony) polls an issue tracker and runs one Codex worker per ticket. Its tracker boundary is pluggable: release 0.0.3 ships adapters for Asana, GitHub, GitLab, Jira and Linear, selected by `tracker.kind`. There is no Notion adapter upstream. This document is the adapter profile that SPEC.md section 11.2 requires, written before the code.

The contract is small:

- two required reads: `fetch_issues_by_states(state_names)` and `fetch_issues_by_ids(issue_ids)`
- optional provider-native agent tools, executed in the Symphony host process with the tracker credential

The orchestrator never writes to the tracker. Workers change ticket state through the agent tool.

## Shape of the change

In the Elixir implementation, following the existing adapters (each is about 620 to 760 lines across three modules):

| File | Purpose |
|---|---|
| `lib/symphony_elixir/notion/adapter.ex` | Implements the `SymphonyElixir.Tracker` behaviour, validates config |
| `lib/symphony_elixir/notion/client.ex` | REST calls, pagination, rate limits, normalization to `Tracker.Issue` |
| `lib/symphony_elixir/notion/agent_tool.ex` | The `notion_api` tool and its allowlist |
| `lib/symphony_elixir/tracker.ex` | Register `"notion" => SymphonyElixir.Notion.Adapter` |
| `lib/symphony_elixir/config/schema.ex` | Accept the provider keys below |

## Configuration

```yaml
tracker:
  kind: notion
  provider:
    data_source_id: "<Tickets data source id>"
    repo: "owner/name"          # only tickets whose project has this Repo
    runner: "Codex"             # only tickets with this Runner
    api_key: $NOTION_API_KEY    # host-side secret reference
  required_labels: ["route:standard"]
  active_states: ["Ready for Agent", "In Progress", "Rework"]
  terminal_states: ["Done", "Canceled", "Duplicate"]
```

| Provider key | Required | Default | Notes |
|---|---|---|---|
| `data_source_id` | yes | | The Tickets data source |
| `repo` | yes | | Scope. One Symphony workflow serves one repository |
| `runner` | no | `Codex` | Keeps Symphony off tickets meant for the Claude dispatcher |
| `api_key` | yes | `$NOTION_API_KEY` | A Notion internal integration token, shared only with the Engineering hub |
| `endpoint` | no | `https://api.notion.com` | |
| `notion_version` | no | pinned in code | The Notion-Version header |
| `properties` | no | this schema | Map of normalized field to property name, for a differently named database |

In Review and Merging are deliberately neither active nor terminal. Per the spec, a worker whose ticket leaves the active set is stopped and its workspace is kept, which is the hand-off behaviour wanted at review.

A deep route is a second workflow file with `required_labels: ["route:deep"]`.

Validation errors: `missing_notion_data_source_id`, `missing_notion_repo`, `missing_notion_api_token`, `invalid_notion_endpoint`.

## Normalization

| `Tracker.Issue` field | Source in Notion |
|---|---|
| `id` | Page ID of the ticket row |
| `native_ref` | `{page_id, data_source_id, ticket_number, url}` |
| `identifier` | `Ticket ID` prefix and number, for example `ENG-12` |
| `title` | `Title` |
| `state` | `Status` option name, spelling preserved |
| `labels` | Lowercased: `runner:<Runner>`, `route:<Route>`, `ws:<Workstream>`, `type:<Type>` |
| `priority` | Urgent 1, High 2, Medium 3, Low 4, otherwise null |
| `dispatchable` | The `Dispatchable` formula's boolean |
| `blocked_by` | One entry per `Blocked by` relation, page ID only |
| `branch_name` | `Branch`, or null |
| `url` | Page URL |
| `assignee_id` | Always null; assignee is for humans |
| `description` | Page body as Markdown, fetched only when `dispatchable` is true |
| `created_at`, `updated_at` | Created time and last edited time |

A record is malformed when `Ticket ID`, `Title` or `Status` is empty, or when `Dispatchable` is missing or not a boolean. Malformed records are omitted from a state poll and logged; a refresh by ID fails instead, as the spec requires.

The adapter does not re-derive the dispatch gate. It reads the formula, so the rule lives in one place: the database.

## Requests

- **Poll:** one data-source query filtered on `Status` in the requested states, `Runner` equals the configured runner, and `Repo` equals the configured repo. Page size 100, following the cursor until exhausted.
- **Refresh:** one page retrieval per ID. Pages that are archived, trashed or no longer in the data source are omitted.
- **Body:** fetched per dispatchable candidate, not per row.
- **Empty input:** an empty state list or ID list returns an empty result with no request.

Rate limits: Notion documents roughly 3 data-source queries per second per connection. A 5-second poll is far inside that. HTTP 429 maps to `tracker_rate_limited` and honours `Retry-After`.

## Agent tool: `notion_api`

One tool, executed on the host. The worker never sees the token.

Allowed:

- Update the current ticket's properties, limited to `Status`, `Agent status`, `Agent blocked`, `Attempts`, `Branch` and `PR`
- Clear the current ticket's `Owner note`, after the worker has copied it to the Workpad ([Owner note](playbooks/tracker.md#owner-note))
- Read and append blocks in the current ticket's page body (the Workpad)
- Read and add comments on the current ticket
- Create a ticket in the same data source, forced to Status Backlog with `Authorized` unticked (follow-up work)
- Read other tickets in the same data source

Refused:

- Any write to `Authorized`, `Runner`, `Route`, `Project` or `Blocked by`
- Writing text in `Owner note`
- Setting `Status` to Done, Canceled or Duplicate
- Any page, database or data source outside the Tickets data source
- Archiving or deleting

This makes the authorization gate enforced in code for Codex workers. In Linear it was a convention.

## Errors

| Situation | Category |
|---|---|
| Unknown `tracker.kind` | `unsupported_tracker_kind` |
| Missing or invalid provider key | `invalid_tracker_config` |
| Secret reference not resolvable | `missing_tracker_secret` |
| Transport failure | `tracker_request` |
| Non-success status other than 429 | `tracker_status` |
| Payload missing expected fields | `tracker_response` |
| Cursor repeated or missing with `has_more` | `tracker_pagination` |
| HTTP 429 | `tracker_rate_limited` |

## Tests

Only tests against stubs (item 1) have been run. There has been no live run, so items 2 to 4 are still open.

1. Unit tests against a stubbed client, mirroring the existing adapters: normalization, malformed records, pagination, empty inputs, rate-limit handling, tool allowlist.
2. The Symphony smoke test with one documentation-only ticket: one workspace, one branch, one linked PR, a stop at In Review.
3. Negative cases: a ticket with no `Route`, one with an open blocker, one unauthorized. Each must be left alone.
4. Two independent tickets, with one stopped and resumed from its Workpad.

## To verify against a live Notion

These were open before the code was written, and stubs cannot settle them.

- The current Notion API version and the exact data-source query and page-content endpoints.
- That the REST API returns formula values, and the shape of a boolean formula result. The MCP connector returns only a reference.
- That a query can filter on the `Repo` rollup. If not, scope by `Project` relation IDs instead.
- That an internal integration shared with the hub page can read and write only what is under it.
