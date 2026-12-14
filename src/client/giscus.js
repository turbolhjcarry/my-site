/* Giscus 评论：按主题切换重新注入 iframe，并保持 code-theme 同步。 */
(function () {
  'use strict';
  var mount = document.getElementById('giscus-thread');
  var configEl = document.getElementById('giscus-config');
  if (!mount || !configEl) return;

  var config;
  try { config = JSON.parse(configEl.textContent); } catch (e) { return; }
  if (!config.repo || !config.repoId || !config.categoryId) return;

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  var script = document.createElement('script');
  script.src = 'https://giscus.app/client.js';
  script.async = true;
  script.crossOrigin = 'anonymous';
  var attrs = {
    repo: config.repo,
    'repo-id': config.repoId,
    category: config.category || '',
    'category-id': config.categoryId,
    mapping: config.mapping || 'pathname',
    strict: config.strict || '0',
    'reactions-enabled': config.reactionsEnabled || '1',
    'emit-metadata': '0',
    'input-position': config.inputPosition || 'top',
    'data-theme': currentTheme(),
    lang: config.lang || 'zh-CN',
    loading: 'lazy',
  };
  Object.keys(attrs).forEach(function (key) {
    script.setAttribute('data-' + key, attrs[key]);
  });
  script.onerror = function () {
    mount.textContent = '评论组件加载失败，请检查网络或 Giscus 配置。';
  };
  mount.appendChild(script);

  function syncTheme() {
    var frame = mount.querySelector('iframe.giscus-frame');
    if (!frame || !frame.contentWindow) return;
    frame.contentWindow.postMessage({ giscus: { setConfig: { theme: currentTheme() } } }, 'https://giscus.app');
  }

  if (window.MutationObserver) {
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
})();