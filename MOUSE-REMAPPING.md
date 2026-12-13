# Windows mouse button actions

Mouse → Customize can map middle, Back and Forward to keyboard keys, Ctrl/Shift/Alt shortcuts or fixed media actions. It works with the standard buttons of wired, wireless and Bluetooth mice regardless of brand. It does not require or write a vendor mouse configuration protocol.

Review the actions, then press **Start actions**. The remap affects every connected mouse and the foreground Windows application while this Opentility process is running. Left and right clicks, wheel movement and cursor movement are never intercepted. Extra vendor buttons beyond the five standard mouse buttons are not supported by this path. Browser profiles can store the same assignments, but the public web app cannot inject input into other applications.

Plain key mappings stay down while their mouse button is held, with a six-second maximum. Chords and media send one complete tap per press. Releasing the button, stopping actions, changing profile/bindings, leaving Mouse, closing the app, losing its heartbeat or pressing **F12** stops output and releases keys owned by the remap. A configuration never starts automatically after reopening. No mouse coordinates, typed text, key history or app names are recorded by this service.

Actions use Windows `SendInput`; Windows can reject them for elevated applications or protected games. They are software actions, not onboard settings. The browser tester may no longer receive a mapped button while Windows actions are running because the original mouse edge is replaced.

## Native boundary

The exact `POST /mouse-actions` endpoint accepts only a fixed `X-Mouse-Actions` command after the existing loopback Host, same-origin request, content framing and random session-token checks. There is no cross-origin CORS permission or body parser. An active app lifetime stream is required to start, and each lease lasts six seconds. Mouse and keyboard software remaps cannot run simultaneously, preventing generated mouse-key input from chaining through keyboard remaps.

The strict parser permits three distinct middle/X1/X2 sources and distinct output keys. Outputs are bounded USB keyboard usages and seven media usages; no shell, executable, URL, script or arbitrary text is accepted. F12 is reserved. Invalid commands fail closed. Injected mouse edges are ignored.

A dedicated message thread owns `WH_MOUSE_LL`, its bindings and held-key state. It handles a fixed command mailbox; a low-level callback never waits on HTTP or takes the mailbox lock. The thread pumps messages and checks expiry/F12 at least every ten milliseconds, independently of network operations. A start/stop acknowledgement is limited to 300ms. A delayed command after a timeout is cancelled and the remapper cannot restart in that process. Shutdown requests cancellation and waits up to two seconds; an unexpected late thread retains its mailbox until process exit rather than using freed memory.

Microsoft references:

- [LowLevelMouseProc](https://learn.microsoft.com/windows/win32/winmsg/lowlevelmouseproc): hook message loop, dedicated thread and timeout constraints.
- [SetWindowsHookExW](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowshookexw).
- [MsgWaitForMultipleObjects](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-msgwaitformultipleobjects).

## Validation

`tests/test-mouseactions.c` runs the real request parser, command executor and callback against deterministic Win32 substitutes. It covers session/origin/framing rejection, reserved and malformed mappings, injected events, unchanged primary clicks, chord/media packets, held-key release, modifiers already held, F12, lease and hold expiry, hook failure, send failure and shutdown. `tests/test-mouse-windows.cjs` covers the desktop review/start/stop lifecycle. Cross-compilation checks the actual Win32 thread code. These checks do not replace a Windows device test.
