// Запуск с Node.js 24: node --experimental-vm-modules tests/operations.mjs
// Изолированная проверка архивной сборки. Все данные живут только в SQLite :memory:.
import {readFileSync, readdirSync} from 'node:fs';
import {resolve, dirname, sep, basename} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID, pbkdf2Sync, randomBytes} from 'node:crypto';
import {createContext, SourceTextModule, SyntheticModule, runInContext} from 'node:vm';
import * as hooks from 'node:async_hooks';
import assert from 'node:assert/strict';
import {readPickingSheets} from '../app/client/picking-sheets-11113.js';
import {selectedSheets,workshops,activeDepartments} from '../app/client/workshops-11113.js';
import {folderPath,uploadSheets} from '../app/client/folder-import-11113.js';
import {wbSearch,scanParts} from '../app/client/wb-links-11113.js';

const root=resolve(import.meta.dirname,'../app');
const read=file=>readFileSync(resolve(root,file),'utf8');
const db=new DatabaseSync(':memory:');
const migrations=readdirSync(resolve(root,'migrations')).filter(f=>f.endsWith('.sql')).sort();
for(const file of migrations) db.exec(read('migrations/'+file));
const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
console.log(migrations.length,'миграций,',tables.length,'прикладных таблиц');

// Подмножество D1, используемое обработчиками. Транзакция действует внутри одного batch.
let simulateFailure=false, fullResponses=[], pauseOnRead=null;
// Моделируем конкретное чередование двух запросов. Это не оценка частоты совпадений.
async function afterRead(sql,result){
  if(pauseOnRead && sql.startsWith(pauseOnRead.prefix)){
    const pause=pauseOnRead;
    pauseOnRead=null;
    pause.reached();
    await pause.resume;
  }
  return result;
}
async function interleave(prefix,firstCall,secondCall){
  const reached=Promise.withResolvers(),release=Promise.withResolvers();
  pauseOnRead={prefix,reached:reached.resolve,resume:release.promise};
  const pending=firstCall();
  try{
    await Promise.race([reached.promise,pending.then(()=>{throw Error('Не встретился SQL: '+prefix)})]);
    await secondCall();
  }finally{release.resolve()}
  await pending;
}
const DB={
  prepare(sql){
    const stmt=db.prepare(sql);
    let args=[];
    return {
      bind(...values){args=values;return this},
      async first(){return afterRead(sql,stmt.get(...args)??null)},
      async all(){return afterRead(sql,{results:stmt.all(...args)})},
      async run(){
        if(simulateFailure && sql.startsWith('INSERT INTO scans ')){
          simulateFailure=false;
          throw Error('test-injected-failure');
        }
        const info=stmt.run(...args);
        return {meta:{changes:info.changes,last_row_id:info.lastInsertRowid}};
      },
      batchEntry(){return /^\s*SELECT/i.test(sql)?this.all():this.run()}
    };
  },
  async batch(statements){
    db.exec('BEGIN');
    try {const out=[]; for(const q of statements) out.push(await q.batchEntry()); db.exec('COMMIT');return out}
    catch(e){db.exec('ROLLBACK');throw e}
  }
};
const env={DB};
const context=createContext({process:{env:{}},crypto,Request,Response,Headers,URL,URLSearchParams,TextEncoder,TextDecoder,atob,btoa,
  console:{...console,error(...args){if(args[1]?.message!=='test-injected-failure') console.error(...args)}}});
// Подключаем настоящие обработчики маршрутов и адаптеры Request/Response без запуска SSR и веб-сервера.
const modules=new Map();
const addVirtual=(id,values)=>modules.set(id,new SyntheticModule(Object.keys(values),function(){
  for(const [key,value] of Object.entries(values))this.setExport(key,value);
},{context,identifier:id}));
addVirtual('cloudflare:workers',{env});
addVirtual('node:async_hooks',hooks);
const original=resolve(root,'server/packing-original.js');
let NextRequest;
const routes={};
addVirtual(original,{default:{async fetch(req){
  const url=new URL(req.url);
  const fn=routes[url.pathname]?.[req.method];
  if(!fn)throw Error('Маршрут вне теста '+url.pathname);
  const r=await fn(new NextRequest(req));
  if(url.pathname==='/api/packing'&& !url.search &&req.method==='GET'){
    fullResponses.push((await r.clone().arrayBuffer()).byteLength);
  }
  return r;
}}});
function moduleFor(id){
  if(modules.has(id))return modules.get(id);
  if(!id.startsWith(root+sep))throw Error('Недопустимый импорт '+id);
  const module=new SourceTextModule(read(id),{context,identifier:id});
  modules.set(id,module);
  return module;
}
async function load(file){
  const module=moduleFor(resolve(root,'server',file));
  if(module.status==='unlinked')await module.link((name,ref)=>moduleFor(name.startsWith('.')?resolve(dirname(ref.identifier),name):name));
  if(module.status==='linked')await module.evaluate();
  return module.namespace;
}
const app=(await load('index.js')).default;
NextRequest=(await load('_next/static/server-PZEiQOTU.js')).t;
for(const [url,key] of Object.entries({auth:'DawRorFh',packing:'BH_cquVn',backup:'DDaJ8UUh','product-photo':'BNE3bBZE'})){
  routes['/api/'+url]=await load('_next/static/route-'+key+'.js');
}
async function request(path,data,headers={},status=200){
  const req=new Request('http://localhost:8787/api/'+path,data===undefined?{headers}:{headers:{...headers,'content-type':'application/json'},method:'POST',body:JSON.stringify(data)});
  const res=await app.fetch(req,env,{});
  const text=await res.text();
  assert.equal(res.status,status,path+' '+(data?.action||'')+' HTTP '+res.status+' '+(res.status>=400?text.slice(0,200):''));
  return {body:text?JSON.parse(text):{},cookies:res.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
}
const api=async(...args)=>(await request(...args)).body;
const day=(await load('employee-scanners.mjs')).workDay();
const password=randomBytes(16).toString('hex'),salt=randomBytes(16).toString('hex');
db.prepare("INSERT INTO users (full_name,name_key,email,role,password_salt,password_hash,created_at) VALUES (?,?,?,'manager',?,?,?)")
  .run('Тест Руководитель','тест руководитель','test@internal.invalid',salt,pbkdf2Sync(password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex'),new Date().toISOString());
const login=async fullName=>({cookie:(await request('auth',{action:'login',fullName,password})).cookies});
const boss=await login('Тест Руководитель');
assert.equal((await api('auth',undefined,boss)).account.role,'manager');
const pack=(action,body={},status=200)=>api('packing',{action,...body},boss,status);
const prepare=async ()=>(await api('packing',{action:'prepare'},manager)).shiftId;
const start=async shiftId=>(await api('packing',{action:'start',shiftId},manager)).shiftId;
const loadItems=(shiftId,filename,items,status=200)=>pack('import',{shiftId,filename,items},status);
const item=(shipment,sku='A-1',expected=1)=>({supply:'WB-GI-100',shipment,sku,expected,barcode:'101001',name:'Плакат'});
const state=()=>api('packing');
const scan=(shiftId,barcode,status=200)=>pack('scan',{shiftId,barcode},status);
const stats=()=>api('packing?section=statistics&from='+day+'&to='+day,undefined,boss);
const manage=(action,body={})=>api('scanners/manage',{action,...body},boss);
const ok=text=>console.log('OK',text);
const note=text=>console.log('ФАКТ',text);
// Из клиентского пакета берём библиотеку чтения таблиц и парсеры v100.
// Для PDF проверяется распознавание уже извлечённых текстовых блоков с координатами.
const client=read('client/_next/static/chunks/v11114-page-center64-80aca3e0.js');
const part=(start,end)=>{
  const i=client.indexOf(start),j=client.indexOf(end,i);
  assert.ok(i>=0&&j>i,'Не найдена часть сборки '+start);
  return client.slice(i,j);
};
const parsers=createContext({ArrayBuffer,Uint8Array,TextDecoder,console,readPickingSheets});
runInContext('var '+part('o={};o.version=',';o.version;var Mm=')+';'+part('var UD={shift:null',',qD=e=>')+';'+
  part('function rO(e,t)','async function iO(')+part('function CD(e){return e.items','async function TD('),parsers);
const example='\ufeffПоставка;Стикер;Артикул продавца;Артикул WB\nWB-GI-100;00010002;0004;987601\n';
for(const sep of [';','\t']){
  const items=parsers.rO(new TextEncoder().encode(example.replaceAll(';',sep)).buffer,sep===';'?'X.csv':'X.tsv');
  assert.equal(items[0].shipment,'00010002');
  assert.equal(items[0].sku,'0004');
  assert.equal(items[0].expected,1);
}
const textAt=(str,x,y)=>({str,transform:[1,0,0,1,x,y]});
const blocks=[textAt('Лист подбора WB-GI-100',10,500),textAt('Количество товаров: 1',10,470),
  textAt('№ задания',10,450),textAt('Наименование',100,450),textAt('Артикул продавца',300,450),textAt('Стикер',400,450),
  textAt('10000000',10,420),textAt('Плакат',100,420),textAt('А-1',300,420),textAt('1234',400,420),textAt('5678',440,420)];
const pdf=parsers.wD([{items:blocks}],'Лист.pdf');
assert.equal(pdf[0].shipment,'12345678');
assert.equal(pdf[0].barcode,'');
blocks[1].str='Количество товаров: 2';
assert.throws(()=>parsers.wD([{items:blocks}],'Лист.pdf'),/Проверьте файл/);
ok('CSV и TSV с нулями, текстовые блоки листа WB, контроль числа товаров в PDF.');
const wbRows=[
  ['Дата: 15.12.2026'],['Лист подбора WB-GI-100'],[],['Количество товаров: 1'],
  ['Фото','Бренд','Наименование','Размер','Цвет','Артикул продавца','Стикер','Баркод'],
  ['','','','','','А_123','0012345 0067','2000000000001','','','','','А_123']
];
const workbook=rows=>{
  const wb=parsers.jm.book_new();
  parsers.jm.book_append_sheet(wb,parsers.jm.aoa_to_sheet(rows),'Лист подбора');
  return wb;
};
const parseWB=rows=>readPickingSheets(workbook(rows),parsers.jm,'Пример.xlsx');
const row=parseWB(wbRows)[0];
assert.deepEqual(row,{supply:'WB-GI-100',shipment:'00123450067',sku:'А_123',barcode:'2000000000001',department:'Пример',name:'',expected:1});
assert.throws(()=>parseWB(wbRows.slice(2)),/Поставка/);
assert.throws(()=>parseWB([...wbRows,wbRows.at(-1)]),/прочитано 2/);
assert.throws(()=>parseWB([...wbRows,['','','','','','А_124']]),/строке 7/);
ok('Лист подбора XLSX с поставкой в шапке, баркодом и составным стикером. Неполные файлы отклонены.');
const selection=['WB/2.XLSX','WB/1.csv','WB/sub/3.pdf','WB/~$2.xlsx','WB/invoice.docx','WB/test.pdf.exe','loose.tsv']
  .map(webkitRelativePath=>({name:webkitRelativePath.split('/').pop(),webkitRelativePath:webkitRelativePath.includes('/')?webkitRelativePath:''}));
assert.deepEqual(selectedSheets(selection,false).map(f=>f.name).sort(),['1.csv','2.XLSX','loose.tsv']);
assert.deepEqual(selectedSheets(selection,true).map(f=>f.name).sort(),['1.csv','2.XLSX','3.pdf','loose.tsv']);
ok('Выбор папки без модуля, фильтр форматов, подпапок и временных файлов Excel.');
assert.equal(folderPath('"\\\\server\\ВБ\\шк"'),'\\\\server\\ВБ\\шк');
assert.equal(folderPath('file://server/share/%D0%A8%D0%9A'),'\\\\server\\share\\ШК');
assert.equal(folderPath('file:///C:/Test%20Folder'),'C:\\Test Folder');
const sku='А_12 + 5/Б?%&=#7';
for(const status of ['Упаковано','Долг закрыт']){
  const parsed=scanParts(status+' · ДТФ печать · '+sku+' · 00008888');
  assert.deepEqual(parsed,{status,sku,department:'ДТФ печать',sticker:'00008888'});
  const link=new URL(wbSearch(parsed.sku));
  assert.equal(link.origin+link.pathname,'https://www.wildberries.ru/catalog/0/search.aspx');
  assert.deepEqual([...link.searchParams],[['search',sku]]);
}
assert.equal(scanParts('На проверку: ошибка'),null);
ok('В поиск WB передаётся полный артикул продавца, включая кириллицу и спецсимволы.');
const {version:serverVersion,displayVersion}=await api('program-version');
assert.ok(Number.isInteger(serverVersion)&&serverVersion>=101);
assert.match(displayVersion,/^\d+\.\d+\.\d+:\d+$/);
assert.ok(displayVersion.endsWith(':'+serverVersion));
for(const endpoint of ['/install','/?work=1','/']){
  const res=await app.fetch(new Request('http://work.test'+endpoint),env,{});
  assert.equal(res.status,200);
  const html=await res.text();
  assert.ok(html.includes(displayVersion),endpoint);
  if(endpoint==='/')assert.ok(html.includes('href="/install"'));
  else {
    assert.ok(html.includes('/downloads/Kontur-Workplace-'+serverVersion+'.exe'));
    assert.ok(!html.includes('github.com'));
  }
}
console.log('OK Ссылка на рабочее место ведёт на текущую версию с локального сервера.');
await api('backup',undefined,boss,410);
await api('product-photo',undefined,boss,410);
await api('auth',{action:'create_user',role:'barcode_manager',fullName:'Тест Менеджер',password},boss);
const manager=await login('Тест Менеджер');
const userId=(await api('auth',{action:'create_user',role:'employee',fullName:'Тест Сборщик',department:'Ткань'},boss)).users.find(u=>u.role==='employee').id;
await api('auth',{action:'login',fullName:'Тест Сборщик',password},{},403);
await api('packing',{action:'start',workDate:day,operator:'Тест'},manager,400);
await api('packing',{action:'prepare'},{},401);
await api('packing',{action:'start',shiftId:1},{},401);
assert.equal((await api('packing',undefined,manager)).shift,null);
ok('Вход руководителя и менеджера ШК. Разделение прав. Экспорт базы и фото выключены.');
const device=randomBytes(16).toString('hex');
await api('kontur-chat',{action:'send',device,author:'Сборщик',text:'Тест'});
const thread=(await api('kontur-chat',undefined,boss)).threads[0].thread;
await api('kontur-chat',{action:'reply',thread,text:'Принято'},boss);
assert.equal((await api('kontur-chat?device='+device)).unseen,1);
const {ticket}=await api('folder-import/grant',{path:'C:/Mock'},manager);
assert.equal((await api('folder-import/verify',{ticket})).path,'C:/Mock');
await api('folder-import/verify',{ticket},{},403);
ok('Сообщение и ответ руководителя. Одноразовое разрешение импорта без чтения файлов.');
const secondName='Тест Вторая '+'Я'.repeat(65);
const otherId=(await api('auth',{action:'create_user',role:'employee',fullName:secondName,department:'Акрил'},boss)).users.find(u=>u.fullName===secondName).id;
const teamPath='packing?section=shift_employees';
await api(teamPath,undefined,{},403);
await api(teamPath,undefined,manager,403);
assert.deepEqual((await api(teamPath,undefined,boss)).employees.map(u=>u.id).sort(),[userId,otherId].sort());
const first=await prepare();
const current=async()=>(await api('packing',undefined,boss)).shift;
assert.equal((await current()).status,'draft');
assert.equal((await current()).id,await prepare());
await pack('start',{shiftId:first},409);
await api('packing',{action:'import',shiftId:first,filename:'Заказы.xlsx',items:[item('10000001'),item('10000002'),item('10000003')]},manager);
assert.equal((await api('packing',undefined,manager)).items.length,3);
assert.equal((await state()).shift,null);
assert.equal((await state()).history.length,0);
assert.equal((await api('packing?shift='+first)).items.length,0);
assert.equal((await api('kontur-board')).shift,null);
assert.equal((await stats()).plans.length,0);
await scan(first,'10000001',409);
await pack('close',{shiftId:first},409);
await pack('reopen',{shiftId:first},409);
assert.equal((await api('packing-revision')).active,null);
db.prepare("UPDATE users SET permissions_json='[\"import\"]' WHERE role='barcode_manager'").run();
await api('packing',{action:'start',shiftId:first},manager,403);
db.prepare("UPDATE users SET permissions_json=NULL WHERE role='barcode_manager'").run();
assert.equal(await start(first),first);
assert.equal((await api('packing-revision')).active,first);
assert.equal((await current()).status,'open');
assert.deepEqual((await current()).employeeIds,[]);
assert.equal((await state()).items.length,3);
await api('packing',{action:'close',shiftId:first},manager,403);
await api('packing',{action:'prepare'},manager,409);
await api('packing',{action:'start',shiftId:first},manager,409);
ok('Менеджер ШК готовит листы и открывает смену без назначения. До открытия недоступны сканы, табло и статистика.');
for(const employeeIds of [[userId,userId],['1']])
  await pack('set_team',{shiftId:first,employeeIds},400);
for(const employeeIds of [[userId,1],[userId,99999]])
  await pack('set_team',{shiftId:first,employeeIds},409);
db.prepare('UPDATE users SET active=0 WHERE id=?').run(otherId);
await pack('set_team',{shiftId:first,employeeIds:[userId,otherId]},409);
assert.equal((await api(teamPath,undefined,boss)).employees.length,1);
db.prepare('UPDATE users SET active=1 WHERE id=?').run(otherId);
await pack('set_team',{shiftId:first,employeeIds:[otherId,userId]});
assert.equal((await current()).operator,secondName+', Тест Сборщик');
assert.deepEqual((await current()).employeeIds,[otherId,userId]);
for(const key of ['employeeIds','employee_ids','operator'])assert.equal((await state()).shift[key],undefined);
await api('packing',{action:'set_team',shiftId:first,employeeIds:[userId]},manager,403);
await pack('set_team',{shiftId:first,employeeIds:[userId]});
assert.equal((await current()).operator,'Тест Сборщик');
await pack('set_team',{shiftId:first,employeeIds:[userId,otherId]});
assert.deepEqual((await current()).employeeIds,[userId,otherId]);
ok('Состав смены, изменение, полные имена, права, дубли, деактивация и анонимный экран.');
await pack('set_team',{shiftId:first,employeeIds:[]});
assert.equal((await current()).operator,'');
await loadItems(first,'Заказы.xlsx',[item('10000004')],400);
await loadItems(first,'Дубль.xlsx',[item('10000001')],400);
await loadItems(first,'Дубль.xlsx',[item('10000005'),item('10000005')],400);
await pack('move_supply',{shiftId:first,supply:'WB-GI-100',department:'Акрил'});
ok('Импорт, дубли имён и стикеров, перенос поставки.');
const card=await manage('card',{userId});
const station=await manage('create_station',{name:'Учебный ПК'});
const headers={authorization:'Bearer '+station.token};
const runId=randomUUID(),deviceKey=randomBytes(32).toString('hex');
await api('scanners/begin',{runId},headers);
const event=(code,eventId=randomUUID())=>api('scanners/event',{code,runId,deviceKey,eventId},headers);
assert.equal((await event('10000001')).status,'unbound');
assert.equal((await event(card.code)).status,'bound');
const eid=randomUUID(),one=await event('10000001',eid);
assert.equal(one.status,'packed');
assert.equal((await event('10000001',eid)).scanId,one.scanId);
const duplicateId=randomUUID(),duplicate=await event('10000001',duplicateId);
assert.equal(duplicate.status,'review');
assert.equal((await event('101001')).status,'review');
await pack('resolve',{shiftId:first,scanId:duplicate.scanId});
assert.equal((await event('10000001',duplicateId)).status,'resolved');
assert.equal((await state()).items[0].packed,1);
assert.equal((await stats()).employees[0].department,'Акрил');
assert.equal((await api('packing?section=defect_check&sticker=10000001',undefined,boss)).rows[0].actor_name,'Тест Сборщик');
assert.equal((await api('packing?section=defect_check&sticker=1000%200001',undefined,boss)).rows[0].id,one.scanId);
ok('Привязка QR, повтор события, дубль стикера, артикул вместо стикера, проверка, поиск и отдел товара.');
await api('bonus-rate',{rate:2.5},boss);
for(const rate of [undefined,null,'','  ','2,123',[],true,'1e4',-1,100000.01]){
  await api('bonus-rate',{rate},boss,400);
}
assert.equal((await api('bonus-rate',undefined,boss)).rate,2.5);
assert.equal((await stats()).employees[0].name,'Тест Сборщик');
await api('bonus-rate',undefined,{},403);
await api('packing?section=statistics',undefined,{},403);
await api('packing?section=history',undefined,{},403);
await api('kontur-people',undefined,{},403);
assert.equal((await state()).scans[0].actor_name,undefined);
assert.equal((await stats()).employees[0].bonus_cents,250);
ok('Персональные данные и ставка закрыты для анонимного просмотра.');
await pack('close',{shiftId:first});
await pack('set_team',{shiftId:first,employeeIds:[userId]},409);
assert.equal((await state()).debtCount,2);
await api('bonus-rate',{rate:5},boss);assert.equal((await stats()).employees[0].bonus_cents,250);
ok('Закрытая смена сохраняет ставку.');
const second=await prepare();
const memory=await loadItems(second,'Заказы (1).xlsx',[item('10000003'),{...item('10000004','X'),name:''}]);
assert.ok((await event('10000002')).error);
assert.equal((await event(card.code)).status,'unbound');
await start(second);
assert.equal((await event(card.code)).shiftId,second);
assert.equal(memory.unassigned,0);
assert.ok((await state()).items.every(x=>x.department==='Акрил'));
const debtId=randomUUID(),debt=await event('10000002',debtId);
assert.equal(debt.status,'packed_debt');
assert.equal((await api('kontur-board')).totals.packed,0);
await pack('undo',{shiftId:second,scanId:debt.scanId});
assert.equal((await api('scanners/receipt',{runId,eventId:debtId},headers)).status,'undone');
assert.equal((await event('10000002',debtId)).status,'undone');
ok('Повтор запроса после отмены показывает статус из журнала и не засчитывает товар заново.');
assert.equal((await state()).debtCount,2);
ok('Память артикула и имени файла, долг вне плана, отмена с возвратом долга.');
await pack('close',{shiftId:second});
const third=await prepare();
await loadItems(third,'План.xlsx',[item('10000002'),item('10000006'),item('10000007')]);
await start(third);
assert.equal((await manage('list')).bindings.length,0);
assert.equal((await event('10000002')).status,'unbound');
assert.equal((await state()).scans.length,0);
assert.equal((await event(card.code)).shiftId,third);
ok('Даже в тот же день сканер не переносит назначение между сменами.');
const before=(await state()).debtCount;
const repeated=await event('10000003');
const after=(await state()).debtCount;
assert.equal(after,before);
assert.equal(repeated.status,'review');
const target=db.prepare('SELECT id FROM items WHERE shipment=? ORDER BY id LIMIT 1').get('10000003').id;
const approved=await pack('scan',{shiftId:third,barcode:'10000003',debtItemId:target});
assert.equal(approved.debtClosed,1);
assert.equal((await state()).debtCount,before-1);
ok('При двух старых долгах нужен выбор строки. Зачтён один после выбора.');
const both=await event('10000002');
note('Стикер из плана и долга. Статус '+both.status+', погашено '+both.debtClosed+', зачтено в план '+(await api('kontur-board')).totals.packed+'.');
assert.equal(both.debtClosed,0);assert.equal(both.status,'packed');
const priorDeletion=(await state()).debtCount;
await scan(third,'10000006');
await api('packing',{action:'delete_supply',shiftId:third,supply:'WB-GI-100'},manager,409);
assert.equal((await state()).debtCount,priorDeletion);ok('Удаление начатой поставки запрещено.');
await loadItems(third,'Сбой.xlsx',[item('10000008')]);
simulateFailure=true;
await scan(third,'10000008',503);
const snapshot=await state();
assert.equal(snapshot.items.find(i=>i.shipment==='10000008').packed,0);
assert.equal((await scan(third,'10000008')).status,'packed');
db.exec("CREATE TRIGGER test_fail AFTER UPDATE OF packed ON items WHEN NEW.shipment='10000007' BEGIN SELECT RAISE(ABORT,'test-injected-failure'); END;");
await scan(third,'10000007',503);
assert.equal((await state()).scans.filter(x=>x.shipment==='10000007').length,0);
db.exec('DROP TRIGGER test_fail');
ok('Сбой записи журнала или счётчика полностью откатывает операцию.');
const {rollDay,closingTime}=await load('ledger.mjs');
const cutoff=closingTime(day);
assert.equal(cutoff,day+'T20:59:00.000Z');
const hasOpen=()=>db.prepare("SELECT COUNT(*) AS n FROM shifts WHERE status='open'").get().n;
await rollDay(DB,new Date(Date.parse(cutoff)-1));
assert.equal(hasOpen(),1);
await rollDay(DB,new Date(cutoff));
assert.equal(hasOpen(),0);
assert.equal((await current()).closed_at,cutoff);
assert.equal((await current()).bonus_cents,500);
await rollDay(DB,new Date(Date.parse(cutoff)+24*3600000));
assert.equal((await current()).id,third);
assert.equal(hasOpen(),0);
await scan(third,'10000007',409);
ok('В 23:58:59.999 смена работает, в 23:59 закрыта с фиксацией ставки, следующая не открывается сама.');
const yesterday=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const past=Number(db.prepare("INSERT INTO shifts(work_date,operator,created_at,status,auto_close_at) VALUES(?,'','2026-01-01','open',?)").run(yesterday,closingTime(yesterday)).lastInsertRowid);
assert.equal((await api('packing-revision')).active,null);
assert.equal((await current()).closed_at,closingTime(yesterday));
assert.equal(hasOpen(),0);
await pack('reopen',{shiftId:past});
assert.equal((await state()).shift.id,past);
assert.equal((await current()).auto_close_at,cutoff);
assert.ok((await event('unknown')).error);
await pack('close',{shiftId:past});
ok('Переоткрытая вчерашняя смена не закрывается от чтения и защищена от сканера.');
const active=await prepare();
await loadItems(active,'Большой.xlsx',Array.from({length:5000},(_,i)=>item(String(70000000+i),'ART-'+i)));
await start(active);
assert.equal((await event(card.code)).shiftId,active);
fullResponses=[];
const result=await event('70000001');
assert.equal(result.status,'packed');
assert.equal(fullResponses.length,0);ok('5000 позиций. Внутренний GET смены при сканировании отсутствует.');
await manage('revoke_card',{userId});
assert.equal((await event('70000002')).status,'unbound');
ok('После отзыва карточки сканер не засчитывает товар.');
await pack('close',{shiftId:active});
const parallel=await prepare();
await loadItems(parallel,'Параллельная работа.xlsx',[item('90000001'),item('90000002','x',2)]);
await start(parallel);
await Promise.all([scan(parallel,'90000001'),scan(parallel,'90000001')]);
const pair=(await state()).scans.map(x=>x.status).sort();
assert.equal(pair.join(','),'packed,review');
ok('При двух запросах на последнюю единицу через один стикер засчитывается только один.');
const firstOfTwo=await scan(parallel,'90000002');
await scan(parallel,'90000002');
await pack('undo',{shiftId:parallel,scanId:firstOfTwo.scanId});
await pack('undo',{shiftId:parallel,scanId:firstOfTwo.scanId},409);
const parallelState=await state();
assert.equal(parallelState.items.find(x=>x.shipment==='90000002').packed,1);ok('Повторная отмена безопасна.');
await interleave('SELECT shipment FROM items WHERE shift_id = ?',()=>loadItems(parallel,'А.xlsx',[item('90000003')],409),()=>loadItems(parallel,'Б.xlsx',[item('90000003')]));
assert.equal((await state()).items.filter(x=>x.shipment==='90000003').length,1);ok('Параллельный импорт отклоняет повтор целиком.');
await pack('close',{shiftId:parallel});
const next=await prepare();
await loadItems(next,'Контроль.xlsx',[item('90000004')]);
db.prepare('UPDATE shifts SET work_date=? WHERE id=?').run(yesterday,next);
await rollDay(DB,new Date(closingTime(yesterday)));
assert.equal((await current()).status,'draft');
const race=await Promise.all([boss,manager].map(headers=>app.fetch(new Request('http://localhost:8787/api/packing',
  {headers:{...headers,'content-type':'application/json'},method:'POST',body:JSON.stringify({action:'start',shiftId:next})}),env,{})));
assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
assert.equal((await current()).work_date,day);
assert.equal((await state()).items[0].shipment,'90000004');
assert.equal(hasOpen(),1);ok('Одновременное открытие одной подготовки даёт одну смену.');
await pack('close',{shiftId:next});
const treeId=await prepare();
const fileAt=(webkitRelativePath,source)=>({name:webkitRelativePath.split('/').pop(),webkitRelativePath,
  arrayBuffer:()=>new TextEncoder().encode(source).buffer});
const treeFiles=workshops.map((name,i)=>fileAt('шк/'+name.toUpperCase()+'/Лист.csv',
  'Поставка;Стикер;Артикул продавца;Отдел\nWB-GI-20'+i+';8877000'+i+';A-1;Ткань\n'));
treeFiles.push(...['сводка.xls','списано.txt','consolidate_fast.ps1','Архив/Копия.xlsx','Архив/Полиграфия/Старый.xlsx','Полиграфия/~$Лист.xlsx'].map(name=>fileAt('шк/'+name,'')));
const treeSheets=selectedSheets(treeFiles);
assert.equal(treeSheets.length,8);
assert.equal(selectedSheets([fileAt('ШК/УФ-печать/вторая/Лист.xls','')])[0].filename,'УФ печать/вторая/Лист.xls');
assert.equal(selectedSheets([fileAt('Один лист.xls','')],true,'Баннеры')[0].department,'Баннеры');
const sendSheets=async(shiftId,files)=>uploadSheets(files,{shiftId,imports:(await api('packing',undefined,manager)).imports,
  save:data=>api('packing',data,manager),readTable:parsers.rO,progress:()=>{},first:()=>{}});
assert.equal((await sendSheets(treeId,treeSheets.slice(0,4))).counts.size,4);
await start(treeId);
const topUp=await sendSheets(treeId,treeSheets);
assert.equal(topUp.errors.length,0);
assert.equal(topUp.counts.size,4);
const treeState=await state();
assert.equal(treeState.items.length,workshops.length);
assert.deepEqual(activeDepartments(treeState.items),workshops);
assert.equal((await api('kontur-board')).departments.length,workshops.length);
for(const [i,name] of workshops.entries()){
  const entry=treeState.items.find(x=>x.shipment==='8877000'+i);
  assert.equal(entry.department,name);
  assert.equal(entry.source_filename,name+'/Лист.csv');
  assert.equal((await scan(treeId,entry.shipment)).item.department,name);
}
assert.equal((await sendSheets(treeId,treeSheets)).counts.size,0);
assert.equal(db.prepare("SELECT department FROM sku_departments WHERE sku='A-1'").get().department,'Акрил');
await pack('import',{shiftId:treeId,filename:'Новый.csv',department:'Неизвестный',items:[item('00000000')]},400);
await pack('import',{shiftId:treeId,filename:'Дубль.csv',department:'УФ печать',items:[item('88770000')]},400);
await pack('close',{shiftId:treeId});
ok('Восемь цехов из одной папки, одинаковые имена и артикулы, догрузка, повтор и сканы. Память назначений не изменена.');
{
  const shiftId=await prepare(),supply='WB-GI-100',fromDepartment='УФ печать';
  const currentPlan=async()=>api('packing',undefined,boss);
  const sheet=(filename,department,code)=>pack('import',{shiftId,filename,department,items:[item(code,filename)]});
  await sheet('УФ.xlsx',fromDepartment,'000 001');
  await sheet('ДТФ.xlsx','ДТФ печать','000002');
  await loadItems(shiftId,'Повтор.xlsx',[item('000001')],400);
  await loadItems(shiftId,'Усечение.xlsx',[item('9'.repeat(101))],400);
  await pack('save_item',{shiftId,...item('00 0001'),department:'Акрил'},400);
  await pack('save_item',{shiftId,...item('00 0003'),department:'Акрил'});
  const manual=(await currentPlan()).items.find(i=>i.shipment==='000003');
  assert.ok(manual);
  await pack('delete_item',{shiftId,itemId:manual.id});
  assert.equal((await currentPlan()).imports.length,2);
  const entry=(await currentPlan()).items.find(i=>i.shipment==='000001');
  await pack('delete_item',{shiftId,itemId:entry.id});
  assert.deepEqual((await currentPlan()).imports.map(i=>i.filename),['ДТФ.xlsx']);
  db.prepare('INSERT INTO imports(shift_id,filename,rows,created_at) VALUES(?,?,0,CURRENT_TIMESTAMP)').run(shiftId,'УФ.xlsx');
  assert.equal((await currentPlan()).imports.length,1);
  await sheet('УФ.xlsx',fromDepartment,'000 001');
  await pack('move_supply',{shiftId,supply,department:'Акрил'},409);
  await pack('delete_supply',{shiftId,supply},409);
  await pack('move_supply',{shiftId,supply,fromDepartment,department:'Акрил'});
  assert.deepEqual((await currentPlan()).items.map(i=>i.department).sort(),['Акрил','ДТФ печать']);
  assert.equal(db.prepare("SELECT department FROM sku_departments WHERE sku='ДТФ.xlsx'").get(),undefined);
  await start(shiftId);
  assert.equal((await scan(shiftId,'000 002')).status,'packed');
  await pack('delete_supply',{shiftId,supply,fromDepartment:'Акрил'});
  assert.deepEqual((await state()).items.map(i=>[i.shipment,i.packed]),[['000002',1]]);
  assert.deepEqual((await state()).imports.map(i=>i.filename),['ДТФ.xlsx']);
  ok('Одинаковые номера поставок в разных цехах. Перенос и удаление затрагивают только выбранный отдел.');
  ok('Составные стикеры, удаление последней строки и повторная загрузка листа, включая старые пустые записи.');
  const qr=await manage('card',{userId});
  await interleave('SELECT id FROM shifts WHERE status=\'open\' AND correction=0',
    async()=>assert.equal((await event(qr.code)).status,'unbound'),()=>manage('revoke_card',{userId}));
  const newQR=await manage('card',{userId});
  assert.equal((await event(newQR.code)).status,'bound');
  db.prepare("UPDATE users SET permissions_json='[]' WHERE id=?").run(userId);
  assert.equal((await manage('list')).bindings.length,0);
  assert.equal((await event(newQR.code)).status,'unbound');
  db.prepare("UPDATE users SET permissions_json=NULL WHERE id=?").run(userId);
  await interleave("SELECT id FROM shifts WHERE status='open' AND correction=0",
    async()=>assert.equal((await event(newQR.code)).status,'unbound'),()=>pack('close',{shiftId}));
  assert.equal((await manage('list')).bindings.length,0);
  ok('Отзыв QR и завершение смены во время привязки, снятие полномочий сканера.');
  const overdue=await prepare();
  await loadItems(overdue,'Ставка.xlsx',[item('87654321')]);
  await start(overdue);
  db.prepare("UPDATE shifts SET auto_close_at=? WHERE id=?").run(closingTime(yesterday),overdue);
  assert.equal((await api('bonus-rate',{rate:'3,15'},boss)).rate,3.15);
  assert.equal((await current()).bonus_cents,500);
  assert.equal((await api('bonus-rate',{rate:0},boss)).rate,0);
  ok('Пустая ставка отклоняется. Первая смена после простоя сохраняет прежнюю ставку. Явный ноль разрешён.');
}
// Optional read-only check of a real folder. Nothing from it is written to disk.
if(process.env.KONTUR_TEST_SHEETS){
  const folder=process.env.KONTUR_TEST_SHEETS;
  const files=selectedSheets(readdirSync(folder,{recursive:true}).filter(n=>/\.xlsx$/i.test(n)).map(path=>({
    name:basename(path),webkitRelativePath:basename(folder)+'/'+path,arrayBuffer:()=>{
      const data=readFileSync(resolve(folder,path));
      return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
    }
  })));
  const shiftId=await prepare();
  const result=await sendSheets(shiftId,files);
  console.log('Загрузка по цехам',Object.fromEntries(result.counts));
  assert.deepEqual(result.errors,[]);
  assert.equal((await sendSheets(shiftId,files)).counts.size,0);
  await start(shiftId);
  const {items,imports}=await state();
  assert.equal(imports.length,files.length);
  assert.equal(new Set(items.map(i=>i.shipment)).size,items.length);
  const assigned=new Map(files.map(f=>[f.filename,f.department]));
  for(const entry of items)if(assigned.get(entry.source_filename))assert.equal(entry.department,assigned.get(entry.source_filename));
  assert.ok(items.length>0&&items.every(i=>i.shipment&&!/\s/.test(i.shipment)&&i.sku&&i.supply));
  assert.equal((await scan(shiftId,items[0].shipment)).status,'packed');
  ok(files.length+' XLSX, '+items.length+' уникальных стикеров, '+new Set(items.map(i=>i.supply)).size+' поставок. Проверено сканирование.');
}
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
db.close();

