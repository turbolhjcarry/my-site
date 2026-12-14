/**
 * 构建入口（零依赖）。
 * 流程：清空 dist → 读取数据与知识库 → 合并游戏/电竞/ACG/成就 → 渲染页面（两遍）
 *      → 生成搜索索引（元数据 + 按分区正文分片）→ sitemap/robots/feed/ICS
 *      → 复制静态资产 → 预压缩（br/gz，按内容 hash 缓存）→ 输出统计
 * 无笔记模式：vault 缺失或为空时照常构建，知识库相关页面显示空状态。
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import os from 'node:os';
import { promisify } from 'node:util';
import * as esbuild from 'esbuild';
import { createEngine, scanHeadingIds, renderPlainMarkdown, escapeHtml } from './src/core/markdown.js';
import { loadVault, createLinkIndex } from './src/core/vault.js';
import { createRedactor, isPrivateNote } from './src/core/privacy.js';
import { buildRelations } from './src/core/relations.js';
import { buildGameLibrary } from './src/core/games.js';
import { renderPage, makeUrl, ALL_SECTIONS, layerFilesForSection } from './src/site/layout.js';
import { reloadPage, archivePage, knowledgePage, notePage, projectsPage, projectPage, aboutPage, folderPage, gamesPage, gameDetailPage, esportsPage, tutorialsPage, achievementsPage, messagesPage, accountPage, linksPage, acgPage, privatePage, updatesPage, momentsPage, authPage, adminPage, notFoundPage, graphPage, noteUrl, siteMapPage, tagsPage, calendarPage, eventMonths, MAINLINE, PROJECT_FOLDERS, isProjectFolder } from './src/site/pages.js';

const ROOT = import.meta.dirname;
const DIST = path.join(ROOT, 'dist');
const skipped = [];
const htmlPages = [];
/** 页面路径 → 内容最后修改时间，供 sitemap 标注 lastmod。 */
const lastmodByPath = new Map();
cleanDist(DIST);

/** 逐个删除，被浏览器占用的文件跳过（Windows 下整目录 rm 会 EPERM）。 */
function cleanDist(dir) {
  if (!fs.existsSync(dir)) return;
  const stack = [dir];
  const dirs = [];
  while (stack.length) {
    const d = stack.pop();
    dirs.push(d);
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; } // 目录被宿主环境的异步清理移除时跳过
    for (const e of entries) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) stack.push(abs);
      else {
        try { fs.unlinkSync(abs); } catch {
          // 文件被占用或宿主环境的安全删除机制失败时跳过；同名文件会在写入时覆盖
          skipped.push(abs);
        }
      }
    }
  }
  for (const d of dirs.sort((a, b) => b.length - a.length)) {
    if (d === dir) continue;
    try { fs.rmdirSync(d); } catch { /* 非空或占用 */ }
  }
}

const profile = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/profile.json'), 'utf8'));

// 敏感配置（知识库绝对路径、脱敏词典）放在已被 gitignore 的 data/privacy.local.json，
// 仓库里的 profile.json 只保留通用骨架，避免公开仓库泄露公司名与内网域名。
const LOCAL_CONFIG = path.join(ROOT, 'data/privacy.local.json');
if (fs.existsSync(LOCAL_CONFIG)) {
  let local;
  try {
    local = JSON.parse(fs.readFileSync(LOCAL_CONFIG, 'utf8'));
  } catch (err) {
    throw new Error(`data/privacy.local.json JSON 解析失败：${err.message}`);
  }
  if (local && typeof local === 'object') {
    if (local.vault) profile.vault = String(local.vault);
    const privacy = (profile.privacy = profile.privacy || {});
    if (Array.isArray(local.rules)) {
      privacy.rules = [...(Array.isArray(privacy.rules) ? privacy.rules : []), ...local.rules];
    }
    if (Array.isArray(local.excludeFolders)) {
      privacy.excludeFolders = [...new Set([...(privacy.excludeFolders || []), ...local.excludeFolders])];
    }
  }
}
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const SITE_URL = String(profile.siteUrl || '').replace(/\/+$/, '');
const ghRepos = readJson('data/github.json', []);
const ghExtra = readJson('data/github-extra.json', { repos: {} });
const gamesData = readJson('data/games.json', { updated: '', games: [] });
const steamLibrary = readJson('data/steam-library.json', { updated: '', games: [] });
const esportsData = readJson('data/esports.json', { titles: [], events: [], teams: [], milestones: [] });
const liquipediaData = readJson('data/esports-liquipedia.json', { titles: [], players: [], posters: [] });
const linksData = readJson('data/links.json', { groups: [] });
const momentsData = readJson('data/moments.json', { author: {}, status: {}, todos: [], moments: [] });
const musicData = readJson('data/music.json', { tracks: [] });
const updatesData = readJson('data/updates.json', { updated: '', entries: [] });
const acgData = readJson('data/acg.json', { items: [] });

const achievementsData = readJson('data/achievements.json', { games: [], items: [] });

function readJson(rel, fallback) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    console.warn(`! 缺少 ${rel}，使用空数据`);
    return fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (err) {
    throw new Error(`${rel} JSON 解析失败：${err.message}`);
  }
}

// ---------- 知识库 ----------
const redact = createRedactor(profile.privacy);
const STATIC_MODE = process.env.SITE_STATIC === '1' || profile.deployMode === 'static';
const VAULT_PATH = process.env.SITE_VAULT || profile.vault || '';
// 路径为空时不能 resolve（会落到项目根并扫描整个仓库），直接视为未配置。
const vaultDir = VAULT_PATH ? path.resolve(VAULT_PATH) : '';
let rawNotes = [];
let vaultMode = 'ready';
if (!vaultDir || !fs.existsSync(vaultDir)) {
  vaultMode = 'missing';
  console.warn(`! 知识库目录不存在：${VAULT_PATH || '（未配置）'}，以无笔记模式构建（知识库相关页面为空）。`);
} else {
  rawNotes = loadVault(vaultDir);
  if (!rawNotes.length) {
    vaultMode = 'empty';
    console.warn(`! 知识库为空：${VAULT_PATH}，以无笔记模式构建。`);
  }
}
if (rawNotes.length && !(profile.privacy?.rules || []).length) {
  console.warn('! 未配置任何脱敏规则（data/privacy.local.json 缺失或 rules 为空），笔记正文将原样发布。');
}
const privateNotes = rawNotes.filter((n) => isPrivateNote(n, profile.privacy));
const privateLink = createLinkIndex(privateNotes);
const privateById = new Map(privateNotes.map((n) => [n.id, n]));
const notes = rawNotes
  .filter((n) => !isPrivateNote(n, profile.privacy))
  .map((n) => ({
    ...n,
    body: redact(n.body),
    title: redact(n.title),
    tags: n.tags.map(redact),
    aliases: n.aliases.map(redact),
  }));
const byId = new Map(notes.map((n) => [n.id, n]));
const link = createLinkIndex(notes);

let currentId = null;
const url = makeUrl(profile.basePath);
const ctx = {
  profile,
  url,
  notes,
  byId,
  renderPage: (opts) => renderPage({ ctx, ...opts }),
};
const headingIds = new Map();
const engine = createEngine({
  resolve: (target, alias) => {
    const hit = link.resolve(target, currentId);
    if (!hit) {
      const ph = privateLink.resolve(target, currentId);
      if (!ph) return null;
      const pn = privateById.get(ph.id);
      return { id: ph.id, label: pn ? pn.base : ph.id.split('/').pop(), private: true };
    }
    const note = byId.get(hit.id);
    return {
      id: hit.id,
      label: note ? note.base : hit.id.split('/').pop(),
      index: note?.isIndex,
      anchors: headingIds.get(hit.id),
    };
  },
  noteUrl: (id) => noteUrl(ctx, id),
});
ctx.engine = engine;
ctx.version = pkg.version;
ctx.staticMode = STATIC_MODE;
ctx.vaultMode = vaultMode;

/** 资源内容指纹：给 app.css / app.js / 图层加 ?v=，改版后不会被浏览器旧缓存挡住。 */
const assetVersions = new Map();
ctx.assetVersion = (rel) => {
  if (assetVersions.has(rel)) return assetVersions.get(rel);
  let hash = '0';
  try {
    hash = crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex').slice(0, 8);
  } catch { /* 缺文件时退回 0，不影响构建 */ }
  assetVersions.set(rel, hash);
  return hash;
};

ctx.folderOf = link.folderIndex;
ctx.folderPageUrl = (key) => url('knowledge', 'f', key) + '.html';
ctx.orderedNotes = notes;

// ---------- 渲染笔记 ----------
const stats = { notes: notes.length, folders: 0, headings: 0, wikiLinks: 0, unresolved: 0, snippets: 0, codeLines: 0, bytes: 0, repos: ghRepos.length, commits: 0 };
ctx.stats = stats;
const statByNote = new Map();
const unresolvedList = [];
const searchDocs = [];
const feedItems = [];
const renderedByNote = new Map();

ctx.statByNote = statByNote;

/** 第一遍：轻量扫描标题 id，第二遍渲染时复用，避免重复跑 marked/highlight。 */
const headingIdList = new Map();
for (const note of notes) {
  currentId = note.id;
  const ids = scanHeadingIds(note.body, (target) => link.resolve(target, currentId));
  headingIdList.set(note.id, ids);
  headingIds.set(note.id, new Set(ids));
}

for (const note of notes) {
  currentId = note.id;
  const rendered = engine.render(note.body, headingIdList.get(note.id));
  let snippets = 0;
  let codeLines = 0;
  for (const m of note.body.matchAll(/^ {0,3}(?:`{3,}|~{3,})[^\n]*\n([\s\S]*?)^ {0,3}(?:`{3,}|~{3,})[ \t]*$/gm)) {
    snippets++;
    codeLines += m[1].split('\n').filter((l) => l.trim()).length;
  }
  stats.headings += rendered.toc.length + 1;
  stats.wikiLinks += rendered.wikiCount;
  stats.unresolved += rendered.unresolved.count;
  stats.snippets += snippets;
  stats.codeLines += codeLines;
  stats.bytes += note.bytes;
  statByNote.set(note.id, { headings: rendered.toc.length + 1, wiki: rendered.wikiCount });
  for (const u of rendered.unresolved.items) unresolvedList.push(`${note.id} → ${u}`);
  for (const w of rendered.warnings) console.warn(`  ! ${note.id}: ${w}`);

  const href = noteUrl(ctx, note.id);
  for (const s of rendered.sections) {
    searchDocs.push({
      note: note.id,
      title: note.title,
      sec: s.h || note.title,
      lvl: s.lvl,
      href: href + (s.a ? `#${s.a}` : ''),
      folder: note.folder || '根目录',
      tags: note.tags.filter((t) => !t.startsWith('图谱/')),
      aliases: note.aliases,
      text: s.t,
      index: note.isIndex,
    });
  }

  renderedByNote.set(note.id, rendered);
  feedItems.push({
    title: note.title,
    href,
    date: new Date(note.mtime),
    desc: (rendered.sections.find((s) => s.t)?.t || '').replace(/\s+/g, ' ').trim().slice(0, 160),
  });
}
currentId = null;

// ---------- 分区 ----------
function firstQuote(body) {
  const lines = body.split('\n');
  let fence = false;
  for (const line of lines) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const m = line.match(/^ {0,3}>+\s?(.+)$/);
    if (m) {
      let t = m[1].replace(/\[\[([^\[\]]+)\]\]/g, (_, inner) => {
        const p = inner.split('|');
        return p.length > 1 ? p[p.length - 1] : p[0].split('#')[0].split('/').pop();
      }).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim();
      return t.length > 150 ? t.slice(0, 150) + '…' : t;
    }
  }
  return '';
}

const folders = [];
const folderMap = new Map();
for (const n of notes) {
  const key = n.folder || '根目录';
  if (!folderMap.has(key)) {
    const f = { key, label: key, notes: [], indexId: null, desc: '' };
    folderMap.set(key, f);
    folders.push(f);
  }
  folderMap.get(key).notes.push(n);
}
for (const f of folders) {
  if (f.key === '根目录') { f.label = '总览与暂存'; continue; }
  const idx = link.folderIndex.get(f.key);
  f.indexId = idx || null;
  if (idx) f.desc = firstQuote(byId.get(idx).body);
}
const order = new Map();
MAINLINE.forEach((k, i) => order.set(k, i));
PROJECT_FOLDERS.forEach((k, i) => order.set(k, 100 + i));
folders.sort((a, b) => {
  const oa = order.has(a.key) ? order.get(a.key) : (a.key === '根目录' ? 900 : 200);
  const ob = order.has(b.key) ? order.get(b.key) : (b.key === '根目录' ? 900 : 200);
  if (oa !== ob) return oa - ob;
  return b.notes.length - a.notes.length || a.key.localeCompare(b.key, 'zh');
});
ctx.folders = folders;
stats.folders = folders.filter((f) => f.key !== '根目录').length;

// ---------- 项目 ----------
const repoArchive = new Map();
for (const n of notes) {
  if (!n.repo) continue;
  const m = String(n.repo).match(/github\.com\/([^/]+)\/([^/.]+)/);
  if (m) repoArchive.set(m[2].toLowerCase(), n.id);
}

const catIndex = (c) => profile.categories.indexOf(c) + 1;
const plainMarked = engine.marked;

function readmeFor(name, repo) {
  const file = path.join(ROOT, 'data/readmes', `${name}.md`);
  if (!fs.existsSync(file)) return '';
  const src = redact(fs.readFileSync(file, 'utf8'));
  return renderPlainMarkdown(plainMarked, src, {
    repoUrl: repo.html_url,
    transformLink: (href) => `${repo.html_url}/blob/${repo.default_branch}/${href.replace(/^\.\//, '')}`,
    transformImage: (src) => `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/${src.replace(/^\.\//, '')}`,
  });
}

const projects = [];
for (const repo of ghRepos) {
  const ov = profile.projects[repo.name] || {};
  const extra = ghExtra.repos[repo.name] || {};
  const configuredId = ov.note || repoArchive.get(repo.name.toLowerCase()) || null;
  const archiveId = configuredId && byId.has(configuredId) ? configuredId : null;
  const langs = Object.entries(extra.languages || {}).filter(([, v]) => v > 0).slice(0, 4);
  projects.push({
    key: repo.name,
    slug: repo.name,
    display: redact(ov.display || repo.name),
    category: ov.category || '个人项目',
    categoryIndex: catIndex(ov.category || '个人项目'),
    tagline: redact(ov.tagline || repo.description || ''),
    highlights: (ov.highlights || []).map(redact),
    featured: !!ov.featured,
    featuredRank: ov.featuredRank ?? 99,
    local: false,
    isGitHub: true,
    repo,
    repoUrl: repo.html_url,
    pageHref: url('projects', repo.name) + '.html',
    archiveId,
    archiveHref: archiveId ? noteUrl(ctx, archiveId) : null,
    noteIds: archiveId ? [archiveId] : [],
    relatedIds: [],
    readmeHtml: readmeFor(repo.name, repo),
    langBreakdown: langs,
    langBars: langs.length ? `<div class="langbars-inline">${langs.map(([l, v]) => `<span class="langchip"><i data-l="${l}"></i>${l} ${v}%</span>`).join('')}</div>` : '',
    stackTop: repo.language || langs[0]?.[0] || '—',
    commitCount: extra.commits ?? null,
    pushedShort: (repo.pushed_at || '').slice(0, 10),
  });
}
for (const wp of profile.localProjects || []) {
  const noteIds = (wp.notes || []).filter((id) => byId.has(id));
  const relatedIds = (wp.related || []).filter((id) => byId.has(id));
  const archiveId = noteIds[0] || null;
  const stack = (wp.stack || []).map(redact);
  projects.push({
    key: wp.slug,
    slug: wp.slug,
    display: redact(wp.display),
    category: wp.category || '工作项目',
    categoryIndex: catIndex(wp.category || '工作项目'),
    tagline: redact(wp.tagline),
    summary: redact(wp.summary),
    role: redact(wp.role),
    period: redact(wp.period),
    stack,
    stats: (wp.stats || []).map((s) => ({ n: redact(s.n), l: redact(s.l) })),
    modules: (wp.modules || []).map((m) => ({ name: redact(m.name), desc: redact(m.desc) })),
    challenges: (wp.challenges || []).map((c) => ({ title: redact(c.title), desc: redact(c.desc) })),
    privacy: redact(wp.privacy),
    highlights: (wp.highlights || []).map(redact),
    featured: !!wp.featured,
    featuredRank: wp.featuredRank ?? 99,
    local: true,
    isGitHub: false,
    repo: null,
    repoUrl: null,
    pageHref: url('projects', wp.slug) + '.html',
    archiveId,
    archiveHref: archiveId ? noteUrl(ctx, archiveId) : null,
    noteIds,
    relatedIds,
    readmeHtml: '',
    langBreakdown: [],
    langBars: stack.map((s) => `<span class="chip chip-ghost">${escapeHtml(s)}</span>`).join(''),
    stackTop: stack[0] || '内部交付',
    commitCount: null,
    pushedShort: '',
  });
}
stats.commits = projects.reduce((a, p) => a + (p.commitCount || 0), 0);
ctx.projects = projects;
ctx.music = musicData;
const gameLibrary = buildGameLibrary(gamesData.games || [], steamLibrary.games || []);
ctx.games = gameLibrary.games;
ctx.gamesMeta = { ...gameLibrary.meta, updated: steamLibrary.updated || gamesData.updated || '' };
ctx.games = ctx.games.map((g) => ({ ...g, href: url('games', g.slug) + '.html' }));
const mergedTitles = [...(esportsData.titles || [])];
for (const t of (liquipediaData.titles || [])) {
  if (!mergedTitles.some((x) => x.key === t.key)) mergedTitles.push(t);
}
ctx.esports = {
  ...esportsData,
  titles: mergedTitles,
  players: liquipediaData.players || [],
  posters: liquipediaData.posters || [],
};
ctx.updates = updatesData;
ctx.acg = acgData;

ctx.achievements = achievementsData;
ctx.links = linksData;
ctx.moments = momentsData;
ctx.featuredProjects = projects
  .filter((p) => p.featured)
  .sort((a, b) => a.featuredRank - b.featuredRank);
const projectByNote = new Map();
for (const pr of projects) {
  for (const id of pr.noteIds || []) {
    if (!projectByNote.has(id)) projectByNote.set(id, pr);
  }
}
ctx.projectByNote = projectByNote;
const relations = buildRelations({
  notes, projects, folders, link,
  noteHref: (id) => noteUrl(ctx, id),
  folderHref: (key) => (key && key !== '根目录' ? ctx.folderPageUrl(key) : ctx.url('knowledge', 'index.html')),
  siteHref: ctx.url(),
});
ctx.relations = relations;

// ---------- 学习路线：由知识库分区与索引双链顺序生成 ----------
const PATH_COLORS = ['#7fd4ff', '#e8c66a', '#6ee7b7', '#c4b5fd', '#f9a8d4', '#fca5a5', '#93c5fd', '#fcd34d', '#5eead4', '#a7f3d0', '#fdba74', '#a5b4fc'];
const pathRank = (key) => {
  const i = MAINLINE.indexOf(key);
  return i === -1 ? 100 : i;
};
const learningPaths = folders
  .filter((f) => f.key !== '根目录' && f.key !== '社会文件' && !isProjectFolder(f.key) && f.notes.some((n) => !n.isIndex))
  .sort((a, b) => pathRank(a.key) - pathRank(b.key) || b.notes.length - a.notes.length || a.key.localeCompare(b.key, 'zh'))
  .map((f, index) => {
    const indexNote = f.indexId ? byId.get(f.indexId) : null;
    const ordered = [];
    if (indexNote) {
      for (const id of relations.outgoing.get(indexNote.id) || []) {
        const n = byId.get(id);
        if (n && !n.isIndex && (n.folder || '根目录') === f.key && !ordered.includes(id)) ordered.push(id);
      }
    }
    const rest = f.notes
      .filter((n) => !n.isIndex && !ordered.includes(n.id))
      .sort((a, b) => a.base.localeCompare(b.base, 'zh'))
      .map((n) => n.id);
    const stepIds = [...(indexNote ? [indexNote.id] : []), ...ordered, ...rest].slice(0, 9);
    const steps = stepIds.map((id, i) => {
      const n = byId.get(id);
      const rendered = renderedByNote.get(id);
      const plain = (rendered?.sections.find((s) => s.t)?.t || firstQuote(n.body) || '').replace(/\s+/g, ' ').trim();
      return {
        id,
        title: n.isIndex ? `${f.label} · 分区总览` : n.title,
        href: noteUrl(ctx, id),
        summary: n.isIndex ? `先看「${f.label}」分区索引，建立主题地图，再按下面顺序阅读。` : plain.length > 96 ? `${plain.slice(0, 96)}…` : plain,
        minutes: Math.min(30, Math.max(6, Math.round(n.bytes / 900))),
        level: n.isIndex ? '总览' : i <= 2 ? '入门' : i <= 5 ? '进阶' : '实践',
        intro: n.isIndex,
      };
    });
    return {
      key: f.key,
      label: f.label,
      color: PATH_COLORS[index % PATH_COLORS.length],
      desc: indexNote ? firstQuote(indexNote.body) : '',
      notesCount: f.notes.filter((n) => !n.isIndex).length,
      count: steps.length,
      minutes: steps.reduce((n, s) => n + s.minutes, 0),
      anchor: `path-${index + 1}`,
      steps,
    };
  });
ctx.learningPaths = learningPaths;
const langCount = new Map();
for (const r of ghRepos) langCount.set(r.language || '其他', (langCount.get(r.language || '其他') || 0) + 1);
ctx.langStats = [...langCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

// ---------- 笔记页（依赖项目映射，放在项目之后写盘） ----------
for (const note of notes) {
  currentId = note.id;
  const rel = path.join('notes', ...note.id.split('/')) + '.html';
  writeFile(rel, notePage(ctx, note, renderedByNote.get(note.id)));
  const stamp = new Date(note.mtime).toISOString();
  lastmodByPath.set(pagePath(rel), stamp.slice(0, 10));
}
currentId = null;

// ---------- 站点页面 ----------
await bundleIslands();
writeFile('index.html', reloadPage(ctx));
writeFile('archive.html', archivePage(ctx));
writeFile(path.join('knowledge', 'index.html'), knowledgePage(ctx));
for (const f of folders) writeFile(path.join('knowledge', 'f', f.key) + '.html', folderPage(ctx, f));
writeFile(path.join('graph', 'index.html'), graphPage(ctx));
writeFile(path.join('projects', 'index.html'), projectsPage(ctx));
writeFile('about.html', aboutPage(ctx));
for (const pr of projects) writeFile(path.join('projects', pr.slug) + '.html', projectPage(ctx, pr));
writeFile(path.join('games', 'index.html'), gamesPage(ctx));
for (const g of ctx.games) writeFile(path.join('games', g.slug) + '.html', gameDetailPage(ctx, g));
writeFile(path.join('esports', 'index.html'), esportsPage(ctx));
writeFile(path.join('tutorials', 'index.html'), tutorialsPage(ctx));
writeFile(path.join('achievements', 'index.html'), achievementsPage(ctx));
writeFile(path.join('messages', 'index.html'), messagesPage(ctx));

writeFile(path.join('links', 'index.html'), linksPage(ctx));
writeFile(path.join('moments', 'index.html'), momentsPage(ctx));
writeFile(path.join('acg', 'index.html'), acgPage(ctx));
writeFile('private.html', privatePage(ctx));
writeFile('updates.html', updatesPage(ctx));
if (!STATIC_MODE) {
  writeFile('account.html', accountPage(ctx), { noindex: true });
  writeFile('login.html', authPage(ctx, 'login'), { noindex: true });
  writeFile('register.html', authPage(ctx, 'register'), { noindex: true });
  writeFile('admin.html', adminPage(ctx), { noindex: true });
}
writeFile('404.html', notFoundPage(ctx), { noindex: true });
writeFile('sitemap.html', siteMapPage(ctx));
writeFile(path.join('tags', 'index.html'), tagsPage(ctx));
writeFile(path.join('esports', 'calendar.html'), calendarPage(ctx));
writeCalendarIcs();

// 搜索索引拆成轻量元数据 + 按知识库分区的正文分片：首屏不下载全文。
const shardByFolder = new Map();
const shardList = [];
const noteDescriptors = [];
const seenSearchNote = new Set();
for (const doc of searchDocs) {
  if (!shardByFolder.has(doc.folder)) {
    const key = `s${shardList.length}`;
    const shard = { key, folder: doc.folder, href: url('assets', 'search', `${key}.json`), docs: [] };
    shardByFolder.set(doc.folder, shard);
    shardList.push(shard);
  }
  shardByFolder.get(doc.folder).docs.push(doc);
  if (!seenSearchNote.has(doc.note)) {
    seenSearchNote.add(doc.note);
    noteDescriptors.push({
      note: doc.note,
      title: doc.title,
      folder: doc.folder,
      tags: doc.tags,
      aliases: doc.aliases,
      href: doc.href.split('#')[0],
      index: doc.index,
      shard: shardByFolder.get(doc.folder).key,
    });
  }
}
writeFile(path.join('assets', 'search-index.json'), JSON.stringify({
  builtAt: new Date().toISOString(),
  notes: noteDescriptors,
  sectionCount: searchDocs.length,
  projects: projects.map((p) => ({ title: p.display, text: p.tagline, href: p.pageHref, category: p.category })),
  shards: shardList.map(({ key, folder, href, docs }) => ({ key, folder, href, sections: docs.length })),
}));
for (const shard of shardList) {
  writeFile(path.join('assets', 'search', `${shard.key}.json`), JSON.stringify({ docs: shard.docs }));
}
const minifyAsset = (file, loader) => esbuild.transformSync(
  fs.readFileSync(path.join(ROOT, file), 'utf8'),
  { loader, minify: true, legalComments: 'none' },
).code;
const notoExtRange = fs.readFileSync(path.join(ROOT, 'src/assets/fonts/noto-ext-range.txt'), 'utf8').trim();
writeFile(path.join('assets', 'app.css'), minifyAsset('src/client/app.css', 'css').replaceAll('__NOTO_EXT_RANGE__', notoExtRange));
writeFile(path.join('assets', 'app.js'), minifyAsset('src/client/app.js', 'js'));
for (const name of ['auth.js', 'admin.js', 'graph.js', 'giscus.js']) {
  writeFile(path.join('assets', name), minifyAsset(`src/client/${name}`, 'js'));
}
const layersDir = path.join(ROOT, 'src/client/layers');
function listLayerFiles(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listLayerFiles(path.join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}
if (fs.existsSync(layersDir)) {
  for (const rel of listLayerFiles(layersDir)) {
    const ext = path.extname(rel).slice(1);
    const src = fs.readFileSync(path.join(layersDir, rel), 'utf8');
    const out = ext === 'css' || ext === 'js'
      ? esbuild.transformSync(src, { loader: ext, minify: true, legalComments: 'none' }).code
      : src;
    writeFile(path.join('assets', 'layers', rel), out);
  }
  // 每个页面分区合并为一个 CSS 包 + 一个 JS 包，页面不再逐层发起十几个小请求。
  for (const section of ALL_SECTIONS) {
    for (const staticMode of [false, true]) {
      const key = `${section}${staticMode ? '-static' : ''}`;
      const files = layerFilesForSection(section, staticMode);
      for (const ext of ['css', 'js']) {
        const source = files.filter((f) => f.endsWith(`.${ext}`))
          .map((f) => fs.readFileSync(path.join(layersDir, f), 'utf8'))
          .join(ext === 'js' ? '\n;\n' : '\n');
        if (!source.trim()) continue;
        writeFile(
          path.join('assets', 'layers', 'bundle', `${key}.${ext}`),
          esbuild.transformSync(source, { loader: ext, minify: true, legalComments: 'none' }).code,
        );
      }
    }
  }
}
/** 字体源料（subset）只用于生成 core/ext，不随站点发布。 */
for (const asset of ['src/assets/fonts/NotoSansSC-core.woff2', 'src/assets/fonts/NotoSansSC-ext.woff2', 'src/assets/fonts/noto-ext-range.txt']) {
  if (!fs.existsSync(path.join(ROOT, asset))) throw new Error(`缺少字体资产：${asset}（请先运行子集化脚本生成）`);
}
const ASSET_COPY_SKIP = new Set(['NotoSansSC-subset.woff2', 'noto-ext-range.txt']);
fs.cpSync(path.join(ROOT, 'src/assets'), path.join(DIST, 'assets'), {
  recursive: true,
  filter: (src) => !ASSET_COPY_SKIP.has(path.basename(src)),
});
const achievementsImages = path.join(ROOT, 'src/static/achievements');
if (fs.existsSync(achievementsImages)) {
  fs.cpSync(achievementsImages, path.join(DIST, 'assets/achievements'), { recursive: true });
}
fs.copyFileSync(path.join(ROOT, 'src/static/manifest.webmanifest'), path.join(DIST, 'manifest.webmanifest'));
fs.copyFileSync(path.join(ROOT, 'src/static/boot.js'), path.join(DIST, 'assets', 'boot.js'));
writeSeoFiles();
writeFeed();

// ---------- Service Worker ----------
writeServiceWorker();

async function bundleIslands() {
  const out = path.join(DIST, 'assets', 'islands.js');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/islands/index.jsx')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2020'],
    jsx: 'automatic',
    alias: {
      react: 'preact/compat',
      'react/jsx-runtime': 'preact/jsx-runtime',
      'react-dom': 'preact/compat',
      'react-dom/client': 'preact/compat',
    },
    define: { 'process.env.NODE_ENV': '"production"' },
    outfile: out,
    logLevel: 'warning',
  });
  return fs.statSync(out).size;
}

/** 对全部公开产物取内容指纹；任何页面、数据或资产变化都会换掉 SW 缓存桶。 */
function distFingerprint() {
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (!/\.(?:br|gz)$/.test(entry.name)) files.push(abs);
    }
  };
  walk(DIST);
  const hash = crypto.createHash('sha1');
  // 时间戳文件与 SW 自身不参与指纹，避免内容没变也换缓存桶。
  const volatile = new Set(['search-index.json', 'feed.xml', 'sw.js']);
  for (const file of files.filter((f) => !volatile.has(path.basename(f)))) {
    hash.update(path.relative(DIST, file).replace(/\\/g, '/'));
    hash.update(fs.readFileSync(file));
  }
  return hash.digest('hex').slice(0, 10);
}

function writeServiceWorker() {
  const buildId = distFingerprint();
  const sw = fs.readFileSync(path.join(ROOT, 'src/static/sw.js'), 'utf8')
    .replaceAll('__BUILD_ID__', buildId)
    .replaceAll('__APP_CSS_URL__', `${url('assets', 'app.css')}?v=${ctx.assetVersion('src/client/app.css')}`)
    .replaceAll('__APP_JS_URL__', `${url('assets', 'app.js')}?v=${ctx.assetVersion('src/client/app.js')}`)
    .replaceAll('__FAVICON_URL__', url('assets', 'p3r', 'favicon.ico'));
  fs.writeFileSync(path.join(DIST, 'sw.js'), sw);
}

function pagePath(rel) {
  const p = rel.replace(/\\/g, '/');
  const pathname = p === 'index.html'
    ? '/'
    : '/' + p.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
  return pathname.split('/').map(encodeURIComponent).join('/');
}

function writeFile(rel, content, opts = {}) {
  const abs = path.join(DIST, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (rel.endsWith('.html')) {
    if (!opts.noindex) htmlPages.push(pagePath(rel));
    const canonical = (SITE_URL || '') + pagePath(rel);
    content = String(content)
      .replaceAll('__CANONICAL__', canonical)
      .replaceAll('__SITE_URL__', SITE_URL);
  }
  fs.writeFileSync(abs, content);
}

/** 赛事日历 ICS：月份由赛事周期文案解析，属于估算值，描述里明确标注。 */
function writeCalendarIcs() {
  const e = ctx.esports || { titles: [], events: [] };
  const titleByKey = new Map((e.titles || []).map((t) => [t.key, t.name]));
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const year0 = new Date().getFullYear();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TURBO SPARK//Esports Calendar//CN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:电竞赛事周期（估算）',
  ];
  for (const ev of e.events || []) {
    const months = eventMonths(ev.cycle);
    if (!months.length) continue;
    // 跨年周期（如 12–1 月）拆成两段，避免生成非法区间。
    const segments = months[0] <= months[months.length - 1]
      ? [[months[0], months[months.length - 1]]]
      : [[months[0], 12], [1, months[months.length - 1]]];
    for (const year of [year0, year0 + 1]) {
      for (const [from, to] of segments) {
        const start = `${year}${pad(from)}01`;
        const endDate = new Date(Date.UTC(year, to, 1)); // to 月的下个月 1 号（结束时间不含）
        const end = `${endDate.getUTCFullYear()}${pad(endDate.getUTCMonth() + 1)}${pad(endDate.getUTCDate())}`;
        const game = titleByKey.get(ev.title) || ev.title;
        lines.push(
          'BEGIN:VEVENT',
          `UID:${esc(ev.en || ev.name)}-${year}-${from}-${to}@turbospark`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${start}`,
          `DTEND;VALUE=DATE:${end}`,
          `SUMMARY:${esc(`${ev.name}（${game}）`)}`,
          `DESCRIPTION:${esc(`周期：${ev.cycle || ''}\n赛制：${ev.format || ''}\n${ev.desc || ''}\n注意：按赛事周期估算，非官方赛程。`)}`,
          'END:VEVENT',
        );
      }
    }
  }
  lines.push('END:VCALENDAR');
  writeFile(path.join('esports', 'calendar.ics'), lines.join('\r\n') + '\r\n');
}

function writeSeoFiles() {
  if (!SITE_URL) {
    console.warn('! 未配置 profile.siteUrl，跳过 sitemap.xml / robots.txt');
    return;
  }
  const escXml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const urls = htmlPages.map((p) => {
    const lastmod = lastmodByPath.get(p);
    return `  <url><loc>${escXml(SITE_URL + p)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  }).join('\n');
  writeFile('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  writeFile('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
}

/** RSS 2.0：按文件修改时间取最近 30 篇笔记，供阅读器与聚合站订阅。 */
function writeFeed() {
  if (!SITE_URL) {
    console.warn('! 未配置 profile.siteUrl，跳过 feed.xml');
    return 0;
  }
  const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const items = feedItems
    .slice()
    .sort((a, b) => b.date - a.date)
    .slice(0, 30)
    .map((it) => `    <item>
      <title>${xml(it.title)}</title>
      <link>${xml(SITE_URL + it.href)}</link>
      <guid isPermaLink="true">${xml(SITE_URL + it.href)}</guid>
      <pubDate>${it.date.toUTCString()}</pubDate>
      <description>${xml(it.desc)}</description>
    </item>`)
    .join('\n');
  writeFile('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(profile.site.title)} · 笔记</title>
    <link>${xml(SITE_URL + '/')}</link>
    <description>${xml(profile.site.description)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${xml(SITE_URL + '/feed.xml')}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`);
  return Math.min(feedItems.length, 30);
}

/** 为文本类产物预生成 .br / .gz，供服务器按 Accept-Encoding 直接返回。 */
const brotliAsync = promisify(zlib.brotliCompress);
const gzipAsync = promisify(zlib.gzip);

async function precompress() {
  if (process.env.NO_COMPRESS === '1') {
    console.log('  已跳过预压缩（NO_COMPRESS=1，静态托管自带 gzip 时用）');
    return 0;
  }
  const exts = new Set(['.html', '.css', '.js', '.json', '.xml', '.txt', '.svg']);
  const files = [];
  const stack = [DIST];
  while (stack.length) {
    const dir = stack.pop();
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { stack.push(abs); continue; }
      if (e.name.endsWith('.br') || e.name.endsWith('.gz')) continue;
      if (exts.has(path.extname(e.name).toLowerCase())) files.push(abs);
    }
  }
  // 按源内容 hash 缓存 .br/.gz，cleanDist 清掉产物后仍可复用；质量降级换构建速度。
  const cacheDir = path.join(ROOT, 'node_modules', '.cache', 'precompress');
  fs.mkdirSync(cacheDir, { recursive: true });
  const workers = Math.max(2, Math.min(8, (os.availableParallelism?.() || os.cpus().length || 2) - 1));
  let cursor = 0;
  let reused = 0;
  async function worker() {
    while (cursor < files.length) {
      const abs = files[cursor++];
      try {
        const buf = await fs.promises.readFile(abs);
        const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
        const cachedBr = path.join(cacheDir, `${hash}.br`);
        const cachedGz = path.join(cacheDir, `${hash}.gz`);
        let br, gz;
        if (fs.existsSync(cachedBr) && fs.existsSync(cachedGz)) {
          [br, gz] = await Promise.all([
            fs.promises.readFile(cachedBr),
            fs.promises.readFile(cachedGz),
          ]);
          reused++;
        } else {
          [br, gz] = await Promise.all([
            brotliAsync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }),
            gzipAsync(buf, { level: 6 }),
          ]);
          await Promise.all([
            fs.promises.writeFile(cachedBr, br),
            fs.promises.writeFile(cachedGz, gz),
          ]);
        }
        await Promise.all([
          fs.promises.writeFile(abs + '.br', br),
          fs.promises.writeFile(abs + '.gz', gz),
        ]);
      } catch (err) {
        console.warn('! 预压缩失败:', path.relative(DIST, abs), err.message);
      }
    }
  }
  const started = Date.now();
  await Promise.all(Array.from({ length: workers }, worker));
  console.log(`  预压缩 ${files.length} 个文件（并发 ${workers}，复用缓存 ${reused}）耗时 ${Date.now() - started}ms`);
  return files.length;
}

const compressed = await precompress();
if (skipped.length) {
  console.warn(`! dist 清理时有 ${skipped.length} 个文件被占用而跳过，可能残留旧产物：`);
  for (const abs of skipped.slice(0, 10)) console.warn(`  ${path.relative(DIST, abs)}`);
}
console.log(`✓ 构建完成：${htmlPages.length} 个 HTML、${searchDocs.length} 个搜索小节、${projects.length} 个项目、${compressed} 个预压缩文件${vaultMode === 'ready' ? '' : '（无笔记模式）'}`);
