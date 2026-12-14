/* 知识图谱：把 relations 产出的节点与边画到 canvas，支持拖拽、悬停高亮与缩放。 */
(function () {
  'use strict';
  var canvas = document.getElementById('graph-canvas');
  var dataEl = document.getElementById('graph-data');
  var stage = canvas && canvas.parentElement;
  var tip = document.getElementById('graph-tip');
  if (!canvas || !dataEl || !stage) return;

  var graph;
  try { graph = JSON.parse(dataEl.textContent); } catch (e) { return; }
  if (!graph || !Array.isArray(graph.nodes) || !graph.nodes.length) return;

  var ctx = canvas.getContext('2d');
  var WORLD_W = 1100;
  var WORLD_H = 900;
  var nodes = graph.nodes;
  var byId = new Map(nodes.map(function (n) { return [n.id, n]; }));
  var adjacency = new Map(nodes.map(function (n) { return [n.id, new Set()]; }));
  var edges = (graph.edges || []).filter(function (e) { return byId.has(e.a) && byId.has(e.b); });
  edges.forEach(function (e) {
    adjacency.get(e.a).add(e.b);
    adjacency.get(e.b).add(e.a);
  });

  var state = {
    scale: 1, x: 0, y: 0, dpr: 1, w: 0, h: 0,
    filter: 'all', hover: null, dragging: false, moved: 0, lastX: 0, lastY: 0,
  };

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function radius(n) {
    if (n.kind === 'site') return 9;
    if (n.kind === 'folder') return 6.5;
    if (n.kind === 'project') return 5.5;
    return 3.2;
  }

  function nodeVisible(n) {
    if (state.filter === 'wiki') return n.kind !== 'project';
    if (state.filter === 'project') return n.kind === 'project' || n.kind === 'note' || n.kind === 'site';
    return true;
  }

  function edgeVisible(e) {
    if (state.filter === 'wiki') return e.kind !== 'project';
    if (state.filter === 'project') return e.kind === 'project';
    return true;
  }

  function isLight() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  function resize() {
    var rect = stage.getBoundingClientRect();
    state.w = Math.max(1, rect.width);
    state.h = Math.max(1, rect.height);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(state.w * state.dpr);
    canvas.height = Math.round(state.h * state.dpr);
    resetView();
  }

  function resetView() {
    var fit = Math.min(state.w / WORLD_W, state.h / WORLD_H);
    state.scale = fit * 0.92;
    state.x = (state.w - WORLD_W * state.scale) / 2;
    state.y = (state.h - WORLD_H * state.scale) / 2;
    draw();
  }

  function drawEdges(list, style) {
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash || []);
    var hover = state.hover;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!edgeVisible(e)) continue;
      var a = byId.get(e.a);
      var b = byId.get(e.b);
      var active = !hover || e.a === hover.id || e.b === hover.id;
      ctx.globalAlpha = hover ? (active ? style.opacityActive : style.opacityDim) : style.opacity;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (e.kind === 'wiki') {
        var mx = (a.x + b.x) / 2;
        var my = (a.y + b.y) / 2;
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        ctx.quadraticCurveTo(mx - dy * 0.07, my + dx * 0.07, b.x, b.y);
      } else {
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!state.w || !state.h) return;
    var light = isLight();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(
      state.dpr * state.scale, 0, 0, state.dpr * state.scale,
      state.dpr * state.x, state.dpr * state.y,
    );
    ctx.lineCap = 'round';

    var treeEdges = [];
    var wikiEdges = [];
    var projectEdges = [];
    edges.forEach(function (e) {
      if (e.kind === 'tree') treeEdges.push(e);
      else if (e.kind === 'wiki') wikiEdges.push(e);
      else projectEdges.push(e);
    });

    drawEdges(treeEdges, {
      color: light ? 'rgba(16,26,40,0.14)' : 'rgba(158,190,235,0.15)',
      width: 0.55, opacity: 0.9, opacityActive: 0.9, opacityDim: 0.08,
    });
    drawEdges(wikiEdges, {
      color: light ? 'rgba(10,106,158,0.26)' : 'rgba(127,212,255,0.24)',
      width: 0.8, opacity: 1, opacityActive: 1, opacityDim: 0.1,
    });
    drawEdges(projectEdges, {
      color: light ? 'rgba(160,107,0,0.5)' : 'rgba(232,198,106,0.5)',
      width: 1.1, dash: [3, 4], opacity: 1, opacityActive: 1, opacityDim: 0.1,
    });

    var hover = state.hover;
    var hoverNeighbors = hover ? adjacency.get(hover.id) : null;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!nodeVisible(n)) continue;
      var active = !hover || n.id === hover.id || hoverNeighbors.has(n.id);
      ctx.globalAlpha = hover ? (active ? 1 : 0.16) : 1;
      var r = radius(n);
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fillStyle = n.color || '#7fd4ff';
      ctx.fill();
      ctx.lineWidth = n.kind === 'site' || n.kind === 'project' || n.kind === 'folder' ? 1.4 : 0.8;
      ctx.strokeStyle = light ? 'rgba(22,38,58,0.55)' : 'rgba(5,11,22,0.9)';
      ctx.stroke();
    }

    var showNotes = state.scale > 1.3;
    for (var j = 0; j < nodes.length; j++) {
      var node = nodes[j];
      if (!nodeVisible(node)) continue;
      var related = !hover || node.id === hover.id || hoverNeighbors.has(node.id);
      var labelVisible = node.kind !== 'note' || showNotes || (hover && related);
      if (!labelVisible) continue;
      var label = node.label || '';
      if (label.length > 18) label = label.slice(0, 17) + '…';
      var fs = Math.min(15, 10 / state.scale);
      if (node.kind === 'site') fs *= 1.35;
      ctx.font = '600 ' + fs.toFixed(1) + 'px "Noto Sans SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      var tx = node.x + radius(node) + 4 / state.scale;
      var ty = node.y;
      if (node.kind === 'site') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        tx = node.x;
        ty = node.y - radius(node) - 8 / state.scale;
      }
      ctx.globalAlpha = hover ? (related ? 1 : 0.16) : 1;
      ctx.lineJoin = 'round';
      ctx.lineWidth = fs * 0.34;
      ctx.strokeStyle = light ? 'rgba(255,253,247,0.92)' : 'rgba(4,9,18,0.9)';
      ctx.strokeText(label, tx, ty);
      ctx.fillStyle = light ? '#223246' : 'rgba(237,243,253,0.94)';
      ctx.fillText(label, tx, ty);
    }
    ctx.globalAlpha = 1;
  }

  function pick(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    var wx = (clientX - rect.left - state.x) / state.scale;
    var wy = (clientY - rect.top - state.y) / state.scale;
    var best = null;
    var bestDist = Infinity;
    for (var i = nodes.length - 1; i >= 0; i--) {
      var n = nodes[i];
      if (!nodeVisible(n)) continue;
      var r = radius(n) + 8;
      var dx = n.x - wx;
      var dy = n.y - wy;
      var d = dx * dx + dy * dy;
      if (d <= r * r && d < bestDist) { best = n; bestDist = d; }
    }
    return best;
  }

  function showTip(n, clientX, clientY) {
    if (!tip) return;
    var b = document.createElement('b');
    b.textContent = n.label;
    var s = document.createElement('span');
    if (n.kind === 'folder') s.textContent = '分区 · ' + adjacency.get(n.id).size + ' 条连接';
    else if (n.kind === 'project') s.textContent = '项目 · ' + adjacency.get(n.id).size + ' 条关联 · 点击进入';
    else if (n.kind === 'site') s.textContent = '站点首页';
    else s.textContent = (n.folder || '未分区') + ' · ' + adjacency.get(n.id).size + ' 条连接';
    tip.replaceChildren(b, s);
    var rect = stage.getBoundingClientRect();
    var x = clamp(clientX - rect.left + 14, 10, Math.max(10, rect.width - 274));
    var y = clamp(clientY - rect.top + 14, 10, Math.max(10, rect.height - 76));
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    tip.hidden = false;
  }

  canvas.addEventListener('pointermove', function (e) {
    if (state.dragging) {
      var dx = e.clientX - state.lastX;
      var dy = e.clientY - state.lastY;
      state.x += dx;
      state.y += dy;
      state.moved += Math.abs(dx) + Math.abs(dy);
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      if (tip) tip.hidden = true;
      draw();
      return;
    }
    var n = pick(e.clientX, e.clientY);
    if (n !== state.hover) {
      state.hover = n;
      canvas.style.cursor = n ? 'pointer' : 'grab';
      draw();
    }
    if (n) showTip(n, e.clientX, e.clientY);
    else if (tip) tip.hidden = true;
  });

  canvas.addEventListener('pointerleave', function () {
    if (state.dragging) return;
    state.hover = null;
    if (tip) tip.hidden = true;
    canvas.style.cursor = 'grab';
    draw();
  });

  canvas.addEventListener('pointerdown', function (e) {
    state.dragging = true;
    state.moved = 0;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    canvas.classList.add('is-dragging');
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    }
  });

  canvas.addEventListener('pointerup', function (e) {
    state.dragging = false;
    canvas.classList.remove('is-dragging');
    if (canvas.releasePointerCapture) {
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    }
  });

  canvas.addEventListener('click', function (e) {
    if (state.moved > 8) return;
    var n = pick(e.clientX, e.clientY);
    if (n && n.href) window.location.href = n.href;
  });

  canvas.addEventListener('dblclick', function () { resetView(); });

  canvas.addEventListener('wheel', function (e) {
    // 不拦截普通滚动；仅 Ctrl/⌘ + 滚轮时缩放，避免用户被困在图谱区域。
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    var rect = canvas.getBoundingClientRect();
    var mx = e.clientX - rect.left;
    var my = e.clientY - rect.top;
    var wx = (mx - state.x) / state.scale;
    var wy = (my - state.y) / state.scale;
    var factor = Math.exp(-e.deltaY * 0.0012);
    state.scale = clamp(state.scale * factor, 0.45, 3);
    state.x = mx - wx * state.scale;
    state.y = my - wy * state.scale;
    draw();
  }, { passive: false });

  var buttons = document.querySelectorAll('[data-graph-filter]');
  buttons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.filter = btn.getAttribute('data-graph-filter') || 'all';
      buttons.forEach(function (b) {
        var active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      state.hover = null;
      if (tip) tip.hidden = true;
      draw();
    });
  });

  if (window.MutationObserver) {
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 140);
  });

  requestAnimationFrame(resize);
})();