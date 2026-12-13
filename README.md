# Opentility

Test your keyboard and mouse, save custom profiles, edit supported device settings or turn key presses into gamepad input. Opentility works in desktop Chrome and Edge and as a Windows x64 app.

[Open Opentility](https://opentility.kamiliscool.com/) · [Download for Windows](https://opentility.kamiliscool.com/downloads/Opentility-6.7.0-Setup.exe) · [Setup and recovery](START-HERE.txt) · [Version 6.7.0](RELEASE-NOTES.md)

On Windows, run the installer and open **Opentility** from Start. Setup installs for your Windows account, adds an uninstaller and offers a desktop shortcut. Your local profiles stay in the same browser storage. The portable EXE remains available in [GitHub Releases](https://github.com/foiledgd/Opentility/releases/latest).

![Opentility Key Tester with live key activity on a full-size keyboard layout](docs/screenshots/digital.png)

## Mouse workspace

Open **Mouse** in the left rail. Test ordinary mouse buttons, scrolling and movement without USB pairing. Create named profiles with a brand, model, button labels, shape and accent colour. The sensitivity calculator uses your entered DPI; its result does not change the mouse. Profile selection never grants hardware access.

| Mouse feature | Availability |
| --- | --- |
| Button, wheel and movement tester | Any mouse whose events reach the app. Extra proprietary buttons may not appear as standard buttons. |
| Local profiles and sensitivity calculator | Any brand, including custom and unlisted mice. Profiles can be exported, imported and included in encrypted backups. |
| Middle and side-button remapping | Windows app, after reviewing and starting software mappings. Applies across connected mice; F12 stops output. |
| DPI and polling settings | Selected wired Logitech HID++ interfaces after protocol and capability checks, with readback after each write. These are active settings; onboard flash persistence is not claimed. |
| RGB colour and brightness | Mice exposing a verified standard USB LampArray interface. Lighting is host-controlled for the connected session. |

The brand list is for organizing profiles. A mouse having RGB, a high polling rate or manufacturer software does not by itself make those settings accessible to Opentility. Unsupported hardware controls stay unavailable. The tester reports browser event frequency, **not measured USB polling rate**. Physical device testing is still required for each hardware revision.

## Connect your keyboard

1. Plug in the keyboard using a USB data cable. Select wired mode and close other keyboard or lighting apps.
2. Open **Keyboard check → Connect Keyboard**. Select a previously allowed keyboard or click **Choose USB device**. If the browser hides your keyboard, try **Show all HID devices** and select only your keyboard.
3. Wait for the check. Pairing reads settings. Opentility enables controls that the connected device can verify and greys out unavailable ones. For Wooting analog input, press a key when prompted.
4. Open **RGB Settings** for supported lighting. A matching VIA keyboard opens its own editor with a layer selector and a lighting check. Onboard edits save automatically. Wait for confirmation before unplugging.

**No USB connection?** Choose **Use any keyboard** for digital key testing, Input Lab and software remaps. A keyboard can have RGB controlled by Fn shortcuts or manufacturer software even if the browser cannot access it.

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
| Any keyboard | Digital key testing, Input Lab, editable layouts and local binding previews. These tools need no USB pairing. |
| [VIA keyboard](VIA-HID.md) | Read layers, download the original keymap, change a standard assignment, undo or restore a key. [Lighting](VIA-LIGHTS.md) depends on the firmware and matching definition. |
| [USB LampArray](LAMP-ARRAY.md) | Select programmable RGB lamps and apply solid colours or gradients. **Restore device lighting** or disconnect to resume the keyboard’s own effects. |
| [Wooting](WOOTING.md) | Read-only analog depth on 11 families. Selected HE models expose separate [session lighting](WOOTING-RGB.md). |
| [Attack Shark](ATTACK-RGB.md) | Main backlight checks on 50 revisions. Five X68 HE and X68 Pro HE revisions can also edit actuation, Rapid Trigger, Snappy Tappy, keymaps and per-key colours. Travel is checked separately. |
| Windows app or [web gamepad helper](WEB-GAMEPAD.md) | Virtual Xbox 360 or PS4 (DualShock 4) output after explicit activation. The Windows app also supports reviewed system-wide software actions. |

The [VIA compatibility list](VIA-Compatibility.csv) includes 1,770 [USB definitions](VIA-DEFINITIONS.md). Of those, 896 describe standard RGB controls. These counts identify candidates for a device check. Firmware and USB mode determine what works on a particular keyboard.

| USB connection | VIA key editing |
| --- | --- |
| ![USB device chooser and connection troubleshooting](docs/screenshots/usb-picker.png) | ![VIA editor with physical keys and layer controls](docs/screenshots/via-editor.png) |

## Find or design a layout

**Choose keyboard** lists 405 models across 65 brands. Search by brand, model or device ID, or browse **Budget keyboards**. The directory suggests an approximate layout for testing. Hardware access requires a separate USB check.

- **Add custom** creates a named keyboard. In **Key Tester → Edit layout**, change labels or key codes, hide keys and add missing keys.
- **Import VIA** previews an unrotated VIA or QMK definition. Pair it with a matching keymap for labels and live highlighting. Use **Edit VIA** for changes to the keyboard itself.
- **Remap** supports drag-and-drop bindings, recorded shortcuts, symbols and emoji. **Try in app** previews changes. **Global Remap** shares assignments between linked local profiles.
- On Windows, review bindings and choose **Start actions** to enable shortcuts, mouse movement, scrolling, Discord hotkeys or OBS controls. **F12** stops output. [Setup and limits](win/REMAPPING.md)

Model references cover [mainstream brands](docs/mainstream.md), [enthusiast boards](docs/enthusiast.md), [budget brands](docs/budget.md) and [Attack Shark models](Catalog-sources.md). See the [compatibility table](Compatibility.csv) and [protocol notes](Protocol-notes.txt) for revision details.

## Multiple Snap Tap pairs

Open **Snappy Tappy** on a supported keyboard. Enable a pair, choose **Add pair** and enable another. For example, A + D and W + S can run together, each using last-input priority. **Active pairs** shows every enabled pair and its predicted output.

Select a pair to tune it, choose **Update pair** after replacing its keys, or remove it without changing the others. Each key can belong to one pair. Onboard changes save automatically and support undo; the preview only displays events received by this window. The app enables onboard controls only after a compatible device check.

**Advanced Keys → Quick setups** offers Mod Tap, staged walk/sprint, Toggle Shift and two movement pairs. Review the affected keys and destination before applying. Existing advanced actions, macros and remaps are protected, and each setup can be undone in one step. Availability follows the current profile and device check.

## Lighting and gamepad

Lighting controls follow the connected keyboard’s capabilities. Change supported effects, brightness and colours; paint individual keys when the firmware exposes them. A preview alone does not change the keyboard.

Rotate the 3D controller and assign keyboard keys to buttons, sticks and triggers. Use the Windows app directly, or connect the web app to its local Windows helper for game output. A browser alone can preview inputs but cannot create a system controller. [Web gamepad setup](WEB-GAMEPAD.md)

Choose **Controller output → Xbox 360** or **PS4 · DualShock 4**. PS4 output needs the 6.6 Windows helper and supports standard buttons, sticks and triggers. PS5/DualSense is disabled because the included driver cannot create one. The licensed Xbox-shaped model remains the control preview.

![Interactive 3D controller with sticks, triggers and keyboard bindings](docs/screenshots/gamepad.png)

## Appearance and release history

**Settings → Appearance → App name** switches the displayed name between Opentility and Auratility. It keeps the same accounts, settings, website and installation.

**Settings → Changelog** searches recent release notes and filters stable or pre-release versions. Notes for the installed version remain available when GitHub cannot be reached.

## Privacy, builds and tests

Profiles live in the current browser profile. Keep exported settings private because they can contain macros. Community presets are public under your Community name or a guest ID. The service excludes macros, key assignments and USB identifiers from posts.

The [build guide](BUILD.md) covers the Windows launcher, automatic update checks and tests. The [web guide](site/README.md) covers the editor, community service and database. The Windows executable is unsigned. USB tests and hardware screenshots use simulated devices. Physical keyboard and Windows driver testing is still needed.

Opentility is an independent project. See [third-party credits](app/credits.txt) and the [controller model credits](app/models/models-NOTICE.txt).
