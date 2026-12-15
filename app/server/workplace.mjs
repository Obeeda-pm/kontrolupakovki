// The only executable offered on the LAN is the per-user workstation module.
export function workplaceHtml(version,label=version) {
  return `<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Подключение рабочего места · Контур</title>
<style>
*{box-sizing:border-box}body{margin:0;color:#eaf1fa;background:radial-gradient(ellipse at 2% 20%,#193455,transparent 58%),#0d1a2e;font:16px/1.5 "Segoe UI",sans-serif;min-height:100vh}
main{width:min(720px,94%);margin:auto;padding:5vh 0 42px}header,.row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
header{justify-content:space-between;margin-bottom:32px}a{color:#bedbff;text-underline-offset:4px}header a{text-decoration:none}header strong{letter-spacing:2px}
section{padding:clamp(20px,5vw,40px);background:#192d46;border:1px solid #364b65;border-radius:22px}
small,.muted{color:#b4c6de}h1{font-size:clamp(26px,5vw,37px);line-height:1.16;margin:9px 0 16px}p{margin:9px 0 18px}
.address{font:600 16px Consolas,monospace;color:#f8fbff;overflow-wrap:anywhere}
.row{margin:22px 0 12px}.btn{display:inline-block;background:#ff913e;border:0;border-radius:11px;color:#162338;font-weight:700;text-decoration:none;padding:14px 21px}
.btn:hover{background:#ffaf69}.btn.alt{background:#334b67;color:white}button{background:none;color:#bfdbff;font:inherit;border:0;cursor:pointer;text-decoration:underline;text-underline-offset:4px}
ol{padding-left:22px;margin-top:24px}li{padding-left:6px;margin:9px 0}li::marker{font-weight:bold;color:#ffa269}
footer{padding:20px 2px;color:#b4c6de}code{overflow-wrap:anywhere;font-size:12px}
[hidden]{display:none!important}
</style></head>
<body><main><header><strong>▥ &nbsp;КОНТУР</strong><a href="/">← На главную</a></header>
<section><small>РАБОЧЕЕ МЕСТО &nbsp; / &nbsp; WINDOWS &nbsp; · &nbsp; ВЕРСИЯ ${label}</small>
<h1 id="title">Подключение сканеров</h1>
<p id="status" role="status" class="muted">Проверяем, запущен ли модуль на этом компьютере…</p>
<div>Сервер упаковки</div><div class="address" id="addr"></div>
<div class="row"><a class="btn" id="open" href="http://127.0.0.1:8790/" hidden>Начать сборку →</a>
<a class="btn" id="get" download href="/downloads/Kontur-Workplace-${version}.exe">Скачать для Windows</a>
<button id="check">Проверить ещё раз</button></div>
<small id="meta">Модуль сканеров и экран сборки в одном файле. Интернет не нужен.</small>
<div id="steps"><ol><li>Сохраните файл и откройте его на этом компьютере. Если модуль уже работал, завершите его через значок в трее.</li>
<li>Сверьте имя главного ПК и нажмите «Установить». Порт 8787 подставится автоматически. На рабочем столе появится ярлык «Контур — сборка».</li>
<li>При первом запуске попросите руководителя <a href="/?manager=1&amp;scanners=1">подключить этот ПК</a>. Если браузер запретил подключение, введите ключ рабочего места вручную.</li>
<li>Откройте сборку и считайте личный QR своим сканером.</li></ol></div>
<details id="hash" hidden><summary>Контрольная сумма SHA-256</summary><code id="digest"></code></details>
</section>
<footer>Если модуль запущен, а браузер его не видит, откройте ярлык «Контур — сборка» на рабочем столе.</footer>
</main><script>
const id=s=>document.getElementById(s),local='http://127.0.0.1:8790/',version=${version};
id('addr').textContent=location.origin;
if(/^[a-z0-9_.-]+$/i.test(location.hostname)){
  id('get').download='Kontur-Workplace-'+version+'--'+location.protocol.slice(0,-1)+'--'+location.hostname+'--'+(location.port||(location.protocol==='https:'?'443':'80'))+'.exe';
}
fetch('/downloads/workplace.json',{cache:'no-store'}).then(r=>r.json()).then(v=>{
  if(v.version===version){id('digest').textContent=v.sha256;id('hash').hidden=false;
    id('meta').textContent='EXE · '+Math.ceil(v.bytes/1024)+' КБ · Все компоненты модуля включены. Интернет не нужен.';}
}).catch(()=>{});
async function check(){
  let v;
  try {const response=await fetch(local+'health',{signal:AbortSignal.timeout(1600),cache:'no-store'});v=await response.json()}catch{}
  const known=v?.app==='packing-scanners',old=known&&Number(v.version||0)<version;
  const other=known&&v.other,ready=known&&v.ready&&!other&&!old;
  id('title').textContent=ready?'Рабочее место готово':old?'Обновите модуль сканеров':other?'Проверьте адрес сервера':known?'Осталось подключить ПК':'Установите модуль сканеров';
  id('status').textContent=ready?'Откройте сборку и считайте личный QR.':old?'Завершите модуль через значок в трее и установите новую версию. Настройки сохранятся.':other?'Модуль подключён к другому адресу. Завершите его и заново установите с этой страницы.':known?'Модуль запущен. Для регистрации нужен руководитель.':'Модуль не запущен или браузер ограничил проверку. Для первой установки скачайте файл с этого сервера.';
  id('get').textContent=old?'Скачать обновление':ready?'Скачать повторно':'Скачать для Windows';
  id('get').classList.toggle('alt',!!ready);id('open').hidden=!ready;id('steps').hidden=!!ready;
  if(ready&&new URLSearchParams(location.search).has('work'))location.replace(local);
}
id('check').onclick=check;check();
</script></body></html>`;
}
