# Wooting HE lighting

When the keyboard exposes its configuration interface and the checks pass, Opentility can apply temporary colours to one or more SDK positions. This feature uses a different USB collection from the [analog reader](WOOTING.md). A working analog connection by itself cannot show whether the lighting interface is available.

Use a wired connection in desktop Chrome or Edge, close other keyboard utilities and choose the Wooting keyboard. If the configuration interface is absent or the device declines a request, check SDK access in Wootility. Leave Opentility running to keep the overrides. To return to the keyboard's own effects, reset the colour overrides or disconnect in the app. If the browser closes before releasing control, reconnect the keyboard.

## What qualifies

The adapter checks vendor `31E3` and the following product ID families. The final digit can be 0, 1 or 2, depending on the USB mode.

| Family | Base product ID |
| --- | --- |
| Two HE | 1220, 1230 |
| 60HE | 1300, 1310 |
| 60HE+ | 1320 |
| 60HE v2 | 1340 |
| 80HE | 1400 |
| 80HE+ | 1410 |

The configuration collection must expose supported feature and input reports on usage page `1337` or `FF55`. The check requests the device configuration using feature 19 and checks the reply header, status and layout. On the multi-report interface it also reads the RGB profile core for the first slot using feature 50 and checks the response envelope. Older single-report firmware relies on the known SDK family and configuration response. The keyboard can still decline colour commands. No lighting mode or colour change is requested during inspection.

## Edits and limits

The first edit requests SDK colour control with command 33. The editor sends command 30 for each selected matrix address and waits for a successful reply before sending the next one. Command 32 releases the overrides. No command saves a profile or modifies actuation, firmware or key bindings. The keyboard reports acceptance, with no independent visual confirmation. Whole-board colour changes may appear progressively.

Positions use the SDK diagram, cropped by model, with ANSI and ISO key differences. They represent the SDK matrix rather than a measured LED inventory. Nonstandard keys, split spacebars, regional variants, light bars and alternate legends may differ. The currently supported set excludes the legacy One and Two, original Lekker Edition and UwU.

## Protocol references and tests

- Wooting's [RGB SDK](https://github.com/WootingKb/wooting-rgb-sdk), [matrix drawing](https://github.com/WootingKb/wooting-rgb-sdk/blob/main/resources/keyboard-matrix-rows-columns.png), [USB constants](https://github.com/WootingKb/wooting-rgb-sdk/blob/main/src/wooting-usb.h), [transports and models](https://github.com/WootingKb/wooting-rgb-sdk/blob/main/src/wooting-usb.c) and [direct colour operations](https://github.com/WootingKb/wooting-rgb-sdk/blob/main/src/wooting-rgb-sdk.c)
- Community documentation for [configuration replies](https://github.com/clemenscodes/wootswitch/blob/main/docs/hid-protocol.md) and the [ARM RGB profile core](https://github.com/OpenMouse-Project/keyboard-protocol/blob/main/docs/wooting-support.md)

Run `node --test tests/test-wooting-rgb.cjs tests/test-wooting.cjs`. The checks use synthetic reports. No physical Wooting keyboard or firmware revision was available for confirmation.
