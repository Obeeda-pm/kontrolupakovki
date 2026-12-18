/* Контур: доработки страницы (версия 81): таблица «По сборщикам» с премией, возврат в исходный отдел после переноса поставки,
   положение списка смен, номер версии в меню.
   Таблица «По сборщикам» (версия 77).
   Строится из тех же данных, что загрузила вкладка (тот же период): одна строка на человека,
   отделы — метками, премия — последней колонкой. Дни и роль — с /api/kontur-people, ставка — с /api/bonus-rate.
   Исходная таблица скрывается, только когда новая отрисовалась; при любой ошибке остаётся исходная. */
import {wbSearch,scanParts} from './wb-links-11113.js';
(function () {
  if (window.__konturBonus) return; window.__konturBonus = true;
  var version = new URL(import.meta.url).searchParams.get('v');
  var stats = null, rate = null, role = null, saving = false, message = '';
  var people = {key: '', data: null, loading: false};
  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var p = origFetch(input, init);
    try { watchMove(input, init, p); } catch (e) {}
    try {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      if (u.indexOf('/api/auth') !== -1 && init && init.method === 'POST') {
        p.then(function(r){ if (r.ok) loadRole(); }).catch(function(){});
      }
      if (u.indexOf('/api/packing') !== -1 && u.indexOf('section=statistics') !== -1) {
        p.then(function (r) { if (r.ok) r.clone().json().then(function (d) { if (d && Array.isArray(d.employees)) { stats = d; loadPeople(); schedule(); } }).catch(function () {}); }).catch(function () {});
      }
    } catch (e) {}
    return p;
  };
  function loadRate() {
    if (role !== 'manager') return Promise.resolve();
    return origFetch('/api/bonus-rate', {cache: 'no-store'}).then(function (r) { return r.json(); })
      .then(function (d) { rate = Number(d.rate) || 0; schedule(); }).catch(function () { rate = 0; schedule(); });
  }
  function loadRole() {
    if (new URLSearchParams(location.search).has('station')) { role = 'station'; return; }
    origFetch('/api/auth', {cache: 'no-store'}).then(function (r) { return r.json(); })
      .then(function (d) { role = d && d.account ? d.account.role : null; loadRate(); schedule(); if (window.konturQuestionsPoll) window.konturQuestionsPoll(); }).catch(function () {});
  }
  function loadPeople() {
    if (!stats) return;
    // Undo changes active days and the first/last timestamp without changing attempts.
    var key = JSON.stringify([stats.from,stats.to,stats.employees.map(function (e) {
      return [e.id,e.name,e.department,e.packed,e.debt,e.active_days,e.first_scan,e.last_scan];
    })]);
    if (people.key === key && (people.data || people.loading)) return;
    people = {key: key, data: null, loading: true};
    origFetch('/api/kontur-people?from=' + encodeURIComponent(stats.from) + '&to=' + encodeURIComponent(stats.to), {cache: 'no-store'})
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (people.key !== key) return; people.loading = false; people.data = d && Array.isArray(d.people) ? d.people : []; schedule(); })
      .catch(function () { if (people.key !== key) return; people.loading = false; people.data = []; schedule(); });
  }


  /* v81: после переноса поставки — вернуться в отдел, откуда переносили (например, «Без отдела»), на следующую поставку */
  function activeDepartment() {
    var b = document.querySelector('.department-strip button.active strong, .department-strip button[aria-pressed="true"] strong');
    return b ? b.textContent.trim() : '';
  }
  function departmentButton(name) {
    var list = document.querySelectorAll('.department-strip button');
    for (var i = 0; i < list.length; i++) { var st = list[i].querySelector('strong'); if (st && st.textContent.trim() === name) return list[i]; }
    return null;
  }
  function watchMove(input, init) {
    var u = typeof input === 'string' ? input : (input && input.url) || '';
    if (u.indexOf('/api/packing') === -1 || !init || String(init.method || 'GET').toUpperCase() !== 'POST' || typeof init.body !== 'string') return;
    var body; try { body = JSON.parse(init.body); } catch (e) { return; }
    if (!body || body.action !== 'move_supply') return;
    var from = activeDepartment(), to = String(body.department || '');
    if (!from || !to || from === to) return;
    var p = arguments[2];
    p.then(function (r) {
      if (!r.ok) return;
      var started = Date.now();
      (function wait() {
        // программа сама переключается в отдел назначения — дожидаемся этого и возвращаемся
        if (activeDepartment() === to || Date.now() - started > 2500) {
          var btn = departmentButton(from);
          if (btn && !btn.classList.contains('active')) btn.click();
          return;
        }
        setTimeout(wait, 60);
      })();
    }).catch(function () {});
  }

  /* v81: выпадающий список смен (дата) открывается без координат и уезжает за экран — ставим его под кнопку */
  function fixSelectPosition() {
    var contents = document.querySelectorAll('[data-slot=select-content]');
    for (var i = 0; i < contents.length; i++) {
      var wrap = contents[i].parentElement;
      if (!wrap || wrap.style.position !== 'fixed' || wrap.style.top || wrap.style.transform || wrap.getAttribute('data-kontur-placed')) continue;
      var trigger = document.querySelector('[data-slot=select-trigger][data-state=open]');
      if (!trigger) continue;
      var r = trigger.getBoundingClientRect();
      var below = window.innerHeight - r.bottom - 12;
      wrap.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 260)) + 'px';
      wrap.style.minWidth = Math.max(r.width, 220) + 'px';
      if (below >= 160) { wrap.style.top = (r.bottom + 4) + 'px'; wrap.style.maxHeight = below + 'px'; }
      else { wrap.style.bottom = (window.innerHeight - r.top + 4) + 'px'; wrap.style.maxHeight = (r.top - 12) + 'px'; }
      wrap.setAttribute('data-kontur-placed', '1');
    }
  }

  /* v81: номер версии в левом меню (раньше там было зашито «v74») */
  // The v101 module embeds the workspace with the fixed release=62 query.
  // Newer versions handle notifications directly in the Windows app.
  var oldStation = location.pathname === '/packing-workspace' &&
    new URLSearchParams(location.search).get('release') === '62';
  function markVersion() {
    if (!version || !/^(?:\d+\.\d+\.\d+:)?\d+$/.test(version)) return;
    var side = document.querySelector('.center-sidebar');
    if (side && side.getAttribute('data-kontur-version') !== version) side.setAttribute('data-kontur-version', version);
    if (oldStation && !document.getElementById('workplace-upgrade')) {
      var heading = document.querySelector('.workspace-header .heading-row');
      if (!heading) return;
      var link = document.createElement('a');
      link.id = 'workplace-upgrade';
      link.href = '/install';
      link.target = '_blank';
      link.rel = 'noopener';
      link.style.cssText = 'background:#ffe5cb;color:#783808;padding:8px 12px;border-radius:8px;font-size:14px;font-weight:600';
      link.textContent = 'Обновите модуль сборки до версии ' + version;
      heading.appendChild(link);
    }
  }
  var num = function (v) { return Number(v || 0).toLocaleString('ru-RU'); };
  var rub = function (v) { return Number(v || 0).toLocaleString('ru-RU', {minimumFractionDigits: 0, maximumFractionDigits: 2}) + ' ₽'; };
  var pct = function (a, b) { return b ? (100 * a / b).toLocaleString('ru-RU', {maximumFractionDigits: 1}) + '%' : '—'; };
  var TZ = 'Europe/Moscow';
  var hm = function (iso) { try { return new Date(iso).toLocaleTimeString('ru-RU', {timeZone: TZ, hour: '2-digit', minute: '2-digit'}); } catch (e) { return ''; } };
  var dm = function (iso) { try { return new Date(iso).toLocaleDateString('ru-RU', {timeZone: TZ, day: '2-digit', month: '2-digit'}); } catch (e) { return ''; } };
  var plural = function (n, one, few, many) { var a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b > 1 && b < 5 ? few : b === 1 ? one : many; };
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'text') n.textContent = attrs[k]; else if (k === 'style') n.style.cssText = attrs[k]; else n.setAttribute(k, attrs[k]); }
    (children || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }

  function rows() {
    var by = new Map(), extra = new Map();
    (people.data || []).forEach(function (p) { extra.set(p.id == null ? 'none' : String(p.id), p); });
    (stats.employees || []).forEach(function (e) {
      var key = e.id == null ? 'none' : String(e.id);
      var r = by.get(key) || {id: e.id, name: e.name, deps: [], items: 0, debt: 0, review: 0, resolved: 0, undone: 0, days: 0, first: null, last: null};
      var items = Number(e.packed || 0) + Number(e.debt || 0);
      r.bonusCents = (r.bonusCents || 0) + Number(e.bonus_cents || 0);
      r.items += items; r.debt += Number(e.debt || 0); r.review += Number(e.review || 0); r.resolved += Number(e.resolved || 0); r.undone += Number(e.undone || 0);
      r.days = Math.max(r.days, Number(e.active_days || 0));
      if (e.first_scan && (!r.first || e.first_scan < r.first)) r.first = e.first_scan;
      if (e.last_scan && (!r.last || e.last_scan > r.last)) r.last = e.last_scan;
      if (items > 0) r.deps.push({name: e.department, count: items});
      by.set(key, r);
    });
    var list = Array.from(by.entries()).map(function (kv) {
      var r = kv[1], x = extra.get(kv[0]);
      if (x) { r.role = x.role; r.days = Number(x.active_days || 0); r.first = x.first_scan || r.first; r.last = x.last_scan || r.last; }
      r.deps.sort(function (a, b) { return b.count - a.count || String(a.name).localeCompare(String(b.name), 'ru'); });
      return r;
    });
    return list.sort(function (a, b) { return b.items - a.items || String(a.name).localeCompare(String(b.name), 'ru'); });
  }
  function timeText(r) {
    if (!r.first || !r.last) return '—';
    if (stats.from === stats.to || dm(r.first) === dm(r.last)) return hm(r.first) + ' – ' + hm(r.last);
    return dm(r.first) + ' ' + hm(r.first) + ' – ' + dm(r.last) + ' ' + hm(r.last);
  }
  var roleLabel = {manager: 'Руководитель', barcode_manager: 'Менеджер ШК'};

  /* v95: цвета отделов, кольцевая диаграмма долей, медали */
  var KD = {'ДТФ печать':'#e56f8b','Интерьерная печать':'#37a2bf','Латексная печать':'#88ad39','Сублимационная печать':'#2ec4b6','Сувенирная печать':'#a77bf3','УФ печать':'#db9e37','Широкоформатная печать':'#ee7c24','Полиграфия': '#4f8df5', 'Акрил': '#a77bf3', 'Ткань': '#2ec4b6', 'Баннеры': '#ee7c24', 'Стенды': '#4fbf6f', 'Без отдела': '#9aa4ae'};
  var PAL = ['#ee7c24', '#4f8df5', '#2ec4b6', '#a77bf3', '#4fbf6f', '#f2c14e', '#e86a8a', '#7aa6c2'];
  function donut(list, total) {
    var NS = 'http://www.w3.org/2000/svg', R = 54, C = 2 * Math.PI * R, top = list.slice(0, 7), rest = list.slice(7).reduce(function (s, r) { return s + r.items; }, 0);
    var parts = top.map(function (r, i) { return {name: r.name || 'Без имени', v: r.items, c: PAL[i % PAL.length], medal: i < 3 && r.items > 0 ? ['🥇', '🥈', '🥉'][i] : ''}; });
    if (rest > 0) parts.push({name: 'Остальные', v: rest, c: '#9aa4ae', medal: ''});
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 140 140'); svg.setAttribute('class', 'kp-donut-svg');
    var bg = document.createElementNS(NS, 'circle'); bg.setAttribute('cx', 70); bg.setAttribute('cy', 70); bg.setAttribute('r', R); bg.setAttribute('class', 'kp-donut-bg'); svg.appendChild(bg);
    var off = 0;
    parts.forEach(function (p, i) {
      if (!total || !p.v) return;
      var len = p.v / total * C, c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', 70); c.setAttribute('cy', 70); c.setAttribute('r', R); c.setAttribute('fill', 'none'); c.setAttribute('stroke', p.c); c.setAttribute('stroke-width', 18);
      c.setAttribute('stroke-dasharray', Math.max(0, len - 1.5) + ' ' + (C - Math.max(0, len - 1.5))); c.setAttribute('stroke-dashoffset', String(-off)); c.setAttribute('transform', 'rotate(-90 70 70)');
      c.setAttribute('class', 'kp-seg'); c.style.animationDelay = (i * 0.08) + 's'; svg.appendChild(c); off += len;
    });
    var t1 = document.createElementNS(NS, 'text'); t1.setAttribute('x', 70); t1.setAttribute('y', 68); t1.setAttribute('class', 'kp-donut-num'); t1.textContent = num(total); svg.appendChild(t1);
    var t2 = document.createElementNS(NS, 'text'); t2.setAttribute('x', 70); t2.setAttribute('y', 86); t2.setAttribute('class', 'kp-donut-cap'); t2.textContent = 'зачтено'; svg.appendChild(t2);
    var legend = el('div', {'class': 'kp-legend'}, parts.map(function (p) {
      return el('div', null, [el('i', {style: 'background:' + p.c}), el('span', {text: (p.medal ? p.medal + ' ' : '') + p.name}), el('b', {text: num(p.v)}), el('small', {text: pct(p.v, total)})]);
    }));
    return el('div', {'class': 'kp-donut'}, [svg, el('div', null, [el('h4', {text: 'Доля каждого в общем результате'}), legend])]);
  }
  function daysChart() {
    var host = document.querySelector('.stats-days'); if (!host || !stats || !Array.isArray(stats.days)) return;
    var sig = JSON.stringify(stats.days.map(function (d) { return [d.date, d.packed, d.debt]; }));
    var cur = document.getElementById('kp-days');
    if (cur && cur.parentNode === host && cur.getAttribute('data-sig') === sig) return;
    if (cur) cur.remove();
    host.setAttribute('data-kp-chart', '');
    var days = stats.days.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    var box = el('div', {id: 'kp-days', 'data-sig': sig});
    if (!days.length) { box.appendChild(el('p', {'class': 'kp-muted', text: 'За выбранный период данных нет.'})); host.insertBefore(box, host.firstChild); return; }
    var NS = 'http://www.w3.org/2000/svg', n = days.length, W = Math.max(n * 30, Math.round((host.clientWidth || 900) - 4)), H = 230, top = 24, bottom = 34, left = 8;
    var max = Math.max(1, Math.max.apply(null, days.map(function (d) { return Number(d.packed || 0) + Number(d.debt || 0); })));
    var step = (W - left * 2) / n, bw = Math.min(34, step * 0.62);
    var svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'kp-days-svg'); svg.style.width = W + 'px'; svg.style.height = H + 'px';
    for (var g = 0; g <= 4; g++) { var gy = top + (H - top - bottom) * g / 4, ln = document.createElementNS(NS, 'line'); ln.setAttribute('x1', 0); ln.setAttribute('x2', W); ln.setAttribute('y1', gy); ln.setAttribute('y2', gy); ln.setAttribute('class', 'kp-grid'); svg.appendChild(ln); }
    days.forEach(function (d, i) {
      var p = Number(d.packed || 0), db = Number(d.debt || 0), x = left + i * step + (step - bw) / 2, ph = (H - top - bottom) * p / max, dh = (H - top - bottom) * db / max, base = H - bottom;
      var gEl = document.createElementNS(NS, 'g'); gEl.setAttribute('class', 'kp-col'); gEl.style.animationDelay = (i * 0.03) + 's';
      var r1 = document.createElementNS(NS, 'rect'); r1.setAttribute('x', x); r1.setAttribute('y', base - ph); r1.setAttribute('width', bw); r1.setAttribute('height', Math.max(0, ph)); r1.setAttribute('rx', 3); r1.setAttribute('class', 'kp-col-p'); gEl.appendChild(r1);
      if (dh > 0) { var r2 = document.createElementNS(NS, 'rect'); r2.setAttribute('x', x); r2.setAttribute('y', base - ph - dh); r2.setAttribute('width', bw); r2.setAttribute('height', dh); r2.setAttribute('rx', 3); r2.setAttribute('class', 'kp-col-d'); gEl.appendChild(r2); }
      var v = document.createElementNS(NS, 'text'); v.setAttribute('x', x + bw / 2); v.setAttribute('y', base - ph - dh - 6); v.setAttribute('class', 'kp-col-v'); v.textContent = (p + db) ? num(p + db) : ''; gEl.appendChild(v);
      var lb = document.createElementNS(NS, 'text'); lb.setAttribute('x', x + bw / 2); lb.setAttribute('y', H - 12); lb.setAttribute('class', 'kp-col-l'); lb.textContent = String(d.date || '').slice(8, 10) + '.' + String(d.date || '').slice(5, 7); gEl.appendChild(lb);
      var tt = document.createElementNS(NS, 'title'); tt.textContent = String(d.date || '').split('-').reverse().join('.') + ': товары смен ' + num(p) + ', долги ' + num(db) + (d.review ? ', на проверке ' + num(d.review) : ''); gEl.appendChild(tt);
      svg.appendChild(gEl);
    });
    box.appendChild(el('div', {'class': 'kp-days-legend'}, [el('span', null, [el('i', {'class': 'kp-lp'}), document.createTextNode('товары смен')]), el('span', null, [el('i', {'class': 'kp-ld'}), document.createTextNode('закрытые долги')])]));
    box.appendChild(el('div', {'class': 'kp-days-scroll'}, [svg]));
    host.insertBefore(box, host.firstChild);
  }
  function paintDepts() {
    var list = document.querySelectorAll('.department-strip button');
    for (var i = 0; i < list.length; i++) { var s = list[i].querySelector('strong'), c = s && KD[s.textContent.trim()]; if (c && list[i].style.getPropertyValue('--kd') !== c) { list[i].style.setProperty('--kd', c); list[i].setAttribute('data-kd', ''); } }
    var hs = document.querySelectorAll('.stats-card-title h4');
    for (var j = 0; j < hs.length; j++) { var a = hs[j].closest('article'), k = KD[hs[j].textContent.trim()]; if (a && k && a.style.getPropertyValue('--kd') !== k) { a.style.setProperty('--kd', k); a.setAttribute('data-kd', ''); } }
  }
  /* v95: звуки сканеров модуля — разные для разных результатов (выключаются кнопкой звука программы) */
  var audio = null;
  function soundOn() { try { return localStorage.getItem('packing-sound') !== 'off'; } catch (e) { return true; } }
  function tone(seq, type) {
    if (!soundOn()) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') { audio.resume().catch(function () {}); if (audio.state === 'suspended') { audioHint(); return; } }
      seq.forEach(function (s) {
        var o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + s[1];
        o.type = type || 'sine'; o.frequency.value = s[0]; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(s[3] || 0.14, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + s[2]);
        o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + s[2] + 0.02);
      });
    } catch (e) {}
  }
  function audioHint() {
    if (document.getElementById('kp-audio-hint')) return;
    var h = document.createElement('button'); h.id = 'kp-audio-hint'; h.type = 'button'; h.textContent = '🔇 Нажмите, чтобы включить звук сканов';
    h.onclick = function () { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume().then(function () { tone([[1046, 0, 0.12]]); }); } catch (e) {} h.remove(); };
    document.body.appendChild(h);
  }
  var SOUNDS = {
    ok: function () { tone([[1046, 0, 0.11]]); },
    debt: function () { tone([[784, 0, 0.08], [1046, 0.09, 0.08], [1318, 0.18, 0.14]]); },
    info: function () { tone([[523, 0, 0.12, 0.1], [659, 0.13, 0.18, 0.1]]); },
    warn: function () { tone([[440, 0, 0.12], [440, 0.18, 0.12]], 'triangle'); },
    bad: function () { tone([[196, 0, 0.22, 0.12], [147, 0.26, 0.3, 0.12]], 'square'); }
  };
  /* v96: аватары-инициалы и подсказка «что упаковать следующим» */
  var AVA = ['#ee7c24', '#4f8df5', '#2ec4b6', '#a77bf3', '#4fbf6f', '#e86a8a', '#f2a93b', '#5aa9e6', '#c77dff', '#3fbf9f'];
  function initials(name) { var p = String(name || '').trim().split(/\s+/).filter(Boolean); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  function avaColor(name) { var h = 0, s = String(name || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return AVA[h % AVA.length]; }
  function avatar(name, cls) { var a = document.createElement('span'); a.className = 'kp-ava' + (cls ? ' ' + cls : ''); a.textContent = initials(name); a.style.background = avaColor(name); a.setAttribute('aria-hidden', 'true'); return a; }
  window.konturAvatar = avatar;
  function avatarsInCards() {
    var hs = document.querySelectorAll('.scanner-card69 h2');
    for (var i = 0; i < hs.length; i++) {
      var h = hs[i], a = h.querySelector('.kp-ava'), txt = '';
      for (var n = h.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) txt += n.nodeValue;
      txt = txt.trim(); var want = txt && txt !== 'Не назначен' ? initials(txt) : '';
      if (!want) { if (a) a.remove(); continue; }
      if (!a) { a = avatar(txt); h.insertBefore(a, h.firstChild); }
      else if (a.textContent !== want) { a.textContent = want; a.style.background = avaColor(txt); }
    }
  }
  var lastPacking = null;
  function nextHint() {
    var panel = document.querySelector('.data-panel'), cur = document.getElementById('kp-next');
    var open = document.querySelector('.shift-state68.open');
    if (!panel || !lastPacking || !Array.isArray(lastPacking.items) || !open) { if (cur) cur.remove(); return; }
    var dEl = document.querySelector('.department-strip button.active strong'), dept = dEl ? dEl.textContent.trim() : '';
    var curBtn = document.querySelector('.supply-list button.active'), curCode = curBtn && curBtn.querySelector('small') ? curBtn.querySelector('small').textContent.trim() : '';
    var by = {};
    lastPacking.items.forEach(function (it) {
      if (dept && it.department !== dept) return;
      var k = it.supply || ''; if (!k) return;
      var g = by[k] || (by[k] = {code: k, left: 0, total: 0});
      g.total += Number(it.expected || 0); g.left += Math.max(0, Number(it.expected || 0) - Number(it.packed || 0));
    });
    var curG = by[curCode], list = Object.keys(by).map(function (k) { return by[k]; }).filter(function (g) { return g.left > 0 && g.code !== curCode; });
    list.sort(function (a, b) { return a.left - b.left || (b.total - b.left) / b.total - (a.total - a.left) / a.total; });
    var best = list[0];
    if (!best) { if (cur) cur.remove(); return; }
    var btn = Array.prototype.find.call(document.querySelectorAll('.supply-list button'), function (x) { var s = x.querySelector('small'); return s && s.textContent.trim() === best.code; });
    var title = btn ? (btn.querySelector('span b') || btn.querySelector('b') || {}).textContent || best.code : best.code;
    var done = curG && curG.left === 0;
    var sig = [best.code, best.left, best.total, done ? 1 : 0, title].join('|');
    if (cur && cur.getAttribute('data-sig') === sig && cur.parentNode === panel) return;
    if (!cur) { cur = document.createElement('div'); cur.id = 'kp-next'; }
    cur.setAttribute('data-sig', sig); cur.className = done ? 'kp-next-done' : '';
    cur.innerHTML = '<span class="kp-next-ic">' + (done ? '✓' : '➜') + '</span><div class="kp-next-t">' + (done ? '<b>Поставка готова!</b> Следующая: ' : 'Дальше: ') +
      '<b>' + escHtml(title) + '</b> <span>— осталось ' + num(best.left) + ' из ' + num(best.total) + '</span></div>' + (btn ? '<button type="button">Открыть</button>' : '');
    var ob = cur.querySelector('button'); if (ob) ob.onclick = function () { var b2 = Array.prototype.find.call(document.querySelectorAll('.supply-list button'), function (x) { var s = x.querySelector('small'); return s && s.textContent.trim() === best.code; }); if (b2) b2.click(); };
    if (cur.parentNode !== panel) panel.insertBefore(cur, panel.firstChild);
  }
  function build() {
    var list = rows(), total = list.reduce(function (s, r) { return s + r.items; }, 0), totalBonus = 0;
    var box = el('div', {id: 'kontur-people'});
    var tools = el('div', {'class': 'kp-tools'}, [
      el('span', {'class': 'kp-sum', text: num(total) + ' ' + plural(total, 'товар зачтён', 'товара зачтено', 'товаров зачтено') + ' · ' + list.length + ' ' + plural(list.length, 'сотрудник', 'сотрудника', 'сотрудников')}),
      el('span', {'class': 'kp-sp'}),
      el('span', {'class': 'kp-rate', text: rate > 0 ? 'Ставка открытой смены: ' + rub(rate) : 'Ставка открытой смены не задана'})
    ]);
    if (role === 'manager') {
      var input = el('input', {type: 'number', min: '0', max: '100000', step: '0.01', required: '', value: String(rate), placeholder: '0', 'aria-label': 'Ставка премии за товар, рублей'});
      var btn = el('button', {type: 'button', text: saving ? 'Сохраняю…' : 'Сохранить'});
      if (saving) btn.disabled = true;
      function submitRate() {
        if (saving || !input.reportValidity()) return;
        input.blur(); save(input.value);
      }
      btn.addEventListener('click', submitRate);
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitRate(); } });
      tools.appendChild(el('label', {'class': 'kp-edit'}, ['Ставка, ₽ за товар:', input, btn, message ? el('em', {text: message}) : null]));
    }
    box.appendChild(tools);
    if (!list.length) { box.appendChild(el('div', {'class': 'archive-empty', text: 'За этот период сканов нет.'})); return box; }
    box.appendChild(donut(list, total));
    var tbody = el('tbody');
    list.forEach(function (r, i) {
      var bonus = r.bonusCents / 100; totalBonus += bonus;
      var issues = [];
      if (r.undone) issues.push(el('span', {'class': 'kp-warn', text: num(r.undone) + ' ' + plural(r.undone, 'отмена', 'отмены', 'отмен')}));
      if (r.review) issues.push(el('span', {'class': 'kp-warn', text: num(r.review) + ' на проверке'}));
      if (r.resolved) issues.push(el('span', {'class': 'kp-muted', text: num(r.resolved) + ' провер.'}));
      if (!issues.length) issues.push(el('span', {'class': 'kp-muted', text: '—'}));
      var share = total ? r.items / total * 100 : 0;
      tbody.appendChild(el('tr', null, [
        el('td', null, [el('div', {'class': 'kp-who'}, [
          el('span', {'class': 'kp-rank' + (i < 3 && r.items > 0 ? ' kp-medal' : ''), text: i < 3 && r.items > 0 ? ['🥇', '🥈', '🥉'][i] : String(i + 1)}),
          el('div', null, [
            el('div', {'class': 'kp-name'}, [avatar(r.name || '?'), el('b', {text: r.name || 'Сотрудник не указан'}), roleLabel[r.role] ? el('span', {'class': 'kp-role', text: roleLabel[r.role]}) : null]),
            r.deps.length ? el('div', {'class': 'kp-deps'}, r.deps.map(function (d) { var c = KD[d.name]; return el('span', c ? {'data-kd': '', style: '--kd:' + c} : null, [d.name + ' ', el('b', {text: num(d.count)})]); })) : null
          ])
        ])]),
        el('td', {'class': 'kp-num'}, [el('b', {text: num(r.items)}), r.debt ? el('small', {text: 'из них долгов ' + num(r.debt)}) : null]),
        el('td', null, [el('div', {'class': 'kp-bar'}, [el('i', {style: 'width:' + share.toFixed(1) + '%'})]), el('small', {text: pct(r.items, total)})]),
        el('td', {'class': 'kp-num', text: num(r.days)}),
        el('td', {'class': 'kp-time', text: timeText(r)}),
        el('td', null, [el('div', {'class': 'kp-issues'}, issues)]),
        el('td', {'class': 'kp-num kp-bonus'}, [el('b', {text: rub(bonus)})])
      ]));
    });
    box.appendChild(el('div', {'class': 'kp-wrap'}, [el('table', {'class': 'kp-table'}, [
      el('thead', null, [el('tr', null, ['Сборщик и отделы', 'Зачтено', 'Доля команды', 'Дней', 'Первый – последний скан', 'Замечания', 'Премия'].map(function (t) { return el('th', {text: t}); }))]),
      tbody,
      el('tfoot', null, [el('tr', null, [el('td', {text: 'Итого'}), el('td', {'class': 'kp-num', text: num(total)}), el('td', {text: total ? '100%' : ''}), el('td'), el('td'), el('td'), el('td', {'class': 'kp-num kp-bonus', text: rub(Math.round(totalBonus * 100) / 100)})])])
    ])]));
    return box;
  }
  function save(value) {
    saving = true; message = ''; schedule();
    origFetch('/api/bonus-rate', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({rate: value})})
      .then(function (r) { return r.json().then(function (d) { return {ok: r.ok, d: d}; }); })
      .then(function (x) { saving = false; if (x.ok) {
        rate = Number(x.d.rate) || 0; message = 'Сохранено';
        var refresh = document.querySelectorAll('.stats-filters button');
        Array.prototype.forEach.call(refresh,function(b){ if (b.textContent.trim()==='Показать') b.click(); });
      } else message = x.d.error || 'Не удалось сохранить'; schedule(); })
      .catch(function () { saving = false; message = 'Нет связи с сервером'; schedule(); });
  }

  var css = '#kontur-people{margin:4px 0 22px}' +
    '#kontur-people .kp-tools{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin:0 0 10px;color:#61738d}' +
    '#kontur-people .kp-sum{font-weight:600;color:#2a4865}#kontur-people .kp-sp{flex:1}' +
    '#kontur-people .kp-edit{display:flex;align-items:center;gap:8px;color:#4a5a6e}' +
    '#kontur-people .kp-edit input{width:90px;padding:6px 9px;border:1px solid #cfd8e3;border-radius:7px;font:inherit;background:#fff}' +
    '#kontur-people .kp-edit button{padding:7px 13px;border:0;border-radius:7px;background:#142B43;color:#fff;font:inherit;font-weight:600;cursor:pointer}' +
    '#kontur-people .kp-edit em{font-style:normal;color:#61738d}' +
    '#kontur-people .kp-wrap{overflow-x:auto;background:#fff;border:1px solid #e7edf4;border-radius:12px}' +
    '#kontur-people .kp-table{width:100%;border-collapse:collapse;font-size:13px}' +
    '#kontur-people .kp-table th{text-align:left;background:#f1f5fa;color:#61738d;font-weight:600;font-size:12px;padding:9px 14px;white-space:nowrap}' +
    '#kontur-people .kp-table td{padding:9px 14px;border-top:1px solid #eef2f6;vertical-align:middle;color:#2a4865}' +
    '#kontur-people .kp-table td small{display:block;color:#7a8a9c;font-size:12px;margin-top:2px}' +
    '#kontur-people .kp-who{display:flex;gap:12px;align-items:flex-start}' +
    '#kontur-people .kp-rank{color:#9aa8b8;font-weight:700;min-width:16px;padding-top:1px}' +
    '#kontur-people .kp-name b{font-size:14px;color:#1d3550}' +
    '#kontur-people .kp-role{display:inline-block;margin-left:8px;font-size:11px;background:#eef2f6;color:#52667d;border-radius:5px;padding:1px 6px;vertical-align:1px}' +
    '#kontur-people .kp-deps{display:flex;flex-wrap:wrap;gap:5px;margin-top:5px}' +
    '#kontur-people .kp-deps span{background:#f6f8fb;border:1px solid #e7edf4;border-radius:6px;padding:0 7px;font-size:12px;color:#52667d;line-height:20px}' +
    '#kontur-people .kp-deps b{color:#1d3550}' +
    '#kontur-people .kp-num{white-space:nowrap;font-variant-numeric:tabular-nums}#kontur-people .kp-num>b{font-size:16px;color:#1d3550}' +
    '#kontur-people .kp-bar{height:6px;width:140px;max-width:100%;background:#eef2f6;border-radius:4px;overflow:hidden}' +
    '#kontur-people .kp-bar i{display:block;height:100%;background:#ee7c24}' +
    '#kontur-people .kp-time{white-space:nowrap;font-variant-numeric:tabular-nums;color:#4a5a6e}' +
    '#kontur-people .kp-issues{display:flex;flex-wrap:wrap;gap:6px;align-items:center}' +
    '#kontur-people .kp-warn{background:#fff1dd;color:#8a3f0b;border-radius:6px;padding:1px 7px;font-size:12px;font-weight:600;white-space:nowrap}' +
    '#kontur-people .kp-muted{color:#7a8a9c;font-size:12px;white-space:nowrap}' +
    '#kontur-people .kp-bonus,#kontur-people .kp-bonus>b{color:#1e5c3d}' +
    '#kontur-people tfoot td{background:#fafbfc;font-weight:700;color:#1d3550}';
  function ensureStyle() { if (!document.getElementById('kontur-people-style')) { var s = el('style', {id: 'kontur-people-style', text: css}); (document.head || document.documentElement).appendChild(s); } }

  var queued = false, lastSig = '';
  function schedule() { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; render(); }); } }
  function findOriginal() {
    var wraps = document.querySelectorAll('.stats-table-wrap');
    for (var i = 0; i < wraps.length; i++) if (!wraps[i].closest('#kontur-people')) return wraps[i];
    return null;
  }
  function render() {
    var anchor = findOriginal(), existing = document.getElementById('kontur-people');
    if (!anchor) { if (existing) existing.remove(); return; }
    if (!stats || rate === null || (people.loading && !people.data)) return; // пока данных нет — видна исходная таблица
    var sig = JSON.stringify([stats.from, stats.to, rate, role, saving, message, people.key, !!people.data, stats.employees.map(function (e) { return [e.id, e.department, e.packed, e.debt, e.review, e.resolved, e.undone, e.bonus_cents]; })]);
    if (existing && existing.previousElementSibling === anchor && sig === lastSig && anchor.style.display === 'none') return;
    if (existing && existing.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; // руководитель вводит ставку
    var box;
    try { ensureStyle(); box = build(); } catch (e) { console.error('[Контур] таблица по сборщикам', e); anchor.style.display = ''; if (existing) existing.remove(); return; }
    if (existing) existing.remove();
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    anchor.style.display = 'none';
    lastSig = sig;
  }
  function fixVersion() {
    if (!version || !/^(?:\d+\.\d+\.\d+:)?\d+$/.test(version)) return;
    var w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) if (/Инструкция · версия (?:\d+\.\d+\.\d+:)?\d+/.test(n.nodeValue) && n.nodeValue.indexOf('версия ' + version) === -1) n.nodeValue = n.nodeValue.replace(/версия (?:\d+\.\d+\.\d+:)?\d+/, 'версия ' + version);
  }

  /* v82: склонения, полоски прогресса в плитках отделов, готовые поставки — в конец списка */
  var FORMS = {}; [['позиция', 'позиции', 'позиций'], ['поставка', 'поставки', 'поставок'], ['товар', 'товара', 'товаров'], ['файл', 'файла', 'файлов']].forEach(function (f) { f.forEach(function (w) { FORMS[w] = f; }); });
  var WORDS = Object.keys(FORMS).join('|');
  var SAME_RE = new RegExp('(\\d[\\d\\u00a0\\u202f ]*)\\s(' + WORDS + ')(?=[\\s·.,;:)]|$)', 'g');
  var LEAD_RE = new RegExp('^(\\s+)(' + WORDS + ')(?=[\\s·.,;:)]|$)');
  var STEM_RE = /позиц|постав|товар|файл/;
  function pluralForm(n, forms) { var a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? forms[2] : b > 1 && b < 5 ? forms[1] : b === 1 ? forms[0] : forms[2]; }
  function toNum(s) { return Number(String(s).replace(/[^\d]/g, '')); }
  function fixPlurals() {
    var root = document.querySelector('.center-app'); if (!root) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var v = n.nodeValue; if (!v || !STEM_RE.test(v)) continue;
      var p = n.parentElement; if (p && (p.closest('#kontur-people, #kontur-bonus') || p.tagName === 'SCRIPT' || p.tagName === 'STYLE')) continue;
      var nv = v.replace(SAME_RE, function (m, num, word) { return num + ' ' + pluralForm(toNum(num), FORMS[word]); });
      /* React часто кладёт число и слово в соседние текстовые узлы: «2» + « позиций» */
      var prev = n.previousSibling; while (prev && prev.nodeType === 8) prev = prev.previousSibling;
      if (prev && prev.nodeType === 3 && /^\s*\d[\d\u00a0\u202f ]*$/.test(prev.nodeValue)) {
        nv = nv.replace(LEAD_RE, function (m, sp, word) { return sp + pluralForm(toNum(prev.nodeValue), FORMS[word]); });
      }
      if (nv !== v) n.nodeValue = nv;
    }
  }
  function numbers(text) { var m = /(\d[\d   ]*)\s*\/\s*(\d[\d   ]*)/.exec(text || ''); return m ? [Number(m[1].replace(/[^\d]/g, '')), Number(m[2].replace(/[^\d]/g, ''))] : null; }
  function decorateDepartments() {
    var list = document.querySelectorAll('.department-strip button');
    for (var i = 0; i < list.length; i++) {
      var b = list[i], small = b.querySelector('small'), nr = small && numbers(small.textContent); if (!nr) continue;
      var bar = b.querySelector('.kp-dbar');
      if (!bar) { bar = document.createElement('i'); bar.className = 'kp-dbar'; bar.setAttribute('aria-hidden', 'true'); bar.appendChild(document.createElement('b')); b.appendChild(bar); }
      var pct = nr[1] ? Math.min(100, Math.round(nr[0] / nr[1] * 1000) / 10) : 0, wv = pct + '%';
      if (bar.firstChild.style.width !== wv) bar.firstChild.style.width = wv;
      var done = nr[1] > 0 && nr[0] >= nr[1];
      if (b.classList.contains('kp-ddone') !== done) b.classList.toggle('kp-ddone', done);
    }
  }
  function decorateSupplies() {
    var list = document.querySelectorAll('.supply-list button');
    for (var i = 0; i < list.length; i++) {
      var st = list[i].querySelector(':scope > strong'), nr = st && numbers(st.textContent); if (!nr) continue;
      var done = nr[1] > 0 && nr[0] >= nr[1];
      if (list[i].classList.contains('kp-done') !== done) list[i].classList.toggle('kp-done', done);
    }
  }
  var decorQueued = false;
  function decorate() {
    if (decorQueued) return; decorQueued = true;
    requestAnimationFrame(function () { decorQueued = false; try { fixPlurals(); decorateDepartments(); decorateSupplies(); } catch (e) { console.error('[Контур] оформление', e); } });
  }
  /* v83: страница «Сканеры и сотрудники» во вложенном окне — по высоте содержимого, без второй полосы прокрутки */
  function fitScannerFrame() {
    var f = document.querySelector('iframe[src*="scanner-setup"]'); if (!f) return;
    var doc; try { doc = f.contentDocument; } catch (e) { return; }
    if (!doc || !doc.body || doc.URL === 'about:blank') { if (!f.__konturWait) { f.__konturWait = true; f.addEventListener('load', function () { fitScannerFrame(); }); } return; }
    var h = Math.ceil(doc.body.getBoundingClientRect().height) + 2;
    if (h > 0 && f.style.height !== h + 'px') { f.style.height = h + 'px'; f.style.minHeight = '0'; }
    if (!f.__konturFit) {
      f.__konturFit = true;
      f.addEventListener('load', function () { f.__konturRO = null; fitScannerFrame(); });
    }
    if (!f.__konturRO && window.ResizeObserver) { f.__konturRO = new ResizeObserver(function () { fitScannerFrame(); }); f.__konturRO.observe(doc.body); try { doc.documentElement.style.overflow = 'hidden'; } catch (e) {} }
  }
  new MutationObserver(function () { fitScannerFrame(); }).observe(document.documentElement, {childList: true, subtree: true});
  setInterval(fitScannerFrame, 2000); fitScannerFrame();
  /* v84: новая «Справка» (client/kontur-help.js) — подгружается, когда открыта вкладка */
  var helpLoading = false;
  function mountHelp() {
    if (!document.querySelector('.packing-help')) return;
    if (window.konturHelpMount) { window.konturHelpMount(); return; }
    if (helpLoading) return; helpLoading = true;
    var s = document.createElement('script'); s.src = '/kontur-help.js?v=' + (version || ''); s.onerror = function () { helpLoading = false; };
    document.head.appendChild(s);
  }
  new MutationObserver(mountHelp).observe(document.documentElement, {childList: true, subtree: true}); mountHelp();
  /* v85–86: значок на «Справке» — руководителю: новые сообщения в чате; на рабочем месте: новые ответы */
  var kqCount = 0;
  function kqBadge() {
    var tab = document.querySelector('.help-tab'); if (!tab) return;
    var want = kqCount > 0 ? String(kqCount > 99 ? '99+' : kqCount) : null;
    if (tab.getAttribute('data-kq') !== want) { if (want) tab.setAttribute('data-kq', want); else tab.removeAttribute('data-kq'); }
  }
  window.konturQuestionsPoll = function () {
    var dev = null; try { dev = localStorage.getItem('kontur-q-device'); } catch (e) {}
    var url = role === 'manager' ? '/api/kontur-chat?count=1' : (dev && /^[a-f0-9]{32}$/.test(dev) ? '/api/kontur-chat?device=' + dev : null);
    if (!url) { kqCount = 0; kqBadge(); return; }
    origFetch(url, {cache: 'no-store'}).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d) return; kqCount = role === 'manager' ? Number(d.unread || 0) : Number(d.unseen || 0); kqBadge();
    }).catch(function () {});
  };
  (function () { var st = document.createElement('style'); st.textContent = '.help-tab{position:relative}.help-tab[data-kq]::after{content:attr(data-kq);position:absolute;top:2px;right:2px;min-width:17px;height:17px;padding:0 4px;box-sizing:border-box;border-radius:9px;background:#ee7c24;color:#fff;font:700 10.5px/17px system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #17324f;pointer-events:none}'; document.head.appendChild(st); })();
  setTimeout(window.konturQuestionsPoll, 1500); setInterval(window.konturQuestionsPoll, 60000);
  new MutationObserver(kqBadge).observe(document.documentElement, {childList: true, subtree: true});
  /* v88: дата смены (со статусом и «Добавить листы») — в строку заголовка «Упаковка смены», без отдельной полосы.
     Только если помещается между заголовком и кнопками справа; на узком экране остаётся на месте. */
  var placeQueued = false;
  function placeShiftStrip() {
    var st = document.querySelector('.shift-strip'), hr = document.querySelector('.heading-row'), h1 = hr && hr.querySelector('h1');
    if (!st || !h1) return;
    var cont = hr.parentElement && hr.parentElement.parentElement; if (!cont || !cont.contains(st)) return;
    var wasUp = st.hasAttribute('data-kp-up'), oldL = st.style.left, oldT = st.style.top;
    if (window.innerWidth < 1000) { if (wasUp) { st.removeAttribute('data-kp-up'); st.style.left = st.style.top = ''; } return; }
    cont.setAttribute('data-kp-rel', ''); if (!wasUp) st.setAttribute('data-kp-up', '');
    var acts = hr.querySelector('.heading-actions'), c = cont.getBoundingClientRect(), h = h1.getBoundingClientRect(), r = hr.getBoundingClientRect();
    var w = st.getBoundingClientRect().width, limit = acts ? acts.getBoundingClientRect().left : r.right;
    if (h.right + 20 + w > limit - 16) { st.removeAttribute('data-kp-up'); st.style.left = st.style.top = ''; return; }
    var L = Math.round(h.right - c.left + 20) + 'px', T = Math.round(r.top - c.top + (r.height - st.getBoundingClientRect().height) / 2) + 'px';
    if (L !== oldL) st.style.left = L; if (T !== oldT) st.style.top = T;
  }
  function schedulePlace() { if (placeQueued) return; placeQueued = true; setTimeout(function () { placeQueued = false; try { placeShiftStrip(); } catch (e) { console.error('[Контур] дата смены', e); } }, 30); }
  new MutationObserver(schedulePlace).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  window.addEventListener('resize', schedulePlace); schedulePlace();
  /* v90: «тёмное стекло» — кнопка темы (☀/☾ слева внизу) и короткая вспышка чисел, когда они меняются */
  (function () {
    var KEY = 'kontur-theme', root = document.documentElement;
    function apply(dark) {
      root.classList.toggle('kg', dark);
      try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch (e) {}
      document.querySelectorAll('iframe[src*="scanner-setup"]').forEach(function (f) { try { f.contentDocument.documentElement.classList.toggle('kg', dark); } catch (e) {} });
      if (btn) { btn.textContent = dark ? '☀' : '☾'; btn.title = dark ? 'Светлое стекло' : 'Тёмное стекло'; }
    }
    var btn = null;
    function addButton() {
      if (btn && document.body.contains(btn)) return;
      if (!document.querySelector('.center-sidebar')) return;
      btn = document.createElement('button'); btn.id = 'kg-toggle'; btn.type = 'button';
      btn.onclick = function () { apply(!root.classList.contains('kg')); };
      document.body.appendChild(btn); apply(root.classList.contains('kg'));
    }
    var started = Date.now();
    var POP = '.shift-summary b, .department-strip button small, .supply-list button > strong, .stats-kpis strong';
    new MutationObserver(function (list) {
      addButton();
      if (Date.now() - started < 2500) return;
      for (var i = 0; i < list.length; i++) {
        var n = list[i].target, el = n.nodeType === 3 ? n.parentElement : n;
        var hit = el && el.closest && el.closest(POP);
        if (hit && !hit.classList.contains('kg-pop')) { hit.classList.add('kg-pop'); (function (h) { setTimeout(function () { h.classList.remove('kg-pop'); }, 650); })(hit); }
      }
    }).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
    addButton();
  })();
  /* ===== v93 ===== */
  var inStation = window.parent !== window || /[?&]station=/.test(location.search) || location.pathname === '/packing-workspace';
  /* 1. Крупный результат скана: сканеры модуля (история приходит от окна модуля) и ручной ввод стикера */
  var scanBox = null, scanTimer = null, lastScanShown = 0;
  function scanKind(label, status) {
    var s = String(status || ''), l = String(label || '');
    if (s === 'packed' || s === 'packed_debt' || /^Упаковано|^Долг закрыт|^Товар зачт/.test(l)) return 'ok';
    if (s === 'bound' || /^Назначен/.test(l)) return 'info';
    if (s === 'review' || /^На провер/.test(l)) return 'warn';
    return 'bad';
  }
  function showScan(o) {
    if (!document.body) return;
    if (!scanBox) { scanBox = document.createElement('div'); scanBox.id = 'kp-scan'; scanBox.setAttribute('role', 'status'); scanBox.setAttribute('aria-live', 'assertive'); document.body.appendChild(scanBox); }
    var kind = o.kind, icon = kind === 'ok' ? '✓' : kind === 'info' ? '👤' : kind === 'warn' ? '!' : '✕';
    var title = o.title || (kind === 'ok' ? 'Упаковано' : kind === 'warn' ? 'На проверку' : 'Не засчитано');
    scanBox.className = 'kp-scan-' + kind;
    scanBox.innerHTML = '<i>' + icon + '</i><div class="kp-scan-txt"><b>' + escHtml(title) + '</b>' + (o.note ? '<span>' + escHtml(o.note) + '</span>' : '') +
      '<em>' + escHtml([o.employee, o.scanner].filter(Boolean).join(' · ')) + '</em></div>' + (o.digits ? '<strong>' + escHtml(o.digits) + '</strong>' : '<strong class="kp-scan-wait"></strong>');
    if(o.sku){
      var link=document.createElement('a');
      link.href=wbSearch(o.sku);link.target='_blank';link.rel='noopener noreferrer';
      link.textContent=o.sku;link.title='Найти на Wildberries';
      scanBox.querySelector('b').after(link);
    }
    scanBox.classList.remove('kp-show'); void scanBox.offsetWidth; scanBox.classList.add('kp-show');
    lastScanShown = Date.now(); scanBox.__o = o;
    clearTimeout(scanTimer); scanTimer = setTimeout(function hide() {
      if(Date.now()-lastScanShown<5500&&scanBox.querySelector('a:hover')){scanTimer=setTimeout(hide,300);return}
      scanBox.classList.remove('kp-show');scanBox.inert=true;
    }, kind === 'ok' || kind === 'info' ? 1900 : 3800);
    scanBox.inert=false;
  }
  function scanDigits(digits) {
    if (!scanBox || Date.now() - lastScanShown > 6000 || !digits) return;
    var w = scanBox.querySelector('.kp-scan-wait'); if (w) { w.textContent = digits; w.classList.remove('kp-scan-wait'); }
  }
  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); }
  var lastRowKey = null;
  window.addEventListener('message', function (e) {
    var d = e.data; if (!d || d.type !== 'packing-scanners69-state' || !d.state || !Array.isArray(d.state.history)) return;
    if (!/^http:\/\/(127\.0\.0\.1|localhost):8790$/.test(e.origin)) return;
    var row = d.state.history[0], key = row ? row.join('|') : '';
    if (lastRowKey === null) { lastRowKey = key; return; }
    if (!row || key === lastRowKey) return;
    lastRowKey = key;
    var label = String(row[3] || ''), kind = scanKind(label), title, note = '';
    if (kind === 'ok') title = label;
    else if (kind === 'info') { title = 'Сканер назначен'; note = label.replace(/^Назначен:\s*/, ''); }
    else if (kind === 'warn') { title = 'На проверку'; note = friendly(label.replace(/^На проверку:\s*/, ''), ''); }
    else { title = 'Не засчитано'; note = friendly(label, ''); }
    var item=scanParts(label);
    showScan({kind:kind,title:item?item.status:title,sku:item?.sku,
      note:item?item.department+' · '+item.sticker:note,digits:item?.sticker.slice(-4),
      employee:row[2] && row[2] !== '—' ? row[2] : '',scanner:row[1]||''});
    (label === 'Долг закрыт' ? SOUNDS.debt : SOUNDS[kind] || SOUNDS.bad)();
  });
  /* v99 · 3. Только что упакованная строка подсвечивается зелёным на 2 секунды */
  var lastFlashId = null;
  function flashRow(code) {
    code = String(code || '').replace(/\s/g, ''); if (code.length < 4) return;
    var tries = 0;
    (function look() {
      var hit = null;
      document.querySelectorAll('.center-app table tbody tr').forEach(function (tr) { if (!hit && tr.textContent.replace(/\s/g, '').indexOf(code) !== -1) hit = tr; });
      if (!hit) { if (++tries < 6) setTimeout(look, 250); return; }
      hit.setAttribute('data-kp-flash', '');
      clearTimeout(hit.__kpFlash); hit.__kpFlash = setTimeout(function () { hit.removeAttribute('data-kp-flash'); }, 2000);
    })();
  }
  function flashFromPacking(d) {
    var s = d && Array.isArray(d.scans) ? d.scans[0] : null; if (!s) { if (lastFlashId === null) lastFlashId = 0; return; }
    if (lastFlashId === null) { lastFlashId = s.id; return; }
    if (s.id === lastFlashId) return; lastFlashId = s.id;
    if (/^packed/.test(s.status) && Date.now() - new Date(s.created_at).getTime() < 30000) flashRow(s.shipment || s.barcode);
  }
  function onPacking(d) {
    // последний скан из данных экрана — чтобы дописать 4 цифры стикера к плашке модуля
    if (d && Array.isArray(d.items)) { lastPacking = d; v93(); }
    flashFromPacking(d);
    try { var s = d && Array.isArray(d.scans) ? d.scans[0] : null; if (s && Date.now() - new Date(s.created_at).getTime() < 20000) scanDigits(String(s.barcode || '').slice(-4)); } catch (e) {}
  }
  /* v99 · 6. Понятные сообщения при скане вместо технических */
  function fmtTime(iso) { try { return new Date(iso).toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow'}); } catch (e) { return ''; } }
  function findItem(code) {
    code = String(code || '').trim(); if (!code || !lastPacking || !Array.isArray(lastPacking.items)) return null;
    for (var i = 0; i < lastPacking.items.length; i++) if (String(lastPacking.items[i].shipment) === code) return lastPacking.items[i];
    return null;
  }
  function lastPackedScan(code) {
    var list = lastPacking && Array.isArray(lastPacking.scans) ? lastPacking.scans : [];
    for (var i = 0; i < list.length; i++) { var x = list[i]; if ((String(x.shipment) === code || String(x.barcode) === code) && /^packed/.test(x.status)) return x; }
    return null;
  }
  function friendly(note, code) {
    var n = String(note || ''), it = findItem(code);
    if (/^Стикер уже зачтён/.test(n)) {
      var sc = lastPackedScan(String(code || '')), who = (sc && sc.actor_name) || (it && it.packed_by) || '', when = sc ? fmtTime(sc.created_at) : '';
      return 'Этот стикер уже упакован' + (when ? ' сегодня в ' + when : '') + (who ? ' (' + who + ')' : '') + '. Повторно сканировать не нужно.';
    }
    if (/^Долг уже закрыт/.test(n)) return 'Этот долг уже закрыт раньше. Повторно сканировать не нужно.';
    if (/^Стикер отсутствует в загруженных листах/.test(n)) {
      if (it) return 'Стикер из отдела «' + it.department + '», поставка ' + it.supply + '. Отдайте товар в этот отдел или переключите отдел.';
      return 'Этого стикера нет в листах на сегодня и в долгах. Проверьте, тот ли это товар; если да — покажите руководителю.';
    }
    if (/^Сканирован артикул Wildberries/.test(n)) return 'Это штрихкод товара (артикул WB), а нужен QR-код на стикере отправления.';
    if (/^Сканирован артикул продавца/.test(n)) return 'Это артикул продавца, а нужен QR-код на стикере отправления.';
    if (/^Стикер встречается в нескольких строках/.test(n)) return 'Этот стикер есть в листах несколько раз. Отложите товар и покажите руководителю — листы нужно проверить.';
    return n;
  }
  var fetchBefore = window.fetch;
  window.fetch = function (input, init) {
    var p = fetchBefore(input, init);
    try {
      var u = typeof input === 'string' ? input : (input && input.url) || '', m = (init && init.method || 'GET').toUpperCase();
      if (u.indexOf('/api/packing') !== -1 && m === 'POST' && init && typeof init.body === 'string' && /"action"\s*:\s*"scan"/.test(init.body)) {
        var code = ''; try { code = JSON.parse(init.body).barcode || ''; } catch (e) {}
        p = p.then(function (r) {
          return r.clone().json().then(function (res) {
            if (!res || res.status !== 'review' || !res.note) return r;
            var nice = friendly(res.note, code); if (nice === res.note) return r;
            res.note = nice; return new Response(JSON.stringify(res), {status: r.status, statusText: r.statusText, headers: r.headers});
          }).catch(function () { return r; });
        });
        p.then(function (r) { return r.clone().json(); }).then(function (res) {
          var kind = res.error ? 'bad' : scanKind('', res.status);
          showScan({kind: kind, title: res.error ? 'Не засчитано' : res.status === 'packed_debt' ? 'Долг закрыт' : res.status === 'packed' ? 'Упаковано' : 'На проверку',
            sku:res.item?.sku,note: res.error || (res.status === 'packed' ? (res.item && res.item.name) || '' : res.note || ''), digits: String((res.item && res.item.shipment) || code).slice(-4)});
        }).catch(function () {});
      } else if (u.indexOf('/api/packing') !== -1 && m === 'GET' && u.indexOf('section=') === -1) {
        p.then(function (r) { return r.ok ? r.clone().json() : null; }).then(onPacking).catch(function () {});
      }
    } catch (e) {}
    return p;
  };
  /* 3. Пустой день: листов ещё нет */
  function emptyDay() {
    var b = document.querySelector('.shift-count-packed b'), view = b && b.closest('.workspace-view');
    var empty = !!(b && /^0\s*\/\s*0$/.test(b.textContent.replace(/\s+/g, ' ').trim()) && document.querySelector('.shift-state68.open'));
    var card = document.getElementById('kp-noday');
    document.documentElement.classList.toggle('kp-noday-on', empty);
    if (!empty) { if (card) card.remove(); return; }
    if (card && view && view.contains(card)) return;
    if (card) card.remove();
    var mgr = role === 'manager' || role === 'barcode_manager';
    card = document.createElement('section'); card.id = 'kp-noday';
    card.innerHTML = '<svg viewBox="0 0 220 150" aria-hidden="true"><rect x="40" y="18" width="92" height="118" rx="10" fill="rgba(255,255,255,.08)" stroke="currentColor" stroke-width="3"/><rect x="66" y="10" width="40" height="18" rx="6" fill="#ee7c24"/><path d="M58 52h56M58 70h56M58 88h40" stroke="currentColor" stroke-opacity=".35" stroke-width="6" stroke-linecap="round"/><circle cx="160" cy="98" r="34" fill="rgba(238,124,36,.14)" stroke="#ee7c24" stroke-width="3"/><path d="M160 80v19l12 8" stroke="#ee7c24" stroke-width="4" fill="none" stroke-linecap="round"/></svg>' +
      '<div><h2>' + (mgr ? 'Загрузите листы подбора на сегодня' : 'Листы на сегодня ещё не загружены') + '</h2><p>' +
      (mgr ? 'Смена уже открыта. Как только листы будут загружены, здесь появятся отделы, поставки и план.' : 'Менеджер ШК загружает листы подбора утром. Как только они появятся, экран обновится сам — ничего нажимать не нужно.') + '</p>' +
      (mgr ? '<button type="button" id="kp-noday-add">Добавить листы</button>' : '') + '</div>';
    var anchor = view.querySelector('.shift-strip') || view.firstChild;
    view.insertBefore(card, anchor ? anchor.nextSibling : null);
    var add = card.querySelector('#kp-noday-add');
    if (add) add.onclick = function () { var btn = Array.prototype.find.call(document.querySelectorAll('button'), function (x) { return x !== add && /Добавить листы/.test(x.textContent); }); if (btn) btn.click(); };
  }
  /* 8. Текст «Как читать статистику» — актуальный */
  function statsHelp() {
    var old = document.querySelector('.stats-explanation:not(#kp-explain)'); if (!old) return;
    if (!old.hasAttribute('data-kp-old')) old.setAttribute('data-kp-old', '');
    var mine = document.getElementById('kp-explain');
    if (mine && mine.previousElementSibling === old) return;
    if (mine) mine.remove();
    mine = document.createElement('div'); mine.id = 'kp-explain'; mine.className = 'stats-explanation';
    mine.innerHTML = '<b>Как читать статистику</b><ul>' + [
      'Период — по датам смен. «Выполнение плана» = упаковано по плану ÷ план загруженных листов.',
      '«Всего зачтено» = товары смен + закрытые долги. Закрытый долг не увеличивает выполнение плана новой смены.',
      'Отдел результата берётся из товара, а не из профиля сборщика.',
      '«По сборщикам» — одна строка на человека: отделы метками с числом, «Доля команды» = его зачтённые ÷ все зачтённые за период, «Дней» — дни хотя бы с одним зачтённым сканом.',
      '«Первый – последний скан» — время по Москве; это не табель рабочего времени.',
      '«Замечания»: отмены и сканы на проверке не входят в зачтённое; проверенные показаны серым.',
      'Премия считается по ставке каждой смены. После закрытия ставка фиксируется, в том числе при переоткрытии.'
    ].map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
    old.parentNode.insertBefore(mine, old.nextSibling);
  }
  /* табло: ссылка для руководителя */
  function boardLink() {
    if (inStation || role !== 'manager' || document.getElementById('kp-board-link') || !document.querySelector('.center-sidebar')) return;
    var a = document.createElement('a'); a.id = 'kp-board-link'; a.href = '/board'; a.target = '_blank'; a.title = 'Табло для большого экрана'; a.textContent = '📺';
    document.body.appendChild(a);
  }
  /* v99 · 1. Единые статусы: один значок и цвет во всех разделах (текст программы не трогаем — только метка data-kp-st) */
  var ST = [[/^(Упаковано|Упакован|Зачтён)(?!\s*·\s*долг)/, 'ok'], [/^(Долг закрыт|Зачтён · долг закрыт)/, 'debt'], [/^На проверке/, 'review'], [/^Проверено/, 'resolved'], [/^Отменён/, 'undone'], [/^В работе/, 'work'], [/^Завершена/, 'closed']];
  function stKind(t) { t = String(t || '').trim(); for (var i = 0; i < ST.length; i++) if (ST[i][0].test(t)) return ST[i][1]; return ''; }
  function statuses() {
    document.querySelectorAll('.packing71-state, .history-state, .shift-state68, .recent-row small').forEach(function (el) {
      var k = stKind(el.textContent); if (el.getAttribute('data-kp-st') !== k) { if (k) el.setAttribute('data-kp-st', k); else el.removeAttribute('data-kp-st'); }
    });
  }
  /* v99 · 5. Пустые состояния: значок и понятная подсказка */
  function emptyStates() {
    document.querySelectorAll('.empty-table, .archive-empty, .side-empty-note, .defect-empty').forEach(function (el) {
      var t = el.textContent.trim(), kind = 'info', text = '';
      if (el.classList.contains('empty-table')) {
        var root = el.closest('[data-slot=tabs]') || document, tab = root.querySelector('[role=tab][data-state=active]'), tv = tab ? tab.textContent.trim() : '';
        var q = root.querySelector('.search-box input'), qv = q && q.value.trim();
        if (qv) { kind = 'search'; text = 'По запросу «' + qv + '» ничего не найдено'; }
        else if (/Не хватает/.test(tv)) { kind = 'ok'; text = 'В поставке всё упаковано'; }
        else if (/Упаковано/.test(tv)) { kind = 'info'; text = 'Пока ничего не упаковано — сканируйте стикеры'; }
        else text = 'В этой поставке нет позиций';
      } else if (/^Долгов нет|долгов нет|^Замечаний нет/.test(t)) kind = 'ok';
      else if (el.classList.contains('defect-empty') && /^Введите/.test(t)) kind = 'search';
      if (el.getAttribute('data-kp-empty') !== kind) el.setAttribute('data-kp-empty', kind);
      if (text) { if (el.getAttribute('data-kp-text') !== text) el.setAttribute('data-kp-text', text); } else if (el.hasAttribute('data-kp-text')) el.removeAttribute('data-kp-text');
    });
  }
  var v93Queued = false;
  function v93() { if (v93Queued) return; v93Queued = true; setTimeout(function () { v93Queued = false; try { emptyDay(); statsHelp(); boardLink(); paintDepts(); daysChart(); avatarsInCards(); nextHint(); statuses(); emptyStates(); } catch (e) { console.error('[Контур] v93', e); } }, 60); }
  new MutationObserver(v93).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  v93();
  /* 7. Тема для рамки окна модуля сканеров (Station.html слушает это сообщение) */
  (function () {
    if (window.parent === window) return;
    var root = document.documentElement;
    function post() { try { window.parent.postMessage({type: 'kontur-theme', dark: root.classList.contains('kg')}, '*'); } catch (e) {} }
    new MutationObserver(post).observe(root, {attributes: true, attributeFilter: ['class']}); post(); setTimeout(post, 1500);
  })();
  new MutationObserver(decorate).observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  decorate();
  new MutationObserver(function () { fixVersion(); markVersion(); fixSelectPosition(); if (document.querySelector('.stats-table-wrap')) schedule(); }).observe(document.documentElement, {childList: true, subtree: true});
  loadRate(); loadRole();
  setInterval(loadRate, 60000);
})();
/* v97: телефон — поле скана не раскрывает клавиатуру и не увеличивает страницу само по себе */
(function () {
  var phone = window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 820;
  if (!phone) return;
  var lastTouch = 0;
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (t) { addEventListener(t, function () { lastTouch = Date.now(); }, true); });
  addEventListener('focusin', function (e) {
    var el = e.target;
    if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName) || Date.now() - lastTouch < 1000) return;
    setTimeout(function () { if (document.activeElement === el && Date.now() - lastTouch >= 1000) el.blur(); }, 0);
  }, true);
  var a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.blur();
})();
