/**
 * 关系构建：把笔记双链、项目引用与标签汇总成
 * 出链（outgoing）/ 反链（backlinks）/ 图谱边（graph.edges）与统计，
 * 供知识库、图谱页与阅读页的「相关笔记」使用。
 */
import { extractWikiTargets } from './markdown.js';

const SKIP_TAG_PREFIX = '图谱/';

function collectTargets(note, resolve, byId) {
  const targets = new Set();
  for (const target of extractWikiTargets(note.body)) {
    const hit = resolve(target, note.id);
    if (!hit || hit.id === note.id || !byId.has(hit.id)) continue;
    targets.add(hit.id);
  }
  return targets;
}

function visibleTags(note) {
  return (note.tags || []).filter((t) => t && !t.startsWith(SKIP_TAG_PREFIX));
}

function genericTags(notes) {
  const count = new Map();
  for (const n of notes) for (const t of visibleTags(n)) count.set(t, (count.get(t) || 0) + 1);
  const limit = Math.max(8, Math.ceil(notes.length * 0.18));
  return new Set([...count].filter(([, c]) => c > limit).map(([t]) => t));
}

function tokenize(text) {
  const out = new Set();
  const src = String(text || '').toLowerCase();
  for (const m of src.matchAll(/[a-z][a-z0-9+#.]{2,}/g)) {
    const token = m[0].replace(/[.]+$/, '');
    if (token.length >= 3) out.add(token);
  }
  return out;
}

function projectText(pr) {
  const parts = [
    pr.display, pr.tagline, pr.summary, pr.category,
    ...(pr.stack || []),
    ...(pr.highlights || []),
    ...(pr.modules || []).map((m) => `${m.name} ${m.desc}`),
    ...(pr.challenges || []).map((c) => `${c.title} ${c.desc}`),
  ];
  if (pr.repo) {
    parts.push(pr.repo.language, pr.repo.description, ...(pr.repo.topics || []));
  }
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function normalizeTag(tag) {
  return String(tag || '').toLowerCase().replace(/\s+/g, '');
}

const GENERIC_PROJECT_TAGS = new Set([
  '项目', '笔记', '记录', '系统', '服务', '平台', '开发', '数据',
  '技术', '方案', '实践', '总结', '索引', 'moc', '学习', '方法',
]);

/** 每篇笔记的关联：双链 > 共同标签 > 同分区/同仓库。 */
function buildNoteRelations(notes, outgoing, backlinks, skipTags) {
  const related = new Map();
  const mtime = new Map(notes.map((n) => [n.id, n.mtime || 0]));
  for (const note of notes) {
    const score = new Map();
    const reasons = new Map();
    const add = (id, value, reason) => {
      if (!id || id === note.id) return;
      score.set(id, (score.get(id) || 0) + value);
      if (!reasons.has(id)) reasons.set(id, new Set());
      reasons.get(id).add(reason);
    };

    for (const id of outgoing.get(note.id) || []) add(id, 7, '双链');
    for (const id of backlinks.get(note.id) || []) add(id, 7, '反向链接');

    const ownTags = new Set(visibleTags(note));
    for (const other of notes) {
      if (other.id === note.id) continue;
      const shared = visibleTags(other).filter((t) => ownTags.has(t) && !skipTags.has(t));
      if (shared.length) add(other.id, Math.min(shared.length, 3) * 3, `共同标签：${shared.slice(0, 3).join('、')}`);
      if (note.folder && other.folder === note.folder) add(other.id, 1.5, '同分区');
      if (note.repo && other.repo && note.repo === other.repo) add(other.id, 3, '同仓库');
    }

    const rank = [...score]
      .map(([id, value]) => ({ id, value, reasons: [...(reasons.get(id) || [])] }))
      .sort((a, b) => b.value - a.value || (mtime.get(b.id) || 0) - (mtime.get(a.id) || 0) || a.id.localeCompare(b.id, 'zh'))
      .slice(0, 6);
    related.set(note.id, rank.map((r) => ({ id: r.id, score: Number(r.value.toFixed(1)), reasons: r.reasons })));
  }
  return related;
}

/** 项目与笔记：项目档案优先，其次按技术词/标签/标题命中。 */
function buildProjectRelations(projects, notes, skipTags) {
  const projectNotes = new Map();
  const noteProjects = new Map();
  const noteTokens = new Map();
  for (const note of notes) {
    const tokens = new Set([...tokenize(note.title), ...tokenize(note.base), ...tokenize(note.folder)]);
    for (const tag of visibleTags(note)) {
      if (skipTags.has(tag)) continue;
      tokens.add(normalizeTag(tag));
    }
    noteTokens.set(note.id, tokens);
  }

  for (const pr of projects) {
    const text = projectText(pr);
    const textCompact = text.replace(/\s+/g, '');
    const stackTokens = tokenize((pr.stack || []).join(' '));
    if (pr.repo) {
      for (const topic of pr.repo.topics || []) for (const t of tokenize(topic)) stackTokens.add(t);
      for (const t of tokenize(pr.repo.language)) stackTokens.add(t);
    }
    const archive = new Set(pr.noteIds || []);
    const scores = new Map();
    const reasons = new Map();
    const add = (id, value, reason) => {
      if (!id) return;
      scores.set(id, (scores.get(id) || 0) + value);
      if (!reasons.has(id)) reasons.set(id, new Set());
      reasons.get(id).add(reason);
    };

    for (const id of pr.noteIds || []) add(id, 12, '项目档案');
    for (const id of pr.relatedIds || []) add(id, 8, '人工关联');

    for (const note of notes) {
      if (archive.has(note.id)) continue;
      const tags = visibleTags(note).filter((t) => !skipTags.has(t) && !GENERIC_PROJECT_TAGS.has(t));
      const hits = [];
      let weight = 0;
      for (const tag of tags) {
        const key = normalizeTag(tag);
        const ascii = /^[a-z0-9+#.]+$/i.test(tag);
        if (ascii && key.length < 3) continue;
        const exact = stackTokens.has(key);
        if (!exact && !text.includes(key) && !textCompact.includes(key)) continue;
        hits.push(tag);
        weight += exact ? (ascii ? 5 : 4) : (ascii ? 4 : 2.5);
      }
      if (hits.length) {
        add(note.id, Math.min(weight, 15), `技术栈：${hits.slice(0, 3).join('、')}`);
      }
      const tokens = noteTokens.get(note.id) || new Set();
      const titleHit = [...stackTokens].find((t) => tokens.has(t) && t.length >= 4);
      if (titleHit && !hits.length) add(note.id, 2, `关键词：${titleHit}`);
    }

    const ranked = [...scores]
      .map(([id, value]) => ({ id, score: Number(value.toFixed(1)), reasons: [...(reasons.get(id) || [])] }))
      .filter((r) => r.score >= 3.5)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id, 'zh'))
      .slice(0, 7);
    projectNotes.set(pr.key, ranked);
    for (const r of ranked) {
      if (!noteProjects.has(r.id)) noteProjects.set(r.id, []);
      noteProjects.get(r.id).push({ key: pr.key, display: pr.display, pageHref: pr.pageHref, score: r.score });
    }
  }

  for (const list of noteProjects.values()) {
    list.sort((a, b) => b.score - a.score);
  }
  return { projectNotes, noteProjects };
}

const FOLDER_COLORS = [
  '#7fd4ff', '#e8c66a', '#6ee7b7', '#c4b5fd', '#f9a8d4', '#fca5a5',
  '#93c5fd', '#fcd34d', '#5eead4', '#a7f3d0', '#fdba74', '#a5b4fc',
];

/** 图谱数据：中心站名 → 分区 → 笔记 → 项目；坐标为构建期固定布局。 */
function buildGraph({ notes, projects, folders, relatedProjects, outgoing, noteHref, folderHref, siteHref }) {
  const folderMap = new Map();
  const folderKeys = folders.map((f) => f.key).filter((k) => k !== '根目录');
  if (folders.some((f) => f.key === '根目录')) folderKeys.push('根目录');

  folderKeys.forEach((key, i) => {
    const folder = folders.find((f) => f.key === key);
    const angle = (-Math.PI / 2) + (i / Math.max(1, folderKeys.length)) * Math.PI * 2;
    const radius = 178;
    folderMap.set(key, {
      id: `folder:${key}`,
      kind: 'folder',
      label: key === '根目录' ? '总览' : key,
      href: folder?.indexId ? noteHref(folder.indexId) : folderHref(key),
      x: 550 + Math.cos(angle) * radius,
      y: 450 + Math.sin(angle) * radius,
      angle,
      color: FOLDER_COLORS[i % FOLDER_COLORS.length],
    });
  });

  const nodes = [{
    id: 'site', kind: 'site', label: 'TURBO SPARK', href: siteHref,
    x: 550, y: 450, color: '#e8c66a',
  }, ...folderMap.values()];

  const noteNodeId = (note) => (note.isIndex ? `folder:${note.folder || '根目录'}` : `note:${note.id}`);
  const noteNodes = new Map();

  const byFolder = new Map();
  for (const note of notes) {
    const key = note.folder || '根目录';
    if (!byFolder.has(key)) byFolder.set(key, []);
    byFolder.get(key).push(note);
  }

  for (const [key, list] of byFolder) {
    const center = folderMap.get(key);
    if (!center) continue;
    const visible = list.filter((n) => !n.isIndex);
    visible.sort((a, b) => a.base.localeCompare(b.base, 'zh'));
    visible.forEach((note, i) => {
      const spread = Math.min(0.34, 0.14 + visible.length * 0.035);
      const offset = visible.length === 1 ? 0 : (i / (visible.length - 1) - 0.5) * spread * 2;
      const angle = center.angle + offset;
      const ring = 300 + (i % 3) * 32;
      const node = {
        id: noteNodeId(note),
        kind: 'note',
        label: note.base,
        href: noteHref(note.id),
        folder: key,
        x: 550 + Math.cos(angle) * ring,
        y: 450 + Math.sin(angle) * ring,
        color: center.color,
      };
      nodes.push(node);
      noteNodes.set(note.id, node);
    });
  }

  const projectNodes = [];
  projects.forEach((pr, i) => {
    const angle = (-Math.PI / 2) + (i / Math.max(1, projects.length)) * Math.PI * 2 + 0.05;
    const radius = 410;
    const node = {
      id: `project:${pr.key}`,
      kind: 'project',
      label: pr.display,
      href: pr.pageHref,
      x: 550 + Math.cos(angle) * radius,
      y: 450 + Math.sin(angle) * radius,
      color: pr.local ? '#c4b5fd' : '#7fd4ff',
    };
    nodes.push(node);
    projectNodes.push(node);
  });

  const edges = [];
  const seen = new Set();
  const pushEdge = (a, b, kind, weight = 1) => {
    if (!a || !b || a === b) return;
    const key = a < b ? `${a}|${b}|${kind}` : `${b}|${a}|${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ a, b, kind, weight });
  };

  for (const note of notes) {
    const a = noteNodeId(note);
    const folderId = `folder:${note.folder || '根目录'}`;
    if (a.startsWith('note:')) pushEdge(folderId, a, 'tree', 0.6);
    for (const target of outgoing.get(note.id) || []) {
      const other = notes.find((n) => n.id === target);
      if (other) pushEdge(a, noteNodeId(other), 'wiki', 1);
    }
  }

  for (const pr of projects) {
    const pid = `project:${pr.key}`;
    for (const rel of relatedProjects.get(pr.key) || []) {
      const note = notes.find((n) => n.id === rel.id);
      if (note) pushEdge(pid, noteNodeId(note), 'project', 1.4);
    }
  }

  return {
    nodes,
    edges,
    folders: folderKeys.length,
    noteCount: notes.filter((n) => !n.isIndex).length,
    projectCount: projects.length,
  };
}

export function buildRelations({
  notes, projects, folders = [], link,
  noteHref = (id) => id,
  folderHref = (key) => key,
  siteHref = '/',
}) {
  const byId = new Map(notes.map((n) => [n.id, n]));
  const outgoing = new Map();
  const backlinks = new Map();

  for (const note of notes) {
    const targets = collectTargets(note, link.resolve, byId);
    outgoing.set(note.id, targets);
    for (const target of targets) {
      if (!backlinks.has(target)) backlinks.set(target, new Set());
      backlinks.get(target).add(note.id);
    }
  }

  const skipTags = genericTags(notes);
  const related = buildNoteRelations(notes, outgoing, backlinks, skipTags);
  const { projectNotes, noteProjects } = buildProjectRelations(projects, notes, skipTags);

  const graph = buildGraph({
    notes, projects, folders, relatedProjects: projectNotes, outgoing,
    noteHref, folderHref, siteHref,
  });

  return {
    outgoing,
    backlinks,
    related,
    projectNotes,
    noteProjects,
    graph,
    stats: {
      notes: notes.length,
      projects: projects.length,
      links: [...outgoing.values()].reduce((n, set) => n + set.size, 0),
      backlinked: backlinks.size,
      related: [...related.values()].reduce((n, list) => n + list.length, 0),
    },
  };
}

