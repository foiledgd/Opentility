import { renderGuide, type Guide } from './reader';
const articles={
  connect:{
    title:'Connect your keyboard with WebHID',
    intro:'Use desktop Chrome or Edge to open the USB device picker. You can test ordinary key presses without pairing. A USB connection lets Opentility check for onboard controls.',
    caption:'The USB picker in Opentility. Select a previously allowed device or open the browser prompt.',
    body:`
      <h2>Pair a wired keyboard</h2>
      <ol>
        <li>Connect the keyboard with a USB data cable. On a wireless model, switch to wired mode. Close other keyboard configurators, including their browser tabs.</li>
        <li>Open <strong>Keyboard check → Connect Keyboard</strong>. Choose a previously allowed keyboard or select <strong>Choose USB device</strong>.</li>
        <li>Pick your keyboard in the browser prompt. The name may be the USB controller’s name. If you can’t identify it, cancel and check the model first.</li>
        <li>Open <strong>Keyboard check</strong> again. Look at the features that responded. Connecting reads the device. Selecting a profile or editing an onboard setting can change it.</li>
      </ol>
      <h2>Why didn’t a device prompt appear?</h2>
      <p>Open the editor directly in a desktop browser tab. If the site can’t ask for HID access, open Chrome’s <strong>Settings → Privacy and security → Site settings → Additional permissions → HID devices</strong>. Allow sites to ask, check for a block on Opentility, then return to the editor and choose the device again.</p>
      <p>If the picker opens but your board is missing, try <strong>Show all HID devices</strong>. Some keyboards only expose a standard typing interface. Those can still work in Key Tester without appearing as an editable USB device.</p>
      <h2>Connected, but settings are greyed out?</h2>
      <p>Typing, analog travel, RGB and onboard key editing use separate checks. A working backlight can be controlled entirely by the keyboard’s Fn shortcuts. Check your device in the <a href="/keyboards">keyboard directory</a> and compare the firmware revision before trying a different tool.</p>
      <p>For a keyboard running VIA firmware, choose <a href="/guides/via-keyboards">Edit VIA</a>. For other devices, use the controls that passed the connection check. A matching layout alone does not confirm onboard support.</p>
      <h2>Test without USB access</h2>
      <p>Choose <strong>Use any keyboard → Key Tester</strong>. Hold W, then press D. Both keys should light up while held. Use <strong>Input Lab</strong> to inspect the overlap between the events the browser received.</p>`
  },
  x68:{
    title:'Set up your Attack Shark X68 HE',
    intro:'Check the controller revision first. On a supported X68 HE or X68 Pro HE, you can tune individual keys and save changes directly to the active keyboard slot.',
    caption:'The X68 HE layout in the Remap editor. This example uses a local preview.',
    body:`
      <h2>Check the device ID</h2>
      <p><a href="/guides/connect-keyboard">Connect by USB</a> and open <strong>Keyboard check</strong>. Compare the reported device ID with the list below. Selecting a model in the sidebar only changes the local preview.</p>
      <dl class="models"><dt>X68 HE</dt><dd>2270, 2472, 2902</dd><dt>X68 Pro HE</dt><dd>2370, 2901</dd></dl>
      <p>These revisions are candidates for the full editor. The keyboard must also return compatible settings. Other X68 variants may expose travel or <a href="/guides/rgb-lighting">RGB lighting</a> separately.</p>
      <h2>Set actuation and Rapid Trigger</h2>
      <ol>
        <li>Open <strong>Quick Settings</strong> and click one key. Start with a single movement key so you can compare it with an unchanged key.</li>
        <li>In <strong>Actuation Point</strong>, set the distance for the first press. A smaller distance makes a light touch more likely to register.</li>
        <li>Open <strong>Rapid Trigger</strong>. With split sensitivity, adjust how far the key must move up to release and down to activate again. If small finger movements cause extra presses, increase the corresponding distance.</li>
        <li>Check repeated presses in <strong>Key Tester</strong>. Wait for <strong>Saved live</strong> before disconnecting. With the editor focused, <kbd>Ctrl</kbd> + <kbd>Z</kbd> undoes the last change.</li>
      </ol>
      <h2>Copy settings to the other movement keys</h2>
      <p>In Quick Settings, hold a key until the gear appears. Drag it to another key. This copies actuation, release, Rapid Trigger sensitivity and dead zones. Remaps and macros stay on their original keys.</p>
      <h2>Check opposing inputs</h2>
      <p>Open <strong>Snappy Tappy</strong> and pair two opposing keys, such as A and D. Add another pair for W and S to use both together. Each key can belong to one pair. With last-input priority, each pair independently sends the last key pressed. Check the rules for your game or event before using input priority.</p>
      <p>If saving is interrupted, reconnect and read the slot before making another edit. You can review backups in <strong>Settings</strong>.</p>`
  },
  via:{
    title:'Remap a VIA keyboard by layer',
    intro:'Start with a copy of the original keymap. Then change one key on one layer and verify the result before continuing.',
    caption:'The VIA editor with the base layer selected. This example uses a simulated ANGLE65.',
    body:`
      <h2>Find the matching keyboard definition</h2>
      <p>Check that your firmware enables VIA. A custom keyboard can run QMK without VIA enabled. Close other configurators and use a wired USB connection.</p>
      <ol>
        <li>In <strong>Keyboard check</strong>, select <strong>Edit VIA → Find VIA keyboard</strong>. Choose the keyboard in the browser prompt.</li>
        <li>If there’s no automatic match, search the built-in layouts or choose the manufacturer’s VIA definition JSON for the exact PCB revision. Click <strong>Read VIA keyboard</strong>.</li>
        <li>Compare the diagram and existing assignments with the physical board. If the layout differs, disconnect and check the revision before editing.</li>
      </ol>
      <h2>Change a key without losing your layout</h2>
      <p>Select <strong>Original keymap</strong> to download the numeric assignments for every layer. Keep this file as a reference for manual recovery. A saved keymap and a physical keyboard definition serve different purposes.</p>
      <p>Choose a layer, click the physical key, then pick a replacement. For example, select an unused key on your base layer and assign Home. The editor writes the change immediately. Wait for verification before testing it.</p>
      <p>Use <strong>Undo</strong> to reverse the last edit or <strong>Restore key</strong> to return a key to its value at connection time. Session history ends when you disconnect.</p>
      <h2>Why are some keys protected?</h2>
      <p>Layer switches, macros and special firmware actions stay protected. You can still use the software Remap preview. A compatible VIA lighting menu may also expose <a href="/guides/rgb-lighting">brightness, colour and speed</a>.</p>`
  },
  rgb:{
    title:'Change your keyboard’s RGB lighting',
    intro:'First check whether your keyboard offers onboard effects, temporary lighting or a local preview. That determines which colours you can change and what survives a disconnect.',
    caption:null,
    body:`
      <h2>Choose a colour for an effect</h2>
      <p><a href="/guides/connect-keyboard">Connect the keyboard</a> and check which lighting controls responded. Open <strong>RGB Settings</strong>, or the lighting section in <a href="/guides/via-keyboards">Edit VIA</a>. Available effects depend on the firmware.</p>
      <p>Choose an effect with a colour control, then select a swatch or use the colour picker. In the preset editor, selecting a colour leaves Rainbow mode. Neon has a fixed spectrum, so picking a colour changes that preset to Breathing. If the keyboard is dark, check brightness and whether lighting is switched off.</p>
      <h2>Paint individual keys</h2>
      <p>If <strong>Per-key colour</strong> is available, select a zone and apply a gradient. For a still version of an animation, use <strong>Freeze frame</strong> and edit the individual colours. On a device with only main backlight controls, per-key painting may be unavailable.</p>
      <h2>What stays after disconnecting?</h2>
      <ul>
        <li><strong>Onboard settings.</strong> Supported controllers can save effects to the keyboard. Wait for confirmation before unplugging.</li>
        <li><strong>Temporary sessions.</strong> Some lighting interfaces apply colours only while connected. Choose <strong>Restore device lighting</strong> or disconnect to return to the keyboard’s own effects.</li>
        <li><strong>VIA controls.</strong> The editor checks the definition and firmware replies. Some boards offer brightness or colour controls while effect numbers remain read-only.</li>
        <li><strong>Local preview.</strong> A preview changes the diagram in Opentility. It does not send colours to the keyboard.</li>
      </ul>
      <p>If RGB Settings is disabled, the board may use a manufacturer-specific protocol or Fn shortcuts. The <a href="/keyboards">compatibility directory</a> shows what Opentility can check.</p>`
  }
} as const;
export function guide(request:Request,key:Guide){
  const {title,intro,caption,body}=articles[key];
  return renderGuide(request,key,title,intro,caption,body);
}
