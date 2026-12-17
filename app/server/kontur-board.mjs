// Табло для большого экрана (/board) и его данные (/api/kontur-board). Только чтение, без входа —
// как вкладка «Статистика». Не показывать на табло план в подготовке.
import {rollDay} from './ledger.mjs';
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const OK = "s.status IN ('packed','packed_debt')";
export async function boardData(env) {
  const db = env.DB;
  await rollDay(db);
  const shift = await db.prepare("SELECT id, work_date, status FROM shifts ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, id DESC LIMIT 1").first();
  if (!shift || shift.status==='draft') return {shift:null, departments:[], people:[], recent:[], totals:{plan:0, packed:0, debts:0, review:0}};
  const now = Date.now(), hourAgo = new Date(now - 3600e3).toISOString();
  const departments = (await db.prepare(`SELECT department, SUM(expected) AS plan, SUM(CASE WHEN packed > expected THEN expected ELSE packed END) AS packed,
      COUNT(DISTINCT supply) AS supplies FROM items WHERE shift_id = ? GROUP BY department ORDER BY department`).bind(shift.id).all()).results
    .map(d => ({department:d.department, plan:Number(d.plan || 0), packed:Number(d.packed || 0), supplies:Number(d.supplies || 0)}));
  const people = (await db.prepare(`SELECT s.actor_user_id AS id, u.full_name AS name, u.department AS department, u.role AS role,
      COUNT(*) AS total, SUM(CASE WHEN s.created_at >= ? THEN 1 ELSE 0 END) AS lastHour, MAX(s.created_at) AS lastAt
      FROM scans s LEFT JOIN users u ON u.id = s.actor_user_id WHERE s.shift_id = ? AND ${OK} GROUP BY s.actor_user_id ORDER BY total DESC LIMIT 40`).bind(hourAgo, shift.id).all()).results
    .map(p => ({name:p.name || 'Без имени', department:p.department || '', role:p.role || '', total:Number(p.total || 0), lastHour:Number(p.lastHour || 0), lastAt:p.lastAt}));
  const recent = (await db.prepare(`SELECT s.id, s.barcode, s.status, s.created_at AS at, u.full_name AS name, i.department AS department
      FROM scans s LEFT JOIN users u ON u.id = s.actor_user_id LEFT JOIN items i ON i.id = s.item_id
      WHERE s.shift_id = ? AND s.status IN ('packed','packed_debt','review') ORDER BY s.id DESC LIMIT 10`).bind(shift.id).all()).results
    .map(r => ({id:r.id, last4:String(r.barcode || '').slice(-4), status:r.status, at:r.at, name:r.name || '', department:r.department || ''}));
  const extra = await db.prepare(`SELECT SUM(CASE WHEN status = 'packed_debt' THEN 1 ELSE 0 END) AS debts, SUM(CASE WHEN status = 'review' THEN 1 ELSE 0 END) AS review FROM scans WHERE shift_id = ?`).bind(shift.id).first();
  const plan = departments.reduce((a, d) => a + d.plan, 0), packed = departments.reduce((a, d) => a + d.packed, 0);
  return {shift:{id:shift.id, workDate:shift.work_date, status:shift.status}, now:new Date(now).toISOString(), departments, people, recent,
    totals:{plan, packed, debts:Number(extra?.debts || 0), review:Number(extra?.review || 0)}};
}
export async function boardFetch(request, env) {
  try {
    if (request.method !== 'GET') return json({error:'Ожидается GET'}, 405);
    const data=await boardData(env);
    const alias=name=>String(name||'').trim().split(/\s+/).slice(0,2).map(p=>p.slice(0,1)+'.').join(' ');
    for(const person of data.people)person.name=alias(person.name);
    for(const row of data.recent)row.name=alias(row.name);
    return json(data);
  } catch (error) {
    console.error('kontur board', error);
    return json({error:'Табло временно недоступно'}, 503);
  }
}
export const boardHtml = String.raw`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Табло — Контур</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<style>
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{font-family:system-ui,"Segoe UI",sans-serif;color:#eef3f8;background:#0b1828;overflow:hidden}
body::before{content:"";position:fixed;inset:0;z-index:-2;background:linear-gradient(135deg,#0a1626,#122a44 52%,#191f3b)}
body::after{content:"";position:fixed;inset:-25%;z-index:-1;background:radial-gradient(36% 32% at 20% 20%,rgba(238,124,36,.28),transparent 70%),radial-gradient(42% 40% at 82% 80%,rgba(64,118,214,.3),transparent 70%);animation:drift 40s ease-in-out infinite alternate}
@keyframes drift{50%{transform:translate3d(4%,3%,0) scale(1.06)}100%{transform:translate3d(-3%,5%,0) scale(1.02)}}
.wrap{height:100vh;display:grid;grid-template-rows:auto 1fr auto;gap:2vh;padding:2.6vh 2.6vw}
.glass{background:rgba(255,255,255,.065);border:1px solid rgba(255,255,255,.13);border-radius:2.2vh;backdrop-filter:blur(18px) saturate(1.35);-webkit-backdrop-filter:blur(18px) saturate(1.35);box-shadow:0 14px 40px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.07)}
header{display:flex;align-items:center;gap:1.6vw}
.logo{display:flex;align-items:center;gap:.8vw;font-weight:800;letter-spacing:.14em;font-size:2.2vh}
.logo i{width:4.4vh;height:4.4vh;border-radius:1.1vh;background:#ee7c24;display:grid;place-items:center;font-style:normal;font-size:2.4vh}
header .title{font-size:2.2vh;color:rgba(232,238,245,.62)}
header .sp{flex:1}
.status{font-size:1.8vh;padding:.6vh 1.2vw;border-radius:999px;background:rgba(46,158,100,.2);color:#9fe0bd;font-weight:700}
.status.closed{background:rgba(255,255,255,.08);color:rgba(232,238,245,.7)}
#clock{font-size:4.2vh;font-weight:800;font-variant-numeric:tabular-nums}
#date{font-size:1.8vh;color:rgba(232,238,245,.62);text-align:right}
button.fs{font:inherit;font-size:1.6vh;color:#eef3f8;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:1vh;padding:.8vh 1vw;cursor:pointer}
main{display:grid;grid-template-columns:1.25fr 1fr;gap:2vh 1.6vw;min-height:0}
.left{display:grid;grid-template-rows:auto 1fr;gap:2vh;min-height:0}
.right{display:grid;grid-template-rows:1fr auto;gap:2vh;min-height:0}
.total{display:flex;align-items:center;gap:2.4vw;padding:2.6vh 2.4vw}
.ring{--p:0;width:22vh;height:22vh;border-radius:50%;flex:none;display:grid;place-items:center;background:conic-gradient(#ee7c24 calc(var(--p)*1%),rgba(255,255,255,.08) 0);transition:--p 1s;position:relative}
.ring::after{content:"";position:absolute;inset:1.6vh;border-radius:50%;background:#10233a}
.ring b{position:relative;z-index:1;font-size:5.6vh;font-variant-numeric:tabular-nums}
.total h1{margin:0;font-size:2.4vh;color:rgba(232,238,245,.62);font-weight:600}
.big{font-size:8vh;font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums}
.big small{font-size:3.4vh;color:rgba(232,238,245,.55);font-weight:600}
.chips{display:flex;gap:1vw;margin-top:1.4vh;flex-wrap:wrap}
.chips span{font-size:1.8vh;padding:.6vh 1vw;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12)}
.chips span.warn{background:rgba(238,124,36,.18);border-color:rgba(238,124,36,.4);color:#ffd2ad}
.depts{padding:2.2vh 2vw;display:flex;flex-direction:column;justify-content:space-around;gap:1.4vh;min-height:0}
.d{display:grid;grid-template-columns:13vw 1fr 7vw;align-items:center;gap:1.2vw}
.d .n{font-size:2.6vh;font-weight:700}.d .n small{display:block;font-size:1.5vh;color:rgba(232,238,245,.55);font-weight:500}
.bar{height:2.4vh;border-radius:999px;background:rgba(255,255,255,.08);overflow:hidden;position:relative}
.bar i{position:absolute;inset:0 auto 0 0;width:0;border-radius:999px;background:linear-gradient(90deg,var(--c),color-mix(in srgb,var(--c) 70%,#fff));transition:width 1.2s cubic-bezier(.2,.8,.2,1)}
.bar i::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent);background-size:200% 100%;animation:sh 2.6s linear infinite}
.d.done .bar i::after{display:none}
@keyframes sh{from{background-position:200% 0}to{background-position:-200% 0}}
.d .v{text-align:right;font-size:2.8vh;font-weight:800;font-variant-numeric:tabular-nums}.d .v small{display:block;font-size:1.5vh;color:rgba(232,238,245,.55);font-weight:500}
h2{margin:0 0 1.4vh;font-size:2.2vh;color:rgba(232,238,245,.7);font-weight:700;letter-spacing:.04em}
.box{padding:2.2vh 1.8vw;min-height:0;overflow:hidden}
.people{display:flex;flex-direction:column;gap:1.1vh}
.p{display:grid;grid-template-columns:auto 1fr auto auto;align-items:center;gap:1vw;padding:1.1vh 1vw;border-radius:1.4vh;background:rgba(255,255,255,.04);animation:in .5s cubic-bezier(.2,.8,.2,1) both}
.av{position:relative;width:4.6vh;height:4.6vh;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:1.9vh;color:#fff;flex:none;box-shadow:0 0 0 .3vh rgba(255,255,255,.12)}.l .av.big{display:grid;width:7vh;height:7vh;font-size:2.6vh;line-height:1;color:#fff;margin:.8vh auto 0}
.p .dot{position:absolute;right:-.2vh;bottom:-.2vh;width:1.5vh;height:1.5vh;border-radius:50%;background:#2e9e64;border:.3vh solid #13283f;box-shadow:0 0 0 0 rgba(46,158,100,.6);animation:pulse 2s infinite}
.p.idle .dot{background:#e5a019;animation:none}
@keyframes pulse{70%{box-shadow:0 0 0 1vh rgba(46,158,100,0)}100%{box-shadow:0 0 0 0 rgba(46,158,100,0)}}
.p b{font-size:2.4vh}.p small{display:block;font-size:1.5vh;color:rgba(232,238,245,.55)}
.p .t{font-size:2.6vh;font-weight:800;font-variant-numeric:tabular-nums;text-align:right}.p .t small{text-align:right}
.p .h{font-size:1.7vh;color:#ffd2ad;background:rgba(238,124,36,.16);border-radius:999px;padding:.4vh .8vw;white-space:nowrap}
.empty{color:rgba(232,238,245,.5);font-size:2vh;padding:2vh 0}
.lead{display:grid;grid-template-columns:repeat(3,1fr);gap:1vw}
.l{text-align:center;padding:1.6vh .6vw;border-radius:1.6vh;background:rgba(255,255,255,.05);animation:in .6s both}
.l .m{font-size:4.4vh;line-height:1}.l b{display:block;font-size:2.2vh;margin-top:.8vh;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.l span{display:block;font-size:3.2vh;font-weight:800;color:#ffd2ad}
.l:nth-child(1){background:linear-gradient(180deg,rgba(255,200,80,.18),rgba(255,255,255,.04));border:1px solid rgba(255,200,80,.35)}
footer{display:flex;gap:1vw;align-items:center;overflow:hidden;padding:1.4vh 1.4vw;min-height:7vh}
footer .lbl{font-size:1.7vh;color:rgba(232,238,245,.55);white-space:nowrap}
.feed{display:flex;gap:1vw;overflow:hidden}
.f{display:flex;align-items:center;gap:.6vw;padding:.8vh 1vw;border-radius:1.2vh;background:rgba(255,255,255,.05);white-space:nowrap;font-size:1.8vh;animation:slide .5s cubic-bezier(.2,.8,.2,1) both}
.f b{font-size:2.4vh;font-variant-numeric:tabular-nums;background:rgba(238,124,36,.16);border:1px solid rgba(238,124,36,.45);border-radius:.8vh;padding:.1vh .6vw}
.f.review b{background:rgba(229,160,25,.16);border-color:rgba(229,160,25,.5)}
.f i{font-style:normal}.f.ok i{color:#7fe0aa}.f.review i{color:#ffc46b}
@keyframes in{from{opacity:0;transform:translateY(1.2vh)}to{opacity:1;transform:none}}
@keyframes slide{from{opacity:0;transform:translateX(-2vw)}to{opacity:1;transform:none}}
.pop{animation:pop .7s cubic-bezier(.2,.8,.2,1)}@keyframes pop{35%{transform:scale(1.08);text-shadow:0 0 3vh rgba(238,124,36,.7)}}
#err{position:fixed;left:50%;bottom:2vh;transform:translateX(-50%);background:rgba(194,69,59,.9);padding:1vh 2vw;border-radius:1vh;font-size:1.8vh;display:none}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head><body>
<div class="wrap">
 <header><div class="logo"><i>▥</i>КОНТУР</div><div class="title">Табло упаковки</div><span id="status" class="status">…</span><div class="sp"></div><button class="fs" id="fs" type="button">⛶ Во весь экран</button><div><div id="clock">--:--</div><div id="date"></div></div></header>
 <main>
  <div class="left">
   <section class="glass total"><div class="ring" id="ring"><b id="pct">0%</b></div><div><h1>Упаковано за смену</h1><div class="big"><span id="packed">0</span> <small>из <span id="plan">0</span></small></div><div class="chips" id="chips"></div></div></section>
   <section class="glass depts" id="depts"></section>
  </div>
  <div class="right">
   <section class="glass box"><h2>СЕЙЧАС РАБОТАЮТ</h2><div class="people" id="people"></div></section>
   <section class="glass box"><h2>ЛИДЕРЫ СМЕНЫ</h2><div class="lead" id="lead"></div></section>
  </div>
 </main>
 <footer class="glass"><span class="lbl">Последние сканы</span><div class="feed" id="feed"></div></footer>
</div>
<div id="err">Нет связи с сервером — показаны последние данные</div>
<script>
const COLORS={'ДТФ печать':'#e56f8b','Интерьерная печать':'#37a2bf','Латексная печать':'#88ad39','Сублимационная печать':'#2ec4b6','Сувенирная печать':'#a77bf3','УФ печать':'#db9e37','Широкоформатная печать':'#ee7c24','Полиграфия':'#4f8df5','Акрил':'#a77bf3','Ткань':'#2ec4b6','Баннеры':'#ee7c24','Стенды':'#4fbf6f','Без отдела':'#9aa4ae'};
const AVA=['#ee7c24','#4f8df5','#2ec4b6','#a77bf3','#4fbf6f','#e86a8a','#f2a93b','#5aa9e6','#c77dff','#3fbf9f'];function ini(n){const p=String(n||'').trim().split(/\s+/).filter(Boolean);return ((p[0]||'?')[0]+(p[1]?p[1][0]:'')).toUpperCase()}function avc(n){let h=0;const s=String(n||'');for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return AVA[h%AVA.length]}
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const num=n=>Number(n||0).toLocaleString('ru-RU'),TZ='Europe/Moscow';
const hm=iso=>{try{return new Date(iso).toLocaleTimeString('ru-RU',{timeZone:TZ,hour:'2-digit',minute:'2-digit'})}catch(e){return''}};
function ago(iso){const m=Math.max(0,Math.round((Date.now()-new Date(iso))/60000));return m<1?'только что':m<60?m+' мин назад':Math.floor(m/60)+' ч '+(m%60)+' мин назад'}
function tick(){const d=new Date();$('clock').textContent=d.toLocaleTimeString('ru-RU',{timeZone:TZ,hour:'2-digit',minute:'2-digit'});$('date').textContent=d.toLocaleDateString('ru-RU',{timeZone:TZ,weekday:'long',day:'numeric',month:'long'})}
tick();setInterval(tick,5000);
function setNum(el,v){const t=num(v);if(el.textContent!==t){el.textContent=t;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop')}}
let seen=new Set(),first=true;
function render(d){
 const t=d.totals,pct=t.plan?Math.round(t.packed/t.plan*100):0;
 $('status').textContent=!d.shift?'Смены нет':d.shift.status==='open'?'Смена в работе':'Смена завершена';$('status').className='status'+(d.shift&&d.shift.status==='open'?'':' closed');
 setNum($('packed'),t.packed);setNum($('plan'),t.plan);$('pct').textContent=pct+'%';$('ring').style.setProperty('--p',pct);
 $('chips').innerHTML='<span>Осталось: '+num(Math.max(0,t.plan-t.packed))+'</span><span>Долгов закрыто: '+num(t.debts)+'</span>'+(t.review?'<span class="warn">На проверке: '+num(t.review)+'</span>':'');
 const dep=$('depts');if(!d.departments.length){dep.innerHTML='<div class="empty">Листы подбора на эту смену ещё не загружены.</div>'}else{
  dep.innerHTML=d.departments.map(x=>{const p=x.plan?Math.min(100,Math.round(x.packed/x.plan*100)):0,c=COLORS[x.department]||'#9aa4ae';return '<div class="d'+(p>=100?' done':'')+'" style="--c:'+c+'"><div class="n">'+esc(x.department)+'<small>'+num(x.supplies)+' пост.</small></div><div class="bar"><i data-w="'+p+'"></i></div><div class="v">'+p+'%<small>'+num(x.packed)+' / '+num(x.plan)+'</small></div></div>'}).join('');
  requestAnimationFrame(()=>dep.querySelectorAll('.bar i').forEach(i=>i.style.width=i.dataset.w+'%'))}
 const staff=d.people.filter(p=>p.role!=='manager'&&p.role!=='barcode_manager');
 const active=staff.filter(p=>p.lastAt&&Date.now()-new Date(p.lastAt)<15*60000).sort((a,b)=>b.lastHour-a.lastHour);
 $('people').innerHTML=active.length?active.slice(0,8).map(p=>'<div class="p'+(Date.now()-new Date(p.lastAt)>5*60000?' idle':'')+'"><span class="av" style="background:'+avc(p.name)+'">'+ini(p.name)+'<i class="dot"></i></span><div><b>'+esc(p.name)+'</b><small>'+esc(p.department)+' · '+ago(p.lastAt)+'</small></div><span class="h">'+num(p.lastHour)+' / час</span><div class="t">'+num(p.total)+'<small>за смену</small></div></div>').join(''):'<div class="empty">Сейчас никто не сканирует.</div>';
 const top=staff.slice(0,3),m=['🥇','🥈','🥉'];
 $('lead').innerHTML=top.length?top.map((p,i)=>'<div class="l"><div class="m">'+m[i]+'</div><span class="av big" style="background:'+avc(p.name)+'">'+ini(p.name)+'</span><b>'+esc(p.name)+'</b><span>'+num(p.total)+'</span></div>').join(''):'<div class="empty">Пока нет зачтённых сканов.</div>';
 const feed=$('feed');feed.innerHTML=d.recent.map(r=>'<div class="f '+(r.status==='review'?'review':'ok')+'"><i>'+(r.status==='review'?'!':'✓')+'</i><b>'+esc(r.last4)+'</b>'+esc(r.name)+' · '+hm(r.at)+'</div>').join('')||'<span class="lbl">Сканов пока нет</span>';
 first=false;
}
async function load(){try{const r=await fetch('/api/kontur-board',{cache:'no-store'});if(!r.ok)throw 0;render(await r.json());$('err').style.display='none'}catch(e){$('err').style.display='block'}}
load();setInterval(load,10000);
$('fs').onclick=()=>{document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(()=>{})};
document.addEventListener('fullscreenchange',()=>{$('fs').style.display=document.fullscreenElement?'none':''});
</script></body></html>`;
