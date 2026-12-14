/* 访问统计：页面加载后上报一次路径；纯静态部署没有接口时静默忽略。 */
(function () {
  'use strict';
  if (location.protocol === 'file:') return;
  var path = location.pathname;
  if (/\.(css|js|json|xml|ico|png|jpg|webp|svg|wav|woff2)$/i.test(path)) return;
  try {
    fetch('/api/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: path }),
      keepalive: true,
    }).catch(function () { /* 静态部署无接口 */ });
  } catch (e) { /* 忽略 */ }
})();
