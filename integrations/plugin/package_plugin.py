# SPDX-License-Identifier: SUL-1.0
"""Build the skills-only Worker Routing distribution from reviewed inputs."""

import argparse
import hashlib
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_STORED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[2]
PLUGIN = ROOT / "plugins" / "worker-routing"
COMPAT = ".codex-plugin/plugin.json"
SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"
REFERENCES = {
    "worker-routing": ("context-boundary", "handoff", "native-tools", "worker-contract", "worker-role"),
    "acp-worker": ("batch-commands", "dispatch", "recovery"),
    "swarm": ("batch",),
}


def check_path(path):
    """Reject symlinked inputs, including a replaced parent directory."""
    if path.is_symlink() or path.resolve() != path:
        raise ValueError(f"Symlink in package source: {path.relative_to(ROOT)}")


def read_source(path):
    check_path(path)
    if not path.is_file():
        raise ValueError(f"Expected a regular file: {path.relative_to(ROOT)}")
    return path.read_bytes()


def package_files(sync=False):
    manifest = read_source(PLUGIN / "plugin.json")
    portable = json.loads(manifest)
    if portable["$schema"] != SCHEMA or portable["name"] != PLUGIN.name:
        raise ValueError("Unexpected package schema or name")
    settings = portable["extensions"]["com.openai"]
    listing = settings["interface"]
    forbidden = {"apps", "hooks", "mcpServers", "skills"}
    if forbidden.intersection(portable) or forbidden.intersection(settings):
        raise ValueError("This package discovers only its bundled skills")
    subtitle = listing["shortDescription"]
    if not subtitle.strip() or len(subtitle) > 30 or subtitle.splitlines() != [subtitle]:
        raise ValueError("Directory subtitle must be one line of 1–30 characters")
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", portable["version"]):
        raise ValueError("Expected a numeric major.minor.patch version")

    # Older Codex clients still read this file. Keep one authored listing.
    compat = {k: v for k, v in portable.items() if k not in ("$schema", "extensions")}
    compat.update(skills="./skills/", interface=listing)
    rendered = (json.dumps(compat, indent=2, ensure_ascii=False) + "\n").encode()
    files = {"plugin.json": manifest, COMPAT: rendered, "LICENSE": read_source(ROOT / "LICENSE")}
    for key, filename in (("logo", "logo.png"), ("composerIcon", "composer-icon.png")):
        name = "assets/" + filename
        if listing[key] != "./" + name:
            raise ValueError(f"Unexpected {key} path")
        files[name] = read_source(PLUGIN / name)
    for skill, references in REFERENCES.items():
        names = ["SKILL.md", "agents/openai.yaml"]
        names.extend(f"references/{name}.md" for name in references)
        for name in names:
            relative = f"skills/{skill}/{name}"
            files[relative] = read_source(PLUGIN / relative)

    target = PLUGIN / COMPAT
    check_path(target)
    current = target.read_bytes() if target.is_file() else None
    if current != rendered:
        if not sync:
            raise ValueError(f"Stale {COMPAT}. Run package_plugin.py --sync")
        target.parent.mkdir(exist_ok=True)
        with TemporaryDirectory(dir=target.parent) as temp:
            candidate = Path(temp) / "plugin.json"
            candidate.write_bytes(rendered)
            candidate.replace(target)
    return files


def build(output, sync=False):
    files = package_files(sync)
    version = json.loads(files["plugin.json"])["version"]
    filename = f"worker-routing-{version}-plugin.zip"
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as folder:
        candidate = Path(folder) / filename
        with ZipFile(candidate, "w", compression=ZIP_STORED) as archive:
            for name, data in sorted(files.items()):
                entry = ZipInfo(f"worker-routing/{name}")
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, data)
        with ZipFile(candidate) as archive:
            if archive.namelist() != [f"worker-routing/{name}" for name in sorted(files)]:
                raise ValueError("Unexpected ZIP inventory")
            for name, data in files.items():
                if archive.read(f"worker-routing/{name}") != data:
                    raise ValueError(f"Archive content mismatch: {name}")
        candidate.replace(output / filename)
    return output / filename


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sync", action="store_true", help="Refresh the tracked Codex compatibility manifest")
    args = parser.parse_args()
    package = build(ROOT / ".build", sync=args.sync)
    print(hashlib.sha256(package.read_bytes()).hexdigest(), package.relative_to(ROOT))
