# Upgrade to Opentility 6.4.1

## Windows

1. Let pending edits finish. Choose **Settings → Transfer settings → Export all** and keep the file private. It can include macros.
2. In an earlier Opentility version, open **Settings → App updates**. If **Update now** is available, confirm in Windows and wait for the update to finish. Close Opentility and reopen the EXE.
3. If the updater cannot reach the latest release, close the old app and wait five seconds. Some older builds still check the former repository and need one manual download. Download **Opentility.exe** from [the 6.4.1 Windows download](https://opentility.kamiliscool.com/downloads/Opentility-6.4.1.exe). Save it in a writable folder and open it.
4. Use the same Windows account and browser profile to keep local settings. Both desktop apps use `http://127.0.0.1:56868`. If moving to another profile, use **Settings → Transfer settings → Import**. Keep your backup until you have checked your profiles.

Version 6.4.1 checks the repository by its fixed ID. If a check fails, **Settings → App updates → Download manually** opens the release page, and **Check now** retries. Network access is still required.

The Windows launcher is unsigned. A successful automatic update leaves a backup beside the EXE. To roll back, close the app, move the newer EXE aside and rename the backup to `Opentility.exe`.

For web gamepad output, use the updated Windows app and approve a new helper session. [Setup](../WEB-GAMEPAD.md)

## Browser

The web editor has moved to [opentility.kamiliscool.com](https://opentility.kamiliscool.com/). Its settings are separate from the desktop app and the previous web address.

1. In the browser profile you used before, open the [old web editor](https://attackting.kamiliscool.com/?legacy=1). Choose **Settings → Transfer settings → Export all**.
2. In the new editor, choose **Settings → Transfer settings → Import**. Import adds keyboard profiles and replaces app preferences and gamepad presets. Review the prompt before continuing.
3. Reconnect your keyboard and grant USB access to the new site. Keep the previous site data if you need to remove old Community posts. The guest identity and local restore points stay in the original browser storage.

## Accounts in 6.3

**If you still have a signed-in 6.2 web session**, open the web editor in that browser profile and choose **Upgrade existing account**. Set a private username and password to keep your Community name and posts. Previous Windows links are revoked. Sign in directly in the updated app on each PC.

An existing backup stays in the old format until you save a new one. To preserve that copy, export your local settings first, restore the backup, review the merged profiles and choose **Account → Back up now** to replace it with an encrypted copy.

New users can choose **Sign in → Create account** in either app. Save your credentials in a password manager because there is no password recovery. Moving settings is optional. Choose **Back up now** on the source and **Restore** on the destination, or transfer a file as a guest. See [accounts and backups](../ACCOUNTS.md).

## Publishing updates

Publish the matching source and a stable release tagged `v6.4.1` in [foiledgd/Opentility](https://github.com/foiledgd/Opentility/releases). Mark the release as latest and attach **Opentility.exe** directly. The updater checks the tag against the version in [app.rc](app.rc) and verifies the GitHub SHA-256 digest. See [BUILD.md](../BUILD.md) for the release checklist.
