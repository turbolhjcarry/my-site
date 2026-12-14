/* 表情回应：渲染 [data-react-target] 容器里的表情按钮。
   有服务端时写入 /api/reactions；纯静态部署时回退到本地计数，不报错。 */
(function () {
  'use strict';

  var LOCAL_KEY = 'ts-reactions-local';
  var CHOSEN_KEY = 'ts-reactions-chosen';
  var EMOJIS = ['👍', '❤️', '🎉', '🤔'];

  function readJson(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : fallback; }
    catch (e) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 忽略 */ }
  }

  var chosen = readJson(CHOSEN_KEY, {});
  var localCounts = readJson(LOCAL_KEY, {});

  function render(box, counts) {
    var target = box.getAttribute('data-react-target');
    box.innerHTML = '';
    EMOJIS.forEach(function (emoji) {
      var n = counts[emoji] || 0;
      var mine = chosen[target] === emoji;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'react-btn' + (mine ? ' is-mine' : '');
      btn.setAttribute('aria-pressed', mine ? 'true' : 'false');
      btn.setAttribute('aria-label', emoji + ' 回应 ' + n + ' 次');
      btn.disabled = !!chosen[target];
      btn.innerHTML = '<span class="react-emoji">' + emoji + '</span><span class="react-count">' + n + '</span>';
      btn.addEventListener('click', function () { react(box, target, emoji); });
      box.appendChild(btn);
    });
  }

  function react(box, target, emoji) {
    if (chosen[target]) return;
    chosen[target] = emoji;
    writeJson(CHOSEN_KEY, chosen);

    fetch('/api/reactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: target, emoji: emoji }),
    })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('no api')); })
      .then(function (data) { render(box, data.counts || {}); })
      .catch(function () {
        var bucket = localCounts[target] || {};
        bucket[emoji] = (bucket[emoji] || 0) + 1;
        localCounts[target] = bucket;
        writeJson(LOCAL_KEY, localCounts);
        render(box, bucket);
      });
  }

  function hydrate(root) {
    var boxes = (root || document).querySelectorAll('[data-react-target]:not([data-react-ready])');
    if (!boxes.length) return;
    var targets = Array.prototype.map.call(boxes, function (b) { return b.getAttribute('data-react-target'); });
    Array.prototype.forEach.call(boxes, function (b) { b.setAttribute('data-react-ready', '1'); });

    fetch('/api/reactions?targets=' + encodeURIComponent(targets.join(',')))
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('no api')); })
      .then(function (data) {
        Array.prototype.forEach.call(boxes, function (b) {
          var t = b.getAttribute('data-react-target');
          render(b, (data.counts && data.counts[t]) || localCounts[t] || {});
        });
      })
      .catch(function () {
        Array.prototype.forEach.call(boxes, function (b) {
          render(b, localCounts[b.getAttribute('data-react-target')] || {});
        });
      });
  }

  window.TSReactions = { hydrate: hydrate };
  hydrate(document);

  // 留言等列表是脚本渲染的，节点后插入时自动补挂。
  if (window.MutationObserver) {
    new MutationObserver(function (records) {
      records.forEach(function (rec) {
        Array.prototype.forEach.call(rec.addedNodes, function (node) {
          if (node.nodeType !== 1) return;
          if (node.hasAttribute && node.hasAttribute('data-react-target')) hydrate(node.parentNode || document);
          else if (node.querySelector) hydrate(node);
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  }
})();
