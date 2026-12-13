# Use the web app as a controller

Opentility can turn keyboard keys into Xbox controller input on Windows. The web app sets up the bindings; the local Windows app reads those keys and creates the virtual controller. A browser on its own provides a preview.

## Start output

1. Install [Opentility 6.5.0 for Windows](https://opentility.kamiliscool.com/downloads/Opentility-6.5.0-Setup.exe) on the same computer, then open Opentility. Close any earlier version first.
2. In the [web app](https://opentility.kamiliscool.com/), open **Gamepad**, set your digital bindings and click **Open Windows helper**.
3. In the local helper, review **Allow web gamepad control?** and choose **Allow this session**.
4. If the helper reports a missing driver, open **Setup → Install ViGEmBus** and finish the Windows installer. This step requires administrator approval. The EXE includes the installer; it does not install anything at startup.
5. Return to the web app and choose **Start output**. Wait for its active status before opening the game.

Keep both windows open and leave the web app on Gamepad. The helper reads the mapped keys locally while your game is focused. **Stop**, **F12**, disconnecting the helper or leaving Gamepad ends output. Closing either window also stops the session, with a timeout as a fallback.

The web connection supports digital input. For real analog travel mapped to sticks or triggers, use the Windows app directly with a compatible keyboard. The web preview does not block the original keyboard keys, and games decide which controller inputs they accept.

## If it does not connect

- Keep the Windows EXE running, use version 6.4.0 or newer and allow the helper popup when your browser asks. Click **Open Windows helper** again after allowing it.
- Approve the request in the local helper. Opening that window alone does not authorize output.
- Finish driver setup before starting. After a requested restart, reopen the Windows app and approve a new web session.
- Stop any other Opentility controller session before switching between Chrome and Edge. A session cannot take over another session's active output.

Only the mapping and session commands cross the connection. The helper does not send your keyboard input stream to the website. Approval lasts for that session. See [build and protocol notes](BUILD.md#web-gamepad-connection) for the implementation and test limits.
