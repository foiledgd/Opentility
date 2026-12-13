# Mouse lighting

The Mouse workspace can send a static RGB colour and brightness to a mouse that exposes the standard USB HID LampArray interface. This is independent of brand. RGB hardware alone is insufficient: the device must expose the required reports to WebHID and identify its LampArray kind as `Mouse` (`2`).

The existing keyboard editor still requires `Keyboard` (`1`). Mouse connections cannot take control of a keyboard, mousepad, case light or unclassified LampArray. Selecting a brand or changing a local profile does not change this check.

## Detection and output

The chooser includes HID usage page `0x59`, usage `0x01`. `LampArray.connect(device, {expectedKind: 2})` validates the full report layout, IDs, field order, response lengths and all lamp attributes before enabling lighting. Inspection uses only feature reads. Only programmable lamps with red, green, blue and intensity channels are eligible; fixed lamps are skipped.

`MouseHardware` delegates proven Logitech interfaces to the HID++ adapter and standard lighting interfaces to LampArray. It accepts only `{lighting: {color: "#rrggbb", brightness: 0..100}}` for a lighting-only mouse. Colour writes are serialized, copied before queueing, scaled to hardware channel levels and paced by the device's declared minimum interval. Invalid values or unsupported settings are rejected before output.

The first edit requests host control. Colours last while connected; they are not written to onboard profile memory. Closing the connection asks the device to resume autonomous lighting. A browser shutdown or unplug can interrupt that request; if lighting stays paused, reconnect power.

LampArray has no current-colour readback. Before the first edit, colour state is unknown. Afterwards the app can show only the last successfully sent colour, with `verified: false`. The UI must say **Sent to mouse**, rather than claiming that the rendered colour was read back or saved onboard.

## Tests and sources

Run `node --test tests/test-lamp-array.cjs tests/test-mouse-hardware.cjs` from the site directory. The tests cover strict kind isolation, read-only inspection, malformed descriptors, mixed fixed/RGB lamps, transfer failures, queued changes, disconnects and restoration. These are protocol fixtures, not physical-device verification.

- [USB-IF Lighting and Illumination specification](https://www.usb.org/sites/default/files/hutrr84_-_lighting_and_illumination_page.pdf), sections 3.1–3.6.1.
- [Microsoft LampArrayKind values](https://learn.microsoft.com/en-us/uwp/api/windows.devices.lights.lamparraykind).
- [Microsoft example HID descriptor](https://github.com/microsoft/ArduinoHidForWindows/blob/main/src/LampArrayReportDescriptor.h).
- [WebHID feature-report semantics](https://wicg.github.io/webhid/#dom-hiddevice-receivefeaturereport).
