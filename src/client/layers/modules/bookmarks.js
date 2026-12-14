/* 书签收藏：未登录存 localStorage，登录后与 /api/account/bookmarks 同步。 */
(function () {
  'use strict';

  var KEY = 'ts-bookmarks';
  var MAX = 200;

  function read() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch (e) { /* 忽略 */ }
  }

  var url = location.pathname;
  var title = (document.querySelector('h1') || document.title).textContent.trim().slice(0, 120) || document.title;
  var list = read();
  var loggedIn = false;

  function has() { return list.some(function (b) { return b.url === url; }); }

  function syncFromServer() {
    return fetch('/api/auth/me', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (me) {
        if (!me || !me.user) return null;
        loggedIn = true;
        return fetch('/api/account/bookmarks', { headers: { Accept: 'application/json' } })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (!data || !Array.isArray(data.bookmarks)) return;
            // 本地独有的条目补推到服务端，服务端已有的以服务端为准。
            var serverUrls = {};
            data.bookmarks.forEach(function (b) { serverUrls[b.url] = true; });
            list = data.bookmarks.slice();
            write(list);
            return Promise.all(read().filter(function (b) { return !serverUrls[b.url]; }).map(function (b) {
              return fetch('/api/account/bookmarks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(b),
              }).catch(function () { /* 忽略 */ });
            }));
          });
      })
      .catch(function () { /* 静态部署或未登录 */ });
  }

  var host = document.querySelector('main .page-head') || document.querySelector('main h1');
  if (!host) return;
  var mount = host.classList && host.classList.contains('page-head') ? host : host.parentElement;

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bookmark-btn';

  function paint() {
    var on = has();
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.textContent = on ? '★ 已收藏' : '☆ 收藏本页';
    btn.title = on ? '取消收藏' : '收藏本页，方便在命令面板里找回';
  }

  btn.addEventListener('click', function () {
    var on = has();
    if (on) list = list.filter(function (b) { return b.url !== url; });
    else list.unshift({ url: url, title: title, at: new Date().toISOString() });
    write(list);
    paint();
    if (loggedIn) {
      fetch('/api/account/bookmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url, title: title }),
      }).catch(function () { /* 下次进入页面时会重新同步 */ });
    }
  });

  mount.appendChild(btn);
  paint();

  window.TSBookmarks = { list: function () { return read(); } };
  syncFromServer().then(paint);
})();
