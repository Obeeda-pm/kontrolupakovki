// Вопросы из «Справки» руководителю. Спрашивают без входа (рабочее место сборщика): устройство
// узнаётся по случайному ключу браузера (в базе хранится только его отпечаток). Отвечает руководитель.
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const isToken = t => typeof t === 'string' && /^[a-f0-9]{32,64}$/.test(t);
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
async function hash(value) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), x => x.toString(16).padStart(2, '0')).join(''); }
async function account(request, env, ctx, packing) {
  try {
    const r = await packing.fetch(new Request(new URL('/api/auth', request.url), {headers:{cookie:request.headers.get('cookie') || ''}}), env, ctx);
    return (await r.json()).account || null;
  } catch { return null; }
}
const view = r => ({id:r.id, author:r.author, question:r.question, context:r.context || '', createdAt:r.created_at, status:r.status, answer:r.answer || '', answeredAt:r.answered_at || null, answeredBy:r.answered_by_name || '', seen:!!r.seen_at});
const SELECT = 'SELECT q.*, u.full_name AS answered_by_name FROM kontur_questions q LEFT JOIN users u ON u.id = q.answered_by';
export async function questionsFetch(request, env, ctx, packing) {
  try {
    const url = new URL(request.url), db = env.DB;
    if (request.method === 'GET') {
      const device = url.searchParams.get('device');
      if (device != null) {
        if (!isToken(device)) return json({error:'Некорректный ключ устройства'}, 400);
        const rows = (await db.prepare(SELECT + " WHERE q.device_hash = ? AND q.created_at >= ? ORDER BY q.id DESC LIMIT 30").bind(await hash(device), new Date(Date.now() - 30 * 864e5).toISOString()).all()).results;
        return json({questions: rows.map(view), unseen: rows.filter(r => r.status === 'answered' && !r.seen_at).length});
      }
      const me = await account(request, env, ctx, packing);
      if (!me || me.role !== 'manager') return json({error:'Вопросы сборщиков видит руководитель'}, 403);
      const open = (await db.prepare("SELECT COUNT(*) AS n FROM kontur_questions WHERE status = 'open'").first())?.n || 0;
      if (url.searchParams.has('count')) return json({open});
      const rows = (await db.prepare(SELECT + " WHERE q.status = 'open' OR q.created_at >= ? ORDER BY CASE q.status WHEN 'open' THEN 0 ELSE 1 END, q.id DESC LIMIT 60").bind(new Date(Date.now() - 14 * 864e5).toISOString()).all()).results;
      return json({open, questions: rows.map(view)});
    }
    if (request.method !== 'POST') return json({error:'Ожидается GET или POST'}, 405);
    if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) return json({error:'Недопустимый источник запроса'}, 403);
    if (!request.headers.get('content-type')?.includes('application/json')) return json({error:'Ожидается JSON'}, 400);
    const raw = await request.text();
    if (raw.length > 6000) return json({error:'Слишком длинный текст'}, 413);
    let body; try { body = JSON.parse(raw); } catch { return json({error:'Некорректный JSON'}, 400); }
    const now = new Date().toISOString();
    if (body.action === 'ask') {
      if (!isToken(body.device)) return json({error:'Некорректный ключ устройства'}, 400);
      const author = clean(body.author, 60), question = clean(body.question, 1000), context = clean(body.context, 300);
      if (author.length < 2) return json({error:'Напишите, как вас зовут'}, 400);
      if (question.length < 3) return json({error:'Напишите вопрос'}, 400);
      const dh = await hash(body.device);
      const mine = (await db.prepare("SELECT COUNT(*) AS n FROM kontur_questions WHERE device_hash = ? AND status = 'open'").bind(dh).first())?.n || 0;
      if (mine >= 10) return json({error:'С этого места уже 10 вопросов ждут ответа. Дождитесь ответа руководителя.'}, 429);
      const total = (await db.prepare("SELECT COUNT(*) AS n FROM kontur_questions WHERE status = 'open'").first())?.n || 0;
      if (total >= 300) return json({error:'Слишком много вопросов без ответа. Обратитесь к руководителю лично.'}, 429);
      const r = await db.prepare('INSERT INTO kontur_questions (device_hash, author, question, context, created_at, status) VALUES (?, ?, ?, ?, ?, ?)').bind(dh, author, question, context, now, 'open').run();
      return json({ok:true, id:r.meta.last_row_id});
    }
    if (body.action === 'seen') {
      if (!isToken(body.device)) return json({error:'Некорректный ключ устройства'}, 400);
      await db.prepare("UPDATE kontur_questions SET seen_at = ? WHERE device_hash = ? AND status = 'answered' AND seen_at IS NULL").bind(now, await hash(body.device)).run();
      return json({ok:true});
    }
    if (body.action === 'answer' || body.action === 'close') {
      const me = await account(request, env, ctx, packing);
      if (!me || me.role !== 'manager') return json({error:'Отвечает руководитель'}, 403);
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return json({error:'Вопрос не найден'}, 400);
      if (body.action === 'close') {
        await db.prepare("UPDATE kontur_questions SET status = 'closed', answered_at = ?, answered_by = ? WHERE id = ? AND status = 'open'").bind(now, me.id, id).run();
        return json({ok:true});
      }
      const answer = clean(body.answer, 2000);
      if (answer.length < 1) return json({error:'Напишите ответ'}, 400);
      const r = await db.prepare("UPDATE kontur_questions SET status = 'answered', answer = ?, answered_at = ?, answered_by = ?, seen_at = NULL WHERE id = ?").bind(answer, now, me.id, id).run();
      if (!r.meta.changes) return json({error:'Вопрос не найден'}, 404);
      return json({ok:true});
    }
    return json({error:'Неизвестное действие'}, 400);
  } catch (error) {
    console.error('kontur questions', error);
    return json({error:'Не удалось обработать вопрос. Повторите позже.'}, 503);
  }
}
