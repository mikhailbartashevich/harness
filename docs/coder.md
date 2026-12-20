# Overnight work in Coder

Use an existing [Coder workspace](https://coder.com/docs/workspaces/workspace-access)
with a persistent home directory and the selected repository. The setup agent
can clone it. The workspace must permit required package installs or provide
the system tools in its image. The equivalent commands are below.

```sh
coder login https://coder.example.com
harness connect dev /home/coder/project --extend 8h
coder ssh dev
# In the remote terminal
~/.local/bin/harness configure
exit
# Back on the laptop
harness night ENG-123
harness status ENG-123
```

The connection uploads only the runtime files. Sign in separately on the worker.
A detached tmux session runs the job immediately. Confirm that it started before
closing the laptop. Coder can [stop idle workspaces](https://coder.com/docs/workspaces/workspace-scheduling)
while tmux is running. The optional extension applies to each job and respects template limits.

[Back to Harness](../README.md)
