// v100. All decisions about a scan are made by the INSERT in SQLite.
// Migration 0016 applies the matching counter or settlement in the same statement.
const moscowDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'});
export const dayInMoscow=(now=new Date())=>moscowDay.format(now);
export const closingTime=day=>new Date(day+'T23:59:00+03:00').toISOString();
export function sticker(value){
  const raw=String(value??'').trim();
  if(/^\d+(\s+\d+)+$/.test(raw))return raw.replace(/\s+/g,'');
  if(!/^\*[A-Za-z0-9+/]{8}$/.test(raw))return raw;
  const bytes=atob(raw.slice(1));
  let n=0;
  for(let k=0;k<5;k++)n=n*256+bytes.charCodeAt(k);
  return n>0?String(n):raw;
}

// Also run on the first request after downtime. Store the scheduled cutoff,
// never the time somebody happened to open the browser the following morning.
export async function rollDay(db,now=new Date()){
  const at=now.toISOString();
  const due=await db.prepare("SELECT id FROM shifts WHERE status='open' AND auto_close_at<=? LIMIT 1").bind(at).first();
  if(due)await db.prepare("UPDATE shifts SET status='closed',closed_at=auto_close_at,correction=0 WHERE status='open' AND auto_close_at<=?").bind(at).run();
}

// A duplicate sticker across closed sheets must never settle multiple orders.
// If two old rows match, a reviewer can select a particular row on the debt screen.
const insertScan=`INSERT INTO scans (shift_id,item_id,barcode,shipment,supply,status,note,created_at,actor_user_id,operation_key)
WITH
  input AS (SELECT ? AS sid, ? AS code, ? AS supply, ? AS actor, ? AS requested),
  current_items AS (
    SELECT i.*, (SELECT COUNT(*) FROM debt_settlements ds WHERE ds.item_id=i.id) AS settled
    FROM items i JOIN input ON i.shift_id=input.sid AND i.shipment=input.code
  ),
  prior_items AS (
    SELECT i.* FROM items i JOIN shifts s ON i.shift_id=s.id JOIN input ON i.shipment=input.code
    WHERE s.status='closed' AND i.debt_removed_at IS NULL
      AND i.expected-i.packed>(SELECT COUNT(*) FROM debt_settlements ds WHERE ds.item_id=i.id)
  ),
  choice AS (
    SELECT input.*, (SELECT COUNT(*) FROM current_items) AS nc,(SELECT COUNT(*) FROM prior_items) AS nd,
      (SELECT id FROM prior_items WHERE requested=0 OR id=requested ORDER BY id LIMIT 1) AS debt,
      (SELECT id FROM current_items LIMIT 1) AS item,
      (SELECT packed+settled>=expected FROM current_items LIMIT 1) AS full
    FROM input
  ),
  decision AS (
    SELECT *,CASE
      WHEN requested>0 THEN CASE WHEN debt IS NULL THEN 'review' ELSE 'packed_debt' END
      WHEN nc>1 OR (nc=1 AND full) THEN 'review'
      WHEN nc=1 THEN 'packed'
      WHEN nd=1 THEN 'packed_debt' ELSE 'review' END AS result
    FROM choice
  )
SELECT sid, i.id,code,code,COALESCE(i.supply,d.supply),result,
  CASE
    WHEN result='packed_debt' THEN 'Закрыт один долг предыдущей смены'
    WHEN result='packed' AND nd>0 THEN 'Зачтено в план. Одноимённый долг оставлен для сверки'
    WHEN result='packed' THEN ''
    WHEN requested>0 THEN 'Эта строка долга уже закрыта или стикер не совпадает'
    WHEN nc>1 THEN 'Стикер встречается в нескольких строках — проверьте листы'
    WHEN nc=1 THEN 'Стикер уже зачтён — проверьте повторный скан'
    WHEN nd>1 THEN 'Несколько долгов по стикеру. Руководителю нужно выбрать строку в разделе «Долг»'
    WHEN EXISTS(SELECT 1 FROM items WHERE shift_id=sid AND barcode=code) THEN 'Сканирован артикул Wildberries. Нужен QR-код стикера'
    WHEN EXISTS(SELECT 1 FROM items WHERE shift_id=sid AND sku=code) THEN 'Сканирован артикул продавца. Нужен QR-код стикера'
    ELSE 'Стикер отсутствует в загруженных листах и долгах' END,
    ?,actor,?
FROM decision d LEFT JOIN items i ON i.id=CASE WHEN result='packed_debt' THEN debt WHEN requested=0 AND nc=1 THEN item END
WHERE EXISTS(SELECT 1 FROM shifts WHERE id=sid AND status='open'
  AND auto_close_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
`;

export async function scanResult(db,key){
  const scan=await db.prepare('SELECT id,item_id,status,note,actor_user_id FROM scans WHERE operation_key=?').bind(key).first();
  if(!scan)return null;
  const item=scan.item_id?await db.prepare('SELECT * FROM items WHERE id=?').bind(scan.item_id).first():null;
  return {ok:true,status:scan.status,note:scan.note,scanId:scan.id,item,debtClosed:Number(scan.status==='packed_debt')};
}
export async function recordScan(db,shiftId,actor,data,device=null){
  const code=sticker(data.barcode);
  if(!code||code.length>100)return {error:'Нужен стикер отправления до 100 символов'};
  const key=device?.key||crypto.randomUUID();
  const args=[shiftId,code,String(data.supply||'').trim().slice(0,100),actor,Number(data.debtItemId||0),new Date().toISOString(),key];
  let sql=insertScan;
  if(device){
    sql+=` AND EXISTS(SELECT 1 FROM scanner_bindings b JOIN scanner_stations st ON st.id=b.station_id
      JOIN users u ON u.id=b.user_id JOIN scanner_cards c ON c.user_id=u.id
      WHERE st.active=1 AND st.id=? AND b.run_id=? AND st.run_id=b.run_id AND b.device_key=?
        AND b.work_date=? AND b.user_id=actor AND u.active=1 AND u.role='employee'
        AND (u.permissions_json IS NULL OR EXISTS (SELECT 1 FROM json_each(u.permissions_json) WHERE value='scan')))
      AND EXISTS(SELECT 1 FROM shifts WHERE id=sid AND correction=0)`;
    args.push(device.stationId,device.runId,device.deviceKey,dayInMoscow());
  }
  const op=await db.prepare(sql+' ON CONFLICT(operation_key) WHERE operation_key IS NOT NULL DO NOTHING').bind(...args).run();
  const result=await scanResult(db,key);
  if(!result&&!op.meta.changes)return {error:'Смена завершена или назначение сканера изменилось. Проверьте рабочее место.'};
  if(!result)throw Error('Не удалось подтвердить запись скана');
  return result;
}
export async function undoScan(db,shiftId,scanId,actor){
  const result=await db.prepare(`UPDATE scans SET status='undone',note='Отменено руководителем',undone_at=?,undone_by=?
    WHERE id=? AND shift_id=? AND status IN ('packed','packed_debt') AND EXISTS
    (SELECT 1 FROM shifts WHERE id=? AND status='open')`).bind(new Date().toISOString(),actor,scanId,shiftId,shiftId).run();
  // D1 can include writes from reverse_scan in its change count.
  return result.meta.changes>0;
}
export async function insertSheet(db,shiftId,filename,items,remember){
  const now=new Date().toISOString();
  // Releases through 11113 could leave a zero-row import after delete_item.
  // Reclaim its name only if there are no linked items, in the same transaction.
  const statements=[
    db.prepare(`DELETE FROM imports WHERE shift_id=? AND filename=? AND rows=0
      AND NOT EXISTS(SELECT 1 FROM items WHERE import_id=imports.id)`).bind(shiftId,filename),
    db.prepare('INSERT INTO imports(shift_id,filename,rows,created_at) VALUES (?,?,?,?)').bind(shiftId,filename,items.length,now)
  ];
  // The D1 batch is one transaction even for a sheet with 5000 rows.
  for(let n=0;n<items.length;n+=100){
    statements.push(db.prepare(`INSERT INTO items(shift_id,import_id,supply,department,shipment,sku,barcode,name,expected,packed)
      SELECT im.shift_id,im.id,j.value->>'supply',j.value->>'department',j.value->>'shipment',j.value->>'sku',
        j.value->>'barcode',j.value->>'name',j.value->>'expected',0
      FROM imports im,json_each(?) j WHERE im.shift_id=? AND im.filename=?`).bind(JSON.stringify(items.slice(n,n+100)),shiftId,filename));
  }
  const entries=[...remember].map(([sku,department])=>({sku,department}));
  for(let n=0;n<entries.length;n+=100){
    statements.push(db.prepare(`INSERT OR IGNORE INTO sku_departments(sku,department,updated_at,updated_by)
      SELECT value->>'sku',value->>'department',?,NULL FROM json_each(?)`).bind(now,JSON.stringify(entries.slice(n,n+100))));
  }
  await db.batch(statements);
}
export function conflict(error){
  const detail=String(error?.message)+' '+String(error?.cause?.message||'');
  if(/kontur_duplicate|UNIQUE constraint failed: imports/.test(detail))return 'Этот лист или стикер уже добавлен другим сотрудником. Обновите смену.';
  if(detail.includes('kontur_shift_open'))return 'Смена уже открыта. Обновите страницу.';
  if(detail.includes('kontur_shift_closed'))return 'Смена уже закрыта. Обновите страницу.';
  if(detail.includes('kontur_already_packed'))return 'Есть зачтённые товары. Сначала отмените их сканы.';
  if(detail.includes('kontur_counter'))return 'Расхождение журнала и плана. Изменения отменены, нужна сверка.';
  return null;
}
