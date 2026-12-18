// A supply number can occur in several workshops. Only change the rows
// behind the selected department card, even if a second sheet arrives later.
export async function changeSupply(db,shiftId,body,actor,validDepartment,nameKey,json,fail) {
  const supply=String(body.supply??'').trim();
  if(!supply||supply.length>100)return fail('Выберите поставку');
  let from=body.fromDepartment;
  if(from===undefined){
    // Older browser tabs do not send a department. Never guess between two.
    const {results}=await db.prepare('SELECT DISTINCT department FROM items WHERE shift_id=? AND supply=? LIMIT 2')
      .bind(shiftId,supply).all();
    if(!results.length)return fail('Поставка не найдена',404);
    if(results.length!==1)return fail('Поставка есть в нескольких отделах. Обновите страницу и выберите отдел.',409);
    from=results[0].department;
  }
  if(typeof from!=='string'||!from)return fail('Выберите исходный отдел');
  const where='shift_id=? AND supply=? AND department=?';
  const args=[shiftId,supply,from];
  const totals=await db.prepare(`SELECT COUNT(*) AS positions, SUM(packed) AS packed FROM items WHERE ${where}`).bind(...args).first();
  if(!totals?.positions)return fail('В выбранном отделе нет этой поставки. Обновите смену.',409);

  if(body.action==='move_supply'){
    const to=body.department;
    if(!validDepartment(to)||from===to)return fail('Выберите другой отдел');
    const now=new Date().toISOString();
    const {results}=await db.prepare(`SELECT DISTINCT filename FROM imports WHERE id IN
      (SELECT import_id FROM items WHERE ${where}) AND filename<>'Ручные позиции'`).bind(...args).all();
    const names=results.map(({filename})=>({filename,key:nameKey(filename)})).filter(row=>row.key);
    const [,,updated]=await db.batch([
      db.prepare(`INSERT INTO sku_departments (sku,department,updated_at,updated_by)
        SELECT DISTINCT sku,?,?,? FROM items WHERE ${where} AND sku<>''
        ON CONFLICT(sku) DO UPDATE SET department=excluded.department,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
        .bind(to,now,actor,...args),
      db.prepare(`INSERT INTO supply_name_departments(name_key,department,updated_at,updated_by)
        SELECT DISTINCT j.value->>'key',?,?,? FROM json_each(?) j
        JOIN imports im ON im.filename=j.value->>'filename'
        WHERE im.id IN (SELECT import_id FROM items WHERE ${where})
        ON CONFLICT(name_key) DO UPDATE SET department=excluded.department,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
        .bind(to,now,actor,JSON.stringify(names),...args),
      db.prepare(`UPDATE items SET department=? WHERE ${where}`).bind(to,...args)
    ]);
    return updated.meta.changes?json({ok:true,moved:totals.positions}):fail('Поставка изменилась. Обновите смену.',409);
  }

  if(totals.packed)return fail('В поставке уже есть упаковки. Сначала отмените их сканы.',409);
  const ids=`SELECT id FROM items WHERE ${where}`;
  const linked=await db.prepare(`SELECT 1 FROM scans WHERE item_id IN (${ids}) AND shift_id<>?
    UNION ALL SELECT 1 FROM debt_settlements WHERE item_id IN (${ids}) LIMIT 1`).bind(...args,shiftId,...args).first();
  if(linked)return fail('Эта поставка связана со сканами других смен. Сначала отмените их.');
  // The delete trigger also checks for a concurrent scan inside this batch.
  const [,deleted]=await db.batch([
    db.prepare(`UPDATE scans SET item_id=NULL,note=note || ' · Поставка удалена'
      WHERE shift_id=? AND item_id IN (${ids}) AND status NOT IN ('packed','packed_debt')`).bind(shiftId,...args),
    db.prepare(`DELETE FROM items WHERE ${where}`).bind(...args),
    db.prepare('UPDATE imports SET rows=(SELECT COUNT(*) FROM items WHERE import_id=imports.id) WHERE shift_id=?').bind(shiftId),
    db.prepare('DELETE FROM imports WHERE shift_id=? AND rows=0').bind(shiftId)
  ]);
  return deleted.meta.changes?json({ok:true,positions:totals.positions,canceledScans:0}):fail('Поставка изменилась. Обновите смену.',409);
}
