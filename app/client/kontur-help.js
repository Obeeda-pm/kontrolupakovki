/* Контур v84–86: «Справка» — по ролям, схемы вместо сплошного текста. Подключается из kontur-bonus.js,
   когда открыта вкладка «Справка»; исходная справка программы скрывается (не удаляется). */
(function () {
  if (window.__konturHelp) return; window.__konturHelp = true;
  var version = (function () { try { return new URL(document.currentScript.src).searchParams.get('v'); } catch (e) { return ''; } })();
  var C = {navy: '#17324f', orange: '#ee7c24', soft: '#fde3cc', green: '#2e7d55', mint: '#e6f3ec', grey: '#c9d3dc', line: '#e1e7ed', red: '#c2453b', pink: '#fbefee', cream: '#fff7ee'};
  var F = 'font-family="system-ui,Segoe UI,sans-serif"';

  /* ---------- маленькие детали для схем (SVG-строки) ---------- */
  function box(x, y, w, h, o) { o = o || {}; return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (o.r == null ? 8 : o.r) + '" fill="' + (o.fill || '#fff') + '"' + (o.stroke === false ? '' : ' stroke="' + (o.stroke || C.navy) + '" stroke-width="' + (o.sw || 2.2) + '"') + (o.dash ? ' stroke-dasharray="' + o.dash + '"' : '') + '/>'; }
  function bar(x, y, w, h, fill) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + Math.min(h / 2, 4) + '" fill="' + (fill || C.grey) + '"/>'; }
  function t(x, y, s, o) { o = o || {}; return '<text x="' + x + '" y="' + y + '" ' + F + ' font-size="' + (o.size || 11) + '" font-weight="' + (o.w || 600) + '" fill="' + (o.fill || C.navy) + '" text-anchor="' + (o.a || 'start') + '">' + s + '</text>'; }
  function btn(x, y, w, label, o) { o = o || {}; return box(x, y, w, o.h || 20, {r: 6, fill: o.fill || C.orange, stroke: o.stroke || false}) + t(x + w / 2, y + (o.h || 20) / 2 + 4, label, {size: o.size || 10, w: 700, fill: o.color || '#fff', a: 'middle'}); }
  function qr(x, y, s, col) {
    col = col || C.navy; var u = s / 7, r = '', i;
    var cells = [[3, 0], [4, 1], [3, 2], [6, 3], [4, 4], [5, 5], [3, 6], [0, 3], [1, 4], [2, 3], [4, 3], [6, 5], [5, 3]];
    function eye(ex, ey) { return '<rect x="' + (x + ex * u) + '" y="' + (y + ey * u) + '" width="' + 3 * u + '" height="' + 3 * u + '" fill="' + col + '"/><rect x="' + (x + ex * u + u * .6) + '" y="' + (y + ey * u + u * .6) + '" width="' + 1.8 * u + '" height="' + 1.8 * u + '" fill="#fff"/><rect x="' + (x + ex * u + u) + '" y="' + (y + ey * u + u) + '" width="' + u + '" height="' + u + '" fill="' + col + '"/>'; }
    r += eye(0, 0) + eye(4, 0) + eye(0, 4);
    for (i = 0; i < cells.length; i++) r += '<rect x="' + (x + cells[i][0] * u) + '" y="' + (y + cells[i][1] * u) + '" width="' + u * .9 + '" height="' + u * .9 + '" fill="' + col + '"/>';
    return r;
  }
  function scanner(x, y, k, o) { o = o || {}; k = k || 1; var g = '<g transform="translate(' + x + ' ' + y + ') scale(' + (o.flip ? -k : k) + ' ' + k + ')"><path d="M0 0h30a9 9 0 0 1 9 9v8a9 9 0 0 1-9 9H18l-8 32H-4l7-32H0z" fill="' + C.navy + '"/><rect x="-2" y="5" width="4" height="16" rx="2" fill="' + C.orange + '"/></g>'; return g; }
  function beam(x, y, x2, y1, y2) { return '<path d="M' + x + ' ' + y + ' L' + x2 + ' ' + y1 + ' L' + x2 + ' ' + y2 + 'Z" fill="' + C.orange + '" opacity=".25"/>'; }
  function check(cx, cy, r, col) { r = r || 9; return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + (col || C.green) + '"/><path d="M' + (cx - r * .45) + ' ' + cy + 'l' + r * .35 + ' ' + r * .35 + 'l' + r * .6 + ' -' + r * .7 + '" stroke="#fff" stroke-width="' + Math.max(2, r * .25) + '" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'; }
  function cross(cx, cy, r, col) { r = r || 9; return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + (col || C.red) + '"/><path d="M' + (cx - r * .4) + ' ' + (cy - r * .4) + 'l' + r * .8 + ' ' + r * .8 + 'm0 -' + r * .8 + 'l-' + r * .8 + ' ' + r * .8 + '" stroke="#fff" stroke-width="' + Math.max(2, r * .25) + '" stroke-linecap="round"/>'; }
  function pill(x, y, w, label, bg, fg) { return box(x, y, w, 16, {r: 8, fill: bg, stroke: false}) + t(x + w / 2, y + 11.5, label, {size: 9, w: 700, fill: fg, a: 'middle'}); }
  function mark(cx, cy, n) { return '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="' + C.orange + '" stroke="#fff" stroke-width="2"/>' + t(cx, cy + 3.5, n, {size: 10, w: 800, fill: '#fff', a: 'middle'}); }
  function arrow(x1, y1, x2, y2, col) { var a = Math.atan2(y2 - y1, x2 - x1), h = 7; return '<path d="M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + 'M' + (x2 - h * Math.cos(a - .5)) + ' ' + (y2 - h * Math.sin(a - .5)) + 'L' + x2 + ' ' + y2 + 'L' + (x2 - h * Math.cos(a + .5)) + ' ' + (y2 - h * Math.sin(a + .5)) + '" stroke="' + (col || C.orange) + '" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'; }
  function cursor(x, y) { return '<path d="M' + x + ' ' + y + 'l7 18 3.5-7 8 8 4-4-8-8 7-3.5z" fill="' + C.navy + '" stroke="#fff" stroke-width="1.2"/>'; }
  function sticker(x, y, digits) { var r = box(x, y, 62, 50, {r: 5}) + qr(x + 6, y + 6, 24); r += bar(x + 35, y + 9, 20, 3) + bar(x + 35, y + 16, 16, 3) + bar(x + 35, y + 23, 20, 3); r += box(x + 8, y + 33, 46, 13, {r: 4, fill: C.cream, stroke: C.orange, sw: 1.3}) + t(x + 31, y + 43, digits || '3188', {size: 10.5, w: 800, a: 'middle'}); return r; }
  function screen(x, y, w, h) { return box(x, y, w, h, {r: 7}) + '<path d="M' + x + ' ' + (y + 14) + 'h' + w + '" stroke="' + C.navy + '" stroke-width="1.5"/>' + '<circle cx="' + (x + 9) + '" cy="' + (y + 7) + '" r="2.3" fill="#e0a0a0"/><circle cx="' + (x + 17) + '" cy="' + (y + 7) + '" r="2.3" fill="#e8cc8a"/><circle cx="' + (x + 25) + '" cy="' + (y + 7) + '" r="2.3" fill="#9fcfae"/>'; }
  function person(cx, cy, col) { return '<circle cx="' + cx + '" cy="' + (cy - 7) + '" r="6" fill="' + (col || C.navy) + '"/><path d="M' + (cx - 10) + ' ' + (cy + 10) + 'a10 9 0 0 1 20 0z" fill="' + (col || C.navy) + '"/>'; }
  function svg(body) { return '<svg viewBox="0 0 240 140" role="img" aria-hidden="true">' + body + '</svg>'; }
  var DEPTS = ['Полиграфия', 'Акрил', 'Ткань', 'Баннеры', 'Стенды'];

  /* ---------- схемы ---------- */
  var P = {
    start: svg(screen(20, 10, 200, 120) + t(36, 44, 'Центр упаковки', {size: 12, w: 800}) + bar(36, 52, 70, 5, C.line) +
      box(32, 66, 90, 50, {r: 7, fill: C.cream, stroke: C.orange, sw: 1.5}) + t(40, 82, 'Упаковка товаров', {size: 8.5}) + btn(38, 90, 78, 'Начать сборку →', {size: 7.5, h: 18}) +
      box(128, 66, 80, 50, {r: 7, fill: '#fff', stroke: C.line, sw: 1.5}) + t(136, 82, 'Личный аккаунт', {size: 8.5, fill: '#7a8794'}) + btn(136, 90, 64, 'Войти →', {size: 7.5, h: 18, fill: '#fff', stroke: C.grey, color: '#7a8794'}) +
      cursor(104, 102) + pill(150, 22, 62, 'без пароля', C.mint, C.green)),
    personalQr: svg(box(12, 26, 66, 88, {r: 7}) + qr(22, 34, 46) + bar(22, 88, 46, 5) + bar(28, 98, 34, 4, C.line) +
      beam(86, 64, 78, 46, 84) + scanner(88, 52, 1) +
      box(150, 30, 80, 80, {r: 9, fill: C.mint, stroke: C.green, sw: 2}) + check(190, 52, 10) + t(190, 80, 'Иванова М.', {size: 10.5, w: 800, a: 'middle', fill: C.green}) + t(190, 95, 'Сканер 1', {size: 8.5, w: 600, a: 'middle', fill: '#5f8f75'})),
    sticker: svg(sticker(14, 22) + t(45, 88, 'стикер', {size: 9.5, a: 'middle', fill: C.green}) + check(72, 26, 8) +
      box(14, 98, 62, 34, {r: 5}) + '<g fill="' + C.navy + '">' + [0, 4, 7, 12, 15, 19, 24, 27, 31, 36, 40, 43].map(function (v, i) { return '<rect x="' + (20 + v) + '" y="104" width="' + (i % 3 ? 2 : 3) + '" height="16"/>'; }).join('') + '</g>' + t(45, 129, 'WB / артикул', {size: 7.5, a: 'middle', fill: '#7a8794'}) + cross(72, 102, 8) +
      beam(110, 50, 80, 32, 62) + scanner(112, 38, 1) +
      box(160, 26, 70, 92, {r: 7}) + bar(168, 38, 36, 5) + check(216, 40, 6) + bar(168, 54, 36, 5) + check(216, 56, 6) + bar(168, 70, 36, 5) + check(216, 72, 6) + bar(168, 86, 36, 5, C.soft) + '<circle cx="216" cy="88" r="6" fill="' + C.orange + '"/>' + t(195, 110, 'журнал', {size: 8.5, a: 'middle', fill: '#7a8794'})),
    results: svg(box(16, 14, 208, 34, {r: 8, fill: C.mint, stroke: false}) + check(36, 31, 10) + t(54, 29, 'Упаковано / Товар зачтён', {size: 10.5, w: 800, fill: C.green}) + t(54, 41, 'всё хорошо — следующий', {size: 8.5, w: 500, fill: '#4c7a62'}) +
      box(16, 54, 208, 34, {r: 8, fill: C.mint, stroke: false}) + check(36, 71, 10) + t(54, 69, 'Долг закрыт', {size: 10.5, w: 800, fill: C.green}) + t(54, 81, 'зачтён товар прошлой смены', {size: 8.5, w: 500, fill: '#4c7a62'}) +
      box(16, 94, 208, 34, {r: 8, fill: '#fff1dd', stroke: false}) + '<circle cx="36" cy="111" r="10" fill="' + C.orange + '"/>' + t(36, 115.5, '!', {size: 13, w: 800, fill: '#fff', a: 'middle'}) + t(54, 109, 'На проверке', {size: 10.5, w: 800, fill: '#9a5410'}) + t(54, 121, 'не упаковано — разберитесь', {size: 8.5, w: 500, fill: '#9a5410'})),
    anyDept: svg(DEPTS.map(function (d, i) { var x = 14 + (i % 3) * 72, y = 16 + Math.floor(i / 3) * 40; return box(x, y, 66, 30, {r: 7, fill: i === 1 ? C.cream : '#fff', stroke: i === 1 ? C.orange : C.line, sw: 1.5}) + t(x + 33, y + 19, d, {size: 9, w: 700, a: 'middle'}); }).join('') +
      scanner(166, 70, .9) + beam(164, 81, 120, 72, 92) + t(120, 120, 'сканируйте товары любого отдела', {size: 10, w: 700, a: 'middle', fill: C.green})),
    focus: svg(screen(22, 14, 128, 86) + t(86, 50, 'Сборка', {size: 13, w: 800, a: 'middle'}) + bar(46, 60, 80, 5, C.line) + bar(46, 72, 60, 5, C.line) + '<path d="M78 100v12m-20 0h40" stroke="' + C.navy + '" stroke-width="2.2" stroke-linecap="round"/>' +
      box(154, 30, 74, 52, {r: 6, fill: '#f2f2f0', stroke: C.grey, sw: 1.5, dash: '4 3'}) + t(191, 54, 'другое', {size: 9, a: 'middle', fill: '#9aa4ae'}) + t(191, 66, 'окно', {size: 9, a: 'middle', fill: '#9aa4ae'}) + cross(224, 32, 8) + check(146, 18, 9) +
      t(120, 132, 'окно сборки — впереди', {size: 10, w: 700, a: 'middle', fill: C.green})),
    rescan: svg((function () {
      var items = [['Новый|день', '<rect x="-11" y="-9" width="22" height="20" rx="3" fill="none" stroke="' + C.navy + '" stroke-width="2"/><path d="M-11 -2h22M-5 -13v6M5 -13v6" stroke="' + C.navy + '" stroke-width="2" stroke-linecap="round"/>'],
        ['Модуль|перезапущен', '<path d="M10 0a10 10 0 1 1-3-7M10 -12v6h-6" stroke="' + C.navy + '" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'],
        ['Сканер|отключали', '<path d="M-4 -13v7M4 -13v7M-9 -6h18v5a9 9 0 0 1-18 0zM0 8v6" stroke="' + C.navy + '" stroke-width="2.2" fill="none" stroke-linecap="round"/>'],
        ['Другой|USB-порт', '<rect x="-7" y="-14" width="14" height="10" rx="1.5" fill="none" stroke="' + C.navy + '" stroke-width="2"/><path d="M-10 -4h20v6a5 5 0 0 1-5 5h-10a5 5 0 0 1-5-5zM0 7v7" stroke="' + C.navy + '" stroke-width="2" fill="none"/>']];
      return items.map(function (it, i) { var x = 14 + (i % 2) * 110, y = 12 + Math.floor(i / 2) * 62; return box(x, y, 102, 54, {r: 8, fill: C.cream, stroke: false}) + '<g transform="translate(' + (x + 22) + ' ' + (y + 27) + ')">' + it[1] + '</g>' + t(x + 42, y + 25, it[0].split('|')[0], {size: 9.5, w: 700}) + t(x + 42, y + 37, it[0].split('|')[1], {size: 9.5, w: 700}); }).join('');
    })()),
    handover: svg(box(14, 30, 50, 64, {r: 6, stroke: C.grey}) + bar(22, 38, 34, 34, C.line) + bar(22, 80, 34, 5, C.line) + t(39, 110, 'Иванова', {size: 9, a: 'middle', fill: '#9aa4ae'}) +
      scanner(100, 48, .95) + beam(98, 60, 70, 44, 76) +
      box(176, 30, 54, 64, {r: 6}) + qr(184, 38, 38) + bar(184, 82, 38, 5, C.orange) + t(203, 110, 'Петрова', {size: 9, w: 800, a: 'middle', fill: C.green}) +
      '<path d="M66 122c30 14 80 14 110 0" stroke="' + C.orange + '" stroke-width="3" fill="none" stroke-dasharray="1 7" stroke-linecap="round"/>' + arrow(160, 128, 176, 120)),
    login: svg(box(50, 10, 140, 122, {r: 10}) + t(120, 32, 'Вход в аккаунт', {size: 12, w: 800, a: 'middle'}) +
      box(66, 42, 108, 20, {r: 5, stroke: C.grey, sw: 1.3}) + t(72, 56, 'Фамилия Имя', {size: 8.5, w: 500, fill: '#9aa4ae'}) +
      box(66, 68, 108, 20, {r: 5, stroke: C.grey, sw: 1.3}) + t(72, 82, '••••••••', {size: 10, w: 700, fill: '#9aa4ae'}) + btn(66, 96, 108, 'Войти', {h: 22, size: 10.5}) + t(120, 128, '5 ошибок — пауза 15 мин', {size: 8, w: 500, fill: '#7a8794', a: 'middle'})),
    sheets: svg(box(10, 18, 52, 66, {r: 6}) + box(10, 18, 52, 13, {r: 6, fill: C.green, stroke: false}) + bar(10, 25, 52, 6, C.green) + bar(17, 40, 38, 4) + bar(17, 50, 38, 4) + bar(17, 60, 38, 4) + bar(17, 70, 26, 4) + t(36, 100, 'XLSX · XLS', {size: 8, w: 700, a: 'middle', fill: '#7a8794'}) + t(36, 111, 'CSV · TSV · PDF', {size: 8, w: 700, a: 'middle', fill: '#7a8794'}) +
      arrow(68, 52, 84, 52) +
      box(90, 10, 142, 122, {r: 9}) + t(100, 28, 'Загрузить листы подбора', {size: 9.5, w: 800}) + btn(100, 41, 90, 'Выбрать папку', {size: 9, h: 21}) + mark(201, 52, '✓') +
      t(100, 81, 'Папка «ШК» со всеми цехами', {size: 8, w: 500}) + t(100, 104, 'Путь вставьте в окно Windows', {size: 7.5, w: 500})),
    depts: svg(box(10, 14, 54, 40, {r: 6}) + bar(17, 24, 40, 4) + bar(17, 33, 40, 4) + bar(17, 42, 28, 4) + t(37, 68, 'лист', {size: 8.5, a: 'middle', fill: '#7a8794'}) +
      arrow(70, 34, 92, 34) +
      ['по папке цеха', 'по артикулу', 'по имени листа'].map(function (s, i) { return box(98, 8 + i * 22, 132, 18, {r: 9, fill: C.mint, stroke: false}) + check(109, 17 + i * 22, 6) + t(120, 20.5 + i * 22, s, {size: 8.5, w: 700, fill: C.green}); }).join('') +
      box(98, 80, 132, 52, {r: 8, fill: '#fff1dd', stroke: C.orange, sw: 1.4, dash: '4 3'}) + t(108, 97, 'Без отдела', {size: 10, w: 800, fill: '#9a5410'}) + t(108, 111, 'назначьте или перенесите —', {size: 8, w: 500, fill: '#9a5410'}) + t(108, 123, 'программа запомнит', {size: 8, w: 700, fill: '#9a5410'})),
    supplies: svg(box(10, 10, 220, 122, {r: 9}) + t(20, 28, 'Все поставки · Баннеры', {size: 9.5, w: 800}) + pill(140, 18, 22, '22', '#eef1f4', C.navy) +
      [['Фотофон 2х1,5 Б', '0 / 2', 1], ['Паук мл Б', '0 / 6', 0], ['Фотофон 3х2 П', '0 / 3', 0], ['Паук ср П', '✓ 4 / 4', 2]].map(function (r, i) { var x = 20 + (i % 2) * 104, y = 38 + Math.floor(i / 2) * 30; return box(x, y, 96, 24, {r: 6, fill: r[2] === 1 ? '#eef6e4' : r[2] === 2 ? '#f6faf7' : '#fff', stroke: r[2] === 1 ? '#a8c98a' : C.line, sw: 1.3}) + t(x + 6, y + 15, r[0], {size: 7.5, w: 700, fill: r[2] === 2 ? '#7a8794' : C.navy}) + t(x + 90, y + 15, r[1], {size: 7.5, w: 800, a: 'end', fill: r[2] === 2 ? C.green : C.navy}); }).join('') +
      t(20, 112, 'Выбранная поставка:', {size: 8, w: 600, fill: '#7a8794'}) + btn(108, 101, 52, 'Перенести', {size: 8, h: 18, fill: '#fff', stroke: C.orange, color: C.orange}) + btn(166, 101, 50, 'Удалить', {size: 8, h: 18, fill: '#fff', stroke: '#e3b2ad', color: C.red})),
    workspace: svg('<g transform="translate(10 3) scale(.92)">' + box(6, 6, 228, 130, {r: 8, stroke: C.line}) +
      DEPTS.slice(0, 4).map(function (d, i) { return box(12 + i * 55, 12, 51, 22, {r: 5, fill: i === 3 ? C.cream : '#fff', stroke: i === 3 ? C.orange : C.line, sw: 1.2}) + t(16 + i * 55, 22, d, {size: 6.5, w: 800}) + bar(16 + i * 55, 27, 42, 3, C.line) + bar(16 + i * 55, 27, [12, 30, 6, 20][i], 3, C.orange); }).join('') +
      [['Упаковано', '412 / 1 240'], ['Осталось', '828'], ['Баннеры', '60 / 108']].map(function (c, i) { return box(12 + i * 74, 40, 70, 26, {r: 5, stroke: C.line, sw: 1.2}) + t(17 + i * 74, 50, c[0], {size: 6.5, w: 600, fill: '#7a8794'}) + t(17 + i * 74, 61, c[1], {size: 9, w: 800, fill: i === 1 ? C.orange : C.navy}); }).join('') +
      box(12, 72, 104, 22, {r: 5, stroke: C.line, sw: 1.2}) + t(17, 86, 'Фотофон 2х1,5 Б  ⌄', {size: 7.5, w: 800}) +
      box(122, 72, 106, 22, {r: 5, stroke: C.line, sw: 1.2}) + pill(126, 75, 26, 'Все', C.cream, '#b5560f') + pill(155, 75, 38, 'Не хват.', '#eef1f4', C.navy) + pill(196, 75, 28, 'Упак.', '#eef1f4', C.navy) +
      box(12, 100, 216, 30, {r: 5, stroke: C.line, sw: 1.2}) + t(17, 112, '1b_03/1d_03', {size: 7.5, w: 800}) + bar(17, 118, 50, 3, C.line) + t(98, 113, '5945794', {size: 6.5, w: 500, fill: '#7a8794'}) + box(126, 104, 32, 16, {r: 4, fill: C.cream, stroke: C.orange, sw: 1.2}) + t(142, 116, '3188', {size: 10, w: 800, a: 'middle'}) + pill(178, 107, 44, 'В работе', '#fff1dd', '#9a5410') + '</g>' + mark(9, 22, '1') + mark(9, 53, '2') + mark(9, 83, '3') + mark(231, 83, '4') + mark(9, 115, '5')),
    debt: svg(box(10, 12, 220, 118, {r: 9}) + t(20, 32, 'Долг', {size: 12, w: 800}) + t(52, 32, 'незакрытые товары прошлых смен', {size: 8, w: 500, fill: '#7a8794'}) +
      [['28.10', 'Паук мл Б', '3'], ['29.10', 'Фотофон 3х2 П', '1'], ['30.10', 'Блокнот А5 Б', '2']].map(function (r, i) { return box(20, 42 + i * 22, 132, 18, {r: 5, fill: '#fff', stroke: C.line, sw: 1.2}) + t(26, 54 + i * 22, r[0], {size: 7.5, w: 700, fill: '#7a8794'}) + t(54, 54 + i * 22, r[1], {size: 7.5, w: 700}) + t(146, 54 + i * 22, r[2], {size: 8, w: 800, a: 'end', fill: C.orange}); }).join('') +
      scanner(190, 52, .8) + beam(188, 61, 158, 50, 70) + check(196, 100, 10) + t(192, 122, 'Долг закрыт', {size: 8, w: 800, a: 'middle', fill: C.green})),
    history: svg(box(10, 12, 108, 118, {r: 9}) + t(18, 30, 'История · 30 дней', {size: 8.5, w: 800}) + [0, 1, 2, 3].map(function (i) { return bar(18, 42 + i * 20, 46, 4) + bar(18, 50 + i * 20, 30, 3, C.line) + t(110, 49 + i * 20, ['Нестерова', 'Хардикова', 'Нестерова', 'Иванова'][i], {size: 7, w: 700, a: 'end', fill: C.green}); }).join('') +
      box(124, 12, 106, 118, {r: 9}) + t(132, 30, 'Проверить Акт Брака', {size: 8.5, w: 800}) + box(132, 40, 90, 18, {r: 5, stroke: C.orange, sw: 1.4}) + t(137, 52, '59457943188', {size: 8, w: 700}) + btn(132, 64, 60, 'Проверить', {size: 8, h: 18}) +
      person(146, 104, C.green) + t(160, 100, 'кто упаковал', {size: 7.5, w: 700, fill: C.green}) + t(160, 112, 'и когда', {size: 7.5, w: 500, fill: '#7a8794'})),
    shift: svg(box(10, 14, 220, 40, {r: 9}) + pill(20, 26, 50, 'В работе', C.mint, C.green) + t(80, 38, '31 октября 2026', {size: 10, w: 800}) + t(212, 38, '⌄', {size: 11, a: 'end', fill: '#7a8794'}) +
      '<g transform="translate(36 70)">' + '<circle cx="18" cy="18" r="18" fill="' + C.cream + '"/><path d="M18 6v12l8 5" stroke="' + C.navy + '" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>' +
      t(80, 84, '23:59 МСК', {size: 10, w: 800}) + t(80, 98, 'смена закроется автоматически', {size: 8.5, w: 500, fill: '#7a8794'}) +
      btn(80, 108, 82, 'Завершить смену', {size: 8, h: 18, fill: '#fff', stroke: C.grey, color: C.navy}) + arrow(166, 117, 178, 117, C.grey) + btn(182, 108, 48, 'Новая смена', {size: 7, h: 18})),
    access: svg(box(8, 8, 224, 126, {r: 9}) + t(18, 26, 'Сотрудники и полномочия', {size: 9.5, w: 800}) + btn(176, 14, 48, '+ Добавить', {size: 7.5, h: 16, fill: C.cream, color: '#b5560f'}) +
      [['Надеин Денис', 'Руководитель'], ['Лаухтина Яна', 'Менеджер ШК'], ['Нестерова Инна', 'Сборщик']].map(function (p, i) { return box(16, 36 + i * 30, 72, 26, {r: 5, fill: i === 1 ? C.cream : '#fff', stroke: i === 1 ? C.orange : C.line, sw: 1.2}) + t(21, 47 + i * 30, p[0], {size: 6.8, w: 800}) + t(21, 57 + i * 30, p[1], {size: 6, w: 500, fill: '#7a8794'}); }).join('') +
      pill(98, 36, 40, 'Данные', '#eef1f4', C.navy) + pill(142, 36, 54, 'Полномочия', C.cream, '#b5560f') +
      ['Загружать листы', 'Переносить поставки', 'Удалять поставки', 'Отменять сканы'].map(function (s, i) { var on = i < 3; return box(98, 58 + i * 17, 10, 10, {r: 2, fill: on ? C.orange : '#fff', stroke: on ? C.orange : C.grey, sw: 1.2}) + (on ? '<path d="M100.5 63.5l2.5 2.5 4-5" stroke="#fff" stroke-width="1.8" fill="none"/>' : '') + t(113, 66 + i * 17, s, {size: 7.5, w: 600}); }).join('')),
    scanners: svg(box(8, 10, 224, 34, {r: 8}) + '<circle cx="24" cy="27" r="6" fill="#2e9e64"/><circle cx="24" cy="27" r="10" fill="none" stroke="#e1f3e9" stroke-width="4"/>' + t(40, 25, 'Модуль работает', {size: 9, w: 800}) + t(40, 36, 'ПК подключён', {size: 7.5, w: 500, fill: '#7a8794'}) + btn(160, 18, 64, 'Подключить ПК', {size: 7.5, h: 18}) +
      box(8, 50, 224, 84, {r: 8}) + t(16, 66, 'Личные QR сотрудников', {size: 8.5, w: 800}) +
      [['Нестерова Инна', 1], ['Иванов Пётр', 0]].map(function (r, i) { var y = 74 + i * 26; return t(16, y + 12, r[0], {size: 8, w: 800}) + (r[1] ? pill(100, y + 2, 50, 'QR выдан', C.mint, C.green) + btn(170, y, 54, 'Новый QR', {size: 7.5, h: 18, fill: '#fff', stroke: '#e8c3a3', color: '#d96e1c'}) : pill(100, y + 2, 40, 'нет QR', '#f2f2f0', '#7a8794') + btn(164, y, 60, 'Выпустить QR', {size: 7.5, h: 18})); }).join('')),
    review: svg(box(10, 10, 108, 122, {r: 9}) + t(18, 28, 'На проверке', {size: 9.5, w: 800}) + pill(80, 18, 20, '2', '#fff1dd', '#9a5410') +
      [0, 1].map(function (i) { return box(18, 38 + i * 30, 92, 24, {r: 5, fill: C.cream, stroke: false}) + bar(24, 45 + i * 30, 50, 4, '#e9c7a6') + bar(24, 53 + i * 30, 34, 3, '#f1dcc6'); }).join('') + btn(18, 104, 92, 'Проверить все', {size: 8.5, h: 20, fill: '#fff', stroke: C.grey, color: C.navy}) +
      box(124, 10, 106, 122, {r: 9}) + t(132, 28, 'Последние действия', {size: 8.5, w: 800}) +
      [0, 1, 2].map(function (i) { return check(140, 46 + i * 24, 6) + bar(152, 42 + i * 24, 46, 4) + bar(152, 50 + i * 24, 30, 3, C.line) + '<g transform="translate(214 ' + (46 + i * 24) + ')"><circle r="8" fill="#fff" stroke="' + (i === 0 ? C.orange : C.line) + '" stroke-width="1.5"/><path d="M3 -3a4 4 0 1 0 1 4M3 -6v3h-3" stroke="' + (i === 0 ? C.orange : '#9aa4ae') + '" stroke-width="1.5" fill="none"/></g>'; }).join('')),
    stats: svg(box(6, 6, 228, 130, {r: 8, stroke: C.line}) + ['Сегодня', '7 дней', '30 дней'].map(function (s, i) { return pill(12 + i * 44, 12, 40, s, i === 0 ? C.cream : '#eef1f4', i === 0 ? '#b5560f' : C.navy); }).join('') + btn(146, 12, 40, 'Показать', {size: 7, h: 16}) + btn(190, 12, 38, 'CSV', {size: 7, h: 16, fill: '#fff', stroke: C.grey, color: C.navy}) +
      [['План', '34%'], ['Зачтено', '412'], ['Сборщиков', '6'], ['Осталось', '828']].map(function (c, i) { return box(12 + i * 55, 34, 51, 30, {r: 5, stroke: C.line, sw: 1.2}) + t(17 + i * 55, 45, c[0], {size: 6.5, w: 600, fill: '#7a8794'}) + t(17 + i * 55, 58, c[1], {size: 10, w: 800}); }).join('') +
      t(12, 80, 'По сборщикам', {size: 8, w: 800}) + [['Нестерова И.', 142, 34], ['Хардикова А.', 96, 23], ['Иванов П.', 61, 15]].map(function (r, i) { var y = 86 + i * 15; return t(12, y + 9, r[0], {size: 7.5, w: 700}) + t(92, y + 9, String(r[1]), {size: 7.5, w: 800, a: 'end'}) + bar(98, y + 4, 60, 5, C.line) + bar(98, y + 4, r[2] * 1.6, 5, C.orange) + t(226, y + 9, (r[1] * 3) + ' ₽', {size: 7.5, w: 800, a: 'end', fill: C.green}); }).join('')),
    deleteDebts: svg(box(30, 14, 180, 112, {r: 10}) + '<path d="M120 30 146 74H94z" fill="#fbefee" stroke="' + C.red + '" stroke-width="2.2" stroke-linejoin="round"/>' + t(120, 66, '!', {size: 18, w: 800, a: 'middle', fill: C.red}) +
      t(120, 92, 'Удалить все долги?', {size: 10, w: 800, a: 'middle'}) + t(120, 104, 'во всех отделах · без отмены', {size: 8, w: 500, a: 'middle', fill: '#7a8794'}) + btn(70, 108, 46, 'Отмена', {size: 8, h: 14, fill: '#fff', stroke: C.grey, color: C.navy}) + btn(124, 108, 46, 'Удалить', {size: 8, h: 14, fill: C.red})),
    total: svg(box(56, 12, 128, 116, {r: 9}) + box(56, 12, 128, 22, {r: 9, fill: C.green, stroke: false}) + bar(56, 26, 128, 8, C.green) + t(120, 28, 'итог_упаковки.csv', {size: 9.5, w: 800, a: 'middle', fill: '#fff'}) +
      [0, 1, 2, 3, 4].map(function (i) { return bar(68, 46 + i * 14, 64, 4) + t(172, 50 + i * 14, ['483', '368', '215', '168', '6'][i], {size: 7.5, w: 800, a: 'end'}); }).join('') + btn(88, 114, 64, '↓ Скачать итог', {size: 7.5, h: 18, fill: '#fff', stroke: C.grey, color: C.navy}))
  };

  /* ---------- неполадки: значки ---------- */
  function ic(path, col) { return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="' + (col || C.navy) + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>'; }
  var I = {
    scanner: ic('<path d="M4 6h10a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h-4l-2 7H5l2-7H4z"/><path d="M19 8h2M19 12h2"/>'),
    qr: ic('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3M21 14v7h-4M14 21v-3"/>'),
    lock: ic('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
    plug: ic('<path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3"/>'),
    window: ic('<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 8h18M8 21h8"/>'),
    alert: ic('<path d="M12 3 22 20H2z"/><path d="M12 10v4M12 17h.01"/>', C.orange),
    keyboard: ic('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
    eye: ic('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    login: ic('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>'),
    refresh: ic('<path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6"/>'),
    network: ic('<rect x="9" y="2" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/><path d="M12 8v4M5 16v-2h14v2"/>'),
    camera: ic('<path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="4"/>'),
    sheet: ic('<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/>')
  };

  /* ---------- содержание (проверено по программе v84) ---------- */
  var ROLES = [
    {id: 'packer', name: 'Сборщик', sub: 'без пароля · личный QR', cards: [
      {t: 'Откройте «Начать сборку»', s: 'На упаковочном ПК, на главной странице. Пароль не нужен.', p: P.start, more: ['Если вместо сборки появилась форма входа — нажмите «На главную» и выберите «Начать сборку». Вход по имени и паролю нужен только руководителю и менеджерам ШК.', 'На ПК, где подключён модуль сканеров, сборка сама переключается на страницу модуля — так каждый сканер работает отдельно.']},
      {t: 'Считайте свой личный QR', s: 'Своим сканером. Проверьте, что на экране ваше имя.', p: P.personalQr, more: ['Каждый работает своим сканером: программа узнаёт автора скана по сканеру, к которому привязан ваш QR.', 'У каждого сканера должен быть свой USB-приёмник на этом ПК.', 'Личный QR не даёт доступа к управлению программой.']},
      {t: 'Сканируйте стикер отправления', s: 'QR со стикера. Артикул WB или продавца не подходит.', p: P.sticker, more: ['Нажимать на поле перед каждым сканом не нужно. Нажмите артикул продавца, чтобы открыть поиск на Wildberries. Перед следующим сканом вернитесь в окно сборки.', 'Последние 4 цифры стикера на экране выделены крупно — для быстрой сверки глазами.', 'Можно сканировать товары любого отдела: выбранные на экране отдел и поставка — только для просмотра.']},
      {t: 'Смотрите на результат', s: 'Зелёный — зачтено. «На проверке» — это не упаковка.', p: P.results, more: ['«Стикер уже зачтён» — повторный скан не увеличивает упаковку.', '«Сканирован артикул» — найдите стикер отправления и повторите.', '«Стикер отсутствует в листах и долгах» — попросите менеджера ШК проверить, загружен ли лист.', '«Стикер встречается в нескольких строках» — не сканируйте повторно, нужна проверка руководителя.']},
      {t: 'Окно сборки — на переднем плане', s: 'Свернули или ушли в другое окно — сканы не принимаются.', p: P.focus, more: ['Модуль принимает ввод сканеров, только пока окно сборки активно. На экране появится «Вернитесь на страницу упаковки для сканирования».']},
      {t: 'Передать сканер', s: 'Новый сотрудник просто считывает свой QR.', p: P.handover, more: ['Снимать прежнего сотрудника не нужно — привязка заменится.']},
      {t: 'Считать QR заново, если…', s: 'Новый день, перезапуск модуля, сканер отключали, другой USB-порт.', p: P.rescan, more: ['Привязка сканера к сотруднику действует один день и сбрасывается при перезапуске модуля или программы.']}
    ]},
    {id: 'mgr', name: 'Менеджер ШК', sub: 'листы, отделы, поставки', cards: [
      {t: 'Войдите в аккаунт', s: 'Главная → «Войти в аккаунт» → фамилия, имя и пароль.', p: P.login, more: ['Пароль выдаёт руководитель.', 'После 5 неверных попыток вход закрывается на 15 минут.', 'Набор доступных действий задаёт руководитель галочками в «Доступ» → «Полномочия». По умолчанию менеджер ШК загружает листы, открывает подготовленную смену, переносит и удаляет поставки, меняет отдел товара.']},
      {t: 'Загрузите листы подбора', s: '«Загрузить листы» → «Выбрать папку» или «Выбрать файлы».', p: P.sheets, more: ['Для сетевой папки нажмите Ctrl+L в окне Windows, вставьте путь и нажмите Enter. Подтвердите выбор папки. Выберите общую папку «ШК». Цех определяется по названию подпапки.', 'Модуль сканеров нужен только для ввода пути прямо на странице.', 'Проверьте результат загрузки и нажмите «Готово». После проверки плана нажмите «Открыть смену». Для дополнительных листов доступна кнопка «Добавить листы».', 'Повторные листы из той же папки пропускаются. Одинаковые имена из разных цехов допускаются. Не переименовывайте лист для повторной загрузки.', 'Номера с ведущими нулями храните в Excel как текст.', 'Недоупакованные вчера товары уже есть в разделе «Долг».']},
      {t: 'Отделы — определяются сами', s: 'Остались «Без отдела»? Назначьте или перенесите — программа запомнит.', p: P.depts, more: ['При загрузке «ШК» цех берётся из имени подпапки. Для отдельных файлов можно заранее выбрать цех. В остальных случаях отдел определяется по колонке в листе, по артикулу (память прошлых назначений) или по имени листа (если такой лист раньше был в одном отделе).', 'Отдел одной позиции — значок карандаша в строке товара. Всю поставку — «Все поставки» → «Перенести».', 'После переноса экран остаётся в отделе, откуда переносили («Без отдела»), — можно сразу переносить следующую.']},
      {t: 'Все поставки: перенос и удаление', s: 'Выберите поставку → «Перенести» или «Удалить». Готовые — с ✓ в конце.', p: P.supplies, more: ['Перенос и удаление действуют только в выбранном отделе, даже если номера поставок совпадают.', 'Удалить можно только поставки без зачтённых упаковок.', 'Полностью упакованные поставки отмечены ✓ и стоят в конце списка.']},
      {t: 'Что на экране упаковки', s: '1 отделы · 2 итоги · 3 поставка · 4 фильтры · 5 строка товара', p: P.workspace, more: ['1 — плитки отделов: упаковано / план, число поставок и полоска прогресса (зелёная — отдел готов).', '2 — «Упаковано» и «Осталось» — итоги всей смены; третья карточка — выбранный отдел.', '3 — выбор поставки и «Упаковано в поставке».', '4 — «Все / Не хватает / Упаковано» и поиск по стикеру, артикулу и названию.', '5 — строка товара содержит артикул продавца со ссылкой на поиск WB, название, стикер (последние 4 цифры крупно), артикул WB (ссылка на поиск WB, нужен интернет), статус.', 'Справа: «Все поставки», «На проверке», «Последние действия» (5 последних, свёрнуто). Значок динамика вверху включает звук.']},
      {t: 'Долг', s: 'Недоупакованное прошлых смен. Закрывается обычным сканом.', p: P.debt, more: ['Выберите отдел, дату и поставку или найдите по стикеру, артикулу, поставке.', 'Если стикер есть в текущем плане, зачёт идёт только в план. При нескольких долгах по одному стикеру проверяющий выбирает нужную строку в разделе «Долг».']},
      {t: 'История и акт брака', s: 'Кто упаковал товар и когда — по полному номеру стикера.', p: P.history, more: ['«История · 30 дней» — зачтённые товары и закрытые долги; отменённые сканы не показываются.', '«Проверить Акт Брака» — введите или отсканируйте полный стикер. Поиск по последним 4 цифрам не работает.']}
    ]},
    {id: 'boss', name: 'Руководитель', sub: 'смена, доступ, сканеры, статистика', cards: [
      {t: 'Смена', s: 'Листы → проверка поставок → «Открыть смену».', p: P.shift, more: ['Менеджер ШК загружает листы и открывает подготовленную смену. Выбор сотрудниц не требуется. После каждого открытия смены считайте личный QR заново.', 'Дополнительные поставки загружайте кнопкой «Добавить листы» в открытой смене.', 'В 23:59 по Москве смена закроется автоматически. Недоупакованные товары перейдут в «Долг». Следующую смену открывают вручную.', 'Для подготовки после закрытия нажмите «Новая смена». Для просмотра истории нажмите на дату.']},
      {t: 'Доступ и полномочия', s: '«Доступ» → сотрудник → «Полномочия» → галочки.', p: P.access, more: ['Сборщик — тип «Сборщик · личный QR», без пароля, может только сканировать.', 'Менеджеру ШК задайте пароль; по умолчанию у него листы, перенос и удаление поставок, отдел товара.', 'У руководителя по умолчанию все действия. Управление аккаунтами нельзя снять у самого себя.', 'Ограничения проверяет сервер — скрытая кнопка не обходится.']},
      {t: 'Сканеры и личные QR', s: '«Сканеры и сотрудники»: подключить ПК, выпустить и напечатать QR.', p: P.scanners, more: ['«Подключить этот ПК» — один раз, на ПК с USB-приёмниками.', 'Новый QR сразу отключает старую карточку сотрудника и снимает его со сканера.', 'Там же видно, кто сейчас за каким сканером, сколько упаковал сегодня и когда был последний скан.']},
      {t: 'Замечания и отмена скана', s: '«Проверить все» — закрыть замечания. Отмена скана — в «Последних действиях».', p: P.review, more: ['«Проверить все» отмечает замечания проверенными, но не добавляет товары в упакованные.', 'Отмена скана — кнопка «Отменить скан» у строки в «Последние действия» (только в открытой смене). Отменённый скан исключается из счётчиков и статистики.']},
      {t: 'Статистика и премии', s: 'Период → «Показать». По сборщикам — зачтено, доля и премия.', p: P.stats, more: ['Отдел результата берётся из товара, а не из профиля сборщика.', '«Всего зачтено» = товары смен + закрытые долги. Отмены не входят.', 'Премия = ставка × зачтено. Ставку меняет руководитель над таблицей. Для обнуления укажите 0. При закрытии ставка фиксируется и сохраняется при переоткрытии смены.', 'Первый и последний скан, дни со сканами — не табель рабочего времени.', '«Скачать CSV» — выгрузка за выбранный период.']},
      {t: 'Удалить все долги', s: 'Во всех отделах сразу и без отмены.', p: P.deleteDebts, more: ['Отдельное полномочие «Удалять все долги» (по умолчанию у руководителя).', 'Удаление — не упаковка и не прибавляет результат сборщикам. История и текущая смена сохраняются.']},
      {t: 'Итог смены', s: '«Скачать итог» — таблица CSV по выбранной смене.', p: P.total, more: ['В файле: всего / упаковано / не хватает / на проверке, затем каждая позиция (поставка, отдел, стикер, артикулы, план, упаковано, не хватает) и сканы на проверке с причиной.']}
    ]}
  ];
  var TROUBLE = [
    {i: I.scanner, t: 'Сканер не назначен', s: 'Считайте личный QR именно тем сканером, которым работаете.'},
    {i: I.qr, t: 'QR недействителен', s: 'Карточка устарела (выпустили новую) или сотрудник отключён.'},
    {i: I.lock, t: 'Нет полномочия на сканирование', s: 'Руководитель: «Доступ» → «Полномочия» → «Сканировать товары».'},
    {i: I.plug, t: 'Нет связи с модулем', s: 'Значок «Контура» в трее? Нет — перезайдите в Windows. Разрешите доступ к локальной сети.'},
    {i: I.window, t: 'Сканы перестали проходить', s: 'Верните окно сборки на передний план.'},
    {i: I.alert, t: 'Предлагает переподключиться', s: 'Сначала проверьте журнал, потом переподключите и считайте QR заново.'},
    {i: I.keyboard, t: 'QR читается неверно', s: 'Раскладка и режим сканера. Сравните один QR на двух сканерах.'},
    {i: I.eye, t: 'Не вижу нужной кнопки', s: 'Проверьте галочки в «Доступ» → «Полномочия».'},
    {i: I.login, t: 'Появилась форма входа', s: 'Сборщику: «На главную» → «Начать сборку».'},
    {i: I.refresh, t: 'После обновления странно', s: 'Закройте старые вкладки, Ctrl+F5. Сверьте версию внизу меню.'},
    {i: I.network, t: 'Не открывается на других ПК', s: 'Сервер на головном ПК запущен? Тот же адрес и порт 8787?'},
    {i: I.camera, t: 'Сообщить о проблеме', s: 'Снимок всего экрана с версией, время и полный стикер. Пароли и QR не присылайте.'}
  ];

  /* ---------- стили ---------- */
  var css = '#kontur-help{--kh-navy:#17324f;--kh-orange:#ee7c24;color:#17324f;max-width:1280px}' +
    '.packing-help.kh-on>:not(#kontur-help){display:none!important}' +
    '#kontur-help .kh-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 14px}' +
    '#kontur-help .kh-head small{display:block;font-size:12px;letter-spacing:.08em;color:#b5560f;font-weight:700;text-transform:uppercase}' +
    '#kontur-help .kh-head h2{margin:2px 0 0;font-size:24px}' +
    '#kontur-help .kh-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px}' +
    '#kontur-help .kh-tab{border:1px solid #e7dfd3;background:#fff;border-radius:12px;padding:8px 14px;text-align:left;cursor:pointer;font:inherit;color:#17324f;min-width:150px}' +
    '#kontur-help .kh-tab b{display:block;font-size:15px}#kontur-help .kh-tab span{display:block;font-size:12px;color:#7a8794}' +
    '#kontur-help .kh-tab[aria-selected=true]{background:#fff4ea;border-color:#ee7c24;box-shadow:0 0 0 1px #ee7c24 inset}' +
    '#kontur-help .kh-tab.kh-trouble[aria-selected=true]{background:#fbefee;border-color:#c2453b;box-shadow:0 0 0 1px #c2453b inset}' +
    '#kontur-help .kh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px}' +
    '#kontur-help .kh-card{background:#fff;border:1px solid #e7dfd3;border-radius:14px;overflow:hidden;display:flex;flex-direction:column}' +
    '#kontur-help .kh-pic{background:#faf6ef;padding:10px 12px 6px;position:relative}' +
    '#kontur-help .kh-pic svg{display:block;width:100%;height:auto;max-height:190px}' +
    '#kontur-help .kh-n{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:#17324f;color:#fff;font-weight:800;font-size:12px;font-style:normal;margin-right:8px;vertical-align:2px}' +
    '#kontur-help .kh-txt{padding:12px 14px 12px;display:flex;flex-direction:column;gap:3px;flex:1}' +
    '#kontur-help .kh-txt b{font-size:15.5px;line-height:1.25}#kontur-help .kh-txt span{font-size:13.5px;color:#4f5d6b;line-height:1.4}' +
    '#kontur-help details{margin-top:auto;padding-top:6px}#kontur-help summary{cursor:pointer;color:#d96e1c;font-size:13px;font-weight:600;list-style:none}' +
    '#kontur-help summary::-webkit-details-marker{display:none}#kontur-help summary::after{content:" ›";display:inline-block;transition:transform .15s}' +
    '#kontur-help details[open] summary::after{transform:rotate(90deg)}' +
    '#kontur-help details ul{margin:8px 0 0;padding-left:18px;font-size:13px;color:#4f5d6b;line-height:1.45}#kontur-help details li{margin:3px 0}' +
    '#kontur-help .kh-tgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}' +
    '#kontur-help .kh-t{display:flex;gap:12px;align-items:flex-start;background:#fff;border:1px solid #e7dfd3;border-radius:12px;padding:12px 14px}' +
    '#kontur-help .kh-t i{flex:none;width:40px;height:40px;border-radius:10px;background:#faf6ef;display:grid;place-items:center}' +
    '#kontur-help .kh-t i svg{width:22px;height:22px}#kontur-help .kh-t b{display:block;font-size:14.5px}#kontur-help .kh-t span{display:block;font-size:13px;color:#4f5d6b;line-height:1.4;margin-top:2px}' +
    '#kontur-help .kh-foot{margin-top:16px;font-size:12.5px;color:#7a8794}';


  /* ---------- поиск по справке (для чата) ---------- */
  var KEYS = {
    'Откройте «Начать сборку»': 'начать сборка открыть главная начало работа где пароль войти сборщик экран',
    'Считайте свой личный QR': 'qr куар кюар личный карточка имя привязать назначить сканер мой свой',
    'Сканируйте стикер отправления': 'стикер этикетка наклейка штрихкод код сканировать артикул wb вб поле',
    'Смотрите на результат': 'результат зачтен упаковано проверка ошибка красный зеленый уже зачтен нет в листах несколько строк повтор',
    'Окно сборки — на переднем плане': 'окно свернул перестал не сканирует не принимает другое окно вернитесь активный',
    'Передать сканер': 'передать сменить поменять другой сотрудник отдать сканер чужой',
    'Считать QR заново, если…': 'заново снова утро новый день перезапуск usb порт отключили слетел',
    'Войдите в аккаунт': 'вход войти логин пароль аккаунт кабинет заблокирован попытки',
    'Загрузите листы подбора': 'лист листы загрузить загрузка подбор папка путь excel xlsx файл добавить',
    'Отделы — определяются сами': 'отдел без отдела назначить определить память карандаш изменить',
    'Все поставки: перенос и удаление': 'поставка перенести перенос удалить удаление все поставки',
    'Что на экране упаковки': 'экран плитки итоги фильтр поиск строка цифры звук динамик меню полоска',
    'Долг': 'долг долги вчера прошлые смены недоупаковано закрыть',
    'История и акт брака': 'история акт брак претензия кто упаковал когда найти стикер',
    'Смена': 'смена дата открыть закрыть завершить новая 23:59 день',
    'Доступ и полномочия': 'доступ полномочия права галочки сотрудник добавить пароль роль менеджер',
    'Сканеры и личные QR': 'сканеры подключить пк выпустить qr напечатать карточка отозвать модуль',
    'Замечания и отмена скана': 'замечания проверка проверить все отменить скан отмена ошибочный',
    'Статистика и премии': 'статистика премия ставка деньги зарплата доля csv период сборщики',
    'Удалить все долги': 'удалить долги очистить',
    'Итог смены': 'итог скачать выгрузка csv отчет excel'
  };
  var SYN = {'кюар': 'qr', 'куар': 'qr', 'кьюар': 'qr', 'qrкод': 'qr', 'штрих': 'стикер', 'штрихкод': 'стикер', 'этикетк': 'стикер', 'наклейк': 'стикер', 'вб': 'wb', 'вайлдберриз': 'wb', 'пасс': 'пароль', 'логин': 'вход', 'эксель': 'excel', 'зарплат': 'прем', 'деньг': 'прем', 'бонус': 'прем', 'поменя': 'измен', 'смени': 'измен', 'сменит': 'измен', 'забыл': 'парол'};
  var STOP = ' и в во на не что как где это а но или ли то же ж по с со к ко у о об от до за из для мне меня я мы вы он она они его ее их мой моя мои наш нужно надо можно ли бы был была было быть есть почему зачем когда который какой какая какие так там тут здесь все всё уже еще ещё очень просто если чтобы '.split(' ');
  function stem(w) { w = w.replace(/ё/g, 'е'); for (var k in SYN) if (w.indexOf(k) === 0) return SYN[k]; return w.length > 5 ? w.slice(0, 5) : w; }
  var STOPSET = {}; STOP.forEach(function (w) { if (w) STOPSET[w] = 1; });
  function words(text) { return String(text || '').toLowerCase().replace(/ё/g, 'е').split(/[^a-zа-я0-9]+/).filter(function (w) { return /^(qr|wb|пк)$/.test(w) || (w.length > 1 && !STOPSET[w]); }).map(stem); }
  var INDEX = null;
  function buildIndex() {
    INDEX = [];
    ROLES.forEach(function (r) { r.cards.forEach(function (c, i) { INDEX.push({kind: 'card', role: r, n: i + 1, c: c, w: [[words(c.t + ' ' + (KEYS[c.t] || '')), 3], [words(c.s), 2], [words((c.more || []).join(' ')), 1]]}); }); });
    TROUBLE.forEach(function (x) { INDEX.push({kind: 'trouble', c: x, w: [[words(x.t), 3], [words(x.s), 2]]}); });
  }
  function search(q, role) {
    if (!INDEX) buildIndex();
    var qw = words(q); if (!qw.length) return [];
    var list = INDEX.map(function (e) {
      var score = 0, hit = 0;
      qw.forEach(function (w) { var best = 0; e.w.forEach(function (pair) { if (pair[0].indexOf(w) !== -1) best = Math.max(best, pair[1]); }); if (best) { hit++; score += best; } });
      if (e.kind === 'card' && e.role.id === role) score += .5;
      return {e: e, score: hit ? score * (.5 + .5 * hit / qw.length) : 0};
    }).filter(function (x) { return x.score >= 2; }).sort(function (a, b) { return b.score - a.score; });
    var top = list.length ? list[0].score : 0;
    return list.filter(function (x) { return x.score >= top * .6; }).slice(0, 3).map(function (x) { return x.e; });
  }
  /* ---------- v86: чат (ответ из справки или руководитель) ---------- */
  var DEV_KEY = 'kontur-q-device', device = null;
  function getDevice() {
    if (device) return device;
    try { device = localStorage.getItem(DEV_KEY); } catch (e) {}
    if (!device || !/^[a-f0-9]{32}$/.test(device)) {
      device = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
      try { localStorage.setItem(DEV_KEY, device); } catch (e) {}
    }
    return device;
  }
  function chatApi(qs, body) {
    return fetch('/api/kontur-chat' + (qs || ''), body ? {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)} : {cache: 'no-store'})
      .then(function (r) { return r.json().then(function (d) { if (!r.ok || d.error) throw Error(d.error || 'Ошибка'); return d; }); });
  }
  function hm(iso) { try { return new Date(iso).toLocaleTimeString('ru-RU', {timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit'}); } catch (e) { return ''; } }
  function dmhm(iso) { try { return new Date(iso).toLocaleString('ru-RU', {timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}); } catch (e) { return ''; } }
  function bubble(kind, html, at) { var b = h('div', 'kh-b kh-' + kind, html); if (at) b.appendChild(h('time', null, hm(at))); return b; }
  function chatShell(title) {
    var wrap = h('section', 'kh-chat');
    wrap.appendChild(h('div', 'kh-chat-title', title));
    var feed = h('div', 'kh-feed'); wrap.appendChild(feed);
    var form = h('form', 'kh-input'), input = h('input'), send = h('button', null, '➤');
    input.placeholder = 'Сообщение'; input.maxLength = 1000; input.setAttribute('aria-label', 'Сообщение'); send.type = 'submit'; send.title = 'Отправить';
    form.appendChild(input); form.appendChild(send); wrap.appendChild(form);
    return {wrap: wrap, feed: feed, form: form, input: input, send: send, down: function () { feed.scrollTop = feed.scrollHeight; }};
  }
  /* сборщик / менеджер ШК: чат с помощником и руководителем */
  function buildChat(root, roleNow, openCard) {
    var ui = chatShell('Чат'), seen = {}, pending = null, name = '';
    try { name = localStorage.getItem('kontur-q-name') || ''; } catch (e) {}
    ui.feed.appendChild(bubble('bot', 'Спросите, как что-то сделать в программе. Если не найду ответ — передам руководителю.'));
    function addServer(list) {
      list.forEach(function (m) {
        if (seen[m.id]) return; seen[m.id] = 1;
        ui.feed.appendChild(m.from === 'manager' ? bubble('mgr', '<small>' + esc(m.author) + '</small>' + esc(m.text), m.at) : bubble('me', esc(m.text) + '<small class="kh-to">руководителю</small>', m.at));
      });
    }
    function load(markSeen) {
      return chatApi('?device=' + getDevice()).then(function (d) {
        var before = ui.feed.childElementCount; addServer(d.messages); if (ui.feed.childElementCount !== before) ui.down();
        if (d.unseen && markSeen) chatApi('', {action: 'seen', device: getDevice()}).then(function () { if (window.konturQuestionsPoll) window.konturQuestionsPoll(); }).catch(function () {});
      }).catch(function () {});
    }
    function toManager(text, mine) {
      if (!name) { pending = [text, mine]; ui.feed.appendChild(bubble('bot', 'Как вас зовут? Напишите имя и фамилию — руководитель увидит, кто спрашивает.')); ui.down(); ui.input.focus(); return; }
      chatApi('', {action: 'send', device: getDevice(), author: name, text: text}).then(function (d) {
        seen[d.id] = 1;
        if (mine) { mine.appendChild(h('small', 'kh-to', 'руководителю')); mine.appendChild(h('time', null, hm(d.at))); }
        ui.feed.appendChild(bubble('bot', 'Передал руководителю. Ответ придёт сюда.')); ui.down();
      }).catch(function (e) { ui.feed.appendChild(bubble('bot kh-err', esc(e.message))); ui.down(); });
    }
    function answer(q, mine) {
      var found = search(q, roleNow())[0], b;
      if (found) {
        var c = found.c;
        b = bubble('bot', '<b>' + esc(c.t) + '</b>' + esc(c.s));
        var row = h('div', 'kh-chips'), open = h('button', 'kh-chip', 'Открыть в справке'), ask = h('button', 'kh-chip', 'Спросить руководителя');
        open.type = ask.type = 'button';
        open.onclick = function () { openCard(found); };
        ask.onclick = function () { row.remove(); toManager(q, mine); };
        row.appendChild(open); row.appendChild(ask); b.appendChild(row);
      } else {
        b = bubble('bot', 'В справке ответа нет.');
        var r2 = h('div', 'kh-chips'), a2 = h('button', 'kh-chip', 'Спросить руководителя'); a2.type = 'button';
        a2.onclick = function () { r2.remove(); toManager(q, mine); };
        r2.appendChild(a2); b.appendChild(r2);
      }
      ui.feed.appendChild(b); ui.down();
    }
    ui.form.onsubmit = function (ev) {
      ev.preventDefault(); var text = ui.input.value.trim(); if (!text) return; ui.input.value = '';
      if (pending) {
        name = text.slice(0, 60); try { localStorage.setItem('kontur-q-name', name); } catch (e) {}
        ui.feed.appendChild(bubble('me', esc(text))); var p = pending; pending = null; toManager(p[0], p[1]); return;
      }
      var mine = bubble('me', esc(text)); ui.feed.appendChild(mine); ui.down(); answer(text, mine);
    };
    root.appendChild(ui.wrap);
    load(true);
    var timer = setInterval(function () { if (!document.body.contains(ui.wrap)) { clearInterval(timer); return; } load(true); }, 15000);
  }
  /* руководитель: переписка со сборщиками */
  function buildManagerChat(root) {
    var ui = chatShell('Чат со сборщиками'), list = h('div', 'kh-threads'), active = null, seen = {};
    ui.wrap.classList.add('kh-mgrchat');
    var body = h('div', 'kh-mgr-body'); ui.wrap.insertBefore(body, ui.feed); body.appendChild(list);
    var right = h('div', 'kh-mgr-right'); body.appendChild(right); right.appendChild(ui.feed); right.appendChild(ui.form);
    function loadThreads() {
      return chatApi('?threads=1').then(function (d) {
        list.innerHTML = '';
        if (!d.threads.length) { list.appendChild(h('p', 'kh-empty', 'Сообщений пока нет')); ui.form.hidden = true; return; }
        if (!active) active = d.threads[0].thread;
        d.threads.forEach(function (t) {
          var b = h('button', 'kh-th' + (t.thread === active ? ' on' : ''), (window.konturAvatar ? window.konturAvatar(t.author || '?').outerHTML : '') + '<b>' + esc(t.author || 'Без имени') + '</b><span>' + esc((t.lastFrom === 'manager' ? 'Вы: ' : '') + t.last) + '</span>' + (t.unread && t.thread !== active ? '<em>' + t.unread + '</em>' : ''));
          b.type = 'button'; b.onclick = function () { active = t.thread; seen = {}; ui.feed.innerHTML = ''; loadThreads(); loadFeed(); };
          list.appendChild(b);
        });
        ui.form.hidden = false;
      }).catch(function () { ui.wrap.remove(); });
    }
    function loadFeed() {
      if (!active) return Promise.resolve();
      var t = active;
      return chatApi('?thread=' + t).then(function (d) {
        if (t !== active) return; var before = ui.feed.childElementCount;
        d.messages.forEach(function (m) { if (seen[m.id]) return; seen[m.id] = 1; ui.feed.appendChild(m.from === 'manager' ? bubble('me', esc(m.text), m.at) : bubble('mgr', '<small>' + (window.konturAvatar ? window.konturAvatar(m.author || '?', 'kp-ava-s').outerHTML : '') + esc(m.author) + ' · ' + dmhm(m.at).slice(0, 5) + '</small>' + esc(m.text), m.at)); });
        if (ui.feed.childElementCount !== before) ui.down();
        if (window.konturQuestionsPoll) window.konturQuestionsPoll();
      }).catch(function () {});
    }
    ui.form.onsubmit = function (ev) {
      ev.preventDefault(); var text = ui.input.value.trim(); if (!text || !active) return; ui.send.disabled = true;
      chatApi('', {action: 'reply', thread: active, text: text}).then(function () { ui.input.value = ''; return loadFeed().then(loadThreads); })
        .catch(function (e) { ui.feed.appendChild(bubble('bot kh-err', esc(e.message))); ui.down(); }).then(function () { ui.send.disabled = false; });
    };
    root.appendChild(ui.wrap);
    loadThreads().then(loadFeed);
    var timer = setInterval(function () { if (!document.body.contains(ui.wrap)) { clearInterval(timer); return; } loadThreads(); loadFeed(); }, 15000);
  }
  css += '#kontur-help .kh-chat{background:#fff;border:1px solid #e7dfd3;border-radius:14px;margin:0 0 16px;overflow:hidden;max-width:760px}' +
    '#kontur-help .kh-chat-title{padding:10px 14px;font-weight:800;font-size:15px;border-bottom:1px solid #f0ebe3}' +
    '#kontur-help .kh-feed{height:300px;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:8px;background:#faf6ef}' +
    '#kontur-help .kh-b{max-width:78%;padding:8px 12px 6px;border-radius:14px;font-size:14px;line-height:1.4;white-space:pre-wrap;word-break:break-word}' +
    '#kontur-help .kh-b time{display:block;text-align:right;font-size:11px;opacity:.6;margin-top:2px}' +
    '#kontur-help .kh-b small{display:block;font-size:11.5px;font-weight:700;opacity:.75;margin-bottom:1px}#kontur-help .kh-b small.kh-to{display:inline;font-weight:500;margin-left:8px}' +
    '#kontur-help .kh-b b{display:block}' +
    '#kontur-help .kh-me{align-self:flex-end;background:#17324f;color:#fff;border-bottom-right-radius:4px}' +
    '#kontur-help .kh-bot{align-self:flex-start;background:#fff;border:1px solid #ece6dc;border-bottom-left-radius:4px}' +
    '#kontur-help .kh-mgr{align-self:flex-start;background:#e6f3ec;color:#17324f;border-bottom-left-radius:4px}' +
    '#kontur-help .kh-err{color:#a42c2c}' +
    '#kontur-help .kh-chips{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 2px}' +
    '#kontur-help .kh-chip{font:inherit;font-size:13px;font-weight:600;border:1px solid #e8c3a3;background:#fff4ea;color:#b5560f;border-radius:999px;padding:4px 11px;cursor:pointer}' +
    '#kontur-help .kh-input{display:flex;gap:8px;padding:10px;border-top:1px solid #f0ebe3}' +
    '#kontur-help .kh-input input{flex:1;min-width:0;font:inherit;font-size:14px;border:1px solid #cfd8e3;border-radius:999px;padding:9px 14px;color:#17324f}' +
    '#kontur-help .kh-input input:focus{outline:2px solid #f3c79f;border-color:#ee7c24}' +
    '#kontur-help .kh-input button{width:40px;height:40px;border-radius:50%;border:0;background:#ee7c24;color:#fff;font-size:16px;cursor:pointer}' +
    '#kontur-help .kh-input button:disabled{opacity:.5}' +
    '#kontur-help .kh-mgrchat{max-width:980px}#kontur-help .kh-mgr-body{display:grid;grid-template-columns:240px minmax(0,1fr)}' +
    '#kontur-help .kh-mgr-right{display:flex;flex-direction:column;min-width:0}#kontur-help .kh-mgr-right .kh-feed{height:320px}' +
    '#kontur-help .kh-threads{border-right:1px solid #f0ebe3;max-height:381px;overflow-y:auto}' +
    '#kontur-help .kh-th{display:block;width:100%;text-align:left;font:inherit;border:0;border-bottom:1px solid #f3eee7;background:#fff;padding:9px 12px;cursor:pointer;position:relative;color:#17324f}' +
    '#kontur-help .kh-th.on{background:#fff4ea}#kontur-help .kh-th b{display:block;font-size:14px}#kontur-help .kh-th span{display:block;font-size:12.5px;color:#7a8794;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:24px}' +
    '#kontur-help .kh-th .kp-ava{float:left;margin:2px 10px 0 0}#kontur-help .kh-th em{position:absolute;right:10px;top:12px;font-style:normal;background:#ee7c24;color:#fff;border-radius:999px;font-size:11px;font-weight:700;padding:1px 7px}' +
    '#kontur-help .kh-empty{color:#7a8794;font-size:13.5px;padding:12px}' +
    '#kontur-help .kh-card.kh-flash{box-shadow:0 0 0 3px #ee7c24;transition:box-shadow .3s}' +
    '@media (max-width:700px){#kontur-help .kh-mgr-body{grid-template-columns:1fr}#kontur-help .kh-threads{border-right:0;max-height:160px}}';

  /* ---------- сборка ---------- */
  function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  var current = null;
  try { current = localStorage.getItem('kontur-help-role'); } catch (e) {}
  function build(root) {
    root.innerHTML = '';
    var head = h('div', 'kh-head');
    head.appendChild(h('div', null, '<small>Справка' + (version ? ' · версия ' + esc(version) : '') + '</small><h2>Как работать в «Контуре»</h2>'));
    root.appendChild(head);
    function openCard(e) {
      if (e.kind === 'trouble') { show('trouble'); body.scrollIntoView({behavior: 'smooth', block: 'start'}); return; }
      show(e.role.id); var el = body.querySelectorAll('.kh-card')[e.n - 1];
      if (el) { el.scrollIntoView({behavior: 'smooth', block: 'center'}); el.classList.add('kh-flash'); setTimeout(function () { el.classList.remove('kh-flash'); }, 1600); }
    }
    if (isManager) buildManagerChat(root); else buildChat(root, function () { return current || defaultRole; }, openCard);
    var tabs = h('div', 'kh-tabs'); tabs.setAttribute('role', 'tablist');
    var body = h('div', 'kh-body');
    var all = ROLES.map(function (r) { return {id: r.id, name: r.name, sub: r.sub}; }).concat([{id: 'trouble', name: 'Если не работает', sub: TROUBLE.length + ' частых случаев'}]);
    all.forEach(function (r) {
      var b = h('button', 'kh-tab' + (r.id === 'trouble' ? ' kh-trouble' : ''), '<b>' + esc(r.name) + '</b><span>' + esc(r.sub) + '</span>');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('data-id', r.id);
      b.onclick = function () { show(r.id); try { localStorage.setItem('kontur-help-role', r.id); } catch (e) {} };
      tabs.appendChild(b);
    });
    root.appendChild(tabs); root.appendChild(body);
    root.appendChild(h('p', 'kh-foot', 'Схемы условные: имена и числа на них — для примера.'));
    function show(id) {
      current = id;
      tabs.querySelectorAll('.kh-tab').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-id') === id ? 'true' : 'false'); });
      body.innerHTML = '';
      if (id === 'trouble') {
        var g = h('div', 'kh-tgrid');
        TROUBLE.forEach(function (x) { g.appendChild(h('div', 'kh-t', '<i>' + x.i + '</i><div><b>' + esc(x.t) + '</b><span>' + esc(x.s) + '</span></div>')); });
        body.appendChild(g); return;
      }
      var role = ROLES.filter(function (r) { return r.id === id; })[0] || ROLES[0], grid = h('div', 'kh-grid');
      role.cards.forEach(function (c, i) {
        var card = h('article', 'kh-card');
        card.appendChild(h('div', 'kh-pic', c.p));
        var tx = h('div', 'kh-txt', '<b><i class="kh-n">' + (i + 1) + '</i>' + esc(c.t) + '</b><span>' + esc(c.s) + '</span>');
        if (c.more && c.more.length) tx.appendChild(h('details', null, '<summary>Подробнее</summary><ul>' + c.more.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>'));
        card.appendChild(tx); grid.appendChild(card);
      });
      body.appendChild(grid);
    }
    show(current || defaultRole);
  }
  var defaultRole = 'packer', isManager = false;
  function detectRole() {
    if (new URLSearchParams(location.search).has('station')) return Promise.resolve('packer');
    return fetch('/api/auth', {cache: 'no-store'}).then(function (r) { return r.json(); }).then(function (d) {
      var role = d && d.account ? d.account.role : ''; isManager = role === 'manager'; return role === 'manager' ? 'boss' : role === 'barcode_manager' ? 'mgr' : 'packer';
    }).catch(function () { return 'packer'; });
  }
  var style = document.createElement('style'); style.id = 'kontur-help-css'; style.textContent = css; document.head.appendChild(style);
  var ready = detectRole().then(function (r) { defaultRole = r; });
  window.konturHelpMount = function () {
    var host = document.querySelector('.packing-help'); if (!host) return;
    if (host.querySelector('#kontur-help')) { host.classList.add('kh-on'); return; }
    var root = document.createElement('div'); root.id = 'kontur-help';
    host.appendChild(root); host.classList.add('kh-on');
    ready.then(function () { build(root); });
  };
  window.konturHelpMount();
})();
