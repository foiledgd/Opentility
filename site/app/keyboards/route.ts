import { directory } from '../../lib/directory';
export const dynamic='force-dynamic';
export function GET(request: Request) { return directory(request); }
