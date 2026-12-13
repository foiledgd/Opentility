# Windows installer

`Opentility-Setup.exe` installs for the current Windows account without an
administrator prompt. The fixed application folder is
`%LOCALAPPDATA%\Programs\Opentility`. Setup adds Start menu shortcuts, an optional
desktop shortcut, and an entry in Windows Installed apps. The last page can open
Opentility. Browser profiles, local presets, keyboard settings and existing
ViGEmBus installations are preserved.

Close Opentility before installing over it or uninstalling. Setup checks the
native app's instance mutex and offers Retry while the app is running. It does
not terminate browser processes, keyboard software or input workers. An update
through the application uses the separately verified `Opentility.exe` release
asset and restarts the native host; Setup remains the initial install and manual
upgrade route.

Build with Python 3 and NSIS 3, after building the desktop executable:

```sh
python win/build_installer.py
python tests/test-installer.py
```

The defaults read `dist/Opentility.exe` and create
`dist/Opentility-Setup.exe`. Use `--app` and `--output` to override them. Set
`MAKENSIS` to the compiler executable if it is not on PATH; `NSISDIR` can locate
the data directory of a relocated NSIS installation. The build refuses an app
with a different native version, architecture or subsystem, and compiles with
warnings treated as errors. The generated installer is unsigned unless a
release maintainer signs it separately.

Setup and uninstall support standard NSIS `/S` for unattended operation.
Unattended Setup does not launch the app. Setup deliberately ignores `/D` and
uses the fixed current-user folder. A running app causes an unattended operation
to exit with code 5 after a short wait. Setup does not silently install a driver.

Uninstall deletes only the exact application, staging, marker and shortcut
filenames created by Setup. Folder removal is nonrecursive, so unrelated files
are kept. The uninstaller requires the expected installation path and marker;
both installation and removal reject redirected installation folders/files.

## Windows acceptance checks

The automated tests validate packaging and source contracts. They do not replace
executing Setup on Windows. Before declaring Windows installation tested, check:

1. On a standard account whose name contains spaces or Unicode, run Setup. Check
   the installation folder, Start menu, desktop option and Installed apps entry.
   Verify that no elevation was requested and the finish-page launch opens the app.
2. Save a profile, close the app, then run Setup again. Verify the same folder is
   upgraded, profiles remain, and the desktop choice is remembered.
3. Run Setup while the app is open. Verify the close/Retry prompt and cancellation
   leave the current installation usable. Close the app and retry.
4. Run `Opentility-Setup.exe /S` with the app closed. Verify installation succeeds
   without starting the app. With the app open, verify a nonzero exit code.
5. Put an unrelated file in the install folder, then uninstall using Installed
   apps. Verify the app/shortcuts/registration are removed, the unrelated file
   stays, and saved browser profiles and keyboard settings remain.
6. In a disposable Windows account, replace the installation folder with a
   junction to a test folder. Verify Setup and uninstall refuse it without
   changing the target. Restore the ordinary folder before retrying.

Native updates keep the original installed executable path. After restarting
the new version, the app refreshes the existing Installed apps version only
when both current-user install registrations and the installation marker match
that exact path. Running the portable app does not create an installation entry.
