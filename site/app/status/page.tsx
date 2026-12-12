import { env } from 'cloudflare:workers';
import { Sun, Keyboard } from 'lucide-react';
export const dynamic = 'force-dynamic';
export default async function Status() {
  let healthy = false;
  try {
    healthy = !!(await env.DB?.prepare('SELECT 1 AS ok FROM presets LIMIT 0').all())?.success;
  } catch {}
  return (
    <main>
      <header>
        <img src="/favicon.svg" alt="" width="37" height="37" />
        Opentility
        <span data-online={healthy}>{healthy ? 'Online' : 'Unavailable'}</span>
      </header>
      <section>
        <div className="keyboard" aria-hidden="true">
          {Array.from({ length: 5 }, (_, r) => (
            <div key={r}>
              {Array.from({ length: [15, 15, 14, 13, 9][r] }, (_, c) => (
                <i
                  key={c}
                  style={{
                    flex:
                      r === 4 && c === 3
                        ? 6.2
                        : r === 4
                          ? 1.15
                          : c === 0
                            ? [1, 1.5, 1.8, 2.3][r]
                            : c === [13, 13, 12, 11][r]
                              ? [2, 1.5, 2.2, 2.7][r]
                              : 1,
                    background: 'hsl(' + (38 + c * 16 + r * 18) + ' 88% 62%)',
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        <h1>Community presets</h1>
        <p>
          Open <a href="https://opentility.kamiliscool.com/">Opentility</a> in a browser or on Windows. Choose either gallery under <b>Keyboard</b>.
        </p>
        <div className="path">
          <Sun />
          <div>
            <b>RGB Settings</b>
            <small>Community · Lighting presets</small>
          </div>
        </div>
        <div className="path">
          <Keyboard />
          <div>
            <b>My Profiles</b>
            <small>Community · Keyboard presets</small>
          </div>
        </div>
      </section>
      <footer>
        Published presets are public. To remove yours, open it in the same app profile you used to
        publish and select <b>Remove post</b>.
      </footer>
    </main>
  );
}
