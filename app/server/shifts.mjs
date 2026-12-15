import {dayInMoscow,closingTime} from './ledger.mjs';

// Two administrators preparing the same work get one shared draft. No shift is
// opened merely by visiting the page, creating a draft or importing a sheet.
export async function prepareShift(db,json,fail) {
  const now=new Date();
  const [,draft]=await db.batch([
    db.prepare(`INSERT INTO shifts(work_date,operator,status,created_at)
      SELECT ?,'','draft',? WHERE NOT EXISTS(SELECT 1 FROM shifts WHERE status IN ('open','draft'))`)
      .bind(dayInMoscow(now),now.toISOString()),
    db.prepare(`SELECT id FROM shifts WHERE status='draft'
      AND NOT EXISTS(SELECT 1 FROM shifts WHERE status='open')`)
  ]);
  const row=draft.results[0];
  if(!row)return fail('Смена уже открыта. Добавьте листы в неё.',409);
  return json({ok:true,shiftId:row.id});
}

export async function openShift(db,body,account,json,fail) {
  const id=body.shiftId,reopen=body.action==='reopen';
  if(!Number.isSafeInteger(id)||id<1)return fail('Сначала загрузите листы подбора');
  const now=new Date(),day=dayInMoscow(now),until=closingTime(day);
  if(now.toISOString()>=until)return fail('В 23:59 смены закрываются. Откройте смену после полуночи.',409);
  // The WHERE clause is checked again inside SQLite at the point of mutation.
  const result=await db.prepare(reopen?
    `UPDATE shifts SET status='open',correction=CASE WHEN work_date<? THEN 1 ELSE 0 END,
      closed_at=NULL,auto_close_at=? WHERE id=? AND status='closed'
      AND ?>strftime('%Y-%m-%dT%H:%M:%fZ','now')`:
    `UPDATE shifts SET status='open',work_date=?,auto_close_at=?,opened_by=?,created_at=?
      WHERE id=? AND status='draft' AND ?>strftime('%Y-%m-%dT%H:%M:%fZ','now')
      AND EXISTS(SELECT 1 FROM items WHERE shift_id=shifts.id)`)
    .bind(...(reopen?[day,until,id,until]:[day,until,account.id,now.toISOString(),id,until])).run();
  if(!result.meta.changes)return fail(reopen?'Смена не найдена или уже открыта.':
    'Загрузите хотя бы один лист. Если смену уже открыли, обновите страницу.',409);
  return json({ok:true,shiftId:id});
}
