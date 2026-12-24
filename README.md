# Opentility

Test your keyboard and mouse, save custom profiles and edit supported device settings in desktop Chrome, Edge or the Windows x64 app. Gamepad output and software shortcuts are available only in the Windows app.

[Open Opentility](https://opentility.kamiliscool.com/) · [Download for Windows](https://opentility.kamiliscool.com/downloads/Opentility-7.2.0-Setup.exe) · [Setup and recovery](START-HERE.txt) · [Version 7.2.0](RELEASE-NOTES.md)

On Windows, run the installer and open **Opentility** from Start. Setup installs for your Windows account, adds an uninstaller and offers a desktop shortcut. Your local profiles stay in the same browser storage. The portable EXE remains available in [GitHub Releases](https://github.com/foiledgd/Opentility/releases/latest).

![Opentility Key Tester with live key activity on a full-size keyboard layout](docs/screenshots/digital.png)

## New in 7.2.0: R68 HE onboard editing

Configure the R68 HE's actuation, Rapid Trigger, remaps, macros, advanced keys, polling and lighting after its settings check. Side LEDs have separate controls. Sensor resolution follows the keyboard's reported 0.01, 0.005 or 0.001 mm step. Both known USB variants are supported. [R68 support and limits](docs/r68-he.md).

## AULA WIN keyboards

WIN60 HE and WIN68 HE now have dedicated controls in both the web and Windows apps. Standard and Pro/Max controllers use separate drivers. Connect the keyboard to check its identity, protocol and readable settings before editing.

| AULA WIN controller | Controls after a successful check |
| --- | --- |
| WIN60 / WIN68 Standard | Per-key actuation, Rapid Trigger, firmware RGB effects, colour, brightness and speed. |
| WIN60 / WIN68 Pro and Max; WIN68 Ultra with the supported KB2 controller | Per-key actuation, Rapid Trigger, top and bottom dead zones, base/Fn standard-key remapping, and RGB effects, colour, brightness and speed. |

Edits save live and are read back. KB2 also acknowledges its memory-save command. On KB2 1.0.7/1.0.8, custom colour is available in Static mode; animated colours follow the firmware. AULA polling changes, macros, Snap Tap, firmware flashing and calibration are not included; unsupported controls stay disabled. Physical keyboard writes and power-cycle persistence have not been tested here.

The picker includes Standard, Pro and Max editions plus WIN68 HE Ultra. Standard, Pro and Max use their own 2D key layouts; the Ultra offline tester remains approximate. Selecting a model changes the local tester; it does not grant hardware access. See [AULA WIN support and limits](docs/aula-win.md).

## Mouse and Windows tools

| Feature | Where it works |
| --- | --- |
| Game profiles | Windows: reviewed mouse settings follow an exact foreground executable. Re-enable after restart. |
| Input overlay | Windows: optional click-through movement-key and mouse-button display, with size, opacity and corner controls. |
| Tray and quick panel | Windows: select profiles or supported DPI stages, show the app, toggle the overlay, pause or exit. F12 stops software output. |
| DPI stages | Web and Windows: two to eight local stages per profile; device application requires a verified DPI capability. |
| Mouse Lab | Web and Windows: recent input timing, fast re-press and scroll observations; not a switch-fault or USB polling test. |
| RGB studio | Web and Windows: reported zones, colours, brightness and palettes. Temporary supported interfaces add Breathe, Colour cycle and optional keyboard sync. |
| Profile history | Web and Windows: compare bounded local versions and restore an unselected copy without programming hardware. |

Animated mouse lighting requires restorable Logitech HID++ `0x8070` or LampArray control. Keyboard animation sync requires keyboard LampArray; Wooting supports solid-colour sync. Razer lighting remains static because its commands may persist and colour cannot be read back. Effects require an explicit start. Unsupported controls stay disabled.

## Mouse workspace

Open **Mouse** in the left rail. Test ordinary mouse buttons, scrolling and movement without USB pairing. The flat 2D diagram highlights button presses and wheel direction, with symmetric, ergonomic and compact profile shapes. Create named profiles with a brand, model, button labels, shape and accent colour. Open **Customize → Device settings** for actual DPI, polling-rate and RGB controls after connecting a supported mouse. The separate sensitivity calculator uses your entered DPI; its result does not change the mouse. Profile selection never grants hardware access.

| Mouse feature | Availability |
| --- | --- |
| Button, wheel and movement tester | Any mouse whose events reach the app. Extra proprietary buttons may not appear as standard buttons. |
| Local profiles and sensitivity calculator | Any brand, including custom and unlisted mice. Profiles can be exported, imported and included in encrypted backups. |
| Middle and side-button remapping | Windows app, after reviewing and starting software mappings. Applies across connected mice; F12 stops output. |
| DPI and polling settings | Selected wired Logitech HID++ mice, verified paired mice through supported LIGHTSPEED receivers, and five exact wired Razer revisions, after protocol and capability checks. Changes are read back. Logitech active settings do not promise onboard flash persistence; Razer settings may persist. |
| RGB colour and brightness | Logitech mice exposing verified HID++ `0x8070` zones, standard USB LampArray interfaces and the five Razer revisions below. Logitech static RGB is read back; brightness scales RGB values. Razer brightness is read back, while colour has a protocol acknowledgement. LampArray lighting is host-controlled while connected. |

For a supported LIGHTSPEED receiver, wake the mouse and connect the receiver. If several verified mice are available, choose the one to configure. Pairing identity and protocol features are checked before controls become available; the app never pairs devices or edits receiver memory. See [eligible interfaces and limits](MOUSE-PROTOCOLS.md).

Eligible Logitech receiver product IDs are `c539`, `c53a`, `c53d`, `c53f`, `c541`, `c545`, `c547` and `c54d` under vendor `046d`. Only awake, verified HID++ 2.0 mice are configured. Sleep or a changed pairing ends the session; wake and reconnect. Bluetooth, Unifying, Bolt and Nano are excluded. Read-only battery status uses an exact percentage only when supported; otherwise it shows the reported coarse level.

Logitech lighting uses temporary app control. Disconnecting in the app restores the original zone effects and control mode; a failed restore is reported. These checks use simulated protocol fixtures and still require physical hardware testing.

Razer candidates are DeathAdder Elite (`1532:005c`), Lancehead Tournament Edition (`0060`), Basilisk (`0064`), DeathAdder V2 (`0084`) and DeathAdder V2 Mini (`008c`). They require an accessible vendor configuration interface; browser-protected mouse/keyboard collections stay unavailable. Polling choices are 125, 500 and 1000 Hz, with model-specific DPI limits. See [Razer protocol limits](MOUSE-RAZER.md).

The brand list is for organizing profiles. A mouse having RGB, a high polling rate or manufacturer software does not by itself make those settings accessible to Opentility. Unsupported hardware controls stay unavailable. The tester reports browser event frequency, **not measured USB polling rate**. Physical device testing is still required for each hardware revision.

## Connect your keyboard

1. Plug in the keyboard using a USB data cable. Select wired mode and close other keyboard or lighting apps.
2. Open **Keyboard check → Connect Keyboard**. Select a previously allowed keyboard or click **Choose USB device**. If the browser hides your keyboard, try **Show all HID devices** and select only your keyboard.
3. Wait for the check. Pairing reads settings. Opentility enables controls that the connected device can verify and greys out unavailable ones. For Wooting analog input, press a key when prompted.
4. Open **RGB Settings** for supported lighting. A matching VIA keyboard opens its own editor with a layer selector and a lighting check. Onboard edits save automatically. Wait for confirmation before unplugging.

**No USB connection?** Choose **Use any keyboard** for digital key testing and Input Lab. Software remaps are available in the Windows app. A keyboard can have RGB controlled by Fn shortcuts or manufacturer software even if the browser cannot access it.

## Optional accounts

On the web or Windows, choose **Sign in → Create account**. Use a private username and password to sign in directly in Opentility. Your sign-in is remembered for 30 days in each browser or Windows app profile; **Account → Sign out** removes it. Your public Community name appears on posts. You can still edit your keyboard and share presets as a guest.

**Save your login in a password manager.** There is no password recovery. If you used an account in 6.2, choose **Upgrade existing account** in the browser where you’re still signed in to keep your Community name and posts.

**Account → Back up now** encrypts and saves one copy of your profiles, remaps, macros, gamepad maps and preferences. To move them, sign in on the other device and choose **Restore**. Changes stay local between backups. [Account setup, upgrades and privacy](ACCOUNTS.md)

![Opentility sign-in](docs/screenshots/sign-in.png)

![Opentility account and private backup controls](docs/screenshots/account.png)

## Support and Community

Open **Support** to report a problem or suggest a feature without signing in. A reply address and basic app/device details are optional. Requests go to a private support inbox; the receipt shows whether email forwarding was accepted, unavailable or failed.

The designated manager uses **Account → Manager** to remove or restore shared presets, dismiss reports, ban or unban Community authors, and read or close support requests. These actions do not erase anyone’s private backup or local keyboard profiles.

## Moving from the old web address

In the same browser profile, open the [previous web app](https://attackting.kamiliscool.com/?legacy=1) and choose **Settings → Transfer settings → Export all**. On [opentility.kamiliscool.com](https://opentility.kamiliscool.com/), use **Settings → Transfer settings → Import**. The new site needs its own USB permission. Keep the old site data to manage posts made with your original guest identity.

The Windows app keeps its own local settings. See [upgrading on Windows](win/UPGRADING.md) for the one-time move from Attackting 5.x.

## What can I edit?

| Interface | Available after a successful check |
| --- | --- |
| Any keyboard | Digital key testing, Input Lab and editable layouts without USB pairing. Local software binding previews are available in the Windows app. |
| [AULA WIN keyboard](docs/aula-win.md) | Dedicated controls after model and protocol checks. Standard and Pro/Max controllers are handled separately; unsupported controls remain disabled. |
| [VIA keyboard](VIA-HID.md) | Read layers, download the original keymap, change a standard assignment, undo or restore a key. [Lighting](VIA-LIGHTS.md) depends on the firmware and matching definition. |
| [USB LampArray](LAMP-ARRAY.md) | Select programmable RGB lamps and apply solid colours or gradients. **Restore device lighting** or disconnect to resume the keyboard’s own effects. |
| [Wooting](WOOTING.md) | Read-only analog depth on 11 families. Selected HE models expose separate [session lighting](WOOTING-RGB.md). |
| [Attack Shark](ATTACK-RGB.md) | Main backlight checks on 50 revisions. Six X68 HE, X68 Pro HE and R68 HE revisions can also edit actuation, Rapid Trigger, Snappy Tappy, keymaps and per-key colours. Travel is checked separately. |
| Windows app only | Virtual Xbox 360 or PS4 (DualShock 4) output after explicit activation, plus reviewed system-wide keyboard and mouse shortcuts. Gamepad and software shortcut controls are absent from the web app. |

The [VIA compatibility list](VIA-Compatibility.csv) includes 1,770 [USB definitions](VIA-DEFINITIONS.md). Of those, 896 describe standard RGB controls. These counts identify candidates for a device check. Firmware and USB mode determine what works on a particular keyboard.

| USB connection | VIA key editing |
| --- | --- |
| ![USB device chooser and connection troubleshooting](docs/screenshots/usb-picker.png) | ![VIA editor with physical keys and layer controls](docs/screenshots/via-editor.png) |

## Find or design a layout

**Choose keyboard** lists 405 models across 65 brands. Search by brand, model or device ID, or browse **Budget keyboards**. The directory suggests an approximate layout for testing. Hardware access requires a separate USB check.

- **Add custom** creates a named keyboard. In **Key Tester → Edit layout**, change labels or key codes, hide keys and add missing keys.
- **Import VIA** previews an unrotated VIA or QMK definition. Pair it with a matching keymap for labels and live highlighting. Use **Edit VIA** for changes to the keyboard itself.
- In the Windows app, **Remap** supports drag-and-drop bindings, recorded shortcuts, symbols and emoji. **Try in app** previews changes. **Global Remap** shares assignments between linked local profiles. The web app retains verified onboard key editing and layout editing.
- On Windows, review bindings and choose **Start actions** to enable shortcuts, mouse movement, scrolling, Discord hotkeys or OBS controls. **F12** stops output. [Setup and limits](win/REMAPPING.md)

Model references cover [mainstream brands](docs/mainstream.md), [enthusiast boards](docs/enthusiast.md), [budget brands](docs/budget.md) and [Attack Shark models](Catalog-sources.md). See the [compatibility table](Compatibility.csv) and [protocol notes](Protocol-notes.txt) for revision details.

## Multiple Snap Tap pairs

Open **Snappy Tappy** on a supported keyboard. Enable a pair, choose **Add pair** and enable another. For example, A + D and W + S can run together, each using last-input priority. **Active pairs** shows every enabled pair and its predicted output.

Select a pair to tune it, choose **Update pair** after replacing its keys, or remove it without changing the others. Each key can belong to one pair. Onboard changes save automatically and support undo; the preview only displays events received by this window. The app enables onboard controls only after a compatible device check.

**Advanced Keys → Quick setups** offers Mod Tap, staged walk/sprint, Toggle Shift and two movement pairs. Review the affected keys and destination before applying. Existing advanced actions, macros and remaps are protected, and each setup can be undone in one step. Availability follows the current profile and device check.

## Lighting and gamepad

Lighting controls follow the connected keyboard’s capabilities. Change supported effects, brightness and colours; paint individual keys when the firmware exposes them. A preview alone does not change the keyboard.

In the Windows app, rotate the 3D controller and assign keyboard keys to buttons, sticks and triggers. Gamepad controls and output are desktop-only from 6.8. The web app keeps existing gamepad data in backups so it can be transferred to Windows. [Windows gamepad setup](WEB-GAMEPAD.md)

Choose **Controller output → Xbox 360** or **PS4 · DualShock 4**. PS4 output supports standard buttons, sticks and triggers. PS5/DualSense is disabled because the included driver cannot create one. The licensed Xbox-shaped model remains the control preview.

![Interactive 3D controller with sticks, triggers and keyboard bindings](docs/screenshots/gamepad.png)

## Appearance and release history

**Settings → Appearance → App name** switches the displayed name between Opentility and Auratility. It keeps the same accounts, settings, website and installation.

**Settings → Changelog** searches recent release notes and filters stable or pre-release versions. Notes for the installed version remain available when GitHub cannot be reached.

## Privacy, builds and tests

Profiles live in the current browser profile. Keep exported settings private because they can contain macros. Community presets are public under your Community name or a guest ID. The service excludes macros, key assignments and USB identifiers from posts.

The [build guide](BUILD.md) covers the Windows launcher, automatic update checks and tests. The [web guide](site/README.md) covers the editor, community service and database. The Windows executable is unsigned. USB tests and hardware screenshots use simulated devices. Physical keyboard and Windows driver testing is still needed.

Opentility is an independent project. See [third-party credits](app/credits.txt) and the [controller model credits](app/models/models-NOTICE.txt).
