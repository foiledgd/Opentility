import { brandHost, secure } from '../../lib/discovery';

export const dynamic = 'force-dynamic';

const game = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#110b46">
<title>Oddstar · The rare answer game</title>
<meta name="description" content="Play Oddstar, a timed word game where rare answers score more. Try a daily challenge, explore thousands of packs, or create your own.">
<link rel="icon" href="/oddstar-assets/star.svg">
<link rel="preload" href="/oddstar-assets/title.ttf" as="font" type="font/ttf" crossorigin>
<link rel="preload" href="/oddstar-assets/body.ttf" as="font" type="font/ttf" crossorigin>
<link rel="stylesheet" href="/oddstar-assets/game.css">
<link rel="canonical" href="https://kamiliscool.com/oddstar">
<meta property="og:title" content="Oddstar · The rare answer game">
<meta property="og:url" content="https://kamiliscool.com/oddstar">
<meta property="og:image" content="https://kamiliscool.com/oddstar-assets/sky.png">
</head>
<body>
<div id="scene" aria-hidden="true"><div id="stars"></div></div>
<main id="app"></main>
<dialog id="modal" aria-labelledby="modal-title"></dialog>
<div id="notice" role="status"></div>
<input id="file" type="file" accept=".json,application/json" hidden>
<noscript>Turn on JavaScript to play Oddstar.</noscript>
<script src="/oddstar-assets/icons.js"></script><script src="/oddstar-assets/decks.js"></script><script src="/oddstar-assets/library.js"></script><script src="/oddstar-assets/game.js"></script>
</body>
</html>
`;

export function GET(request: Request) {
  const {hostname} = new URL(request.url);
  return new Response(game, {
    headers: {
      ...secure,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Permissions-Policy': 'hid=(), camera=(), microphone=()',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'none'",
      ...(hostname === brandHost ? {} : {'X-Robots-Tag':'noindex, nofollow'})
    }
  });
}
