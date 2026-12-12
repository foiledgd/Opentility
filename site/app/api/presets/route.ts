import { env } from 'cloudflare:workers';
import { serve } from '../../../lib/presets.mjs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return serve(request, env.DB);
}
export function POST(request: Request) {
  return serve(request, env.DB);
}
export function OPTIONS(request: Request) {
  return serve(request, env.DB);
}
