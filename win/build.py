"""Build a self-contained Windows x64 app with Zig 0.13.0 and Python 3.9+.

Run python win/build.py after generating dist/Opentility.html.
Set ZIG to a Zig binary path if it isn't on PATH. No Python runtime is
required on the end user's PC. The shipped icon is already rendered.
"""
from pathlib import Path
import argparse
import hashlib
import os
import re
import shutil
import subprocess
import tempfile

base = Path(__file__).resolve().parent
dist = base.parent / 'dist'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--html', type=Path, default=dist / 'Opentility.html')
parser.add_argument('--output', type=Path, default=dist / 'Opentility.exe')
args = parser.parse_args()
embedded = base.parent / 'study' / 'zig' / 'ziglang' / ('zig.exe' if os.name=='nt' else 'zig')
zig = os.environ.get('ZIG') or shutil.which('zig') or str(embedded)
zig = Path(shutil.which(zig) or zig).resolve(strict=True)
source = args.html.read_bytes()
closing = list(re.finditer(b'<script>',source,re.I))
if not closing:
    raise ValueError('Expected a complete HTML page including scripts')
# EventSource avoids timer throttling and keeps working in a minimized window.
script = b'''<script>
window.ATTACKTING_SESSION='__ATTACKTING_SESSION_TOKEN_000__';
(() => {
  let life;
  function begin() {
    if(life)return;
    life=new EventSource('/lifetime');
    life.addEventListener('op-obs',e=>window.dispatchEvent(new CustomEvent('op-obs',{detail:Number(e.data)})));
    life.addEventListener('padpulse',()=>window.dispatchEvent(new Event('attackting-pulse')));
  }
  begin();
  addEventListener('pageshow', begin);
  addEventListener('pagehide', () => { life?.close(); life = undefined; });
})();
</script>'''
pos=closing[0].start()
page=source[:pos]+script+source[pos:]
output=args.output.resolve()
output.parent.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='x68-build-') as folder:
    tmp = Path(folder)
    for item in ('app.rc','icon.ico','launcher.c','http.h','hostactions.h','mouseactions.h','workspace-core.h','workspace-native.h','padroute.h','gamepad.h','bundle.h','driver.h',
                 'update.h','updatecheck.h','updateroute.h'):
        shutil.copyfile(base/item, tmp/item)
    resources=[
        ('ViGEmClient.dll','client','00303f99e1968d523fbd08a7c691d60d145b7335059ec593947841d124c10875'),
        ('ViGEmBus_1.22.0_x64_x86_arm64.exe','bus','89220a7865076b342892f98865f3499fb7c4cfd673159e89d352c360fd014c6a'),
    ]
    version=re.search(r'FILEVERSION\s+(\d+),(\d+),(\d+),0', (tmp/'app.rc').read_text())
    if not version: raise ValueError('Expected a numeric FILEVERSION in app.rc')
    pins=['static const uint16_t update_version[3]={'+','.join(version.groups())+'};']
    for file,key,digest in resources:
        raw=(base/'lib'/file).read_bytes()
        if hashlib.sha256(raw).hexdigest()!=digest:
            raise ValueError('Unexpected payload for '+file)
        (tmp/file).write_bytes(raw)
        pins.append('static const BYTE '+key+'_sha256[32]={'+','.join(map(str,bytes.fromhex(digest)))+'};')
    (tmp/'pins.h').write_text('\n'.join(pins))
    (tmp/'page.html').write_bytes(page)
    subprocess.run([zig,'rc','app.rc','app.res'],check=True,cwd=tmp)
    subprocess.run([zig,'cc','-target','x86_64-windows-gnu','-Oz','-s',
                    '-Wall','-Wextra','-Wl,--subsystem,windows','launcher.c','app.res',
                    '-o','Opentility.exe','-lws2_32','-lshell32','-luser32','-lgdi32','-lbcrypt','-lwinmm','-lole32','-lwinhttp','-ladvapi32'],check=True,cwd=tmp)
    data=(tmp/'Opentility.exe').read_bytes()
    if not data.startswith(b'MZ') or page not in data:
        raise ValueError('Failed to embed the page')
    if page.count(b'__ATTACKTING_SESSION_TOKEN_000__')!=1:raise ValueError("Unexpected page marker count")
    for file,_,_ in resources:
        if (tmp/file).read_bytes() not in data:
            raise ValueError('Missing embedded '+file)
    output.write_bytes(data)
print(f'Built {output.name} ({len(data):,} bytes)')
