// ARCHIVE_PREVIEW_START
const archivePreviewService = await import('./server/network-preview.mjs').then(module => module.startArchivePreview()).catch(error => { console.error('[Archive preview]', error.message); return null; });
// ARCHIVE_PREVIEW_END
import { spawn } from "node:child_process";
import { createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { beforeUpdate, schedule, databasePath } from "./local/backup.mjs";
import { scheduleShiftClock } from "./local/shift-clock.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const wrangler = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const config = join(root, "wrangler.json");
const base = process.env.LOCALAPPDATA || join(root, "data");
const data = join(base, "KontrolUpakovki");
const state = join(data, "state");
const setup=process.argv.includes('--prepare');
if(process.env.KONTUR_SERVICE==='1'&&!setup&&!existsSync(databasePath(data)))
  throw Error('Нет подготовленной базы службы. Запустите установщик или восстановите резервную копию.');
const port = Number(process.env.PACKING_PORT || 8787);
const host = process.env.PACKING_HOST || "0.0.0.0";

if (!existsSync(wrangler) || !existsSync(join(root, "server", "index.js"))) {
  throw new Error("Неполная установка: отсутствует сервер программы. Установите программу заново.");
}
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Неверный порт PACKING_PORT");
mkdirSync(state, { recursive: true });

function run(args, { capture = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args, "--config", config, "--persist-to", state], {
      cwd: root,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "true" },
      stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
      windowsHide: false,
    });
    let output = "";
    if (capture) child.stdout.on("data", chunk => { output += chunk; });
    child.on("error", reject);
    child.on("exit", code => code === 0 ? resolve(output) : reject(new Error(`Не удалось запустить локальную базу (код ${code})`)));
  });
}

const sqlValue = value => `'${value.replaceAll("'", "''")}'`;
const extractResults = output => {
  const start = output.indexOf("[\n  {");
  if (start < 0) throw new Error("Не удалось прочитать ответ локальной базы");
  return JSON.parse(output.slice(start))[0]?.results || [];
};
const query = sql => run(["d1", "execute", "packing-local", "--local", "--command", sql, "--json"], { capture: true }).then(extractResults);

console.log("Контроль упаковки · локальный сервер");
console.log(`Данные и резервные копии: ${data}`);

// Wrangler records applied migrations, so a failed update can be resumed safely.
await beforeUpdate(data);
await run(["d1", "migrations", "apply", "packing-local", "--local"]);
const existing = await query("SELECT COUNT(*) AS count FROM users");
if (!Number(existing[0]?.count)) {
  if(process.env.KONTUR_SERVICE==='1'&&!setup)throw Error('Для запуска службы нужен руководитель');
  const input = setup?null:createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("Первый запуск: создайте учётную запись руководителя.");
    let fields={};
    if(setup){
      let raw='';for await(const chunk of process.stdin)raw+=chunk;
      fields=JSON.parse(Buffer.from(raw.trim(),'base64').toString('utf8'));
    }
    const fullName = (setup?String(fields.name||''):await input.question("Фамилия Имя: ")).trim().replace(/\s+/g, " ");
    const password = setup?String(fields.password||''):await input.question("Пароль (не менее 10 символов): ");
    if (!/^\S+\s+\S+(?:\s+\S+)*$/u.test(fullName) || fullName.length > 100 || password.length < 10 || password.length > 128) {
      throw new Error("Введите фамилию и имя, а также пароль от 10 до 128 символов. Запустите программу повторно.");
    }
    const salt = randomBytes(16).toString("hex");
    const hash = pbkdf2Sync(password, Buffer.from(salt, "hex"), 100_000, 32, "sha256").toString("hex");
    const key = fullName.toLocaleLowerCase("ru-RU");
    const localEmail = `local-${createHash("sha256").update(key).digest("hex").slice(0, 16)}@internal.invalid`;
    await query(`INSERT INTO users (full_name, name_key, email, role, department, password_salt, password_hash, active, created_at) VALUES (${sqlValue(fullName)}, ${sqlValue(key)}, ${sqlValue(localEmail)}, 'manager', '', '${salt}', '${hash}', 1, '${new Date().toISOString()}')`);
    console.log("Учётная запись руководителя создана.");
  } finally { input?.close(); }
}
if(setup){
  const result=await query("SELECT COUNT(*) AS count FROM users WHERE role='manager' AND active=1");
  if(!Number(result[0]?.count))throw Error('В базе нет активного руководителя.');
  console.log('Готово к запуску.');
  process.exit(0);
}

const stopBackups = schedule(data);
console.log(`Откройте на этом ПК: http://localhost:${port}`);
console.log("В модуле сборщиц укажите имя или локальный IP главного ПК.");
console.log("Оставьте это окно открытым во время работы. Ctrl+C завершит сервер.");
const server = spawn(process.execPath, [wrangler, "dev", "--config", config, "--local", "--persist-to", state, "--ip", host, "--port", String(port), "--inspector-port", "0"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
});
const stopShiftClock=scheduleShiftClock(host,port);
server.on("error", error => { stopShiftClock(); stopBackups(); console.error(error); process.exitCode = 1; });
server.on("exit", code => { stopShiftClock(); stopBackups(); process.exitCode = code || 0; });
process.on("SIGINT", () => server.kill("SIGINT"));
process.on("SIGTERM", () => server.kill("SIGTERM"));

// ARCHIVE_PREVIEW_CLEANUP
if (typeof server !== 'undefined') server.on('exit', () => archivePreviewService?.close());
process.on('SIGINT', () => archivePreviewService?.close());
process.on('SIGTERM', () => archivePreviewService?.close());

// SCANNER_BROWSER_START_V56
if (typeof server !== 'undefined' && !existsSync(join(root,'server-only.flag'))) {
  import('./server/auto-start-scanners.mjs').then(module => module.startScannerModule(root, server, port)).catch(error => console.error('[Scanners]', error.message));
}
// SCANNER_BROWSER_END_V56
