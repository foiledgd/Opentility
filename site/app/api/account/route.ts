import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '../../chatgpt-auth';
import {serveAccount} from '../../../lib/accounts.mjs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  // Legacy migration can only attach to a v6.2 member with an existing
  // trusted identity. New registrations and logins use no hosted identity.
  const legacy = request.headers.get('X-Opentility-Legacy')==='upgrade' &&
    request.headers.get('origin')!=='http://127.0.0.1:56868' ? await getChatGPTUser() : null;
  return serveAccount(request, env.DB, {userId:legacy?.userId ?? null, managerOwner:env.OPENTILITY_MANAGER_OWNER});
}
export function OPTIONS(request: Request) {
  return serveAccount(request, env.DB);
}
