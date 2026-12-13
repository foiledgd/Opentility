# Mouse hardware adapters

Mouse testing and local profiles do not require a device protocol. DPI, polling,
onboard buttons and RGB do. A brand name or the presence of RGB is not permission
to send a guessed configuration packet.

## Logitech HID++ 2.0

`web/mouse-hid.js` is an original, deliberately bounded implementation of the
active DPI, report-rate and readable RGB-zone commands documented by the projects below. It does not
copy their implementations. Eligibility requires an exact USB ID, supported
vendor report descriptors, a nonce-checked protocol response and device type
`mouse`. Wireless receivers, Bluetooth and HID++ 1.0 are not routed by this adapter.

| USB vendor | USB product | Mouse family |
| --- | --- | --- |
| `046d` | `c084`, `c092`, `c09d` | G102 / G103 / G203 |
| `046d` | `c085`, `c08c` | G Pro wired |
| `046d` | `c080` | G303 wired |
| `046d` | `c083` | G403 wired |
| `046d` | `c08f` | G403 Hero |
| `046d` | `c08b` | G502 Hero |
| `046d` | `c332` | G502 Proteus Spectrum |
| `046d` | `c08e` | MX518 |

These are protocol candidates, not a claim that every firmware revision was
physically tested. Missing, malformed or rejected feature reads leave the relevant
control unavailable. The runtime must confirm a single sensor and its DPI list or
range. Polling uses the conservative subset 125, 250, 500 and 1000 Hz when reported
by feature `0x8060`. Battery percentage is read only if feature `0x1000` exists.

Reports use output/input IDs `0x10` (6 payload bytes) or `0x11` (19 payload bytes),
device index `0xff`, discovered feature index, and function/software-ID byte.
Root version and feature reads precede `0x0005` mouse type, `0x2201` DPI and `0x8060`
report-rate reads. All requested values are validated before writing. Every changed
setting is read back; a mismatch closes the session and reports possible partial
changes. Requests are serialized, matched to device/function/software ID and
bounded by timeouts. Discovery sends no setting, mode-switch or flash-write command.

These commands change active settings. They do not promise persistence in onboard
flash, change onboard/host mode, or implement macros, button memory, firmware,
receiver pairing, high-rate `0x8061`, extended DPI, or multiple sensors. A
manufacturer app may need to change onboard mode before a firmware accepts an
active setting; Opentility does not silently switch modes.

### Readable RGB zones (`0x8070`)

Static colour is enabled only after the mouse reports one to four readable RGB
zones, each with a fixed-colour effect. Discovery requires a long output report,
valid zone/effect indexes, RGB rather than monochrome capability, current zone
readback and readable LED ownership. Missing, rejected or malformed information
leaves RGB unavailable. The adapter does not infer support from the mouse name.
`0x8071` and other proprietary lighting protocols are not implemented here.

| Function | Purpose |
| --- | --- |
| `0x00` | Read zone count and big-endian capability flags |
| `0x10` | Read each zone and its effect count |
| `0x20` | Find fixed-colour effect ID `1` and its device-specific index |
| `0xE0` | Read the current effect index and ten parameter bytes |
| `0x70` / `0x80` | Read / set software LED ownership |
| `0x30` | Write a zone's eleven-byte effect payload without flash persistence |

Discovery is read only. Applying RGB first captures all original zone effects and
LED ownership, then claims software LED control only if necessary. It writes the
reported fixed-effect index, RGB bytes, zero ramp and zero remaining parameters
to every supported zone. The long report's persistence byte stays zero. This does
not change onboard-profile mode or write flash. Brightness scales the RGB channels;
it is not a separate hardware brightness register. Every changed zone and LED
ownership are read back before success is reported.

Disconnect restores and verifies the original effect payloads and LED ownership.
Errors and cancellation attempt the same restoration, including after a partial
multi-zone write; pending USB sends are drained before cleanup begins. Failed or
timed-out cleanup is reported instead of being labelled successful. Page reload,
page close and application shutdown trigger a bounded, best-effort cleanup attempt,
but a browser or operating system can stop USB work before it completes. Use
Disconnect before closing; if lighting remains under software control, reconnect
or power-cycle the mouse. These RGB edits are temporary and are not saved in
onboard flash.

Protocol and ID sources:

- [libratbag HID++ 2.0 implementation](https://github.com/libratbag/libratbag/blob/master/src/hidpp20.c): root discovery, DPI commands, report-rate mask and response matching.
- [libratbag device definitions](https://github.com/libratbag/libratbag/tree/master/data/devices): exact USB IDs and model names, including `logitech-g102-g203.device`, `logitech-g-pro.device`, `logitech-g303.device`, `logitech-g403.device`, `logitech-g403-hero.device`, `logitech-g502-hero.device`, `logitech-g502-proteus-spectrum.device`, and `logitech-MX518.device`.
- [Solaar HID++ constants](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/hidpp20_constants.py) and [device-type query](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/hidpp20.py): `DEVICE_NAME=0x0005`, function `0x20`, mouse type `0x03`.
- [Solaar lighting effect structures](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/hidpp20.py): `LEDEffectsInfo`, big-endian capability flags, `LEDZoneInfo`, effect ID-to-index mapping and the eleven-byte effect payload.
- [Solaar LED settings](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/settings_templates.py): `LEDControl`, `LEDZoneSetting` and volatile `0x8070` zone writes.
- [Solaar DPI setting](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/settings_templates.py): current DPI zero means use the returned default DPI.

## Standard mouse lighting

HID LampArray provides device-reported lighting capabilities independently of a
brand. Mouse lighting must identify itself as LampArray kind `2`; keyboard kind
`1` must remain excluded from a mouse session. Matching RGB report lengths alone
does not establish this capability.

- [USB Lighting and Illumination usage page](https://www.usb.org/sites/default/files/hutrr84_-_lighting_and_illumination_page.pdf)
- [Microsoft LampArrayKind](https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/lighting/lamparray/enums/lamparraykind)
- [Microsoft Dynamic Lighting devices](https://learn.microsoft.com/en-us/windows-hardware/design/component-guidelines/dynamic-lighting-devices)
- [Chrome WebHID](https://developer.chrome.com/docs/capabilities/hid): generic mouse/keyboard collections are protected; permitted vendor collections can expose configuration.

## Other proprietary mice

Selected exact wired Razer models have a separate bounded adapter documented in
[MOUSE-RAZER.md](MOUSE-RAZER.md). This does not enable an entire brand.

Attack Shark, AULA, SteelSeries, Corsair, HyperX, Roccat, Glorious, Pulsar,
VXE/VGN, ATK, Ajazz, Redragon and other brands do not share one universal DPI/RGB
protocol. Their standard buttons can be tested without pairing. Brand selection
must never enable proprietary hardware controls by itself. Exact hardware and
firmware identification plus a documented, validated adapter are needed before
those controls can be enabled.

For example, [libratbag's X6/X3 discussion](https://github.com/libratbag/libratbag/issues/1931)
is an investigation request, not a ready driver; it must not be represented as
verified support. Shared Beken/Sinowealth vendor IDs are insufficient to identify a
model or safely select a report format.

## Validation boundary

`tests/test-mouse-hid.cjs` uses synthetic fixtures encoded in the real report
format. It checks discovery, strict descriptors, type/nonce validation, missing
features, bounds, effective default DPI, serialization, readback failures,
disconnects, deadlines, preservation of queued input values, RGB capability gating,
volatile long-report framing, per-zone verification, late ownership claims,
restoration, partial failures, cancellation and page-hide cleanup. It does not
replace testing on physical mice or Windows WebView2.
