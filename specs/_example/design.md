# Design: export the task list to CSV

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

## State owner

The server owns the tasks and decides which ones match. The page owns the current filter and passes it along. The export stores nothing.

## Interfaces

- Added: `GET /tasks/export?status=<status>`, which returns `text/csv`. `status` is optional and takes the same values as the list. Any other value gets a 400 and no file.
- Changed or removed: none. Old clients never call the new endpoint.

## Data flow

1. The lead presses Export CSV.
2. The page requests the export with its current filter, without a page number.
3. The server runs the list query without the page limit and writes the rows as CSV.
4. The page saves the file only after a complete, successful response.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| The export uses the same filter and sort code as the list | Binding | A second copy would drift, and the file would stop matching the screen |
| The export follows the same access rules as the list | Binding | It must not reveal a task the lead cannot see |
| Titles that could run as formulas are neutralized on the server | Binding | Every future client gets the protection |
| No new dependency | Binding | Three columns of CSV do not justify one |
| Prefer a pure function that turns rows into CSV text | Preference | Easy to test, but a well-tested helper already in the codebase is fine |

New dependencies: none.

## Alternatives

- **Build the file in the browser from the loaded rows.** Rejected: the browser holds only one page.
- **Prepare the file in the background and send a link.** Rejected: more parts than a list of this size needs.

## Trade-offs

The request stays open while the file is built, so a very large list would be slow.

## Rollback

Revert the button, then the endpoint. No data is written, so there is nothing to clean up.
