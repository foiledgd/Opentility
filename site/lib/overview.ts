import { page } from './reader';
import { origin } from './discovery';

const windowsLogo='<svg class="windows-logo" viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path fill="currentColor" d="M2 2h9v9H2zm11 0h9v9h-9zM2 13h9v9H2zm11 0h9v9h-9z"/></svg>';
const download='/downloads/Opentility-6.9.0-Setup.exe';
const content=`
<section class="app-intro" aria-labelledby="app-title">
  <div class="app-copy">
    <h1 id="app-title">Your keys. Your mouse.<br>Your setup.</h1>
    <p class="app-description">Test your inputs and tune supported device settings in your browser. Get the Windows app for shortcuts and gamepad output.</p>
    <div class="app-actions">
      <a class="download-button" href="${download}">${windowsLogo}<span>Download for Windows</span></a>
      <a class="web-button" href="${origin}/">Open web app</a>
    </div>
    <p class="release-note">6.9.0 · Windows x64 <a href="/downloads/Opentility-6.9.0-notes.txt">Release notes</a></p>
  </div>
  <figure class="app-screenshot"><a href="${origin}/" aria-label="Open Opentility web app"><img src="/screenshots/6.3/digital.png" width="1480" height="1000" fetchpriority="high" alt="Opentility Key Tester showing a full-size keyboard and live key activity"></a></figure>
</section>
<section class="app-features" aria-label="What Opentility does">
  <div><h2>Test every input</h2><p>Check keys, mouse buttons, scrolling and click timing.</p></div>
  <div><h2>Tune your devices</h2><p>Adjust DPI, polling rate and RGB when your mouse exposes supported controls.</p></div>
  <div><h2>More on Windows</h2><p>Run software shortcuts and turn keyboard keys into controller input in the desktop app.</p></div>
</section>
<aside class="app-compatibility" aria-label="Requirements"><p>USB settings need desktop Chrome or Edge. Available controls depend on your device and firmware.</p><a href="${origin}/keyboards">Check your keyboard</a></aside>`;

export function overview(request:Request) { return page(request,'about',content); }
