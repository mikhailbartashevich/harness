# Model evaluations

Use an authenticated local Codex CLI and run `npm ci` in the Harness checkout.
The live evaluations consume model usage. Standard CI runs the offline tests only.
Use models and reasoning levels available to your account.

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

The suite covers cache isolation, tag invalidation, server rendering and optimistic rollback.
Three simultaneous requests produce six completion orders and eight success masks.
Inspect the printed temporary directory for the patch, individual logs and usage records.
Each run creates a new directory. Remove the directory after you finish comparing results.

### Local comparison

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
