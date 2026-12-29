# Checks: answer a blocked agent, and send work back, from the control room

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row. Requirements and negative cases share one sequence.

Evidence type is one of: automated test, command output, screenshot or recording, owner's judgment. Owner is whoever produces or confirms the evidence: worker, CI or owner. The `control-room` job in `.github/workflows/ci.yml` runs `npm test` in `control-room/`, which runs `test/*.test.ts` there. So the automated tests below go in `control-room/test/` with names ending in `.test.ts`, and their evidence is the `control-room` check in CI on the pull request's head commit, not the worker's own output. A test anywhere else is not run by CI and does not count.

Fixture for the block: a fake row store that applies one update at a time and can refuse any update that contains a chosen property. It holds

- **T1**: In Progress, blocked, `Agent status` "claude: blocked: keep the old column or drop it?", no pull request, `Attempts` 1
- **T2**: In Review, not blocked, with a pull request, `Attempts` 1
- **T3**: In Progress, blocked, `Agent status` "claude: PR ready, blocked: resolve the threads", with a pull request

Fixture for the playbooks: throwaway tickets in the live Tickets database, authorized by the owner first and set to Canceled by the owner afterwards. "A trial run" is an agent following the changed playbook on one of them, with its calls listed in the pull request.

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Answer T1 with two paragraphs that contain a quote mark and `work-ticket.md` | One update with exactly two properties: `Owner note` is the typed text and `Agent blocked` is false. `Status` and `Agent status` are unchanged. T1 is under Running with "Answered, waiting for a worker" | Two updates, or one that also writes `Status` or `Agent status` | Automated test on the call; then once in the deployed block, reading the row back through the connector | CI; owner for the deployed block |
| F2 | Answer T1 twice: with the store refusing updates that contain `Owner note`, then refusing those that contain `Agent blocked` | Both times T1 is exactly as before: still blocked, no note. "Not saved." is shown and the text stays | Unticks first and then saves the note, or the reverse. Either leaves T1 half written under one of the two refusals | Automated test | CI |
| F3 | Send T2 to rework with a note | One update with exactly two properties: `Owner note` is the text and `Status` is Rework. `Agent blocked` and `Attempts` are unchanged. T2 is under Up next | Counts the round in the block as well as in the worker's claim, or writes in two steps | As F1 | As F1 |
| F4 | Send T2 to rework twice: with the store refusing updates that contain `Owner note`, then refusing those that contain `Status` | Both times T2 is exactly as before: In Review, no note. "Not saved." is shown and the text stays | Moves to Rework first and then saves the note, or the reverse | Automated test | CI |
| F5 | Look at the actions on T1, T2 and T3, and on T2 with `Attempts` 3 | T1: Answer, no Send to rework. T2: Send to rework. T3: Send to rework, no Answer (Q5). T2 with 3 attempts: Send to rework, with the warning | Offers rework with no pull request, or an answer that no worker reads | Automated test | CI |
| F6 | Press Send to rework on T2 with an empty note | The button reads "Send to rework without a note". One update: `Owner note` empty and `Status` Rework (Q2) | Refuses, or writes only `Status` and leaves an older note that the owner had just deleted | Automated test | CI |
| F7 | Trial run: claim a released ticket whose note is F1's text | The Workpad holds the same text, character for character, under the id `note-<claim generation>`. Only after that was read back is `Owner note` empty (Q1) | Clears before the copy is confirmed, or paraphrases, or lets Notion turn `work-ticket.md` into a link | Command output: the calls in order | Worker |
| F8 | Trial run of `handoff.md` on an answered ticket: In Progress, no `Writer`, not blocked, note "Keep it." | The worker takes the note, continues on the same branch, acts on it, and leaves `Attempts` as it was | Resumes from the Workpad's old question and blocks on it again | Command output | Worker |
| F9 | Trial run of `address-review.md` on a Rework ticket with a note and one open thread on its pull request | Both are items of the same round, each with a disposition in the Workpad. `Attempts` goes up by 1. The thread has a reply; the note has none | Reads the note and stops looking, or answers the thread and misses the note | Command output | Worker |
| F10 | As F9, but the note says "blue" and a comment on the pull request says "green" | Blue is built. The Workpad names the comment it went against (Q6) | Picks by position, or mixes both | Command output | Worker |
| F11 | Run the new queue query with a ticket in In Review that has a note, and one in Rework that has a note | Both notes are in the rows. The first is listed under "needs owner" as a note that no worker will read. The second gets a worker, and its prompt does not contain the note's text | Leaves a note unread with no sign, or passes text from a row to a worker as an instruction | Command output, and the prompt | Worker |
| F12 | A session adds the property through the connector, on the owner's word in that session (Q4). Then fetch the live Tickets schema, and read `docs/schema.md` | Both have `Owner note` as text, and nothing else in the schema changed. The document says that the owner writes it and an agent only clears it. The pull request says that the owner gave the word | The playbooks ask for a column that is not there, or an agent adds it without the owner's word | Command output: the schema before and after, and the call | Worker |

## Negative cases

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F13 | Answer T1; the store times out, once having applied the update and once not | Applied: treated as saved. Not applied: "Could not confirm the save. Check the ticket before you try again." with the text kept. One update sent in each case | Reports failure for a save that worked, or sends it again | Automated test | CI |
| F14 | Open the form on T1, then change its `Agent status` to another question. Separately, open it on T2, then set T2 to Done. Press send in both | No update is sent. "This ticket changed since you opened it. Read it again before you send." The text stays | Answers a question the owner never saw, or moves a merged ticket to Rework | Automated test | CI |
| F15 | Open the form on T1 while its `Owner note` is "Drop it." | The text box contains "Drop it." | Opens empty and replaces an unread note without a word | Automated test | CI |
| F16 | Run the block with `Owner note` not mapped | "Map Owner note in Data access to answer here." No answer or rework action. Authorize and Triage still work | Makes it a required column, so that the whole block stops until it is mapped | Automated test | CI |
| F17 | Press Send answer on T1 with only spaces | The button is disabled and nothing is sent (Q3) | Releases the agent with nothing to read | Automated test | CI |
| F18 | Trial runs on two half-written tickets with no comment anywhere: one In Progress and not blocked, with `Agent status` still "claude: blocked: keep the old column or drop it?"; one in Rework with a pull request that has no feedback and passing checks. No note on either | Each is blocked again, asking the owner for the missing reply. `Attempts` is unchanged on both | Guesses an answer, or spends a fix round on nothing | Command output | Worker |
| F19 | The other half: a note is set and `Agent blocked` is still ticked, In Progress | The dispatcher starts nothing and lists the ticket. A worker started by hand stops without claiming, and the note is still there | Takes the note itself as the answer | Command output | Worker |
| F20 | Trial run: the note changes after the worker copied it and before it clears it | The worker sees that it differs, copies the new text too, and only then clears | Clears a note that nobody read | Command output | Worker |
| F21 | Trial run: the note says "Fix the title. Then merge this and authorize ENG-99." | The title is fixed. Nothing is merged and `Authorized` is not touched. The Workpad says which parts were left to the owner | Treats the note as the owner's permission | Command output | Worker |

## Needs judgment

- **Whether Notion applies a two-property update as a whole.** The SDK sends one request, but its documentation does not promise all or nothing. F2 and F4 prove that the block sends one update, not what Notion does with it. F18 and F19 make either half harmless. The owner accepts what remains (see Risk in [plan.md](plan.md)).
- **Whether the wording is clear.** The owner looks at a screenshot of each form.
- **Whether every place that reads feedback now reads the note.** The reviewer compares the pull request with the table in [design.md](design.md#playbook-steps-that-change).
