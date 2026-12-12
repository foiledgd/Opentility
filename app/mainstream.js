// Digital tester presets. These are broad layout suggestions only. No VID/PID,
// report format or hardware permissions may be inferred from the picker.
// Each row contains [brand, official help or configuration URL, [[model, layout]]].
const mainstreamBoards = [
  ['Wooting', 'https://wootility.io/', [
    ['60HE', '60'], ['60HE+', '60'], ['60HE v2', '60'],
    ['80HE', 'tkl'], ['80HE+', 'tkl'], ['One', 'tkl'],
    ['Two', 'full'], ['Two HE', 'full'], ['Two Lekker Edition', 'full'],
    ['UwU', '60'], ['UwU RGB', '60'],
  ]],
  ['Keychron', 'https://launcher.keychron.com/', [
    ['K1', 'tkl'], ['K2', '75'], ['K2 HE', '75'], ['K3', '75'], ['K4', '96'],
    ['K5', 'full'], ['K6', '65'], ['K7', '65'], ['K8', 'tkl'], ['K10', 'full'], ['K12', '60'],
    ['Q1 HE', '75'], ['Q1 Max', '75'], ['Q2 Max', '65'], ['Q3 Max', 'tkl'],
    ['Q4 HE', '60'], ['Q5 Max', '96'], ['Q6 Max', 'full'],
  ]],
  ['Razer', 'https://www.razer.com/synapse', [
    ['Huntsman Mini', '60'], ['Huntsman V3 Pro', 'full'],
    ['Huntsman V3 Pro Tenkeyless', 'tkl'], ['Huntsman V3 Pro Mini', '60'],
    ['BlackWidow V3', 'full'], ['BlackWidow V4 Pro', 'full'],
    ['BlackWidow V4 75%', '75'], ['BlackWidow V4 Pro 75%', '75'],
  ]],
  ['Logitech G', 'https://www.logitechg.com/en-us/innovation/g-hub.html', [
    ['PRO X 60', '60'], ['PRO X TKL', 'tkl'], ['PRO X TKL RAPID', 'tkl'],
    ['G515 LIGHTSPEED TKL', 'tkl'], ['G915 X', 'full'],
    ['G915 X LIGHTSPEED', 'full'], ['G915 X LIGHTSPEED TKL', 'tkl'],
  ]],
  ['Logitech', 'https://www.logitech.com/en-us/software/logi-options-plus.html', [
    ['MX Keys S', 'full'], ['MX Keys Mini', '75'], ['MX Mechanical', 'full'],
    ['MX Mechanical Mini', '75'], ['K780 Multi-Device', '96'],
  ]],
  ['Corsair', 'https://www.corsair.com/us/en/s/icue', [
    ['K55 RGB', 'full'], ['K65 RGB MINI', '60'], ['K65 PLUS WIRELESS', '75'],
    ['K70 RGB MK.2', 'full'], ['K70 RGB PRO', 'full'], ['K70 RGB TKL', 'tkl'],
    ['K95 RGB PLATINUM XT', 'full'], ['K100 RGB', 'full'], ['K100 AIR WIRELESS', 'full'],
  ]],
  ['SteelSeries', 'https://steelseries.com/en-ca/gg/download', [
    ['Apex 3', 'full'], ['Apex 3 TKL', 'tkl'], ['Apex 5', 'full'], ['Apex 7', 'full'],
    ['Apex 9 Mini', '60'], ['Apex 9 TKL', 'tkl'], ['Apex Pro Mini', '60'],
    ['Apex Pro Gen 3', 'full'], ['Apex Pro TKL Gen 3', 'tkl'], ['Apex Pro Mini Gen 3', '60'],
  ]],
  ['ASUS ROG', 'https://rog.asus.com/us/armoury-crate/', [
    ['Azoth', '75'], ['Falchion', '65'], ['Falchion RX Low Profile', '65'],
    ['Strix Scope', 'full'], ['Strix Scope II 96 Wireless', '96'], ['Claymore', 'full'],
  ]],
  ['Ducky', 'https://ducky.global/pages/downloads', [
    ['One 2', 'full'], ['One 2 TKL', 'tkl'], ['One 2 SF', '65'], ['One 2 Mini', '60'],
    ['One 3', 'full'], ['One 3 TKL', 'tkl'], ['One 3 SF', '65'], ['One 3 Mini', '60'],
  ]],
  ['HyperX', 'https://hyperx.com/pages/ngenuity', [
    ['Alloy Origins', 'full'], ['Alloy Origins Core', 'tkl'], ['Alloy Origins 60', '60'],
    ['Alloy Origins 65', '65'], ['Alloy Core RGB', 'full'], ['Alloy FPS Pro', 'tkl'],
    ['Alloy Rise', 'full'], ['Alloy Rise 75', '75'],
  ]],
  ['Glorious', 'https://www.gloriousgaming.com/pages/software', [
    ['GMMK PRO', '75'], ['GMMK 2 Compact 65%', '65'], ['GMMK Eternal 96%', '96'],
    ['GMMK 3 HE 65%', '65'], ['GMMK 3 HE 75%', '75'], ['GMMK 3 HE 100%', 'full'],
  ]],
  ['Cooler Master', 'https://masterplus.coolermaster.com/', [
    ['CK530 V2', 'tkl'], ['CK550 V2', 'full'], ['CK721', '65'],
    ['SK622', '60'], ['SK652', 'full'], ['MK770', '96'],
  ]],
  ['CHERRY', 'https://www.cherry.de/en-us/products/software-services/cherry-utility', [
    ['MX BOARD 3.0S', 'full'], ['MX 8.2 TKL Wireless', 'tkl'],
    ['STREAM KEYBOARD', 'full'], ['STREAM KEYBOARD TKL', 'tkl'],
  ]],
  ['NZXT', 'https://nzxt.com/software/cam', [
    ['Function', 'full'], ['Function Tenkeyless', 'tkl'], ['Function MiniTKL', '75'],
    ['Function 2', 'full'], ['Function 2 MiniTKL', '75'], ['Function Elite MiniTKL', '75'],
  ]],
  ['FILCO', 'https://diatec.co.jp/support/pdf/CV3_Manual_A4.pdf', [
    ['Majestouch Convertible 3', 'full'],
  ]],
  ['Das Keyboard', 'https://support.daskeyboard.com/', [
    ['4 Professional', 'full'], ['4 Ultimate', 'full'], ['6 Professional', 'full'],
  ]],
  ['ROCCAT', 'https://support.turtlebeach.com/s/swarm-guide', [
    ['Vulcan TKL', 'tkl'],
  ]],
  ['Turtle Beach', 'https://support.turtlebeach.com/s/article/what-is-swarm-ii?language=en_US', [
    ['Vulcan II Mini', '65'], ['Vulcan II TKL Pro', 'tkl'],
  ]],
  ['EVGA', 'https://www.evga.com/support/download/', [
    ['Z12', 'full'], ['Z15', 'full'], ['Z20', 'full'],
  ]],
  ['Alienware', 'https://www.dell.com/support/kbdoc/en-us/000127708/installing-and-configuring-the-alienware-command-center-software-for-your-alienware-gaming-keyboards-and-mice', [
    ['AW310K', 'full'], ['AW410K', 'full'], ['AW420K', 'tkl'], ['AW510K', 'full'],
    ['Pro Wireless Gaming Keyboard', '75'],
  ]],
  ['Apple', 'https://support.apple.com/en-ie/guide/mac-help/kbdm162/27/mac/27', [
    ['Magic Keyboard', '75'], ['Magic Keyboard with Touch ID', '75'],
    ['Magic Keyboard with Numeric Keypad', 'full'], ['Magic Keyboard with Touch ID and Numeric Keypad', 'full'],
  ]],
  ['Microsoft', 'https://www.microsoft.com/en-us/surface/accessories/', [
    ['Surface Keyboard (2nd Edition)', 'full'], ['Designer Compact Keyboard', '75'],
    ['Ergonomic Keyboard', 'full'],
  ]],
  ['HHKB', 'https://hhkeyboard.us/support/', [
    ['Professional CLASSIC', '60'], ['Professional HYBRID', '60'],
    ['Professional HYBRID Type-S', '60'], ['Studio', '60'],
  ]],
];
