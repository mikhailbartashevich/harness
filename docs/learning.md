# Local memory and weekly reviews

Harness keeps separate histories per repository and machine. A finished run records
timings, gate failures, repair attempts and a short summary. Before a new ticket,
the agent receives at most three recent lessons and three recurring check failures.
Corrections supersede earlier lessons. These are hints to verify against current
code. Model weights stay unchanged.

The [feedback skill](../skills/delivery-feedback/SKILL.md) asks the conversational
agent to record clarifications, corrections, manual fixes, scope changes and
repeated requests. It compares intent with the patch and check history. It
explains the likely outcome without intervention and recommends a specific
change to the ticket, repository, tests, agent or operator workflow.

A new branch commit alone cannot identify who requested a change or why.
The runner counts it separately. The skill needs the relevant conversation.
Standalone CLI runs cannot observe messages in another chat.

```sh
harness memory    # Inspect the context for the next task
harness weekly    # Preview the last seven days on this machine
```

Every Monday at 09:00 local time, Harness writes a Markdown review of the
previous calendar week under `~/.local/share/harness/reports/`. It shows
observed delays, repeated failures and feedback for the operator. It uses
launchd on macOS and a systemd user timer on Linux. If the timer is unavailable,
the next CLI run checks for a missed report. No activity means no notification.
Reports stay local. Desktop notification delivery depends on the host.

Harness stores short assessments in `~/.local/share/harness/memory.sqlite`.
On upgrade it imports existing JSON records from the adjacent `memory/` folder once.
The original files stay in place. The agent
sees relevant lessons in future prompts. Keep secrets out of all summaries.
Raw CLI logs stay separate. Coder workers keep their own history.

[Back to Harness](../README.md)
