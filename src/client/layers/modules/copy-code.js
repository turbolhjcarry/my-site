/* 代码块复制按钮：只在正文代码块上注入，剪贴板不可用时回退到选中提示。 */
(function () {
  'use strict';

  var blocks = document.querySelectorAll('main pre');
  if (!blocks.length) return;

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (err) { reject(err); }
    });
  }

  Array.prototype.forEach.call(blocks, function (pre) {
    var code = pre.querySelector('code');
    if (!code) return;
    var wrap = pre.parentElement;
    if (wrap && wrap.classList.contains('code-wrap')) return;

    var box = document.createElement('div');
    box.className = 'code-wrap';
    pre.parentNode.insertBefore(box, pre);
    box.appendChild(pre);

    var lang = '';
    var cls = code.className || '';
    var m = cls.match(/language-([\w+-]+)/);
    if (m) lang = m[1];

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'code-copy';
    btn.textContent = lang ? lang.toUpperCase() + ' · 复制' : '复制';
    btn.setAttribute('aria-label', '复制代码');

    btn.addEventListener('click', function () {
      var text = code.textContent || '';
      copy(text).then(function () {
        btn.textContent = '已复制';
        btn.classList.add('is-done');
      }).catch(function () {
        btn.textContent = '请手动复制';
      }).then(function () {
        window.setTimeout(function () {
          btn.textContent = lang ? lang.toUpperCase() + ' · 复制' : '复制';
          btn.classList.remove('is-done');
        }, 1600);
      });
    });

    box.appendChild(btn);
  });
})();
