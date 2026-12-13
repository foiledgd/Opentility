import importlib.util
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location(
    "package_release", Path(__file__).resolve().parents[1] / "scripts/package-release.py"
)
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class ReleasePackaging(unittest.TestCase):
    def release_fixture(self, base):
        site, desktop = base / "site", base / "desktop"
        script = site / "scripts/package-release.py"
        script.parent.mkdir(parents=True)
        shutil.copyfile(Path(package.__file__), script)
        for name, data in {
            "build.py": b"# build",
            "win/build.py": b"# native build",
            "win/build_installer.py": b"# installer build",
            "app/main.js": b"// source",
            "RELEASE-NOTES.md": b"Release notes",
            "dist/Opentility.exe": b"MZ portable fixture",
            "dist/Opentility-Setup.exe": b"MZ installer fixture",
        }.items():
            target = desktop / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        (site / ".openai").mkdir()
        (site / ".openai/hosting.json").write_text(json.dumps({"d1": "DB", "r2": None}))
        return site, desktop, [sys.executable, str(script), "--desktop-root", str(desktop)]

    def test_release_includes_installer_portable_and_matching_checksums(self):
        with tempfile.TemporaryDirectory() as folder:
            site, desktop, command = self.release_fixture(Path(folder))
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            output = site / "public/downloads"
            version = package.VERSION
            installer = output / f"Opentility-{version}-Setup.exe"
            portable = output / f"Opentility-{version}.exe"
            self.assertEqual(installer.read_bytes(), (desktop / "dist/Opentility-Setup.exe").read_bytes())
            self.assertEqual(portable.read_bytes(), (desktop / "dist/Opentility.exe").read_bytes())
            checksums = (output / "SHA256SUMS").read_text().splitlines()
            self.assertEqual(len(checksums), 4)
            for line in checksums:
                digest, name = line.split("  ", 1)
                self.assertEqual(digest, hashlib.sha256((output / name).read_bytes()).hexdigest())
            with zipfile.ZipFile(output / f"Opentility-{version}-Repo.zip") as archive:
                self.assertIn("win/build_installer.py", archive.namelist())
                self.assertFalse(any(name.startswith("dist/") for name in archive.namelist()))

    def test_missing_or_invalid_installer_leaves_downloads_and_desktop_unchanged(self):
        for invalid in (None, b"not an executable"):
            with self.subTest(installer=invalid), tempfile.TemporaryDirectory() as folder:
                site, desktop, command = self.release_fixture(Path(folder))
                installer = desktop / "dist/Opentility-Setup.exe"
                installer.unlink() if invalid is None else installer.write_bytes(invalid)
                previous = site / "desktop/previous.txt"
                previous.parent.mkdir()
                previous.write_text("preserve source")
                output = site / "public/downloads"
                output.mkdir(parents=True)
                (output / "existing.exe").write_bytes(b"preserve release")
                result = subprocess.run(command, capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(previous.read_text(), "preserve source")
                self.assertEqual([p.name for p in output.iterdir()], ["existing.exe"])
                self.assertEqual((output / "existing.exe").read_bytes(), b"preserve release")

    def test_source_export_filters_private_and_generated_data_and_is_repeatable(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            desktop, site = base / "desktop", base / "site"
            for root, entries in ((desktop, {
                "app/main.js": "source", "win/lib/driver.exe": "bundled installer",
                "site/old.js": "old web", "dist/Opentility.exe": "build",
                "study/report.txt": "private study", ".env.local": "secret",
                "node_modules/dependency.js": "dependency", "win/key.pem": "private key",
            }), (site, {
                "web/browser.js": "web source", "scripts/build.mjs": "script",
                "public/screenshots/test.png": "screenshot", "public/downloads/old.zip": "old release",
                "public/attackting/app-hash.js": "compiled", "web/generated-shell.ts": "compiled",
                "desktop/duplicate.js": "duplicate", ".git/config": "remote",
                ".wrangler/data.db": "database", ".dev.vars": "secret",
                ".openai/hosting.json": json.dumps({"d1": "DB", "r2": None, "project_id": "private-id"}),
            })):
                for name, text in entries.items():
                    path = root / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(text)
            first, second = base / "one.zip", base / "two.zip"
            package.source_zip(first, desktop, site)
            package.source_zip(second, desktop, site)
            self.assertEqual(first.read_bytes(), second.read_bytes())
            with zipfile.ZipFile(first) as archive:
                self.assertEqual(set(archive.namelist()), {
                    "app/main.js", "win/lib/driver.exe", "site/web/browser.js",
                    "site/scripts/build.mjs", "site/public/screenshots/test.png", "site/.openai/hosting.json",
                })
                self.assertEqual(json.loads(archive.read("site/.openai/hosting.json")), {"d1": "DB", "r2": None})
            self.assertIn("private-id", (site / ".openai/hosting.json").read_text())

    def test_export_rejects_symlinks(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            (base / "private.txt").write_text("private")
            source = base / "source"
            source.mkdir()
            (source / "leak.txt").symlink_to(base / "private.txt")
            with self.assertRaises(ValueError):
                package.source_files(source, "desktop")


if __name__ == "__main__":
    unittest.main()
