export function wbSearch(article) {
  return 'https://www.wildberries.ru/catalog/0/search.aspx?search='+encodeURIComponent(article.trim());
}

export function articleLink(React,Icon){
  const h=React.createElement;
  return function Article({article}){
    const text=article?.trim();
    if(!text)return '—';
    return h('a',{className:'wb-article-link mono',href:wbSearch(text),target:'_blank',rel:'noopener noreferrer',
      title:'Найти '+text+' на Wildberries','aria-label':'Искать артикул '+text+' на Wildberries в новой вкладке'},
      text,h(Icon,{size:13,'aria-hidden':true}));
  };
}

// ScannerModule also sends this human-readable result to older workstations.
// Only successful scans have the format "status · department · SKU · sticker".
export function scanParts(label) {
  const match=/^(Упаковано|Долг закрыт) · (.+?) · (.+) · (.+)$/.exec(label);
  if(!match)return null;
  const [,status,department,sku,sticker]=match;
  return {status,department,sku,sticker};
}

export function scannerLabel(React,Article,label){
  const item=scanParts(label);
  if(!item)return label;
  return React.createElement(React.Fragment,null,item.status+' · '+item.department+' · ',
    React.createElement(Article,{article:item.sku}),' · '+item.sticker);
}
