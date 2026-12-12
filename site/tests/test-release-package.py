import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

spec = importlib.util.spec_from_file_location(
    "package_release", Path(__file__).resolve().parents[1] / "scripts/package-release.py"
)
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)


class ReleasePackaging(unittest.TestCase):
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
