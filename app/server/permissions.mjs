// Defaults preserve existing accounts. Explicit overrides are read on every request.
export const permissionCatalog = [
 ['scan','Сканировать товары','Работа'],
 ['import','Загружать листы подбора','Поставки'],
 ['move_supply','Переносить поставки между отделами','Поставки'],
 ['delete_supply','Удалять поставки','Поставки'],
 ['assign_department','Изменять отдел товара','Поставки'],
 ['edit_items','Добавлять, изменять и удалять позиции','Поставки'],
 ['review','Закрывать замечания и проверять все','Контроль'],
 ['undo','Отменять зачтённые сканы','Контроль'],
 ['start_shift','Открывать подготовленную смену','Управление'],
 ['manage_shifts','Открывать, завершать и переоткрывать смены','Управление'],
 ['delete_debts','Удалять все долги','Управление'],
 ['manage_users','Создавать аккаунты и назначать полномочия','Администрирование'],
 ['manage_scanners','Подключать сканеры, выдавать и отзывать QR','Администрирование']
];
const keys=permissionCatalog.map(p=>p[0]);
export const defaultPermissions=role=>role==='manager'?[...keys]:role==='barcode_manager'?['import','move_supply','delete_supply','assign_department','start_shift']:role==='employee'?['scan']:[];
export function readPermissions(role,raw){if(raw==null)return defaultPermissions(role);try{const a=typeof raw==='string'?JSON.parse(raw):raw;if(!Array.isArray(a))return [];return [...new Set(a.filter(k=>keys.includes(k)&&(role!=='employee'||k==='scan')))];}catch{return [];}}
export function can(account,key){if(!account)return false;const allowed=readPermissions(account.role,account.permissions??null);return allowed.includes(key)||(key==='start_shift'&&allowed.includes('manage_shifts'));}
export function checkedPermissions(role,value){if(value==null)return null;if(!Array.isArray(value)||value.some(k=>typeof k!=='string'||!keys.includes(k)||(role==='employee'&&k!=='scan')))throw Error('Некорректные полномочия. Для сборщика доступно сканирование по QR; для работы в кабинете выберите роль менеджера ШК.');return JSON.stringify([...new Set(value)]);}
export async function permissionsAccount(account,db){if(!account)return account;const row=await db.prepare('SELECT permissions_json FROM users WHERE id=?').bind(account.id).first();return {...account,permissions:readPermissions(account.role,row?.permissions_json)};}
export function packingPermission(action){return {scan:'scan',import:'import',import_check:'import',move_supply:'move_supply',delete_supply:'delete_supply',assign_department:'assign_department',save_item:'edit_items',delete_item:'edit_items',prepare:'import',start:'start_shift',set_team:'manage_shifts',close:'manage_shifts',reopen:'manage_shifts',resolve:'review',resolve_all:'review',undo:'undo',delete_all_debts:'delete_debts'}[action]||null;}
