# Ticket acceptance

**A green build answers whether the checks passed. The acceptance report shows which requirements those checks cover.** An omitted requirement can still escape both. Compare the plan with the original ticket, comments and design when assessing coverage.

## How a ticket becomes a check

1. Harness reads a repository checklist at `.harness/acceptance/ENG-123.json` when one exists. On a supported Vitest project without a checklist, a read-only Codex call extracts observable requirements from Linear before implementation. This adds one model call. The same plan survives retries.
2. Each item gets an ID, an expected outcome and a named proof. The worker can add the planned tests. The optional reviewer sees the plan and looks for omissions, weakened assertions and false positives.
3. Harness runs the repository checks on the staged patch. It reads a report only if its own command succeeded and the file changed during that command. It rejects duplicate evidence, skipped cases, partial names, missing results, invalid JSON and changes to the checklist.
4. Missing automated proof goes back to the worker before a push. There are up to three implementation attempts. Manual items and an absent plan remain explicit in a draft. The reviewer is optional.
5. The local run log contains `acceptance.json` with expected outcomes, evidence, status and the Git tree ID. The draft identifies the initial commit, coverage count and status per ID. Peer updates can change the patch. Run the same checks in CI on every head.

Run `harness verify ENG-123` to repeat the checks without implementing or publishing. It requires a complete plan with every item verified. It prefers the repository checklist, then the last generated plan for this repository and issue under `~/.local/share/harness/acceptance`. It does not refresh Linear. Start a new delivery after the ticket changes. A different machine needs the repository checklist or its own plan.

## Example

A ticket says that a failed save must retain the user's changes and permit retry. The test starts at the route, waits for Edit Ada, types a different name, clicks Save and observes the failure. It checks focus and the retained input. It clicks Save again and verifies the server's canonical name in the destination heading.

```json
[
  {
    "id": "AC-1",
    "expect": "Keep the edited name after an error and allow retry",
    "kind": "vitest",
    "name": "allows retry after an error without retyping"
  },
  {
    "id": "AC-2",
    "expect": "Match the approved switch in the default view",
    "kind": "story",
    "name": "view-pixels"
  }
]
```

See the [complete checklist](https://github.com/mikhailbartashevich/harness-react-rtkq/blob/main/.harness/acceptance/UI-42.json), [route tests](https://github.com/mikhailbartashevich/harness-react-rtkq/blob/main/tests/member.test.tsx) and [browser checks](https://github.com/mikhailbartashevich/harness-react-rtkq/blob/main/scripts/check-stories.ts). Harness CI runs `harness verify UI-42` against a pinned checkout.

## Evidence formats

| Kind     | How to supply it                                                                                                                                                                              | Pass rule                                                                                                         |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `vitest` | `test:ci` or `test` runs `vitest run`. Harness adds a private JSON reporter. For a custom script use `vitest run --reporter=default --reporter=json --outputFile.json=artifacts/vitest.json`. | Successful JSON report with exactly one matching trimmed `fullName`, including suite titles, and status `passed`. |
| `story`  | `test:stories` or `test:storybook` runs browser interactions and writes a boolean map to `artifacts/stories/results.json`.                                                                    | The named flag is true. Set the visual flag only after an independent image comparison.                           |
| `manual` | Name the missing reference or human decision.                                                                                                                                                 | Remains open. A standalone verification exits with an error.                                                      |

Ignore `artifacts/` in Git. For other test runners use explicit project adapters and a repository checklist. Automatic planning recognizes a plain Vitest script or a selected test script containing the standard report path. Other projects retain their existing delivery checks and show unmapped acceptance.

## How to avoid false confidence

- Walk the original ticket line by line. Include negative permissions, empty, pending, failure, retry and stale responses where relevant. Separate independent behaviors.
- Use MSW to supply responses. Render the real route with providers. Assert the visible state before and after each interaction. Use different values for typed data and server responses. Test HTTP details separately against the generated API client.
- Pin the viewport, fonts, browser and scale. Compare an approved Figma export or independent reference with the rendered story. Save expected, actual and diff images. A screenshot alone proves no match. Leave the criterion manual if a reference is missing.
- Try a plausible faulty implementation. A passing test that survives the fault needs a stronger assertion. The [route benchmark](../evals/frontend/checks/tests.ts) repeats this for nine faults.
- For high-risk work keep holdouts, expected images and check scripts under independent review or in protected CI. A timestamp and a test name cannot establish test semantics or prevent a trusted project script from fabricating results. The local checklist freezes the mapping only. Agent plans can miss clauses. No score certifies unstated intent.

## Scope is part of acceptance

The read-only planner also records edit restrictions. If the ticket explicitly limits edits to named files, Harness compares those paths with the staged diff on every attempt. A rename checks both paths. Out-of-scope edits return to the worker before project checks. The allowlist depends on extraction and applies to this planning path. Use independent CI path rules for critical boundaries.
