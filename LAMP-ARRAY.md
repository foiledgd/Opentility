# USB LampArray keyboard lighting

Opentility can colour keyboards that expose the USB HID Lighting and Illumination standard and make their lamp data available to WebHID. Connect by cable in a supported desktop browser or in the Windows app. Select the lighting interface when asked. If it is busy, close other lighting controllers and try again.

A physical keyboard with RGB effects may use a private protocol or keep its lighting controls on the keyboard. It may also expose only fixed-colour or status LEDs. Only programmable red, green **and** blue channels with a usable intensity level qualify for this editor.

## What the check does

1. The chooser looks for HID usage page `0x59`, usage `0x01`. The adapter checks report IDs, field order, sizes and accepted transfer types. It accepts the standard packed layouts for array attributes, lamp attributes, range updates and autonomous control.
2. A feature read checks that the device is a keyboard or keypad, reports 1–512 lamps and has a minimum update interval of at most one second.
3. Repeated lamp feature reads use the standard's automatically advancing lamp index. Every lamp ID must appear once in order, allowing one wrap. Colour limits, programmability, physical position and the optional keyboard binding come from these reports.
4. The check sends no colour, mode or lamp-selection commands. An incomplete reply, unsupported format, inconsistent lamp list or missing RGB support stops the connection. The LampArray protocol has no query for the current colour, so the editor cannot read back a rendered colour or verify it visually.

## Editing and recovery

The first colour change requests host control. Each colour is scaled to the lamp's channel limits. Adjacent lamps that share the same encoded colour use a single range update. The final range commits the frame. Updates honour the device's reported minimum interval. The editor skips fixed and non-RGB lamps.

These colours last for the current session. Reset or close the connection to release control to the keyboard. The keyboard chooses which built-in effect resumes. Closing a browser tab or unplugging a device can interrupt the release request. If an effect stays paused, reconnect power to the keyboard.

## Verification and references

From the repository root, run `node --test tests/test-lamp-array.cjs`. Tests use synthetic descriptors and reports. They exercise read-only checks, partial lighting support, colour scaling, per-lamp updates, malformed input, interrupted transfers and cleanup. Physical devices and operating-system ownership can affect support.

- [USB-IF Lighting and Illumination specification](https://www.usb.org/sites/default/files/hutrr84_-_lighting_and_illumination_page.pdf), sections 3.1–3.6
- [Microsoft example HID descriptor](https://github.com/microsoft/ArduinoHidForWindows/blob/main/src/LampArrayReportDescriptor.h) and [report structures](https://github.com/microsoft/ArduinoHidForWindows/blob/main/src/LampArrayReports.h)
- [WebHID feature report semantics](https://wicg.github.io/webhid/#dom-hiddevice-receivefeaturereport)
