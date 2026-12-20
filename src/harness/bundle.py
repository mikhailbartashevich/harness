"""Single allowlist for the local runtime and remote Coder archive."""

import io
import tarfile

from harness.runtime import ROOT, Stop

FILES = (
    "harness",
    "setup.sh",
    "config/sources.json",
    "docs/setup.md",
    "docs/review.md",
    "skills/linear-to-pr/SKILL.md",
    "skills/delivery-feedback/SKILL.md",
    "src/harness/__init__.py",
    "src/harness/__main__.py",
    "src/harness/bundle.py",
    "src/harness/cli.py",
    "src/harness/runtime.py",
    "src/harness/setup/__init__.py",
    "src/harness/setup/doctor.py",
    "src/harness/setup/install.py",
    "src/harness/setup/project.py",
    "src/harness/setup/toolchain.py",
    "src/harness/delivery/__init__.py",
    "src/harness/delivery/agents.py",
    "src/harness/delivery/ci.py",
    "src/harness/delivery/coder.py",
    "src/harness/delivery/pipeline.py",
    "src/harness/insights/__init__.py",
    "src/harness/insights/memory.py",
    "src/harness/insights/scheduler.py",
    "src/harness/insights/weekly.py",
)


def archive():
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        for name in FILES:
            if not (ROOT / name).is_file() or (ROOT / name).is_symlink():
                raise Stop(f"Expected regular file {name}")
            entry = tar.gettarinfo(str(ROOT / name), arcname=name)
            entry.uname = entry.gname = ""
            entry.uid = entry.gid = 0
            with (ROOT / name).open("rb") as source:
                tar.addfile(entry, source)
    return data.getvalue()
