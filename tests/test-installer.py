"""Installer packaging and safety contracts. Does not simulate Windows itself.

Run: python tests/test-installer.py
Set MAKENSIS (and optionally NSISDIR) to include a real NSIS compile smoke test.
Windows install/upgrade/uninstall acceptance remains a separate manual check.
"""
import importlib.util
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('installer', ROOT / 'win/build_installer.py')
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)
VERSION = installer.read_version((ROOT / 'win/app.rc').read_text())


def fixture(version=VERSION):
    """Small PE with its own version tree; not a runnable application."""
    data = bytearray(4096)
    data[:2] = b'MZ'
    struct.pack_into('<I', data, 0x3c, 0x80)
    data[0x80:0x84] = b'PE\0\0'
    struct.pack_into('<HH', data, 0x84, 0x8664, 1)
    struct.pack_into('<H', data, 0x94, 240)
    struct.pack_into('<H', data, 0x98, 0x20b)
    struct.pack_into('<H', data, 0xdc, 2)
    struct.pack_into('<II', data, 0x118, 0x1000, 0x400)
    data[0x188:0x190] = b'.rsrc\0\0\0'
    struct.pack_into('<4I', data, 0x190, 0x400, 0x1000, 0x400, 0x400)
    for relative, name, target in ((0, 16, 0x80000020), (32, 1, 0x80000040), (64, 1033, 96)):
        struct.pack_into('<HH', data, 0x400 + relative + 12, 0, 1)
        struct.pack_into('<II', data, 0x400 + relative + 16, name, target)
    resource = bytearray(92)
    resource[6:38] = 'VS_VERSION_INFO\0'.encode('utf-16le')
    major, minor, patch = map(int, version.split('.'))
    struct.pack_into('<13I', resource, 40, 0xfeef04bd, 0x10000, major << 16 | minor,
                     patch << 16, major << 16 | minor, patch << 16, *([0] * 7))
    resource.extend(('Opentility\0Opentility.exe\0' + version + '\0').encode('utf-16le'))
    struct.pack_into('<II', data, 0x460, 0x1100, len(resource))
    data[0x500:0x500 + len(resource)] = resource
    page = b'<!doctype html><script>window.ATTACKTING_SESSION="fixture"</script>'
    data[0x900:0x900 + len(page)] = page
    return data


class PayloadValidation(unittest.TestCase):
    def test_expected_payload(self):
        installer.validate_app(fixture(), VERSION)

    def test_stale_outer_version_not_hidden_by_embedded_version(self):
        data = fixture('1.0.0')
        data.extend((VERSION + '\0').encode('utf-16le'))
        with self.assertRaisesRegex(ValueError, 'version does not match'):
            installer.validate_app(data, VERSION)

    def test_wrong_machine_and_non_gui_are_rejected(self):
        for offset, value in ((0x84, 0x14c), (0xdc, 3)):
            data = fixture()
            struct.pack_into('<H', data, offset, value)
            with self.assertRaisesRegex(ValueError, 'x64 GUI'):
                installer.validate_app(data, VERSION)

    def test_resource_out_of_bounds(self):
        data = fixture()
        struct.pack_into('<I', data, 0x414, 0x8000ffff)
        with self.assertRaises(ValueError):
            installer.validate_app(data, VERSION)

class InstallerScope(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.script = (ROOT / 'win/installer.nsi').read_text()

    def test_per_user_and_no_recursive_or_profile_deletion(self):
        self.assertIn('RequestExecutionLevel user', self.script)
        self.assertEqual(self.script.count('SetShellVarContext current'), 2)
        self.assertNotRegex(self.script, r'(?m)^\s*(?:WriteReg\w+|DeleteReg\w+)\s+HKLM\b')
        self.assertNotRegex(self.script, r'(?mi)^\s*(?:RMDir\s+/r\b|Delete\s+/REBOOTOK|ExecWait\b)')
        allowed = {
            '$INSTDIR\\Opentility.exe', '$INSTDIR\\Opentility.previous.exe',
            '$INSTDIR\\Opentility.installing.exe', '$INSTDIR\\Uninstall.exe',
            '$INSTDIR\\installation.ini', '$DESKTOP\\Opentility.lnk',
            '$SMPROGRAMS\\Opentility\\Opentility.lnk',
            '$SMPROGRAMS\\Opentility\\Uninstall Opentility.lnk',
        }
        deleted = re.findall(r'(?m)^\s*Delete "([^"]+)"', self.script)
        self.assertTrue(deleted)
        self.assertTrue(set(deleted) <= allowed, set(deleted) - allowed)
        self.assertNotIn('taskkill', self.script.lower())

    def test_app_mutex_matches_launcher_and_install_paths_are_checked(self):
        mutex = re.search(r'!define APP_MUTEX "([^"]+)"', self.script).group(1)
        self.assertIn(mutex.replace('\\', '\\\\'), (ROOT / 'win/launcher.c').read_text())
        for call in ('Call CheckInstallPaths', 'Call un.CheckInstallPaths', 'Call CheckAppClosed', 'Call un.CheckAppClosed'):
            self.assertIn(call, self.script)
        self.assertIn('GetFileAttributesW', self.script)
        self.assertIn('0x400', self.script)
        self.assertIn('${INSTALL_ID}', self.script)

    def test_paths_with_spaces_are_quoted_for_launch_and_uninstall(self):
        self.assertIn('Exec \'"$INSTDIR\\Opentility.exe"\'', self.script)
        self.assertIn('"UninstallString" \'"$INSTDIR\\Uninstall.exe"\'', self.script)
        self.assertIn('"QuietUninstallString" \'"$INSTDIR\\Uninstall.exe" /S\'', self.script)


class Packaging(unittest.TestCase):
    @unittest.skipUnless(os.environ.get('MAKENSIS') or shutil.which('makensis'), 'NSIS compiler not configured')
    def test_real_compiler_with_unicode_spaces_and_dollar_path(self):
        with tempfile.TemporaryDirectory(prefix='opentility installer ') as folder:
            directory = Path(folder) / 'José $HOME'
            directory.mkdir()
            app = directory / 'Opentility.exe'
            app.write_bytes(fixture())
            output = directory / 'Opentility-Setup.exe'
            subprocess.run([sys.executable, str(ROOT / 'win/build_installer.py'), '--app', str(app),
                            '--output', str(output)], check=True)
            data = output.read_bytes()
            self.assertEqual(data[:2], b'MZ')
            self.assertIn('Opentility Setup\0'.encode('utf-16le'), data)
            self.assertIn(b'asInvoker', data)

    def test_release_payload_if_built(self):
        app = ROOT / 'dist/Opentility.exe'
        if not app.exists():
            self.skipTest('Build the desktop app before testing the release payload')
        installer.validate_app(app.read_bytes(), VERSION)


if __name__ == '__main__':
    unittest.main()
