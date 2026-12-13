# AULA WIN KB2 configuration adapter

Opentility implements a bounded KB2 configuration transport for WIN60 HE Pro/Max and WIN68 HE Pro/Max/Ultra. It does not reuse Attack Shark commands. Exact USB interface, protocol response, returned product name, physical key matrix and settings reads must agree before controls become available.

## Evidence

- AULA official driver announcement: https://www.aulastar.com/announcement/424.html
- AULA edition-specific driver page: https://aulakeyboard.com/download/aula-win60-68-he-driver/
- Current Pro/Max client: https://magnet.aulastar.com/
- Examined public client: `https://magnet.aulastar.com/assets/index-C7aUVaaC.js`, retrieved 2026-12-13; SHA-256 `636245fe485fa9dddc74b2ecc3b3779a1c83848174de9ecbef9ce17084004d05`.
- SparkLink protocol command documentation: https://sparklinkplayjoy.github.io/keyboard-docs/keyboard/type.html
- Independent hardware evidence for WIN60 HE MAX `1CA2:1902`, protocol 1.0.9: https://github.com/PrimeBuild-pc/aula-win60he-tool/blob/main/docs/DEVELOPMENT.md

This implementation was written from public packet-format facts. The vendor application and SDK are not bundled. Automated fixtures are synthetic; Opentility has not physically tested these models, optical LED output, USB polling frequency or settings retention after power loss. Independent upstream evidence is not a substitute for testing Opentility on hardware.

## Detection and supported revisions

The official client's allowlist contains vendor `1CA2`, products `1901` through `190B`. These are candidate controllers, not a model mapping. Opentility opens only vendor usage `FFA0:0001`, with 64-byte input and output reports, report ID zero. Bootloader usage `FFB0` is excluded.

The controller must answer the model query with `WIN 60 HE PRO`, `WIN 60 HE MAX`, `WIN 68 HE PRO`, `WIN 68 HE MAX` or `WIN 68 HE ULTRA` (optional AULA prefix and spacing are accepted). Its physical matrix must contain 61 or 68 unique known keyboard usages, including the expected movement and Fn keys. Product labels alone never authorize writes.

The initial supported protocol range is **KB2 1.0.7–1.0.9**. Unknown protocols remain unavailable for editing. Other vendor/controller revisions, including Sayo `8089:0009`, do not use this adapter. A matching catalog name does not promise every hardware revision is supported.

## Wire format

Reports have 64 bytes. Bytes 0–3 hold `5C`, payload length, command, checksum. The checksum is the low byte of `35 + header + length + command + last payload byte`. Responses set the command's high bit. Only checksummed responses matching the pending request, operation and requested register addresses are accepted; timeouts and invalid responses stop writes until reconnect.

| Operation | Command | Payload |
| --- | --- | --- |
| Session synchronization | `01` | `01 02 03 04 FF FF` |
| Protocol/name/profile/polling query | `00` | subcommand, `FF FF`; subcommands `01`, `26`, `70`, `50` |
| Save parameters | `00` | `02 FF FF`; expected ACK begins `00 02 FF FF` |
| Physical matrix | `2B` | `00`, first row, second row; two 21-column rows returned |
| Key registers | `23` | read/write byte, repeated key ID, column, little-endian value |
| Global thresholds | `29` | read flag and reserved fields; thresholds at payload offsets 3, 5, 7 |
| Main lighting | `18` | read/write flag and palette/settings block |

Key columns 0 and 1 are main/Fn bindings; 4 is actuation; 8 holds trigger mode in the upper nibble and advanced mode in the lower nibble; 20/21 are Rapid Trigger press/release; 22/23 are top/bottom dead zones. Distances are microns (`mm × 1000`). Fn assignments and unsupported advanced modes are protected. Existing SOCD flags are preserved when changing thresholds; this adapter does not create or remove SOCD pairs.

Settings edits are serialized, preflighted against current registers and profile, written in batches of at most 12 register entries, explicitly saved, and read back. The profile is checked before batches, saving and final completion. A partial write, negative save ACK, malformed readback or profile change prevents later queued edits.

Main RGB uses seven BGRA palette entries beginning at payload offset 5. Flags at 37 contain on/off, direction and performance mode, followed by brightness 38, effect 39, speed 40, sleep 41, static palette index 42 and (protocol 1.0.9) dynamic palette index 43. Only the requested values change; unrelated flags and palette entries are retained. Brightness/speed are 0–4. Effect 0 is static, 1–20 are animated, 21 is custom per-key. Editing a uniform color while custom mode is active switches to static. Protocol 1.0.7/1.0.8 cannot select a custom animated-effect color; use static mode to change color. Index 7 means rainbow; choosing a literal RGB color selects palette slot zero.

## Limits and deliberate exclusions

Actuation is 0.1–3.4 mm. Pro uses 0.02 mm steps; Max 0.01 mm; Ultra 0.001 mm. The Pro adapter conservatively retains 0.02 mm steps even with Beast Mode. Rapid Trigger minimum is at least 0.01 mm and uses the model step; dead zones are bounded to 0–1 mm.

Polling is read-only. Independent real-device evidence shows that writing the polling command can restart USB even if the setting is unchanged. Profile changes, advanced actions, macros, custom per-key RGB, switch calibration, factory reset, firmware and bootloader commands are not implemented. Use the manufacturer's tool for those operations.

Run `node --test tests/test-aula-pro.cjs` in the website tree or desktop source root. Fixtures check exact descriptors, safe queries, supported variants, register addressing, palette flags, protected keys, concurrent edits, profile changes, malformed replies and explicit-save/readback failures.
