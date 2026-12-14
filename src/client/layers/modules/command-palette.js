/* 命令面板（Ctrl/Cmd + Shift + K）：导航、动作、最近浏览、最近搜索、热门搜索与站内搜索。
   快捷键避开已有的 Ctrl+K（搜索浮层）。同时负责记录浏览历史与搜索历史。 */
(function () {
  'use strict';

  var HISTORY_KEY = 'ts-history';
  var SEARCH_KEY = 'ts-searches';
  var MAX = 20;

  function readList(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function writeList(key, list) {
    try { localStorage.setItem(key, JSON.stringify(list.slice(0, MAX))); } catch (e) { /* 忽略 */ }
  }

  /* ---------- 浏览历史 ---------- */
  (function recordVisit() {
    var url = location.pathname + location.search;
    if (/\.(css|js|json|xml|ico|png|jpg|webp|svg|wav|woff2)$/i.test(url)) return;
    var title = (document.querySelector('h1') || document.title).textContent.trim().slice(0, 60);
    var list = readList(HISTORY_KEY).filter(function (item) { return item.url !== url; });
    list.unshift({ url: url, title: title || document.title, at: Date.now() });
    writeList(HISTORY_KEY, list);
  })();

  function saveSearch(q) {
    q = String(q || '').trim();
    if (q.length < 2) return;
    var list = readList(SEARCH_KEY).filter(function (item) { return item !== q; });
    list.unshift(q);
    writeList(SEARCH_KEY, list);
  }

  // 复用站内搜索浮层时，把用户最终点击的关键词记进搜索历史。
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.sr-item')) return;
    var input = document.querySelector('#search-input');
    if (input) saveSearch(input.value);
  });

  /* ---------- 面板 ---------- */
  var overlay = document.createElement('div');
  overlay.className = 'cmd-palette';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '命令面板');

  var box = document.createElement('div');
  box.className = 'cmd-box';

  var input = document.createElement('input');
  input.className = 'cmd-input';
  input.type = 'search';
  input.placeholder = '输入命令、页面或关键词…';
  input.setAttribute('aria-label', '命令面板输入');
  input.autocomplete = 'off';

  var list = document.createElement('div');
  list.className = 'cmd-list';
  list.setAttribute('role', 'listbox');

  var hint = document.createElement('p');
  hint.className = 'cmd-hint';
  hint.textContent = '↑↓ 选择 · Enter 打开 · Esc 关闭';

  box.appendChild(input);
  box.appendChild(list);
  box.appendChild(hint);
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  var trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'cmd-trigger';
  trigger.textContent = '⌘';
  trigger.title = '命令面板（Ctrl + Shift + K）';
  trigger.setAttribute('aria-label', '打开命令面板');
  document.body.appendChild(trigger);

  var items = [];
  var sel = 0;
  var seq = 0;

  function navItems() {
    var seen = {};
    return Array.prototype.map.call(document.querySelectorAll('nav a[href]'), function (a) {
      var href = a.getAttribute('href');
      var label = a.textContent.replace(/\s+/g, ' ').trim();
      if (!href || seen[href] || !label) return null;
      seen[href] = true;
      return { group: '导航', label: label, hint: '页面', run: function () { location.href = href; } };
    }).filter(Boolean);
  }

  function actionItems() {
    var acts = [];
    var theme = document.querySelector('#theme-toggle');
    if (theme) acts.push({ group: '动作', label: '切换明暗主题', hint: '外观', run: function () { theme.click(); } });
    var search = document.querySelector('#search-open, [data-search-open]');
    if (search) acts.push({ group: '动作', label: '打开站内搜索', hint: 'Ctrl + K', run: function () { search.click(); } });
    var prefs = document.querySelector('.reading-prefs-toggle');
    if (prefs) acts.push({ group: '动作', label: '打开阅读设置', hint: '字号 / 行距', run: function () { prefs.click(); } });
    acts.push({ group: '动作', label: '回到顶部', hint: '页面', run: function () { window.scrollTo({ top: 0, behavior: 'smooth' }); } });
    acts.push({
      group: '动作',
      label: '复制当前页面链接',
      hint: '剪贴板',
      run: function () {
        var text = location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
      },
    });
    acts.push({
      group: '动作',
      label: '随机打开一篇笔记',
      hint: '抽签',
      run: function () {
        fetch('/assets/search-index.json')
          .then(function (r) { return r.json(); })
          .then(function (idx) {
            var notes = (idx.notes || []).filter(function (n) { return n.href || n.url; });
            if (!notes.length) return;
            var pick = notes[Math.floor(Math.random() * notes.length)];
            location.href = pick.href || pick.url;
          })
          .catch(function () { /* 没有索引就忽略 */ });
      },
    });
    return acts;
  }

  function historyItems() {
    return readList(HISTORY_KEY).slice(0, 6).map(function (h) {
      return { group: '最近浏览', label: h.title, hint: h.url, run: function () { location.href = h.url; } };
    });
  }

  function searchHistoryItems() {
    return readList(SEARCH_KEY).slice(0, 6).map(function (q) {
      return { group: '最近搜索', label: q, hint: '再次搜索', run: function () { runSiteSearch(q); } };
    });
  }

  function runSiteSearch(q) {
    saveSearch(q);
    var input2 = document.querySelector('#search-input');
    var opener = document.querySelector('#search-open, [data-search-open]');
    if (opener) opener.click();
    if (input2) {
      input2.value = q;
      input2.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  function render() {
    list.innerHTML = '';
    if (!items.length) {
      var empty = document.createElement('p');
      empty.className = 'cmd-empty';
      empty.textContent = '没有匹配项';
      list.appendChild(empty);
      return;
    }
    var group = '';
    items.forEach(function (item, i) {
      if (item.group !== group) {
        group = item.group;
        var head = document.createElement('div');
        head.className = 'cmd-group';
        head.textContent = group;
        list.appendChild(head);
      }
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'cmd-item' + (i === sel ? ' is-sel' : '');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', i === sel ? 'true' : 'false');
      var name = document.createElement('span');
      name.className = 'cmd-label';
      name.textContent = item.label;
      var meta = document.createElement('span');
      meta.className = 'cmd-meta';
      meta.textContent = item.hint || '';
      row.appendChild(name);
      row.appendChild(meta);
      row.addEventListener('click', function () { activate(i); });
      list.appendChild(row);
    });
    var active = list.querySelector('.is-sel');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
  }

  function activate(i) {
    var item = items[i];
    if (!item) return;
    close();
    item.run();
  }

  function bookmarkItems() {
    var list = (window.TSBookmarks && window.TSBookmarks.list()) || [];
    return list.slice(0, 8).map(function (b) {
      return { group: '书签', label: b.title, hint: b.url, run: function () { location.href = b.url; } };
    });
  }

  function baseItems(q) {
    var all = actionItems().concat(navItems());
    if (!q) return all.concat(bookmarkItems(), historyItems(), searchHistoryItems());
    return all.concat(bookmarkItems()).filter(function (it) { return (it.label + ' ' + it.hint).toLowerCase().includes(q); });
  }

  function refresh() {
    var q = input.value.trim().toLowerCase();
    var mySeq = ++seq;
    items = baseItems(q);
    sel = 0;
    render();

    if (q.length < 2) return;
    fetch('/api/search?q=' + encodeURIComponent(q) + '&limit=8')
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('no api')); })
      .then(function (data) {
        if (mySeq !== seq) return;
        var hits = (data.results || []).map(function (r) {
          return { group: '搜索结果', label: r.title + (r.sec && r.sec !== r.title ? ' · ' + r.sec : ''), hint: r.folder || '', run: function () { saveSearch(q); location.href = r.href; } };
        });
        items = items.concat(hits);
        render();
      })
      .catch(function () {
        // 纯静态部署没有 API：回退到本地索引里的笔记标题。
        fetch('/assets/search-index.json')
          .then(function (r) { return r.json(); })
          .then(function (idx) {
            if (mySeq !== seq) return;
            var hits = (idx.notes || []).filter(function (n) {
              return String(n.title || n._title || '').toLowerCase().includes(q);
            }).slice(0, 8).map(function (n) {
              return { group: '搜索结果', label: n.title || n._title, hint: n.folder || '', run: function () { saveSearch(q); location.href = n.href || n.url; } };
            });
            items = items.concat(hits);
            render();
          })
          .catch(function () { /* 索引也没有就保持现状 */ });
      });
  }

  function loadPopular() {
    fetch('/api/search/popular')
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('no api')); })
      .then(function (data) {
        if (!overlay.hidden && input.value.trim()) return;
        var hits = (data.popular || []).slice(0, 6).map(function (p) {
          return { group: '热门搜索', label: p.q, hint: p.count + ' 次', run: function () { runSiteSearch(p.q); } };
        });
        if (!hits.length) return;
        items = baseItems('').concat(hits);
        sel = 0;
        render();
      })
      .catch(function () { /* 静态部署无热门数据 */ });
  }

  function open() {
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    input.value = '';
    refresh();
    loadPopular();
    input.focus();
  }

  function close() {
    if (overlay.hidden) return;
    overlay.hidden = true;
    document.body.style.overflow = '';
    trigger.focus();
  }

  input.addEventListener('input', refresh);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (items.length) activate(sel);
      else if (input.value.trim()) { close(); runSiteSearch(input.value.trim()); }
    } else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });

  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  trigger.addEventListener('click', function () { if (overlay.hidden) open(); else close(); });

  document.addEventListener('keydown', function (e) {
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && e.shiftKey) {
      e.preventDefault();
      if (overlay.hidden) open(); else close();
    } else if (e.key === 'Escape' && !overlay.hidden) {
      close();
    }
  });
})();
