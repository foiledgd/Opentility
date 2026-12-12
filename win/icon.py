"""Optional: regenerate the launcher ICO from mark.svg with Pillow."""
from pathlib import Path
import re
from PIL import Image, ImageDraw

base = Path(__file__).resolve().parent
svg = (base / 'mark.svg').read_text(encoding='utf-8')
ink = re.search(r'fill="(#[0-9a-fA-F]{6})"', svg)[1]
steps = iter(re.search(r' d="(.+?)"', svg)[1].split())
image = Image.new('RGBA', (1024,1024))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((0,0,1023,1023), radius=210, fill='#181A1B')

def point():
    return float(next(steps)),float(next(steps))

for cmd in steps:
    if cmd == 'M':
        path = [point()]
    elif cmd == 'L':
        path.append(point())
    elif cmd == 'Q':
        start, mid, end = path[-1], point(), point()
        for i in range(1,101):
            t = i/100
            path.append(tuple((1-t)**2*a + 2*t*(1-t)*b + t*t*c for a,b,c in zip(start,mid,end)))
    elif cmd == 'Z':
        draw.polygon([(120+x*7.84,118+y*7.84) for x,y in path], fill=ink)
    else:
        raise ValueError(cmd)
image.save(base / 'icon.ico', sizes=[(n,n) for n in (16,20,24,32,40,48,64,128,256)])
