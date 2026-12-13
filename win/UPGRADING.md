# Upgrade to Opentility 7.1.1

## Windows

1. Let pending edits finish. Choose **Settings → Transfer settings → Export all** and keep the file private. It can include macros.
2. Close Opentility, then download and run [Opentility 7.1.1 Setup](https://opentility.kamiliscool.com/downloads/Opentility-7.1.1-Setup.exe). Setup installs or updates `%LOCALAPPDATA%\Programs\Opentility` for your Windows account. It adds a Start menu shortcut, offers a desktop shortcut and registers an uninstaller in Windows Settings.
3. Open **Opentility** from Start. Use the same Windows account and browser profile to keep local settings. The installed and portable apps use `http://127.0.0.1:56868`. Keep your backup until you have checked your profiles.

Setup asks you to close a running copy before replacing it. It does not force-close the app or clear your browser data. Uninstalling removes the installed app and its shortcuts while leaving your saved browser settings in place. The virtual-controller driver has its own installer and is not installed by Opentility Setup.

The portable `Opentility.exe` remains available in [GitHub Releases](https://github.com/foiledgd/Opentility/releases/latest). Earlier updaters still use that asset. If an older build cannot reach the release, install the new version manually once; some earlier builds check the former repository address. **Settings → App updates → Download manually** opens the release page, and **Check now** retries.

Starting with 6.5.0, a successful in-app update restarts the native app and reloads its existing window when the new version is ready. Profiles and preferences stay in place. Controller and software-action output stops during the restart. If restarting fails, choose **Restart now**, or close and reopen Opentility. The first update from 6.4.1 uses its older updater, so close and reopen Opentility after that update finishes. Automatic restart applies to future updates handled by 6.5.0.

Opentility and its Setup executable are unsigned. A successful in-app update leaves a backup beside the app EXE. To roll back, close the app, move the newer EXE aside and rename that backup to `Opentility.exe`. Installation and updates preserve local profiles; they do not reset your keyboard.

Gamepad and software shortcuts are desktop-only from 6.8. Open the Windows app to use them. Existing mappings remain in backups and can be transferred with **Export all** and **Import**. [Windows gamepad setup](../WEB-GAMEPAD.md)

## Browser

The web editor has moved to [opentility.kamiliscool.com](https://opentility.kamiliscool.com/). Its settings are separate from the desktop app and the previous web address.

1. In the browser profile you used before, open the [old web editor](https://attackting.kamiliscool.com/?legacy=1). Choose **Settings → Transfer settings → Export all**.
2. In the new editor, choose **Settings → Transfer settings → Import**. Import adds keyboard profiles and replaces app preferences and gamepad presets. Review the prompt before continuing.
3. Reconnect your keyboard and grant USB access to the new site. Keep the previous site data if you need to remove old Community posts. The guest identity and local restore points stay in the original browser storage.

## Remembered sign-in in 6.5

Sign in once after upgrading. The updated app remembers your sign-in for 30 days across reloads and restarts. Web and Windows remember it separately. **Account → Sign out** removes the saved sign-in without deleting local profiles. Blocked storage or private browsing may prevent remembering; the app reports storage failures.

## Accounts in 6.3

**If you still have a signed-in 6.2 web session**, open the web editor in that browser profile and choose **Upgrade existing account**. Set a private username and password to keep your Community name and posts. Previous Windows links are revoked. Sign in directly in the updated app on each PC.

An existing backup stays in the old format until you save a new one. To preserve that copy, export your local settings first, restore the backup, review the merged profiles and choose **Account → Back up now** to replace it with an encrypted copy.

New users can choose **Sign in → Create account** in either app. Save your credentials in a password manager because there is no password recovery. Moving settings is optional. Choose **Back up now** on the source and **Restore** on the destination, or transfer a file as a guest. See [accounts and backups](../ACCOUNTS.md).

## Publishing updates

Publish the matching source and a stable release tagged `v7.1.1` in [foiledgd/Opentility](https://github.com/foiledgd/Opentility/releases). Mark the release as latest and attach **Opentility-Setup.exe** for installation and **Opentility.exe** for in-app update compatibility. The updater checks the tag against the version in [app.rc](app.rc) and verifies the GitHub SHA-256 digest. See [BUILD.md](../BUILD.md) for the release checklist.
