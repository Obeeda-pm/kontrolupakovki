// Runs in Node, outside the Worker. Never serve snapshots over HTTP.
import { DatabaseSync, backup } from 'node:sqlite';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, readdir, rename, copyFile, unlink, rmdir, stat, lstat } from 'node:fs/promises';
import { resolve, join, dirname, isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createInterface } from 'node:readline/promises';

const root=resolve(import.meta.dirname,'..');
export const dataDir=join(process.env.LOCALAPPDATA || join(root,'data'),'KontrolUpakovki');
const config=JSON.parse(await readFile(join(root,'wrangler.json'),'utf8'));
const id=config.d1_databases.find(d=>d.binding==='DB').database_id;
// Miniflare D1 namespace: use the configured database only, never the metadata or cache DB.
const namespace='miniflare-D1DatabaseObject';
const key=createHash('sha256').update(namespace).digest();
const hmac=input=>createHmac('sha256',key).update(input).digest().subarray(0,16);
const file=Buffer.concat([hmac(id),hmac(hmac(id))]).toString('hex')+'.sqlite';
const suffix=join('v3','d1',namespace,file);
export function databasePath(data){return join(data,'state',suffix)}
const inFolder=(base,where)=>{const r=relative(base,where);return !isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep)};
const stamp=()=>new Date().toISOString().replaceAll(':','-');
const readJSON=async path=>JSON.parse(await readFile(path,'utf8'));
async function saveJSON(path,record){
  const temp=path+'.'+randomUUID()+'.tmp';
  await writeFile(temp,JSON.stringify(record,null,2),{flag:'wx',flush:true,mode:0o600});
  await rename(temp,path);
}
async function digest(path){
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(path))hash.update(chunk);
  return hash.digest('hex');
}
function inspect(path,full=true){
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000');
    const names=db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row=>row.name);
    if(!['d1_migrations','items','users','shifts','scans'].every(t=>names.includes(t)))throw Error('Не найдена структура базы «Контур»');
    const migrations=db.prepare('SELECT name FROM d1_migrations ORDER BY id').all().map(r=>r.name);
    if(!full)return {migrations};
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Ошибка целостности SQLite');
    if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Найдены нарушенные связи в базе');
    const counts={};
    for(const table of names.filter(n=>/^[a-z][a-z0-9_]*$/.test(n)&&!n.startsWith('sqlite_'))){
      counts[table]=db.prepare('SELECT COUNT(*) AS n FROM "'+table+'"').get().n;
    }
    return {migrations,counts};
  }finally{db.close()}
}
export async function verify(folder){
  const info=await readJSON(join(folder,'manifest.json'));
  const copy=join(folder,'kontur.sqlite');
  if(info.format!=='kontur-sqlite-1'||info.database!==id||!(await lstat(copy)).isFile()||
      info.bytes!==(await stat(copy)).size||info.sha256!==await digest(copy))throw Error('Неверная копия или контрольная сумма');
  if(!isDeepStrictEqual(info.summary,inspect(copy)))throw Error('Состав копии не совпадает с паспортом');
  return info;
}
async function duplicate(folder,dest){
  const info=await verify(folder);
  await copyFile(join(folder,'kontur.sqlite'),dest,1);
  if(await digest(dest)!==info.sha256||!isDeepStrictEqual(inspect(dest),info.summary))throw Error('Проверка восстановленного файла не пройдена');
  return info;
}
// Only directories created by this program, never manual or pre-upgrade snapshots.
async function prune(base){
  const names=(await readdir(base,{withFileTypes:true})).filter(d=>d.isDirectory()&&
    /^auto-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z-[a-f0-9]{8}$/.test(d.name)).map(d=>d.name).sort().reverse();
  const days=new Set();
  for(let i=0;i<names.length;i++){
    const name=names[i],day=name.slice(5,15);
    if(i<24)continue;
    if(days.size<14&&!days.has(day)){days.add(day);continue}
    const dir=join(base,name);
    const files=await readdir(dir);
    if(files.some(f=>!['manifest.json','kontur.sqlite'].includes(f)))continue;
    const info=await readJSON(join(dir,'manifest.json')).catch(()=>null);
    if(info?.folder!==name||info.format!=='kontur-sqlite-1'||info.database!==id)continue;
    await unlink(join(dir,'kontur.sqlite'));
    await unlink(join(dir,'manifest.json'));
    await rmdir(dir);
  }
}
async function writeSnapshot(data,kind){
  const source=databasePath(data);
  if(!existsSync(source))throw Error('База не найдена: '+source);
  const base=join(data,'backups');
  await mkdir(base,{recursive:true,mode:0o700});
  const name=kind+'-'+stamp()+'-'+randomUUID().slice(0,8);
  const final=join(base,name),work=final+'.partial',copy=join(work,'kontur.sqlite');
  await mkdir(work,{mode:0o700});
  const db=new DatabaseSync(source,{readOnly:true});
  try{
    db.exec('PRAGMA busy_timeout=5000');
    await backup(db,copy,{rate:256});
  }finally{db.close()}
  // The destination is private to this operation. Publish a single self-contained DB.
  const snapshot=new DatabaseSync(copy);
  try{snapshot.exec('PRAGMA journal_mode=DELETE')}finally{snapshot.close()}
  const info={format:'kontur-sqlite-1',database:id,folder:name,createdAt:new Date().toISOString(),
    bytes:(await stat(copy)).size,sha256:await digest(copy),summary:inspect(copy)};
  await saveJSON(join(work,'manifest.json'),info);
  await verify(work);
  await rename(work,final);
  return final;
}
export async function snapshot(data=dataDir,kind='manual'){
  if(!['auto','manual','before-update'].includes(kind))throw Error('Неизвестный вид копирования');
  const status=join(data,'backup-status.json');
  const previous=await readJSON(status).catch(()=>({}));
  const record={...previous,attempt:new Date().toISOString(),error:null};
  try{
    const folder=await writeSnapshot(data,kind);
    record.local=folder;record.checkedAt=new Date().toISOString();
    if(kind==='auto')record.lastAuto=record.checkedAt;
    console.log('Копия базы проверена:',folder);
    // A disconnected mirror must not cause unbounded growth of local backups.
    if(kind==='auto')await prune(join(data,'backups'));
    // Optional second copy, configured explicitly by the owner on the server computer.
    const extra=join(data,'backup-destination.txt');
    const target=existsSync(extra)?(await readFile(extra,'utf8')).replace(/^\uFEFF/,'').trim():'';
    if(target){
      if(!isAbsolute(target)||inFolder(data,target)||inFolder(root,target))throw Error('Вторая папка должна быть вне данных и программы');
      await mkdir(target,{recursive:true,mode:0o700});
      const name=(await readJSON(join(folder,'manifest.json'))).folder;
      const dest=join(target,name);
      await mkdir(dest+'.partial',{mode:0o700});
      await duplicate(folder,join(dest+'.partial','kontur.sqlite'));
      await copyFile(join(folder,'manifest.json'),join(dest+'.partial','manifest.json'),1);
      await verify(dest+'.partial');
      await rename(dest+'.partial',dest);
      record.mirror=dest;record.mirroredAt=new Date().toISOString();
      if(kind==='auto')await prune(target);
    }
    await saveJSON(status,record);
    return folder;
  }catch(e){
    record.error=e.message;
    await saveJSON(status,record).catch(()=>{});
    throw e;
  }
}
export async function beforeUpdate(data=dataDir){
  const source=databasePath(data);
  if(!existsSync(source)){
    const d1=join(data,'state','v3','d1');
    if(existsSync(d1)&&(await readdir(d1,{recursive:true})).some(n=>n.endsWith('.sqlite')&&!n.endsWith('metadata.sqlite')))
      throw Error('Найдена другая база D1. Проверьте конфигурацию перед обновлением.');
    if(existsSync(join(data,'backups')))throw Error('Прежняя база не найдена. Проверьте путь или восстановите копию.');
    return;
  }
  const done=inspect(source,false).migrations;
  const planned=(await readdir(join(root,'migrations'))).filter(f=>f.endsWith('.sql'));
  if(done.some(n=>!planned.includes(n)))throw Error('В базе есть неизвестные обновления. Проверьте версию программы.');
  if(planned.some(n=>!done.includes(n)))await snapshot(data,'before-update');
}
export function schedule(data=dataDir){
  let active=false;
  async function check(){
    if(active)return;
    active=true;
    try{
      const meta=await readJSON(join(data,'backup-status.json')).catch(()=>({}));
      const age=Date.now()-Date.parse(meta.lastAuto);
      const recentFailure=meta.error&&Date.now()-Date.parse(meta.attempt)<900000;
      if(!recentFailure&&(meta.error||!existsSync(meta.local||'')||!(age>=0&&age<3600000)))await snapshot(data,'auto');
    }catch(error){console.error('Не удалось создать резервную копию:',error.message)}
    finally{active=false}
  }
  const timer=setInterval(check,60000);
  timer.unref();
  void check();
  return ()=>clearInterval(timer);
}
async function askPath(label){
  const prompt=createInterface({input:process.stdin,output:process.stdout});
  try{
    const answer=(await prompt.question(label)).trim().replace(/^"|"$/g,'');
    if(!answer||!isAbsolute(answer))throw Error('Требуется полный путь к папке');
    return resolve(answer);
  }finally{prompt.close()}
}
export async function restore(folder,destination){
  if(existsSync(destination))throw Error('Выберите новую папку. Перезапись действующей базы запрещена.');
  await verify(folder);
  const stage=join(dirname(destination),'.r-'+randomUUID().slice(0,8));
  await mkdir(dirname(join(stage,suffix)),{recursive:true,mode:0o700});
  const info=await duplicate(folder,join(stage,suffix));
  if(existsSync(destination))throw Error('Папка уже существует');
  await rename(stage,destination);
  console.log('Восстановлено и проверено:',destination,info.summary.counts);
  return info;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const [cmd='create',source,dest]=process.argv.slice(2);
    if(cmd==='create')await snapshot();
    else if(cmd==='restore-new'){
      const folder=await askPath('Укажите папку с manifest.json и kontur.sqlite: ');
      await restore(folder,join(dataDir,'state'));
      console.log('Готово. Запустите сервер обычным способом.');
    }
    else if(cmd==='mirror'){
      const target=await askPath('Папка на другом диске или сетевом ресурсе с ограниченным доступом: ');
      if(inFolder(dataDir,target)||inFolder(root,target)||inFolder(target,dataDir))
        throw Error('Выберите отдельную папку вне программы и её данных');
      if(!existsSync(databasePath(dataDir)))throw Error('Сначала запустите сервер и создайте базу');
      const settings=join(dataDir,'backup-destination.txt');
      const old=existsSync(settings)?await readFile(settings):null;
      await writeFile(settings,target,{flush:true});
      try{await snapshot()}catch(e){
        if(old)await writeFile(settings,old);else await unlink(settings);
        throw e;
      }
      console.log('Вторая копия создана и проверена:',target);
    }
    else if(cmd==='verify'&&source)console.log('Проверка пройдена:',(await verify(resolve(source))).summary.counts);
    else if(cmd==='restore'&&source&&dest)await restore(resolve(source),resolve(dest));
    else if(cmd==='test'){
      const folder=source?resolve(source):(await readJSON(join(dataDir,'backup-status.json'))).local;
      const target=join(dataDir,'restore-tests',randomUUID().slice(0,10),'state');
      await restore(folder,target);
      await saveJSON(join(dataDir,'restore-test.json'),{verifiedAt:new Date().toISOString(),folder,target});
    }
    else if(cmd==='status'){
      const last=await readJSON(join(dataDir,'backup-status.json'));
      if(last.error)console.error('Последняя ошибка:',last.error);
      console.log('Последняя успешная копия:',last.local);
      if(last.local)console.log('Проверено записей:',(await verify(last.local)).summary.counts);
      console.log('Вторая копия:',last.mirror||'не настроена');
      const test=await readJSON(join(dataDir,'restore-test.json')).catch(()=>null);
      console.log('Контрольное восстановление:',test?test.verifiedAt+' · '+test.folder:'ещё не проверялось');
    }else throw Error('Команды: create, status, test [копия], verify <копия>, restore <копия> <новая папка state>');
  }catch(e){console.error('Ошибка:',e.message);process.exitCode=1}
}
