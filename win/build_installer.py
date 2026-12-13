"""Package the built Windows x64 app in a per-user NSIS installer.

Run python win/build_installer.py after python win/build.py. Requires NSIS 3
(makensis on PATH, or set MAKENSIS). NSISDIR is supported for relocated tools.
The installer does not need a Python runtime on the user's computer.
"""
from pathlib import Path
import argparse
import hashlib
import os
import re
import shutil
import struct
import subprocess
import tempfile

BASE = Path(__file__).resolve().parent


def read_version(resource):
    match = re.search(r'FILEVERSION\s+(\d+),(\d+),(\d+),0', resource)
    if not match:
        raise ValueError('Expected numeric FILEVERSION in win/app.rc')
    return '.'.join(match.groups())


def validate_app(data, version):
    """Reject wrong/stale payloads before producing a release installer."""
    if len(data) < 256 or data[:2] != b'MZ':
        raise ValueError('Application payload is not a Windows executable')
    offset = struct.unpack_from('<I', data, 0x3c)[0]
    if offset + 94 > len(data) or data[offset:offset + 4] != b'PE\0\0':
        raise ValueError('Application payload has an invalid PE header')
    machine = struct.unpack_from('<H', data, offset + 4)[0]
    magic = struct.unpack_from('<H', data, offset + 24)[0]
    subsystem = struct.unpack_from('<H', data, offset + 24 + 68)[0]
    if (machine, magic, subsystem) != (0x8664, 0x20b, 2):
        raise ValueError('Application payload must be a Windows x64 GUI executable')
    resource = version_resource(data, offset)
    # VS_VERSION_INFO has a fixed UTF-16 key and DWORD-aligned fixed file info.
    if resource[6:38] != 'VS_VERSION_INFO\0'.encode('utf-16le') or len(resource) < 92:
        raise ValueError('Application payload has invalid version information')
    fixed = struct.unpack_from('<13I', resource, 40)
    major, minor, patch = map(int, version.split('.'))
    expected = (major << 16 | minor, patch << 16)
    if fixed[0] != 0xfeef04bd or fixed[2:4] != expected or fixed[4:6] != expected:
        raise ValueError('Application payload version does not match win/app.rc')
    for value in ('Opentility', 'Opentility.exe', version):
        if (value + '\0').encode('utf-16le') not in resource:
            raise ValueError('Application payload is missing expected version metadata: ' + value)
    if b'<!doctype html>' not in data or b'window.ATTACKTING_SESSION' not in data:
        raise ValueError('Application payload is missing the embedded desktop app')


def version_resource(data, pe_offset):
    """Read RT_VERSION from this PE, not from a DLL embedded inside the app."""
    try:
        section_count = struct.unpack_from('<H', data, pe_offset + 6)[0]
        optional_size = struct.unpack_from('<H', data, pe_offset + 20)[0]
        sections = pe_offset + 24 + optional_size

        def at_rva(rva, size):
            for index in range(section_count):
                virtual_size, virtual, raw_size, raw = struct.unpack_from('<4I', data, sections + index * 40 + 8)
                if virtual <= rva and rva + size <= virtual + raw_size:
                    pos = raw + rva - virtual
                    if pos + size <= len(data):
                        return pos
            raise ValueError('Resource points outside the executable')

        resource_rva, resource_size = struct.unpack_from('<II', data, pe_offset + 24 + 112 + 16)
        root = at_rva(resource_rva, resource_size)

        def resource_at(relative, size):
            if relative < 0 or relative + size > resource_size:
                raise ValueError('Invalid version resource directory')
            return root + relative

        def entries(relative):
            directory = resource_at(relative, 16)
            named, ids = struct.unpack_from('<HH', data, directory + 12)
            count = named + ids
            start = resource_at(relative + 16, count * 8)
            return [struct.unpack_from('<II', data, start + index * 8) for index in range(count)]

        entry = next(target for name, target in entries(0) if name == 16)
        for depth in range(3):
            if not entry & 0x80000000:
                leaf = resource_at(entry, 16)
                rva, size = struct.unpack_from('<II', data, leaf)
                start = at_rva(rva, size)
                return data[start:start + size]
            entry = entries(entry & 0x7fffffff)[0][1]
        raise ValueError('Version resource nesting is too deep')
    except (struct.error, IndexError, StopIteration) as error:
        raise ValueError('Application payload has no valid version resource') from error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, default=BASE.parent / 'dist/Opentility.exe')
    parser.add_argument('--output', type=Path, default=BASE.parent / 'dist/Opentility-Setup.exe')
    args = parser.parse_args()
    app = args.app.resolve(strict=True)
    output = args.output.resolve()
    if app == output:
        raise ValueError('Installer output must not overwrite the application payload')
    version = read_version((BASE / 'app.rc').read_text())
    data = app.read_bytes()
    validate_app(data, version)
    compiler = os.environ.get('MAKENSIS') or shutil.which('makensis')
    if not compiler:
        raise RuntimeError('NSIS 3 is required. Install NSIS or set MAKENSIS to makensis.')
    compiler = str(Path(shutil.which(compiler) or compiler).resolve(strict=True))
    output.parent.mkdir(parents=True, exist_ok=True)
    # Compile using fixed relative names. Usernames/checkout paths may contain
    # spaces, Unicode or NSIS expansion characters; none enter script source.
    with tempfile.TemporaryDirectory(prefix='opentility-setup-') as folder:
        folder = Path(folder)
        staged = folder / 'Opentility-Setup.exe'
        script = folder / 'build.nsi'
        (folder / 'Opentility.exe').write_bytes(data)
        shutil.copyfile(BASE / 'icon.ico', folder / 'icon.ico')
        shutil.copyfile(BASE / 'installer.nsi', folder / 'installer.nsi')
        values = {
            'APP_SOURCE': 'Opentility.exe', 'SETUP_OUTPUT': 'Opentility-Setup.exe',
            'APP_VERSION': version, 'APP_ICON': 'icon.ico', 'APP_SIZE_KB': (len(data) + 1023) // 1024,
        }
        script.write_text(''.join(f'!define {key} "{value}"\n' for key, value in values.items()) +
                          '!include "installer.nsi"\n', encoding='utf-8')
        subprocess.run([compiler, '-V2', '-WX', 'build.nsi'], cwd=folder, check=True)
        packaged = staged.read_bytes()
        if not packaged.startswith(b'MZ') or ('Opentility Setup\0').encode('utf-16le') not in packaged:
            raise ValueError('Compiler did not produce the expected Opentility installer')
        output.write_bytes(packaged)
    print(f'{output} ({len(packaged):,} bytes)')
    print('SHA256 ' + hashlib.sha256(packaged).hexdigest())


if __name__ == '__main__':
    main()
