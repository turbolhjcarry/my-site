/* 阅读进度条：顶部细线，宽度跟随滚动百分比；reduced-motion 下不做过渡。 */
(function () {
  'use strict';

  var bar = document.createElement('div');
  bar.className = 'reading-progress';
  bar.setAttribute('role', 'presentation');
  bar.hidden = true;
  document.body.appendChild(bar);

  var ticking = false;

  function update() {
    ticking = false;
    var doc = document.documentElement;
    var max = doc.scrollHeight - doc.clientHeight;
    if (max <= 120) { bar.hidden = true; return; }
    bar.hidden = false;
    var ratio = Math.min(1, Math.max(0, window.scrollY / max));
    bar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
})();
