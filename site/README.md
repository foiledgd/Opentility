# Opentility web app

Keyboard testing, compatible onboard settings, community presets and optional accounts. The same editor runs in the [web app](https://opentility.kamiliscool.com/) and the Windows app. Hardware controls are enabled only after the device passes the relevant capability check.

[Website](https://kamiliscool.com/) · [Windows 6.5.0](https://opentility.kamiliscool.com/downloads/Opentility-6.5.0-Setup.exe) · [Complete source ZIP](https://opentility.kamiliscool.com/downloads/Opentility-6.5.0-Repo.zip)

## Run locally

Use Node.js 22.13 or newer. From this directory:

```sh
npm run install:ci
npm run build
npm run dev
```

Open the localhost URL printed by the server. The development server and build run `scripts/build-browser.mjs` first to assemble the editor assets. Restart development after editing `web/` files. `npm start` previews the built Worker locally; it does not publish it.

The editor works without accounts or a database connection. Accounts and community presets require the local D1 schema described below. USB pairing needs desktop Chrome or Edge and a secure context such as localhost or HTTPS. **Use any keyboard** tests ordinary keys without USB pairing.

## Source map

| Path | Purpose |
| --- | --- |
| `web/` | Browser editor, verified hardware interfaces, layouts, lighting, Snap Tap pairs and gamepad preview. |
| `app/` | Page routes, account and preset endpoints, sitemap and robots rules. |
| `lib/` | Account and preset services, schema validation, public guides and page metadata. |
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

The remaining migrations are `0001_worried_demogoblin.sql`, `0002_ambiguous_vin_gonzales.sql` and `0003_military_random.sql`. Local data lives in `.wrangler/state`. These commands do not change the production database. Schema changes start in `db/schema.ts`; `npm run db:generate` creates SQL for review.

After generating browser assets, run:

```sh
node --test tests/*.cjs tests/*.mjs
```

The tests use simulated USB reports and local service fixtures. They do not verify physical keyboard writes, Windows driver installation or game compatibility. Windows build and test instructions are in `desktop/BUILD.md` in this checkout, or `BUILD.md` at the root of the full source ZIP.

## Hosting and connections

`kamiliscool.com` serves the information and download page. `opentility.kamiliscool.com` serves the editor and guides. `presets.kamiliscool.com` serves the public gallery with a no-index directive. The older Attackting hostname redirects unless `?legacy=1` is used to export previous browser settings. Host rules and canonical URLs are in `lib/discovery.ts` and `app/route.ts`.

The project uses Vinext, a Cloudflare Worker and the `DB` D1 binding declared in `.openai/hosting.json`. A build creates `dist/server/wrangler.json`. Publishing and production migrations are separate hosting operations. A fork needs its own deployment and database, plus matching hostnames, account origins and desktop endpoints. Do not copy production database contents or credentials into source control.

Accounts use Opentility usernames and passwords; the editor remains available to guests. Sign-in is remembered for 30 days in each browser or Windows app profile using an encrypted vault and a non-extractable Web Crypto key in IndexedDB. Sign out removes the remembered sign-in. The client encrypts backups before upload. Public community posts exclude macros, key assignments and USB identifiers. Keep test accounts and fixture data separate from real accounts.

For Windows game output from the web, **Gamepad → Open Windows helper** opens the local Windows app (6.4.0 or newer). The user approves the session in that window before choosing **Start output**. Only digital mappings use this connection; browser-only use is a preview. The native token stays in the helper. Both windows must stay open, and F12 stops output. See `desktop/WEB-GAMEPAD.md` in this checkout, or [WEB-GAMEPAD.md](../WEB-GAMEPAD.md) in the complete source ZIP.
