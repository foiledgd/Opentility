import { pages, head, shot, PageName, names, github, offSite, secure, unavailable, guideLink, origin, brandOrigin, brandHost } from './discovery';
import { googleTagHead, googleTagPolicy } from './google-tag';

export type Guide = Exclude<PageName,'home'|'boards'|'about'>;
export function page(request:Request, key:Exclude<PageName,'home'>, body:string) {
  const host=new URL(request.url).hostname;
  if(offSite(host)) return unavailable();
  const brand=key==='about';
  if(host===brandHost && !brand) return new Response(null,{status:308,headers:{...secure,Location:origin+pages[key].path}});
  const menu=names.slice(1).filter(n=>n!==key&&n!=='x68'&&(!brand||n!=='boards')).map(n=>guideLink(n,false,host===brandHost)).join('');
  // Keep published homepage asset versions for cached documents. New markup
  // must use new asset URLs when its CSS/JS contracts change.
  const content=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
${googleTagHead(request)}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#17191b">
${head(key)}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/nunito.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/manual-v1.css">
${brand?'<link rel="stylesheet" href="/overview-v4.css">':''}
${key==='boards'?'<script src="/finder-v1.js" defer></script>':''}
</head>
<body${brand?' class="overview"':''}>
<header><div class="bar">
<a class="word" href="${brandOrigin}/" aria-label="Opentility"><img src="/favicon.svg" width="32" height="32" alt=""><b>OPEN<span>TILITY</span></b></a>
<nav aria-label="Main">${brand?'<a href="'+origin+'/keyboards">Compatibility</a><a href="'+github+'">GitHub</a>':'<a href="'+origin+'/keyboards">Keyboards</a><a href="'+origin+'/guides/connect-keyboard">Setup</a><a class="open" href="'+origin+'/">Open editor</a>'}</nav>
</div></header>
<main>
${brand?'':'<nav class="trail"  aria-label="Breadcrumb"><a href="/">Opentility</a><span aria-hidden="true">/</span><span aria-current="page">'+pages[key].label+'</span></nav>'}
${body}
</main>
<footer><nav aria-label="Explore Opentility">${menu}${brand?'':'<a href="'+origin+'/downloads/Opentility-7.2.0-Setup.exe">Windows download</a>'}<a href="${github}">GitHub</a></nav>
${brand?'':'<p>Opentility is an independent keyboard and mouse utility. Hardware features depend on the USB interface and firmware revision.</p>'}</footer>
</body></html>`;
  return new Response(content,{headers:{
    ...secure,'Content-Type':'text/html; charset=utf-8','Cache-Control':brand?'no-store':'public, max-age=300, stale-while-revalidate=600',
    'Permissions-Policy':'hid=(), camera=(), microphone=()',
    'Content-Security-Policy':googleTagPolicy(request,"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'")
  }});
}
export function renderGuide(request:Request,key:Guide,title:string,intro:string,caption:string|null,body:string){
  const {image,alt,width,height}=pages[key];
  return page(request,key,`
    <article class="guide">
      <div class="chapter${caption?'':' steps'}">
        <h1>${title}</h1><p class="intro">${intro}</p>
        <a class="jump" href="${origin}/">Open Opentility</a>
      </div>
      ${caption?`<figure><a href="${shot(image)}"><img src="${shot(image)}" fetchpriority="high" alt="${alt}" width="${width}" height="${height}"></a>
      <figcaption>${caption}</figcaption></figure>`:''}
      <div class="steps">${body}</div>
    </article>`);
}
