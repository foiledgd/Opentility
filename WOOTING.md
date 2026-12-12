# Wooting analog input

Choose **Connect Keyboard**, select your Wooting device, then press a key when prompted. Opentility needs one valid input report to confirm that the analog interface is active. If the keyboard is missing, try a wired connection, check the analog SDK interface in Wootility and use a desktop browser with WebHID. Ordinary key testing still works through **Use any keyboard**.

**Key Tester** displays depth as a percentage of full input. In **Gamepad**, select Auto or Analog to use depth for sticks and triggers. On the web you can preview controller input. Virtual controller output requires the Windows app and its gamepad driver.

For temporary colours on compatible HE models, see [Wooting RGB](WOOTING-RGB.md). Lighting uses a separate USB interface.

The analog adapter listens for reports on the selected keyboard and retains the current key state in memory. It sends no feature reports, configuration commands or output reports. Adjust onboard settings in Wootility. Assigned keyboard usages follow the active profile, so remapped keys may appear under a different legend. The tester layout is an approximation. Media functions and other non-keyboard namespaces are ignored.

## Device recognition

These are the supported USB identifiers. The firmware must also expose an analog input collection. For vendor `31E3`, the last hexadecimal digit of each base product ID can be `0`, `1` or `2` depending on USB mode.

| Keyboard | Product ID with vendor 31E3 |
| --- | --- |
| Wooting One | 1100 |
| Wooting Two | 1200 |
| Two Lekker Edition | 1210 |
| Two HE | 1220, 1230 |
| 60HE | 1300, 1310 |
| 60HE+ | 1320 |
| 60HE v2 | 1340 |
| 80HE | 1400 |
| 80HE+ | 1410 |
| UwU, UwU RGB | 1500, 1510 |

Legacy One and Two use vendor `03EB` with product IDs `FF01` and `FF02` respectively and the v1 report format.

- Analog v1 on usage page `FF54` provides a 48-byte report with a big-endian keyboard usage and 8-bit input value per entry. The original One and Two apply the official SDK's 1.2 multiplier with clipping at 100%.
- Analog v2 on usage page `FF53` provides 64 bytes. Each four-byte entry carries a matrix position, key usage, packed flags and a 10-bit input value.
- Each report replaces the previous sample and can include up to 16 active assignments. Releasing a key clears it from the active set. The internal gamepad scale spans 0–400, with 400 equal to 100%. Neither format provides calibrated millimeters.

## Source references and checks

The [official analog SDK plugin](https://github.com/WootingKb/wooting-analog-sdk/blob/develop/wooting-analog-sdk/src/plugin/wooting.rs) defines interface identifiers and buffer lengths. The [device implementation](https://github.com/WootingKb/wooting-analog-sdk/blob/develop/wooting-analog-sdk/src/device.rs) describes both data formats and the legacy scale. The [official RGB SDK](https://github.com/WootingKb/wooting-rgb-sdk/blob/master/src/wooting-usb.c) lists model families and mode-specific product IDs.

Run `node --test tests/test-wooting.cjs tests/test-device.cjs` from the repository root. The tests simulate descriptors and input reports. They do not establish that every physical firmware and keyboard combination has been tested.
