# Opentility 7.2.1

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-7.2.1-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-7.2.1-Repo.zip)

## R68 HE options and polling

Polling rate is available in both Quick Settings and Performance. A verified rate remains editable even when optional filtering or switch settings cannot be read. 8000 Hz means 8 kHz, and changes use the existing live-save verification.

The options reader recognizes the manufacturer's inherited 125% stabilization value without replacing it. Normal choices remain Off–100%; only a previously verified 125% setting can be preserved or restored. The R68's all-off options response receives an additional read-only check to distinguish a filled response from an echoed request. Unverified replies remain disabled.

Includes the full R68 HE support from 7.2.0 below: actuation, Rapid Trigger, multiple Snappy Tappy pairs, macros, advanced keys, profiles, main/per-key RGB and separate side lighting, using the resolution reported by firmware. V502 is included in simulated protocol coverage. Install over the current app to keep settings and accounts.

---

# Opentility 7.2.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-7.2.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-7.2.0-Repo.zip)

## R68 HE onboard editing

The R68 HE now uses the full shared RY5088 settings adapter, with its own verified modifier layout and switch types. Both `3151:5029` and `3151:502D` variants with internal device ID 3650 are recognized. This replaces the earlier RGB-and-travel-only connection.

After a successful settings read, available controls include actuation, separate Rapid Trigger press/release sensitivity, dead zones, multiple Snappy Tappy pairs, key/Fn remapping, macros, DKS, Mod Tap, toggle keys, per-key colour, onboard profiles, polling rates up to 8000 Hz, keyboard options and switch types. Optional controls appear only when their data can be read and verified. R68 Fn functions are preserved instead of replacing them with X68 defaults.

Side lighting has separate effect, brightness, speed, colour and rainbow controls. It saves through the same serialized live-save and verification path without changing the main backlight.

Travel values use the keyboard's reported resolution: 0.01, 0.005 or 0.001 mm. The editor preserves finer values through profiles, copying and live writes. It does not infer sensor accuracy from the product name. At 0.001 mm resolution, the one-byte top-dead-zone field is limited to 0.255 mm to prevent overflow. Polling and filtering controls are actual firmware settings; this release does not claim measured latency improvements.

Install over the current Windows app to keep settings and accounts. Protocol fixtures and build checks cover the implementation. Physical R68 HE writes, power-cycle persistence and Windows installation still need hands-on confirmation.

---

# Opentility 7.1.2

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-7.1.2-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-7.1.2-Repo.zip)

## R68 HE connection fix

R68 HE keyboards reporting device ID 3650 on USB `3151:5029` can now connect. The existing `3151:502D` variant remains supported. Previously, the alternate USB ID was rejected before the keyboard check could run.

The web and Windows apps check identity, firmware, interface and readable settings before enabling key travel and the onboard RGB effect editor. Other R68 settings, including actuation, remapping, macros and Rapid Trigger, remain unavailable in this adapter. A USB identity change ends the session; selecting a model does not bypass the checks.

Connection errors now include the model, firmware and actual USB IDs to make unsupported revisions easier to diagnose. Install over the current Windows app to keep settings and accounts. Simulated protocol tests cover both variants, RGB verification and identity changes; physical R68 HE testing is still needed.

---

# Opentility 7.1.1

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-7.1.1-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-7.1.1-Repo.zip)

## Faster support requests

Support now returns its saved receipt without waiting for the email provider. The request is stored in the manager inbox before forwarding runs in the background, so a slow provider no longer delays the submission confirmation.

The receipt distinguishes a saved request, provider acceptance and unavailable or unconfirmed forwarding. Provider acceptance does not confirm delivery to the destination inbox. A saved request remains available to the manager even if email forwarding cannot be confirmed.

Install over the current Windows app to retain settings and accounts. Keyboard and mouse features are unchanged. Gamepad and software shortcuts remain Windows-app features.

---

# Opentility 7.1.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-7.1.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-7.1.0-Repo.zip)

## AULA WIN keyboards

WIN60 HE and WIN68 HE now have dedicated controls in both the web and Windows apps. Standard and Pro/Max controllers use separate drivers. Connect the keyboard to check its identity, protocol and readable settings before editing.

| AULA WIN controller | Controls after a successful check |
| --- | --- |
| WIN60 / WIN68 Standard | Per-key actuation, Rapid Trigger, firmware RGB effects, colour, brightness and speed. |
| WIN60 / WIN68 Pro and Max; WIN68 Ultra with the supported KB2 controller | Per-key actuation, Rapid Trigger, top and bottom dead zones, base/Fn standard-key remapping, and RGB effects, colour, brightness and speed. |

Edits save live and are read back. KB2 also acknowledges its memory-save command. On KB2 1.0.7/1.0.8, custom colour is available in Static mode; animated colours follow the firmware. AULA polling changes, macros, Snap Tap, firmware flashing and calibration are not included; unsupported controls stay disabled. Physical keyboard writes and power-cycle persistence have not been tested here.

The model picker includes WIN60 HE and WIN68 HE Standard, Pro and Max editions, plus WIN68 HE Ultra. Standard, Pro and Max have model-specific 2D tester layouts. The Ultra offline tester is approximate until its physical map is verified; a connected device's verified map takes precedence. Picking a model alone does not enable USB writes.

The Standard adapter requires USB `2e3c:c365` and a recognized WIN60/WIN68 controller identity. The Pro/Max/Ultra adapter requires a supported `1ca2:1901–190b` interface, a recognized model, a valid 61/68-key matrix and KB2 protocol 1.0.7–1.0.9. Other controllers sold under the same model name, including Sayo-based editions, are not enabled by this adapter. See [AULA WIN support and limits](docs/aula-win.md).

## Existing setup

Install over the existing Windows app to keep local settings, profiles and accounts. Gamepad and software shortcuts remain Windows-app features. Mouse support, DPI stages, RGB studio, profile history, Windows game profiles, overlay and tray tools remain available. The Windows app and installer remain unsigned.

---

# Opentility 7.0.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-7.0.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-7.0.0-Repo.zip)

## Game profiles — Windows

Match an exact foreground executable to a saved mouse profile. Review and enable the settings to apply: DPI, polling rate, a static colour and optional mouse-button bindings. Hardware options require a supported connected mouse. Switching away restores the previous profile and captured device settings when the original connection is still available. Errors pause automation; changed bindings require another review. Enable game profiles again after restarting.

The detector reads the active executable name locally. It does not save input history, full process paths or a process list, or send them to a server.

## Input overlay — Windows

Show a click-through display of movement keys, modifiers, Space and five mouse buttons. Choose size, opacity and one of four screen corners. The overlay starts off. Capture the desktop or overlay window in your recorder; exclusive-fullscreen games may hide ordinary topmost windows.

## Tray and quick panel — Windows

Open the app, switch mouse profiles, choose a supported DPI stage, toggle the overlay, pause output or exit from the tray. Keep the app open or minimized. **F12** stops software output and game-profile automation. These tools are not included in the web app.

## DPI stages

Save two to eight DPI stages per mouse profile and select or cycle between them. A connected mouse must advertise the requested DPI range, step or choices before a stage can be applied. Without a supported connection, stages remain local profile values; they do not program a hardware DPI button or onboard stage memory.

## Mouse Lab

Inspect fast re-presses, unmatched releases, held-state clears, scroll reversals, hold durations and inter-click timing. Set a fast re-press threshold from 20 to 500 ms and inspect recent observations. These are browser-delivered events, not a switch-fault diagnosis or a USB polling-rate measurement.

## RGB studio

Choose reported lighting zones, solid colours, brightness and saved palettes. Breathe and Colour cycle add speed controls on temporary interfaces that can restore lighting: verified Logitech HID++ `0x8070` zones and standard mouse LampArray. Effects require an explicit start and stop when the page hides, the connection changes or a write fails. Stop and restore returns the captured lighting state when possible; shutdown or unplug can interrupt cleanup.

Optional keyboard sync uses a connected keyboard LampArray for animated effects or Wooting's temporary RGB interface for solid colour. Unsupported interfaces remain disabled. Razer keeps static colour and brightness only; its commands may persist and colour has no readback. Generic onboard lighting is not repeatedly written for animation. Palettes stay local and never start output just by loading.

## Profile history

Open **Settings → Profile history → Browse history** to compare saved keyboard and mouse versions. Local history retains up to 80 recent versions within a 1.5 MB limit. **Restore copy** creates a new, unselected profile without changing the active profile or connected hardware. This is local profile recovery, not a device rollback or an account backup.

## Updating and validation

Install over the existing Windows app to retain settings, profiles and account storage. Gamepad and software shortcuts remain Windows-app features. Hardware support still depends on the exact interface and verified capabilities, not the selected brand. The app and installer remain unsigned. Automated protocol, browser and native simulations do not replace physical-device or Windows overlay, tray and game testing.

---

# Opentility 6.9.1

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-6.9.1-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-6.9.1-Repo.zip)

## Flat mouse input overlay

The Mouse tester and Customize view use a clean 2D diagram with outlined buttons. Left, right, middle and side-button presses highlight the matching area; scrolling shows an up or down cue at the wheel. Symmetric, ergonomic and compact profile shapes remain available, with your chosen accent colour.

In Customize, select a diagram button with the mouse or keyboard to edit its label. Press and wheel feedback respects Motion off and reduced-motion preferences. The diagram stays inside the app; it is not a floating game or recording overlay.

Existing DPI, polling, RGB and LIGHTSPEED support is unchanged. Gamepad and software shortcuts remain Windows-app features. Updating retains local settings, profiles and accounts.

---

# Opentility 6.9.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-6.9.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-6.9.0-Repo.zip)

## Mouse connection and settings

Supported Logitech LIGHTSPEED receivers can route configuration to an awake, verified paired mouse. Connect the receiver, then choose a mouse if more than one eligible device is found. The app checks the paired device identity and available HID++ features before enabling DPI, polling or RGB controls. A receiver name alone never enables settings, and the app does not pair devices, update firmware or program receiver memory.

Eligible receiver IDs are Logitech `046d:c539`, `c53a`, `c53d`, `c53f`, `c541`, `c545`, `c547` and `c54d`. Sleeping or replaced mice end the session; wake the mouse and reconnect. Bluetooth, Unifying, Bolt and Nano receivers remain unsupported.

Settings continue to follow the connected mouse's capabilities. DPI and polling edits use readback; static Logitech RGB requires a compatible lighting feature, with prior lighting restored when disconnecting in the app. Razer and standard LampArray support retain their existing protocol limits. See [mouse hardware protocols](MOUSE-PROTOCOLS.md) for exact eligible interfaces and validation limits.

Battery status is read only. A supported device can show an exact percentage, including 0%, or a coarse level and charging status when that is all the firmware reports. Newer extended-DPI, high-rate-polling and alternate-lighting protocols remain unavailable unless separately supported.

## Smaller windows and smoother navigation

Support fields and buttons wrap in narrow windows, and its header icon stays inside the panel. Mouse controls adapt to available content width. Dialogs fit the viewport, and Mouse subtabs transition smoothly. Motion off and reduced-motion preferences are respected.

## Existing setup preserved

Gamepad and software shortcuts remain Windows-app features. Browser hardware editing, input tests, saved profiles, accounts and support stay available. Installer upgrades keep local settings and account storage. The app and installer remain unsigned; automated protocol checks do not replace physical receiver, mouse or Windows testing.

---

# Opentility 6.8.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-6.8.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-6.8.0-Repo.zip)

## Focused web editor

Gamepad and software-shortcut controls are now available only in the Windows app. The website keeps keyboard and mouse input testing, profiles, layout editing and verified onboard settings. Existing controller maps and software bindings remain in backups for transfer to the Windows app; imports never enable output automatically.

## Mouse device settings

Actual DPI, polling-rate and RGB controls are separated from the sensitivity calculator. Connect a supported mouse to check which settings it exposes. Hardware writes use the connected protocol and reported limits; selecting a brand or editing a calculator value does not program a mouse.

Selected wired Logitech HID++ mice expose DPI and polling settings after capability checks. Mice that also verify HID++ `0x8070` lighting zones now expose static RGB with readback. Brightness scales the RGB values. App disconnect restores the prior effects and control mode; a failed restore is reported. Five wired Razer revisions—DeathAdder Elite, Lancehead Tournament Edition, Basilisk, DeathAdder V2 and DeathAdder V2 Mini—add model-bounded DPI, 125/500/1000 Hz polling and static RGB/brightness. Exact USB IDs and an accessible vendor configuration interface are required; protected browser interfaces remain unavailable.

DPI and polling changes are read back. Razer brightness is read back, while RGB colour receives a protocol acknowledgement without a colour readback. Razer changes may persist on the device. Standard USB mouse LampArray lighting remains host-controlled for the active connection. Selecting or importing profiles never applies hardware changes. See [Razer interface limits](MOUSE-RAZER.md); support for every model or hardware revision is not claimed.

## Windows features remain

The Windows app keeps Xbox 360/PS4 gamepad output, reviewed keyboard shortcuts and middle/side-button mouse actions. F12 stops software output. Installer upgrades retain local settings and account storage.

The app and installer are unsigned. Automated protocol and Windows API tests do not replace physical mouse, driver and game testing.

---

# Opentility 6.7.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-6.7.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Complete source](https://opentility.kamiliscool.com/downloads/Opentility-6.7.0-Repo.zip)

## Mouse workspace

Open **Mouse** in the app rail. Test left, right, middle and side buttons, scrolling and movement. The live diagram highlights presses, and the tester shows click counts and browser event frequency. Browser event frequency is not a measurement of the mouse's USB polling rate.

Create profiles for mainstream, budget or custom mice. Customize the name, model, shape, accent and button labels; calculate effective sensitivity from the DPI and game sensitivity you enter. Save multiple profiles, export or import one, or include them in workspace exports and encrypted backups. Selecting a brand or importing a profile never writes to hardware or starts software output.

## Windows mouse buttons

The Windows app can replace middle and side-button presses with reviewed keyboard shortcuts or media controls across connected mice. Start mappings explicitly, keep the app running and press **F12** to stop. Changing profiles or mappings stops output. Left and right clicks remain available. These are Windows software mappings, not onboard mouse programming.

## Checked hardware settings

Selected wired Logitech HID++ mouse interfaces can expose active DPI and polling settings after protocol and feature checks. Each write is read back before success is shown. This does not claim to program onboard profile flash; receivers and unrecognized interfaces remain unsupported.

Mice exposing the standard USB LampArray protocol can use static RGB colour and brightness while connected. Connection only inspects capabilities. Disconnect restores autonomous lighting. This protocol does not provide RGB readback, so the app reports a command being sent rather than claiming it verified the colour.

The brand list organizes profiles; it is not a promise of proprietary DPI, RGB or firmware support. Controls stay disabled when the connected device cannot verify the required capability. Extra manufacturer-only buttons may not appear as standard mouse buttons.

## Existing features

Keyboard editing, multiple Snappy Tappy pairs, support, manager tools, PS4/Xbox output and the saved Auratility name option remain available. Installer upgrades preserve local settings. This build uses automated protocol and Windows API simulations; physical mouse writes and Windows runtime behavior still require hardware validation. The Windows app and installer are unsigned.

---

# Opentility 6.6.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-6.6.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Source repository ZIP](https://opentility.kamiliscool.com/downloads/Opentility-6.6.0-Repo.zip)

## Support and Community management

The new **Support** tab accepts private requests without sign-in. A reply email and basic app/device details are optional. Requests are saved in the manager inbox before notification. The receipt distinguishes email-provider acceptance from unavailable or unconfirmed email delivery; a saved request remains available to the manager.

The designated account can open **Account → Manager** to remove or restore shared presets, dismiss reports, ban or unban Community authors, and read, close or reopen support requests. Changes require a reason. These actions preserve private backups and local profiles. A public name alone never grants manager access.

## PS4 controller output

**Gamepad → Controller output** now offers Xbox 360 and PS4 (DualShock 4). PS4 sends native buttons, sticks and triggers through the existing driver, with matching PlayStation binding labels. Controller choice is saved with presets and encrypted backups.

Web PS4 output requires the 6.6 Windows helper. Older helpers still support Xbox; PS4 is refused rather than silently changed to Xbox. PS5/DualSense remains disabled because the bundled driver has no DualSense target. Touchpad, gyro, adaptive triggers and feedback are not implemented. The licensed Xbox-shaped 3D preview is unchanged.

## Reviewed Advanced Keys setups

**Advanced Keys → Quick setups** adds tap-Esc/hold-Ctrl, staged walk/sprint, Toggle Shift and two movement pairs. Review the keys and destination before applying. Existing advanced actions, macros and remaps are protected. Each setup follows capability checks, the normal live-save path and one-step undo; local previews stay local.

## Appearance and release history

Choose **Settings → Appearance → App name** to display Opentility or Auratility while retaining the same installation, account and settings. **Settings → Changelog** searches recent release notes and filters stable or pre-release versions, with included notes available offline.

The Windows installer, restart-after-update behavior and retained settings continue from 6.5.0. Automated controller, account, moderation, support and preset checks use simulated components. Windows driver execution, physical keyboard writes and actual email receipt still require separate validation. The app and installer remain unsigned.

---

# Opentility 6.5.0

[Windows installer](https://opentility.kamiliscool.com/downloads/Opentility-6.5.0-Setup.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Source repository ZIP](https://opentility.kamiliscool.com/downloads/Opentility-6.5.0-Repo.zip)

## Install once

Windows now has a Setup EXE. It installs Opentility for your Windows account, adds a Start menu shortcut, offers a desktop shortcut and registers an uninstaller. Run Setup again to upgrade the same installation. It asks you to close a running copy before replacing files and keeps your browser profiles and preferences.

The portable **Opentility.exe** remains in GitHub Releases for existing automatic updaters. The virtual-controller driver stays optional and only installs when you request it in Gamepad Setup.

## Restart after updates

When version 6.5.0 handles a future in-app update, it restarts after verification and reloads the existing window when the new version is ready. Preferences and local profiles remain. Controller and software-action output stops during the restart. If restarting fails, use **Restart now** or close and reopen the app.

The first upgrade from 6.4.1 still uses the older updater: close and reopen Opentility after it finishes.

## Macro recovery

The read-format option is now named **Compatibility**. X68 HE V504 starts with Compatibility, and a successful manual choice is remembered for the detected keyboard and firmware revision. Other models keep their existing defaults.

If a macro save fails, choose **Sync paused** to open the recovery dialog. It identifies the affected slot and keeps its local draft. It offers **Try Compatibility** when Standard is selected, or **Read keyboard** when Compatibility is already active. Reload the keyboard, inspect the slot and choose **Restore draft** to retry. Readback diagnostics exclude the recorded key sequence.

## Stay signed in

Sign in once in the updated app to stay signed in for 30 days across reloads and restarts. Web and Windows remember accounts separately. The saved vault is encrypted; your password is not stored. **Account → Sign out** removes the remembered sign-in. Temporary connection failures keep it available for retry, while expiry or account revocation requires signing in again.

Automated checks use simulated USB reports and native controller components. Physical keyboard writes, Windows execution and installer behavior still require hardware validation. Opentility and its Setup executable are unsigned.

---

# Opentility 6.4.1

[Download for Windows](https://opentility.kamiliscool.com/downloads/Opentility-6.4.1.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Source repository ZIP](https://opentility.kamiliscool.com/downloads/Opentility-6.4.1-Repo.zip)

## Update checks

The Windows app now checks the fixed GitHub repository ID. Failed checks explain whether the release is missing, the request was blocked or rate-limited, or the connection timed out. **Check now** retries; **Download manually** opens the releases page. Download checks still verify the release location, SHA-256 and executable version.

If an older installation says it cannot reach the latest release, download this EXE once and replace the old copy. Some earlier builds still check the former repository address.

## Macro recovery

Input errors now stay in the macro editor so you can correct the sequence. Valid edits keep a local draft before live saving. If a USB save fails or reconnecting reloads the onboard settings, choose **Restore draft** to retry the sequence.

For X68 HE V504, **Macros → Read format → X68 compatibility** offers a read-only recovery path when a macro cannot be verified. It reloads all eight slots together; inspect the loaded sequence and choose **Restore draft** if needed before assigning it. The choice lasts for the current connection, so select it again after reconnecting if your keyboard needs it. Changing the format keeps local profiles and macro drafts but discards pending onboard edits.

Macro uploads finalize on the last populated data page, matching the manufacturer sender. Temporary macro read failures are retried without repeating the write. A mismatched result still pauses saving instead of reporting success. This release does not claim to identify every V504 firmware variant automatically.

## RGB controls

Choosing a custom colour in the lighting-only editor now leaves Neon for Breathing, or Off for Static, and restores visible brightness. The full editor clears directions that the selected effect does not support. On compatible full-editor keyboards, lighting reads must match before edits are enabled; unsupported colour flags are rejected.

Automated checks use simulated USB reports and native controller components. Physical keyboard writes, Windows execution and driver installation have not been verified on hardware for this release.

---

# Opentility 6.4.0

[Download for Windows](https://opentility.kamiliscool.com/downloads/Opentility-6.4.0.exe) · [Open the web app](https://opentility.kamiliscool.com/) · [Source repository ZIP](https://opentility.kamiliscool.com/downloads/Opentility-6.4.0-Repo.zip)

## Multiple Snap Tap pairs

Use A + D and W + S together, or add your own disjoint pairs. **Snappy Tappy → Add pair** adds another pair without replacing the existing ones. **Active pairs** shows each pair's predicted output. Edit or remove one pair while keeping the others. Each key can belong to one pair.

The web and Windows editors use the same behavior. Onboard changes save automatically on verified compatible keyboards. The focused-window preview does not remap keys system-wide.

## Web gamepad output on Windows

Set digital controller bindings in the web app, choose **Open Windows helper** and approve **Allow this session** in the local Windows app. **Start output** then enables the virtual controller. Keep both windows open; **F12** or **Stop** ends output. The bundled driver installer runs only when requested in Setup.

This needs the 6.4.0 Windows app on the same computer. Browser-only use remains a preview; analog game output uses the Windows app directly. [Setup instructions](WEB-GAMEPAD.md)

## A neutral starting point

New installations open the universal **Key Tester**. The keyboard catalog uses **All brands**, **My boards** and **Budget keyboards**. General pages and screenshots no longer promote one manufacturer. Existing device-specific guides and supported hardware controls remain available after their compatibility checks.

Automated checks use simulated keyboard reports and controller components. Physical keyboard writes, Windows execution and driver installation still need hardware testing.

---

# Opentility 6.3.0

[Open the web app](https://opentility.kamiliscool.com/) or check **Settings → App updates** on Windows.

## Sign in directly in Opentility

- Choose **Sign in → Create account** on the web or Windows. Use the same private username and password on either device. No email, third-party sign-up or device code is required.
- Pick a separate public Community name, or use the suggestion. Guests can still edit keyboards and share presets.
- **Back up now** encrypts your settings on your device before upload. Use **Restore** on another device to merge profiles. Changes stay local between backups.
- **Change password** requires your current password and keeps your backup. Other sessions need to sign in again on their next request. Closing your tab or app window ends your session.

**Keep your login in a password manager.** There is no password recovery.

## Coming from 6.2

If you’re still signed in on the web, choose **Upgrade existing account** in that browser to keep your Community name and posts. This revokes old Windows links. An earlier backup stays in its original format until you save it again. [Read the upgrade steps](win/UPGRADING.md#accounts-in-63) before replacing it.

[Account setup, privacy and deletion](ACCOUNTS.md)
