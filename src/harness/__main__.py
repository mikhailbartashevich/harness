"""Entrypoint for the installed CLI and python -m harness."""

import os
import subprocess as sp
import sys

from harness.cli import main
from harness.runtime import Stop

if __name__ == "__main__":
    os.umask(0o077)
    try:
        main()
    except (Stop, ValueError, OSError, sp.CalledProcessError) as error:
        sys.exit(f"Stopped: {error}")
