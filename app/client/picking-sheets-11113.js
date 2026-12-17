// The original table format has a supply column. WB picking lists put
// one supply and the number of items above the table instead.
const aliases = {
  supply: ['qrкодпоставки','qrcodeпоставки','номерпоставки','поставка','supply'],
  shipment: ['стикер','номерстикера','номеротправления','отправление','стикеротправления'],
  sku: ['артикулпродавца','артикулпоставщика','vendorcode'],
  barcode: ['артикулwildberries','артикулвб','артикулwb','wbarticle','баркод','штрихкод','barcode'],
  expected: ['количество','колво','кол','qty','quantity','шт'],
  department: ['цех','отдел','участок','department'],
  name: ['наименование','название','товар','наименованиетовара','name']
};
const cell = value => String(value ?? '').trim();
const header = value => cell(value).toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');

function readTable(rows, fallback) {
  const table = rows.findIndex(row => {
    const labels = row.map(header);
    return aliases.shipment.some(label => labels.includes(label)) &&
      aliases.sku.some(label => labels.includes(label));
  });
  if (table < 0) throw Error('Не найдены столбцы «Стикер» и «Артикул продавца»');
  const labels = rows[table].map(header);
  const columns = {};
  for (const [key, names] of Object.entries(aliases)) {
    const label = names.find(name => labels.includes(name));
    columns[key] = labels.indexOf(label);
  }
  const title = rows.slice(0, table).map(row => row.map(cell).join(' ')).join('\n');
  const supplies = new Set((title.match(/\bWB-GI-\d+\b/gi) || []).map(s => s.toUpperCase()));
  const wb = columns.supply < 0;
  if (wb && supplies.size !== 1)
    throw Error('Нужен столбец «Поставка» или один номер WB-GI-… над таблицей');
  const [supply] = supplies;
  const count = title.match(/Количество\s+товаров\s*:?\s*(\d+)/i);
  const items = [];
  let units = 0;
  for (let i = table + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row.some(cell)) continue;
    const get = key => cell(row[columns[key]]);
    const shipment = get('shipment');
    const item = {
      supply: wb ? supply : get('supply'),
      shipment: /^\d+(\s+\d+)+$/.test(shipment) ? shipment.replace(/\s+/g,'') : shipment,
      sku: get('sku'), barcode: get('barcode'), name: get('name'),
      department: get('department') || fallback,
      expected: columns.expected < 0 ? 1 : Number(get('expected').replace(',','.'))
    };
    if (!item.supply || !item.shipment || !item.sku)
      throw Error('В строке '+(i+1)+' проверьте поставку, стикер и артикул продавца');
    if (!Number.isSafeInteger(item.expected) || item.expected < 1)
      throw Error('В строке '+(i+1)+' проверьте количество');
    items.push(item);
    units += item.expected;
  }
  if (count && Number(count[1]) !== units)
    throw Error('Указано товаров '+count[1]+', прочитано '+units+'. Проверьте строки листа');
  return items;
}

export function readPickingSheets(book, utils, filename) {
  const items = [], errors = [];
  const fallback = filename.replace(/\.(xlsx|xls|csv|tsv)$/i, '');
  for (const name of book.SheetNames) {
    const rows = utils.sheet_to_json(book.Sheets[name], {header:1, defval:'', raw:false});
    if (!rows.some(row => row.some(cell))) continue;
    try {
      for (const item of readTable(rows, fallback)) items.push(item);
    } catch (error) {
      errors.push(name+' — '+error.message);
    }
  }
  if (errors.length) throw Error(errors.join('; '));
  if (!items.length) throw Error('В файле нет позиций для загрузки');
  return items;
}
