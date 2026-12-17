// Browser selections are File objects. A typed Windows path requires the
// per-user scanner bridge, which exchanges a single-use ticket with the server.
import {departments, selectedSheets} from './workshops-11113.js';
const formats='.xlsx,.xls,.csv,.tsv,.pdf';
const noFiles='Листов не найдено. Проверьте названия папок цехов и формат файлов.';
const bridge='http://127.0.0.1:8790';
const offline='Браузер не видит модуль сканеров на этом ПК. Нажмите «Выбрать папку» и вставьте путь в адресную строку окна Windows.';

export function folderPath(value){
  const path=value.trim().replace(/^"|"$/g,'');
  if(!/^file:\/\//i.test(path))return path;
  const url=new URL(path);
  const name=decodeURIComponent(url.pathname).replace(/^\/([A-Za-z]:)/,'$1').replaceAll('/','\\');
  return url.hostname?'\\\\'+url.hostname+name:name;
}

export async function uploadSheets(files, {shiftId,imports,readTable,readPdf,save,progress,first}) {
  const names=new Set(imports.map(x=>x.filename.toLowerCase()));
  const errors=[],counts=new Map();
  let added=0,skipped=0;
  for(const [index,file] of files.entries()){
    const {name,filename,department}=file;
    progress('Загрузка '+(index+1)+' из '+files.length+' · '+filename);
    if(names.has(filename.toLowerCase())){skipped++;continue}
    try {
      if(file.size>12*1024*1024)throw Error('Файл больше 12 МБ');
      let buffer=await file.arrayBuffer();
      if(/\.(csv|tsv)$/i.test(name)){
        const bytes=new Uint8Array(buffer);
        if(!(bytes[0]===239&&bytes[1]===187&&bytes[2]===191))try{
          new TextDecoder('utf-8',{fatal:true}).decode(bytes);
          const utf8=new Uint8Array(bytes.length+3);
          utf8.set([239,187,191]);utf8.set(bytes,3);buffer=utf8.buffer;
        }catch{}
      }
      const items=/\.pdf$/i.test(name)?await readPdf(buffer,name):readTable(buffer,name);
      const result=await save({action:'import',shiftId,filename,department,items});
      if(!added)first(result);
      added+=items.length;
      names.add(filename.toLowerCase());
      if(department)counts.set(department,(counts.get(department)||0)+1);
    }catch(error){errors.push(filename+' — '+(error.message||'Ошибка чтения'))}
  }
  const summary='Добавлено строк: '+added+'. Пропущено загруженных файлов: '+skipped+'. Ошибок: '+errors.length+'.';
  progress(summary);
  return {summary,errors,counts};
}

async function post(url,data,signal){
  const response=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(response.ok && url.endsWith('/folder-file'))return response.arrayBuffer();
  const result=await response.json().catch(()=>null);
  if(!result || !response.ok)throw Error(result?.error||'Не удалось открыть папку. Проверьте доступ и адрес сервера.');
  return result;
}

async function fromPath(path,recursive,signal){
  let health;
  const timeout=new AbortController();
  const timer=setTimeout(()=>timeout.abort(),3500);
  const abort=()=>timeout.abort();
  signal.addEventListener('abort',abort);
  try{
    const response=await fetch(bridge+'/health',{signal:timeout.signal,cache:'no-store'});
    health=await response.json();
  }catch{throw Error(offline)}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
  if(health?.app!=='packing-scanners')throw Error(offline);
  if(health.other)throw Error('Модуль запущен с другим адресом сервера. Нажмите «Выбрать папку» или откройте кабинет по адресу из модуля.');
  const {ticket}=await post('/api/folder-import/grant',{path,recursive},signal);
  const {files,lease}=await post(bridge+'/api/folder-list',{ticket},signal);
  if(recursive&&files.some(f=>!f.relativePath))
    throw Error('Для разбора подпапок по пути обновите модуль сканеров или нажмите «Выбрать папку».');
  return files.map(f=>({name:f.name,size:f.size,webkitRelativePath:f.relativePath,
    arrayBuffer:()=>post(bridge+'/api/folder-file',{lease,index:f.id},signal)}));
}

export function folderImportControl(React){
  const h=React.createElement;
  return function FolderImport({onFiles,disabled}){
    const [path,setPath]=React.useState(''),[manual,setManual]=React.useState('');
    const [counts,setCounts]=React.useState([]);
    const [loading,setLoading]=React.useState(false),[error,setError]=React.useState('');
    const folder=React.useRef(null),files=React.useRef(null),request=React.useRef(null);
    React.useEffect(()=>{
      try{
        setPath(localStorage.getItem('packing-import-folder')||'');
      }catch{}
      return ()=>request.current?.abort();
    },[]);
    async function load(selection){
      if(disabled||request.current)return;
      const controller=request.current=new AbortController();
      setLoading(true);setError('');setCounts([]);
      try{
        try{
          if(!selection)localStorage.setItem('packing-import-folder',path.trim());
        }catch{}
        const source=selection||await fromPath(folderPath(path),true,controller.signal);
        const list=selectedSheets(source,true,manual);
        if(!list.length)throw Error(noFiles);
        if(list.length>500)throw Error('Выберите не более 500 листов за один раз.');
        if(!controller.signal.aborted){
          const result=await onFiles(list);
          if(result&&!controller.signal.aborted)setCounts([...result.counts]);
        }
      }catch(e){
        if(!controller.signal.aborted)setError(!selection && e instanceof TypeError?offline:e.message||'Не удалось загрузить папку.');
      }finally{
        request.current=null;
        if(!controller.signal.aborted)setLoading(false);
      }
    }
    function select(event){
      const input=event.currentTarget;
      if(!input.files.length)return;
      const list=Array.from(input.files);
      input.value='';
      load(list);
    }
    const busy=disabled||loading;
    const fileInput={type:'file',multiple:true,hidden:true,disabled:busy,onChange:select};
    return h('div',{className:'folder72'},
      h('input',{...fileInput,ref:folder,webkitdirectory:'',directory:'','aria-label':'Папка с листами'}),
      h('input',{...fileInput,ref:files,accept:formats,'aria-label':'Файлы с листами'}),
      h('p',{className:'workshop-hint'},'Выберите общую папку «ШК». Листы из подпапок распределятся по цехам автоматически.'),
      h('div',{className:'folder-actions'},
        h('button',{type:'button',className:'folder72-load',disabled:busy,onClick:()=>{
          if('webkitdirectory' in folder.current)folder.current.click();
          else setError('Браузер не поддерживает выбор папки. Нажмите «Выбрать файлы» или откройте кабинет в Edge или Chrome.');
        }},'Выбрать папку'),
        h('button',{type:'button',className:'folder72-load folder-alt',disabled:busy,onClick:()=>files.current.click()},'Выбрать файлы')),
      h('div',{className:'folder-path'},
        h('label',{},'Путь к папке через модуль сканеров',h('input',{type:'text',value:path,disabled:busy,autoComplete:'off',
          onKeyDown:e=>{if(e.key==='Enter'&&path.trim()){e.preventDefault();load()}},
          onChange:e=>{setPath(e.target.value);setError('')},placeholder:'\\\\Сервер\\Обмен\\ВБ\\ШК','aria-label':'Путь к папке с листами подбора'})),
        h('button',{type:'button',className:'folder72-load folder-alt',disabled:busy||!path.trim(),onClick:()=>load()},'Загрузить по пути')),
      h('details',{className:'folder-path'},
        h('summary',{},manual?'Отдельные файлы · '+manual:'Выбрать цех для отдельных файлов'),
        h('label',{},'Цех для листов вне папок цехов',
          h('select',{value:manual,disabled:busy,onChange:e=>setManual(e.target.value)},
            h('option',{value:''},'Определить автоматически'),
            departments.map(name=>h('option',{key:name},name))))),
      counts.length>0&&h('div',{className:'workshop-counts'},h('strong',{},'Добавлено листов по цехам'),
        counts.map(([name,total])=>h('div',{key:name},name,h('b',{},total)))),
      busy&&h('p',{role:'status'},'Идёт загрузка…'),
      error&&h('p',{className:'folder72-error',role:'alert'},error));
  };
}
