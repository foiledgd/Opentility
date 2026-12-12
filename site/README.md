# Opentility 6.3.0 for the browser

This directory contains the keyboard editor, the Community gallery and the services for accounts, backups and shared presets. The editor and the gallery run on one Cloudflare Worker. Each deployment uses its own D1 database.

## Run locally

Use Node.js 22.13 or newer and npm. Run these commands in the `site` directory.

```sh
npm ci
npm test
npm run dev
```

Open the localhost URL printed by Wrangler. The development command builds the editor and applies the SQL migrations to a local database. It does not publish anything. Wrangler stores development data in `.wrangler/`. Restart the command after editing browser source files to rebuild the assets.

For USB editing, open the site directly in a desktop browser with WebHID and connect the keyboard by cable. The browser requires a secure context, such as localhost or HTTPS. You can also choose **Use any keyboard** to test ordinary key presses without pairing a device.

## Build and test

- `npm run build` compiles `web/` into hashed assets in `public/`, generates `web/generated-shell.ts` and bundles `dist/worker.mjs`. The controller viewer loads separately. Its prebuilt Three.js bundle, source entry point, model and license notices are under `web/vendor/` and `web/models/`.
- `npm test` rebuilds the site and tests both hostnames, the Worker, the preset service and the browser modules. The service tests apply the checked-in migrations to an in-memory SQLite database. USB tests use simulated reports.
- `npx wrangler deploy --dry-run` checks packaging and bindings after a build. It does not deploy to Cloudflare.

Keep `public/favicon.svg`, `public/nunito.woff2` and `public/OFL.txt` in source control. Generated files and local database state are ignored.

## Routes

| Request | Behavior |
| --- | --- |
| `GET /` | Returns the editor or the gallery, based on the hostname. |
| `GET /status` | Returns a status page. HTTP 200 means the presets table is readable. HTTP 503 indicates a database problem. |
| `GET /api/presets?page=1` | Lists up to 30 public presets, most recent first. |
| `POST /api/presets` | Accepts signed actions to publish, like, unlike, report or remove a preset. |
| `OPTIONS /api/presets` | Handles cross-origin browser requests, including requests from the desktop app. |
| `POST /api/account` | Handles sign-in, registration, private backups, password changes and account management. |
| `OPTIONS /api/account` | Handles cross-origin requests from the Windows app. |

The Worker delegates to `app/route.ts` for HTML and security headers, to `lib/presets.mjs` for public presets and to `lib/accounts.mjs` for accounts. Cloudflare serves files in `public/`. Keep the root free of a static `index.html` so the Worker can choose the right shell and USB permissions.

### Gallery and privacy

The main hostname opens the editor. The dedicated gallery hostname opens Community with USB access disabled and a request to search engines to omit it from their indexes. **The gallery and its API are public.** Only publish information you want other people to see.

You can publish as a guest or sign in to post under a public Community name. Guest actions use a key stored in the publishing browser profile. Keep the original profile and site data to remove guest posts. The API verifies signatures, checks preset contents and enforces rate limits.

## Deploy your own copy

1. Sign in with `npx wrangler login`. Choose an available Worker name in `wrangler.json` and create a new D1 database with `npx wrangler d1 create opentility-presets`.
2. Set `database_id` in the existing `DB` binding in `wrangler.json` to the UUID Wrangler returns. Keep `migrations_dir` set to `drizzle`. Use your own account and database. No credentials or live database contents are included here.
3. For a separate gallery, route both hostnames to the same Worker. Set the gallery hostname in `app/route.ts` and the editor URL in `web/browser.js`. Keep the gallery check in that script and the domain tests in `tests/test-web.mjs` consistent with your choices. A single editor hostname also supports the in-app community tabs.
4. Run `npm test`, then `npm run db:remote` to apply the migrations to your selected remote database. Run `npm run deploy` when you are ready to publish.

The browser uses the same origin for `/api/presets`. If you maintain a desktop fork, update its community endpoint to use your Worker as well. To evolve the schema, edit `db/schema.ts`, run `npm run db:generate`, review the SQL and test it locally before applying it remotely.

## Optional accounts

The Worker supports direct username and password registration and sign-in through `/api/account`. Apply all included migrations to the same database as the preset service. No custom identity binding is needed for new accounts. A 6.2 migration requires the original account data and a verified session from the existing web deployment. A fresh deployment has neither.

Both clients use Web Crypto in a secure context to unlock keys locally, sign authenticated requests and encrypt new backups. The server uses a domain-separated digest of the private username for lookup. Public posts display the separate Community name. The server retains the backup timestamp and profile count. [Account setup and upgrade instructions](../ACCOUNTS.md) explain how to replace an earlier backup.

For a Windows fork, set the editor origin in `app/accounts.js` and the content security policy in `app/index.html` in the repository root. Point Community at the same Worker. Keep the launcher's loopback origin consistent with the service's allowed origin. See [build and verification](../BUILD.md) for the client and service checks.
