// Share the controls between the browser and server bundles.
export function shiftControls(React, {Dialog,Trigger,Content,Header,Title,Description,Footer,Button}) {
  const h=React.createElement;

  function Picker({ids,onChange,disabled}) {
    const [employees,setEmployees]=React.useState(null);
    const [error,setError]=React.useState('');
    const [revision,reload]=React.useState(0);
    React.useEffect(()=>{
      const controller=new AbortController();
      setError('');
      setEmployees(null);
      fetch('/api/packing?section=shift_employees',{cache:'no-store',signal:controller.signal})
        .then(async response=>{
          const result=await response.json();
          if(!response.ok) throw Error(result.error);
          setEmployees(result.employees.sort((a,b)=>a.fullName.localeCompare(b.fullName,'ru')));
        })
        .catch(err=>{if(!controller.signal.aborted)setError(err.message||'Не удалось получить список');});
      return ()=>controller.abort();
    },[revision]);
    const available=(employees||[]).filter(person=>!ids.includes(person.id));
    const hint=!employees?'Загружаем список…':!employees.length?'Список пуст':
      !available.length?'Все выбраны':ids.length?'Добавить сборщицу':'Выберите сборщицу';
    const select=event=>{
      const id=Number(event.target.value);
      if(available.some(person=>person.id===id)) onChange([...ids,id]);
    };
    return h('div',{className:'shift-team'},
      h('label',null,'Сборщицы на смене',
        h('select',{value:'',onChange:select,disabled:disabled||!available.length},
          h('option',{value:'',disabled:true},error?'Нет данных':hint),
          available.map(person=>h('option',{key:person.id,value:person.id},
            person.fullName+(person.department?' · '+person.department:''))))),
      employees&&ids.length>0?h('ul',{'aria-label':'Выбранные сборщицы'},ids.map(id=>{
        const person=employees.find(item=>item.id===id);
        const name=person?.fullName||'Сотрудница недоступна';
        return h('li',{key:id},h('span',null,name),h('button',{type:'button',disabled,
          'aria-label':'Убрать '+name,onClick:()=>onChange(ids.filter(selected=>selected!==id))},'×'));
      })):null,
      (error||employees?.length===0)&&h('small',{role:'status'},
        error||'Сначала создайте учётную запись с ролью «Сборщик».',' '),
      h('button',{type:'button',className:'team-refresh',disabled:disabled||(!error&&!employees),
        onClick:()=>reload(revision+1)},'Обновить список'));
  }

  function TeamDialog({shift,save,disabled}) {
    const [open,setOpen]=React.useState(false);
    const [ids,setIds]=React.useState([]);
    const editing=shift.status==='open';
    const change=next=>{
      if(disabled)return;
      if(next)setIds(shift.employeeIds||[]);
      setOpen(next);
    };
    async function submit(){
      if(await save({action:'set_team',employeeIds:ids}))setOpen(false);
    }
    return h(Dialog,{open,onOpenChange:change},
      h(Trigger,{asChild:true},h(Button,{variant:'outline',disabled},
        'Состав смены'+(shift.employeeIds?.length?' · '+shift.employeeIds.length:''))),
      h(Content,{className:'shift-team-dialog'},
        h(Header,null,h(Title,null,'Состав смены'),
          h(Description,null,editing?
            'Список необязателен. Сканирование учитывается по личному QR каждой сборщицы.':
            shift.operator||'Список не указывали. Смотрите фактические сканы в отчёте.')),
        editing&&h(Picker,{ids,onChange:setIds,disabled}),
        h(Footer,null,h(Button,{variant:'outline',onClick:()=>change(false),disabled},editing?'Отмена':'Закрыть'),
          editing&&h(Button,{onClick:submit,disabled},'Сохранить'))));
  }

  function PreparePanel({onUpload,disabled}){
    return h('section',{className:'prepare-panel'},
      h('div',null,
        h('small',null,'ПОДГОТОВКА СМЕНЫ'),
        h('h2',null,'Загрузите листы подбора'),
        h('p',null,'Выберите папку или отдельные файлы. Списки сохранятся на сервере, и вы сможете проверить их до начала сборки.'),
        h(Button,{className:'primary-button',onClick:onUpload,disabled},'Загрузить листы')),
      h('ol',null,
        h('li',null,h('strong',null,'Проверьте поставки'),h('span',null,'До открытия смены товары не засчитываются.')),
        h('li',null,h('strong',null,'Нажмите «Открыть смену»'),h('span',null,'Сборщицы войдут по личному QR. Выбирать их заранее не нужно.')),
        h('li',null,h('strong',null,'Добавляйте листы в течение дня'),h('span',null,'В 23:59 по Москве смена закроется автоматически.'))));
  }

  function DraftBar({count,total,start,allowed,disabled}){
    return h('section',{className:'draft-bar'},
      h('div',null,h('strong',null,'Листов загружено — '+count+' · Товаров по плану — '+total.toLocaleString('ru-RU')),
        h('p',null,allowed?'Проверьте поставки и откройте смену для сканирования. После открытия можно добавить ещё листы.':
          'Листы сохранены. Сканирование начнётся после открытия смены администратором ШК.')),
      allowed&&h(Button,{className:'primary-button',disabled:disabled||!total,onClick:start},'Открыть смену'));
  }

  // Follow the current shift only. A supervisor browsing an earlier date
  // should not be taken back to the latest shift by a background poll.
  function useShiftSync(state,refresh,paused){
    const current=state.shift;
    const historical=state.history[0]?.id!==current?.id;
    React.useEffect(()=>{
      if(paused||historical)return;
      let stopped=false,busy=false,previous;
      const read=async()=>{
        if(busy||document.hidden)return;
        busy=true;
        try{
          const response=await fetch('/api/packing-revision',{cache:'no-store',signal:AbortSignal.timeout(6000)});
          if(!response.ok||stopped)return;
          const {revision,active,preparing}=await response.json();
          const changed=(current?.status==='open'?current.id:null)!==active ||
            (active && previous!==revision) ||
            (!active && ((current?.status==='draft')!==preparing ||
            (preparing && previous!==revision)));
          if(changed&&!stopped&&!await refresh())return;
          previous=revision;
        }catch{}finally{busy=false}
      };
      const timer=setInterval(read,4000);
      document.addEventListener('visibilitychange',read);
      return ()=>{stopped=true;clearInterval(timer);document.removeEventListener('visibilitychange',read)};
    },[paused,historical,current?.id,current?.status,refresh]);
  }
  return {TeamDialog,PreparePanel,DraftBar,useShiftSync};
}
