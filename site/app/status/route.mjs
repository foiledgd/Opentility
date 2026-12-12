const styles = `
@font-face {
  font-family: Nunito;
  src: url(/nunito.woff2) format('woff2');
  font-weight: 200 1000;
  font-display: swap;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: #17191b;
  color: #e8e9eb;
  font:
    550 1.05rem/1.5 Nunito,
    system-ui,
    sans-serif;
  letter-spacing: -0.02em;
}
main {
  width: min(540px, 90%);
  margin: clamp(20px, 7vh, 80px) auto;
}
header,
header span,
.path {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  font-weight: 900;
  font-size: 1.5rem;
  letter-spacing: -0.05em;
}
header span {
  margin-left: auto;
  color: #ffd45c;
  font-size: 0.93rem;
  font-weight: 700;
  letter-spacing: -0.015em;
}
header span:before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 100%;
  background: currentColor;
}
header [data-online='true'] {
  color: #78e6bc;
}
section {
  margin: 24px auto;
  background: #212325;
  border: 1px solid #313438;
  border-radius: 15px;
  padding: clamp(18px, 5vw, 34px);
}
h1 {
  font-size: clamp(1.58rem, 6vw, 2.15rem);
  margin: 22px 0 5px;
  font-weight: 850;
  letter-spacing: -0.045em;
}
p {
  margin: 0 0 22px;
}
p,
small,
footer {
  color: #b6bec6;
}
b {
  font-weight: 790;
  color: #f0f1f1;
}
.path {
  border-top: 1px solid #363a3d;
  gap: 18px;
  padding-top: 16px;
  margin-top: 16px;
}
.path::before {
  content: "";
  height: 2.4rem;
  width: 3px;
  background: #ffd45c;
  border-radius: 6px;
}
small {
  display: block;
  font-size: 0.96rem;
}
footer {
  font-size: 0.95rem;
  margin: 0 4px;
}
.keyboard {
  background: #101113;
  padding: 2.2%;
  display: grid;
  gap: clamp(2px, 0.5vw, 4px);
  border-radius: 9px;
}
.keyboard div {
  display: flex;
  gap: clamp(2px, 0.5vw, 4px);
  aspect-ratio: 18;
}
.keyboard i {
  border-radius: 12%/18%;
  opacity: 0.94;
}
`;

// Static art and text only. The health check never fetches user records.
const keyboard = [15, 15, 14, 13, 9].map((count, row) => {
  const keys = Array.from({ length: count }, (_, key) => {
    const width = row === 4 ? (key === 3 ? 6.2 : 1.15)
      : key === 0 ? [1, 1.5, 1.8, 2.3][row]
      : key === count - 2 ? [2, 1.5, 2.2, 2.7][row] : 1;
    return `<i style="flex:${width};background:hsl(${38 + key * 16 + row * 18} 88% 62%)"></i>`;
  });
  return '<div>' + keys.join('') + '</div>';
}).join('');

export async function statusPage(db) {
  let online = false;
  try {
    online = !!(await db?.prepare('SELECT 1 AS ok FROM presets LIMIT 0').all())?.success;
  } catch {
    // Availability is public. Internal database errors stay private.
  }
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Opentility · Community status</title>
  <link rel="icon" href="/favicon.svg">
  <style>${styles}</style>
</head>
<body>
<main>
  <header>
    <img src="/favicon.svg" alt="" width="37" height="37">
    Opentility
    <span data-online="${online}">${online ? 'Online' : 'Unavailable'}</span>
  </header>
  <section>
    <div class="keyboard" aria-hidden="true">${keyboard}</div>
    <h1>Community presets</h1>
    <p>${online ? 'Open <a href="/">Opentility</a> to browse and share presets.'
      : 'The gallery is unavailable. You can still use local profiles in <a href="/">Opentility</a>.'}</p>
    <div class="path"><div><b>RGB Settings</b><small>Community · Lighting presets</small></div></div>
    <div class="path"><div><b>My Profiles</b><small>Community · Keyboard presets</small></div></div>
  </section>
  <footer>Published presets are public. To delete a post, open it in the same browser or app profile you used to publish it and select <b>Remove post</b>.</footer>
</main>
</body>
</html>`;
  return new Response(html, {
    status: online ? 200 : 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'hid=(), camera=(), microphone=()',
      'Content-Security-Policy': "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'",
      'X-Robots-Tag': 'noindex, nofollow, noarchive',
    },
  });
}
