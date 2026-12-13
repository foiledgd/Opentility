import {env} from 'cloudflare:workers';
import {after} from 'next/server';
import {serveSupport} from '../../../lib/support.mjs';
import {sendSupportEmail,supportEmailEnabled} from '../../../lib/support-mail.mjs';
export const dynamic='force-dynamic';
const serve=(request:Request)=>serveSupport(request,env.DB,{
  emailEnabled:supportEmailEnabled(env),notify:(ticket:unknown)=>sendSupportEmail(ticket,env),waitUntil:after,
});
export const GET=serve;
export const POST=serve;
export const OPTIONS=serve;
