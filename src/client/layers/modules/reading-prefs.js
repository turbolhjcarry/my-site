/* 阅读设置：字号 / 行距 / 版心宽度，写入 localStorage 并作用到正文容器。 */
(function () {
  'use strict';

  var KEY = 'ts-reading-prefs';
  var DEFAULTS = { size: 'm', leading: 'normal', width: 'normal' };
  var OPTIONS = {
    size: [['s', '小'], ['m', '标准'], ['l', '大']],
    leading: [['tight', '紧凑'], ['normal', '标准'], ['loose', '宽松']],
    width: [['normal', '标准'], ['narrow', '窄版']],
  };

  var prefs = DEFAULTS;
  try { prefs = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { prefs = DEFAULTS; }

  function apply() {
    var root = document.documentElement;
    root.dataset.readingSize = prefs.size;
    root.dataset.readingLeading = prefs.leading;
    root.dataset.readingWidth = prefs.width;
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* 隐私模式下忽略 */ }
  }
  apply();

  var wrap = document.createElement('div');
  wrap.className = 'reading-prefs';

  var toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'reading-prefs-toggle';
  toggle.textContent = 'Aa';
  toggle.setAttribute('aria-label', '阅读设置');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'reading-prefs-panel');

  var panel = document.createElement('div');
  panel.className = 'reading-prefs-panel';
  panel.id = 'reading-prefs-panel';
  panel.hidden = true;

  Object.keys(OPTIONS).forEach(function (key) {
    var row = document.createElement('div');
    row.className = 'reading-prefs-row';
    var label = document.createElement('span');
    label.className = 'reading-prefs-label';
    label.textContent = { size: '字号', leading: '行距', width: '版心' }[key];
    row.appendChild(label);

    var group = document.createElement('div');
    group.className = 'reading-prefs-group';
    group.setAttribute('role', 'group');
    OPTIONS[key].forEach(function (pair) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'reading-prefs-opt';
      btn.textContent = pair[1];
      btn.dataset.value = pair[0];
      btn.setAttribute('aria-pressed', prefs[key] === pair[0] ? 'true' : 'false');
      btn.addEventListener('click', function () {
        prefs[key] = pair[0];
        apply();
        Array.prototype.forEach.call(group.children, function (b) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
      });
      group.appendChild(btn);
    });
    row.appendChild(group);
    panel.appendChild(row);
  });

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  toggle.addEventListener('click', function () { setOpen(panel.hidden); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !panel.hidden) { setOpen(false); toggle.focus(); }
  });
  document.addEventListener('click', function (e) {
    if (!panel.hidden && !wrap.contains(e.target)) setOpen(false);
  });

  wrap.appendChild(panel);
  wrap.appendChild(toggle);
  document.body.appendChild(wrap);
})();
