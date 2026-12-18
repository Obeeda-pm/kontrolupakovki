import {rollDay} from './ledger.mjs';
// Packer bonus rate: one rate in rubles per counted item (shift items + closed debts).
// The router restricts both methods to managers. Closed shifts have a frozen rate in cents.
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const KEY = 'bonus_rate_per_item';
async function readRate(db) {
  const row = await db.prepare('SELECT value, updated_at FROM app_settings WHERE key = ?').bind(KEY).first();
  const rate = Number(row?.value);
  return {rate: Number.isFinite(rate) && rate >= 0 ? rate : 0, updatedAt: row?.updated_at || null};
}
export async function bonusFetch(request, env, ctx, packing) {
  try {
    const url = new URL(request.url), db = env.DB;
    if (request.method === 'GET') return json(await readRate(db));
    if (request.method !== 'POST') return json({error:'Ожидается GET или POST'}, 405);
    if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) return json({error:'Недопустимый источник запроса'}, 403);
    if (!request.headers.get('content-type')?.includes('application/json')) return json({error:'Ожидается JSON'}, 400);
    const raw = await request.text();
    if (raw.length > 1024) return json({error:'Запрос слишком большой'}, 413);
    let body; try { body = JSON.parse(raw); } catch { return json({error:'Некорректный JSON'}, 400); }
    const auth = await packing.fetch(new Request(new URL('/api/auth', request.url), {headers:{cookie:request.headers.get('cookie') || ''}}), env, ctx);
    let account = null; try { account = (await auth.json()).account; } catch {}
    if (!account || account.role !== 'manager') return json({error:'Ставку премии меняет только руководитель'}, 403);
    const rawRate = body?.rate;
    const text = ['string','number'].includes(typeof rawRate) ? String(rawRate).trim().replace(',', '.') : '';
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) || Number(text)>100000)
      return json({error:'Укажите ставку от 0 до 100 000 ₽ с точностью до копейки. Для обнуления введите 0.'},400);
    // Freeze the previous shift at its own rate even if this is the first
    // request after the server wakes up.
    await rollDay(db);
    const value = String(Number(text)), now = new Date().toISOString();
    await db.prepare('INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by').bind(KEY, value, now, account.id).run();
    return json({ok:true, rate:Number(value), updatedAt:now});
  } catch (error) {
    console.error('bonus rate', error);
    return json({error:'Не удалось загрузить или сохранить ставку премии'}, 503);
  }
}
