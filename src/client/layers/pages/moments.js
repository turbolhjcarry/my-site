/* 说说页：列表渲染、编辑弹窗（焦点陷阱 + Esc）、待办勾选与后台增删改。 */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const root = $('[data-moments-admin]');
  if (!root) return;

  const editor = $('#moment-editor');
  const form = $('#moment-form');
  const msg = $('[data-editor-msg]');
  const status = $('[data-admin-status]');
  let state = null;
  let editingId = null;
  let busy = false;

  const api = async (path, options = {}) => {
    const res = await fetch(path, {
      credentials: 'same-origin',
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      location.href = '/login.html?next=/moments/';
      throw new Error('未登录');
    }
    if (!res.ok) throw new Error(data.error || '请求失败');
    return data;
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function loadState() {
    if (state) return state;
    const data = await api('/api/admin/moments');
    state = { moments: data.moments || [], todos: data.todos || [] };
    return state;
  }

  function formatNow() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function splitList(value, maxItems, maxLen) {
    return String(value || '')
      .split(/[,，\n]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, maxItems)
      .map((item) => item.slice(0, maxLen));
  }

  function setMessage(text, isError) {
    if (msg) {
      msg.textContent = text || '';
      msg.hidden = !text;
      msg.classList.toggle('is-error', !!isError);
    }
    if (status) {
      status.textContent = text || '';
      status.hidden = !text;
      status.classList.toggle('is-error', !!isError);
    }
  }

  function setBusy(next) {
    busy = next;
    $$('.moments-admin-bar button, .moment-actions button, .todo-add button, .moment-editor button')
      .forEach((btn) => { btn.disabled = next; });
  }

  async function waitForBuild(buildId) {
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      await sleep(900);
      const { build } = await api('/api/admin/build');
      if (build.status === 'error') throw new Error('构建失败，请到后台查看日志');
      if (build.id >= buildId && build.status === 'done') return;
    }
    throw new Error('构建超时，请稍后在后台确认');
  }

  async function save(message) {
    if (busy) return;
    setBusy(true);
    setMessage(message || '已保存，正在生成页面…');
    try {
      const result = await api('/api/admin/moments', {
        method: 'PUT',
        body: JSON.stringify({ moments: state.moments, todos: state.todos }),
      });
      await waitForBuild(result.buildId);
      location.reload();
    } catch (err) {
      setMessage(err.message, true);
      setBusy(false);
    }
  }

  let lastFocused = null;
  let editorKeydown = null;

  function focusables() {
    return Array.prototype.filter.call(
      editor.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      function (el) { return !el.hidden && el.offsetParent !== null; },
    );
  }

  async function openEditor(id) {
    await loadState();
    lastFocused = document.activeElement;
    editingId = id || null;
    const moment = id ? state.moments.find((item) => Number(item.id) === Number(id)) : null;
    $('#moment-editor-title').textContent = moment ? '编辑说说' : '写说说';
    form.text.value = moment ? moment.text : '';
    form.date.value = moment ? moment.date : formatNow();
    form.tags.value = moment ? (moment.tags || []).join(', ') : '';
    form.images.value = moment ? (moment.images || []).join(', ') : '';
    setMessage('');
    editor.hidden = false;
    document.body.style.overflow = 'hidden';
    form.text.focus();
    if (editorKeydown) document.removeEventListener('keydown', editorKeydown, true);
    editorKeydown = function (event) {
      if (editor.hidden) return;
      if (event.key === 'Escape') { event.preventDefault(); closeEditor(); return; }
      if (event.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', editorKeydown, true);
  }

  function closeEditor() {
    if (!editor || editor.hidden) return;
    editor.hidden = true;
    document.body.style.overflow = '';
    if (editorKeydown) { document.removeEventListener('keydown', editorKeydown, true); editorKeydown = null; }
    editingId = null;
    setMessage('');
    if (lastFocused && lastFocused.focus) lastFocused.focus();
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      await loadState();
      const text = String(form.text.value || '').trim();
      if (!text) { setMessage('说说内容不能为空', true); return; }
      const payload = {
        date: String(form.date.value || '').trim() || formatNow(),
        text,
        tags: splitList(form.tags.value, 10, 24),
        images: splitList(form.images.value, 6, 300),
      };
      if (editingId) {
        const target = state.moments.find((item) => Number(item.id) === Number(editingId));
        if (target) Object.assign(target, payload);
      } else {
        const nextId = Math.max(0, ...state.moments.map((item) => Number(item.id) || 0)) + 1;
        state.moments.push({ id: nextId, ...payload });
      }
      await save(editingId ? '已保存，正在生成页面…' : '已发布，正在生成页面…');
    });
  }

  function bindAdmin() {
    root.hidden = false;
    document.body.classList.add('is-moments-admin');
    $$('[data-moment-actions]').forEach((el) => { el.hidden = false; });
    $$('[data-todo-toggle]').forEach((btn) => { btn.disabled = false; });
    $$('[data-todo-delete]').forEach((btn) => { btn.hidden = false; });
    const addForm = $('[data-todo-add]');
    if (addForm) addForm.hidden = false;

    $('[data-moment-new]').addEventListener('click', () => openEditor(null));
    $$('[data-editor-close], [data-editor-cancel]').forEach((btn) => btn.addEventListener('click', closeEditor));
    if (editor) editor.addEventListener('click', (event) => { if (event.target === editor) closeEditor(); });
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeEditor(); });

    document.addEventListener('click', async (event) => {
      const edit = event.target.closest('[data-moment-edit]');
      if (edit) {
        const card = edit.closest('[data-moment-id]');
        await openEditor(Number(card.dataset.momentId));
        return;
      }
      const del = event.target.closest('[data-moment-delete]');
      if (del) {
        const card = del.closest('[data-moment-id]');
        if (!confirm('删除这条说说？')) return;
        await loadState();
        state.moments = state.moments.filter((item) => Number(item.id) !== Number(card.dataset.momentId));
        await save('已删除，正在生成页面…');
        return;
      }
      const toggle = event.target.closest('[data-todo-toggle]');
      if (toggle && !toggle.disabled) {
        await loadState();
        const li = toggle.closest('[data-todo-index]');
        const index = Number(li.dataset.todoIndex);
        if (!state.todos[index]) return;
        state.todos[index].done = !state.todos[index].done;
        li.classList.toggle('is-done', state.todos[index].done);
        toggle.setAttribute('aria-pressed', String(state.todos[index].done));
        toggle.setAttribute('aria-label', state.todos[index].done ? '标记为未完成' : '标记为完成');
        await save('待办已更新，正在生成页面…');
        return;
      }
      const todoDel = event.target.closest('[data-todo-delete]');
      if (todoDel) {
        const li = todoDel.closest('[data-todo-index]');
        const index = Number(li.dataset.todoIndex);
        if (!confirm('删除这条待办？')) return;
        await loadState();
        state.todos.splice(index, 1);
        await save('待办已删除，正在生成页面…');
        return;
      }
    });

    const todoAdd = $('[data-todo-add]');
    if (todoAdd) {
      todoAdd.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = String(todoAdd.todo.value || '').trim();
        if (!text) return;
        await loadState();
        state.todos.push({ text: text.slice(0, 200), done: false });
        todoAdd.todo.value = '';
        await save('待办已添加，正在生成页面…');
      });
    }
  }

  api('/api/auth/me').then(({ user }) => {
    if (user && user.role === 'admin') bindAdmin();
  }).catch(() => {});
})();