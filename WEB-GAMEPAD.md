# Gamepad in the Windows app

From Opentility 6.8, gamepad controls and output are available only in the Windows app. The web app focuses on input tests, profiles and verified device settings. It no longer opens a Windows helper session.

## Start output

1. Install [Opentility 7.0.0 for Windows](https://opentility.kamiliscool.com/downloads/Opentility-7.0.0-Setup.exe), then open Opentility.
2. Open **Gamepad**, choose **Controller output** and set your keyboard bindings.
3. If **Setup** reports a missing driver, choose **Install ViGEmBus** and finish the Windows installer. This optional step requires administrator approval; it does not run at startup.
4. Choose **Start output** and wait for active status before opening the game.

Keep Opentility open on Gamepad while playing. **Stop**, **F12**, leaving Gamepad or closing the app stops controller output. Digital mode reads mapped Windows keys while your game is focused. Real analog travel requires a compatible keyboard; the app does not turn a digital keyboard into an analog device. Normal keyboard input continues, and games decide which controller inputs they accept.

## Controller types

| Output | Supported controls |
| --- | --- |
| Xbox 360 | Buttons, sticks and triggers |
| PS4 · DualShock 4 | Buttons, sticks and triggers; PlayStation binding labels |
| PS5 · DualSense | Unavailable; the included driver has no DualSense target |

PS4 mode does not emulate touchpad, gyro, adaptive triggers or controller feedback. The licensed Xbox-shaped model previews the bindings. Stop output before changing controller type.

## Move existing web mappings

In the browser profile that holds your mappings, choose **Settings → Transfer settings → Export all**. In Windows, use **Settings → Transfer settings → Import** and review the restore summary. Existing gamepad and shortcut data is retained in browser backups, but it cannot activate output from the web app. Imported mappings remain stopped until you explicitly start them in Windows.

## Troubleshooting

- Complete driver setup before starting. If Windows requests a restart, reopen Opentility afterward.
- Stop another controller session before starting a new one.
- Test the virtual device with Windows **joy.cpl**. Some games detect controllers only at launch.
- Check overlapping keyboard bindings if the game receives both keyboard and controller input.

The app and installer are unsigned. Automated tests cover protocol and simulated Windows APIs; driver installation and game compatibility still require physical Windows testing. See [build notes](BUILD.md#desktop-only-controller-and-software-features).
