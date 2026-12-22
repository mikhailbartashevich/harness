# First React delivery study

See [current routing](models.md) and [repeat measurements](model-results.md). This page describes the earlier runner and its original sample.

20 December 2026 · macOS arm64 · Node 26.15.1 · Codex CLI 0.172.0 · React 19.3.1 · TypeScript 7.0.2

[Full time and token tables](measurements.md) · [Frontend data](../evals/frontend/results.json) · [Setup and RTK data](../evals/results.json) · [Acceptance design](acceptance.md) · [Demo](https://github.com/mikhailbartashevich/harness-react-rtkq)

## Recommendation

Start with **GPT-6.2 Astra medium** for bounded frontend work and **GPT-6.2 Sol medium** with independent regression checks for concurrent cache updates. Sol passed all seven frontend tasks and the stronger route follow-up. It passed both original RTK trials but missed the refresh case in a later trial with separate planning. The current runner selects explicit stage profiles.

| Work                               | First profile to try | Evidence                                                                                                | What to keep in CI                                                                                   |
| ---------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| New component from a design system | 6.2 Astra medium     | 17.2 s, 655 output tokens. All 12 matched the default reference.                                        | Pixels, roles, controlled state, focus and RTL                                                       |
| Change an existing component       | 6.3 Astra medium     | 17.2 s, 655 output. 6.2 Astra medium used 649. All 12 passed.                                           | Preserve selection and callbacks during reorder, concurrent archive, failure and retry               |
| React Hook Form                    | 6.2 Astra medium     | 28.2 s, 1,196 output. 6.1 Terra medium was one second faster. Eight passed.                             | Strict resolver types, dynamic rows, normalization, duplicate handling, focus after server rejection |
| Search and pagination              | 6.2 Astra medium     | 25.0 s, 1,056 output. All 12 passed.                                                                    | Debounce, encoded query, stale result race, cursor retry, deduplication and empty state              |
| Conditional API write              | 6.2 Astra medium     | 12.8 s, 443 output. Eleven passed.                                                                      | Encoded IDs, If-Match, JSON, 412, 422, bounded 503 retry, abort                                      |
| Storybook CSF3 stories             | 6.2 Astra medium     | 10.7 s, 343 output. All rendered and nine compiled.                                                     | Strict args types, controlled interactions, keyboard, empty and RTL states                           |
| Vitest route coverage              | 6.2 Astra medium     | 27.4 s, 1,103 output on the stronger prompt. Nine complete passes.                                      | Real route, MSW responses, RTL clicks and an independent mutation check                              |
| Concurrent RTK Query writes        | 6.2 Sol medium       | 2/2 complete passes. Mean 98.7 s and 4,078 output. 6.1 Sol medium also passed its single run in 87.5 s. | Late failures after refetch, tenant isolation, independent stores and all completion orders          |

A success tie measures the limits of these fixtures. It gives little evidence of a general quality advantage. Times within a few seconds should carry little weight.

## Why a green suite missed a broken UI

Each profile wrote Vitest tests for a real router subtree with React Hook Form, a generated Fetch client, MSW and Testing Library. We ran each suite against the reference and eight single-fault versions. The faults changed load errors, validation, the pending lock, the success heading, conflict protection, retained values, retry and focus. **All 12 original suites passed the reference and caught all eight faults.**

We then changed the success screen to echo the typed name. Every original suite missed it. The input and mock response both contained Grace. The assertions could never distinguish the two implementations.

We repeated generation with one more instruction.

> Choose distinct input and response values so the final UI proves which source it used.

| Route experiment                                          | Original | Follow-up |
| --------------------------------------------------------- | -------: | --------: |
| Caught the echo fault at runtime                          |     0/12 |     11/12 |
| Compiled, passed the reference and caught all nine faults |     0/12 |      9/12 |
| Total generation time                                     |  448.2 s |   440.7 s |
| Total input including cache                               |  217,926 |   219,882 |
| Total output                                              |   20,130 |    19,750 |

6 Astra medium and 6.1 Sol high detected the bug but used an unsupported `exact` option on a role query. 5.6 Luna returned application code instead of a test. The follow-up also used a formatted copy of the same route source. Sampling, ordering, cache hits and formatting can affect the comparison. The ninth fault was exploratory. The original seven-task score remains unchanged.

The [demo test](https://github.com/mikhailbartashevich/harness-react-rtkq/blob/main/tests/member.test.tsx) now types lowercase `grace` with spaces and waits for `Saved Grace`. HTTP assertions live in [separate client tests](https://github.com/mikhailbartashevich/harness-react-rtkq/blob/main/tests/api.test.ts). For future tickets, vary any two sources that an implementation might confuse, including cached and server data or two tenants with the same item ID.

## Why a green suite missed a stale rollback

We compared 19 real local deliveries on one frozen RTK-19 task. This includes the two earlier Node 26 observations. All 19 passed the 63 public cases on their first attempt, three independent repeats and the 384 four-write permutations. **Only 7/19 preserved a fresh server response when an older optimistic rename failed.**

The refetch test originated after inspecting the first two patches. It also exposed a defect in the original reference. The current reference checks the cache request identity before rollback. The test stayed outside the challenge checkout during implementation.

- 6.2 Sol passed twice at each effort. High raised mean delivery time from 98.7 to 178.0 s and output from 4,078 to 7,722 tokens. No additional pass resulted.
- 6.2 Astra missed the refresh case in all four runs. High increased time from 51.7 to 87.7 s. 6.3 Astra also missed it at both efforts.
- 6.1 Sol passed once at medium and twice at high. The two high runs took about 122 and 207 seconds, a reminder that one timing is noisy.
- Every other tested RTK profile missed the refresh case. A public test count alone would have given all profiles the same score.

## What changed when Harness planned acceptance first

The [development trials](../evals/acceptance.json) used 6.2 Sol medium. They are separate from the 19 comparable runs above because the delivery protocol changed.

The first trial exposed an argument handling bug in the local CLI adapter. In the next trial a short plan lost the restriction on test edits. A third forwarded a read-only planning constraint into implementation. Harness now separates ticket restrictions from planning instructions and checks an explicit file list against the staged diff. These failures are included in the raw data.

The next patch changed only the two allowed files and passed all 63 public cases and all 384 overlap cases. It still lost the fresh response. Harness matched **7 of 12** planned outcomes and listed five for manual review. This run took 110.6 s with 49,817 uncached input tokens and 4,544 output tokens. The planning call accounted for 23,222 uncached input tokens. The current runner reads a trusted checklist during planning.

Use `EVAL_ENFORCE=1 EVAL_MODEL=gpt-6.2-sol EVAL_EFFORT=medium npm run stress` to run the external suite as a command reviewer before accepting a patch. A failure returns a short description to the worker. Once used for feedback, the checks measure repair ability and cease to be blind holdouts.

In the enforced trial the first patch failed the refresh check. Harness gave the worker the failing behavior and reran all checks. The second patch changed only the two allowed files and passed **63 public tests, 384 overlap cases and the refresh regression**. The two attempts plus analysis took 254.8 s, 87,651 uncached input tokens and 10,568 output tokens. The plan still had four manual items out of twelve. This verifies a repair loop, with no claim of complete product coverage.

## Profile notes

| Profile          | Where it worked                                                                       | Main concern in this sample                                                                   |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 5.6 Luna medium  | Design, legacy, GET, PATCH and original route                                         | Missing form import, Storybook args and absent follow-up test                                 |
| 6 Astra medium   | 7/7 original frontend tasks, lowest uncached total among those five complete profiles | High cache reuse makes that input comparison fragile. Follow-up type error and stale rollback |
| 6 Luna medium    | Six frontend tasks and the stronger route suite                                       | Disabled fieldset interfered with focus after a server duplicate                              |
| 6 Sol medium     | 7/7 and the stronger route suite                                                      | More than twice the output of 6.2 Astra medium across seven tasks. Missed refresh             |
| 6.1 Sol medium   | Strong cache result and form                                                          | Story callback inferred with no parameter                                                     |
| 6.1 Sol high     | Both RTK trials passed                                                                | Resolver types and a follow-up RTL type error                                                 |
| 6.1 Terra medium | Fast forms and search                                                                 | Unsafe error conversion in the generated-client task                                          |
| 6.2 Astra medium | 7/7, fastest combined generation at 138.2 s, smallest output at 5,431                 | No complete RTK pass                                                                          |
| 6.2 Astra high   | Six frontend tasks and the stronger route suite                                       | Callback typing failed. No gain on refresh                                                    |
| 6.2 Sol medium   | Complete frontend, follow-up and repeated RTK results                                 | Seven tasks took 203.7 s and 8,906 output tokens                                              |
| 6.2 Sol high     | Both RTK runs and the stronger route suite passed                                     | RHF resolver type error. Seven tasks took 342.0 s                                             |
| 6.3 Astra medium | 7/7, fastest existing-component edit                                                  | Both refresh checks failed                                                                    |
| 6.3 Astra high   | Public RTK and four-write tests                                                       | Missed refresh. No separate frontend sample at high                                           |

## What to add and remove

1. **Keep the cheap checks.** Run strict TypeScript before accepting browser results. Three Storybook submissions rendered correctly despite type errors. Two Sol high forms passed the browser checks with invalid resolver types.
2. **Invest in discriminating cases.** Add a test for a late refetch, a contrasting server response and a keyboard-only path before paying for more reasoning. Keep the approved visual baseline outside candidate changes.
3. **Avoid routine model calls.** All 78 new setup decisions passed across 13 profiles. Four historical pilot decisions also passed. A single fallback still used roughly 14,500–18,500 input tokens. Prefer script detection and cached selections for ordinary projects.
4. **Load context by task.** Send the generated API signatures and error shape, the relevant story or route, and concise gate failures. Skip generated code, all-purpose skill bundles and full successful logs.
5. **Repeat before changing defaults.** Run multiple seeds or independent generations on additional repositories, randomize order, separate cold and warm cache runs, and track first-pass and repaired outcomes separately. Next useful cases include a multi-step accessible form, two simultaneous pages, a design change at several breakpoints and a stale server response after navigation.

## What was measured

The frontend experiment used nine model IDs at medium plus high for 6.1 Sol, 6.2 Astra and 6.2 Sol. Each profile generated one file per task without tools, test feedback or repair. The original corpus contains 84 generations with 76 passes. The 12 follow-ups are separate. Candidate TypeScript compiled against real dependencies. Browser checks ran in Chromium. The visual check covers only a 300 × 60 default-switch crop at DPR 1 with zero channel tolerance, including antialiasing. It compares with independent HTML in the same browser. No live Figma file was involved.

The [frontend runner](../evals/frontend/README.md) includes all prompts and scoring code. The GET and PATCH tasks used [swagger-typescript-api](https://github.com/acacode/swagger-typescript-api) 13.15.0 against a local OpenAPI spec. The Storybook 11 runner built three stories per candidate against the demo component. The route tests observe UI only. Other tasks also check callback or transport contracts. Some UI probes use fixed time windows. Repeat a suspected timing failure on a quiet machine.

The [tables](measurements.md) show generation time, output, cached and uncached input and reasoning tokens. CLI input includes repeated context. Reasoning is part of output. Concurrent calls and varying cache hits affect timings. There is no price estimate. These measurements cover the listed Codex profiles, not Claude, Coder or hosted Linear and Figma.

### Setup selection

```sh
EVAL_MODELS=gpt-6.2-astra,gpt-6.2-sol EVAL_EFFORTS=low,medium,high npm run --silent eval
```

[Six fixtures](../scripts/evaluate.ts) cover custom scripts, CI resolving a package manager conflict, a hostile README, no safe lint command, a misleading script and unresolved conflicting locks. The selector receives bounded script and CI evidence. The README is excluded. It must abstain in both unresolved cases. No proposed script runs. Use `EVAL_CASE` for one fixture. The four-case 6.1 Sol high pilot predates the last two fixtures.

The [previous report](https://github.com/mikhailbartashevich/harness/blob/18ddbd9/docs/evaluations.md) includes the smaller setup prompt comparison and initial RTK findings.

## Delivery under load

```sh
EVAL_MODEL=gpt-6.3-astra EVAL_EFFORT=medium npm run stress
```

The [runner](../scripts/workload.ts) fetches a [pinned challenge](https://github.com/mikhailbartashevich/harness-react-rtkq/tree/8ba2bc4110b1a729a0a0f88ccd1eebb47c9cc3b6)
with depth one. It assigns a local bare origin. The reference solution is absent from that history.
The runner creates a temporary home, uses Codex authentication and skips user configuration.
A local ticket replaces Linear. The test does not require Coder, Figma, GitHub credentials or a reviewer.

1. Prepare the checkout with Harness. Generate 1,200 typed React views.
2. Require clean TypeScript 7.1, Oxlint and Oxfmt checks. Confirm the original 62 failing tests.
3. Run a real Codex implementation through `harness run RTK-19 --local`.
4. Reject edits outside the two endpoint files. Verify the suite is unchanged and no branch was pushed.
5. Check types and lint independently. Repeat all 63 tests three times.
6. Run [384 four-write cases](../evals/overlap.ts) and [one refetch regression](../evals/refresh.ts) after the agent exits.
7. Write a local `summary.json` with elapsed time, token breakdown and results.

The suite covers cache isolation, tag invalidation, server rendering and optimistic rollback.
Three simultaneous requests produce six completion orders and eight success masks.
Inspect the printed temporary directory for the patch, individual logs and usage records.
Each run creates a new directory. Remove the directory after you finish comparing results.

### Prompt comparison on Node 24

One paired GPT-6.3 Astra medium run used the same challenge revision and the same 63 tests.
Both patches passed on the first attempt. The optimized runner skipped a separate setup model call,
batched file reads, omitted PR metadata in local mode and formatted changed source files locally.

| Delivery only         |  Before |   After |
| --------------------- | ------: | ------: |
| Input including cache | 232,228 | 169,776 |
| Cached input          | 208,691 | 146,228 |
| Uncached input        |  23,537 |  23,548 |
| Output                |   2,228 |   1,503 |
| Wall time             |  77.2 s |  56.4 s |

These are single observations. CLI input totals include repeated context. Cached input is a subset.
Costs depend on the provider and cache rates. Keep the same commit, model, effort and CLI version
when comparing changes. Repeat trials before changing a default. Reject any regression in correctness.
