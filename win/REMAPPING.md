# Opentility desktop actions

Desktop actions use the keyboard events Windows sees. You can use them with a regular USB, wireless or laptop keyboard, even if the manufacturer has no supported settings protocol.

1. Open **Opentility.exe** and choose **Remap**. Select an ordinary key that you can spare. Keep its original output on the keyboard.
2. Choose a desktop action and review every assignment before turning on output, especially when importing presets. While active, an unmodified source key becomes a Windows hotkey on **all keyboards**. Other apps can receive the resulting actions.
3. Try the key in a harmless window such as a blank document. Keep Opentility open. The shortcut or symbol goes to the foreground application. Discord or recording commands need their matching integration settings.
4. Press **F12** to stop. You can also stop from the app or close it. Closing the app releases the Windows hotkeys. A lost heartbeat expires after six seconds. Nothing is installed or launched automatically at sign-in.

Desktop actions run in the existing launcher. They require no controller driver or administrator access. A hardware assignment saved to a supported keyboard continues to work independently. Desktop actions stop with the Windows app. The hosted website can edit and preview these assignments.

## Limitations

- Windows registrations are shared across devices. Keep the original key output in firmware and use an unmodified key. Avoid keys you need while typing, including passwords. If another program already owns a requested hotkey, the entire set is released.
- The foreground keyboard layout is sampled at activation. Restart output after changing layouts. Turn Num Lock on for keypad digits. Some keyboards translate function keys into media controls before Windows sees them.
- Letters, chords, media controls and mouse buttons produce a single tap or click per press. Only movement and scrolling repeat while held. Release to stop. After six seconds of uninterrupted movement, release and press again.
- Mouse movement uses relative Windows units. Pointer speed, acceleration and target app settings can change the result. Some apps ignore horizontal scrolling, Unicode input or synthetic shortcuts. Windows may block output to elevated or protected applications.
- Mail, Calculator and My PC use the Windows Mail, App 2 and App 1 keys. Their effects depend on Windows settings. Screen brightness has no corresponding action here.
- The optional companion registers only selected hotkeys. It checks F12 and modifier state for cancellation and held movement keys for release. There is no global keyboard hook, key log, clipboard access or free-form program launcher.

## Local protocol

The launcher handles a zero-body `POST /actions` on its existing loopback origin. It checks the host, origin, same-origin fetch metadata, session token and request framing. A live launcher event stream is required to start. Only the installed desktop interface should send these requests.

The `X-Actions` header accepts `stop`, `ping`, or `start` followed by 1–24 semicolon-delimited rows. For example, `start;4,t,00a9;5,k,3,16` maps A to © and B to Ctrl+Shift+M. Each row begins with a decimal USB keyboard usage. Duplicate sources and any key destination that is itself a registered source are rejected, as are malformed fields and unpaired surrogate code units.

| Fields after source | Action |
| --- | --- |
| `t,hex` | 1–32 UTF-16 code units in four-digit hexadecimal. Control characters are rejected. |
| `k,mask,hid` | Tap a key with a sum of Ctrl 1, Shift 2, Alt 4 and Windows 8. Zero means no modifiers. |
| `c,usage` | An allowlisted USB consumer usage for media, navigation or a Windows app key. |
| `b,button` | Click 1 left, 2 right, 3 middle, 4 back or 5 forward. |
| `m,dx,dy` | Move right and down with signed components from −64 to 64. |
| `v,dx,dy` | Same movement, accelerating from 20% to full speed in 500 ms. |
| `s,horizontal,vertical` | Scroll with signed components from −8 to 8. Positive means right and up. |
| `o,index` | Deliver a local `op-obs` event numbered 1–12. Only the action number reaches the frontend. |

Source usages are 4–39, 44–49, 51–68, 73–82, 84–87, 89–99 and 104–115. Key destinations can use 4–68, 70–101, 104–115 or 224–231. F12 remains available for emergency stop. The response includes `ok`, `active` and `status`. A ping renews an active session only.

## Testing

From the repository root, run the following on Linux.

```sh
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-hostactions.c -lm -o /tmp/opentility-actions
/tmp/opentility-actions
```

The fixture uses the production request parser and action code with simulated Win32 calls. It checks session gating, rejection of invalid mappings, output packets, motion, stop conditions, registration conflicts and event delivery. Test on Windows separately for real layout translation, foreground app behavior and hotkey availability.

## Windows API references

- [RegisterHotKey](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey)
- [SendInput](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput)
- [Virtual-key codes](https://learn.microsoft.com/en-us/windows/win32/inputdev/virtual-key-codes)
- [MapVirtualKeyExW](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-mapvirtualkeyexw)
