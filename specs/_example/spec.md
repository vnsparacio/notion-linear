# Example: export the task list to CSV

An invented product, to show the size and tone of a finished spec. Nothing here is built.

> Owner's test: could two reasonable engineers read this and build different things? Decide the disputed case now, under Decisions.

## User

A team lead who sends a weekly list of open tasks to someone without an account.

## Problem

They copy rows by hand, one page at a time, and sometimes miss a page.

## Current behavior

The task list shows 20 rows per page. It can be filtered by status and is sorted by due date, then by task number. There is no export.

## Desired outcome

An **Export CSV** button above the list downloads the tasks the lead is looking at as one file.

## Non-goals

- Choosing columns. The file always has Title, Status and Due.
- Other formats, scheduled exports, and emailing the file.
- Any change to the list, its filter or its paging.

## Examples

- Filter set to Open, 35 open tasks, the lead is on page 2. The file has a header and 35 rows, in the order of the list.
- No filter, 60 tasks. The file has a header and 60 rows.
- A task titled `Call Ana, then "Bo"` opens in a spreadsheet as one cell with the same text.
- A task titled `=1+1` appears in the file as `'=1+1`, so a spreadsheet shows text and does not run it.

## Failure states

- **Nothing matches the filter.** The button is disabled, with the text "Nothing to export." beside it.
- **The export fails.** No file is downloaded. The message is "Export failed. Nothing was downloaded. Try again." The filter and page stay as they were, and the button works again.
- **Unknown status.** A request for a status the list does not have, such as `status=Archived`, gets an error and no file. It is never treated as no filter. The button cannot send one, so only a hand-made or faulty request reaches this.

## Decisions

| Disputed case | Options | Decision | Decided by |
| --- | --- | --- | --- |
| A filter is on and the results span several pages. What is exported? | The current page, every match on all pages, or every task | Every match on all pages. The lead set the filter on purpose, but the page break is only a display limit | Product owner |
| A title starts with `=`, `+`, `-` or `@` | Export it unchanged, or put `'` in front | Put `'` in front. An altered title is a smaller harm than a formula that runs on the recipient's machine | Product owner |
