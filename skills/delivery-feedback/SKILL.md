---
name: delivery-feedback
description: Use during a Harness ticket when the user clarifies, repeats, redirects, corrects the agent, reports a manual fix or changes scope. Record evidence and prevent repeat work.
---

Handle the user's request first. Use the current ticket and repository.
Record one assessment per distinct intervention, including follow-ups after a PR.
Do not require the user to fill in a form. Skip unrelated chat.

1. Compare the original acceptance criteria, earlier messages, patch, checks
   and timestamps. Inspect a relevant diff if the user fixed the code.
2. Identify the first missing signal. Separate an overlooked requirement,
   ambiguous ticket, missing repo rule, weak test and new requirement.
3. Evaluate what would have happened without intervention. Credit useful
   corrections. A passing test alone does not establish that the request
   was redundant. Use "redundant" only when equivalent work was already
   complete or demonstrably underway. Use "harmful" only for observed
   regressions or wasted work with a supported causal link. Use "unknown"
   otherwise. Never infer intent from a push. Never judge the person.
4. Save a concise assessment through `~/.local/bin/harness feedback ENG-123`.
   Pass one JSON object via stdin. Never paste transcripts, code or secrets.
   Replace the example with real observations. Keep each field under 200 characters.

```json
{
  "kind": "correction",
  "cause": "agent",
  "effect": "helped",
  "request": "Preserve the selected filter on reload.",
  "evidence": "The original ticket required persistence. The first patch reset the filter.",
  "reason": "The implementation covered navigation but missed reload.",
  "without": "The original patch would still lose the filter after reload.",
  "prevention": "Add a reload test for persisted filters.",
  "coach": "The correction caught a real omission. Keep the existing acceptance criterion."
}
```

- kind: clarification, correction, manual-fix, scope-change, override, repeat
- cause: ticket, repository, agent, tests, environment, user, new-scope, unknown
- effect: helped, redundant, harmful, unknown

Suggest a specific change to the ticket template, repo instructions, check or
agent behavior. Give the user a concrete action only when supported by evidence.
Do not request more detail for a requirement that was already clear.
