import { page } from './reader';
import { origin } from './discovery';

const windowsLogo='<svg class="windows-logo" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="currentColor" d="M2 2h9v9H2zm11 0h9v9h-9zM2 13h9v9H2zm11 0h9v9h-9z"/></svg>';
const download='/downloads/Opentility-6.5.0-Setup.exe';
const content=`
<section class="app-intro" aria-labelledby="app-title">
  <div class="app-copy">
    <h1 id="app-title">Keyboard tools.<br>Windows &amp; web.</h1>
    <p class="app-description">Opentility lets you test keys, remap compatible keyboards and adjust supported lighting.</p>
    <div class="app-actions">
      <a class="download-button" href="${download}">${windowsLogo}<span>Download for Windows</span></a>
      <a class="web-button" href="${origin}/">Open web app</a>
    </div>
    <p class="release-note">6.5.0 · Windows x64 <a href="/downloads/Opentility-6.5.0-notes.txt">Release notes</a></p>
  </div>
  <figure class="app-screenshot"><a href="${origin}/" aria-label="Open Opentility web app"><img src="/screenshots/6.3/digital.png" width="1480" height="1000" fetchpriority="high" alt="Opentility Key Tester showing a full-size keyboard and live key activity"></a></figure>
</section>
<section class="app-features" aria-label="What Opentility does">
  <div><h2>Test your keys</h2><p>Check key presses, rollover and tap timing in Input Lab.</p></div>
  <div><h2>Edit your setup</h2><p>Remap keys and change lighting, actuation or Rapid Trigger where supported.</p></div>
  <div><h2>Play with your keyboard</h2><p>Map keys to a controller. The Windows app handles game output.</p></div>
</section>
<aside class="app-compatibility" aria-label="Requirements"><p>USB settings need desktop Chrome or Edge. Available controls depend on your keyboard and firmware.</p><a href="${origin}/keyboards">Check your keyboard</a></aside>`;

export function overview(request:Request) { return page(request,'about',content); }
