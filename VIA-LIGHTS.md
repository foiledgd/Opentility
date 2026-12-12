# Lighting on VIA keyboards

Open **Edit VIA keyboard**, choose **Find VIA keyboard**, and select your wired keyboard. If the device needs a definition, choose the manufacturer’s VIA v3 JSON for the exact revision and layout. Once the keymap loads, **Lighting** checks the modules listed in the definition. The check sends read requests only.

| Module | Confirmed controls |
| --- | --- |
| QMK Backlight | Brightness |
| QMK RGBLight | Brightness, colour and animation speed |
| QMK RGB Matrix | Brightness, colour and animation speed |

A control stays grey if the device does not return a valid value for that setting. The colour picker changes hue and saturation. Brightness has its own slider. The current effect number comes from firmware. Effects differ across builds, and some choose their own colours or ignore speed. Switch effects or enable lighting on the keyboard if needed. The VIA editor does not change effect numbers or paint individual LEDs.

Release a slider or confirm a colour to apply the edit. The app checks the existing value, requests the change, reads the result and asks the keyboard to save the changed channel. **Saved live** means the keyboard acknowledged that request. Brightness may snap to a hardware step. **Undo lighting** restores the previous setting from this session. The history holds up to 20 edits. **Check again** refreshes the readings and starts a fresh history.

If the board stops responding, reconnect before making further changes. Close any manufacturer configurator that may be using the same interface. Older protocols, vendor-specific lighting commands and boards that expose only normal keyboard input can still have physical LEDs. Their lighting cannot be verified through this adapter.

## Detection details

The adapter uses VIA protocols 11 through 13. It recognizes the built-in QMK Backlight, RGBLight, combined Backlight and RGBLight, and RGB Matrix menus. It also accepts explicit controls with matching QMK identifiers, data types, channel numbers and byte ranges. A conflicting channel definition blocks its use.

The transport sends two reads with different placeholder bytes. Each must return the same value for that setting. Unsupported commands and unmodified request echoes leave the control disabled. The editor never executes expressions from a definition. It does not select a lighting protocol from product names.

Read and write behavior follows the [VIA specification](https://caniusevia.com/docs/specification/), [built-in menus](https://caniusevia.com/docs/built_in_menus/), [QMK protocol identifiers](https://github.com/qmk/qmk_firmware/blob/master/quantum/via.h) and [QMK firmware handlers](https://github.com/qmk/qmk_firmware/blob/master/quantum/via.c).

Run `node --test tests/test-via-lights.cjs tests/test-via-hid.cjs` to exercise simulated input reports, unavailable controls, individual edits, brightness rounding and undo. These tests do not establish physical compatibility with every firmware build or persistence after a power cycle.
