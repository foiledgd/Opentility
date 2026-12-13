# Mouse hardware adapters

Mouse testing and local profiles do not require a device protocol. DPI, polling,
onboard buttons and RGB do. A brand name or the presence of RGB is not permission
to send a guessed configuration packet.

## Logitech HID++ 2.0

`web/mouse-hid.js` is an original, deliberately bounded implementation of the
active DPI, report-rate and readable RGB-zone commands documented by the projects below. It does not
copy their implementations. Eligibility requires an exact USB ID, supported
vendor report descriptors, a nonce-checked protocol response and device type
`mouse`. Selected LIGHTSPEED receivers are routed as described below. Bluetooth,
Unifying, Bolt, Nano and HID++ 1.0 peripherals are not supported by this adapter.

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
by feature `0x8060`. Battery is read only through feature `0x1000` or the
capability-checked UnifiedBattery feature `0x1004`.

Reports use output/input IDs `0x10` (6 payload bytes) or `0x11` (19 payload bytes),
device index `0xff` for wired mice or the verified paired-device slot for
LIGHTSPEED mice, discovered feature index, and function/software-ID byte.
Software IDs are 8–15; receiver register addresses are not modified.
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

### LIGHTSPEED receiver routing

The following receiver USB IDs are eligible for read-only discovery, using their
vendor HID++ reports. Receiver recognition alone does not enable mouse settings.

| Vendor | Receiver product IDs | Discovery boundary |
| --- | --- | --- |
| `046d` | `c539`, `c53a`, `c53d`, `c53f`, `c541`, `c545`, `c547`, `c54d` | Reported slots 1–6; currently awake HID++ 2.0 mice with stable identity |

The adapter reads HID++ 1.0 long register `0x83B5` at receiver index `0xff`.
Subregister `0x03` must return a capacity of one to six slots; only slots within
that reported capacity are scanned. Subregister `0x20 + slot - 1` supplies a
paired-device WPID and legacy device kind. Kind `2` is a mouse here; a second
HID++ 2.0 type check at feature `0x0005`, function `0x20`, must return mouse kind
`3`. A nonce-checked root ping must answer from that same child slot.

Feature `0x0003` supplies a nonzero unit ID, transport flags and model IDs. Its
wireless product ID must match the receiver pairing record. Unit/model IDs, WPID
and slot bind the session to that particular mouse. Feature `0x0005` supplies the
mouse's display name; a bounded name-read failure falls back to its verified WPID.
One awake mouse is selected automatically. Multiple verified mice require an
explicit choice; closing the picker or cancelling discovery closes the receiver
without setting writes. Sleeping, empty, keyboard or unverifiable slots are
skipped, and a receiver with no verified awake mouse reports a wake/reconnect
message. The app neither pairs nor unpairs devices.

Each feature reply and error must match its child slot and command. Register
replies also match the subregister. Late or unrelated child responses cannot
complete another child's pending request. Discovery has bounded deadlines and
sends no pairing, notification-enabling, configuration-pending or broadcast-scan
writes. Mouse commands never fall back to receiver index `0xff` after a failure.

Pairing and stable identity are rechecked before edits, refreshes and RGB cleanup.
A link change, replacement device, timeout or failed refresh ends the session;
the user wakes the mouse and reconnects for a fresh scan. If the original mouse
cannot be reverified, old RGB effects and ownership are not written into its
replacement. Link invalidation during cleanup cancels the pending command and
blocks subsequent writes. Already-in-flight USB output cannot be recalled.
Restoration after wireless loss or page/app shutdown remains best effort.

The existing `0x2201` DPI, `0x8060` polling and readable `0x8070` static RGB
capabilities are checked independently on the selected mouse. Newer firmware that
only exposes extended DPI `0x2202`, high-rate polling `0x8061` or lighting `0x8071`
can connect but leaves those unsupported controls disabled. Receiver eligibility
is not a claim that every paired mouse has editable DPI, polling or RGB.

### Wireless battery readings

UnifiedBattery `0x1004`, function `0x00`, reports supported coarse levels and
whether exact state-of-charge is available (capability byte 1, bit 1). Function
`0x10` supplies state-of-charge, coarse level and charge status. Exact percentages
are accepted only with that capability and must be between 0 and 100, including
valid 0%. Otherwise the API returns a null percentage and a supported one-hot
`critical`, `low`, `good` or `full` level. Unknown or malformed coarse values stay
unknown instead of becoming an invented percentage. Battery data is read only.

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
to the selected reported zones (all zones by default). The long report's persistence byte stays zero. This does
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

Per-zone edits accept only unique zone IDs reported by discovery. Private
connection-bound checkpoints capture actual effect payloads and ownership for
reversible host effects; restoring a checkpoint repeats receiver identity checks
and verifies every restored zone. RGB studio effects are described in
[MOUSE-LIGHTING.md](MOUSE-LIGHTING.md).

Protocol and ID sources:

- [Solaar USB receiver definitions](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/base_usb.py): exact LIGHTSPEED receiver IDs.
- [Solaar receiver records](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/receiver.py), [register constants](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/hidpp10_constants.py), and [transport matching](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/base.py): read-only pairing records, child addressing, subregister and error matching.
- [Solaar device identity](https://github.com/pwr-Solaar/Solaar/blob/master/lib/logitech_receiver/hidpp20.py): `get_ids`, transport-ordered WPIDs, mouse type and device name.
- [Linux HID++ driver](https://github.com/torvalds/linux/blob/master/drivers/hid/hid-logitech-hidpp.c): UnifiedBattery capability flags, exact state-of-charge and coarse-level decoding.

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
restoration, partial failures, cancellation, page-hide cleanup, receiver slot
isolation, sleeping devices, device replacement, multi-mouse selection and
capability-gated battery readings. It does not
replace testing on physical mice or Windows WebView2.
