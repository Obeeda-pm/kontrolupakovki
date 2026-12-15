// Set up a copy in a dedicated directory. Only the installer switches active folders.
import {join,resolve} from 'node:path';
import {existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {snapshot,restore,databasePath,dataDir,verify} from './backup.mjs';
import {DatabaseSync} from 'node:sqlite';
const [job,source]=process.argv.slice(2);
if(!/^[a-f0-9]{32}$/.test(job))throw Error('Неверный номер установки');
const stage=join(dataDir,'staging-'+job);
const fresh=join(stage,'KontrolUpakovki');
if(existsSync(stage))throw Error('Папка подготовки уже занята');
let ref,old;
if(existsSync(join(dataDir,'state'))){
  if(source)throw Error('Нельзя заменить рабочую базу другой копией');
  ref=await snapshot(dataDir,'before-update');
}else if(source){
  ref=source==='--legacy'?await snapshot(join(process.env.KONTUR_LEGACY_BASE,'KontrolUpakovki'),'manual'):resolve(source);
}
if(ref){
  old=await verify(ref);
  await restore(ref,join(fresh,'state'));
}
let input='';
for await(const chunk of process.stdin)input+=chunk;
const result=spawnSync(process.execPath,[join(import.meta.dirname,'..','launcher.mjs'),'--prepare'],{
  cwd:join(import.meta.dirname,'..'),env:{...process.env,LOCALAPPDATA:stage,KONTUR_SERVICE:'0',CI:'true',WRANGLER_SEND_METRICS:'false'},
  stdio:['pipe','inherit','inherit'],input,windowsHide:true
});
if(result.error)throw result.error;
if(result.status!==0)throw Error('Не удалось подготовить базу. Действующая база не заменена.');
const db=new DatabaseSync(databasePath(fresh),{readOnly:true});
try{
  if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('Нарушена целостность базы');
  for(const name of ['users','shifts','items','scans','imports','debt_settlements','scanner_stations']){
    const count=old?.summary.counts[name];
    if(count!=null&&db.prepare('SELECT count(*) AS n FROM '+name).get().n<count)throw Error('После обновления уменьшилось количество строк '+name);
  }
}finally{db.close()}
console.log('Проверка базы выполнена.');
