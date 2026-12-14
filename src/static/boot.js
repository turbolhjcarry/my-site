/* 首屏前置脚本：主题与开场状态，必须同步执行以避免闪烁。 */
try {
  var t = localStorage.getItem('lhj-theme');
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
} catch (e) {}
try {
  if (!sessionStorage.getItem('mm-boot') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.documentElement.classList.add('is-booting');
  }
} catch (e) {}
