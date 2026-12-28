# Checks: <what changes>

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row. Requirements and negative cases share one sequence.

Evidence type is one of: automated test, command output, screenshot or recording, owner's judgment. Owner is whoever produces or confirms the evidence: worker, CI or owner.

Fixture: <the data every check starts from>

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | <state and action> | <observable result> | <plausible mistake> | <type> | <who> |

## Negative cases

What must not happen, or must fail cleanly. One for each failure state in [spec.md](spec.md).

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F2 | <bad or missing input> | <clean failure, and what stays unchanged> | <plausible mistake> | <type> | <who> |

## Needs judgment

What no check above can settle, and who looks at it. Write "none" if nothing.
