# Frontend benchmark

[Repeated trials](../../docs/model-results.md) · [Original results](results.json) · [Analysis](../../docs/evaluations.md) · [Profile tables](../../docs/measurements.md)

Use Node 26 and an authenticated Codex CLI. The local compiler is TypeScript 7.1.2. Generation consumes model usage. Prepare a separate
[demo checkout](https://github.com/mikhailbartashevich/harness-react-rtkq/tree/fa721558c5f8634d29078d7b07106e7b4a6cabe1) with `npm ci`.
From the Harness root run the following commands.

```sh
npm ci
cd evals/frontend
npm ci
npm run generate
npx --no-install playwright install chromium --only-shell
EVAL_MATRIX=gpt-6.2-sol:medium,gpt-6.2-astra:medium node models.ts
```

Pass task names to select a subset. Tasks are design, legacy, form, search, save, route, story and contrast.
The last task repeats route with one instruction about distinct input and response values.
The runner skips existing solutions. Set `EVAL_TRIAL=2` or `EVAL_TRIAL=3` for independent repeats.

Review generated code before execution. Use a disposable environment without credentials or network access for scoring.
A source filter and browser routing cannot isolate arbitrary Node.js, Vitest or Storybook code.

```sh
node checks/calibrate.ts
node checks/browser.ts
node checks/tests.ts
EVAL_DEMO=/path/to/harness-react-rtkq node checks/story.ts
```

On Linux with restricted user namespaces use a sandbox-capable host for Chromium.
The Storybook check can use system Chrome via `STORYBOOK_BROWSER=chrome`.
Inspect `artifacts/<model>.<effort>.<task>/result.json`, compiler logs, screenshots and diffs.
After a compiler change, set `RESCORE=1` for the browser, mutation and Storybook checks to refresh cached results. The story runner rebuilds the demo with the selected candidates.
A failed candidate is a recorded observation. Check the `ok` field. Infrastructure errors interrupt scoring.
The checked-in results contain metadata only. From the repository root, `npm run report` rebuilds the tables from the published JSON.
