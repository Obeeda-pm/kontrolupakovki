// Чат «Справки»: сборщик ↔ руководитель. Сборщик пишет без входа — рабочее место узнаётся
// по случайному ключу браузера (в базе только его отпечаток). Отвечает руководитель.
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const isToken = t => typeof t === 'string' && /^[a-f0-9]{32}$/.test(t);
const isHash = t => typeof t === 'string' && /^[a-f0-9]{64}$/.test(t);
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
async function hash(v) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))), x => x.toString(16).padStart(2, '0')).join(''); }
async function manager(request, env, ctx, packing) {
  try {
    const r = await packing.fetch(new Request(new URL('/api/auth', request.url), {headers:{cookie:request.headers.get('cookie') || ''}}), env, ctx);
    const a = (await r.json()).account; return a && a.role === 'manager' ? a : null;
  } catch { return null; }
}
const view = r => ({id:r.id, from:r.sender, author:r.author, text:r.body, at:r.created_at});
export async function chatFetch(request, env, ctx, packing) {
  try {
    const url = new URL(request.url), db = env.DB, q = url.searchParams;
    if (request.method === 'GET') {
      if (q.has('device')) {
        const d = q.get('device'); if (!isToken(d)) return json({error:'Некорректный ключ'}, 400);
        const h = await hash(d);
        const rows = (await db.prepare('SELECT * FROM (SELECT * FROM kontur_chat WHERE thread = ? ORDER BY id DESC LIMIT 100) ORDER BY id').bind(h).all()).results;
        const unseen = rows.filter(r => r.sender === 'manager' && !r.seen_at).length;
        return json({messages: rows.map(view), unseen});
      }
      const me = await manager(request, env, ctx, packing);
      if (!me) return json({error:'Чат со сборщиками ведёт руководитель'}, 403);
      if (q.has('count')) return json({unread: (await db.prepare("SELECT COUNT(*) AS n FROM kontur_chat WHERE sender = 'packer' AND seen_at IS NULL").first())?.n || 0});
      if (q.has('thread')) {
        const t = q.get('thread'); if (!isHash(t)) return json({error:'Чат не найден'}, 400);
        const rows = (await db.prepare('SELECT * FROM (SELECT * FROM kontur_chat WHERE thread = ? ORDER BY id DESC LIMIT 200) ORDER BY id').bind(t).all()).results;
        await db.prepare("UPDATE kontur_chat SET seen_at = ? WHERE thread = ? AND sender = 'packer' AND seen_at IS NULL").bind(new Date().toISOString(), t).run();
        return json({messages: rows.map(view)});
      }
      const threads = (await db.prepare(`SELECT c.thread, c.body AS last, c.sender AS lastFrom, c.created_at AS lastAt,
          (SELECT author FROM kontur_chat a WHERE a.thread = c.thread AND a.sender = 'packer' ORDER BY a.id DESC LIMIT 1) AS author,
          (SELECT COUNT(*) FROM kontur_chat u WHERE u.thread = c.thread AND u.sender = 'packer' AND u.seen_at IS NULL) AS unread
        FROM kontur_chat c WHERE c.id IN (SELECT MAX(id) FROM kontur_chat GROUP BY thread) ORDER BY c.id DESC LIMIT 50`).all()).results;
      return json({threads});
    }
    if (request.method !== 'POST') return json({error:'Ожидается GET или POST'}, 405);
    if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) return json({error:'Недопустимый источник запроса'}, 403);
    if (!request.headers.get('content-type')?.includes('application/json')) return json({error:'Ожидается JSON'}, 400);
    const raw = await request.text(); if (raw.length > 6000) return json({error:'Слишком длинное сообщение'}, 413);
    let b; try { b = JSON.parse(raw); } catch { return json({error:'Некорректный JSON'}, 400); }
    const now = new Date().toISOString();
    if (b.action === 'send') {
      if (!isToken(b.device)) return json({error:'Некорректный ключ'}, 400);
      const author = clean(b.author, 60), text = clean(b.text, 1000);
      if (author.length < 2) return json({error:'Напишите, как вас зовут'}, 400);
      if (!text) return json({error:'Пустое сообщение'}, 400);
      const h = await hash(b.device);
      const recent = (await db.prepare("SELECT COUNT(*) AS n FROM kontur_chat WHERE thread = ? AND sender = 'packer' AND created_at > ?").bind(h, new Date(Date.now() - 600000).toISOString()).first())?.n || 0;
      if (recent >= 20) return json({error:'Слишком много сообщений подряд. Подождите ответа руководителя.'}, 429);
      const r = await db.prepare("INSERT INTO kontur_chat (thread, sender, author, body, created_at) VALUES (?, 'packer', ?, ?, ?)").bind(h, author, text, now).run();
      return json({ok:true, id:r.meta.last_row_id, at:now});
    }
    if (b.action === 'seen') {
      if (!isToken(b.device)) return json({error:'Некорректный ключ'}, 400);
      await db.prepare("UPDATE kontur_chat SET seen_at = ? WHERE thread = ? AND sender = 'manager' AND seen_at IS NULL").bind(now, await hash(b.device)).run();
      return json({ok:true});
    }
    if (b.action === 'reply') {
      const me = await manager(request, env, ctx, packing);
      if (!me) return json({error:'Отвечает руководитель'}, 403);
      if (!isHash(b.thread)) return json({error:'Чат не найден'}, 400);
      const text = clean(b.text, 2000); if (!text) return json({error:'Пустое сообщение'}, 400);
      const exists = await db.prepare('SELECT 1 AS ok FROM kontur_chat WHERE thread = ? LIMIT 1').bind(b.thread).first();
      if (!exists) return json({error:'Чат не найден'}, 404);
      await db.prepare("INSERT INTO kontur_chat (thread, sender, author, body, created_at, manager_id) VALUES (?, 'manager', ?, ?, ?, ?)").bind(b.thread, clean(me.fullName, 60) || 'Руководитель', text, now, me.id).run();
      return json({ok:true});
    }
    return json({error:'Неизвестное действие'}, 400);
  } catch (error) {
    console.error('kontur chat', error);
    return json({error:'Чат временно недоступен. Повторите позже.'}, 503);
  }
}
