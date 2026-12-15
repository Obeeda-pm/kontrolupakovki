// Per-person summary for the statistics tab: role, exact number of days with counted scans
// (across all departments), first and last counted scan. Same period rule as the original
// statistics: shifts whose work_date is between from and to. Manager access checked by the router.
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
export async function peopleFetch(request, env) {
  try {
    if (request.method !== 'GET') return json({error:'Ожидается GET'}, 405);
    const url = new URL(request.url), from = url.searchParams.get('from') || '', to = url.searchParams.get('to') || '';
    if (!isDay(from) || !isDay(to) || from > to || (Date.parse(to) - Date.parse(from)) / 864e5 > 365) return json({error:'Выберите корректный период до 366 дней'}, 400);
    const ok = "sc.status IN ('packed', 'packed_debt')";
    const rows = (await env.DB.prepare(`SELECT sc.actor_user_id AS id, u.role AS role,
        COUNT(DISTINCT CASE WHEN ${ok} THEN sh.work_date END) AS active_days,
        MIN(CASE WHEN ${ok} THEN sc.created_at END) AS first_scan,
        MAX(CASE WHEN ${ok} THEN sc.created_at END) AS last_scan
      FROM scans sc JOIN shifts sh ON sh.id = sc.shift_id LEFT JOIN users u ON u.id = sc.actor_user_id
      WHERE sh.work_date BETWEEN ? AND ? GROUP BY sc.actor_user_id`).bind(from, to).all()).results;
    return json({from, to, people: rows});
  } catch (error) {
    console.error('kontur people', error);
    return json({error:'Не удалось посчитать статистику по сотрудникам'}, 503);
  }
}
