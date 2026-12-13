# AULA WIN Standard protocol scope

Opentility 7.1.0 implements an original WebHID adapter for the W669-based
AULA WIN60 HE and WIN68 HE Standard. It does not reuse the Attack Shark
transport, and does not select a driver from a marketing name alone.

## Identity

The configuration collection must report USB `2E3C:C365`, usage page
`FF1B`, usage `0091`, and input/output report `1` with exactly 63 body
bytes in each direction. Command `0D` must identify a `W669` platform,
manufacturer code `SI`, and one of these model codes:

| Device model code | Physical keyboard |
| --- | --- |
| SI2825HEARGB, SI2825KZHEARGB | WIN60 HE, 61 keys |
| SI2828HEARGB, SI2828KZHEARGB | WIN68 HE, 68 keys |

Other products sharing those USB IDs are rejected. Other WIN revisions,
including Pro/Max, use separate protocols and cannot enter this adapter.

## Implemented operations

All offsets below refer to the 63-byte body without its report ID.

| Operation | Request and response |
| --- | --- |
| Model/firmware | `0D`; response index `[3]=0`, length `[4]`, ASCII at `[5]` |
| Capabilities | `01`; response length 17; high-precision flag is bit 0 at `[18]` |
| Lighting capabilities | `0A`; response payload contains effect bytes followed by `A5 5A`, maximum speed, maximum brightness |
| Read lighting | `07 01`; response has 12 bytes at `[5]`: effect, brightness, speed, RGB, second RGB, direction, rainbow, inverse power |
| Write lighting | If the device advertises rhythm support, send `17 00 00 00 02 00 00` and require its acknowledgement to leave music mode. Then `07 00 00 00 0E` and the lighting values; read `07 01` again to verify |
| Travel range | `21 00 00 00 18 04`; the returned unit/range are decoded before editing |
| Read one key | `21 00 00 00 18 05 row column`; response subtype 5 echoes row/column at `[15:17]` |
| Write key thresholds | `21 00 00 00 18 mode`, followed by 22-column key bitmask and threshold bytes; modes 0/12/13 mean fixed/shared RT/split RT |

Matrix addresses use `row * 22 + column`. WIN60 and WIN68 have different
right-side and modifier positions. A write selects only explicit physical
keys and then reads each selected key back. Fn and keys using other advanced
modes are not editable through this adapter.

The returned range determines millimetre steps, minimum and maximum travel.
The observed WIN60 response gives 0.01 mm units and 0.08–3.40 mm actuation.
Those numbers are not forced onto a device that reports another valid range.
A fixed-mode edit preserves the stored RT intervals. Enabling or disabling
RT does not change unselected keys.

Lighting edits preserve the device's secondary colour, power byte and unrelated fields.
Power switching is not exposed; the capture does not verify that operation.
Only known effect IDs present in its capability response are offered.
Custom per-key colour slot mode 10 is left intact until the user chooses a
supported firmware effect; this release does not rewrite the custom table.

No firmware flashing, calibration, factory reset, polling-rate change,
key remapping, SOCD, macro or per-key RGB writes are exposed by this adapter.
These are not claims that the keyboard lacks those features: the controls
remain unavailable until their own safe read/write/readback paths exist.

## Verification and persistence

Connection performs settings reads only. User edits immediately send the
vendor settings operation and require matching readback before success.
Readback failure or transport timeout blocks further writes until reconnect.
This checks the values reported by firmware, not a physical power-cycle test.

The JavaScript tests use synthetic HID devices and cover identity rejection,
wire addressing, settings preservation, unknown-mode blocking and mismatched
readback. No physical WIN keyboard was attached during Opentility validation.

## Interoperability evidence

The public owner-recorded WIN60 capture, Aether-HE protocol descriptions and
WIN68 physical-layout corroboration were consulted as protocol facts. No
third-party driver, firmware, SDK or application source is bundled in this
adapter. The implementation and tests are original Opentility code.

- [AULA's Standard / Pro / Max driver announcement](https://www.aulastar.com/announcement/424.html)
- [Public WIN60 USB capture](https://github.com/MrWhosNexus/Aether-HE/blob/f38e69a723685a24b335e76d9049f73508e3512d/docs/context/hed-aulacn-raw/webhid-capture-win60.json)
- [Protocol observations](https://github.com/MrWhosNexus/Aether-HE/blob/f38e69a723685a24b335e76d9049f73508e3512d/protocol.py)
- [Model and revision evidence](https://github.com/MrWhosNexus/Aether-HE/blob/f38e69a723685a24b335e76d9049f73508e3512d/data/board_registry.json)
