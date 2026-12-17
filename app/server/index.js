import {folderImport} from './folder-import.mjs';
import {dayInMoscow,rollDay} from './ledger.mjs';
import {bonusFetch} from './bonus.mjs';
import {peopleFetch} from './kontur-stats.mjs';
import {chatFetch} from './kontur-chat.mjs';
import {boardFetch,boardHtml} from './kontur-board.mjs';
// Номер версии на сайте: увеличивать при каждом изменении программы.
import {workplaceHtml} from './workplace.mjs';
const KONTUR_VERSION=11113;
const KONTUR_RELEASE='0.1.3';
const KONTUR_LABEL=KONTUR_RELEASE+':'+KONTUR_VERSION;
import { welcomeHtml } from './welcome.mjs';
import packing from './packing-original.js';
import { scannerFetch,publicPackingRead } from './employee-scanners.mjs';
const themeHtml=response=>{const headers=new Headers(response.headers);headers.set('Cache-Control','no-store, max-age=0');response=new Response(response.body,{status:response.status,headers});return new HTMLRewriter().on('head',{element(el){el.append('<script>try{if(localStorage.getItem("kontur-theme")!=="light")document.documentElement.classList.add("kg")}catch(e){document.documentElement.classList.add("kg")}</script><link rel="stylesheet" href="/center-ui74.css?v='+KONTUR_VERSION+'"><link rel="stylesheet" href="/kontur-glass.css?v='+KONTUR_VERSION+'"><script type="module" src="/kontur-bonus.js?v='+KONTUR_LABEL+'"></script>',{html:true});}}).transform(response);};
export default {
  async fetch(request, env, ctx) {
    const url=new URL(request.url),path=url.pathname;
    if(request.method==='GET' && (path==='/install'||(path==='/'&&url.searchParams.has('work')))){
      return new Response(workplaceHtml(KONTUR_VERSION,KONTUR_LABEL),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"frame-ancestors 'none'; base-uri 'none'",'X-Content-Type-Options':'nosniff'}});
    }
    if(path.startsWith('/api/folder-import/'))return folderImport(request,env,ctx,packing);
    if(path==='/api/bonus-rate'||path==='/api/kontur-people'){
      const auth=await packing.fetch(new Request(new URL('/api/auth',request.url),{headers:request.headers}),env,ctx);
      if((await auth.json()).account?.role!=='manager')return Response.json({error:'Только для руководителя'},{status:403});
      return path==='/api/bonus-rate'?bonusFetch(request,env,ctx,packing):peopleFetch(request,env);
    }
    if(path==='/api/kontur-chat')return chatFetch(request,env,ctx,packing);
    if(path==='/api/kontur-board')return boardFetch(request,env);
    if(path==='/board' && request.method==='GET')return new Response(boardHtml,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
    if(path==='/api/backup')return Response.json({error:'Выгрузка данных для переноса отключена.'},{status:410,headers:{'Cache-Control':'no-store'}});
    if(path==='/api/program-version')return Response.json({version:KONTUR_VERSION,displayVersion:KONTUR_LABEL},{headers:{'Cache-Control':'no-store'}});
    if(path==='/api/packing-revision'&&request.method==='GET'){
      await rollDay(env.DB);
      const {revision,active,draft}=await env.DB.prepare("SELECT revision,(SELECT id FROM shifts WHERE status='open' LIMIT 1) AS active,EXISTS(SELECT 1 FROM shifts WHERE status='draft') AS draft FROM packing_revision WHERE id=1").first();
      return Response.json({revision:dayInMoscow()+'-'+revision,active,preparing:!!draft},{headers:{'Cache-Control':'no-store'}});
    }
    if(path==='/packing-workspace' && request.method==='GET') {
      const source=new URL('/',request.url);source.searchParams.set('station','1');
      const response=await packing.fetch(new Request(source,{headers:request.headers}),env,ctx);
      const headers=new Headers(response.headers);headers.delete('x-frame-options');headers.set('Cache-Control','no-store, max-age=0');
      headers.set('Content-Security-Policy',"frame-ancestors 'self' http://127.0.0.1:8790 http://localhost:8790");
      return themeHtml(new Response(response.body,{status:response.status,headers}));
    }
    if(path==='/' && request.method==='GET' && !url.searchParams.has('manager') && !url.searchParams.has('station') && !url.searchParams.has('work'))return new Response(welcomeHtml.replace('</span></a></section><section class="card secondary">','</span></a><a href="/install" style="color:inherit;text-align:center;display:block;margin-top:12px;text-underline-offset:4px">Установить модуль сканеров</a></section><section class="card secondary">').replace('версия 74','версия '+KONTUR_LABEL).replace('<a href="/?manager=1">Личный аккаунт</a>','<a href="/?manager=1">Личный аккаунт</a><a href="/board">Табло</a>').replace('</head>','<script>try{if(localStorage.getItem("kontur-theme")!=="light")document.documentElement.classList.add("kg")}catch(e){document.documentElement.classList.add("kg")}</script><link rel="stylesheet" href="/kontur-welcome.css?v='+KONTUR_VERSION+'"></head>'),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}});
    if(path==='/scanner-setup' || path.startsWith('/api/scanners/'))return scannerFetch(request,env,ctx,packing);
    if(path==='/api/auth' && request.method==='GET' && url.searchParams.get('station')==='1')return Response.json({account:{id:0,fullName:'Рабочее место',role:'station',department:''}},{headers:{'Cache-Control':'no-store'}});
    if(path==='/api/packing' && request.method==='GET') {
      const auth=await packing.fetch(new Request(new URL('/api/auth',request.url),{headers:request.headers}),env,ctx);
      let account;try{account=(await auth.json()).account;}catch{}
      if(account && ['manager','barcode_manager'].includes(account.role)){
        if(url.searchParams.get('section')==='statistics'&&account.role!=='manager')
          return Response.json({error:'Персональные отчёты доступны руководителю'},{status:403});
        return packing.fetch(request,env,ctx);
      }
      return publicPackingRead(request,env,ctx,packing);
    }
    if(path==='/' && request.method==='GET' && !url.searchParams.has('manager')) {
      const response=await packing.fetch(request,env,ctx);
      const headers=new Headers(response.headers);headers.delete('x-frame-options');headers.set('Cache-Control','no-store');
      headers.set('Content-Security-Policy',"frame-ancestors 'self' http://127.0.0.1:8790 http://localhost:8790");
      const visible=themeHtml(new Response(response.body,{status:response.status,headers}));
      return visible;
    }
    if(path==='/api/auth' && request.method==='POST') {
      let data;try {data=await request.clone().json();}catch{}
      if(data?.action==='login') {
        const key=String(data.fullName||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru-RU');
        const user=await env.DB.prepare('SELECT role,active FROM users WHERE name_key=?').bind(key).first();
        if(!user || !['manager','barcode_manager'].includes(user.role) || !user.active)return Response.json({error:'Вход по имени и паролю доступен руководителю и менеджерам ШК. Сборщикам: главная → Начать сборку → личный QR.'},{status:403,headers:{'Cache-Control':'no-store'}});
      }
    }
    if(path==='/' && request.method==='GET' && url.searchParams.has('manager')) {
      const response=themeHtml(await packing.fetch(request,env,ctx));
      return new HTMLRewriter().on('head',{element(el){el.append(`<style>#packing-home{position:fixed;bottom:12px;right:16px;z-index:9999;background:#fff;border:1px solid #dce3d9;border-radius:9px;padding:7px 13px;color:#34785c;font:14px system-ui;text-decoration:none;box-shadow:0 2px 10px #0001}</style><script>addEventListener('DOMContentLoaded',()=>{const a=document.createElement('a');a.id='packing-home';a.href='/';a.textContent='← На главную';document.body.append(a);});</script>`,{html:true});}}).transform(response);
    }
    return packing.fetch(request,env,ctx);
  }
};
