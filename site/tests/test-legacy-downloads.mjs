import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, buildSync } from 'esbuild';

const bundle = buildSync({entryPoints:['lib/legacy-downloads.ts'],bundle:true,write:false,format:'esm',platform:'neutral'}).outputFiles[0].contents;
const { legacyDownloadResponse } = await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'));
const versions = ['6.4.0','6.4.1','6.5.0','6.6.0','6.7.0','6.8.0','6.9.0','6.9.1'];
const origin = 'https://opentility.kamiliscool.com';

test('verified legacy GET and HEAD downloads redirect to the exact published GitHub assets', async () => {
  for (const version of versions) {
    const assets = [['.exe','Opentility.exe'],['-Repo.zip',`Opentility-${version}-Source.zip`]];
    if (!version.startsWith('6.4.')) assets.push(['-Setup.exe','Opentility-Setup.exe']);
    for (const [suffix,asset] of assets) for (const method of ['GET','HEAD']) {
      const response = legacyDownloadResponse(new Request(`${origin}/downloads/Opentility-${version}${suffix}`,{method}));
      assert.equal(response.status,308);
      assert.equal(response.headers.get('Location'),`https://github.com/foiledgd/Opentility/releases/download/v${version}/${asset}`);
      assert.equal(response.headers.get('Cache-Control'),'public, max-age=86400');
      assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
      assert.equal(await response.text(),'');
    }
  }
});

test('current releases, notes, missing installers and unlisted paths remain with the normal handler', () => {
  for (const path of [
    '/downloads/Opentility-7.0.0.exe','/downloads/Opentility-7.0.0-Setup.exe','/downloads/Opentility-7.0.0-Repo.zip',
    '/downloads/Opentility-6.4.0-Setup.exe','/downloads/Opentility-6.4.1-Setup.exe','/downloads/Opentility-6.3.0.exe',
    '/downloads/Opentility-6.9.1-notes.txt','/downloads/SHA256SUMS','/downloads/Opentility-6.9.1-Source.zip',
    '/downloads/Opentility-6.9.1.exe/extra','/downloads/Opentility-6.9.1.exe.evil','/downloads/opentility-6.9.1.exe',
    '/downloads/Opentility-6%2e9%2e1.exe','/downloads//Opentility-6.9.1.exe','/other/Opentility-6.9.1.exe',
  ]) assert.equal(legacyDownloadResponse(new Request(origin+path)),null,path);
  for (const method of ['POST','PUT','DELETE','OPTIONS']) {
    assert.equal(legacyDownloadResponse(new Request(origin+'/downloads/Opentility-6.9.1.exe',{method})),null,method);
  }
});

test('redirect targets never reflect the request origin, query or fragment', () => {
  const response = legacyDownloadResponse(new Request('https://untrusted.example/downloads/Opentility-6.9.1.exe?next=https://untrusted.example/path#ignored'));
  assert.equal(response.headers.get('Location'),'https://github.com/foiledgd/Opentility/releases/download/v6.9.1/Opentility.exe');
});

test('the Worker handles legacy downloads before connector context and retains the normal handler', async () => {
  const output = await build({entryPoints:['worker/index.ts'],bundle:true,write:false,format:'esm',platform:'neutral',
    define:{'import.meta.env.DEV':'false'},plugins:[{name:'handler-fixture',setup(builder) {
      builder.onResolve({filter:/^(vinext\/server\/fetch-handler|\.\.\/lib\/connector-context)$/},args=>({path:args.path,namespace:'fixture'}));
      builder.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path.startsWith('vinext/')
        ? "export default {fetch(){return new Response('normal handler')}};"
        : 'export function runWithConnectorBinding(binding,run){return run();}'}));
    }}]});
  const {default:worker} = await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'));
  const legacy = await worker.fetch(new Request(origin+'/downloads/Opentility-6.9.1.exe'),{},
    {get props(){throw Error('Legacy redirect should not access connectors');}});
  assert.equal(legacy.status,308);
  const current = await worker.fetch(new Request(origin+'/downloads/Opentility-7.0.0.exe'),{},{});
  assert.equal(await current.text(),'normal handler');
});
