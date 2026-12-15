// Browser selections are File objects. A typed Windows path requires the
// per-user scanner bridge, which exchanges a single-use ticket with the server.
const formats='.xlsx,.xls,.csv,.tsv,.pdf';
const noFiles='Нет листов XLSX, XLS, CSV, TSV или PDF. Проверьте папку и настройку подпапок.';
const bridge='http://127.0.0.1:8790';
const offline='Браузер не видит модуль сканеров на этом ПК. Нажмите «Выбрать папку» и вставьте путь в адресную строку окна Windows.';

export function selectedSheets(files,recursive) {
  return Array.from(files).filter(f=>
    !f.name.startsWith('~$') && /\.(xlsx|xls|csv|tsv|pdf)$/i.test(f.name) &&
    (recursive || !f.webkitRelativePath || f.webkitRelativePath.split('/').length<=2)
  ).sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,'ru'));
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
  return files.map(f=>({name:f.name,size:f.size,arrayBuffer:()=>post(bridge+'/api/folder-file',{lease,index:f.id},signal)}));
}

export function folderImportControl(React){
  const h=React.createElement;
  return function FolderImport({onFiles,disabled}){
    const [path,setPath]=React.useState(''),[recursive,setRecursive]=React.useState(false);
    const [loading,setLoading]=React.useState(false),[error,setError]=React.useState('');
    const folder=React.useRef(null),files=React.useRef(null),request=React.useRef(null);
    React.useEffect(()=>{
      try{
        setPath(localStorage.getItem('packing-import-folder')||'');
        setRecursive(localStorage.getItem('packing-import-recursive')==='true');
      }catch{}
      return ()=>request.current?.abort();
    },[]);
    async function load(selection){
      if(disabled||request.current)return;
      const controller=request.current=new AbortController();
      setLoading(true);setError('');
      try{
        try{
          if(!selection)localStorage.setItem('packing-import-folder',path.trim());
          localStorage.setItem('packing-import-recursive',String(recursive));
        }catch{}
        const list=selection||await fromPath(path.trim(),recursive,controller.signal);
        if(!list.length)throw Error(noFiles);
        if(list.length>500)throw Error('Выберите не более 500 листов за один раз.');
        if(!controller.signal.aborted)await onFiles(list);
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
      const list=selectedSheets(input.files,recursive);
      input.value='';
      load(list);
    }
    const busy=disabled||loading;
    const fileInput={type:'file',multiple:true,hidden:true,disabled:busy,onChange:select};
    return h('div',{className:'folder72'},
      h('input',{...fileInput,ref:folder,webkitdirectory:'',directory:'','aria-label':'Папка с листами'}),
      h('input',{...fileInput,ref:files,accept:formats,'aria-label':'Файлы с листами'}),
      h('div',{className:'folder-actions'},
        h('button',{type:'button',className:'folder72-load',disabled:busy,onClick:()=>{
          if('webkitdirectory' in folder.current)folder.current.click();
          else setError('Браузер не поддерживает выбор папки. Нажмите «Выбрать файлы» или откройте кабинет в Edge или Chrome.');
        }},'Выбрать папку'),
        h('button',{type:'button',className:'folder72-load folder-alt',disabled:busy,onClick:()=>files.current.click()},'Выбрать файлы')),
      h('label',{className:'folder72-check'},h('input',{type:'checkbox',checked:recursive,disabled:busy,onChange:e=>setRecursive(e.target.checked)}),'Включать подпапки'),
      h('p',{},'Для сетевой папки нажмите «Выбрать папку» и вставьте путь в адресную строку окна Windows. Модуль сканеров не нужен.'),
      h('details',{className:'folder-path'},
        h('summary',{},'Загрузить по пути через модуль сканеров'),
        h('label',{},'Путь на этом ПК или в сети',h('input',{type:'text',value:path,disabled:busy,autoComplete:'off',
          onChange:e=>{setPath(e.target.value);setError('')},placeholder:'C:\\Листы или \\\\Сервер\\Папка','aria-label':'Путь к папке с листами подбора'})),
        h('button',{type:'button',className:'folder72-load folder-alt',disabled:busy||!path.trim(),onClick:()=>load()},'Загрузить из папки')),
      busy&&h('p',{role:'status'},'Идёт загрузка…'),
      error&&h('p',{className:'folder72-error',role:'alert'},error));
  };
}
