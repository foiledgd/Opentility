// Suggested tester layouts only. Never use these labels to select a USB protocol.
// Each entry is [brand, official configuration or support page, [[model, layout]]].
// See docs/enthusiast.md for manufacturer references and layout approximations.
const enthusiastBoards = [
  ['Akko', 'https://en.akkogear.com/download/', [
    ['3061S HE', '60'], ['5075B Plus', '75'], ['MOD 007B HE', '75'],
    ['5087 V3 HE', 'tkl'], ['3098B Plus', '96'], ['5108B Plus', 'full'],
  ]],
  ['MonsGeek', 'https://www.monsgeek.com/download/', [
    ['M1 V5 HE', '75'], ['M1 V5 TMR', '75'], ['M2 V5 HE', '96'],
    ['M3 V5 HE', 'tkl'],
  ]],
  ['DrunkDeer', 'https://drunkdeer.com/pages/downloads', [
    ['A75', '75'], ['A75 Pro', '75'], ['A75 Ultra', '75'],
    ['G60', '60'], ['G65', '65'], ['G75', '75'],
    ['X60HE', '60'], ['X60 Future', '60'],
  ]],
  ['Varmilo', 'https://varmilo.com/pages/manual', [
    ['Muse65 HE', '65'], ['Minilo 65', '65'], ['Minilo75 HE', '75'],
    ['Minilo98 Pro', '96'],
  ]],
  ['NuPhy', 'https://nuphy.com/pages/firmware', [
    ['Air60 HE', '60'], ['Air75 HE', '75'], ['Air75 V2', '75'],
    ['Air96 V2', '96'], ['Halo65 HE', '65'], ['Field75 HE', '75'],
    ['Gem80', 'tkl'],
  ]],
  ['MADLIONS', 'https://f.gg/pages/fgg-hub', [
    ['MAD60 HE', '60'], ['MAD68 HE', '65'], ['MAD60 V2', '60'],
    ['MAD68 V2', '65'], ['FIRE68', '65'], ['TITAN 75 Turbo', '75'],
  ]],
  ['MCHOSE', 'https://www.mchose.store/pages/mchose-hub', [
    ['Ace 60', '60'], ['Ace 68', '65'], ['Ace 68 V2', '65'],
    ['Ace 75', '75'], ['Jet 75', '75'], ['GX87', 'tkl'],
    ['K99', '96'],
  ]],
  ['Womier', 'https://womierkeyboard.com/pages/softwares', [
    ['WK61', '60'], ['SK65', '65'], ['SK75', '75'],
    ['RD75', '75'],
  ]],
  ['MelGeek', 'https://www.melgeek.com/pages/download', [
    ['MADE68 Pro+', '65'], ['MADE68 Ultra+', '65'], ['MADE68 Ultra V2', '65'],
    ['MADE84 Pro', '75'],
  ]],
  ['WOBKEY', 'https://wiki.wobkey.com/', [
    ['Rainy75', '75'], ['Rainy75 RT', '75'], ['Crush 80 Reboot Pro', 'tkl'],
  ]],
  ['IQUNIX', 'https://support.iqunix.com/', [
    ['EZ60 HE', '60'], ['EZ63 HE', '60'], ['EZ75 HE', '75'],
    ['EZ80 HE', 'tkl'], ['Magi65', '65'],
  ]],
  ['Lofree', 'https://www.lofree.co/pages/download-center', [
    ['Flow84', '75'], ['Flow100', '96'], ['Flow Lite84', '75'],
    ['Flow Lite100', '96'],
  ]],
  ['VGN', 'https://vgnlab.com/pages/vgn-hub', [
    ['FLASH 68HE', '65'], ['FLASH 75HE', '75'], ['V87 V2', 'tkl'],
    ['V98 Pro V4', '96'], ['V108', 'full'],
  ]],
  ['ATK', 'https://hub.atk.pro/', [
    ['RS6+', '65'], ['RS7 V2', '75'], ['A98', '96'],
    ['V100', '96'],
  ]],
  ['Endgame Gear', 'https://endgamegear.com/pages/downloads', [
    ['KB65HE', '65'], ['KB65HE 8k', '65'],
  ]],
  ['Pulsar', 'https://www.pulsar.gg/pages/download', [
    ['PCMK 2 HE TKL', 'tkl'], ['PCMK 3 HE TKL', 'tkl'], ['PCMK 3 HE 60', '60'],
  ]],
  ['Arbiter Studio', 'https://arbiterstudio.com/pages/web-app', [
    ['Polar 65', '65'], ['Polar 65 Dual Rail', '65'], ['Polar 65 Pro', '65'],
    ['Polar 75 Pro', '75'],
  ]],
  ['KBDfans', 'https://kbdfans.com/pages/configurator-1', [
    ['Tofu60 2.0', '60'], ['Tofu65 2.0', '65'], ['Tofu84', '75'],
    ['Tiger 80', 'tkl'],
  ]],
];
