/* 回到顶部：滚动超过一屏后出现；reduced-motion 下直接跳转。 */
(function () {
  'use strict';

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'back-to-top';
  btn.setAttribute('aria-label', '回到顶部');
  btn.title = '回到顶部';
  btn.hidden = true;
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5l7 8h-4v6H9v-6H5z" fill="currentColor"/></svg>';
  document.body.appendChild(btn);

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function update() {
    btn.hidden = window.scrollY < 600;
  }

  btn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    var main = document.querySelector('main');
    if (main && main.focus) { main.setAttribute('tabindex', '-1'); main.focus({ preventScroll: true }); }
  });

  window.addEventListener('scroll', update, { passive: true });
  update();
})();
