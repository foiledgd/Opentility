const glyphs={
  play:['M3 1h3v1h2v2h3v1h2v2h2v2h-2v2h-2v1H8v2H6v1H3z','#ffffcf','M4 2h1v11H4z'],
  calendar:['#241950','M1 2h2V0h2v2h6V0h2v2h2v1h1v10h-1v2H1v-1H0V3h1z','#dfdcff','M1 6h14v7H1z','#fff','M1 6h13v6H1z','#ff6383','M1 3h14v3H1z','#432279','M3 2h2v2H3zm8 0h2v2h-2z','#8344da','M7 6h2v2h2v1h-1v1H9v2H7v-2H6V9H5V8h2z'],
  cards:['#191243','M1 2h5V1h5v1h1v2h3v1h1v9h-1v1H6v-1H3v-1H1v-2H0V3h1z','#51e6e9','M1 3h3v8H2V8H1z','#ff849b','M4 2h7v1H6v1H5v8H4z','#fff3bb','M6 5h9v9H6z','#ffae39','M6 13h9v1H6z','#8950d3','M10 6h1v2h2v2h-2v2h-1v-2H8V8h2z'],
  trophy:['#1b1244','M3 0h10v2h3v5h-1v1h-1v1h-2v1h-2v3h2v1h1v2H3v-2h1v-1h2v-3H4V9H2V8H1V7H0V2h3z','#ffd33f','M1 3h3v1H2v2h1v1h2v1H3V7H2V6H1zm11 0h3v3h-1v1h-1v1h-2V7h2V6h1V4h-2zM4 1h8v7h-1v1H9v4h2v1H5v-1h2V9H5V8H4zM4 14h8v1H4z','#ef8123','M10 2h2v6h-1v1H9v1H7V9h2V8h1zM4 14h8v1H4z','#fff9bd','M4 1h8v1H4zm1 2h1v3H5zM5 13h3v1H5z'],
  sound:['M0 6h3V5h1V4h1V3h1V2h2v12H6v-1H5v-1H4v-1H3v-1H0zM10 5h1v1h1v4h-1v1h-1zM12 2h1v1h1v1h1v2h1v4h-1v2h-1v1h-1v1h-1v-2h1v-2h1V6h-1V4h-1z'],
  mute:['M0 6h3V5h1V4h1V3h1V2h2v12H6v-1H5v-1H4v-1H3v-1H0zM10 5h2v2h2V5h2v2h-2v2h2v2h-2V9h-2v2h-2V9h2V7h-2z'],
  help:['M5 1h6v1h2v2h1v3h-1v1h-2v1H9v2H6V8h1V7h2V6h2V4h-1V3H6v1H5v2H2V4h1V2h2zM6 13h3v2H6z'],
  star:['M7 0h2v2h1v2h1v1h5v2h-1v1h-1v1h-1v1h-1v2h1v3h-2v-1H9v-1H7v1H5v1H3v-3h1v-2H3V9H2V8H1V7H0V5h5V4h1V2h1z'],
  sparkle:['M7 0h2v4h1v2h2v1h4v2h-4v1h-2v2H9v4H7v-4H6v-2H4V9H0V7h4V6h2V4h1z'],
  plus:['M6 1h4v5h5v4h-5v5H6v-5H1V6h5z'],
  close:['M2 1h2v1h1v1h1v1h1v1h2V4h1V3h1V2h1V1h2v1h1v2h-1v1h-1v1h-1v1h-1v2h1v1h1v1h1v1h1v2h-1v1h-2v-1h-1v-1h-1v-1H9v-1H7v1H6v1H5v1H4v1H2v-1H1v-2h1v-1h1v-1h1V9h1V7H4V6H3V5H2V4H1V2h1z'],
  heart:['M2 2h4v1h1v1h2V3h1V2h4v1h1v1h1v5h-1v1h-1v1h-1v1h-2v1h-1v1H9v1H7v-1H6v-1H5v-1H3v-1H2v-1H1V9H0V4h1V3h1z'],
  search:['M3 1h7v1h1v1h1v7h-1v1h1v1h2v1h1v1h1v2h-3v-1h-1v-1h-1v-2H3v-1H2v-1H1V3h1V2h1zM4 3v1H3v5h1v1h5V9h1V4H9V3z'],
  clock:['M5 0h6v1h2v2h2v2h1v6h-1v2h-2v2h-2v1H5v-1H3v-2H1v-2H0V5h1V3h2V1h2zM5 2v1H3v2H2v6h1v2h2v1h6v-1h2v-2h1V5h-1V3h-2V2zM7 4h2v4h2v2H7z'],
  pause:['M2 2h4v12H2zm8 0h4v12h-4z'],
  check:['M1 7h2v1h1v1h1v1h1V9h1V8h1V7h1V6h1V5h1V4h1V3h1V2h2v3h-1v1h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H8v1H7v1H5v-1H4v-1H3v-1H2v-1H1z']
}
function icon(name,size=20,cls=''){
  let color='currentColor'
  let paths=glyphs[name].map(p=>p.startsWith('#')?(color=p,''):`<path fill="${color}" fill-rule="evenodd" d="${p}"/>`).join('')
  return `<svg class="icon ${cls}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges">${paths}</svg>`
}
