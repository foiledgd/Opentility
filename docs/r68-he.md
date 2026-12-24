# R68 HE

Opentility recognizes internal device ID **3650** on wired USB `3151:502D` and `3151:5029`. A supported 64-byte vendor feature interface, repeated identity responses, V3–V5 firmware and a consistent settings read are required before editing. The reported V502 revision is covered by the protocol tests. Choosing R68 in the layout picker alone does not enable USB settings.

## Available settings

The full adapter provides actuation, separate Rapid Trigger sensitivities, top/bottom dead zones, multiple disjoint Snappy Tappy pairs, base/Fn remapping, DKS, Mod Tap, toggle keys, eight macro slots, main and per-key RGB, side lighting, four onboard slots, USB polling rate, stabilization, anti-accidental filtering and switch selection. Optional controls depend on the returned tables. Connecting only reads; edits use the live-save queue and readback verification.

R68 side lighting is independent of the main backlight. See [side-light protocol](r68-side-light.md) for the six effects and wire encoding. Unknown functions in the live Fn layer and unused matrix records are preserved. Factory resets, firmware updates and sensor calibration are not implemented; use the manufacturer's tool for those operations.

## Resolution and performance

The `0xE6` feature report selects the units. Its `0xAA` marker and precision byte are checked twice. Values 0, 1 and 2 mean 0.01, 0.005 and 0.001 mm respectively. App distances use hundredths of a millimetre, so the corresponding factors are 1, 2 and 10. V5 fallback without a feature response uses the manufacturer's legacy 0.005 mm step. A changed precision ends the editing session.

Reported resolution is not a measurement of physical accuracy. The app does not assume 0.001 mm from the R68 name. New actuation edits are limited to 0.1–3.3 mm; RT sensitivity starts at one reported step and extends to 2 mm. Existing readable values outside the editor range are preserved until explicitly edited or restored.

The top-dead-zone wire field is one byte. Its maximum is the smaller of 1 mm and `255 / wireUnitsPerMillimetre`: at 0.001 mm this is **0.255 mm**. The app checks this limit before encoding rather than allowing the value to wrap. Bottom dead zone uses a 16-bit field.

Polling is available in both Quick Settings and Performance, independently of optional keyboard settings. An inherited stabilization value of 125% is preserved and shown, while ordinary editable choices remain Off–100%.

Polling options are 125, 250, 500, 1000, 2000, 4000 and 8000 Hz. Polling and RT stabilization change real firmware settings. There is no additional verified R68-only low-latency toggle, and these controls do not establish measured end-to-end latency.

## Protocol basis

The current manufacturer [R68 module](https://qmk.top/v4/js/76cae68e.js) and [X68 Gen2 module](https://qmk.top/v4/js/f470e259.js) inherit the same [RY5088 controller](https://qmk.top/v4/js/2ffccdcf.js). Their 128-record base matrices are identical. The later modifier positions are Win 11, Alt 17, Fn 65 and right Ctrl 71; Opentility translates them into its canonical editor positions. Their Fn matrices differ, so Opentility reads and preserves the R68's actual Fn data.

The [registry and UI definitions](https://qmk.top/v4/js/index.2c52dd80.js) declare R68 switch types 0–5, 46 (Red Sky) and 70 (Li Yu). Unknown switch values do not get replaced with a default. Only declared switch choices can be written.

Macros use the same direct address for reading, writing and assignment. The app's eight slots use even addresses 0–14. The X68 V504 compatibility workaround is not automatically applied to R68. A macro is read back before its key assignment is written.

The [catalog](https://qmk.top/v4/supported-devices.json) lists nominal PID `502D`; its supported interfaces and firmware-ID-based driver selection also cover `5029`. The alternate pair is scoped to device ID 3650, and the exact USB pair is pinned for each session.

Tests use simulated feature reports and check matrix translation, precision, switch bounds, macros, RGB, side LEDs, stale identities and readback failures. No physical R68 write, power-cycle persistence or latency measurement has been performed here. Manufacturer build filenames can change.
