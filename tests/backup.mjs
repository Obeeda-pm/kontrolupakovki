// Запуск из C:\Kontur с комплектным Node. Тест не использует профиль приложения.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,mkdtemp,readFile,readdir,realpath,rm,writeFile} from 'node:fs/promises';
import {join,dirname,basename} from 'node:path';
import {databasePath,beforeUpdate,snapshot,restore,verify} from '../app/local/backup.mjs';

const root=await realpath(import.meta.dirname);
const work=await mkdtemp(join(root,'backup-test-'));
const data=join(work,'source'), mirror=join(work,'mirror'), target=join(work,'target');
const dbFile=databasePath(data);
const migrations=join(root,'../app/migrations');
await mkdir(dirname(dbFile),{recursive:true});
const db=new DatabaseSync(dbFile);
try {
  db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT)');
  const files=(await readdir(migrations)).filter(f=>f.endsWith('.sql')).sort();
  for(const name of files.slice(0,-1)){
    db.exec(await readFile(join(migrations,name),'utf8'));
    db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(name);
  }
  db.exec("INSERT INTO shifts(work_date,operator,created_at) VALUES('2026-12-15','Проверка',CURRENT_TIMESTAMP)");
  const addUser=db.prepare("INSERT INTO users(full_name,name_key,email,role,password_salt,password_hash,created_at,permissions_json) VALUES(?,?,?,'barcode_manager','','',CURRENT_TIMESTAMP,?)");
  addUser.run('Обычный ШК','обычный шк','default@invalid',JSON.stringify(['import','move_supply','delete_supply','assign_department']));
  addUser.run('Особые права','особые права','custom@invalid','["import"]');
  await writeFile(join(data,'backup-destination.txt'),mirror);
  await beforeUpdate(data);
  const name=(await readdir(mirror)).find(n=>n.startsWith('before-update-'));
  const prior=await verify(join(mirror,name));
  assert.equal(prior.summary.counts.shifts,1);
  assert.equal(prior.summary.migrations.length,files.length-1);
  console.log('OK Проверенная копия перед обновлением включает записи из WAL открытой базы.');

  db.exec(await readFile(join(migrations,files.at(-1)),'utf8'));
  assert.equal(db.prepare("SELECT auto_close_at FROM shifts WHERE status='open'").get().auto_close_at,'2026-12-15T20:59:00.000Z');
  const permissions=db.prepare('SELECT permissions_json FROM users WHERE email=?');
  assert.ok(JSON.parse(permissions.get('default@invalid').permissions_json).includes('start_shift'));
  assert.deepEqual(JSON.parse(permissions.get('custom@invalid').permissions_json),['import']);
  console.log('OK Для текущей смены задано закрытие в 23:59 МСК. Особые права ШК сохранены.');
  db.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(files.at(-1));
  await beforeUpdate(data);
  assert.equal((await readdir(mirror)).length,1);
  const folder=await snapshot(data,'auto');
  const secondary=join(mirror,basename(folder));
  const info=await verify(secondary);
  assert.equal(info.sha256,(await verify(folder)).sha256);
  const to=join(target,'state');
  const restored=await restore(secondary,to);
  assert.deepEqual(restored,info);
  const copy=new DatabaseSync(databasePath(target),{readOnly:true});
  try {assert.equal(copy.prepare('SELECT operator FROM shifts').get().operator,'Проверка')} finally {copy.close()}
  await assert.rejects(restore(folder,to),/Перезапись/);
  console.log('OK Восстановление из второй папки и запрет перезаписи текущей базы.');
  await writeFile(join(secondary,'kontur.sqlite'),'искусственное повреждение');
  await assert.rejects(restore(secondary,join(work,'bad')),/контрольная сумма/);
  await verify(folder);
  console.log('OK Повреждённая копия отклонена, основная читается.');
} finally {
  db.close();
  const dir=await realpath(work);
  if(dirname(dir)===root&&/^backup-test-[a-zA-Z0-9]{6}$/.test(basename(dir)))await rm(dir,{recursive:true});
}

