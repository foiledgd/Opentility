import { sitemap } from '../../lib/discovery';
export const dynamic = 'force-dynamic';
export function GET(request: Request) { return sitemap(request); }
