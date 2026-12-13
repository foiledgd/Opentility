// Only call after the account handler has verified its fresh signed envelope.
// Roles come from deployment configuration, never a public handle or request field.
const validOwner = value => typeof value === 'string' && /^(?:member:)?[a-f0-9]{64}$/.test(value);
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => object(value) && Object.keys(value).every(key => keys.includes(key));
const fault = (error, status=400) => Object.assign(Error(error), {status, code:error});
const reason = value => typeof value === 'string' && value.trim().length >= 3 && value.trim().length <= 240 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
const page = value => value === undefined ? 1 : Number.isSafeInteger(value) && value > 0 && value <= 1000 ? value : 0;
const search = value => value === undefined ? '' : typeof value === 'string' && value.length <= 40 ? value.trim() : null;
const ticketId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
export const isManager = (owner, configured) => /^member:[a-f0-9]{64}$/.test(configured || '') && owner === configured;
export const isBanned = async (db, owner) => !!await db.prepare('SELECT 1 FROM community_bans WHERE owner=? AND active=1').bind(owner).first();
export const publicVisibility = `NOT EXISTS(SELECT 1 FROM preset_moderation pm WHERE pm.post=p.id AND pm.removed=1) AND NOT EXISTS(SELECT 1 FROM community_bans cb WHERE cb.owner=p.owner AND cb.active=1)`;
const label = async owner => {
  const data = new TextEncoder().encode(owner.startsWith('member:') ? 'opentility-post:' + owner : '');
  const hash = owner.startsWith('member:') ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('') : owner;
  return 'Guest-' + hash.slice(0,8).toUpperCase();
};
const author = async (r, manager) => ({target:r.owner, handle:r.handle ? '@'+r.handle : '', label:await label(r.owner), banned:!!r.banned, protected:r.owner===manager});
const audit = (db, actor, action, target, message, now) => db.prepare('INSERT INTO moderation_audit(id,actor,action,target,reason,created) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),actor,action,target,message,now);

export async function managerAction(db, actor, configured, action, fields) {
  if(!isManager(actor,configured))throw fault('forbidden',403);
  if(!object(fields))throw fault('invalid');
  const now=Date.now();
  if(action==='posts') {
    if(!exact(fields,['page','filter','query']))throw fault('invalid');
    const p=page(fields.page), q=search(fields.query), filter=fields.filter||'all';
    if(!p || q===null || !['all','reported','removed'].includes(filter))throw fault('invalid');
    const reports="(SELECT count(*) FROM reactions r WHERE r.post=p.id AND r.action='report')";
    const {results}=await db.prepare(`SELECT p.id,p.owner,p.created,p.payload,m.handle,coalesce(pm.removed,0) AS removed,coalesce(pm.reason,'') AS reason,coalesce(cb.active,0) AS banned,${reports} AS reports,(SELECT count(*) FROM reactions r WHERE r.post=p.id AND r.action='like') AS stars FROM presets p LEFT JOIN members m ON m.owner=p.owner LEFT JOIN preset_moderation pm ON pm.post=p.id LEFT JOIN community_bans cb ON cb.owner=p.owner WHERE (?='' OR instr(lower(coalesce(m.handle,'')),lower(?))>0 OR instr(lower(p.payload),lower(?))>0) AND (?<>'reported' OR ${reports}>0) AND (?<>'removed' OR pm.removed=1) ORDER BY p.id DESC LIMIT 31 OFFSET ?`).bind(q,q,q,filter,filter,(p-1)*30).all();
    return {items:await Promise.all(results.slice(0,30).map(async r=>({number:r.id,author:await author(r,configured),created:r.created,payload:JSON.parse(r.payload),removed:!!r.removed,reason:r.reason,reports:r.reports,stars:r.stars}))),more:results.length>30,page:p};
  }
  if(action==='members') {
    if(!exact(fields,['page','filter','query']))throw fault('invalid');
    const p=page(fields.page),q=search(fields.query),filter=fields.filter||'all';
    if(!p || q===null || !['all','banned'].includes(filter))throw fault('invalid');
    // Only public names and moderation state. Never select vaults or workspace.
    const {results}=await db.prepare(`SELECT a.owner,m.handle,coalesce(m.created,a.first_post) AS created,coalesce(b.active,0) AS banned,coalesce(b.reason,'') AS reason,(SELECT count(*) FROM presets p WHERE p.owner=a.owner) AS presets FROM (SELECT owner,min(created) AS first_post FROM presets GROUP BY owner UNION SELECT owner,created AS first_post FROM members WHERE owner NOT IN(SELECT owner FROM presets)) a LEFT JOIN members m ON m.owner=a.owner LEFT JOIN community_bans b ON b.owner=a.owner WHERE (?='' OR instr(lower(coalesce(m.handle,'')),lower(?))>0 OR instr(a.owner,?)>0) AND (?<>'banned' OR b.active=1) ORDER BY created DESC,a.owner LIMIT 31 OFFSET ?`).bind(q,q,q,filter,(p-1)*30).all();
    return {items:await Promise.all(results.slice(0,30).map(async r=>({...await author(r,configured),created:r.created,reason:r.reason,presets:r.presets}))),more:results.length>30,page:p};
  }
  if(action==='remove'||action==='restore') {
    if(!exact(fields,['number','reason']) || !Number.isSafeInteger(fields.number) || fields.number<1 || !reason(fields.reason))throw fault('invalid');
    if(!await db.prepare('SELECT 1 FROM presets WHERE id=?').bind(fields.number).first())throw fault('missing',404);
    await db.batch([
      db.prepare('INSERT INTO preset_moderation(post,removed,reason,actor,updated) VALUES(?,?,?,?,?) ON CONFLICT(post) DO UPDATE SET removed=excluded.removed,reason=excluded.reason,actor=excluded.actor,updated=excluded.updated').bind(fields.number,+(action==='remove'),fields.reason.trim(),actor,now),
      audit(db,actor,action,String(fields.number),fields.reason.trim(),now),
    ]);
    return {ok:true};
  }
  if(action==='dismiss-reports') {
    if(!exact(fields,['number','reason']) || !Number.isSafeInteger(fields.number) || fields.number<1 || !reason(fields.reason))throw fault('invalid');
    if(!await db.prepare('SELECT 1 FROM presets WHERE id=?').bind(fields.number).first())throw fault('missing',404);
    const [removed]=await db.batch([
      db.prepare("DELETE FROM reactions WHERE post=? AND action='report'").bind(fields.number),
      audit(db,actor,action,String(fields.number),fields.reason.trim(),now),
    ]);
    return {ok:true,reportsCleared:removed.meta.changes};
  }
  if(action==='ban'||action==='unban') {
    if(!exact(fields,['target','reason']) || !validOwner(fields.target) || !reason(fields.reason))throw fault('invalid');
    if(fields.target===configured)throw fault('protected',403);
    if(!await db.prepare('SELECT 1 FROM members WHERE owner=? UNION SELECT 1 FROM presets WHERE owner=? UNION SELECT 1 FROM community_bans WHERE owner=? LIMIT 1').bind(fields.target,fields.target,fields.target).first())throw fault('missing',404);
    await db.batch([
      db.prepare('INSERT INTO community_bans(owner,active,reason,actor,updated) VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET active=excluded.active,reason=excluded.reason,actor=excluded.actor,updated=excluded.updated').bind(fields.target,+(action==='ban'),fields.reason.trim(),actor,now),
      audit(db,actor,action,fields.target,fields.reason.trim(),now),
    ]);
    return {ok:true};
  }
  if(action==='tickets') {
    if(!exact(fields,['page','status']))throw fault('invalid');
    const p=page(fields.page), status=fields.status||'open';
    if(!p || !['open','closed','all'].includes(status))throw fault('invalid');
    const {results}=await db.prepare('SELECT id AS ticket,created,subject,category,status,delivery FROM support_tickets WHERE (?=\'all\' OR status=?) ORDER BY created DESC,id LIMIT 31 OFFSET ?').bind(status,status,(p-1)*30).all();
    return {items:results.slice(0,30),more:results.length>30,page:p};
  }
  if(action==='ticket') {
    if(!exact(fields,['ticket']) || !ticketId(fields.ticket))throw fault('invalid');
    const item=await db.prepare('SELECT id AS ticket,created,subject,category,status,delivery,message,reply_email AS replyEmail,diagnostics FROM support_tickets WHERE id=?').bind(fields.ticket).first();
    if(!item)throw fault('missing',404);
    item.diagnostics=item.diagnostics?JSON.parse(item.diagnostics):null;
    return {item};
  }
  if(action==='ticket-close'||action==='ticket-open') {
    if(!exact(fields,['ticket','reason']) || !ticketId(fields.ticket) || !reason(fields.reason))throw fault('invalid');
    if(!await db.prepare('SELECT 1 FROM support_tickets WHERE id=?').bind(fields.ticket).first())throw fault('missing',404);
    await db.batch([
      db.prepare('UPDATE support_tickets SET status=?,updated=? WHERE id=?').bind(action==='ticket-close'?'closed':'open',now,fields.ticket),
      audit(db,actor,action,fields.ticket,fields.reason.trim(),now),
    ]);
    return {ok:true};
  }
  throw fault('invalid');
}
