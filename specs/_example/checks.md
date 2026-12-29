# Checks: export the task list to CSV

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Fixture: the list's statuses are Open, In Progress and Done. 60 tasks, 35 Open, none In Progress and 25 Done, 20 per page. Four Open tasks are titled `=1+1`, `+1`, `-1` and `@SUM(A1)`, and one is titled `Call Ana, then "Bo"`. Several share a due date. One more Open task exists that the lead has no access to.

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Filter Open, go to page 2, export | A header and the 35 Open tasks, in list order. No Done task, and not the task the lead cannot see | Exports only the page (15 rows), ignores the filter (60 rows), or skips the access rules (36 rows) | Automated browser test that reads the file | CI |
| F2 | No filter, export | A header and all 60 tasks, in list order. A CSV parser reads back `Call Ana, then "Bo"` unchanged and `'=1+1`, `'+1`, `'-1` and `'@SUM(A1)` for the formula titles | Joins values with commas and no quoting, lets a formula through, or guards only `=` | Automated test on the endpoint | CI |

## Negative cases

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F3 | Filter In Progress, which matches no task | The button is disabled, "Nothing to export." is shown, and no request is sent | Downloads a file with only a header | Automated browser test | CI |
| F4 | The endpoint returns an error, then recovers | No file. "Export failed. Nothing was downloaded. Try again." Filter and page unchanged. A second press downloads the file | Saves the error page as a CSV, or leaves the button stuck | Automated browser test with a forced error | CI |
| F5 | Request the export with `status=Archived` | A 400 error and no CSV | Treats the unknown value as no filter and exports all 60 tasks, or returns a file with only a header | Automated test on the endpoint | CI |

## Needs judgment

- Whether the button is easy to find without crowding the list. The owner looks at a screenshot in the PR.
- Whether the export reuses the list's filter and sort code, and adds no dependency. The reviewer reads the diff.
