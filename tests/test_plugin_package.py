# SPDX-License-Identifier: SUL-1.0
import json
from pathlib import Path
import re
import shutil
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from integrations.plugin import package_plugin as package


class PluginPackageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.plugin = self.root / "plugins" / "worker-routing"
        shutil.copyfile(package.ROOT / "LICENSE", self.root / "LICENSE")
        shutil.copytree(package.PLUGIN, self.plugin, symlinks=True)
        override = patch.multiple(package, ROOT=self.root, PLUGIN=self.plugin)
        override.start()
        self.addCleanup(override.stop)

    def test_archive_is_self_contained_and_excludes_unreviewed_files(self):
        (self.plugin / ".app.json").write_text("{}")
        (self.plugin / "skills/swarm/references/private.md").write_text("Unlisted input")
        archive = package.build(self.root)
        original = archive.read_bytes()
        self.assertEqual(original, package.build(self.root).read_bytes())
        with ZipFile(archive) as bundle:
            names = {name.removeprefix("worker-routing/") for name in bundle.namelist()}
            self.assertEqual(len(names), len(bundle.infolist()))
            self.assertEqual(
                {name for name in names if not name.startswith("skills/")},
                {"plugin.json", package.COMPAT, "assets/logo.png", "assets/composer-icon.png", "LICENSE"},
            )
            self.assertNotIn("skills/swarm/references/private.md", names)
            self.assertEqual(
                {name.split("/")[1] for name in names if name.endswith("/SKILL.md")},
                {"worker-routing", "swarm", "acp-worker"},
            )
            for name in names:
                payload = bundle.read("worker-routing/" + name)
                if name.endswith(".md"):
                    for ref in re.findall(r"\]\(([^)]+)\)", payload.decode()):
                        if not ref.startswith("https://"):
                            self.assertIn((Path(name).parent / ref).as_posix(), names)
                if name.endswith(".png"):
                    self.assertEqual(payload[:8], b"\x89PNG\r\n\x1a\n")

    def test_skill_entrypoints_fit_the_instruction_budget(self):
        # Codex 0.179.0 truncated the end of the ACP instructions on explicit
        # invocation. Budget the whole file here and load examples on demand.
        for name, payload in package.package_files().items():
            if name.endswith("/SKILL.md"):
                with self.subTest(entry=name):
                    self.assertLessEqual(len(payload), 8192, "Move details to a bundled reference")

    def test_compatibility_manifest_tracks_portable_metadata(self):
        compat = self.plugin / package.COMPAT
        compat.write_text("{}")
        with self.assertRaisesRegex(ValueError, "Stale"):
            package.build(self.root)
        package.build(self.root, sync=True)
        legacy = json.loads(compat.read_bytes())
        portable = json.loads((self.plugin / "plugin.json").read_bytes())
        self.assertEqual(legacy["interface"], portable["extensions"]["com.openai"]["interface"])
        self.assertEqual(legacy["version"], portable["version"])
        self.assertEqual(legacy["skills"], "./skills/")

    def test_symlink_cannot_replace_a_reviewed_reference(self):
        target = self.plugin / "skills/swarm/references"
        target.rename(self.root / "outside")
        target.symlink_to(self.root / "outside", target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "Symlink"):
            package.build(self.root)
