/* 友链申请表单：提交到 /api/contact（kind=link），带蜜罐字段与基本校验。 */
(function () {
  'use strict';

  var form = document.getElementById('link-apply-form');
  var status = document.getElementById('link-apply-status');
  if (!form || !status) return;

  function say(text, kind) {
    status.textContent = text;
    status.dataset.kind = kind || 'info';
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = new FormData(form);
    var payload = {
      kind: 'link',
      name: String(data.get('name') || '').trim(),
      website: String(data.get('website') || '').trim(),
      message: String(data.get('message') || '').trim(),
      email: String(data.get('email') || '').trim(),
      hp: String(data.get('hp') || '').trim(),
    };
    if (!payload.name || !payload.website || !payload.message) {
      say('请填写站点名称、地址与简介。', 'error');
      return;
    }
    var submit = form.querySelector('.link-apply-submit');
    if (submit) submit.disabled = true;
    say('提交中…');

    fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
      .then(function (r) {
        if (!r.ok) throw new Error((r.body && r.body.error) || '提交失败');
        form.reset();
        say('已收到，审核后会加入友链列表。', 'ok');
      })
      .catch(function (err) {
        say(String(err.message || '提交失败，请稍后再试。'), 'error');
      })
      .then(function () { if (submit) submit.disabled = false; });
  });
})();
