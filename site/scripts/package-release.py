#!/usr/bin/env python3
"""Package a built Windows installer, portable app and reproducible source ZIP.

Run after building the desktop app and installer. --desktop-root defaults to ../desktop,
or the source ZIP's repository root when invoked from its site/ directory.
An external source replaces this checkout's desktop/ with its filtered source.
No compilation, deployment, database access or Git operation is performed.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import zipfile

VERSION = "6.7.0"
SKIP_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv", "env",
    ".pytest_cache", ".mypy_cache", ".ruff_cache", ".cache", ".zig-cache", "zig-out",
    ".next", ".vinext", ".wrangler", ".sites-runtime", ".sites-plugin", ".openai",
    ".agents", ".codex", ".idea", ".vscode", ".pnpm-store", ".yarn",
    "dist", "out", "coverage", "outputs", "work", "study", "test-results",
    "playwright-report",
}
SKIP_NAMES = {".ds_store", "thumbs.db", ".npmrc", ".pypirc", ".netrc", ".git-credentials",
              "id_rsa", "id_ed25519", "next-env.d.ts"}
SKIP_SUFFIXES = {".pyc", ".pyo", ".bak", ".log", ".tmp", ".tsbuildinfo", ".pem",
                 ".key", ".p12", ".pfx", ".sqlite", ".sqlite3", ".db", ".blend1"}
SITE_GENERATED = {"web/generated-shell.ts", "web/generated-directory.ts", "web/generated-layout.ts",
                  "public/models/compact-60.png", "public/models/everyday-75.png",
                  "public/models/tenkeyless.png"}


def excluded(relative: Path, kind: str, directory: bool = False) -> bool:
    parts = relative.parts
    name = relative.name.lower()
    if any(p.lower() in SKIP_DIRS for p in parts):
        return True
    if parts[0] in ({"site"} if kind == "desktop" else {"desktop"}):
        return True
    if kind == "site" and relative.as_posix().startswith(("public/downloads/", "public/attackting/")):
        return True
    if kind == "site" and relative.as_posix() in {"public/downloads", "public/attackting"}:
        return True
    if name.startswith((".env", ".dev.vars", "credentials.", "secrets.", ".opentility-release-")):
        return True
    if directory:
        return False
    if name in SKIP_NAMES or relative.suffix.lower() in SKIP_SUFFIXES:
        return True
    if name.endswith((".db-wal", ".db-shm", ".sqlite-wal", ".sqlite-shm")):
        return True
    return kind == "site" and (relative.as_posix() in SITE_GENERATED or
        (parts[:2] == ("public", "models") and name.endswith("-layout.json")))


def source_files(root: Path, kind: str) -> list[tuple[str, Path]]:
    result = []
    for current, directories, files in os.walk(root, followlinks=False):
        base = Path(current)
        kept = []
        for name in sorted(directories):
            path = base / name
            if excluded(path.relative_to(root), kind, True):
                continue
            if path.is_symlink():
                raise ValueError(f"Source symlink is not allowed: {path}")
            kept.append(name)
        directories[:] = kept
        for name in sorted(files):
            path = base / name
            relative = path.relative_to(root)
            if excluded(relative, kind):
                continue
            if path.is_symlink() or not path.is_file():
                raise ValueError(f"Source must contain regular files: {path}")
            result.append((relative.as_posix(), path))
    return sorted(result)


def mirror_desktop(source: Path, destination: Path, stage: Path) -> int:
    files = source_files(source, "desktop")
    if source == destination:
        return len(files)
    nested = destination.is_relative_to(source) and destination.relative_to(source).parts[0] != "site"
    if destination.is_symlink() or source.is_relative_to(destination) or nested:
        raise ValueError("Desktop source and destination must not overlap or use a symlink")
    prepared = stage / "desktop-source"
    prepared.mkdir()
    for name, path in files:
        target = prepared / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
    backup = stage / "previous-desktop"
    if destination.exists():
        destination.rename(backup)
    try:
        prepared.rename(destination)
    except OSError:
        if backup.exists():
            backup.rename(destination)
        raise
    return len(files)


def source_zip(target: Path, desktop: Path, site: Path) -> int:
    entries = [(name, path) for name, path in source_files(desktop, "desktop")]
    entries += [("site/" + name, path) for name, path in source_files(site, "site")]
    # Preserve only public binding names, never the deployment identity/config.
    hosting = json.loads((site / ".openai/hosting.json").read_text(encoding="utf-8"))
    clean_hosting = {name: hosting.get(name) for name in ("d1", "r2")}
    for value in clean_hosting.values():
        if value is not None and (not isinstance(value, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", value)):
            raise ValueError("Unexpected hosting binding name")
    entries.append(("site/.openai/hosting.json", (json.dumps(clean_hosting, indent=2) + "\n").encode()))
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, source in sorted(entries):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            mode = 0o755 if name.endswith(".sh") else 0o644
            info.external_attr = (stat.S_IFREG | mode) << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            data = source if isinstance(source, bytes) else source.read_bytes()
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return len(entries)


def digest(path: Path) -> str:
    checksum = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            checksum.update(block)
    return checksum.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--desktop-root", type=Path, help="Built desktop source; defaults to desktop/ or the full source ZIP's parent")
    args = parser.parse_args()
    site = Path(__file__).resolve().parents[1]
    default = site / "desktop"
    if not default.is_dir() and (site.parent / "build.py").is_file():
        default = site.parent
    desktop = (args.desktop_root or default).resolve()
    target_desktop = site / "desktop"
    executable = desktop / "dist/Opentility.exe"
    installer = desktop / "dist/Opentility-Setup.exe"
    for needed in (executable, installer, desktop / "build.py", desktop / "win/build.py",
                   desktop / "win/build_installer.py", desktop / "RELEASE-NOTES.md"):
        if not needed.is_file() or needed.is_symlink():
            parser.error(f"Missing regular input file: {needed}")
    for path in (executable, installer):
        with path.open("rb") as stream:
            if stream.read(2) != b"MZ":
                parser.error(f"Not a Windows PE file: {path.name}")
    installer_name = f"Opentility-{VERSION}-Setup.exe"
    executable_name = f"Opentility-{VERSION}.exe"
    archive_name = f"Opentility-{VERSION}-Repo.zip"
    notes_name = f"Opentility-{VERSION}-notes.txt"
    names = [installer_name, executable_name, archive_name, notes_name]
    with tempfile.TemporaryDirectory(prefix=".opentility-release-", dir=site) as temporary:
        stage = Path(temporary)
        shutil.copyfile(installer, stage / installer_name)
        shutil.copyfile(executable, stage / executable_name)
        notes = (desktop / "RELEASE-NOTES.md").read_text(encoding="utf-8")
        (stage / notes_name).write_text(notes, encoding="utf-8", newline="\n")
        copied = mirror_desktop(desktop, target_desktop, stage)
        count = source_zip(stage / archive_name, target_desktop, site)
        sums = "".join(f"{digest(stage / name)}  {name}\n" for name in sorted(names))
        (stage / "SHA256SUMS").write_text(sums, encoding="utf-8", newline="\n")
        output = site / "public/downloads"
        output.mkdir(parents=True, exist_ok=True)
        for name in names + ["SHA256SUMS"]:
            os.replace(stage / name, output / name)
            print(f"{name}: {(output / name).stat().st_size:,} bytes")
        print(f"Desktop source: {copied} files; source ZIP: {count} files")


if __name__ == "__main__":
    main()
