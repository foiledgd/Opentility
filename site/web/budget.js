// The layout selects a digital key tester, never a USB protocol or firmware.
// Links lead to manufacturer support pages. See docs/budget.md for sources.
const budgetBoards = [
  ['Aigo', '', [
    ['A68', '65'], ['A87', 'tkl'], ['A100', '96'],
  ]],
  ['AJAZZ', 'https://www.a-jazz.com/en/col.jsp?id=160', [
    ['AK35I V4', 'full'], ['AK680', '65'], ['AK680 MAX', '65'],
    ['AK820', '75'], ['AK820 Pro', '75'], ['AK820 MAX Ultra HE', '75'],
    ['AK870 V2', 'tkl'], ['AK980', '96'],
  ]],
  ['AULA', 'https://www.aulastar.com/aula-hub/', [
    ['F65', '65'], ['F75', '75'], ['F75 MAX', '75'], ['F75 HE', '75'],
    ['F87', 'tkl'], ['F87 Pro', 'tkl'], ['F98', '96'], ['F99', '96'],
    ['F108 Pro', 'full'],
  ]],
  ['AULA', 'https://www.aulastar.com/aula-hub/', [
    ['WIN60 HE', '60'], ['WIN60 HE Pro', '60'], ['WIN60 HE Max', '60'],
    ['WIN68 HE', '65'], ['WIN68 HE Pro', '65'], ['WIN68 HE Max', '65'],
    ['WIN68 HE Ultra', '65'],
  ]],
  ['BOYI', 'https://www.boyikeyboard.com/Software-Driver.html', [
    ['Joker61', '60'], ['TD66', '65'], ['GMK67', '65'], ['GMK75', '75'],
  ]],
  ['DIERYA', 'https://www.kemove.com/pages/drivers', [
    ['DK61SE', '60'], ['DK63', '60'], ['DK68', '65'], ['DK81E', '75'],
  ]],
  ['E-YOOSO', 'https://e-yooso.com/download', [
    ['Z-11', '60'], ['Z-686', '65'], ['Z-104', 'full'],
    ['HZ-68', '65'], ['HZ-99', '96'],
  ]],
  ['EPOMAKER', 'https://epomaker.com/blogs/software', [
    ['TH66', '65'], ['TH80', '75'], ['TH87', 'tkl'],
    ['TH96', '96'], ['TH108', 'full'], ['RT100', '96'], ['EP84', '75'],
  ]],
  ['Fantech', 'https://fantechworld.com/pages/download-keyboard', [
    ['MAXFIT61 MK857', '60'], ['MAXFIT67 MK858', '65'], ['MAXFIT81', '75'],
  ]],
  ['GamaKay', 'https://gamakay.com/pages/downloads', [
    ['MK61', '60'], ['TK68 HE', '65'], ['TK75', '75'], ['TK75 HE', '75'],
  ]],
  ['HAVIT', 'https://havitsmart.com/pages/driver-download', [
    ['HV-KB390L', 'tkl'], ['KB892L', 'tkl'],
  ]],
  ['KEMOVE', 'https://www.kemove.com/pages/drivers', [
    ['K61', '60'], ['K68', '65'], ['K87', 'tkl'], ['K98', '96'],
  ]],
  ['LEAVEN', '', [
    ['K61', '60'], ['K68', '65'], ['K610', '60'], ['K620', '60'],
    ['K780', '75'], ['H68', '65'], ['H96', '96'],
  ]],
  ['MageGee', 'https://www.magegee.com/drivers.html', [
    ['MK-BOX', '65'], ['Air68', '65'], ['SKY81', '75'],
    ['Light87', 'tkl'], ['SKY98', '96'], ['Captain87', 'tkl'],
  ]],
  ['Motospeed', 'https://motospeed.cc/client-driver/', [
    ['CK61', '60'], ['CK62', '60'], ['CK104', 'full'],
  ]],
  ['Redragon', 'https://redragonshop.com/pages/software', [
    ['K530 Pro Draconic', '60'], ['K552 Kumara', 'tkl'], ['K556 Devarajas', 'full'],
    ['K580 Vata', 'full'], ['K617 Fizz', '60'], ['K617 Fizz HE', '60'],
    ['K618 Horus', 'full'], ['K631 Pro Castor', '65'],
  ]],
  ['RedThunder', 'https://redthundergame.com/gsjj', [
    ['K10', 'full'], ['K62', '60'], ['K84', '75'],
  ]],
  ['Rii', '', [
    ['RK100', 'full'],
  ]],
  ['RK Royal Kludge', 'https://rkgamingstore.com/pages/software', [
    ['RK61', '60'], ['RK68', '65'], ['R65', '65'], ['R75', '75'],
    ['M75', '75'], ['RK84', '75'], ['R87', 'tkl'], ['RK96', '96'], ['S98', '96'],
  ]],
  ['Snpurdiri', '', [
    ['60% Wired Mechanical', '60'], ['65% Wired Membrane', '65'],
    ['104 Keys Wireless Combo', 'full'],
  ]],
  ['TMKB', 'https://www.kemove.com/pages/drivers', [
    ['T61SE', '60'], ['T68E', '65'],
  ]],
  ['YUNZII', 'https://www.yunzii.com/pages/software', [
    ['AL66', '65'], ['AL75', '75'], ['AL80', '75'], ['AL98', '96'],
  ]],
  ['ZIFRIEND', 'https://www.zifriend.net/pages/drivers-manuals', [
    ['ZA63', '60'], ['ZA68', '65'], ['ZA68 Pro', '65'],
    ['ZA87', 'tkl'], ['ZT82', '75'], ['ZT99', '96'],
  ]],
  ['ZIYOU LANG', '', [
    ['K61', '60'], ['K68', '65'], ['K87', 'tkl'], ['RK68', '65'], ['T60', '60'],
  ]],
];
