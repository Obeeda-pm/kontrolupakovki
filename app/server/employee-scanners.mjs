import {can,readPermissions} from "./permissions.mjs";
import {recordScan,scanResult,rollDay} from './ledger.mjs';
import { setupHtml } from './scanner-setup.mjs';
const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail = (message, status=400) => json({error:message},status);
const random = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), x=>x.toString(16).padStart(2,'0')).join('');
export const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
export const workDay = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const now = () => new Date().toISOString();
let epoch;
const serverEpoch = () => epoch ||= random(16);
const accountView = u => ({id:u.id,fullName:u.full_name,department:u.department});
async function manager(request,env,ctx,packing) {
  const auth = await packing.fetch(new Request(new URL('/api/auth',request.url),{headers:{cookie:request.headers.get('cookie')||''}}),env,ctx);
  if(!auth.ok) return null;
  const result=await auth.json(); return can(result.account,'manage_scanners') ? result.account : null;
}
async function station(request,db) {
  const token=(request.headers.get('authorization')||'').replace(/^Bearer /,'');
  if(!/^[a-f0-9]{64}$/.test(token)) return null;
  return db.prepare('SELECT * FROM scanner_stations WHERE token_hash = ? AND active = 1').bind(await hash(token)).first();
}
async function employeeRequest(user,request,env,ctx,packing,callback) {
  const secret=random(32), visitor=random(32), tokenHash=await hash(secret);
  await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,platform_user_id,expires_at) VALUES (?,?,?,?)')
    .bind(tokenHash,user.id,'browser:'+visitor,new Date(Date.now()+60000).toISOString()).run();
  const call=async(path,body) => packing.fetch(new Request(new URL(path,request.url),{
    method:body ? 'POST':'GET',headers:{cookie:`packing_session=${secret}; packing_visitor=${visitor}`,...(body?{'content-type':'application/json'}:{})},
    ...(body?{body:JSON.stringify(body)}:{})
  }),env,ctx);
  try { return await callback(call); }
  finally { await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run(); }
}
export async function scannerFetch(request,env,ctx,packing) {
  try {
    const url=new URL(request.url), path=url.pathname, db=env.DB;
    if(path==='/scanner-setup' && request.method==='GET') return new Response(setupHtml,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' http://127.0.0.1:8790; img-src 'self' data:; frame-ancestors 'self'; base-uri 'none'",'X-Content-Type-Options':'nosniff'}});
    if(request.method!=='POST') return fail('Ожидается POST',405);
    if(request.headers.get('origin') && request.headers.get('origin')!==url.origin) return fail('Недопустимый источник запроса',403);
    if(!request.headers.get('content-type')?.includes('application/json')) return fail('Ожидается JSON');
    const raw=await request.text(); if(raw.length>8192) return fail('Запрос слишком большой',413);
    let body;try {body=JSON.parse(raw);} catch {return fail('Некорректный JSON');}
    if(!body || typeof body!=='object' || Array.isArray(body)) return fail('Некорректный запрос');
    if(path==='/api/scanners/manage') {
      const admin=await manager(request,env,ctx,packing);
      if(!admin) return fail('Нет полномочия управления сканерами. Обратитесь к руководителю.',403);
      if(body.action==='list') {
        await rollDay(db);
        const users=(await db.prepare("SELECT id,full_name AS fullName,department,EXISTS(SELECT 1 FROM scanner_cards c WHERE c.user_id=users.id) AS hasCard,(SELECT c.issued_at FROM scanner_cards c WHERE c.user_id=users.id) AS cardIssuedAt FROM users WHERE role='employee' AND active=1 ORDER BY full_name").all()).results;
        const stations=(await db.prepare('SELECT id,name,active,created_at AS createdAt FROM scanner_stations ORDER BY id').all()).results;
        const bindings=(await db.prepare("SELECT b.station_id AS stationId,b.device_key AS deviceKey,b.work_date AS workDate,b.user_id AS userId,b.bound_at AS boundAt,u.full_name AS fullName,u.department,s.name AS stationName,(SELECT COUNT(*) FROM scans sc JOIN shifts sh ON sh.id=sc.shift_id WHERE sc.actor_user_id=b.user_id AND sh.work_date=b.work_date AND sc.status IN ('packed','packed_debt')) AS packedToday,(SELECT MAX(sc.created_at) FROM scans sc JOIN shifts sh ON sh.id=sc.shift_id WHERE sc.actor_user_id=b.user_id AND sh.work_date=b.work_date AND sc.status IN ('packed','packed_debt')) AS lastScanAt FROM scanner_bindings b JOIN users u ON u.id=b.user_id JOIN scanner_stations s ON s.id=b.station_id WHERE s.active=1 AND s.server_epoch=? AND b.run_id=s.run_id AND b.work_date=? ORDER BY s.name,b.device_key").bind(serverEpoch(),workDay()).all()).results;
        return json({users,stations,bindings});
      }
      if(body.action==='unbind') {
        const id=Number(body.stationId),key=String(body.deviceKey||'');
        if(!Number.isSafeInteger(id)||id<1||!/^[a-f0-9]{64}$/.test(key))return fail('Выберите сканер');
        await db.prepare('DELETE FROM scanner_bindings WHERE station_id=? AND device_key=?').bind(id,key).run();
        return json({ok:true});
      }
      if(body.action==='card') {
        const id=Number(body.userId);
        if(!Number.isSafeInteger(id)||id<1) return fail('Выберите сотрудника');
        const user=await db.prepare("SELECT * FROM users WHERE id=? AND active=1 AND role='employee'").bind(id).first();
        if(!user) return fail('Выберите активного сотрудника');
        const token=random(16).toUpperCase();
        await db.batch([
          db.prepare('INSERT INTO scanner_cards (user_id,token_hash,issued_at,issued_by) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,issued_at=excluded.issued_at,issued_by=excluded.issued_by').bind(id,await hash(token),now(),admin.id),
          db.prepare('DELETE FROM scanner_bindings WHERE user_id=?').bind(id)
        ]);
        return json({employee:accountView(user),code:'PK1:'+token});
      }
      if(body.action==='revoke_card') {
        const id=Number(body.userId);if(!Number.isSafeInteger(id)||id<1)return fail('Выберите сотрудника');
        await db.batch([db.prepare('DELETE FROM scanner_cards WHERE user_id=?').bind(id),db.prepare('DELETE FROM scanner_bindings WHERE user_id=?').bind(id)]);
        return json({ok:true});
      }
      if(body.action==='create_station') {
        const name=String(body.name||'').trim().slice(0,80);if(!name)return fail('Укажите название ПК');
        const token=random(32);
        const result=await db.prepare('INSERT INTO scanner_stations (name,token_hash,created_at,created_by) VALUES (?,?,?,?)').bind(name,await hash(token),now(),admin.id).run();
        return json({id:result.meta.last_row_id,token});
      }
      if(body.action==='revoke_station') {
        const id=Number(body.stationId);if(!Number.isSafeInteger(id)||id<1)return fail('Выберите ПК');
        await db.batch([db.prepare('UPDATE scanner_stations SET active=0,run_id=NULL WHERE id=?').bind(id),db.prepare('DELETE FROM scanner_bindings WHERE station_id=?').bind(id)]);
        return json({ok:true});
      }
      return fail('Неизвестное действие');
    }
    const st=await station(request,db);if(!st)return fail('ПК не подключён или доступ отозван руководителем',401);
    if(!/^[a-f0-9-]{36}$/i.test(body.runId||''))return fail('Неверный идентификатор запуска');
    if(path==='/api/scanners/begin') {
      if(st.run_id!==body.runId || st.server_epoch!==serverEpoch()) await db.batch([
        db.prepare('DELETE FROM scanner_bindings WHERE station_id=?').bind(st.id),
        db.prepare('UPDATE scanner_stations SET run_id=?,server_epoch=? WHERE id=?').bind(body.runId,serverEpoch(),st.id)
      ]);
      await db.prepare('DELETE FROM scanner_events WHERE station_id=? AND created_at < ?').bind(st.id,new Date(Date.now()-35*86400000).toISOString()).run();
      return json({ok:true,name:st.name});
    }
    if(path==='/api/scanners/receipt'){
      if(!/^[a-f0-9-]{36}$/i.test(body.eventId||''))return fail('Неверное событие');
      const saved=await scanResult(db,'station:'+st.id+':'+body.eventId);
      if(saved)return json({known:true,status:saved.status,scanId:saved.scanId});
      const event=await db.prepare('SELECT result_json FROM scanner_events WHERE station_id=? AND event_id=?').bind(st.id,body.eventId).first();
      const result=event?.result_json?JSON.parse(event.result_json):null;
      return json({known:!!result,status:result?.status||'unknown'});
    }
    if(path!=='/api/scanners/event')return fail('Неизвестный адрес',404);
    if(st.run_id!==body.runId || st.server_epoch!==serverEpoch())return fail('Сервер или модуль перезапущен. Нажмите «Подключить» и снова считайте личные QR.',409);
    if(!/^[a-f0-9]{64}$/.test(body.deviceKey||'')||!/^[a-f0-9-]{36}$/i.test(body.eventId||''))return fail('Неверные данные сканера');
    const code=String(body.code||'').trim();if(!code||code.length>512)return fail('Пустой или слишком длинный код');
    const operation='station:'+st.id+':'+body.eventId;
    const claimed=await db.prepare('INSERT OR IGNORE INTO scanner_events (station_id,event_id,created_at) VALUES (?,?,?)').bind(st.id,body.eventId,now()).run();
    if(!claimed.meta.changes) {
      const previous=await db.prepare('SELECT result_json FROM scanner_events WHERE station_id=? AND event_id=?').bind(st.id,body.eventId).first();
      const cached=previous?.result_json?JSON.parse(previous.result_json):null;
      // The manager can undo an accepted scan or resolve a review between
      // retries. Return the same journal entry as /receipt, never a new credit.
      if(!cached||cached.scanId){
        const saved=await scanResult(db,operation);
        if(saved)return json({...cached,...saved});
      }
      return cached?json(cached):fail('Результат предыдущего запроса не подтверждён. Проверьте журнал упаковки перед повторным сканированием.',409);
    }
    const finish=async value=>{await db.prepare('UPDATE scanner_events SET result_json=? WHERE station_id=? AND event_id=?').bind(JSON.stringify(value),st.id,body.eventId).run();return json(value);};
    if(code==='PK1:RESET') {
      await db.prepare('DELETE FROM scanner_bindings WHERE station_id=? AND device_key=?').bind(st.id,body.deviceKey).run();
      return finish({ok:true,status:'unbound',note:'Считайте личный QR сотрудника.'});
    }
    if(/^PK1:/i.test(code)) {
      await db.prepare('DELETE FROM scanner_bindings WHERE station_id=? AND device_key=?').bind(st.id,body.deviceKey).run();
      if(!/^PK1:[A-F0-9]{32}$/i.test(code))return finish({error:'Личный QR повреждён. Предыдущая привязка снята.'});
      const cardHash=await hash(code.slice(4).toUpperCase());
      const user=await db.prepare("SELECT u.* FROM scanner_cards c JOIN users u ON u.id=c.user_id WHERE c.token_hash=? AND u.active=1 AND u.role='employee'").bind(cardHash).first();
      if(!user)return finish({error:'QR недействителен или сотрудник отключён. Сканер не назначен.'});
      if(!readPermissions(user.role,user.permissions_json).includes('scan'))return finish({status:'unbound',error:'Нет полномочия на сканирование.'});
      await rollDay(db);
      const active=await db.prepare("SELECT id FROM shifts WHERE status='open' AND correction=0 ORDER BY id DESC LIMIT 1").first();
      if(!active)return finish({status:'unbound',error:'Дождитесь открытия смены на ШК, затем считайте личный QR.'});
      // Recheck the shift, station and exact card together at write time.
      const assigned=await db.prepare(`INSERT INTO scanner_bindings (station_id,device_key,run_id,work_date,user_id,bound_at)
        SELECT st.id,?,st.run_id,?,u.id,? FROM scanner_stations st, scanner_cards c JOIN users u ON u.id=c.user_id
        WHERE st.id=? AND st.active=1 AND st.run_id=? AND st.server_epoch=? AND c.token_hash=? AND u.id=?
          AND u.active=1 AND u.role='employee' AND (u.permissions_json IS NULL OR EXISTS(
            SELECT 1 FROM json_each(u.permissions_json) WHERE value='scan'))
          AND EXISTS(SELECT 1 FROM shifts WHERE id=? AND status='open' AND correction=0
            AND auto_close_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        ON CONFLICT(station_id,device_key) DO UPDATE SET run_id=excluded.run_id,work_date=excluded.work_date,
          user_id=excluded.user_id,bound_at=excluded.bound_at`)
        .bind(body.deviceKey,workDay(),now(),st.id,body.runId,serverEpoch(),cardHash,user.id,active.id).run();
      if(!assigned.meta.changes)return finish({status:'unbound',error:'Назначение или смена изменились. Снова считайте личный QR.'});
      return finish({ok:true,status:'bound',employee:accountView(user),shiftId:active.id,note:'Сканер назначен. Можно сканировать товары.'});
    }
    const user=await db.prepare("SELECT u.* FROM scanner_bindings b JOIN users u ON u.id=b.user_id JOIN scanner_cards c ON c.user_id=u.id WHERE b.station_id=? AND b.device_key=? AND b.run_id=? AND b.work_date=? AND u.active=1 AND u.role='employee'")
      .bind(st.id,body.deviceKey,body.runId,workDay()).first();
    if(!user)return finish({error:'Сначала отсканируйте личный QR сотрудника.',status:'unbound'});
    if(/[\x00-\x1f\x7f]/.test(code))return finish({error:'В коде управляющие символы. Товар не засчитан.',employee:accountView(user)});
    if(!readPermissions(user.role,user.permissions_json).includes('scan'))return finish({status:'unbound',error:'Нет полномочия на сканирование'});
    await rollDay(db);
    const shift=await db.prepare("SELECT id,correction FROM shifts WHERE status='open' ORDER BY id DESC LIMIT 1").first();
    if(!shift||shift.correction)return finish({status:'unbound',error:'Нет рабочей смены. Обратитесь к руководителю.'});
    // Hints from the device may only reject an operation, never select another employee or shift.
    if((body.expectedUser && Number(body.expectedUser)!==user.id)||(body.expectedShift && Number(body.expectedShift)!==shift.id))
      return finish({error:'Сотрудник или смена изменились. Снова считайте личный QR.',status:'unbound'});
    const result=await recordScan(db,shift.id,user.id,{barcode:code},{key:operation,stationId:st.id,runId:body.runId,deviceKey:body.deviceKey});
    return finish({...result,shiftId:shift.id,employee:accountView(user)});
  } catch(error) {
    console.error('employee-scanners',error);
    return fail('Не удалось подтвердить действие. Проверьте журнал программы перед повторным сканированием.',503);
  }
}

// Public workstation access exposes packing data only. It never returns a
// session or accepts a mutation; the original accounting API remains unchanged.
export async function publicPackingRead(request,env,ctx,packing) {
  if(request.method!=='GET')return fail('Изменения доступны только руководителю',403);
  const url=new URL(request.url);
  if(url.pathname!=='/api/packing'||url.search.length>2000)return fail('Неверный запрос');
  if(!['','debt'].includes(url.searchParams.get('section')||''))return fail('Войдите в личный аккаунт',403);
  const owner=await env.DB.prepare("SELECT id FROM users WHERE role='manager' AND active=1 ORDER BY id LIMIT 1").first();
  if(!owner)return fail('Руководитель должен выполнить первоначальную настройку программы',503);
  try {
    return await employeeRequest(owner,request,env,ctx,packing,async call=>{
      const response=await call(url.pathname+url.search);
      const headers=new Headers(response.headers);headers.delete('set-cookie');headers.set('Cache-Control','no-store');
      const state=await response.json();
      if(state.history)state.history=state.history.filter(row=>row.status!=='draft');
      if(state.shift?.status==='draft'){
        state.shift=null;state.items=[];state.imports=[];state.scans=[];
      }
      for(const row of state.history||[])delete row.operator;
      if(state.shift){delete state.shift.operator;delete state.shift.employeeIds;delete state.shift.bonus_cents;}
      for(const row of state.items||[])delete row.packed_by;
      for(const row of state.scans||[]){
        delete row.actor_name;delete row.actor_user_id;delete row.operation_key;delete row.undone_by;
      }
      headers.delete('content-length');
      return new Response(JSON.stringify(state),{status:response.status,headers});
    });
  } catch(error){console.error('station read',error);return fail('Не удалось загрузить данные упаковки',503);}
}
