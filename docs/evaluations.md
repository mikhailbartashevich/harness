# Model evaluations

Use an authenticated local Codex CLI and run `npm ci` in the Harness checkout.
The live evaluations consume model usage. Standard CI runs the offline tests only.
Use models and reasoning levels available to your account.

## Node 26 results

[Measured results](../evals/results.json) from local Codex 0.172.0 on macOS with Node.js 26.15.1.
Both models received the same pinned challenge. Each changed only the two allowed endpoint files.
Each passed TypeScript 7, Oxlint and Oxfmt on its first attempt. Both passed three independent repeats of the original suite.

| Model                | Prepare | Delivery | Public tests | Four writes | Fresh response |
| -------------------- | ------: | -------: | -----------: | ----------: | -------------: |
| GPT-6.1 Sol high     |  1.89 s | 206.75 s |        63/63 |     384/384 |            1/1 |
| GPT-6.3 Astra medium |  1.77 s |  47.79 s |        63/63 |     384/384 |            0/1 |

| Model                |   Input |  Cached | Uncached | Output | Reasoning within output |
| -------------------- | ------: | ------: | -------: | -----: | ----------------------: |
| GPT-6.1 Sol high     | 280,878 | 245,785 |   35,093 |  9,482 |                   5,418 |
| GPT-6.3 Astra medium | 122,286 | 100,286 |   22,000 |  1,340 |                      82 |

Delivery time covers the local Harness run through the checked, staged patch.
It excludes dependency setup, workload generation, baseline checks and independent repeats.
The runs overlapped in wall time. One observation per configuration cannot establish a general ranking.

The extra refresh case was designed after inspecting the implementations. It exposed a stale rollback
in the Astra patch and in the original reference solution. A failed rename replaced a newer server
response. Sol checked the cache request ID before rollback. The reference now does this too.
This exploratory test is separate from the original score and will run on future evaluations.

The four setup decisions for Sol high passed in 17.43 s combined with 73,948 input tokens,
zero cached tokens and 116 output tokens. These calls are separate from delivery.

## Setup decisions

```sh
EVAL_MODELS=gpt-6.3-astra,gpt-6.2-sol EVAL_EFFORTS=low,medium,high npm run --silent eval
```

The runner exercises the setup assistant directly. Each model and reasoning level gets four isolated
fixtures. They cover custom scripts, conflicting lockfiles, a hostile README and a missing safe lint
command. The last case requires an explicit blocker. The runner compares structured answers with
expected values. It never executes a proposed script. Set `EVAL_CASE` to `custom`, `conflict`,
`injection` or `blocked` for one case. JSON lines include elapsed milliseconds and CLI token counts.

A local comparison on the same fixtures gave these results. Each cell represents four calls.

| Model         | Reasoning | File inspection | Compact evidence | Mean input after | Mean output after |
| ------------- | --------- | --------------- | ---------------- | ---------------- | ----------------- |
| GPT-6.3 Astra | low       | 2/4             | 4/4              | 16,547           | 29                |
| GPT-6.3 Astra | medium    | 2/4             | 4/4              | 16,548           | 30                |
| GPT-6.3 Astra | high      | 2/4             | 4/4              | 16,548           | 36                |
| GPT-6.2 Sol   | low       | 2/4             | 4/4              | 18,503           | 30                |
| GPT-6.2 Sol   | medium    | 2/4             | 4/4              | 18,502           | 29                |
| GPT-6.2 Sol   | high      | 2/4             | 4/4              | 18,503           | 30                |

The first prompt left the requested checks implicit. Models missed custom script names and the
injection case. The revised selector names each missing check, supplies short script and CI hints,
excludes common write commands and validates the reply. Clear conventions and cached choices skip
the model entirely. The script filter is a heuristic. Only run trusted repositories.

## Delivery under load

```sh
EVAL_MODEL=gpt-6.3-astra EVAL_EFFORT=medium npm run stress
```

The [runner](../scripts/workload.ts) fetches a [pinned challenge](https://github.com/mikhailbartashevich/harness-react-rtkq/tree/93ffc1f307d1acdee7e914972643f0892013be87)
with depth one. It assigns a local bare origin. The reference solution is absent from that history.
The runner creates a temporary home, uses Codex authentication and skips user configuration.
A local ticket replaces Linear. The test does not require Coder, Figma, GitHub credentials or a reviewer.

1. Prepare the checkout with Harness. Generate 1,200 typed React views.
2. Require clean TypeScript 7, Oxlint and Oxfmt checks. Confirm the original 62 failing tests.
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
