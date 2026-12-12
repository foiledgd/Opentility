# Opentility

Check what your keyboard supports, edit onboard keys and lighting, or turn key presses into gamepad input. Opentility works in desktop Chrome and Edge and as a Windows x64 app.

[Open Opentility](https://opentility.kamiliscool.com/) · [Windows releases](https://github.com/foiledgd/Opentility/releases) · [Connect your keyboard](#connect-your-keyboard) · [Accounts and backups](#optional-accounts) · **v6.3.0**

[![Attack Shark R68 HE showing the orange Wave effect and onboard lighting controls](https://opentility.kamiliscool.com/screenshots/6.3/verified-lighting.png)](https://opentility.kamiliscool.com/screenshots/6.3/verified-lighting.png)

*Opentility 6.x screenshots use simulated USB devices and a demo account. Select any screenshot to open it at full size.*

## Connect your keyboard

1. Plug in the keyboard using a USB data cable. Select wired mode and close other keyboard or lighting apps.
2. Open **Keyboard check → Connect Keyboard**. Select a previously allowed keyboard or click **Choose USB device**. If the browser hides your keyboard, try **Show all HID devices** and select only your keyboard.
3. Wait for the check. Pairing reads settings. Opentility enables controls that the connected device can verify and greys out unavailable ones. For Wooting analog input, press a key when prompted.
4. Open **RGB Settings** for supported lighting. A matching VIA keyboard opens its own editor with a layer selector and a lighting check. Onboard edits save automatically. Wait for confirmation before unplugging.

**No USB connection?** Choose **Use any keyboard** for digital key testing, Input Lab and software remaps. A keyboard can have RGB controlled by Fn shortcuts or manufacturer software even if the browser cannot access it.

| Choose your keyboard | Connect over USB |
| --- | --- |
| [![The keyboard directory showing Attack Shark, AULA HERO and custom layout options](https://opentility.kamiliscool.com/screenshots/6.3/directory.png)](https://opentility.kamiliscool.com/screenshots/6.3/directory.png) | [![Connection dialog with options for choosing a USB device and showing all HID devices](https://opentility.kamiliscool.com/screenshots/6.3/usb-picker.png)](https://opentility.kamiliscool.com/screenshots/6.3/usb-picker.png) |

## Optional accounts

On the web or Windows, choose **Sign in → Create account**. Use a private username and password to sign in directly in Opentility. Your public Community name appears on posts. You can still edit your keyboard and share presets as a guest.

**Save your login in a password manager.** There is no password recovery. If you used an account in 6.2, choose **Upgrade existing account** in the browser where you’re still signed in to keep your Community name and posts.

**Account → Back up now** encrypts and saves one copy of your profiles, remaps, macros, gamepad maps and preferences. To move them, sign in on the other device and choose **Restore**. Changes stay local between backups.

| Sign in or create an account | Encrypted backups |
| --- | --- |
| [![The sign-in form with a private username, password and guest option](https://opentility.kamiliscool.com/screenshots/6.3/sign-in.png)](https://opentility.kamiliscool.com/screenshots/6.3/sign-in.png) | [![Demo account with a saved profile and controls to restore it or change the password](https://opentility.kamiliscool.com/screenshots/6.3/account.png)](https://opentility.kamiliscool.com/screenshots/6.3/account.png) |

## Moving from the old web address

In the same browser profile, open the [previous web app](https://Opentility.kamiliscool.com/?legacy=1) and choose **Settings → Transfer settings → Export all**. On [opentility.kamiliscool.com](https://opentility.kamiliscool.com/), use **Settings → Transfer settings → Import**. The new site needs its own USB permission. Keep the old site data to manage posts made with your original guest identity.

The Windows app keeps its own local settings. Before upgrading from Opentility 5.x, export your settings and keep the backup until you’ve checked the new app.

## What can I edit?

| Interface | Available after a successful check |
| --- | --- |
| Attack Shark | Main backlight checks on 50 revisions. Five X68 HE and X68 Pro HE revisions can also edit actuation, Rapid Trigger, Snappy Tappy, keymaps and per-key colours. Travel is checked separately. |
| VIA keyboard | Read layers, download the original keymap, change a standard assignment, undo or restore a key. Lighting depends on the firmware and matching definition. |
| Wooting | Read-only analog depth on 11 families. Selected HE models expose separate session lighting. |
| USB LampArray | Select programmable RGB lamps and apply solid colours or gradients. **Restore device lighting** or disconnect to resume the keyboard’s own effects. |
| Windows app | System-wide software actions and virtual Xbox controller output. Both require manual activation. The browser can preview them. |

The VIA compatibility list includes 1,770 USB definitions. Of those, 896 describe standard RGB controls. These counts identify candidates for a device check. Firmware and USB mode determine what works on a particular keyboard.

| VIA key editing | Wooting session lighting |
| --- | --- |
| [![ANGLE65 keyboard with a selected key, layer controls and lighting settings](https://opentility.kamiliscool.com/screenshots/6.3/via-editor.png)](https://opentility.kamiliscool.com/screenshots/6.3/via-editor.png) | [![The Sunset gradient on a Wooting 60HE+ with controls to restore device lighting](https://opentility.kamiliscool.com/screenshots/6.3/usb-lighting.png)](https://opentility.kamiliscool.com/screenshots/6.3/usb-lighting.png) |

## Find or design a layout

**Choose keyboard** lists 405 models across 65 brands. Search for AULA HERO, Keychron, Wooting or a model number, or browse **Temu & budget**. The directory suggests an approximate layout for testing. Hardware access requires a separate USB check.

- **Add custom** creates a named keyboard. In **Key Tester → Edit layout**, change labels or key codes, hide keys and add missing keys.
- **Import VIA** previews an unrotated VIA or QMK definition. Pair it with a matching keymap for labels and live highlighting. Use **Edit VIA** for changes to the keyboard itself.
- **Remap** supports drag-and-drop bindings, recorded shortcuts, symbols and emoji. **Try in app** previews changes. **Global Remap** shares assignments between linked local profiles.
- On Windows, review bindings and choose **Start actions** to enable shortcuts, mouse movement, scrolling, Discord hotkeys or OBS controls. **F12** stops output.

| Key Tester | Remap |
| --- | --- |
| [![W and D held together on a full-size keyboard in Key Tester](https://opentility.kamiliscool.com/screenshots/6.3/digital.png)](https://opentility.kamiliscool.com/screenshots/6.3/digital.png) | [![Copy and Paste assigned to the right side of an X68 HE](https://opentility.kamiliscool.com/screenshots/6.3/remap.png)](https://opentility.kamiliscool.com/screenshots/6.3/remap.png) |

## Lighting and gamepad

| Flames preview | 3D gamepad |
| --- | --- |
| [![X68 HE showing the Flames effect and colour, brightness and speed controls](https://opentility.kamiliscool.com/screenshots/6.3/flames.png)](https://opentility.kamiliscool.com/screenshots/6.3/flames.png) | [![Interactive controller with stick bindings and a response curve](https://opentility.kamiliscool.com/screenshots/6.3/gamepad.png)](https://opentility.kamiliscool.com/screenshots/6.3/gamepad.png) |
| Change tint, speed and brightness. Freeze a still on supported per-key RGB hardware. | Rotate the controller and try bindings in either app. Windows output uses the optional bundled ViGEmBus installer. |

## Privacy and testing

Profiles live in the current browser profile. Keep exported settings private because they can contain macros. Community presets are public under your Community name or a guest ID. The service excludes macros, key assignments and USB identifiers from posts.

The Windows executable is unsigned. Physical keyboard and Windows driver testing is still needed.

Opentility is an independent project.
