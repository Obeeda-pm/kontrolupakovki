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
          h(Description,null,editing&&shift.employeeIds?.length?
            'Добавьте или уберите сборщиц. Выполненные сканы останутся за теми, кто их сделал.':
            (editing?'Ранее указано — ':'')+shift.operator)),
        editing&&h(Picker,{ids,onChange:setIds,disabled}),
        h(Footer,null,h(Button,{variant:'outline',onClick:()=>change(false),disabled},editing?'Отмена':'Закрыть'),
          editing&&h(Button,{onClick:submit,disabled:disabled||!ids.length},'Сохранить'))));
  }
  return {Picker,TeamDialog};
}
