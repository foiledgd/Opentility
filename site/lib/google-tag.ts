// Public website analytics only. Keep development, legacy and gallery hosts untagged.
const hosts = new Set(['opentility.kamiliscool.com', 'kamiliscool.com']);
const container = 'GTM-NQ8NLTB5';
// Initialize before the async container. Account/support details are not conversion data.
const initialize = "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});gtag('set','user_data',{});gtag('js',new Date());";
const initializeHash = '0m9pnFCgcxMp+7G/3Jhf4UQqW1Xklfl/f7UvyxfqpPw=';
const enabled = (request: Request) => hosts.has(new URL(request.url).hostname);

export function googleTagHead(request: Request) {
  if (!enabled(request)) return '';
  return `<script>${initialize}</script>\n<script async src="https://www.googletagmanager.com/gtm.js?id=${container}"></script>`;
}

export function googleTagPolicy(request: Request, policy: string) {
  if (!enabled(request)) return policy;
  const directives = new Map(policy.split(';').filter(part => part.trim()).map(part => {
    const [name, ...sources] = part.trim().split(/\s+/);
    return [name, sources] as const;
  }));
  const google = 'https://www.googletagmanager.com';
  const analytics = 'https://*.google-analytics.com';
  const additions: Record<string, string[]> = {
    'script-src': [`'sha256-${initializeHash}'`, google],
    'connect-src': [google, analytics, 'https://analytics.google.com', 'https://*.analytics.google.com', 'https://www.google.com'],
    'img-src': [google, analytics],
  };
  for (const [name, sources] of Object.entries(additions)) {
    directives.set(name, [...new Set([...(directives.get(name) || []), ...sources])]);
  }
  return [...directives].map(([name, sources]) => [name, ...sources].join(' ')).join('; ');
}
