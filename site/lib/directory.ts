import entries from '../web/generated-directory';
import { page } from './reader';
import { escapeHTML as esc } from './discovery';
const brands=[...new Set(entries.map(item=>item.brand))].sort((a,b)=>a.localeCompare(b,'en'));
function row(item:typeof entries[number]){
  const editable=item.tier==='Onboard';
  const analog=(!item.aula&&editable)||item.tier==='Analog';
  const session=/^Wooting (?:Two HE|60HE(?:\+| v2)?|80HE\+?)$/.test(item.name);
  const caps=[editable?'edit':'',analog?'travel':'',session||item.onboardLight?'rgb':''].filter(Boolean);
  const features=[
    editable?'<a class="edit" href="'+((item.aula||item.edit.includes(3650))?'/guides/connect-keyboard':'/guides/attack-shark-x68-he')+'">Onboard editor</a>':'',
    analog?'<span>Key travel</span>':'',
    session||item.onboardLight?'<a href="/guides/rgb-lighting">'+(session?'Session RGB':'Onboard RGB')+'</a>':'',
    item.tier==='VIA'?'<a href="/guides/via-keyboards">VIA</a>':''
  ].join('');
  const ids=item.edit.length?'<small>Device IDs '+item.edit.join(', ')+'</small>':'';
  return '<tr data-brand="'+esc(item.brand)+'" data-check="'+caps.join(' ')+'">'+
    '<th scope="row">'+esc(item.name)+ids+'</th><td>'+esc(item.layout)+'</td><td><div class="features">'+
    (features||'<span class="basic">Digital layout</span>')+'</div></td></tr>';
}
const contents=`
<section class="finder">
<h1>Keyboard compatibility</h1>
<p class="intro">Find a layout across ${entries.length} models from ${brands.length} brands. Every keyboard can use Key Tester. The USB checks below depend on your hardware revision and firmware.</p>
<div class="lookup" hidden>
  <label><span>Search by model or device ID</span><input type="search" placeholder="Brand, model or device ID" id="find" autocomplete="off" spellcheck="false"></label>
  <label><span>Brand</span><select id="brand"><option value="">All brands</option>${brands.map(b=>'<option>'+esc(b)+'</option>').join('')}</select></label>
  <label><span>Feature</span><select id="feature"><option value="">All features</option><option value="edit">Onboard editor</option><option value="travel">Key travel</option><option value="rgb">RGB lighting</option></select></label>
</div>
<div class="stats"><output aria-live="polite" id="matches">${entries.length} models</output><button id="reset" type="button" hidden>Clear filters</button></div>
<div class="keyhelp"><b>Digital layout</b> means local testing and remapping. Onboard controls require a separate <a href="/guides/connect-keyboard">USB check</a>. A keyboard running <a href="/guides/via-keyboards">VIA firmware</a> may support editing even if its model is missing here.</div>
<table aria-label="Keyboard models, layouts and device checks">
  <thead><tr><th scope="col">Keyboard</th><th scope="col">Layout</th><th scope="col">Available checks</th></tr></thead>
  <tbody>${entries.map(row).join('')}</tbody>
</table>
<p id="empty" hidden>No models match those filters. Clear them, or open the editor and use <strong>Choose keyboard → Add custom</strong> to start with your own layout.</p>
</section>`;
export function directory(request:Request){return page(request,'boards',contents);}
