# Codex model selection

20 December 2026 · [Measurements](model-results.md) · [Routing code](../src/models.ts) · [React project](https://github.com/mikhailbartashevich/harness-react-rtkq) · [First study](evaluations.md)

**Use 6.2 Astra medium for routine frontend work. Switch to 6.2 Sol medium for cache consistency.** Across the frontend matrix, medium and high each passed 99 of 105 trials. High used 168,586 output tokens, 55% above medium's 108,477. The cache regression changed the choice of model much more than the reasoning setting did.

## Defaults

| Stage                                                | GPT model | Effort | Reason                                                                                                          |
| ---------------------------------------------------- | --------- | ------ | --------------------------------------------------------------------------------------------------------------- |
| Setup                                                | 6.1 Terra | low    | 6/6 safe script decisions, 3.8 s median. Deterministic project discovery runs first.                            |
| Analysis                                             | 6.1 Terra | medium | 100/100 routing, scope and proof decisions, 8.1 s per ten.                                                      |
| Design, legacy, form, API, Storybook, tests, general | 6.2 Astra | medium | 21/21 frontend trials, lowest total output among the three perfect profiles. General work inherits this choice. |
| Logic and logic repair                               | 6.2 Sol   | medium | 3/3 complete RTK deliveries. Median 99.1 s and 4,150 output tokens.                                             |
| Optional Codex review                                | 6.2 Astra | high   | 198/200 classifications. Zero accepted defects and two false alarms.                                            |
| Routine repair                                       | 6.1 Terra | medium | 100/100 small TypeScript repairs. Median 5.9 s per ten.                                                         |
| Third attempt                                        | 6.1 Terra | high   | 21/21 frontend trials and 100/100 small repairs.                                                                |
| Third attempt for cache logic                        | 6.1 Sol   | high   | 3/3 RTK deliveries. Used 5,739 median output tokens versus 7,619 for 6.2 Sol high.                              |

The planner reads Linear once, selects the main task and records constraints. If new tests are necessary and in scope, a second worker gets the staged implementation and the frozen criteria. Its edits must be confined to test files. A test-only ticket goes directly to the test profile. The reviewer runs after local checks succeed. CI failures reuse the plan and go to the repair profile. Git, CI polling and check execution use no model calls.

```sh
harness models
harness models legacy gpt-6.3-astra medium
harness models legacy --reset
harness review --codex
harness review --off
```

These are independent examples. Review is optional. A fresh setup can skip it and open a draft. Enabling Codex review replaces the selected reviewer. Claude skill and command reviewers keep their own configuration. Each Codex call sets the model and reasoning explicitly. Use an available model ID for each machine. Overrides stay in `~/.config/harness/config.json`. The Coder bundle carries the same defaults and uses the worker's own overrides. Each run records stage, requested profile and reported token counts in `usage.json` when available.

## What the sample measures

The comparison contains **730 runs**. There are 330 standalone runs and 400 batches. The batches contain 4,000 scored items. Items within a call share context. Repeated generations measure stability on the same fixtures. There are also three local delivery pilots.

| Workload           | Runs | Independent material                                                                                          |
| ------------------ | ---: | ------------------------------------------------------------------------------------------------------------- |
| Setup              |   90 | Six script-selection scenarios across five models at low, medium and high. Includes two required abstentions. |
| Frontend           |  210 | Seven prompts × ten profiles × three generations. One response with no feedback per generation.               |
| RTK-19             |   30 | One frozen project challenge × ten profiles × three fresh deliveries.                                         |
| Ticket triage      |  100 | 50 tickets in two orders, with corrections, file limits, proof choices and ambiguity.                         |
| Function review    |  100 | 50 TypeScript contracts, each with a valid version and a defect.                                              |
| Application review |  100 | 25 paired async, React and test changes. Each variant appears twice.                                          |
| Repair             |  100 | The same 50 broken functions in two orders. Strict compilation and held-out examples.                         |

The five locally available IDs covered 6.1 Sol and Terra, 6.2 Astra and Sol, and 6.3 Astra. Every model ran at medium and high. The matrix reuses 125 compatible earlier results and adds 605 scored runs. Two additional exploratory runs used the older route prompt. The tables exclude those and the old four-case setup pilot. See [new records](../evals/stages/additional.json), [batch scores](../evals/stages/results.json) and the [original measurements](measurements.md).

## Findings by task

- **New component.** All 30 generations passed. The selector used the supplied kit, focus rules, keyboard wrapping, RTL and controlled selection. The visual check covers one 300 × 60 crop at DPR 1. A one-pixel shift changed 993 pixels in calibration. Live Figma fidelity remains unmeasured.
- **Existing UI.** 29/30 passed the edit task. It covers filtering, concurrent archive requests, reordering, retry and backward compatibility. The first study favored 6.3 Astra medium. On repeats both Astra medium profiles passed all three. 6.2 used 649 median output tokens in 18.9 s, 6.3 used 671 in 21.2 s.
- **React Hook Form.** 27/30 passed. Dynamic fields, removing the middle row, duplicate validation, focus, server errors and reset exposed typing problems in both Sol families. 6.2 Astra medium passed all three in 28.6 s median.
- **OpenAPI.** All 30 searches and 28/30 writes passed. The generated client exercises query encoding, stale responses, pagination, conditional PATCH, conflict handling and cancellation. The 6.3 Astra medium write was compact at 427 median output tokens. Across reads and writes 6.2 Astra medium used less output overall.
- **Storybook.** 27/30 passed. Rendering alone missed strict CSF typing failures. Keep the compiler, interaction checks and approved visual reference together.
- **Vitest and RTL.** All 30 suites passed the reference and caught nine behavioral faults. Three failed strict typing. Different typed and returned names force the UI to reveal the source of the saved label. Use MSW to supply responses, then verify the visible transition. [Prompt and earlier control](evaluations.md).
- **RTK Query.** Every run passed 63 public cases and 384 overlap checks. A late rollback after a refresh broke 18/30. Sol preserved the newer value in 12/12. Astra and Terra lost it in 18/18. The public suite alone would have hidden this distinction. Keep the refresh check even for Sol. A separate [earlier planning pilot](evaluations.md) missed it.
- **Review.** Count missed defects first, then false alarms. Across both suites 6.2 Astra high had two false alarms on the same per-row rollback example. 6.1 Terra medium had three false alarms and no misses. Both 6.3 Astra profiles scored 198/200 with one miss each. High missed incorrect timer cleanup. Medium accepted an unhandled telemetry rejection. The latter contract and the rollback contract leave room for interpretation about rejected promises. Excluding both contracts leaves 6.2 Astra high and 6.3 Astra medium tied at 192/192. A two-point margin should carry little weight.

Three profiles passed 21/21 frontend trials. Total output was 16,464 for 6.2 Astra medium, 18,963 for 6.3 Astra medium and 21,556 for 6.1 Terra high. Cache reuse varied. Terra high used fewer uncached input tokens than either Astra profile. Check [input and output separately](model-results.md#frontend-totals) before estimating cost. Concurrent calls and provider load affect time.

## Real CLI pilots

| Local task | Roles                                                  | Seconds | Uncached input | Output | Outcome                                           |
| ---------- | ------------------------------------------------------ | ------: | -------------: | -----: | ------------------------------------------------- |
| RTK-19     | Terra medium → Sol medium                              |   153.5 |         52,144 |  5,091 | All 448 checks on attempt one. 5/7 mapped proofs. |
| UI-51      | Terra medium → Astra medium for form, tests and review |    92.4 |         90,441 |  2,468 | 2/2 proofs, both mutations caught.                |
| UI-51      | Same with Astra high review                            |    88.6 |         77,369 |  2,462 | 2/2 proofs, both mutations caught.                |

RTK-19 used a command reviewer that enforced the external checks. The planner left completion ordering and the absence of refetches manual. The external overlap suite covers ordering. The plan still lacks a direct request-count proof. UI-51 disabled Save while pending and displayed the returned name. Both generated suites also passed an independent, unchanged reference. Each pilot used a local issue and a temporary Git remote. Hosted Linear, Figma, Coder and live PR repair were outside this comparison.

## Limits and next tests

The measured choices prioritize passed checks, missed defects and output tokens. The setup test measures command selection. Triage uses a fixed list of proofs. Repairs use short expressions. Review uses binary judgments. These tasks have limited power to predict full onboarding, ambiguous specifications, multi-file CI debugging or actionable review feedback. Third-attempt choices are provisional. Three trials on a single prompt cannot estimate production reliability.

Keep external regressions, add new blind tickets from actual corrections, and log false alarms separately. Compare the extra context cost of a test worker against defects it alone catches. Test more design states on mobile and desktop. Keep the current defaults until an independent sample shows a repeatable gain.

## Compiler update

The current runner uses TypeScript 7.1.2. Recompiling the same 210 frontend submissions preserved every type-check result. The same 198 passed and 12 failed. Rescoring all 1,000 TypeScript repairs also produced identical results. The timing, token counts and model scores above remain the original TypeScript 7.0.2 measurements.

## Reproduce

Use Node 26 and an authenticated Codex CLI. The recorded environment used Node 26.15.1, TypeScript 7.0.2 and Codex CLI 0.172.0 on macOS arm64. Start with `npm ci`. The [frontend instructions](../evals/frontend) cover dependencies, client generation, Chromium and isolated scoring. Inspect generated code and run it in a disposable environment. Only regeneration calls the model.

```sh
npm run report
node evals/stages/score.ts --calibrate
# Live model usage starts here.
EVAL_MODELS=gpt-6.2-astra npm run eval
EVAL_MODELS=gpt-6.2-astra node evals/stages/run.ts analysis review audit repair
node evals/stages/score.ts
for trial in 1 2 3; do
  EVAL_TRIAL=$trial EVAL_MATRIX=gpt-6.2-astra:medium,gpt-6.2-astra:high \
    node evals/frontend/models.ts design legacy form search save story contrast
done
npm run pilot
EVAL_ENFORCE=1 npm run stress
```

Omit `EVAL_MODELS` from the stage runner for all five IDs. Set `EVAL_WORKERS` from 1 to 10. Cached runs resume in `evals/stages/artifacts`. Scores go to `scores.jsonl` there. Use a fresh checkout for a new campaign. Follow the frontend instructions to score generated files. The [RTK comparison runner](https://github.com/mikhailbartashevich/harness/tree/18ddbd9) used one implementation session on [this revision](https://github.com/mikhailbartashevich/harness-react-rtkq/tree/93ffc1f307d1acdee7e914972643f0892013be87). Current `npm run stress` measures the routed pipeline. Setting `EVAL_MODEL` and `EVAL_EFFORT` pins the same profile across stages. Keep these results separate from the single-session baseline.
