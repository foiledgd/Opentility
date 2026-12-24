"""Build the single-file offline application. Requires Python 3.9+ only to build."""
from base64 import b64encode
from pathlib import Path
import json,sys,os,re
root = Path(__file__).resolve().parent
os.chdir(root)
def source(file): return (root/file).read_text(encoding="utf8")
def b64(file): return b64encode((root/file).read_bytes()).decode()
def join(*names): return "\n".join(source("app/"+name) for name in names) + "\n"
def jsstr(s):return json.dumps(s).replace('</','<\\/')
src=source('app/index.html')
version=re.search(r'VALUE "ProductVersion", "([0-9.]+)"',source('win/app.rc'))[1]
assets='const APP_VERSION='+jsstr(version)+';\n'+'const MARK='+jsstr(source("win/mark.svg").replace('#FFD45C','currentColor'))+';\n'
assets+='const LICENSES='+jsstr(source("app/credits.txt")+'\n'+source('app/OFL.txt')+'\n'+source('app/vendor/THREE-LICENSE.txt')+'\n'+source('win/lib/ViGEmClient-LICENSE.txt')+'\n'+source('win/lib/ViGEmBus-LICENSE.txt'))+';\n'
viewer=''.join('<script type="application/octet-stream" id="glb-'+g.stem+'">'+b64(g)+'</script>' for g in [Path('app/models/pad.glb')])
viewer+='<script>'+source('app/vendor/viewer.min.js')+'</script>'
for key,value in {
    'VIEWER':viewer,
    'ICON':b64('win/mark.svg'),
    'CSS':join('ui.css','studio.css','advanced.css','macros.css','lighting.css','universal.css','attackting.css','presets.css','pad3d.css','lab.css','gradient.css','transfer.css','gear.css','community.css','updates.css','motion.css','capabilities.css','remap.css','picker.css','brands.css','via-lights.css','via-editor.css','hardware.css','accounts.css','manager.css','support.css','advanced-presets.css','changelog.css','mouse.css','mouse-rgb.css','profile-history.css','workspace-windows.css','aula-editor.css').replace('@@FONT@@',b64('app/nunito.woff2')),
    'DEVICE':join('aula-layouts.js','aula-standard.js','aula-pro.js','aula.js','boards.js','extras.js','wooting.js','attack-rgb.js','r68-side-light.js','lamp-array.js','wooting-rgb.js','via-hid.js','device.js','mouse-core.js','mouse-hid.js','mouse-razer.js','mouse-hardware.js'),
    'ASSETS':assets+source('app/assets.js'),
    'MODEL':source('app/model.js'),
    'UI':source('app/views.js'),
    'ACTIONS':join('sync.js','actions.js','studio.js','advanced.js','macros.js','lighting.js','r68-side-light-ui.js','catalog.js','padmath.js','presets.js','gamepad.js','web-bridge.js','universal.js','shell.js','soft-pad.js','pad3d.js','lab.js','gradient.js','transfer.js','clonekey.js','gear.js','preset-schema.js','preset-code.js','community-feed.js','community-data.js','community.js','updates.js','motion.js','capabilities.js','remap.js','picker.js','companion.js','obs.js','flames.js','mainstream.js','budget.js','enthusiast.js','via-lights.js','via-definitions.js','via.js','brands.js','via-editor.js','hardware.js','usb-picker.js','vault.js','cloud-profiles.js','accounts.js','manager.js','support.js','advanced-presets.js','changelog.js','mouse-windows.js','mouse.js','mouse-rgb.js','profile-history.js','workspace-core.js','workspace-windows.js','aula-editor.js') + 'boot();'
}.items():
    src=src.replace('@@'+key+'@@',value)
assert '@@' not in src
Path('dist').mkdir(exist_ok=True)
Path('dist/Opentility.html').write_text(src,encoding='utf8')
print('Built dist/Opentility.html',len(src.encode('utf-8')),'bytes')
