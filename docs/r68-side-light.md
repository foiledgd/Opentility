# R68 HE side lighting

The R68 HE has a separate side LED parameter. It does not share the main
backlight's effect numbers or speed conversion.

## Protocol

Only device ID 3650, a verified configuration interface and the owning
transport's current identity/profile checks may authorize this module.
The module itself has no USB device handle and cannot discover or open one.

- GET uses command `0x88` and the normal request checksum at byte 7.
- The response starts with `0x88`. Bytes 1–7 are effect, speed, brightness,
  flags, red, green and blue. Two identical readings are required; a request
  echoed unchanged is rejected.
- SET uses `0x08`, the same seven fields and a checksum at byte 8. Its result
  is checked by two subsequent reads whose seven parameter bytes must match
  exactly.
- Side speed is direct, from 0 to 3. Main backlight speed uses a different
  conversion. Brightness ranges from 0 to 4.
- The low flag nibble selects one of seven indexed colours (0–6), literal
  RGB (7) or rainbow (8). Neon always writes rainbow mode. The high nibble
  is an option; the R68's side layout declares no options, so only zero is
  accepted.
- White `FF FF FF` is encoded as `FA FF FA`. Other RGB values use their bytes
  directly. The indexed colours are red, orange, yellow, green, cyan, blue
  and magenta.

| Effect ID | Effect | Adjustable colour | Adjustable speed |
| --- | --- | --- | --- |
| 0 | Off | No | No |
| 1 | Static | Yes, including rainbow | No |
| 2 | Breathing | Yes, including rainbow | Yes |
| 3 | Neon | Cycles automatically | Yes |
| 4 | Wave | Yes, including rainbow | Yes |
| 5 | Snake | Yes, including rainbow | Yes |

Read snapshots retain their exact seven bytes. Those bytes are reused only
when they decode to the snapshot's current, valid semantic values. This
lets undo restore an indexed colour without discarding its unused RGB
bytes. Invalid raw snapshots and unsupported settings are rejected.

## Manufacturer sources

Reviewed on December 24, 2026:

- [Current device registry and side layout](https://qmk.top/v4/js/index.2c52dd80.js):
  model `3650`, `ry5088_r68he_8k_dm`, `sideLightLayout:Y`. Layout Y supplies
  the six supported effects and the brightness/speed limits above.
- [Driver module map](https://qmk.top/v4/js/25eecfd4.js): resolves that model
  to the R68 module below.
- [R68 module](https://qmk.top/v4/js/76cae68e.js): inherits the RY5088 base
  without overriding the side LED methods.
- [RY5088 base](https://qmk.top/v4/js/2ffccdcf.js): `getSideLightSetting` and
  `setSideLightSetting`, command constants, palette, colour modes and white
  normalization.

The same base implements polling GET `0x83` and SET `0x03`: byte 2 indexes
8000, 4000, 2000, 1000, 500, 250 or 125 Hz. The registry marks both R68 USB
interface variants as 8000 Hz capable. A confirmed setting is not a
measurement of end-to-end input latency. No additional R68-only latency
toggle was declared in the reviewed model.

The tests use simulated reports. Physical side lighting, persistence after
unplugging and real input latency still require testing on the keyboard.
