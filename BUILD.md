# Opentility 7.2.1

Multi-brand keyboard configurator and Windows virtual controller. Read [START-HERE.txt](START-HERE.txt) for operation, setup, keyboard backup, and recovery. The Windows app uses Chromium's WebHID implementation. All UI assets are local.

## Support

- The general picker includes 412 models across 65 brands and a custom layout editor. Digital testing and software remapping work with ordinary key presses.
- [AULA WIN keyboards](docs/aula-win.md) use separate Standard and Pro/Max adapters with checked USB descriptors, model identity and settings reads. Selecting a layout never authorizes hardware changes.
- [VIA editing](VIA-HID.md) uses exact USB identifiers, a readable keymap and a verified protocol. The [index](VIA-DEFINITIONS.md) has 1,770 USB definitions, including 896 candidates for [RGB checks](VIA-LIGHTS.md). A user can also load a matching VIA JSON.
- [Wooting analog](WOOTING.md) supports 11 families. [Wooting HE lighting](WOOTING-RGB.md) and [USB LampArray](LAMP-ARRAY.md) apply temporary colours when the lighting interface passes its own checks.
- [Attack Shark lighting](ATTACK-RGB.md) and key travel are checked independently on 50 registered revisions. Six X68 HE, X68 Pro HE and R68 HE revisions can use the full editor after a verified read. See [R68 protocol and limits](docs/r68-he.md). The three wired X68 HE variants also verify zero slot and rate values, repeated sensor precision reports and blank thresholds on inactive actions.
- See [Compatibility.csv](Compatibility.csv), [catalog sources](Catalog-sources.md) and [protocol notes](Protocol-notes.txt). Firmware and USB mode determine which settings the app can edit.

## Build

Use Python 3.10+ to build the offline page. To build the Windows x64 launcher, put Zig 0.13.0 on PATH or set the ZIG environment variable to its executable. The icon is pre-rendered. No package installation is needed for the app build.

```sh
python build.py
python win/build.py
```

To build the Windows installer, install NSIS 3 and run:

```sh
python win/build_installer.py --app dist/Opentility.exe --output dist/Opentility-Setup.exe
```

Set `MAKENSIS` if the NSIS compiler is not on PATH, and `NSISDIR` if its support files were relocated. Setup installs per user in `%LOCALAPPDATA%\Programs\Opentility`, adds a Start menu shortcut, offers a desktop shortcut and registers an uninstaller. Upgrades use the same directory and ask the user to close a running app. Setup preserves browser profiles and does not run the bundled virtual-controller driver installer.

The output directory contains Opentility.html, Opentility.exe and, after the NSIS build, Opentility-Setup.exe. The EXE embeds the page, controller library and driver installer. The standalone HTML supports keyboard configuration and gamepad preview. Preset packs can be imported separately. No personal presets are included in this source tree. Generating the compatibility table separately uses Node.js.

```sh
node compatibility.cjs
```

The VIA index is bundled. To rebuild it from the pinned registry, follow [VIA definitions](VIA-DEFINITIONS.md). Copy the resulting `app/via-definitions.js` to `site/web/` before building the web editor.

## Web app

The public editor runs at [opentility.kamiliscool.com](https://opentility.kamiliscool.com/). The [legacy address](https://attackting.kamiliscool.com/?legacy=1) keeps the previous browser storage accessible for export. [Transfer instructions](win/UPGRADING.md) cover the browser and Windows app.

Use Node 22.13+ in `site/`: run `npm run install:ci`, `npm run build`, then `node --test tests/*.cjs tests/*.mjs`. See [web setup](site/README.md) for local development and database setup. The web source uses Vinext and a Cloudflare Worker with D1. It contains no production database or account credentials.

The browser and desktop builds each have a complete source tree. Shared feature modules in `app/` and `site/web/` must stay in sync. The web build has separate browser boot, gallery routing and static asset loading. It omits gamepad and software-shortcut interfaces, the Windows launcher, OBS socket and update service. Existing gamepad and shortcut data remains portable in backups. Onboard hardware assignments remain available after device verification. The offline page uses assets embedded by `build.py`. A new version needs both the Windows resource and the version constant in `site/scripts/build-browser.mjs` updated.

## Publishing a Windows update

1. Set FILEVERSION, PRODUCTVERSION, FileVersion and ProductVersion in `win/app.rc` to the new version. Use a zero fourth component for the numeric Windows fields. Rebuild the offline page, native app and installer.
2. Commit the matching source. Publish a stable GitHub release in `foiledgd/Opentility`, mark it latest and use a matching numeric tag such as `V7.2.1` or `v7.2.1`. Add release notes and attach both `Opentility-Setup.exe` and `Opentility.exe` directly. The installer is the default download; the portable asset remains required by installed updaters. Keep the repository public so installed clients can check for updates.
3. The startup check uses the fixed GitHub repository ID, with a repository-name fallback for a missing or moved endpoint. The update prompt checks only the latest stable release. Installation requires an exact asset name, matching download location, a GitHub SHA-256 digest and a matching Opentility x64 GUI executable. For other cases the prompt links to the release.
4. Test the release on Windows from a previous updater-enabled installation. Verify the prompt and its cancellation path, then check replacement, the backup, restart, retained preferences and the displayed version after the window reloads. Exercise Restart now and manual-reopen recovery if the first restart fails. The v5.0 launcher has no updater.

## Accounts and Community

The [account guide](ACCOUNTS.md) covers direct sign-in, upgrades from 6.2 and manual backups. The web and Windows apps use the same account API. A self-hosted Worker supports username and password accounts after database migration. Guest mode remains available.

- `app/vault.js` uses the Web Crypto API. The login identifier is a domain-separated SHA-256 digest of the lowercase username. The device derives key material from the password with PBKDF2-HMAC-SHA256 (600,000 iterations, 16-byte random salt). HKDF separates the access proof from the key that protects the account keys. AES-256-GCM protects the keys and encrypts each new backup. The client signs authenticated requests with ECDSA P-256.
- `site/lib/accounts.mjs` handles account requests at `/api/account`. The server retains backup metadata including profile count and time. A password change replaces the signing key and preserves the backup key. Requests signed with the old key then fail verification.
- Remembered sign-in lasts 30 days. The browser stores an encrypted vault and a non-extractable Web Crypto key in IndexedDB, never the password or password proof. Startup validates the account; a temporary network failure retains the record for retry. Sign out removes it.
- `app/cloud-profiles.js` validates a workspace of up to 1,500,000 bytes and 150 profiles. Restore merges keyboard profiles, replaces gamepad maps and supported preferences, and keeps the selected keyboard. It performs no USB writes.
- Signed-in posts carry the public Community name. Guest posts retain their original identity. Private backups can contain macros and software remaps. The public preset service excludes both.

The Windows build embeds the entire desktop client. The separate public [Opentility Community service](https://opentility.kamiliscool.com) stores shared settings. The [portable web source](site/README.md) includes the public browser editor, a Worker entry point, schema, migrations, and service tests. Both galleries read the same public feed at `/api/presets?page=1`. Public entries are ordered by descending post number. The service returns up to 30 items per page, a pagination flag and server time. Earlier saved GitHub presets remain available as local copies. Only app updates use GitHub.

When a guest publishes, likes or reports a post, `app/community-feed.js` uses an automatically generated P-256 key pair in IndexedDB. The private key is nonextractable and stays in the local app profile. The public key fingerprint gives posts a guest ID. Writes carry a signature over the action, time, random nonce and preset or post number. The server verifies the full signing identity for removals, enforces burst limits and rejects duplicate payloads. Three distinct reports can hide a post. The guest key cannot be restored from exported keyboard profiles.

The client and server validate the public v1 settings with `app/preset-schema.js`. The editor performs its own checks in `app/community-data.js`. Macros, remaps, USB metadata and device commands cannot be included. Only explicit Apply lighting goes through the lighting edit path. A shared keyboard preset is imported as a new local profile before it can be selected. Offline codes contain a bounded UTF-8 preset encoded with optional gzip and base64url. Anyone with a code can read it. Code import also recognizes earlier v1 GitHub blocks.

### Support and management

`app/support.js` posts bounded requests to `/api/support` without requiring sign-in. `site/lib/support.mjs` saves each request before attempting notification and deduplicates unchanged retries by request ID. Optional diagnostics contain only app version, platform, keyboard name and firmware. Support messages are private to the manager but are not encrypted account backups.

`app/manager.js` uses the signed account API. `site/lib/moderation.mjs` verifies every manager operation against the server-only `OPENTILITY_MANAGER_OWNER` identity; public names never grant access. Removal and bans are reversible, reports can be dismissed, and mutations require a reason recorded in the audit table. Bans cover signed-in and guest Community actions while preserving private backups. The manager inbox can read, close and reopen support requests.

Apply `site/drizzle/0004_spicy_malcolm_colcord.sql` after the existing migrations. Configure the manager identity and email destination in the hosting environment, never in public source. [Support email setup](site/SUPPORT-EMAIL.md) covers activation and provider settings. `queued` means saved without confirmed email submission, `failed` means notification could not be confirmed, and `emailed` means the provider accepted it—not that inbox delivery was verified. Tickets remain in the manager inbox in every case.

The Windows update worker runs on request after the startup check. It uses WinHTTP for the fixed GitHub release asset and permits only a redirect to this repository's GitHub asset directory. A writable folder is required. Successful replacement keeps the old file as a uniquely named .bak. The SHA-256 check relies on the repository's release metadata. The application is unsigned. Keep publishing credentials secure.

## Design

- `app/usb-picker.js` requests a device in response to a user gesture. `app/capabilities.js` reports available features from the last successful read. A layout name alone cannot authorize USB writes.
- `app/hardware.js` handles verified lighting and selects the VIA editor when a matching raw HID interface is available. `app/attack-rgb.js`, `app/wooting-rgb.js` and `app/lamp-array.js` implement their respective protocols.
- `app/via-hid.js` verifies the connected keyboard, reads layers and checks individual writes. `app/via-editor.js` offers assignments, backup and undo. `app/via-lights.js` checks each declared channel before enabling controls.
- `app/remap.js` stages binding previews and links local profiles to a separate shared map. `app/picker.js` provides editable shortcuts, glyphs and hotkey definitions. The normal profile and workspace exports carry assigned values. Imported profiles are independent copies.
- `app/companion.js` encodes reviewed Windows actions. `win/hostactions.h` registers specific hotkeys for the active session, validates fields and enforces F12 and heartbeat stops. `app/obs.js` handles the optional loopback OBS connection. See [Windows actions](win/REMAPPING.md).
- `app/flames.js` computes the software preview. Freezing a frame uses existing per-key editing.

- app/boards.js and app/catalog.js define device capabilities and picker entries. app/shell.js handles detection, preferences, workspace transfers and diagnostics. app/universal.js displays sensor data and digital key tests.
- app/device.js serializes reports, checks identity, normalizes modifier layouts and verifies affected settings after writes. app/extras.js protects reserved Fn positions and unknown macros. It handles shared RGB and macro data.
- app/brands.js joins the digital catalog and saved custom layouts. app/via.js parses selected JSON layouts locally. app/universal.js supplies the editable digital tester. Run `node compatibility.cjs` to regenerate the support table after a catalog change. Keep the expected counts in the generator current.
- app/model.js owns the editable keyboard layout and local profiles. Distances use hundredths of a millimetre. The local storage key is retained for compatibility with X68 Utility. app/sync.js groups edits, checks for external changes, backs up readable data, and pauses if verification fails.
- app/views.js, app/actions.js and app/studio.js handle navigation and the keyboard editor. app/advanced.js, app/lighting.js and app/macros.js contain the action, lighting and recording editors. app/advanced-presets.js plans reviewable Quick setups, protects existing assignments and applies through one normal undoable edit.
- app/gear.js manages the 430 ms hold, settings preview and drop interaction. app/clonekey.js checks compatibility and stale state before sending one reversible edit through the normal queue. Dynamic Keystroke thresholds, macros, remaps, switch type and paired actions are protected.
- app/presets.js imports selectable keyboard and controller presets from optional JSON files. It migrates previously edited presets and removes untouched v4 factory copies. An import does not write hardware.
- app/padmath.js maps input into normalized controller reports. app/gamepad.js handles preview, presets and the controller session. app/pad3d.js draws the interactive controller.
- win/launcher.c and win/http.h serve the embedded page on 127.0.0.1 port 56868. win/padroute.h accepts a limited set of local numeric controller commands with a per-launch token. Only the Chromium page uses WebHID. The launcher never takes arbitrary HID commands.
- win/gamepad.h creates the selected Xbox 360 or DualShock 4 target only on request. It converts the internal XInput-shaped report to the SDK's 10-byte DS4 report with neutral HAT 8, centred sticks and inverted Y axes. Digital mode samples assigned Windows virtual keys and F12. Analog mode sends normalized travel reports from the page. Stale analog reports return to neutral after 300 ms. A five-second watchdog, window closure and F12 stop controller output. Digital inputs can come from multiple keyboards. The app leaves ordinary keyboard input enabled.
- Profiles and gamepad settings stay local unless the user exports or backs them up. Hardware restore points stay local.
- app/changelog.js reads up to 30 public GitHub releases, escapes their notes and offers search and channel filters. Included notes remain available offline. It cannot supply executable download endpoints; installation stays in the native verified updater.

**Settings → Appearance → App name** is a display preference for Opentility or Auratility. It does not change service origins, account identities, storage keys or the Windows installation path.

## RGB, profiles and Input Lab

On interfaces with the full colour editor, lighting settings save onboard. A local history keyed by profile, or by device revision and onboard slot, restores the last values of each preset. The keyboard receives the selected effect only. app/gradient.js renders local previews and commits a zone through one normal per-key edit. app/transfer.js compares source settings with the active profile before merging selected groups. app/lab.js uses focused input events for overlap, gap and tap statistics. The comparison options in Input Lab have no effect on games.

Analog gamepad mode includes an optional deeper-key rule for opposing sticks and D-pad controls. It compares real travel for each active pair with a 0.03 mm neutral band. Only the virtual gamepad receives the result.

## Multiple Snappy Tappy pairs

`app/advanced.js` manages symmetric, disjoint pairs in the existing per-key `advanced` profile field. Adding, updating or removing one pair preserves the others. Each key can have one partner; reserved keys and conflicting advanced actions remain protected. The active-pair preview evaluates each pair independently from focused keyboard events. Previewing never writes to a device. Native settings still pass through the normal compatibility check, live-save queue, readback verification and undo path.

## Mouse receiver routing

Supported LIGHTSPEED receiver interfaces are read before a paired mouse is selected. Configuration requires a verified paired identity and device-reported HID++ features. Receiver reads and settings remain serialized; no pairing, firmware or receiver-memory commands are provided. Treat the receiver as transport, not as evidence that every paired model exposes DPI, polling or lighting. The eight eligible receiver PIDs are `c539/c53a/c53d/c53f/c541/c545/c547/c54d` under vendor `046d`. Discovery scans only the reported capacity, capped at six slots. Mouse identity is rechecked before edits, refreshes and lighting cleanup. UnifiedBattery `0x1004` uses its exact-percentage capability bit; otherwise only supported coarse levels are returned. The adapter does not implement extended DPI `0x2202`, high-rate polling `0x8061` or alternate lighting `0x8071`. Tests use simulated receiver reports; physical receiver/mouse testing is still required. See [mouse protocols](MOUSE-PROTOCOLS.md).

## Desktop-only controller and software features

From 6.8, the published web editor excludes the gamepad page, helper connection and software-shortcut controls. Keep platform-specific navigation and action guards separate from the shared hardware editor. Restoring an old browser launch page must return to a supported web page. Existing gamepad maps and software bindings stay in backup formats for migration to the Windows app; importing them never starts output.

The Windows app retains its 3D gamepad, Xbox 360/DS4 output and reviewed keyboard/mouse software actions. Legacy bridge source remains for compatibility, but the current web build does not expose a helper session. The native token and controller commands remain restricted to the local app. See [Windows gamepad setup](WEB-GAMEPAD.md).

## Keyboard and gamepad rendering

The keyboard editor uses flat HTML buttons. The live switch is the earlier SVG from app/assets.js. RGB Settings and Quick Settings share the same per-key renderer in app/lighting.js. The colours and motion are simulations. No keyboard CAD viewer or 2D controller is included.

- [Controller credits](app/models/models-NOTICE.txt) document the source and adaptations. app/pad3d.js handles interaction with the 3D mesh. The software renderer in app/soft-pad.js draws the same mesh if WebGL 2 is unavailable.
- app/models/pad.glb is the artist's Xbox mesh with articulation by Garrett Johnson. Attribution and the license link are in the notice and in Help. It remains the control preview for both output types; PS4 mode changes binding labels and native reports, not the mesh.
- app/vendor/viewer.min.js bundles Three.js r171 and GLTFLoader under the included MIT notice. To rebuild only that dependency, run the following commands in an empty directory with a copy of app/vendor/viewer-entry.mjs and place the resulting viewer.min.js back under app/vendor.

```sh
npm install --no-save three@0.171.0 esbuild@0.25.5
npx esbuild viewer-entry.mjs --format=iife --bundle --minify --outfile=viewer.min.js
```

## Embedded Windows gamepad components

The native x64 ViGEmClient.dll is an unmodified binary from [Nefarius.ViGEm.Client 1.21.256](https://www.nuget.org/packages/Nefarius.ViGEm.Client/1.21.256). It is the x64 resource in lib/netstandard2.0/Nefarius.ViGEm.Client.dll at byte offset 112596 with length 141312. The Windows launcher loads the bundled client on a driver check or output request. Its license is in win/lib/ViGEmClient-LICENSE.txt. Additional notices appear in app/credits.txt, app/OFL.txt and Help.

- NuGet archive SHA-256 `ff460031b33e0882cd1166fe2d072d0fe97578480c61ed85dccfa6c930fdb55e`
- Native library SHA-256 `00303f99e1968d523fbd08a7c691d60d145b7335059ec593947841d124c10875`

The EXE contains the [official ViGEmBus 1.22.0 installer](https://github.com/nefarius/ViGEmBus/releases/tag/v1.22.0). Its developer has [retired the project](https://docs.nefarius.at/projects/ViGEm/End-of-Life/). Windows requires a system driver for virtual gamepad output. Gamepad > Setup checks for a working installation. Install ViGEmBus launches the interactive installer with administrator approval. No installer runs at startup. The client and bus license files are in win/lib.

The existing client exports `vigem_target_ds4_alloc` and `vigem_target_ds4_update`; PS4 uses those functions without replacing the bundled driver. Standard buttons, sticks and triggers are supported. Touchpad, gyro, adaptive triggers and feedback are not implemented. ViGEm has no DualSense target, so the PS5 selector remains disabled.

- Installer SHA-256 `89220a7865076b342892f98865f3499fb7c4cfd673159e89d352c360fd014c6a`
- [Microsoft package manifest](https://github.com/microsoft/winget-pkgs/blob/master/manifests/v/ViGEm/ViGEmBus/1.22.0/ViGEm.ViGEmBus.installer.yaml)

win/build.py verifies both payloads and embeds them as resources 102 and 103. win/bundle.h extracts only the requested file into a unique local user folder, checks the bytes against a pinned SHA-256 and holds a read lock during use. The installer runs as a separate process. Temporary files are removed on normal shutdown or after setup. win/driver.h handles setup and status. Commands 7 and 8 are the status check and installation request. They use the same loopback session checks as the controller. The launcher is unsigned. The included installer retains its upstream signature.

## Windows tools

`win/workspace-core.h` validates bounded local commands, owner leases and event revisions. `win/workspace-native.h` supplies the Windows tray, quick panel, foreground executable lookup and click-through overlay. The Windows build links `gdi32` for overlay rendering. `app/workspace-core.js` and `app/workspace-windows.js` implement reviewed game-profile activation and restoration; these modules are excluded from the web build.

Foreground detection returns only the executable basename to the local client. Overlay state is live, not recorded. The native workspace test exercises parsing, lease expiry, event revisions and pause/resume ordering with simulated Windows calls. Verify the actual overlay, tray, foreground transitions and F12 on Windows before claiming runtime validation.

## Verification

After building both targets, run `python3 tests/test-accounts-ui.py` from the repository root with Python Playwright and Chromium. Use a disposable local account and a test database. Keep real credentials and production data out of tests.

Before release, create an account in one client and sign in from the other. Back up a test profile, restore it, change the password and check that the earlier session loses access on its next request. Confirm the backup still opens with the new login. Check guest publishing separately. Test an upgrade using a signed-in 6.2 browser session and an existing backup.

Import tests use a synthetic sample in `tests/fixture.json`. The legacy preset migration check also runs if you supply the original optional `Extras/Geometry-Dash.json` locally.

Build both targets first. Use a modern Node.js version, Python Playwright with Chromium, and a C11 compiler. The optional CHROMIUM environment variable sets the browser executable. Run the bus and desktop bridge tests sequentially on Linux with TCP port 56868 available.

```sh
node --test tests/test-*.cjs
python tests/test-installer.py
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-hostactions.c -lm -o test-actions
./test-actions
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-workspace.c -lm -o test-workspace
./test-workspace
python tests/test-hardware.py
python tests/test-via-editor.py
python tests/test-x68-connect.py
python tests/test-brands.py
python tests/test-remap.py
python tests/test-picker.py
python tests/test-flames.py
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-gamepad.c -lm -o test-pad
./test-pad
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-pad-owner.c -lm -o test-pad-owner
./test-pad-owner
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-driver.c -lm -o test-driver
./test-driver
cc -std=c11 -O2 -Wall -Wextra -Werror tests/test-native-update.c -lm -o test-update
./test-update dist/Opentility.exe
python tests/test-updates.py
python tests/test-community.py
python tests/test-codes.py
python tests/test-motion.py
python tests/test-ui.py
python tests/test-gear.py
python tests/test-gear-live.py
python tests/test-presets.py
python tests/test-bus.py
python tests/test-desktop.py
python tests/test-lighting.py
python tests/test-effects.py
python tests/test-gradient.py
python tests/test-models.py
python tests/test-transfer.py
python tests/test-lab.py
```

On Linux, `bash tests/all.sh` runs these checks, including native bridge simulations, and writes the logs to a temporary directory. Run it after building the HTML and EXE. The tests require exclusive use of loopback port 56868.

The model test uses Chromium with SwiftShader for WebGL 2 and a second run with WebGL disabled. The USB simulation checks pairing, readback, protected fields, travel scaling, profile changes, pair preservation, remapping, advanced actions, macros, RGB, undo, queued writes and recovery. The desktop test extracts the exact embedded page and uses the launcher protocol with a simulated controller client. Native DS4 tests cover report layout, every D-pad state, button mapping, axis endpoints, target changes and neutral release. Web tests verify capability negotiation and rejection by older helpers. These tests do not validate real keyboard firmware, Windows execution, driver installation, game support or input latency.

For a physical check, compare the reported features with the hardware. Confirm that connecting leaves settings unchanged. Test one reversible change at a time and restore its original value. On VIA, export the original keymap before editing. On Attack Shark, read the profile again after saving. On Wooting HE and LampArray, verify that **Restore device lighting** returns control to the keyboard. Check controller input in `joy.cpl` and confirm that F12 stops output.
