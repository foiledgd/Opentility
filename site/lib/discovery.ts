// Host names and page metadata are fixed. Do not reflect user-provided query strings
// or host headers into links, JSON-LD or sitemaps.
export const origin = 'https://opentility.kamiliscool.com';
export const brandOrigin = 'https://kamiliscool.com';
export const brandHost = 'kamiliscool.com';
export const github = 'https://github.com/foiledgd/Opentility';
export const oldHost = 'attackting.kamiliscool.com';
export const galleryHost = 'presets.kamiliscool.com';
export const pages = {
  home: {
    path:'/', label:'Opentility',
    title:'Opentility · Keyboard and mouse tools for Windows and web',
    description:'Test keys and mouse buttons, save profiles, remap compatible devices and tune supported RGB lighting. Opentility checks hardware features before enabling controls.',
    image:'digital', alt:'Opentility Key Tester with live key activity and a full-size keyboard layout', width:1480,height:1000
  },
  boards:{
    path:'/keyboards',label:'Keyboard compatibility',
    title:'Keyboard compatibility and layout finder | Opentility',
    description:'Find your keyboard by brand or model. Check which layouts, analog travel readings, lighting controls and onboard settings Opentility can test over USB.',
    image:'digital',alt:'Opentility Key Tester with live key activity and a full-size keyboard layout',width:1480,height:1000
  },
  connect:{
    path:'/guides/connect-keyboard',label:'USB setup',
    title:'Connect a USB keyboard in Chrome or Edge | Opentility',
    description:'Pair your keyboard with Opentility over WebHID. Fix a missing device prompt, check USB permissions and see why a keyboard setting is greyed out.',
    image:'usb-picker',alt:'Connect a keyboard dialog with the Choose USB device and Show all HID devices options',width:1390,height:930
  },
  x68:{
    path:'/guides/attack-shark-x68-he',label:'X68 HE setup',
    title:'Attack Shark X68 HE settings and Rapid Trigger | Opentility',
    description:'Check your X68 HE or X68 Pro HE revision, adjust actuation, set Rapid Trigger press and release distances, and verify that settings saved to your keyboard.',
    image:'remap',alt:'An Attack Shark X68 HE in the Opentility editor with shortcuts assigned to two keys',width:1520,height:1210
  },
  via:{
    path:'/guides/via-keyboards',label:'VIA remapping',
    title:'Remap keys and layers on a VIA keyboard | Opentility',
    description:'Find a VIA definition, back up the original keymap and remap one key on the correct layer. Learn when your keyboard needs a manufacturer JSON file.',
    image:'via-editor',alt:'The ANGLE65 VIA editor with the base layer selected and a key highlighted',width:1430,height:930
  },
  rgb:{
    path:'/guides/rgb-lighting',label:'RGB lighting',
    title:'Keyboard RGB lighting, effects and per-key colours | Opentility',
    description:'Change RGB effects and per-key colours on supported keyboards. Learn which lighting settings save to your board and which last for one session.',
    image:'digital',alt:'Opentility Key Tester with live key activity and a full-size keyboard layout',width:1480,height:1000
  },
  about:{
    path:'/about',label:'About Opentility',
    title:'Opentility | Keyboard and mouse tools for Windows and the web',
    description:'Test keys and mice, edit supported DPI, polling and RGB settings in the web app. Download Opentility for Windows for software shortcuts and gamepad output.',
    image:'digital',alt:'Opentility Key Tester with live key activity and a full-size keyboard layout',width:1480,height:1000
  }
} as const;
export type PageName = keyof typeof pages;
export const names = Object.keys(pages) as PageName[];
export const escapeHTML=(s:string)=>s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export const shot=(image:string)=>image.startsWith('/')?image:'/screenshots/6.3/'+image+'.png';
export const quiet='<meta name="robots" content="noindex, nofollow, noarchive">';
export const offSite=(host:string)=>host===galleryHost||host===oldHost;
export function head(which:PageName, index=true){
  const page=pages[which];
  const siteOrigin=which==='about'?brandOrigin:origin;
  const url=which==='about'?brandOrigin+'/':origin+page.path,image=origin+shot(page.image);
  const title=escapeHTML(page.title), description=escapeHTML(page.description), alt=escapeHTML(page.alt);
  const base='<title>'+title+'</title>\n<meta name="description" content="'+description+'">';
  if(!index)return base+'\n'+quiet;
  const siteId=siteOrigin+'/#website';
  const homePage=which==='home'||which==='about';
  const graph:Record<string,unknown>[]=[{
    '@type':which==='boards'?'CollectionPage':'WebPage','@id':url+'#page',
    name:page.title,url,description:page.description,inLanguage:'en',image,
    isPartOf:{'@id':siteId},...(homePage?{}:{breadcrumb:{'@id':url+'#breadcrumb'}})
  }];
  if(homePage){
    graph.unshift({'@type':'WebSite','@id':siteId,name:'Opentility',url:siteOrigin+'/',inLanguage:'en',sameAs:github});
  }else{
    graph.push({'@type':'BreadcrumbList','@id':url+'#breadcrumb',itemListElement:[
      {'@type':'ListItem',position:1,name:'Opentility',item:origin+'/'},
      {'@type':'ListItem',position:2,name:page.label,item:url}
    ]});
  }
  const json=JSON.stringify({'@context':'https://schema.org','@graph':graph}).replace(/</g,'\\u003c');
  return [base,'<link rel="canonical" href="'+url+'">',
    '<meta name="robots" content="index, follow, max-image-preview:large">',
    '<meta property="og:site_name" content="Opentility">',
    '<meta property="og:type" content="'+(which==='home'||which==='boards'||which==='about'?'website':'article')+'">',
    '<meta property="og:title" content="'+title+'">',
    '<meta property="og:description" content="'+description+'">',
    '<meta property="og:url" content="'+url+'">',
    '<meta property="og:image" content="'+image+'">',
    '<meta property="og:image:type" content="image/png">',
    '<meta property="og:image:width" content="'+page.width+'">',
    '<meta property="og:image:height" content="'+page.height+'">',
    '<meta property="og:image:alt" content="'+alt+'">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="'+title+'">',
    '<meta name="twitter:description" content="'+description+'">',
    '<meta name="twitter:image" content="'+image+'">',
    '<meta name="twitter:image:alt" content="'+alt+'">',
    '<script type="application/ld+json">'+json+'</script>'].join('\n');
}
export const secure={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'};
export function robots(request:Request){
  const {hostname}=new URL(request.url);
  // Permit crawlers to read the gallery's noindex directive. Never advertise
  // its URLs, account endpoints or legacy workspace in a public sitemap.
  const body='User-agent: *\nAllow: /\n'+(offSite(hostname)?'':'\nSitemap: '+(hostname===brandHost?brandOrigin:origin)+'/sitemap.xml\n');
  return new Response(body,{headers:{...secure,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=1800'}});
}
export function sitemap(request:Request){
  const host=new URL(request.url).hostname;
  if(offSite(host))return unavailable();
  const locations=host===brandHost?[brandOrigin+'/']:names.filter(n=>n!=='about').map(n=>origin+pages[n].path);
  const urls=locations.map(url=>'  <url><loc>'+url+'</loc></url>').join('\n');
  const body='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls+'\n</urlset>\n';
  return new Response(body,{headers:{...secure,'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=1800'}});
}
export function unavailable(){
  return new Response('Page unavailable',{status:404,headers:{...secure,'X-Robots-Tag':'noindex','Content-Type':'text/plain; charset=utf-8'}});
}
export const guideLink=(n:PageName,external=false,fromBrand=false)=>'<a href="'+(n==='about'?brandOrigin+'/':(fromBrand?origin:'')+pages[n].path)+'"'+(external?' target="_blank" rel="noopener noreferrer"':'')+'>'+pages[n].label+'</a>';
export const editorFooter='<footer class="web-guides">'+
  '<p><strong>Opentility</strong> · Test keys and mouse buttons, save profiles and tune supported device settings.</p>'+
  '<nav aria-label="Keyboard guides">'+names.slice(1).filter(n=>n!=='x68').map(n=>guideLink(n,true)).join('')+
  '<a href="'+github+'" target="_blank" rel="noopener noreferrer">GitHub</a></nav></footer>';
