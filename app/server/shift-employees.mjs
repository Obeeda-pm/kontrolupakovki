export async function listEmployees(db) {
  const {results}=await db.prepare(`SELECT id,full_name AS fullName,department
    FROM users WHERE role='employee' AND active=1 ORDER BY full_name`).all();
  return results;
}

// Resolve IDs and snapshot names in the same statement as the write. A disabled
// or missing employee invalidates the entire selection, even after the form loaded.
const selection=`WITH selected AS (
  SELECT u.full_name FROM json_each(?) j JOIN users u ON u.id=j.value
  WHERE u.role='employee' AND u.active=1 ORDER BY j.key
), team AS (
  SELECT group_concat(full_name, ', ') AS names FROM selected HAVING count(*)=?
)`;

export async function saveTeam(db, body, json, fail) {
  const ids=body.employeeIds;
  if (!Array.isArray(ids) || ids.some(id=>!Number.isSafeInteger(id)||id<1) ||
      new Set(ids).size!==ids.length) return fail('Выберите сборщиц из списка без повторов');
  const value=JSON.stringify(ids);
  if (!Number.isSafeInteger(body.shiftId)||body.shiftId<1) return fail('Выберите смену');
  const result=await db.prepare(selection+`
    UPDATE shifts SET operator=COALESCE((SELECT names FROM team),''),employee_ids=?
    WHERE id=? AND status='open' AND EXISTS (SELECT 1 FROM team)`)
    .bind(value,ids.length,value,body.shiftId).run();
  if (!result.meta.changes) return fail('Смена завершена или список сборщиц изменился. Обновите страницу',409);
  return json({ok:true,shiftId:body.shiftId});
}
