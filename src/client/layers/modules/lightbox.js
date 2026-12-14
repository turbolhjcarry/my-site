/* 正文图片灯箱：点击放大、Esc 或点遮罩关闭，关闭后焦点回到原图。 */
(function () {
  'use strict';

  var selector = '.prose img, .tutorial-body img, .private-body img, .side-body img';
  var images = Array.prototype.filter.call(document.querySelectorAll(selector), function (img) {
    return !img.closest('a') && !img.hasAttribute('data-no-lightbox') && img.naturalWidth >= 240;
  });
  if (!images.length) return;

  var overlay = null;
  var opener = null;

  function close() {
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    document.body.style.overflow = '';
    if (opener && opener.focus) opener.focus();
    opener = null;
  }

  function open(img) {
    opener = img;
    overlay = document.createElement('div');
    overlay.className = 'lightbox';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '图片预览');

    var big = document.createElement('img');
    big.className = 'lightbox-img';
    big.src = img.currentSrc || img.src;
    big.alt = img.alt || '';

    var cap = document.createElement('p');
    cap.className = 'lightbox-cap';
    cap.textContent = img.alt || img.title || '';

    var hint = document.createElement('button');
    hint.type = 'button';
    hint.className = 'lightbox-close';
    hint.textContent = '关闭 (Esc)';

    overlay.appendChild(big);
    if (cap.textContent) overlay.appendChild(cap);
    overlay.appendChild(hint);

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target === hint || e.target === big) close();
    });
    document.addEventListener('keydown', function onKey(e) {
      if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); }
    });

    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    hint.focus();
  }

  images.forEach(function (img) {
    img.classList.add('is-zoomable');
    img.setAttribute('tabindex', '0');
    img.setAttribute('role', 'button');
    img.setAttribute('aria-label', (img.alt ? img.alt + '，' : '') + '点击放大查看');
    img.addEventListener('click', function () { open(img); });
    img.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(img); }
    });
  });
})();
