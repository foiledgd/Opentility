import { guide } from '../../../lib/guides';
export const dynamic = 'force-dynamic';
export function GET(request: Request) { return guide(request, 'connect'); }
