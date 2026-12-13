import './keyboard-directory.mjs';
import { readFileSync, mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { transformSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

process.chdir(join(dirname(fileURLToPath(import.meta.url)), '..'));
const read = file => readFileSync(file, 'utf8');
const src = file => read('web/' + file);
const scripts = names => names.split(' ').map(name => src(name + '.js')).join('\n;\n');
const out = 'public/attackting';
mkdirSync(out, {recursive:true});
const output = new Set();
function emit(name, suffix, contents) {
  const hash = createHash('sha256').update(contents).digest('hex').slice(0,12);
  const filename = name + '-' + hash + '.' + suffix;
  output.add(filename);
  writeFileSync(out + '/' + filename,contents);
  return '/attackting/' + filename;
}
const css = 'ui studio advanced macros lighting universal attackting presets pad3d lab gradient transfer gear community motion capabilities remap picker brands via-editor via-lights hardware browser-mobile browser accounts web-pad-bridge manager support advanced-presets changelog mouse'
  .split(' ').map(name=> src(name+'.css')).join('\n');
const stylePath = emit('styles','css',transformSync(css,{loader:'css',minify:true}).code);
const viewerPath = emit('viewer','js',src('vendor/viewer.min.js'));
const modelPath = emit('controller','glb',readFileSync('web/models/pad.glb'));
const assets = {
  APP_VERSION:'6.7.0',
  MARK:read('public/favicon.svg').replace('#FFD45C','currentColor'),
  LICENSES:[src('credits.txt'),read('public/OFL.txt'),src('vendor/THREE-LICENSE.txt')].join('\n'),
  VIEWER_URL:viewerPath,
  MODEL_URL:modelPath,
};
const declarations = Object.entries(assets).map(([k,v])=>'const '+k+'='+JSON.stringify(v)+';').join('\n');
const schema = read('lib/preset-schema.js').replace(/export\s*\{\s*validPreset\s*\};?\s*$/,'');
const main = [
  scripts('boards extras wooting wooting-rgb attack-rgb lamp-array via-hid device mouse-core mouse-hid mouse-hardware'),
  "(()=>{ 'use strict';",
  declarations, schema, scripts('assets model views sync actions studio advanced macros lighting catalog padmath presets gamepad web-pad-bridge universal shell soft-pad pad3d lab gradient transfer clonekey gear preset-code community-feed community-data community motion capabilities remap picker flames mainstream budget enthusiast via-lights via-definitions via brands via-editor hardware browser usb-picker cloud-profiles vault accounts manager support advanced-presets changelog mouse'),
  "boot();})();"
].join('\n;\n');
const jsPath=emit('app','js',transformSync(main,{loader:'js',target:'es2022',minify:true,legalComments:'inline'}).code);
const shell = src('index.html').replace('@@STYLES@@',stylePath).replace('@@BUNDLE@@',jsPath);
writeFileSync('web/generated-shell.ts', 'export default '+JSON.stringify(shell)+';\n');
for (const file of readdirSync(out)) if (!output.has(file) && /^\w+-[0-9a-f]{12}\.(?:js|css|glb)$/.test(file)) unlinkSync(out+'/'+file);
console.log('Browser assets:', ...output);
