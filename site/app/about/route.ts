import { overview } from '../../lib/overview';
import { brandHost, brandOrigin } from '../../lib/discovery';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  if(new URL(request.url).hostname===brandHost) return new Response(null,{status:308,headers:{Location:brandOrigin+'/'}});
  return overview(request);
}
