# Mouse lighting

The Mouse workspace can send a static RGB colour and brightness to a mouse that exposes the standard USB HID LampArray interface. This is independent of brand. RGB hardware alone is insufficient: the device must expose the required reports to WebHID and identify its LampArray kind as `Mouse` (`2`).

The existing keyboard editor still requires `Keyboard` (`1`). Mouse connections cannot take control of a keyboard, mousepad, case light or unclassified LampArray. Selecting a brand or changing a local profile does not change this check.

## Detection and output

The chooser includes HID usage page `0x59`, usage `0x01`. `LampArray.connect(device, {expectedKind: 2})` validates the full report layout, IDs, field order, response lengths and all lamp attributes before enabling lighting. Inspection uses only feature reads. Only programmable lamps with red, green, blue and intensity channels are eligible; fixed lamps are skipped.

`MouseHardware` delegates proven Logitech interfaces to the HID++ adapter and standard lighting interfaces to LampArray. It accepts `{lighting: {color: "#rrggbb", brightness: 0..100, zones?: [lampId, ...]}}` for a lighting-only mouse. Optional zone IDs must be unique programmable lamps returned by discovery; omitting them selects all programmable lamps. Colour writes are serialized, copied before queueing, scaled to hardware channel levels and paced by the device's declared minimum interval. Invalid values or unsupported settings are rejected before output.

The first edit requests host control. Colours last while connected; they are not written to onboard profile memory. Closing the connection asks the device to resume autonomous lighting. A browser shutdown or unplug can interrupt that request; if lighting stays paused, reconnect power.

LampArray has no current-colour readback. Before the first edit, colour state is unknown. Afterwards the app can show only the last successfully sent colour, with `verified: false`. The UI must say **Sent to mouse**, rather than claiming that the rendered colour was read back or saved onboard.

## RGB studio and temporary effects

The RGB studio offers solid colour, per-zone selection, brightness, saved palettes,
Breathe and Colour cycle with adjustable speed. Palettes and preferences are saved
locally; loading them never starts hardware output. Malformed stored data is kept
unchanged until an explicit reset, which preserves a recovery copy.

Host effects are enabled only when the adapter explicitly advertises temporary
lighting and a restorable checkpoint. Logitech's readable `0x8070` zones and mouse
LampArray satisfy this; persistent Razer commands do not. Effects await each frame
before scheduling another and run at no more than four frames per second, or the
device's slower minimum interval. Unsupported effects stay disabled. Stop, page
hide, disconnect, connection replacement or a failed frame cancels future output.
In-flight output is drained before the previous lighting is restored. Page/app
shutdown may interrupt asynchronous cleanup.

Checkpoints are private tokens tied to one connection. Logitech captures actual
effect bytes and LED ownership, with receiver identity checks before restoration.
LampArray captures the app's previously sent frame or autonomous mode. This is a
restoration of known output, not a claim of hardware colour readback.

Keyboard sync is opt-in. Animated sync uses a connected keyboard LampArray
(`kind=1`); Wooting's temporary RGB SDK path supports solid-colour sync only. The
mouse must also offer a restorable checkpoint. Generic onboard keyboard lighting
is excluded so animation never repeatedly saves flash. A keyboard lease captures
its previous known frame, validates the exact source/session before each write,
and yields before manual keyboard editing. Stopping sync restores the previous
frame or autonomous control. An already-active keyboard session with an unknown
frame must be restored before sync can start.

## Tests and sources

Run `node --test tests/test-lamp-array.cjs tests/test-mouse-hardware.cjs tests/test-mouse-rgb.cjs tests/test-keyboard-rgb-sync.cjs` from the site directory. The tests cover strict kind isolation, read-only inspection, malformed descriptors, mixed fixed/RGB lamps, transfer failures, queued changes, disconnects and restoration. These are protocol fixtures, not physical-device verification.

- [USB-IF Lighting and Illumination specification](https://www.usb.org/sites/default/files/hutrr84_-_lighting_and_illumination_page.pdf), sections 3.1–3.6.1.
- [Microsoft LampArrayKind values](https://learn.microsoft.com/en-us/uwp/api/windows.devices.lights.lamparraykind).
- [Microsoft example HID descriptor](https://github.com/microsoft/ArduinoHidForWindows/blob/main/src/LampArrayReportDescriptor.h).
- [WebHID feature-report semantics](https://wicg.github.io/webhid/#dom-hiddevice-receivefeaturereport).
