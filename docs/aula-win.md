# AULA WIN keyboards

The keyboard catalogue includes WIN60 HE, WIN60 HE Pro, WIN60 HE Max,
WIN68 HE, WIN68 HE Pro, WIN68 HE Max and WIN68 HE Ultra. Selecting a model
only selects its digital tester layout. USB settings remain controlled by
the connected device's identity, protocol and successful settings read.

WIN60 and WIN68 Standard, Pro and Max use model-specific ANSI tester rows.
WIN60 has 61 keys, including the right-side Alt, Menu, Ctrl and Fn keys.
WIN68 has 68 keys: the right-hand column is Insert, Delete, Page Up and
Page Down. The user can still choose a different test layout or edit it.
A connected device's physical map takes precedence over offline edits.
WIN68 HE Ultra is listed with an approximate 65% tester until its exact
physical layout is verified.

The rows in `app/aula-layouts.js` are independently transcribed physical
key legends. They contain no USB matrix addresses and cannot authorize
hardware writes. Do not use physical row order as a protocol address.

## USB controls

| Edition | Eligible controller | Editable settings |
| --- | --- | --- |
| WIN60 HE / WIN68 HE Standard | USB `2e3c:c365`, vendor interface `ff1b:0091`, recognized SI2825/SI2828 identity | Per-key actuation, Rapid Trigger, firmware RGB effects, colour, brightness, speed and supported lighting options. |
| WIN60 HE Pro / Max; WIN68 HE Pro / Max / Ultra | USB `1ca2:1901–190b`, vendor interface `ffa0:0001`, recognized model and 61/68-key matrix, KB2 protocol 1.0.7–1.0.9 | Per-key actuation, Rapid Trigger, top/bottom dead zones, base/Fn standard-key remapping, firmware RGB effects, colour, brightness and speed. |

A USB ID or product name is not sufficient by itself. Each adapter validates
responses before enabling controls, and refuses unknown layouts or protocols.
Sayo-based editions and other controller revisions remain unsupported by
these adapters even if their retail name matches.

Edits apply live and are read back before the app reports success. The KB2
adapter also sends the explicit memory-save command and checks its response.
Readback confirms the active device state; it does not prove persistence after
unplugging or a power cycle. No physical AULA device was available for testing.

Polling-rate changes, macros, Snap Tap/SOCD, advanced-action editing, per-key
RGB painting, calibration and firmware updates are not included. Polling can
be shown as read-only when returned by the controller. Existing Fn and advanced
key actions are protected from ordinary per-key edits. Digital Key Tester
and Input Lab remain available independently of onboard configuration.

KB2 1.0.7/1.0.8 allow custom colour in Static mode only; animated colours
remain firmware-controlled. KB2 1.0.9 also exposes the animated palette.

See [Standard protocol notes](aula-standard-protocol.md) and
[KB2 Pro/Max protocol notes](aula-pro-protocol.md) for packet formats,
capability reads, guarded writes and validation limits.

## References

- [AULA WIN60 series specifications](https://www.aulagaming.com/pages/aula-win60-details)
- [AULA WIN68 series specifications](https://www.aulagaming.com/pages/aula-win68-details)
- [WIN60 product photographs](https://www.aulagaming.com/products/aula-win60-he)
- [WIN68 product photographs](https://www.aulagaming.com/products/aula-win68-he)
- [AULA HUB model list, including WIN68 HE Ultra](https://www.aulastar.com/aula-hub/)
- [AULA's Standard and Pro/Max driver portal announcement](https://www.aulastar.com/announcement/424.html)

The listed editions and photographs were checked on 13 December 2026.
Marketing feature lists do not establish support for a particular firmware
revision. Hardware controls require a compatible adapter and a successful
device read.
