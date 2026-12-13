# Razer mouse configuration

Opentility contains a conservative adapter for the five wired USB identities below. A matching name or USB ID alone does **not** enable controls: the connected interface must expose an unprotected vendor collection with feature report 0 of exactly 90 bytes, return a valid firmware response, and answer the relevant setting reads.

| Model | USB identity | DPI range | Editable lighting zones |
|---|---|---:|---|
| DeathAdder Elite | `1532:005c` | 100–16,000 | Wheel, logo |
| Lancehead Tournament Edition | `1532:0060` | 100–16,000 | Wheel, logo, left and right sides |
| Basilisk | `1532:0064` | 100–16,000 | Wheel, logo |
| DeathAdder V2 | `1532:0084` | 100–20,000 | Wheel, logo |
| DeathAdder V2 Mini | `1532:008c` | 100–8,500 | Logo |

These models use 125, 500 or 1,000 Hz polling in this adapter. Other Razer devices, wireless receivers, high-polling variants and superficially similar hardware revisions are excluded. Firmware can reject or round a requested DPI; Opentility stops the connection if the exact value does not read back.

## Connection and browser limitations

Close other mouse configuration software, connect the mouse by cable, and choose **Mouse → Connect Mouse**. The check sends read commands only. It does not change driver mode or apply a local profile to the device.

Some Razer revisions place their configuration channel inside the normal mouse collection. Chrome/Edge or the operating system may protect that collection, hide its feature descriptor, or deny feature reports. Opentility does not bypass those protections or label that connection editable. This version has no extra native Razer HID bridge; the Windows app is subject to the same exposed-interface requirement. The table is an adapter list, **not a claim that every listed model works through every browser and OS**.

## Edits and verification

- **DPI** writes the same value to X and Y, then reads both axes and checks an exact match. If the mouse initially uses different X/Y values, the shared control displays X; editing it unifies both axes.
- **Polling rate** writes the supported period and verifies it with a separate read.
- **RGB** applies a static colour to the selected model zones, or all listed zones when none are specified. A successful reply confirms that the device accepted each command. There is no implemented colour readback, so the UI labels the colour as sent, not verified. Reconnecting does not invent the existing colour.
- **Brightness** writes the requested level to selected zones and verifies each changed zone. The percentage maps to a byte from 0 to 255. If the zones initially differ, the editor displays the first zone's brightness and retains a mixed-brightness indicator in its state.

Host-driven animated effects and automatic lighting restoration are disabled for this adapter because current colour cannot be read back and these commands may persist.

The documented commands use the device storage selector; settings may persist after closing Opentility. The adapter neither changes the active hardware profile nor writes flash pages, firmware, macros, button mappings or factory resets. A failed multi-setting edit can leave earlier changes applied. The session closes and asks for reconnection/readback instead of silently retrying the write. Closing a successful session does not restore previous device settings.

## Transport checks

All commands are serialized. Replies must match the transaction, class, command, payload size, reserved fields and XOR checksum. Busy responses are read again within a bounded budget; setting commands are never replayed automatically. USB operations time out, disconnect/abort cancels pending work, and queued edits cannot run after the session closes. Device ownership remains held until any delayed open/close completes.

## Protocol references

The adapter was independently implemented from the command definitions and model mappings in OpenRazer commit [`d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd`](https://github.com/openrazer/openrazer/tree/d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd):

- [`driver/razercommon.h`](https://github.com/openrazer/openrazer/blob/d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd/driver/razercommon.h): 90-byte report structure, LED identifiers and response statuses.
- [`driver/razercommon.c`](https://github.com/openrazer/openrazer/blob/d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd/driver/razercommon.c): checksum across bytes 2–87 and feature-report transport.
- [`driver/razerchromacommon.c`](https://github.com/openrazer/openrazer/blob/d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd/driver/razerchromacommon.c): firmware, DPI, polling, extended static RGB and brightness commands.
- [`driver/razermouse_driver.c`](https://github.com/openrazer/openrazer/blob/d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd/driver/razermouse_driver.c): model-specific transaction `0x3f` and storage selections.
- [`daemon/openrazer_daemon/hardware/mouse.py`](https://github.com/openrazer/openrazer/blob/d2ef6275b0a4b8accc30df10993dd0c2ed7f26dd/daemon/openrazer_daemon/hardware/mouse.py): exact model identities, DPI ceilings and supported lighting zones.
- [Chrome WebHID documentation](https://developer.chrome.com/docs/capabilities/hid): protected top-level HID collections.

The automated tests use simulated USB responses. These changes have **not been verified on physical Razer hardware**. No driver from OpenRazer is bundled or installed.
