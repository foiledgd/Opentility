import sourceLayouts from '../public/models/layouts.json';
import { escapeHTML as esc } from './discovery';
const layouts=['60','75','tkl'].map(id=>sourceLayouts.find(layout=>layout.id===id)!);

export function showcase(){
  const base=layouts.find(item=>item.id==='75')!;
  const scenes=layouts.map(layout=>{
    const keys=layout.keys.map((key,index)=>{
      const label=key.label || (key.code==='Space'?'Space':key.code);
      const accessible=key.code.endsWith('Left')?'Left '+label:key.code.endsWith('Right')?'Right '+label:label;
      const x=key.x.toFixed(2),y=key.y.toFixed(2),w=key.w.toFixed(2),h=key.h.toFixed(2);
      return `<g class="key-hit" data-code="${esc(key.code)}" data-label="${esc(label)}" data-accessible="${esc(accessible)}" tabindex="${index===0?0:-1}" role="button" aria-label="Preview ${esc(accessible)} key">
      <rect class="key-light" x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="transparent"/>
      <rect class="key-flash" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>
      <rect class="key-outline" x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>
      <g class="key-label" visibility="hidden"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/><text x="${(key.x+key.w/2).toFixed(2)}" y="${(key.y+key.h/2).toFixed(2)}"></text></g>
      </g>`;
    }).join('');
    return `<div class="model-scene" data-layout="${layout.id}" data-name="${esc(layout.name)}" data-count="${layout.keys.length}" ${layout.id==='75'?'':'hidden'}>
      <img src="${layout.image}" alt="Original ${esc(layout.name)} keyboard model with sculpted keycaps in a straight-down view" width="${layout.width}" height="${layout.height}" ${layout.id==='75'?'fetchpriority="high"':'loading="lazy"'} draggable="false">
      <svg class="model-overlay" viewBox="0 0 ${layout.width} ${layout.height}" aria-label="Interactive ${esc(layout.name)} keyboard preview" hidden>${keys}</svg>
    </div>`;
  }).join('');
  return `<section class="showcase" id="layout-preview" aria-label="Interactive keyboard layout preview" data-mode="lighting" data-tone="gold">
    <div class="showcase-head"><h2>Preview</h2>
      <div class="layout-tabs" role="group" aria-label="Keyboard layout" hidden>${layouts.map(layout=>'<button type="button" data-layout-choice="'+layout.id+'" aria-pressed="'+(layout.id==='75')+'">'+(layout.id==='tkl'?'Tenkeyless':layout.id+'%')+'</button>').join('')}</div>
    </div>
    <div class="model-stage"><div class="model-scroll"><div class="model-canvas">${scenes}</div></div><div class="stage-caption"><span id="layout-name">${esc(base.name)}</span><div><span id="key-count">${base.keys.length} keys</span><button type="button" id="model-zoom" aria-pressed="false" aria-label="Enlarge keyboard preview" hidden>Zoom</button></div></div><p id="zoom-hint" hidden>Swipe to move across the keyboard.</p></div>
    <div class="preview-toolbar" hidden>
      <div class="mode-tabs" role="tablist" aria-label="Preview tools"><button id="tab-lighting" role="tab" type="button" data-mode-choice="lighting" aria-selected="true" aria-controls="tools-lighting">Lighting</button><button id="tab-remapping" role="tab" type="button" data-mode-choice="remapping" aria-selected="false" aria-controls="tools-remapping" tabindex="-1">Remapping</button><button id="tab-testing" role="tab" type="button" data-mode-choice="testing" aria-selected="false" aria-controls="tools-testing" tabindex="-1">Key testing</button></div>
      <div id="tools-lighting" class="preview-tools" role="tabpanel" aria-labelledby="tab-lighting"><div class="swatches" role="group" aria-label="Lighting palette"><button type="button" data-tone-choice="gold" aria-pressed="true"><i></i>Gold</button><button type="button" data-tone-choice="aurora" aria-pressed="false"><i></i>Aurora</button><button type="button" data-tone-choice="ice" aria-pressed="false"><i></i>Ice</button></div><button type="button" id="motion-toggle" aria-pressed="true">Pause motion</button></div>
      <div id="tools-remapping" class="preview-tools" role="tabpanel" aria-labelledby="tab-remapping" hidden><label class="sr-only" for="key-picker">Key to remap</label><select id="key-picker"></select><label class="sr-only" for="demo-binding">Map <b id="binding-key">Q</b> to</label><select id="demo-binding"><option value="">New action</option><option value="Space">Space</option><option value="Enter">Enter</option><option value="Escape">Esc</option><option value="Tab">Tab</option><option value="KeyM">M</option><option value="AudioVolumeMute">Mute</option></select><button id="binding-reset" type="button">Reset</button></div>
      <div id="tools-testing" class="preview-tools" role="tabpanel" aria-labelledby="tab-testing" hidden><span id="test-count">0 keys tested</span><button type="button" id="test-focus">Start typing test</button><button type="button" id="test-reset">Clear</button></div>
    </div>
    <div class="preview-note"><p id="preview-message" aria-live="polite">Tap a key.</p></div>
    <noscript>Open Opentility to try the keyboard tools. Enable JavaScript for the interactive model preview.</noscript>
  </section>`;
}
