# Opentility web app

Keyboard and mouse testing, customizable profiles, compatible device settings, community presets and optional accounts. The [web app](https://opentility.kamiliscool.com/) provides hardware editing and input testing. Gamepad and software shortcuts are exclusive to the Windows app. Hardware controls are enabled only after the device passes the relevant capability check.

[Website](https://kamiliscool.com/) · [Windows 7.1.1](https://opentility.kamiliscool.com/downloads/Opentility-7.1.1-Setup.exe) · [Complete source ZIP](https://opentility.kamiliscool.com/downloads/Opentility-7.1.1-Repo.zip)

## New in 7.1.1: Faster support requests

Support shows a receipt after the request is saved, without waiting for the email provider. The saved request stays in the manager inbox while email forwarding is checked separately. Provider acceptance is not proof of inbox delivery; unavailable or unconfirmed forwarding is shown separately from a saved request.

## AULA WIN keyboards

WIN60 HE and WIN68 HE now have dedicated controls in both the web and Windows apps. Standard and Pro/Max controllers use separate drivers. Connect the keyboard to check its identity, protocol and readable settings before editing.

| AULA WIN controller | Controls after a successful check |
| --- | --- |
| WIN60 / WIN68 Standard | Per-key actuation, Rapid Trigger, firmware RGB effects, colour, brightness and speed. |
| WIN60 / WIN68 Pro and Max; WIN68 Ultra with the supported KB2 controller | Per-key actuation, Rapid Trigger, top and bottom dead zones, base/Fn standard-key remapping, and RGB effects, colour, brightness and speed. |

Edits save live and are read back. KB2 also acknowledges its memory-save command. On KB2 1.0.7/1.0.8, custom colour is available in Static mode; animated colours follow the firmware. AULA polling changes, macros, Snap Tap, firmware flashing and calibration are not included; unsupported controls stay disabled. Physical keyboard writes and power-cycle persistence have not been tested here.

The picker includes Standard, Pro and Max editions plus WIN68 HE Ultra. Standard, Pro and Max use their own 2D key layouts; the Ultra offline tester remains approximate. Selecting a model changes the local tester; it does not grant hardware access. See [AULA WIN support and limits](desktop/docs/aula-win.md).

## Mouse and Windows tools

| Feature | Where it works |
| --- | --- |
| Game profiles | Windows: reviewed mouse settings follow an exact foreground executable. Re-enable after restart. |
| Input overlay | Windows: optional click-through movement-key and mouse-button display, with size, opacity and corner controls. |
| Tray and quick panel | Windows: select profiles or supported DPI stages, show the app, toggle the overlay, pause or exit. F12 stops software output. |
| DPI stages | Web and Windows: two to eight local stages per profile; device application requires a verified DPI capability. |
| Mouse Lab | Web and Windows: recent input timing, fast re-press and scroll observations; not a switch-fault or USB polling test. |
| RGB studio | Web and Windows: reported zones, colours, brightness and palettes. Temporary supported interfaces add Breathe, Colour cycle and optional keyboard sync. |
| Profile history | Web and Windows: compare bounded local versions and restore an unselected copy without programming hardware. |

Animated mouse lighting requires restorable Logitech HID++ `0x8070` or LampArray control. Keyboard animation sync requires keyboard LampArray; Wooting supports solid-colour sync. Razer lighting remains static because its commands may persist and colour cannot be read back. Effects require an explicit start. Unsupported controls stay disabled.

## Run locally

Use Node.js 22.13 or newer. From this directory:

```sh
npm run install:ci
npm run build
npm run dev
```

Open the localhost URL printed by the server. The development server and build run `scripts/build-browser.mjs` first to assemble the editor assets. Restart development after editing `web/` files. `npm start` previews the built Worker locally; it does not publish it.

The editor works without accounts or a database connection. Accounts and community presets require the local D1 schema described below. USB pairing needs desktop Chrome or Edge and a secure context such as localhost or HTTPS. **Use any keyboard** tests ordinary keys without USB pairing.

**Mouse** provides button, wheel and movement testing, customizable local profiles and a sensitivity calculator for any brand. The flat 2D diagram highlights button presses and wheel direction, with symmetric, ergonomic and compact profile shapes. Windows adds reviewed middle/side-button software mappings. Open **Mouse → Customize → Device settings** for actual DPI, polling-rate and RGB controls. Each control requires a supported interface and successful capability reads; the separate sensitivity calculator does not program hardware. Selected wired Logitech HID++ mice, verified paired mice through supported LIGHTSPEED receivers and five exact wired Razer revisions expose DPI and polling controls; Logitech mice with verified HID++ `0x8070` zones, standard LampArray and those Razer revisions expose RGB controls. Logitech static RGB is read back, brightness scales the RGB values, and the app restores the prior lighting effect and control mode when disconnecting. Browser-protected interfaces remain inaccessible. Brand selection is profile metadata, not evidence of hardware support. See `MOUSE-PROTOCOLS.md`, `MOUSE-RAZER.md`, `MOUSE-LIGHTING.md` and `desktop/MOUSE-REMAPPING.md` for protocol and software-output limits.

Supported receiver USB IDs are `046d:c539`, `c53a`, `c53d`, `c53f`, `c541`, `c545`, `c547` and `c54d`. Discovery reads pairing records and stable mouse identity; it never pairs devices. Settings remain conditional on each paired mouse's feature set. Read-only battery data distinguishes exact percentage from coarse levels. Bluetooth, Unifying, Bolt and Nano are excluded. Physical receiver/mouse validation remains outstanding.

## Source map

| Path | Purpose |
| --- | --- |
| `web/` | Browser editor, verified hardware interfaces, layouts, lighting, input tests and Snap Tap pairs. |
| `app/` | Page routes, account, preset and support endpoints, sitemap and robots rules. |
| `lib/` | Accounts, presets, moderation, private support, email adapters, validation and public guides. |
| `db/`, `drizzle/` | D1 schema and ordered SQL migrations. |
| `scripts/build-browser.mjs` | Generates the editor shell, catalog and hashed browser assets. |
| `public/` | Fonts, screenshots, model assets, cache recovery files and published downloads. |
| `desktop/` | Windows app source, native helper, build scripts and hardware simulations. |
| `tests/` | Browser-module, service and route tests. |

The complete source ZIP puts the Windows source at its root and this web project in `site/`. Shared editor modules in the Windows `app/` and web `web/` directories must stay in sync.

## Package a Windows release

Build the desktop HTML, native EXE and NSIS installer first using its `BUILD.md`, then run:

```sh
python scripts/package-release.py --desktop-root /path/to/built/desktop/source
```

The helper requires Python 3.10 or newer. It copies filtered desktop source into `desktop/` and writes the versioned Setup EXE, portable EXE, complete source ZIP, release notes and `SHA256SUMS` to `public/downloads/`. Omit `--desktop-root` after building the included `desktop/` tree. In the complete source ZIP, it also detects the Windows source one directory above `site/`; `--desktop-root ..` selects it explicitly. It performs no build or deployment. ZIP entries use fixed timestamps and permissions, so identical source produces identical archives. Dependencies, generated assets, caches, environment files, private keys and existing downloads are excluded. The exported hosting configuration keeps only public binding names; the live deployment configuration is unchanged.

## Local data and tests

After the first build, apply each pending SQL file in `drizzle/` in filename order. Substitute the filename below; do not reapply a migration already used by that local database.

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_odd_madame_web.sql
```

The remaining migrations are `0001_worried_demogoblin.sql`, `0002_ambiguous_vin_gonzales.sql`, `0003_military_random.sql` and `0004_spicy_malcolm_colcord.sql`. The 6.6 migration adds private support tickets, preset moderation, Community bans and an audit table. Local data lives in `.wrangler/state`. These commands do not change the production database. Schema changes start in `db/schema.ts`; `npm run db:generate` creates SQL for review.

After generating browser assets, run:

```sh
node --test tests/*.cjs tests/*.mjs
```

The tests use simulated USB reports and local service fixtures. They do not verify physical keyboard writes, Windows driver installation or game compatibility. Windows build and test instructions are in `desktop/BUILD.md` in this checkout, or `BUILD.md` at the root of the full source ZIP.

## Hosting and connections

`kamiliscool.com` serves the information and download page. `opentility.kamiliscool.com` serves the editor and guides. `presets.kamiliscool.com` serves the public gallery with a no-index directive. The older Attackting hostname redirects unless `?legacy=1` is used to export previous browser settings. Host rules and canonical URLs are in `lib/discovery.ts` and `app/route.ts`.

The project uses Vinext, a Cloudflare Worker and the `DB` D1 binding declared in `.openai/hosting.json`. A build creates `dist/server/wrangler.json`. Publishing and production migrations are separate hosting operations. A fork needs its own deployment and database, plus matching hostnames, account origins and desktop endpoints. Do not copy production database contents or credentials into source control.

Accounts use Opentility usernames and passwords; the editor remains available to guests. Sign-in is remembered for 30 days in each browser or Windows app profile using an encrypted vault and a non-extractable Web Crypto key in IndexedDB. Sign out removes the remembered sign-in. The client encrypts backups before upload. Public community posts exclude macros, key assignments and USB identifiers. Keep test accounts and fixture data separate from real accounts.

Gamepad output and software shortcuts are Windows-app features. The web build has no gamepad page, helper connection or software-action editor. Existing controller maps and software bindings remain in portable backups so users can move them into the Windows app. Browser key testing, layout editing, supported onboard assignments and device settings remain available.


## Support and management

**Support** accepts requests without sign-in. A reply address and basic diagnostics are optional. Requests are saved to a private manager inbox first; email forwarding is a separate status. If notification is unavailable or unconfirmed, the saved request remains in the inbox. See [email setup and delivery states](SUPPORT-EMAIL.md). Keep the destination and provider credentials in hosting secrets, never in frontend code or public source.

Set the server-only `OPENTILITY_MANAGER_OWNER` to the designated account's immutable `member:` identity. **Account → Manager** is authorized on every signed request. Public usernames and Community names do not grant privileges. The manager can remove or restore presets, dismiss reports, ban or unban authors, and read, close or reopen support requests. Mutations require a reason and are audited; private backups and local profiles stay intact. A fork must configure its own manager identity.

## Editor additions in 6.6

- **Controller output** offers Xbox 360 and PS4 buttons, sticks and triggers. PS4 is rejected by older helpers. PS5 is disabled because the bundled driver has no DualSense target. The licensed Xbox-shaped model remains the preview.
- **Advanced Keys → Quick setups** reviews the affected keys before applying Mod Tap, staged walk/sprint, Toggle Shift or two movement pairs. Capability checks, existing assignments and normal undo/live-save behavior are preserved.
- **Settings → Changelog** searches recent public release notes and filters stable or pre-release versions. Included notes remain available offline.
- **Settings → Appearance → App name** changes the displayed name to Opentility or Auratility. Accounts, hostnames, saved settings and the Windows installation remain the same.
