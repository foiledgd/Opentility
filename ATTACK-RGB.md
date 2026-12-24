# Attack Shark onboard lighting

The **RGB Settings** page can edit the main backlight on 44 additional Attack Shark hardware revisions. A separate lighting check also runs on the six X68 HE, X68 Pro HE and R68 HE revisions if the full editor cannot verify their settings. The lighting editor reads the active profile and supports 18 built-in effects, including Static, Breathing, Wave and Ripple. Device and firmware checks decide whether the controls appear.

## Connect and adjust

1. Close GearHub and other keyboard utilities. Connect by USB cable in wired mode.
2. Open **Connect Keyboard** and select the keyboard. Wait for the connection check to finish. It performs reads only.
3. Choose an effect. Adjust brightness, speed, colour, spectrum or direction where available. Neon cycles automatically. Set brightness to zero to turn the backlight off.
4. Wait for the app to confirm the result. Undo is available for the last 20 successful changes in the same session. Reconnecting or checking the device again clears this history.

If the app only shows travel, check your model in [Compatibility.csv](Compatibility.csv). A supported model can still have a different controller or firmware. A picture, screen or music preset may also prevent lighting verification. Disconnect, select **Static** in [GearHub](https://qmk.top/v4/), close GearHub and reconnect in Opentility.

Lighting and analog input are checked independently. You can edit verified lighting even if the keyboard returns unusable travel data or reports a known precision that differs from the full editor's scale. The lighting connection cannot write per-key pictures, side lights, keymaps, switch type, actuation, macros, Rapid Trigger or other settings. The X68 HE, X68 Pro HE and R68 HE full editors use a separate protocol path and take priority when a complete snapshot is available.

## What the connection checks

The code checks the 64-byte vendor feature interface on usage 2, USB VID and PID, device ID, V3–V5 firmware, profile slot and two matching readings of the main LED parameter. A changed identity, inconsistent precision report, unsupported firmware or a failed lighting check prevents activation. A valid live travel sample is optional for lighting.

The transport serializes changes with sensor reads. It rechecks the device, slot and previous raw settings before each edit. The only permitted write in this path is the main LED parameter. Two matching reads must confirm the result. An error stops further editing until you check the keyboard again. A write may have taken effect even if its confirmation failed.

Undo restores the previous seven parameter bytes, including any indexed colour and reserved RGB value associated with that index. Undo never writes an entire profile.

## R68 HE USB variants

Device ID 3650 identifies the R68 HE. Its nominal USB pair is `3151:502D`; units also exist on `3151:5029`. Both are admitted only with repeated matching identity responses and a supported vendor report interface. The live session keeps the actual USB pair, so changing between accepted variants still invalidates the connection. Lighting requires usage 2, V3–V5 firmware, a stable profile slot and matching lighting reads. R68 HE onboard editing is provided by its shared-controller adapter; see [R68 support](docs/r68-he.md).

The current [GearHub catalog](https://qmk.top/v4/supported-devices.json) lists the nominal pair and includes both vendor interfaces. Its [v4 driver](https://qmk.top/v4/js/index.2c52dd80.js) resolves positive firmware IDs by model ID after interface filtering. The [HallJoy R68 investigation](https://github.com/PashOK7/HallJoy/blob/main/docs/current/ATTACK_SHARK_R68_PRELOG_2026-09-24.md) independently records an R68 HE on `3151:5029` returning ID 3650 repeatedly. Opentility applies this as an explicit R68-only alias, not as a general bypass of USB matching.

## Manufacturer references

The source review used the GearHub v4 [device list](https://qmk.top/v4/supported-devices.json), [device and lighting registry](https://qmk.top/v4/js/index.0406f2f2.js), [module map](https://qmk.top/v4/js/adc55c07.js) and [RY5088 driver](https://qmk.top/v4/js/e28fba1a.js). The manufacturer can change build filenames. The [local registry](app/boards.js) records each model module filename and the exact vendor and product IDs. Each of the additional modules resolves to that same main LED driver.

- The RY5088 methods `getLightSetting` and `setLightSetting` use 0x87 and 0x07. The parameters are effect, four minus speed, brightness, combined option and colour mode, then red, green and blue. The GET checksum is at offset 7 and the SET checksum at offset 8. White encodes as FA FF FA.
- Layout K covers 40 additional revisions plus the six full-editor models. The other four use pe for 3221, Qi for 3743 and 3903, and QY for 3973. These definitions share effects 1–12 and 14–19. Qi and QY also offer a dedicated Off mode. QY omits direction options.
- The [X65 Pro 2938](https://qmk.top/v4/js/33a7429c.js), [X65 2942](https://qmk.top/v4/js/035b991b.js) and [X98 HE 2964](https://qmk.top/v4/js/f69dd134.js) modules override the colour table and swap fixed and rainbow flags. These are handled separately.

The implementation is in [attack-rgb.js](app/attack-rgb.js) and [device.js](app/device.js). Run `node --test tests/test-attack-rgb.cjs` from the repository root to exercise all 50 revisions with simulated WebHID devices. Tests cover indexed colours, wire flags, profile changes, faulty sensors, unavailable keymaps, stale identity, readback failures, undo and queued requests. The checks verify the implementation against the protocol. Physical keyboard behaviour and persistence across unplugging still need hands-on verification.
