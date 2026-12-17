// The same department names are used by the picker, the plan and the API.
export const workshops = [
  'ДТФ печать', 'Интерьерная печать', 'Латексная печать', 'Полиграфия',
  'Сублимационная печать', 'Сувенирная печать', 'УФ печать', 'Широкоформатная печать'
];
// Keep existing shifts, manual assignments and accounts available.
export const departments = [...workshops, 'Акрил', 'Ткань', 'Баннеры', 'Стенды'];
const key = name => name.trim().toLowerCase().replace(/ё/g,'е').replace(/[\s_-]+/g,'');
const byName = new Map(departments.map(name => [key(name), name]));
const parts = file => (file.webkitRelativePath || file.name).split(/[\\/]+/).filter(Boolean);

export function activeDepartments(items) {
  const active = new Set(items.map(item => item.department));
  return [...departments,'Без отдела'].filter(name => active.has(name));
}

export function selectedSheets(files, recursive = true, manual = '') {
  const candidates = Array.from(files).filter(f =>
    !f.name.startsWith('~$') && /\.(xlsx|xls|csv|tsv|pdf)$/i.test(f.name)
  ).map(file => {
    const folders = parts(file).slice(0,-1);
    const root = folders.findIndex(name => key(name)==='шк');
    const index = root < 0 ? folders.findIndex(name => byName.has(key(name))) : root+1;
    const workshop = byName.get(key(folders[index]||''))||'';
    return {file, folders, index, workshop};
  });
  // In a ШК tree only workshop sheets belong to the shift. Ignore stray
  // spreadsheets at the root and in unrelated folders (e.g. archives).
  const tree = candidates.some(c => c.index > 0 || c.folders.some(f => key(f)==='шк'));
  return candidates.filter(({folders,workshop}) =>
    tree ? !!workshop : recursive || folders.length <= 1
  ).map(({file,folders,index,workshop}) => {
    const department = workshop || manual;
    const subpath = folders.slice(index < 0 ? 1 : index+1);
    // Never send the network address, drive letter or parent directories.
    const filename = [department, ...subpath, file.name].filter(Boolean).join('/');
    return {name:file.name, filename, department, size:file.size, arrayBuffer:()=>file.arrayBuffer()};
  }).sort((a,b) => a.filename.localeCompare(b.filename,'ru'));
}
