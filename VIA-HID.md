# Editing a VIA keyboard

The browser and Windows apps can change individual onboard keys on a keyboard running compatible VIA firmware. A keyboard can run QMK without enabling VIA. Check the firmware and exact hardware revision with the manufacturer first.

## First connection

1. Connect by USB, close other configurators, and open Opentility directly in desktop Chrome or Edge, or launch the Windows app.
2. Choose **Edit VIA keyboard**, then **Find VIA keyboard**. Select the keyboard in the browser prompt. If Opentility cannot match a definition, choose the manufacturer's VIA keyboard definition JSON for this exact PCB and layout, then click **Read VIA keyboard**. A saved keymap by itself lacks the physical coordinates needed for editing.
3. Check the keyboard drawing and current key assignments. The editor uses the default physical layout options. If the board differs, disconnect and confirm the revision before editing. Some variants share USB IDs.
4. Click **Original keymap** to keep a local copy of every layer as it was at connection time. The download contains numeric keycodes in matrix order. It is a record for comparison and manual recovery. There is no bulk restore or automatic replay of an imported keymap.
5. Choose a layer, click a physical key and select a replacement. The change writes immediately. Wait for verification before unplugging. **Undo** reverses the latest successful edit. **Restore key** reinstates that key's original assignment from the current session.

The session history ends on disconnect. If a change is interrupted, reconnect, inspect what the keyboard actually stored, then compare it with your backup. Keep one usable typing layout and make sure a layer remains reachable before relying on it. For firmware-specific operations use the manufacturer's tools.

## What can be edited

- Standard typing keys, navigation, keypad, F1–F24 and modifiers can replace standard, empty or transparent assignments. Undo and restore can return a key to its original empty or transparent state.
- Existing layer switches, macros, firmware shortcuts, power controls and other special actions stay protected. The adapter does not flash firmware, reset a board, write macros, or program analog trigger points.
- On compatible VIA v3 definitions, **Lighting** can offer backlight brightness, RGB brightness, speed, hue and saturation. Settings require both a recognized menu and consistent hardware replies. Effect numbers are read-only because firmware builds can assign them differently. Requested brightness can be rounded to the available hardware levels.
- The digital tester and software remapping remain available when the onboard interface is missing. Editing a digital key label does not change the keyboard matrix.

## Verification and limits

[The adapter](app/via-hid.js) checks the definition's numeric vendor and product IDs, a QMK raw HID collection with usage page 0xFF60 and usage 0x61, and unnumbered 32-byte input and output reports. It accepts VIA protocol versions 8 through 13. The definition may contain up to 256 visible keys, a matrix of at most 64 rows, 64 columns and 512 total positions, and up to 32 layers with 8,192 total assignments. Only physical positions listed in the definition can be changed. USB IDs and a responding protocol cannot establish that a third-party definition matches every physical variant.

Pairing reads every layer in blocks of at most 14 keycodes, then compares sample positions with individually addressed reads. Before an edit, the adapter checks that the displayed key still matches the device. A key write must echo the correct command, location and code, then pass an independent read. A timeout, malformed response, failed write verification or disconnect stops the session. Changes are serialized so two edits cannot consume each other's replies.

Lighting uses VIA protocol 11 or later and recognized QMK lighting channels 1, 2 and 3. Two reads with different filler values detect unsupported commands that merely echo the input. Each edit checks the prior value, reads back the changed field, and rechecks the changed fields before requesting persistence. A save acknowledgement does not prove that the setting survives loss of power.

## Test coverage and references

Run `node --test tests/test-via-hid.cjs` from the repository root. The simulated device tests check discovery, device mismatch, bounds, multiple layers, stale edits, cancellation, timeouts, readback failure, undo, restoration and lighting. They cannot verify a particular physical board. A hardware check should compare an exported original map, a single reversible assignment, and the value read after reconnecting.

- [VIA setup in QMK](https://www.caniusevia.com/docs/configuring_qmk/) describes the firmware requirements.
- [QMK Raw HID](https://docs.qmk.fm/features/rawhid) documents the usage values and packet size.
- [VIA's keyboard API](https://github.com/the-via/app/blob/main/src/utils/keyboard-api.ts) documents command IDs, protocol generations and buffer addressing.
- QMK's [VIA header](https://github.com/qmk/qmk_firmware/blob/master/quantum/via.h), [command handling](https://github.com/qmk/qmk_firmware/blob/master/quantum/via.c) and [keycodes](https://github.com/qmk/qmk_firmware/blob/master/quantum/keycodes.h) define the wire format and key assignments.
