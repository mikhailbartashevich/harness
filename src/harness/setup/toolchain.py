"""Resolve Node and package manager versions, then restore dependencies."""

import os
import re
import shutil
from pathlib import Path

from harness.runtime import DATA, Stop, child_env, execute, git, output, read_json, save

LOCKS = {
    "npm": ("npm-shrinkwrap.json", "package-lock.json"),
    "pnpm": ("pnpm-lock.yaml",),
    "yarn": ("yarn.lock",),
    "bun": ("bun.lock", "bun.lockb"),
}


def ensure_tool(name, version=""):
    if version and not re.fullmatch(r"\d+(?:\.\d+){0,2}(?:-[a-zA-Z0-9.-]+)?", version):
        raise Stop(f"Unsupported {name} version {version}")
    if shutil.which(name):
        current = execute(name, "--version", env=child_env(), ok=False)
        found = current.stdout.strip().lstrip("v")
        if not current.returncode and (not version or (found + ".").startswith(version + ".")):
            return found
    prefix = DATA / "tools" / name / (version or "default")
    binary = prefix / "bin" / name
    if not binary.exists():
        package = (
            "@yarnpkg/cli-dist" if name == "yarn" and version and version.split(".")[0] != "1" else name
        )
        spec = f"{package}@{version}" if version else package
        print(f"Installing {spec} for Harness.", flush=True)
        execute(
            "npm",
            "install",
            "--global",
            "--prefix",
            prefix,
            "--no-audit",
            "--no-fund",
            spec,
            env=child_env(),
            timeout=600,
        )
    os.environ["PATH"] = str(binary.parent) + os.pathsep + os.environ["PATH"]
    installed = output(binary, "--version", env=child_env()).lstrip("v")
    if version and not (installed + ".").startswith(version + "."):
        raise Stop(f"Expected {name} {version}, found {installed}")
    return installed


def ensure_tools(package, manager, version):
    pin = package.get("volta", {}).get("node", "")
    for name in (".nvmrc", ".node-version"):
        if Path(name).is_file():
            pin = Path(name).read_text().strip().split("#")[0].strip()
            break
    if not pin and Path(".tool-versions").exists():
        match = re.search(r"^nodejs\s+(\S+)", Path(".tool-versions").read_text(), re.MULTILINE)
        if match:
            pin = match[1]
    if not pin:
        engine = package.get("engines", {}).get("node", "")
        if re.fullmatch(r"v?\d+(?:\.\d+){0,2}(?:\.x)?", engine):
            pin = engine.removesuffix(".x")
    node = ensure_tool("node", pin.lstrip("v") if pin.lstrip("v")[:1].isdigit() else "")
    if manager == "yarn" and not version:
        modern = Path(".yarnrc.yml").exists() or (
            Path("yarn.lock").exists() and "__metadata:" in Path("yarn.lock").read_text()[:1000]
        )
        version = "4" if modern else "1"
    found = ensure_tool(manager, version)
    print(f"Node {node}, {manager} {found}", flush=True)
    return node, manager, found


def install_dependencies(package, manager, stamp, identity):
    locked = any(Path(name).exists() for name in LOCKS[manager])
    if not locked and not any(
        package.get(key) for key in ("dependencies", "devDependencies", "workspaces")
    ):
        return
    pnp = Path(".pnp.cjs").exists()
    modules = Path("node_modules")
    present = modules.is_dir() or pnp
    previous = read_json(stamp).get("identity")
    if present and previous in (None, identity):
        if manager == "npm":
            ready = not execute("npm", "ls", "--depth=0", ok=False, env=child_env()).returncode
        else:
            ready = previous == identity and (pnp or any(modules.iterdir()))
        if ready:
            save(stamp, {"identity": identity})
            return
    install = {
        "npm": ["ci"] if locked else ["install", "--no-package-lock"],
        "pnpm": ["install", "--frozen-lockfile"],
        "bun": ["install", "--frozen-lockfile"],
        "yarn": ["install", "--frozen-lockfile"],
    }
    if not locked:
        install["pnpm"] = ["install", "--lockfile=false"]
        install["bun"] = ["install", "--no-save"]
        install["yarn"] = ["install", "--no-lockfile"]
    if manager == "yarn" and not identity[-1].startswith("1."):
        install["yarn"] = ["install", "--immutable"]
    if execute("git", "check-ignore", "-q", "node_modules/", ok=False).returncode:
        exclude = Path(git("rev-parse", "--git-path", "info/exclude"))
        exclude.parent.mkdir(parents=True, exist_ok=True)
        with exclude.open("a") as out:
            out.write("\nnode_modules/\n")
    print(f"Preparing dependencies with {manager}.", flush=True)
    execute(manager, *install[manager], env=child_env(), timeout=1200)
    save(stamp, {"identity": identity})
