/*
  Attack Shark RY5088 keyboard capabilities and physical switch locations.
  Reference: https://qmk.top/v4/supported-devices.json and the matching
  v4/js/index.0406f2f2.js, adc55c07.js and e28fba1a.js manufacturer client.
  Each per-model driver hash below identifies its defaultMatrix source.
  The position of a switch is its four-byte record index, independent of
  current key bindings. Intersect the matrix with the physical layout to
  exclude phantom slots, rotary knobs and ambiguous labels (Beat75 AltRight).
  These are offline data. No remote driver or executable code is loaded.
*/
(() => {
  'use strict';
  // Rows are in physical order, with zero-based wire indices after each code.
  const rowData = [
    'Escape:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Home:85', // 0
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 Delete:86', // 1
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81 PageUp:87', // 2
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82 PageDown:88', // 3
    'ControlLeft:5 MetaLeft:17 AltLeft:23 Space:41 AltRight:65 Fn:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 4
    'Escape:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Delete:85', // 5
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 PageUp:86', // 6
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81 PageDown:87', // 7
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82', // 8
    'ControlLeft:5 MetaLeft:17 AltLeft:23 Space:41 Fn:59 ControlRight:65 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 9
    'Escape:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79', // 10
    'ControlLeft:5 MetaLeft:17 AltLeft:23 Space:41 AltRight:59 Fn:65 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 11
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72 Delete:78 Insert:84', // 12
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Home:85', // 13
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82 End:88', // 14
    'ControlLeft:5 MetaLeft:17 AltLeft:23 Space:41 AltRight:59 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 15
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72 Delete:78', // 16
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72 Delete:85', // 17
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Home:84', // 18
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 End:86', // 19
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 Fn:59 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 20
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 AltRight:59 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 21
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72', // 22
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Insert:85 Home:91 PageUp:97', // 23
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 Delete:86 End:92 PageDown:98', // 24
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81', // 25
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:88', // 26
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 AltRight:59 Fn:65 ContextMenu:71 ControlRight:77 ArrowLeft:83 ArrowDown:89 ArrowRight:95', // 27
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72 Delete:84', // 28
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 AltRight:59 Fn:65 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 29
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72 Delete:84 Insert:90 PrintScreen:97 ScrollLock:98 Pause:99', // 30
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Home:85 NumLock:91 NumpadDivide:100 NumpadMultiply:101 NumpadSubtract:102', // 31
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 PageUp:86 Numpad7:92 Numpad8:103 Numpad9:104 NumpadAdd:105', // 32
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81 PageDown:87 Numpad4:93 Numpad5:106 Numpad6:107', // 33
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82 Numpad1:94 Numpad2:108 Numpad3:109 NumpadEnter:110', // 34
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 AltRight:59 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89 Numpad0:95 NumpadDecimal:111', // 35
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 PrintScreen:85 ScrollLock:91 Pause:78', // 36
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 Insert:86 Home:92 PageUp:84', // 37
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81 Delete:87 End:93 PageDown:90', // 38
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 Fn:59 ControlRight:65 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 39
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Insert:85 Home:91 PageUp:93', // 40
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 Delete:86 End:92 PageDown:87', // 41
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:82 ArrowUp:88', // 42
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 43
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80', // 44
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76', // 45
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 AltRight:65 ContextMenu:71 ControlRight:77 Fn:83', // 46
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Delete:85', // 47
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Home:85 NumLock:90 NumpadDivide:91 NumpadMultiply:103 NumpadSubtract:109', // 48
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 PageUp:86 Numpad7:92 Numpad8:98 Numpad9:104 NumpadAdd:111', // 49
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81 PageDown:87 Numpad4:93 Numpad5:99 Numpad6:105', // 50
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82 Numpad1:88 Numpad2:94 Numpad3:100 NumpadEnter:107', // 51
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89 Numpad0:95 NumpadDecimal:101', // 52
    'Backquote:1 Digit1:7 Digit2:13 Digit3:19 Digit4:25 Digit5:31 Digit6:37 Digit7:43 Digit8:49 Digit9:55 Digit0:61 Minus:67 Equal:73 Backspace:79 Home:85 NumLock:90 NumpadDivide:91 NumpadMultiply:105 NumpadSubtract:104', // 53
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Backslash:80 PageUp:86 Numpad7:92 Numpad8:103 Numpad9:102 NumpadAdd:101', // 54
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Enter:81 PageDown:87 Numpad4:93 Numpad5:100 Numpad6:99', // 55
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82 Numpad1:88 Numpad2:94 Numpad3:98 NumpadEnter:96', // 56
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89 Numpad0:95 NumpadDecimal:97', // 57
    'Escape:0 F1:6 F2:12 F3:18 F4:24 F5:30 F6:36 F7:42 F8:48 F9:54 F10:60 F11:66 F12:72 Insert:78 Delete:84', // 58
    'Tab:2 KeyQ:8 KeyW:14 KeyE:20 KeyR:26 KeyT:32 KeyY:38 KeyU:44 KeyI:50 KeyO:56 KeyP:62 BracketLeft:68 BracketRight:74 Enter:81 PageUp:86', // 59
    'CapsLock:3 KeyA:9 KeyS:15 KeyD:21 KeyF:27 KeyG:33 KeyH:39 KeyJ:45 KeyK:51 KeyL:57 Semicolon:63 Quote:69 Backslash:80 PageDown:87', // 60
    'ShiftLeft:4 IntlBackslash:10 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82', // 61
    'ControlLeft:5 AltLeft:17 MetaLeft:11 Space:41 Fn:65 ControlRight:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 62
    'ControlLeft:5 MetaLeft:17 AltLeft:23 Space:41 AltRight:65 ContextMenu:71 ControlRight:77 Fn:83', // 63
    'ShiftLeft:4 KeyZ:16 KeyX:22 KeyC:28 KeyV:34 KeyB:40 KeyN:46 KeyM:52 Comma:58 Period:64 Slash:70 ShiftRight:76 ArrowUp:82 Delete:88', // 64
    'ControlLeft:5 MetaLeft:11 AltLeft:17 Space:41 AltRight:65 Fn:71 ArrowLeft:77 ArrowDown:83 ArrowRight:89', // 65
  ];

  const list = [];
  function register(layout, rowIds, variants) {
    const codes = {};
    const rows = rowIds.map((i) =>
      Object.freeze(
        rowData[i].split(' ').map((entry) => {
          const [code, slot] = entry.split(':');
          codes[code] = Number(slot);
          return code;
        }),
      ),
    );
    Object.freeze(rows);
    Object.freeze(codes);
    for (const [id, name, vid, pid] of variants) {
      const writable = [2270, 2370, 2472, 2901, 2902, 3650].includes(id);
      list.push(Object.freeze({ id, name, vid, pid, layout, rows, codes, writable }));
    }
  }

  register(
    'Common68_ZAP68',
    [0, 1, 2, 3, 4],
    [
      [2268, 'X65 HE', 0x3151, 0x502d], // 3514fce1.js
    ],
  );
  register(
    'Common66_X68',
    [5, 6, 7, 8, 9],
    [
      [2270, 'X68 HE', 0x3151, 0x502d], // 4735b650.js
      [2370, 'X68 Pro HE', 0x3151, 0x502f], // 4dfe3444.js
      [2472, 'X68 HE', 0x3151, 0x502d], // 94265e20.js
    ],
  );
  register(
    'Common67_beat65',
    [10, 1, 2, 3, 11],
    [
      [2308, 'X65 Pro', 0x3151, 0x502f], // 90055bac.js
    ],
  );
  register(
    'Common83_SG9015',
    [12, 13, 6, 7, 14, 15],
    [
      [2356, 'X82 Pro HE', 0x3151, 0x502f], // cd90675e.js
      [4327, 'X82 HE', 0x3151, 0x502d], // b58df822.js
    ],
  );
  register(
    'Common82_SG9000',
    [16, 13, 6, 7, 14, 15],
    [
      [2552, 'K85', 0x3151, 0x502d], // 6dbbb62b.js
    ],
  );
  register(
    'Common81_beat75',
    [17, 18, 19, 2, 3, 20],
    [
      [2633, 'Beat75', 0x3151, 0x5030], // fa876af3.js
    ],
  );
  register(
    'Common68_K80X68',
    [0, 1, 2, 3, 21],
    [
      [2650, 'X68 Ultra', 0x3151, 0x5030], // 77abf4e8.js
      [2755, 'X68 Max', 0x3151, 0x502d], // d2868948.js
      [2833, 'X68 Ultra', 0x3151, 0x5030], // 5ed03b90.js
      [3796, 'X68 Max', 0x39ab, 0x9016], // d2868948.js
    ],
  );
  register(
    'Common84_sg9035',
    [22, 23, 24, 25, 26, 27],
    [
      [2660, 'X87 Ultra', 0x3151, 0x502d], // 96497851.js
    ],
  );
  register(
    'Common81_beat75_v2',
    [28, 13, 19, 2, 3, 29],
    [
      [2769, 'X85 Ultra', 0x3151, 0x5030], // d03994cf.js
    ],
  );
  register(
    'Common102_SG9009',
    [30, 31, 32, 33, 34, 35],
    [
      [2792, 'X96 HE', 0x3151, 0x5030], // 02f3398f.js
      [2964, 'X98 HE', 0x3151, 0x5030], // f69dd134.js
    ],
  );
  register(
    'Common89_SG8967',
    [22, 36, 37, 38, 8, 27],
    [
      [2793, 'R86 Pro HE', 0x3151, 0x5030], // c2b5a7cc.js
      [2982, 'R86 Pro HE', 0x3151, 0x5029], // 017c3ab0.js
    ],
  );
  register(
    'Common81_MK830',
    [28, 13, 6, 7, 8, 39],
    [
      [2798, 'R82 Pro HE', 0x3151, 0x502f], // 72658e6d.js
      [2844, 'R82 HE', 0x3151, 0x502d], // d472dca4.js
    ],
  );
  register(
    'Common84_sg9035',
    [22, 40, 41, 25, 42, 27],
    [
      [2852, 'X87 Ultra', 0x3151, 0x5030], // 04a42578.js
    ],
  );
  register(
    'Common66_X68',
    [5, 6, 7, 8, 43],
    [
      [2901, 'X68 Pro HE', 0x3151, 0x502f], // c0bbfb39.js
      [2902, 'X68 HE', 0x3151, 0x502d], // c0bbfb39.js
      [3650, 'R68 HE', 0x3151, 0x502d], // 76cae68e.js; same base matrix/RY5088 driver as f470e259.js
    ],
  );
  register(
    'Common61_sg9040',
    [10, 44, 25, 45, 46],
    [
      [2929, 'X60 HE', 0x3151, 0x5029], // 0a71bd74.js
    ],
  );
  register(
    'Common83_SG9015',
    [12, 13, 6, 7, 14, 21],
    [
      [2935, 'X82 Pro HE', 0x3151, 0x5030], // 334a8160.js
      [3086, 'X82 HE', 0x3151, 0x5030], // b24c1d71.js
    ],
  );
  register(
    'Common67_beat65',
    [10, 1, 2, 3, 29],
    [
      [2938, 'X65 Pro', 0x3151, 0x5030], // 33a7429c.js
    ],
  );
  register(
    'Common68_ZAP68',
    [0, 1, 2, 3, 29],
    [
      [2942, 'X65', 0x3151, 0x5029], // 035b991b.js
    ],
  );
  register(
    'Common79_SG9047',
    [22, 47, 6, 7, 8, 43],
    [
      [2968, 'R85 Ultra', 0x3151, 0x5030], // d93d8e8b.js
      [3123, 'R85 HE', 0x3151, 0x5029], // 22b6762c.js
    ],
  );
  register(
    'Common82_SG9000',
    [16, 13, 6, 7, 14, 21],
    [
      [2978, 'K85 Pro HE', 0x3151, 0x5030], // c16a82ff.js
      [3334, 'K85', 0x3151, 0x502d], // 11eaca13.js
    ],
  );
  register(
    'Common80_SG9045',
    [16, 13, 6, 7, 8, 43],
    [
      [3221, 'X820 Pro', 0x3151, 0x5030], // abb9136c.js
      [3886, 'X83 Pro', 0x39ab, 0x9016], // 4b3f6539.js
    ],
  );
  register(
    'Common98_SG9097_F',
    [12, 48, 49, 50, 51, 52],
    [
      [3737, 'R98 Ultra', 0x3151, 0x5030], // 2b5e84fc.js
      [3743, 'R98 HE', 0x3151, 0x5029], // 305071c9.js
      [3903, 'R98 HE', 0x3151, 0x5029], // 305071c9.js
      [4068, 'R98 Pro HE', 0x3151, 0x5029], // eca82def.js
    ],
  );
  register(
    'Common98_SG9097_F',
    [12, 53, 54, 55, 56, 57],
    [
      [3748, 'R98 GT', 0x3151, 0x5030], // 6f0f93fd.js
      [3754, 'R98 Pro', 0x3151, 0x5029], // 1c98fa5b.js
    ],
  );
  register(
    'Common81_SG3909',
    [58, 13, 6, 7, 8, 43],
    [
      [3909, 'R86 HE', 0x3151, 0x5029], // 72140350.js
      [3910, 'R86 Pro', 0x3151, 0x5029], // 84f8327b.js
    ],
  );
  register(
    'Common68_X68HE_BR',
    [5, 59, 60, 61, 62],
    [
      [3957, 'X68 HE BR', 0x3151, 0x5029], // 960fc233.js
    ],
  );
  register(
    'Common81_SG9098E',
    [58, 13, 6, 7, 8, 43],
    [
      [3973, 'R86 HE', 0x3151, 0x5029], // b8f41155.js
      [4456, 'X83 HE', 0x39ab, 0x9016], // 280e3508.js
    ],
  );
  register(
    'Common66_X68_copy',
    [5, 6, 7, 8, 43],
    [
      [4298, 'X68 HE V2', 0x39ab, 0x9016], // 721721c2.js
    ],
  );
  register(
    'Common61_sg9040',
    [10, 44, 25, 45, 63],
    [
      [4328, 'X65 Ultra', 0x3151, 0x502f], // e724d7de.js
    ],
  );
  register(
    'Common64_GK8145G',
    [10, 44, 25, 64, 65],
    [
      [4436, 'X63 HE', 0x3151, 0x502d], // 98667643.js
    ],
  );

  list.sort(
    (a, b) => Number(b.writable) - Number(a.writable) || a.name.localeCompare(b.name) || a.id - b.id,
  );
  const byId = Object.freeze(Object.fromEntries(list.map((b) => [b.id, b])));
  // R68 HE also ships on 3151:5029. GearHub v4 resolves positive 0x8F
  // identities by model ID after filtering its known vendor interfaces.
  // Keep that exception model-specific and bind the returned record to the
  // actual USB pair so a later session check cannot switch between aliases.
  // References and observed hardware variant: desktop/ATTACK-RGB.md.
  const usbAliases = Object.freeze({3650: Object.freeze([0x5029])});
  function forDevice(id, device) {
    const model = byId[id];
    if (!model || device.vendorId !== model.vid) return null;
    if (device.productId === model.pid) return model;
    if (!usbAliases[id]?.includes(device.productId)) return null;
    return Object.freeze({...model, pid:device.productId});
  }
  const filters = [];
  for (const { vid, pid } of list) {
    if (!filters.some((f) => f.vendorId === vid && f.productId === pid))
      filters.push(Object.freeze({ vendorId: vid, productId: pid, usagePage: 0xffff, usage: 2 }));
  }
  // Chrome's chooser may filter at the top collection of a composite device.
  // Also match the same USB IDs without usage constraints. The transport
  // checks the individual collection, report shape and model after selection.
  const chooserFilters = Object.freeze([
    ...filters,
    ...filters.map(({ vendorId, productId }) => Object.freeze({ vendorId, productId })),
  ]);
  window.X68Boards = Object.freeze({
    chooserFilters,
    list: Object.freeze(list),
    byId,
    forDevice,
    filters: Object.freeze(filters),
  });
})();
