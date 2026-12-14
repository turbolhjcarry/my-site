/**
 * 全站页面模板（纯函数，返回 { title, desc, section, content } 交给 layout 渲染）。
 * 索引：首页 / 档案库 / 知识库与分区 / 图谱 / 项目与详情 / 游戏与详情 / 电竞 / 赛事日历 /
 *      教程 / 成就 / 留言 / 友链（含申请表单）/ 说说 / ACG / 个人 / 更新 / 关于 /
 *      站点地图 / 标签云 / 账号 / 登录注册 / 后台 / 404。
 * section 决定该页加载哪一组图层包；noindex 页面不进入 sitemap。
 */
import { escapeHtml } from '../core/markdown.js';

const MAINLINE = ['前端', '后端', '框架', '语言', '数据库', '计算机基础', 'DevOps', '大数据', 'Agent', '学习'];
const PROJECT_FOLDERS = ['短链服务', '网约车监控', 'CloudeV2', 'PLM系统开发', '动力微服务', '数据分析挖掘'];

const KB_BLURB = {
  '前端': 'HTML / CSS / JS、Vue / React 与工程化实践。',
  '后端': '接口、鉴权、事务与 Spring Boot 服务端笔记。',
  '框架': 'Spring、Flask、FastAPI 等框架的用法与对照。',
  '语言': 'Java、Python、TS 等语言的语法与陷阱。',
  '数据库': 'MySQL、Redis、MongoDB 与设计清单。',
  '计算机基础': '计算机网络、操作系统与面试概念。',
  'DevOps': 'Linux、Docker、Git 与 CI/CD 工具链。',
  '大数据': 'Flink、Kafka、Hive 与数据处理链路。',
  'Agent': 'LLM、RAG 与智能体工程笔记。',
  '学习': '方法论、复盘与长期学习记录。',
  '工作链': '企业工作流与协作链路记录。',
};

const isProjectFolder = (key) => PROJECT_FOLDERS.includes(String(key).split('/')[0]);

const islandsScript = (ctx) => `${ctx.url('assets', 'islands.js')}?v=${ctx.assetVersion ? ctx.assetVersion('dist/assets/islands.js') : '0'}`;

export function noteUrl(ctx, id) {
  return ctx.url('notes', ...String(id).split('/')) + '.html';
}

function tagChips(tags, ctx, currentId) {
  return (tags || []).filter((t) => !t.startsWith('图谱/'))
    .map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('');
}

/** 摘要按句读收口，避免 description 断在半句。 */
function clipSummary(text, max = 120) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const at = Math.max(...['。', '！', '？', '；', '. '].map((p) => head.lastIndexOf(p)));
  if (at >= max * 0.55) return head.slice(0, at + 1).trim();
  return head.replace(/[，、；：,.．\s]+$/, '') + '…';
}

function relationItems(ctx, entries, wide = false) {
  const items = entries.map((entry) => {
    const n = ctx.byId.get(typeof entry === 'string' ? entry : entry.id);
    if (!n) return '';
    const reasons = (typeof entry === 'string' ? [] : entry.reasons || [])
      .filter((r) => r && r !== '同分区')
      .slice(0, 2);
    const reason = reasons.length ? reasons.join(' · ') : '同分区';
    return `<a class="related-item" href="${noteUrl(ctx, n.id)}"><b>${escapeHtml(n.base)}</b><span>${escapeHtml(reason)}</span></a>`;
  }).filter(Boolean).join('');
  return items ? `<div class="related-list${wide ? ' related-list-wide' : ''}">${items}</div>` : '';
}

function noteRelationBlock(ctx, note) {
  const rel = ctx.relations;
  if (!rel) return '';
  const related = rel.related.get(note.id) || [];
  const incomingAll = [...(rel.backlinks.get(note.id) || [])];
  const incoming = incomingAll.slice(0, 6).map((id) => ({ id, reasons: ['反向链接'] }));
  const projects = rel.noteProjects.get(note.id) || [];
  if (!related.length && !incoming.length && !projects.length) return '';
  const cols = [];
  if (related.length) cols.push(`<div class="note-rel-col"><h3>相关笔记 <em>${related.length}</em></h3>${relationItems(ctx, related)}</div>`);
  if (incoming.length) cols.push(`<div class="note-rel-col"><h3>反向链接 <em>${incomingAll.length}</em></h3>${relationItems(ctx, incoming)}</div>`);
  if (projects.length) {
    const links = projects.slice(0, 4).map((p) => `<a class="related-item" href="${p.pageHref}"><b>${escapeHtml(p.display)}</b><span>技术栈命中 · ${Number(p.score).toFixed(0)}</span></a>`).join('');
    cols.push(`<div class="note-rel-col"><h3>关联项目 <em>${projects.length}</em></h3><div class="related-list">${links}</div></div>`);
  }
  return `<section class="note-related" id="related">
    <header class="note-related-head"><h2>继续阅读</h2><a href="${ctx.url('graph', 'index.html')}">内容图谱 ↗</a></header>
    <div class="note-related-grid">${cols.join('')}</div>
  </section>`;
}

function projectRelationBlock(ctx, pr) {
  const archive = new Set(pr.noteIds || []);
  const manual = new Set(pr.relatedIds || []);
  const auto = ctx.relations && ctx.relations.projectNotes.get(pr.key) || [];
  const seen = new Set();
  const entries = [];
  for (const id of archive) {
    if (seen.has(id) || !ctx.byId.has(id)) continue;
    seen.add(id);
    entries.push({ id, reasons: ['项目档案'] });
  }
  for (const id of manual) {
    if (seen.has(id) || !ctx.byId.has(id)) continue;
    seen.add(id);
    entries.push({ id, reasons: ['人工关联'] });
  }
  for (const item of auto) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    entries.push(item);
  }
  const block = relationItems(ctx, entries.slice(0, 8), true);
  if (!block) return '';
  return `<section class="band" id="related"><h2 class="band-title">相关笔记</h2>${block}</section>`;
}

function card({ eyebrow, title, desc, meta, links, cls = '' }) {
  return `<article class="card ${cls}">
  ${eyebrow ? `<div class="card-eyebrow">${eyebrow}</div>` : ''}
  <h3 class="card-title">${title}</h3>
  ${desc ? `<p class="card-desc">${desc}</p>` : ''}
  ${meta ? `<div class="card-meta">${meta}</div>` : ''}
  ${links ? `<div class="card-links">${links}</div>` : ''}
</article>`;
}

/** 左侧知识库目录树：技术笔记与项目档案分开 */
export function buildSidebar(ctx, currentId) {
  const groups = [];
  const seen = new Map();
  for (const n of ctx.notes) {
    const key = n.folder || '根目录';
    if (!seen.has(key)) {
      seen.set(key, { key, items: [] });
      groups.push(seen.get(key));
    }
    seen.get(key).items.push(n);
  }
  const renderGroup = (g) => {
    const open = currentId && currentId.startsWith(`${g.key}/`) ? ' open' : '';
    const items = g.items.map((n) => {
      const active = n.id === currentId;
      return `<a class="side-note${n.isIndex ? ' is-index' : ''}${active ? ' is-active' : ''}" href="${noteUrl(ctx, n.id)}">${escapeHtml(n.base)}</a>`;
    }).join('');
    return `<details class="side-group"${open}><summary><span>${escapeHtml(g.key)}</span><em>${g.items.length}</em></summary><div class="side-items">${items}</div></details>`;
  };
  const sectionLabel = (label, sub) => `<div class="side-section"><b>${label}</b><span>${sub}</span></div>`;
  const rank = (key) => {
    const i = MAINLINE.indexOf(key);
    return i === -1 ? MAINLINE.length : i;
  };
  groups.sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key, 'zh'));
  const tech = groups.filter((g) => !isProjectFolder(g.key));
  const proj = groups.filter((g) => isProjectFolder(g.key));
  const body = [
    tech.length ? sectionLabel('技术笔记', 'TECH') + tech.map(renderGroup).join('') : '',
    proj.length ? sectionLabel('项目档案', 'PROJECTS') + proj.map(renderGroup).join('') : '',
  ].join('');
  return `<aside class="sidebar" aria-label="知识库目录"><div class="sidebar-head"><a href="${ctx.url('knowledge', 'index.html')}">知识库 · ${ctx.notes.length} 篇</a><input class="side-filter" id="side-filter" type="search" aria-label="筛选目录" placeholder="筛选目录" autocomplete="off"></div><div class="side-body">${body}</div></aside>`;
}

/**
 * 首页：官方 P3R 主视觉作全屏壁纸，左侧身份与引言，右侧时钟与玻璃入口。
 * 不放跑马灯、入场动画和指针特效，只保留克制的 hover 过渡。
 */
function tutorialCard(t, i) {
  const href = escapeHtml(t.url || '#');
  const external = /^https?:\/\//.test(String(t.url || ''));
  return `<a class="tutorial-card" href="${href}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>
    <span class="tutorial-cover" style="--tc:${escapeHtml(t.color || '#029eeb')}" data-cat="${escapeHtml(t.category || '')}">
      <span class="tutorial-cat">${escapeHtml(t.category || '')}</span>
      <span class="tutorial-no">${String(i + 1).padStart(2, '0')}</span>
    </span>
    <span class="tutorial-body">
      <b class="tutorial-title">${escapeHtml(t.title || '')}</b>
      <span class="tutorial-sum">${escapeHtml(t.summary || '')}</span>
      <span class="tutorial-foot">
        <span>${escapeHtml(t.level || '')} · ${Number(t.minutes) || 0} MIN</span>
        <span class="tutorial-arrow" aria-hidden="true">→</span>
      </span>
    </span>
  </a>`;
}

function pathCard(ctx, path, i) {
  return tutorialCard({
    url: `${ctx.url('tutorials', 'index.html')}#${path.anchor}`,
    color: path.color,
    category: path.label,
    title: `${path.label} 学习路线`,
    summary: KB_BLURB[path.key] || path.desc || '',
    level: `${path.notesCount} 篇`,
    minutes: path.minutes,
  }, i);
}

export function reloadPage(ctx) {
  const p = ctx.profile;
  const stats = ctx.stats;
  const featured = ctx.featuredProjects.slice(0, 3);
  const tutorialPaths = (ctx.learningPaths || []).slice(0, 6);
  const totalPaths = (ctx.learningPaths || []).length;
  const totalProjects = ctx.projects.length;
  const techFolders = ctx.folders
    .filter((f) => f.key !== '根目录' && !isProjectFolder(f.key))
    .slice(0, 4);
  const playing = (ctx.games || []).filter((g) => g.status === '在玩').slice(0, 3);
  const recentUpdates = [...(ctx.notes || [])]
    .filter((n) => !n.isIndex)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 3);
  const latestUpdate = ctx.updates && Array.isArray(ctx.updates.entries) ? ctx.updates.entries[0] : null;
  const shortDay = (v) => {
    const d = new Date(v);
    return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
  };

  const icon = {
    projects: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/></svg>',
    knowledge: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h9.5A2.5 2.5 0 0 1 17 7v13H7.5A2.5 2.5 0 0 1 5 17.5z"/><path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H17M9 8h4"/></svg>',
    archive: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16v13H4zM3 4h18v3H3zM9.5 11h5"/></svg>',
    about: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 4.5A8 8 0 1 0 20 15a6.4 6.4 0 0 1-4.5-10.5Z"/><path d="m18.5 4.5.8 2.1 2.2.8-2.2.8-.8 2.1-.8-2.1-2.2-.8 2.2-.8Z"/></svg>',
  };

  const link = (href, ic, cn, en, n) => `<a class="home-link" href="${href}">
        <span class="home-link-icon">${ic}</span>
        <span class="home-link-text"><b>${cn}</b><em>${en} · ${n}</em></span>
        <span class="home-link-arrow" aria-hidden="true">→</span>
      </a>`;

  const resolveMusicUrl = (value) => /^https?:\/\//i.test(String(value || ''))
    ? String(value)
    : ctx.url(...String(value || '').split('/').filter(Boolean));
  const musicTracks = (ctx.music && Array.isArray(ctx.music.tracks) ? ctx.music.tracks : [])
    .filter((track) => track && track.src)
    .map((track) => ({
      ...track,
      src: resolveMusicUrl(track.src),
      cover: track.cover ? resolveMusicUrl(track.cover) : '',
    }));
  const music = musicTracks.length ? `<div class="home-music" data-music-player data-no-reveal>
        <div class="home-music-head"><span>NOW PLAYING</span><em>BGM</em></div>
        <div class="home-music-body">
          ${musicTracks[0].cover
            ? `<img class="home-music-cover" src="${musicTracks[0].cover}" alt="" width="48" height="48" loading="lazy">`
            : '<span class="home-music-cover is-fallback" aria-hidden="true">♪</span>'}
          <div class="home-music-meta"><b data-music-title>${escapeHtml(musicTracks[0].title || '未命名')}</b><span data-music-artist>${escapeHtml(musicTracks[0].artist || '')}</span></div>
          <button class="home-music-toggle" type="button" data-music-toggle aria-label="播放"><span class="home-music-icon" data-music-icon>▶</span></button>
        </div>
        <input class="home-music-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="播放进度" data-music-seek>
        <div class="home-music-foot">
          <span class="home-music-time" data-music-time>0:00 / 0:00</span>
          <div class="home-music-controls">
            ${musicTracks.length > 1
              ? '<button class="home-music-btn" type="button" data-music-prev aria-label="上一首">⏮</button><button class="home-music-btn" type="button" data-music-next aria-label="下一首">⏭</button>'
              : ''}
            <button class="home-music-btn" type="button" data-music-mute aria-label="静音">🔊</button>
            <input class="home-music-volume" type="range" min="0" max="100" value="55" aria-label="音量" data-music-volume>
          </div>
        </div>
        <p class="home-music-hint" data-music-hint hidden>浏览器限制自动播放，点击播放</p>
        <audio data-music-audio preload="none" playsinline></audio>
        <script type="application/json" data-music-data>${JSON.stringify(musicTracks).replace(/</g, '\\u003c')}</script>
      </div>` : '';

  const works = featured.map((pr, i) => `<a class="home-work" href="${pr.pageHref}">
      <span class="hw-no">0${i + 1}</span>
      <div class="hw-body">
        <span class="hw-cat">${escapeHtml(pr.category)} · ${escapeHtml(pr.stackTop)}</span>
        <h3>${escapeHtml(pr.display)}</h3>
        <p>${escapeHtml(pr.tagline)}</p>
      </div>
      <span class="hw-arrow" aria-hidden="true">↗</span>
    </a>`).join('');

  const kbCards = techFolders.map((f) => {
    const href = f.indexId ? noteUrl(ctx, f.indexId) : ctx.folderPageUrl(f.key);
    const desc = KB_BLURB[f.key] || (f.desc ? escapeHtml(f.desc) : '分区笔记与双链索引。');
    return `<a class="home-kb-card" href="${href}">
      <span class="kb-count">${f.notes.length}</span>
      <h3>${escapeHtml(f.label)}</h3>
      <p>${desc}</p>
      <span class="kb-more">浏览分区 <i aria-hidden="true">→</i></span>
    </a>`;
  }).join('');

  const content = `
<section class="home-hero">
  <div class="wallpaper" aria-hidden="true">
    <div class="wallpaper-shards"></div>
    <div class="wallpaper-veil"></div>
  </div>
  <div class="home-hero-inner">
    <div class="home-intro">
      <p class="home-eyebrow"><span aria-hidden="true">✦</span> PERSONAL ARCHIVE <i>//</i> 2026 <i>//</i> DARK HOUR</p>
      <h1 class="home-name">${escapeHtml(p.person.name)}</h1>
      <p class="home-latin">${escapeHtml(p.person.handle.toUpperCase())} <span>/</span> XUZHOU</p>
      <p class="home-role">${escapeHtml(p.person.role)} · ${escapeHtml(p.person.location)}</p>

      <blockquote class="home-quote">
        <p>把项目、技术记录与工程判断，收进一个可回溯的档案</p>
        <cite>${escapeHtml(String(p.site.description || '').replace(/[。.]\s*$/, ''))}<span class="home-quote-motto">Dirty Deeds Done Dirt Cheap</span></cite>
      </blockquote>
      <div class="home-actions">
        <a class="btn btn-primary" href="${ctx.url('archive.html')}">打开档案库 <span aria-hidden="true">→</span></a>
        <a class="btn btn-ghost" href="${p.github}" target="_blank" rel="noopener noreferrer">GitHub <span aria-hidden="true">↗</span></a>
      </div>
      <p class="home-stats">
        <span><b>${stats.notes}</b> 篇技术记录</span><i aria-hidden="true"></i>
        <span><b>${totalProjects}</b> 个项目</span><i aria-hidden="true"></i>
        <span><b>${stats.wikiLinks.toLocaleString('en')}</b> 条双链</span><i aria-hidden="true"></i>
        <span><b>${stats.commits}</b> 次提交</span>
      </p>
    </div>
    <div class="home-motto home-motto-panel" aria-label="博客简介">
      <p>这里是 turbospark 的博客。</p>
      <p>所念必至，所愿必成</p>
      <p>这里会分享技术与生活~</p>
    </div>
    <aside class="home-side" aria-label="站点状态与入口">
      <div class="glass home-clock">
        <div class="home-clock-row"><span id="home-clock-day">FRI</span><span id="home-clock-date">11 / 20</span></div>
        <div class="home-clock-time" id="home-clock-time">00:00</div>
        <div class="home-clock-meta"><span>DARK HOUR</span><span>LOCAL TIME</span></div>
      </div>
      <div class="glass home-links">
        <nav class="home-links-nav" aria-label="站点入口">
          <div class="home-links-head"><span>站点入口</span><em>DESTINATIONS</em></div>
          ${link(ctx.url('projects', 'index.html'), icon.projects, '项目档案', 'PROJECTS', totalProjects)}
          ${link(ctx.url('knowledge', 'index.html'), icon.knowledge, '知识库', 'KNOWLEDGE', stats.notes)}
          ${link(ctx.url('archive.html'), icon.archive, '档案库', 'ARCHIVE', stats.folders)}
          ${link(ctx.url('about.html'), icon.about, '关于本站', 'ABOUT', '01')}
        </nav>
        ${music}
      </div>
    </aside>
  </div>
</section>


<section class="home-now" aria-label="最近状态">
  <div class="home-now-col">
    <p class="home-now-k">NOW PLAYING <span>近期在玩</span></p>
    ${playing.length ? playing.map((g) => `<a class="home-now-row" href="${ctx.url('games', g.slug)}.html">
      <i style="--c:${g.accent || '#029eeb'}"></i><b>${escapeHtml(g.name)}</b><em>${escapeHtml(g.status || '')}</em>
    </a>`).join('') : '<p class="home-now-row"><b>暂时没有标记在玩的游戏</b></p>'}
  </div>
  <div class="home-now-col">
    <p class="home-now-k">RECENT NOTES <span>最近更新</span></p>
    ${recentUpdates.length ? recentUpdates.map((n) => `<a class="home-now-row" href="${noteUrl(ctx, n.id)}">
      <i style="--c:var(--accent)"></i><b>${escapeHtml(n.title)}</b><em>${escapeHtml(shortDay(n.mtime))}</em>
    </a>`).join('') : '<p class="home-now-row"><b>内容整理中</b></p>'}
  </div>
  ${latestUpdate ? `<div class="home-now-update">
    <div class="home-now-badge" aria-hidden="true"><span>TS</span><i></i></div>
    <div class="home-now-upbody">
      <p class="home-now-k">NOTICE <span>公告</span></p>
      <a class="home-now-title" href="${ctx.url('updates.html')}">${escapeHtml(latestUpdate.title || '')}</a>
      <p class="home-now-sum">${escapeHtml(latestUpdate.summary || '')}</p>
      <div class="home-now-links">
        <a href="${ctx.url('updates.html')}">更新日志 <i aria-hidden="true">→</i></a>
        <a href="${escapeHtml(ctx.profile.github)}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        <a href="${ctx.url('feed.xml')}">RSS ↗</a>
      </div>
    </div>
  </div>` : ''}
</section>

<section class="home-section" id="works">
  <header class="home-section-head">
    <div><p class="eyebrow">SELECTED WORKS / 01</p><h2>精选项目</h2></div>
    <a class="home-section-more" href="${ctx.url('projects', 'index.html')}">全部 ${totalProjects} 个项目 <span aria-hidden="true">→</span></a>
  </header>
  <div class="home-works">${works}</div>
</section>

<section class="home-section home-kb">
  <header class="home-section-head">
    <div><p class="eyebrow">KNOWLEDGE BASE / 02</p><h2>技术主线</h2></div>
    <div class="home-section-links">
      <a class="home-section-more" href="${ctx.url('graph', 'index.html')}">内容图谱 <span aria-hidden="true">↗</span></a>
      <a class="home-section-more" href="${ctx.url('knowledge', 'index.html')}">${stats.notes} 篇技术记录 <span aria-hidden="true">→</span></a>
    </div>
  </header>
  <div class="home-kb-grid">${kbCards}</div>
</section>

<section class="home-section home-tutorials" id="tutorials">
  <div class="home-section-head">
    <div>
      <p class="eyebrow">STUDY / 学习路线</p>
      <h2>学习路线</h2>
    </div>
    <a class="home-section-more" href="${ctx.url('tutorials', 'index.html')}">全部 ${totalPaths} 条路线 <span aria-hidden="true">→</span></a>
  </div>
  <div class="tutorial-grid">${tutorialPaths.map((path, i) => pathCard(ctx, path, i)).join('')}</div>
</section>

<section class="home-cta">
  <p class="eyebrow">THE ARCHIVE CONTINUES</p>
  <h2>项目讲交付，技术记录讲方法。<br>两条线都收进同一个档案里。</h2>
  <a class="btn btn-primary" href="${ctx.url('archive.html')}">进入档案库 <span aria-hidden="true">→</span></a>
</section>`;

  return renderPageWrap(ctx, {
    title: p.site.title,
    desc: p.site.description,
    section: 'home',
    content,
    bodyClass: 'home',
  });
}

export function archivePage(ctx) {
  const p = ctx.profile;
  const featured = ctx.featuredProjects;
  const folders = ctx.folders;
  const stats = ctx.stats;

  const statCards = [
    { n: stats.notes, l: '篇技术记录', s: `${stats.headings} 个标题` },
    { n: stats.folders, l: '个知识分区', s: `${stats.wikiLinks} 条内链互联` },
    { n: stats.repos, l: '个开源仓库', s: `${stats.commits} 次提交` },
    { n: stats.codeLines, l: '行示例代码', s: `${stats.snippets} 个代码块` },
  ].map((s) => `<div class="stat"><div class="stat-n">${s.n.toLocaleString('en')}</div><div class="stat-l">${s.l}</div><div class="stat-s">${s.s}</div></div>`).join('');

  const projCards = featured.map((pr) => card({
    eyebrow: `<span class="dot dot-${pr.categoryIndex}"></span>${pr.category} · ${pr.stackTop}`,
    title: `<a href="${pr.pageHref}">${escapeHtml(pr.display)}</a>`,
    desc: escapeHtml(pr.tagline),
    meta: pr.highlights.slice(0, 4).map((h) => `<span class="chip chip-ghost">${escapeHtml(h)}</span>`).join(''),
    links: [
      pr.repoUrl ? `<a href="${pr.repoUrl}" target="_blank" rel="noopener noreferrer">GitHub</a>` : '',
      pr.archiveHref ? `<a href="${pr.archiveHref}">项目档案</a>` : '',
      `<a href="${pr.pageHref}">详情 →</a>`,
    ].join(''),
  })).join('');

  const folderCards = folders.map((f) => {
    const link = (n) => `<a href="${noteUrl(ctx, n.id)}">${escapeHtml(n.base)}</a>`;
    const preview = f.notes.filter((n) => !n.isIndex).slice(0, 6).map(link).join('、');
    return card({
      eyebrow: `${isProjectFolder(f.key) ? '项目档案' : '技术笔记'} · ${f.notes.length} 篇${f.indexId ? ' · 有索引' : ''}`,
      title: `<a href="${f.indexId ? noteUrl(ctx, f.indexId) : ctx.folderPageUrl(f.key)}">${escapeHtml(f.label)}</a>`,
      desc: f.desc ? escapeHtml(f.desc) : '该分区的技术记录归档。',
      meta: preview ? `<div class="mini-links">${preview}</div>` : '',
    });
  }).join('');

  const stack = p.person.stack.map((s) => `<span class="chip">${escapeHtml(s)}</span>`).join('');

  const content = `
<nav class="subnav" aria-label="档案库分区">
  <span class="subnav-tag">ARCHIVE</span>
  <a href="${ctx.url('projects', 'index.html')}">项目<em>PROJECTS</em></a>
  <a href="${ctx.url('knowledge', 'index.html')}">知识库<em>KNOWLEDGE</em></a>
  <a href="${ctx.url('about.html')}">关于<em>ABOUT</em></a>
</nav>
<section class="hero">
  <div class="hero-text">
    <h1>${escapeHtml(p.person.name)}<span class="hero-role">${escapeHtml(p.person.role)}</span></h1>
    <div class="hero-actions">
      <a class="btn btn-primary" href="${ctx.url('projects', 'index.html')}">看项目</a>
      <a class="btn" href="${ctx.url('knowledge', 'index.html')}">进知识库</a>
      <a class="btn btn-ghost" href="${p.github}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
    </div>
    <div class="hero-stack">${stack}</div>
  </div>
</section>
<section class="stats">${statCards}</section>
<section class="band"><h2 class="band-title">精选项目</h2><p class="band-sub">每个项目都配一份可回溯的过程档案：定位、实现、边界与不足。</p><div class="grid grid-2">${projCards}</div><p class="band-more"><a href="${ctx.url('projects', 'index.html')}">全部 ${ctx.projects.length} 个项目 →</a></p></section>
<section class="band"><h2 class="band-title">知识地图</h2><p class="band-sub">技术主线打底，项目档案落地，两边用双链互指。</p><div class="grid grid-3">${folderCards}</div><p class="band-more"><a href="${ctx.url('knowledge', 'index.html')}">知识库总览 →</a></p></section>`;

  return renderPageWrap(ctx, {
    title: `档案库 · ${p.site.title}`,
    desc: p.site.description,
    section: 'archive',
    content,
  });
}

export function knowledgePage(ctx) {
  const moc = ctx.byId.get('总览-MOC');
  let mocHtml = '';
  if (moc) {
    const r = ctx.engine.render(moc.body);
    // 页头已有 h1「知识库」，索引笔记的标题降一级，保持单一主标题
    const body = r.html.replace(/<h1(\s|>)/g, '<h2$1').replace(/<\/h1>/g, '</h2>');
    mocHtml = `<div class="prose">${body}</div>`;
  }
  const folderData = (f) => ({
    key: f.key,
    label: f.label,
    href: f.indexId ? noteUrl(ctx, f.indexId) : ctx.folderPageUrl(f.key),
    more: ctx.folderPageUrl(f.key),
    desc: KB_BLURB[f.key] || f.desc || '',
    count: f.notes.length,
    notes: f.notes.map((n) => ({ base: n.base, href: noteUrl(ctx, n.id) })),
  });
  const groups = [
    {
      key: 'tech',
      title: '技术笔记',
      sub: '语言、框架、数据库、大数据与工程工具，按主题串联。',
      folders: ctx.folders.filter((f) => !isProjectFolder(f.key)).map(folderData),
    },
    {
      key: 'project',
      title: '项目档案',
      sub: '项目从需求到交付的过程记录，与「项目」页互相指认。',
      folders: ctx.folders.filter((f) => isProjectFolder(f.key)).map(folderData),
    },
  ].filter((g) => g.folders.length);

  const folderCards = (list) => list.map((f) => {
    const items = f.notes.slice(0, 12).map((n) => `<a href="${n.href}">${escapeHtml(n.base)}</a>`).join('');
    return `<article class="foldercard">
      <header><h3><a href="${f.href}">${escapeHtml(f.label)}</a></h3><span class="count">${f.count}</span></header>
      ${f.desc ? `<p>${escapeHtml(f.desc)}</p>` : ''}
      <div class="foldercard-notes">${items}${f.count > 12 ? `<a class="more" href="${f.more}">全部 ${f.count} 篇 →</a>` : ''}</div>
    </article>`;
  }).join('');

  const groupsHtml = groups.map((g) => `<section class="kb-group">
    <header class="kb-group-head"><h2>${g.title}</h2><p>${g.sub}</p><span>${g.folders.length} 个分区</span></header>
    <div class="grid grid-2">${folderCards(g.folders)}</div>
  </section>`).join('');
  const kbJson = JSON.stringify({ groups }).replace(/</g, '\\u003c');
  const content = `
<section class="page-head"><h1>知识库</h1><p class="page-sub">覆盖语言与语法、后端服务、框架对照、数据库、计算机基础、DevOps、大数据与智能体工程等方向，共 ${ctx.notes.length} 篇技术记录、${ctx.stats.folders} 个分区。主题之间以双链互引，代码块与表格保留原貌。</p><div class="kb-head-links"><a href="${ctx.url('graph', 'index.html')}">内容图谱 ↗</a><span>${ctx.relations ? ctx.relations.stats.links : 0} 条双链 · ${ctx.relations ? ctx.relations.stats.backlinked : 0} 篇有反向链接</span></div></section>
${mocHtml}
<section class="kb-band"><div class="kb-root" id="kb-root">${groupsHtml}</div><script type="application/json" id="kb-root-data">${kbJson}</script></section>`;
  return renderPageWrap(ctx, {
    title: '知识库 · ' + ctx.profile.site.title,
    section: 'knowledge',
    content,
    sidebar: buildSidebar(ctx, null),
    scripts: [islandsScript(ctx)],
  });
}

export function notePage(ctx, note, rendered) {
  const idxId = ctx.folderOf.get(note.folder);
  const folderHref = idxId ? noteUrl(ctx, idxId) : ctx.folderPageUrl(note.folder);
  const folderCrumb = note.folder
    ? `<a href="${ctx.url('knowledge', 'index.html')}">知识库</a><span>/</span><a href="${folderHref}">${escapeHtml(note.folder)}</a>`
    : `<a href="${ctx.url('knowledge', 'index.html')}">知识库</a>`;
  const meta = [];
  if (note.repo) {
    meta.push(`<a class="meta-repo" href="${escapeHtml(note.repo)}" target="_blank" rel="noopener noreferrer">仓库 ↗</a>`);
  }
  const chips = tagChips(note.tags, ctx, note.id);
  const aliases = note.aliases.length ? `<div class="note-aliases">别名：${note.aliases.map((a) => `<span class="chip chip-ghost">${escapeHtml(a)}</span>`).join('')}</div>` : '';
  const project = ctx.projectByNote.get(note.id);
  const projectBanner = project
    ? `<a class="note-project" href="${project.pageHref}"><span>所属项目</span><b>${escapeHtml(project.display)}</b><i aria-hidden="true">→</i></a>`
    : '';
  const nav = noteNav(ctx, note);
  const giscus = ctx.profile.integrations?.giscus || {};
  const giscusReady = !!(giscus.enabled && giscus.repoId && giscus.categoryId);
  const comments = giscusReady ? `<section class="comments" id="comments">
  <header class="comments-head"><h2>评论</h2><span>GISCUS · GITHUB DISCUSSIONS</span></header>
  <div class="giscus" id="giscus-thread"></div>
  <script type="application/json" id="giscus-config">${JSON.stringify({
    repo: giscus.repo,
    repoId: giscus.repoId,
    category: giscus.category || '',
    categoryId: giscus.categoryId,
    mapping: giscus.mapping || 'pathname',
    strict: giscus.strict || '0',
    reactionsEnabled: giscus.reactionsEnabled || '1',
    inputPosition: giscus.inputPosition || 'top',
    lang: giscus.lang || 'zh-CN',
  }).replace(/</g, '\\u003c')}</script>
</section>` : '';
  const content = `
<article class="note">
  <header class="note-head">
    <h1>${escapeHtml(note.title)}</h1>
    <div class="note-meta"><span>${ctx.statByNote.get(note.id)?.headings ?? 0} 个标题</span><span>${escapeHtml(note.rel)}</span><span>${(note.bytes / 1024).toFixed(1)} KB</span>${meta.join('')}</div>
    ${chips ? `<div class="note-chips">${chips}</div>` : ''}
    ${aliases}
    ${projectBanner}
  </header>
  <div class="prose">${rendered.html}</div>
  ${noteRelationBlock(ctx, note)}
  ${nav}
  ${comments}
</article>`;
  const plainText = (rendered.sections.find((s) => s.t)?.t || '').replace(/\s+/g, ' ').trim();
  const crumbs = [
    { name: '首页', url: '__SITE_URL__/' },
    { name: '知识库', url: ctx.url('knowledge', 'index.html') },
    ...(note.folder ? [{ name: note.folder, url: folderHref }] : []),
    { name: note.title, url: noteUrl(ctx, note.id) },
  ];
  return renderPageWrap(ctx, {
    title: `${note.title} · 知识库`,
    desc: clipSummary(plainText, 120),
    section: 'knowledge',
    content,
    sidebar: buildSidebar(ctx, note.id),
    toc: rendered.toc,
    breadcrumb: `${folderCrumb}<span>/</span><span class="crumb-current">${escapeHtml(note.base)}</span>`,
    crumbs,
    bodyClass: 'page-note',
    scripts: giscusReady ? [ctx.url('assets', 'giscus.js')] : [],
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: note.title,
      description: clipSummary(plainText, 140),
      url: '__CANONICAL__',
      mainEntityOfPage: '__CANONICAL__',
      inLanguage: 'zh-CN',
      dateModified: new Date(note.mtime).toISOString(),
      author: { '@type': 'Person', name: ctx.profile.person.name, url: ctx.profile.github },
      isPartOf: { '@type': 'WebSite', name: ctx.profile.site.title, url: '__SITE_URL__/' },
    },
  });
}

function noteNav(ctx, note) {
  const list = ctx.orderedNotes.filter((n) => n.folder === note.folder);
  const i = list.findIndex((n) => n.id === note.id);
  const prev = list[i - 1];
  const next = list[i + 1];
  const link = (n, cls, label) => n
    ? `<a class="pager-item ${cls}" href="${noteUrl(ctx, n.id)}"><span>${label}</span><b>${escapeHtml(n.base)}</b></a>`
    : '<span class="pager-item is-empty"></span>';
  return `<nav class="pager">${link(prev, 'pager-prev', '← 上一篇')}${link(next, 'pager-next', '下一篇 →')}</nav>`;
}

export function projectsPage(ctx) {
  const cats = ctx.profile.categories;
  const catNotes = ctx.profile.categoryNotes || {};
  const projectCard = (pr) => card({
    eyebrow: `${pr.category} · ${pr.isGitHub ? '开源' : '内部交付'}${pr.stackTop ? ' · ' + pr.stackTop : ''}`,
    title: `<a href="${pr.pageHref}">${escapeHtml(pr.display)}</a>`,
    desc: escapeHtml(pr.tagline),
    meta: `${pr.langBars || ''}${(pr.highlights || []).slice(0, 3).map((h) => `<span class="chip chip-ghost">${escapeHtml(h)}</span>`).join('')}`,
    links: [
      pr.repoUrl ? `<a href="${pr.repoUrl}" target="_blank" rel="noopener noreferrer">GitHub</a>` : '',
      pr.archiveHref ? `<a href="${pr.archiveHref}">项目档案</a>` : '',
      `<a href="${pr.pageHref}">详情 →</a>`,
    ].filter(Boolean).join(''),
  });
  const blocks = cats.map((c) => {
    const items = ctx.projects.filter((p) => p.category === c);
    if (!items.length) return '';
    return `<section class="band"><h2 class="band-title">${escapeHtml(c)}</h2><p class="band-sub">${escapeHtml(catNotes[c] || '')} 共 ${items.length} 个。</p><div class="grid grid-2">${items.map(projectCard).join('')}</div></section>`;
  }).join('');

  const langRows = ctx.langStats.map(([lang, n]) => `<tr><td>${escapeHtml(lang)}</td><td>${n}</td><td><div class="bar"><i style="width:${Math.round((n / ctx.langStats[0][1]) * 100)}%"></i></div></td></tr>`).join('');
  // GitHub 仓库列表式索引：编号、仓库名、描述、语言色点、提交数、更新时间
  const LANG_COLOR = {
    JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572a5', Java: '#b07219',
    Go: '#00add8', Vue: '#41b883', HTML: '#e34c26', CSS: '#563d7c', 'C++': '#f34b7d',
    'C#': '#178600', Rust: '#dea584', PHP: '#4f5d95', Dart: '#00b4ab', Shell: '#89e051',
    'Jupyter Notebook': '#da5b0b', Kotlin: '#a97bff', Swift: '#f05138', Ruby: '#701516',
  };
  const langColor = (lang) => LANG_COLOR[lang] || '#8b949e';
  const indexRows = ctx.projects.map((pr, i) => {
    const lang = pr.stackTop || (pr.repo && pr.repo.language) || '—';
    const topics = (pr.highlights || []).slice(0, 2);
    return `<li class="pindex-row" style="--pindex-lang:${langColor(lang)}"><a class="pindex-link" href="${pr.pageHref}">
      <span class="pindex-no">${String(i + 1).padStart(2, '0')}</span>
      <span class="pindex-main">
        <span class="pindex-top"><b class="pindex-name">${escapeHtml(pr.display)}</b><em class="pindex-kind">${pr.isGitHub ? 'GITHUB' : 'LOCAL'}</em><span class="pindex-cat">${escapeHtml(pr.category)}</span></span>
        <span class="pindex-desc">${escapeHtml(pr.tagline || '暂无简介')}</span>
        ${topics.length ? `<span class="pindex-topics">${topics.map((t) => `<i>${escapeHtml(t)}</i>`).join('')}</span>` : ''}
      </span>
      <span class="pindex-meta">
        <span class="pindex-lang"><i></i>${escapeHtml(lang)}</span>
        ${pr.commitCount != null ? `<span class="pindex-commits">${pr.commitCount} commits</span>` : ''}
        <span class="pindex-date">${escapeHtml(pr.pushedShort || '—')}</span>
      </span>
      <span class="pindex-arrow" aria-hidden="true">↗</span>
    </a></li>`;
  }).join('');
  const indexTable = `
<section class="pindex" aria-labelledby="pindex-title">
  <header class="pindex-head">
    <h2 class="pindex-title" id="pindex-title"><span class="pindex-title-cn">项目索引 · </span>INDEX <i>/</i> SELECTED &amp; ARCHIVED WORKS</h2>
    <p class="pindex-total"><b>${ctx.projects.length}</b> 个项目</p>
  </header>
  <div class="pindex-cols" aria-hidden="true"><span>NO.</span><span>REPOSITORY</span><span>LANG / COMMITS / UPDATED</span><span></span></div>
  <ol class="pindex-list">${indexRows}</ol>
</section>`;
  const content = `
<section class="page-head"><h1>项目</h1><p class="page-sub">开源仓库与工作交付两条线：开源项目可以直接查看代码、提交与语言分布，工作项目呈现技术栈、模块职责与关键工程决策。共 ${ctx.projects.length} 个项目，按工作 / 个人 / 学习分类。</p></section>
${indexTable}
${blocks}
<section class="band"><h2 class="band-title">开源语言分布</h2><div class="panel-table"><table><thead><tr><th>语言</th><th>仓库数</th><th>占比</th></tr></thead><tbody>${langRows}</tbody></table></div></section>`;
  return renderPageWrap(ctx, { title: '项目 · ' + ctx.profile.site.title, section: 'projects', content });
}

export function projectPage(ctx, pr) {
  if (pr.local) return localProjectPage(ctx, pr);
  const facts = [
    pr.repoUrl ? `<a class="btn btn-primary" href="${pr.repoUrl}" target="_blank" rel="noopener noreferrer">GitHub 仓库 ↗</a>` : '',
    pr.archiveHref ? `<a class="btn" href="${pr.archiveHref}">项目过程档案</a>` : '',
  ].join('');
  const stats = pr.repo ? `<div class="proj-stats">
      <div><b>${pr.repo.language || '—'}</b><span>主语言</span></div>
      <div><b>${pr.commitCount ?? '—'}</b><span>提交</span></div>
      <div><b>${pr.repo.stargazers_count ?? 0}</b><span>Star</span></div>
      <div><b>${(pr.repo.size / 1024).toFixed(1)} MB</b><span>仓库体积</span></div>
      <div><b>${pr.pushedShort || '—'}</b><span>最近推送</span></div>
    </div>` : '';
  const langs = pr.langBreakdown ? `<div class="langbars">${pr.langBreakdown.map(([l, pct]) => `<div class="langbar"><span>${escapeHtml(l)}</span><i style="width:${pct}%"></i><em>${pct}%</em></div>`).join('')}</div>` : '';
  const topics = (pr.repo?.topics || []).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('');
  const highlights = (pr.highlights || []).map((h) => `<li>${escapeHtml(h)}</li>`).join('');
  const content = `
<section class="proj-head">
  <div class="crumbs"><a href="${ctx.url('projects', 'index.html')}">项目</a><span>/</span><span class="crumb-current">${escapeHtml(pr.display)}</span></div>
  <h1>${escapeHtml(pr.display)}</h1>
  <p class="page-sub">${escapeHtml(pr.tagline)}</p>
  <div class="note-chips">${topics}</div>
  ${facts}
  ${stats}
  ${langs}
</section>
${highlights ? `<section class="band"><h2 class="band-title">要点</h2><ul class="tick-list">${highlights}</ul></section>` : ''}
${projectRelationBlock(ctx, pr)}
${pr.readmeHtml ? `<section class="band"><h2 class="band-title">README</h2><div class="prose readme">${pr.readmeHtml}</div></section>` : ''}`;
  return renderPageWrap(ctx, {
    title: `${pr.display} · 项目`,
    desc: pr.tagline,
    section: 'projects',
    content,
    crumbs: [
      { name: '首页', url: '__SITE_URL__/' },
      { name: '项目', url: ctx.url('projects', 'index.html') },
      { name: pr.display, url: pr.pageHref },
    ],
    bodyClass: 'page-project',
  });
}

function localProjectPage(ctx, pr) {
  const stats = (pr.stats || []).map((s) => `<div><b>${escapeHtml(s.n)}</b><span>${escapeHtml(s.l)}</span></div>`).join('');
  const stack = (pr.stack || []).map((s) => `<span class="chip">${escapeHtml(s)}</span>`).join('');
  const modules = (pr.modules || []).map((m, i) => `<article class="proj-module">
      <span class="pm-no">${String(i + 1).padStart(2, '0')}</span>
      <div><h3>${escapeHtml(m.name)}</h3><p>${escapeHtml(m.desc)}</p></div>
    </article>`).join('');
  const highlights = (pr.highlights || []).map((h) => `<li>${escapeHtml(h)}</li>`).join('');
  const challenges = (pr.challenges || []).map((c) => card({
    eyebrow: '难点 · 取舍',
    title: escapeHtml(c.title),
    desc: escapeHtml(c.desc),
  })).join('');

  const content = `
<section class="proj-head">
  <div class="crumbs"><a href="${ctx.url('projects', 'index.html')}">项目</a><span>/</span><span class="crumb-current">${escapeHtml(pr.display)}</span></div>
  <h1>${escapeHtml(pr.display)}</h1>
  <p class="page-sub">${escapeHtml(pr.tagline)}</p>
  <div class="proj-facts">
    <span><b>角色</b>${escapeHtml(pr.role || '—')}</span>
    <span><b>周期</b>${escapeHtml(pr.period || '—')}</span>
    <span class="proj-privacy-badge">工作档案</span>
  </div>
  <div class="note-chips">${stack}</div>
  ${stats ? `<div class="proj-stats">${stats}</div>` : ''}
</section>
<section class="band"><h2 class="band-title">项目概览</h2><div class="prose"><p>${escapeHtml(pr.summary)}</p></div></section>
${modules ? `<section class="band"><h2 class="band-title">模块与职责</h2><div class="proj-modules">${modules}</div></section>` : ''}
${highlights ? `<section class="band"><h2 class="band-title">关键工作</h2><ul class="tick-list">${highlights}</ul></section>` : ''}
${challenges ? `<section class="band"><h2 class="band-title">难点与取舍</h2><div class="grid grid-2">${challenges}</div></section>` : ''}
${projectRelationBlock(ctx, pr)}
<p class="proj-privacy">${escapeHtml(pr.privacy || '')}</p>`;
  return renderPageWrap(ctx, {
    title: `${pr.display} · 项目`,
    desc: pr.tagline,
    section: 'projects',
    content,
    crumbs: [
      { name: '首页', url: '__SITE_URL__/' },
      { name: '项目', url: ctx.url('projects', 'index.html') },
      { name: pr.display, url: pr.pageHref },
    ],
    bodyClass: 'page-project',
  });
}

function skillRadar() {
  const dims = [
    { label: 'Java 后端', value: 4.6 },
    { label: '大数据', value: 4.0 },
    { label: '架构设计', value: 4.2 },
    { label: '前端工程', value: 3.6 },
    { label: 'DevOps', value: 3.4 },
  ];
  const cx = 160, cy = 152, r = 102;
  const point = (i, ratio) => {
    const a = (-90 + i * 72) * Math.PI / 180;
    return [cx + Math.cos(a) * r * ratio, cy + Math.sin(a) * r * ratio];
  };
  const polygon = (ratio) => dims.map((_, i) => point(i, ratio).map((n) => n.toFixed(1)).join(',')).join(' ');
  const data = dims.map((d, i) => point(i, d.value / 5).map((n) => n.toFixed(1)).join(',')).join(' ');
  const grids = [0.33, 0.66, 1].map((x) => `<polygon points="${polygon(x)}" fill="none" stroke="rgba(158,190,235,.16)" stroke-width="1"/>`).join('');
  const axes = dims.map((_, i) => {
    const [x, y] = point(i, 1);
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(158,190,235,.14)" stroke-width="1"/>`;
  }).join('');
  const dots = dims.map((d, i) => {
    const [x, y] = point(i, d.value / 5);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="var(--accent)"/>`;
  }).join('');
  const labels = dims.map((d, i) => {
    const [x, y] = point(i, 1.26);
    const anchor = x < cx - 8 ? 'end' : x > cx + 8 ? 'start' : 'middle';
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle" font-size="11" fill="var(--muted)">${d.label}</text>`;
  }).join('');
  return `<svg class="skill-radar" viewBox="0 0 320 310" role="img" aria-label="技能自评雷达图：Java 后端、大数据、架构设计、前端工程、DevOps">${grids}${axes}<polygon points="${data}" style="fill:rgba(2,158,235,.18);stroke:var(--accent)" stroke-width="2"/>${dots}${labels}</svg>`;
}

export function aboutPage(ctx) {
  const p = ctx.profile;
  const content = `
<section class="page-head"><h1>关于</h1><p class="page-sub">${escapeHtml(p.person.tagline || p.site.tagline)}</p></section>
<div class="about-grid">
  <div class="panel-table">
    <table><tbody>
      <tr><td>昵称</td><td>${escapeHtml(p.person.name)}</td></tr>
      <tr><td>GitHub</td><td><a href="${p.github}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.person.handle)} ↗</a></td></tr>
      <tr><td>方向</td><td>${escapeHtml(p.person.role)}</td></tr>
      <tr><td>坐标</td><td>${escapeHtml(p.person.location)}</td></tr>
      <tr><td>知识库</td><td>语言、后端、框架、数据库、DevOps、大数据与智能体工程，${ctx.stats.folders} 个分区</td></tr>
      <tr><td>项目</td><td>${ctx.projects.length} 个 · 开源仓库与工作交付</td></tr>
      <tr><td>站点</td><td>静态生成 · 离线可读 · 明暗主题</td></tr>
    </tbody></table>
  </div>
  <div class="panel">
    <div class="panel-title">这个站是怎么来的</div>
    <ol class="steps">
      <li>从零搭静态站：不依赖站点框架，自己实现内容解析、Markdown 渲染、双链解析与页面模板。</li>
      <li>两遍构建：第一遍收集标题锚点，第二遍校验跨页链接；失效锚点自动降级并进入构建报告。</li>
      <li>内容分层：项目档案记录交付与决策，技术记录沉淀方法与结论，两边用双链互指。</li>
      <li>视觉体系：设计令牌 + 明暗主题 + View Transition，主视觉素材来自《Persona 3 Reload》官网（© ATLUS / SEGA）。</li>
      <li>交互与发布：筛选类交互用 React 岛屿，其余原生；PWA 离线可用，SemVer + CHANGELOG + 链接审计负责发布。</li>
    </ol>
  </div>
</div>
<section class="band"><h2 class="band-title">知识库覆盖面</h2><div class="stats stats-4">${[
    { n: ctx.stats.notes, l: '篇技术记录' },
    { n: ctx.stats.folders, l: '个分区' },
    { n: ctx.stats.headings, l: '个标题' },
    { n: ctx.stats.wikiLinks, l: '条双链' },
  ].map((s) => `<div class="stat"><div class="stat-n">${s.n.toLocaleString('en')}</div><div class="stat-l">${s.l}</div></div>`).join('')}</div></section>
<section class="band"><h2 class="band-title">技术栈</h2>
<div class="about-skills"><div class="hero-stack">${p.person.stack.map((s) => `<span class="chip">${escapeHtml(s)}</span>`).join('')}</div>${skillRadar()}</div>
<p class="radar-note">雷达图为主观自评，只表示各方向的相对投入程度。</p></section>`;
  return renderPageWrap(ctx, { title: '关于 · ' + p.site.title, section: 'about', content });
}

/** 取正文第一句非标题文字作为摘要 */
function brief(body) {
  const lines = body.split('\n');
  let fence = false;
  for (const l of lines) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    if (!l.trim() || /^ {0,3}#/.test(l)) continue;
    let t = l.replace(/^ {0,3}>\s?/, '').replace(/^ {0,3}[-+*]\s+/, '')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, (_, x) => x.split('/').pop())
      .replace(/[*_`]/g, '').trim();
    if (t) return t.length > 96 ? `${t.slice(0, 96)}…` : t;
  }
  return '';
}

export function folderPage(ctx, f) {
  const items = f.notes.map((n) => `<a class="flist-item${n.isIndex ? ' is-index' : ''}" href="${noteUrl(ctx, n.id)}">
      <b>${escapeHtml(n.base)}</b><span>${escapeHtml(brief(n.body))}</span>
      <em>${(n.bytes / 1024).toFixed(0)} KB</em></a>`).join('');
  const content = `
<section class="page-head">
  <div class="crumbs"><a href="${ctx.url('knowledge', 'index.html')}">知识库</a><span>/</span><span class="crumb-current">${escapeHtml(f.label)}</span></div>
  <h1>${escapeHtml(f.label)}</h1>
  <p class="page-sub">${escapeHtml(KB_BLURB[f.key] || f.desc || `${f.notes.length} 篇技术记录。`)}</p>
</section>
<div class="flist">${items}</div>`;
  return renderPageWrap(ctx, {
    title: `${f.label} · 知识库`,
    section: 'knowledge',
    content,
    sidebar: buildSidebar(ctx, f.indexId),
  });
}

/* -------------------------------------------------------------------------- */
/*  游戏百科 / 电竞                                                            */
/* -------------------------------------------------------------------------- */

export function gamesPage(ctx) {
  const games = ctx.games || [];
  const meta = ctx.gamesMeta || {};
  const genres = [...new Set(games.flatMap((g) => g.genres).filter((x) => x !== '未分类'))]
    .map((name) => ({ name, count: games.filter((g) => g.genres.includes(name)).length }))
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh'))
    .map((x) => x.name);
  const platforms = [...new Set(games.flatMap((g) => g.platforms || []))].sort();
  const order = ['主力', '常玩', '浅玩', '在玩', '已通关', '偶尔玩', '未启动', '想玩'];
  const statuses = [...new Set(games.map((g) => g.status))]
    .sort((a, b) => (order.indexOf(a) < 0 ? 99 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 99 : order.indexOf(b)));
  const data = JSON.stringify({
    games: games.map((g) => ({
      slug: g.slug, href: g.href, name: g.name, en: g.en, short: g.short,
      genres: g.genres, platforms: g.platforms, status: g.status, rating: g.rating,
      hours: g.hours, minutes: g.minutes || 0, lastPlayed: g.lastPlayed, achievements: g.achievements,
      size: g.size, cover: g.cover, accent: g.accent, year: g.year, developer: g.developer,
      featured: !!g.featured,
    })),
    genres,
    platforms,
    statuses,
    meta,
  }).replace(/</g, '\\u003c');
  const totalHours = Number(meta.totalHours || 0);

  const content = `
<section class="page-head game-hero">
  <p class="eyebrow">GAME ARCHIVE / 游戏档案</p>
  <h1>游戏库</h1>
  <p class="page-sub">Steam 全库 ${meta.steamTotal || games.length} 款、累计 ${totalHours.toLocaleString('en')} 小时，其中 ${meta.curatedTotal || 0} 款精选保留个人评分与评测，其余按真实游玩时长整理${meta.updated ? `，数据更新于 ${meta.updated}` : ''}。</p>
  <div class="game-hero-stats">
    <span><b>${games.length}</b> 款收录</span>
    <span><b>${totalHours.toLocaleString('en')}</b> Steam 小时</span>
    <span><b>${meta.played || 0}</b> 款玩过</span>
    <span><b>${meta.idle || 0}</b> 款未启动</span>
    <span><b>${meta.perfect || 0}</b> 款全成就</span>
  </div>
</section>
<section class="game-band">
  <div id="game-root" class="game-root"></div>
  <script type="application/json" id="game-root-data">${data}</script>
</section>`;

  return renderPageWrap(ctx, {
    title: '游戏库 · ' + ctx.profile.site.title,
    desc: '个人游戏库：Steam 全库的真实时长、成就与最近游玩记录，以及带评分与评测的跨平台精选。',
    section: 'games',
    bodyClass: 'page-games',
    content,
    scripts: [islandsScript(ctx)],
  });
}

export function gameDetailPage(ctx, game) {
  const related = (ctx.games || [])
    .filter((g) => g.slug !== game.slug && g.genres.some((x) => x !== '未分类' && game.genres.includes(x)))
    .sort((a, b) => (b.rating || 0) - (a.rating || 0) || b.hours - a.hours)
    .slice(0, 4);
  const accent = game.accent || '#029eeb';
  const hasRating = typeof game.rating === 'number';
  const playMinutes = game.minutes && game.minutes < 60;
  const playLabel = playMinutes ? `${game.minutes} 分钟` : (game.hours ? `${game.hours.toLocaleString('en')} 小时` : '未启动');
  const facts = [
    ['开发商', game.developer && game.developer !== 'Steam' ? game.developer : ''],
    ['发行年份', game.year || ''],
    ['平台', (game.platforms || []).join(' / ')],
    ['类型', (game.genres || []).filter((x) => x !== '未分类').join(' / ')],
    ['状态', game.status],
    ['时长', playLabel],
    ['最近游玩', game.lastPlayed || ''],
    ['成就', game.achievements && game.achievements.total ? `${game.achievements.earned} / ${game.achievements.total}` : ''],
    ['容量', game.size || ''],
  ].filter(([, v]) => v);
  const factRows = facts.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(String(v))}</dd></div>`).join('');
  const tags = (game.tags || []).map((t) => `<span class="chip">${escapeHtml(t)}</span>`).join('');
  const relatedHtml = related.length
    ? `<section class="band"><h2 class="band-title">同类推荐</h2><div class="related-games">${related.map((g) => `<a href="${g.href}" style="--game-accent:${g.accent || '#029eeb'}"><span>${escapeHtml(g.short)}</span><b>${escapeHtml(g.name)}</b><em>${typeof g.rating === 'number' ? g.rating.toFixed(1) : `${g.hours}h`}</em></a>`).join('')}</div></section>`
    : '';
  const links = [];
  if (game.steamLink) links.push(`<a class="btn btn-ghost" href="${escapeHtml(game.steamLink)}" target="_blank" rel="noopener noreferrer">Steam 商店 ↗</a>`);
  if (game.link && game.link !== game.steamLink) links.push(`<a class="btn btn-ghost" href="${escapeHtml(game.link)}" target="_blank" rel="noopener noreferrer">官方站点 ↗</a>`);

  const content = `
<section class="game-detail-hero" style="--game-accent:${accent}">
  <a class="crumb-back" href="${ctx.url('games', 'index.html')}">← 返回游戏库</a>
  <div class="game-detail-grid">
    <div class="detail-cover">
      ${game.coverPortrait || game.cover ? `<img src="${escapeHtml(game.coverPortrait || game.cover)}" alt="${escapeHtml(game.name)} 封面" loading="lazy" decoding="async"${game.cover ? ` data-fallback="${escapeHtml(game.cover)}"` : ''}>` : ''}
      <span class="detail-cover-short">${escapeHtml(game.short)}</span>
      <span class="detail-cover-year">${game.year || ''}</span>
    </div>
    <div class="detail-main">
      <p class="eyebrow">${escapeHtml((game.genres || []).filter((x) => x !== '未分类').join(' / ') || 'STEAM LIBRARY')}</p>
      <h1>${escapeHtml(game.name)}</h1>
      ${game.en && game.en !== game.name ? `<p class="detail-en">${escapeHtml(game.en)}</p>` : ''}
      ${hasRating ? `<div class="detail-score"><b>${game.rating.toFixed(1)}</b><span>/ 10 个人评分</span></div>` : `<div class="detail-score detail-score--hours"><b>${playMinutes ? game.minutes : (game.hours ? game.hours.toLocaleString('en') : '0')}</b><span>${playMinutes ? '分钟' : '小时'} · ${escapeHtml(game.status)}</span></div>`}
      <p class="detail-desc">${escapeHtml(game.desc)}</p>
      ${game.review ? `<blockquote class="detail-review">${escapeHtml(game.review)}</blockquote>` : ''}
      ${links.join(' ')}
    </div>
  </div>
</section>
<section class="band"><h2 class="band-title">档案信息</h2><dl class="detail-facts">${factRows}</dl>${tags ? `<div class="note-chips">${tags}</div>` : ''}</section>
${relatedHtml}`;

  return renderPageWrap(ctx, {
    title: `${game.name} · 游戏库`,
    desc: game.desc,
    section: 'games',
    bodyClass: 'page-game-detail',
    content,
  });
}

export function tutorialsPage(ctx, page = 1) {
  const paths = Array.isArray(ctx.learningPaths) ? ctx.learningPaths : [];
  const totalNotes = paths.reduce((n, p) => n + p.notesCount, 0);
  const totalMinutes = paths.reduce((n, p) => n + p.minutes, 0);
  const cards = paths.map((path, i) => pathCard(ctx, path, i)).join('');
  const routes = paths.map((path, index) => {
    const steps = path.steps.map((step, i) => `<li>
      <a class="lp-step" href="${step.href}">
        <span class="lp-step-no">${String(i + 1).padStart(2, '0')}</span>
        <span class="lp-step-body"><b>${escapeHtml(step.title)}</b><span>${escapeHtml(step.summary)}</span></span>
        <span class="lp-step-meta">${escapeHtml(step.level)} · ${step.minutes} MIN</span>
      </a>
    </li>`).join('');
    return `<section class="lp-route" id="${path.anchor}">
      <header class="lp-route-head">
        <span class="lp-route-no">${String(index + 1).padStart(2, '0')}</span>
        <div class="lp-route-title">
          <p class="eyebrow">${escapeHtml(path.key)} / LEARNING PATH</p>
          <h2>${escapeHtml(path.label)} 学习路线</h2>
          <p>${escapeHtml(KB_BLURB[path.key] || path.desc || '')}</p>
        </div>
        <span class="lp-route-meta">${path.notesCount} 篇 · ${path.minutes} MIN</span>
      </header>
      <ol class="lp-steps">${steps}</ol>
    </section>`;
  }).join('');
  const content = `
<section class="page-head tutorials-head">
  <p class="eyebrow">STUDY / 学习路线</p>
  <h1>学习路线<span class="dot">.</span></h1>
  <p class="page-sub">不是另写一套教程，而是从知识库分区自动生成的真实阅读顺序：${paths.length} 条路线、${totalNotes} 篇笔记。每条路线先给分区总览，再按索引笔记的双链顺序展开，最后补上同分区未入链的记录。</p>
  <div class="lp-stats"><span><b>${paths.length}</b> 条路线</span><span><b>${totalNotes}</b> 篇笔记</span><span><b>${totalMinutes}</b> 分钟</span></div>
</section>
<section class="tutorial-band lp-grid"><div class="tutorial-grid">${cards}</div></section>
<div class="lp-routes">${routes}</div>`;

  return renderPageWrap(ctx, {
    title: '学习路线 · ' + ctx.profile.site.title,
    desc: `从知识库 ${paths.length} 个分区自动生成的 ${paths.length} 条学习路线，覆盖 ${totalNotes} 篇技术笔记。`,
    section: 'tutorials',
    bodyClass: 'page-tutorials page-learning-paths',
    content,
  });
}

export function esportsPage(ctx) {
  const e = ctx.esports || { titles: [], events: [], teams: [], milestones: [] };
  const data = JSON.stringify(e).replace(/</g, '\\u003c');
  const content = `
<section class="page-head esports-hero">
  <p class="eyebrow">ESPORTS / 电竞观察</p>
  <h1>电竞百科</h1>
  <p class="page-sub">赛事体系、值得关注的战队、职业选手与赛事海报。选手队伍按 2026 年 12 月可查证的公开资料标注，按项目筛选浏览。</p>
  <div class="game-hero-stats">
    <span><b>${e.titles.length}</b> 个项目</span>
    <span><b>${e.events.length}</b> 项赛事</span>
    <span><b>${e.teams.length}</b> 支队伍</span>
    <span><b>${(e.players || []).length}</b> 名选手</span>
    <span><b>${(e.posters || []).length}</b> 张海报</span>
  </div>
</section>
<section class="esports-band">
  <div id="esports-root" class="esports-root"></div>
  <script type="application/json" id="esports-root-data">${data}</script>
</section>`;

  return renderPageWrap(ctx, {
    title: '电竞百科 · ' + ctx.profile.site.title,
    desc: '电竞赛事体系、战队观察与记忆点，按项目筛选浏览。',
    section: 'esports',
    bodyClass: 'page-esports',
    content,
    scripts: [islandsScript(ctx)],
  });
}

export function achievementsPage(ctx) {
  const a = ctx.achievements || { games: [], items: [] };
  const games = Array.isArray(a.games) ? a.games : [];
  const items = Array.isArray(a.items) ? a.items : [];
  const gameMap = new Map(games.map((g) => [g.key, g]));
  const tabs = [`<button type="button" class="ach-tab is-active" data-ach-tab="all" aria-pressed="true">全部 <em>${items.length}</em></button>`]
    .concat(games.map((g) => `<button type="button" class="ach-tab" data-ach-tab="${escapeHtml(g.key)}" aria-pressed="false">${escapeHtml(g.name)} <em>${items.filter((i) => i.game === g.key).length}</em></button>`))
    .join('');
  const cards = items.map((it) => {
    const g = gameMap.get(it.game) || { name: it.game, short: it.game, color: '#029eeb' };
    return `<article class="ach-card" data-game="${escapeHtml(it.game)}">
      <div class="ach-cover" style="--ac:${escapeHtml(g.color || '#029eeb')}">
        ${it.image ? `<img src="${escapeHtml(it.image)}" alt="${escapeHtml(it.title)}" loading="lazy" decoding="async">` : `<span class="ach-placeholder"><b>${escapeHtml(g.short || g.name)}</b><em>GAME ACHIEVEMENT</em></span>`}
        <span class="ach-rarity">${escapeHtml(it.rarity || '记录')}</span>
      </div>
      <div class="ach-body">
        <p class="ach-game">${escapeHtml(g.name)} · ${escapeHtml(it.date || '')}</p>
        <h2>${escapeHtml(it.title)}</h2>
        <p>${escapeHtml(it.desc || '')}</p>
      </div>
    </article>`;
  }).join('');

  const content = `
<section class="page-head ach-head">
  <p class="eyebrow">ACHIEVEMENTS / 游戏成就</p>
  <h1>成就<span class="dot">.</span></h1>
  <p class="page-sub">游戏里的高光、段位与赛季记录。共 ${items.length} 条，按游戏筛选；图片放入 src/static/achievements/ 即可替换占位封面。</p>
</section>
<section class="ach-band">
  <nav class="ach-tabs" aria-label="按游戏筛选">${tabs}</nav>
  <div class="ach-grid">${cards}</div>
  ${items.length ? '' : '<p class="ach-empty">还没有成就记录。把截图放进 src/static/achievements/，并在 data/achievements.json 里加入条目。</p>'}
</section>`;

  return renderPageWrap(ctx, {
    title: '游戏成就 · ' + ctx.profile.site.title,
    desc: '游戏成就与截图记录：Apex、Overwatch、VALORANT 与 CS2。',
    section: 'achievements',
    bodyClass: 'page-achievements',
    content,
  });
}

export function messagesPage(ctx) {
  const listPanel = ctx.staticMode
    ? `<section class="msg-panel msg-list-panel" aria-labelledby="msg-list-title">
    <header class="msg-panel-head"><div><h2 id="msg-list-title">全站留言</h2><p class="msg-count">静态部署</p></div></header>
    <p class="msg-empty">当前为纯静态部署，留言列表由 server/ 接口提供。部署 <code>npm run api</code> 后即可启用。</p>
  </section>`
    : `<section class="msg-panel msg-list-panel" aria-labelledby="msg-list-title">
    <header class="msg-panel-head">
      <div><h2 id="msg-list-title">全站留言</h2><p class="msg-count" id="msg-count">加载中…</p></div>
      <div class="msg-tabs" role="group" aria-label="留言排序">
        <button type="button" class="is-active" data-msg-sort="new" aria-pressed="true">最新</button>
        <button type="button" data-msg-sort="old" aria-pressed="false">最早</button>
      </div>
    </header>
    <div class="msg-list" id="msg-list" aria-live="polite"><p class="msg-empty">正在加载留言…</p></div>
  </section>`;
  const formPanel = ctx.staticMode
    ? `<section class="msg-panel msg-form-panel" aria-labelledby="msg-form-title">
    <header class="msg-panel-head"><div><h2 id="msg-form-title">留言区</h2><p>当前为纯静态部署，提交接口未启用。</p></div></header>
    <div class="msg-static">
      <p>留言需要 Node 服务端的 <code>/api/messages</code>；纯静态托管时可以到 GitHub 仓库开 Issue。</p>
      <a class="btn" href="${escapeHtml(ctx.profile.github)}/issues" target="_blank" rel="noopener noreferrer">GitHub Issues ↗</a>
    </div>
  </section>`
    : `<section class="msg-panel msg-form-panel" aria-labelledby="msg-form-title">
    <header class="msg-panel-head"><div><h2 id="msg-form-title">留言区</h2><p>昵称必填，邮箱不会公开。支持预览后再发送。</p></div></header>
    <form class="msg-form" id="message-form" novalidate>
      <div class="msg-fields">
        <label><span>昵称 <em>*</em></span><input name="name" maxlength="32" autocomplete="nickname" placeholder="怎么称呼你？" required></label>
        <label><span>邮箱</span><input name="email" type="email" maxlength="120" autocomplete="email" placeholder="选填，不会公开"></label>
        <label class="msg-field-full"><span>网址</span><input name="website" type="url" maxlength="200" autocomplete="url" placeholder="选填，https://"></label>
      </div>
      <label class="msg-textarea"><span>留言 <em>*</em><b id="msg-chars">0 / 500</b></span><textarea name="message" maxlength="500" rows="5" placeholder="想说什么都可以…" required></textarea></label>
      <input class="msg-hp" name="hp" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="msg-actions"><p class="msg-status" id="msg-status" role="status"></p><button type="button" class="msg-btn msg-btn-ghost" id="msg-preview">预览</button><button type="submit" class="msg-btn msg-btn-primary" id="msg-send">发送 <span aria-hidden="true">↗</span></button></div>
      <div class="msg-preview-box" id="msg-preview-box" hidden></div>
    </form>
  </section>`;
  const content = `
<section class="page-head messages-head">
  <p class="eyebrow">SAY HELLO / MESSAGES</p>
  <h1>留言<span class="dot">.</span></h1>
  <p class="page-sub">这里会把所有留言汇总到一起，欢迎在这里留言交流。昵称必填，邮箱不会公开，支持预览后再发送。</p>
</section>
<div class="messages-layout">${listPanel}${formPanel}</div>`;

  return renderPageWrap(ctx, {
    title: '留言 · ' + ctx.profile.site.title,
    desc: '留言板：欢迎在这里留言交流，记录想法与建议。',
    section: 'messages',
    bodyClass: 'page-messages',
    content,
  });
}

export function linksPage(ctx) {
  const groups = ctx.links?.groups || [];
  const total = groups.reduce((n, g) => n + (g.links?.length || 0), 0);
  const blocks = groups.map((g) => `
<section class="band">
  <h2 class="band-title">${escapeHtml(g.title)}</h2>
  <p class="band-sub">${escapeHtml(g.desc)}</p>
  <div class="link-grid">${(g.links || []).map((l) => `<a class="link-card" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">
    <div class="link-top"><span class="link-tag">${escapeHtml(l.tag)}</span><span aria-hidden="true">↗</span></div>
    <h3>${escapeHtml(l.name)}</h3>
    <p>${escapeHtml(l.desc)}</p>
  </a>`).join('')}</div>
</section>`).join('');
  const content = `
<section class="page-head"><h1>友链与参考</h1><p class="page-sub">收录 ${total} 个站点：改造本站时参考过的开源个人站，以及做游戏与电竞内容时查过的公开资源。点击会跳转到外部站点。</p></section>
${blocks}
<section class="band"><p class="radar-note">外部链接内容由各站点作者负责，本站仅作索引与致谢。</p></section>
<section class="band link-apply">
  <h2 class="band-title">申请友链</h2>
  <p class="band-sub">填写后直接进入后台收件箱，审核通过会加入上面的列表。</p>
  <form class="link-apply-form" id="link-apply-form" novalidate>
    <label class="link-apply-field"><span>站点名称 *</span><input type="text" name="name" maxlength="60" required autocomplete="organization"></label>
    <label class="link-apply-field"><span>站点地址 *</span><input type="url" name="website" maxlength="200" required placeholder="https://example.com" autocomplete="url"></label>
    <label class="link-apply-field"><span>一句话简介 *</span><input type="text" name="message" maxlength="200" required></label>
    <label class="link-apply-field"><span>联系邮箱（可选）</span><input type="email" name="email" maxlength="120" autocomplete="email"></label>
    <label class="link-apply-hp" aria-hidden="true"><span>请勿填写</span><input type="text" name="hp" tabindex="-1" autocomplete="off"></label>
    <div class="link-apply-actions">
      <button type="submit" class="link-apply-submit">提交申请</button>
      <p class="link-apply-status" id="link-apply-status" role="status" aria-live="polite"></p>
    </div>
  </form>
</section>`;
  return renderPageWrap(ctx, {
    title: '友链与参考 · ' + ctx.profile.site.title,
    desc: '开源个人站灵感来源与游戏电竞数据资源索引。',
    section: 'links',
    bodyClass: 'page-links',
    content,
  });
}

export function acgPage(ctx) {
  const data = ctx.acg || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const shelf = items.map((it, i) => `<a class="acg-shelf-link" href="#${escapeHtml(it.id)}" style="--c:${it.accent}">
      <span>${String(i + 1).padStart(2, '0')}</span><b>${escapeHtml(it.cn)}</b><em>${escapeHtml(it.en)}</em>
    </a>`).join('');

  const chapters = items.map((it, i) => `<article class="acg-chapter" id="${escapeHtml(it.id)}" data-medium="${escapeHtml(it.medium || 'anime')}" style="--acg:${it.accent};--acg2:${it.accent2}">
    <div class="acg-poster" aria-hidden="true">
      <span class="acg-poster-no">${String(i + 1).padStart(2, '0')}</span>
      <span class="acg-poster-title">${escapeHtml(it.en)}</span>
      <span class="acg-poster-jp">${escapeHtml(it.jp)}</span>
      <span class="acg-poster-line"></span>
    </div>
    <div class="acg-copy">
      <p class="acg-kicker">${escapeHtml(it.kind)} / ${escapeHtml(it.year)} <i>${it.medium === 'game' ? 'GAME' : 'ANIME'}</i></p>
      <h2 class="acg-title">${escapeHtml(it.cn)}<em>${escapeHtml(it.sub)}</em></h2>
      <p class="acg-sum">${escapeHtml(it.summary)}</p>
      <dl class="acg-facts">
        <div><dt>制作</dt><dd>${escapeHtml(it.studio)}</dd></div>
        <div><dt>监督 / 导演</dt><dd>${escapeHtml(it.director)}</dd></div>
        <div><dt>首播 / 发售</dt><dd>${escapeHtml(it.date)}</dd></div>
        <div><dt>平台</dt><dd>${escapeHtml(it.platform)}</dd></div>
      </dl>
      <div class="acg-tags">${(it.tags || []).map((t) => `<span>${escapeHtml(t)}</span>`).join('')}</div>
      <div class="acg-actions">
        <a class="btn acg-official" href="${it.official}" target="_blank" rel="noopener noreferrer">官方网站 ↗</a>
        <p class="acg-note">${escapeHtml(it.note || '')}</p>
      </div>
    </div>
  </article>`).join('');

  const content = `
<section class="acg-hero">
  <p class="eyebrow">ACG / SCREEN &amp; BEYOND</p>
  <h1>屏幕之外<span class="dot">.</span></h1>
  <p class="acg-lead">四部反复重看的作品：异世界、夜之城、交界地与死亡回归。硬信息取自官方网站，简介与判断是本站自写。</p>
  <nav class="acg-shelf" aria-label="ACG 目录">${shelf}</nav>
</section>
<div class="acg-bar">
  <div class="acg-filter" role="group" aria-label="按类型筛选">
    <button type="button" class="acg-chip is-active" data-acg-filter="*">全部<em>${items.length}</em></button>
    <button type="button" class="acg-chip" data-acg-filter="anime">动画<em>${items.filter((i) => i.medium === 'anime').length}</em></button>
    <button type="button" class="acg-chip" data-acg-filter="game">游戏<em>${items.filter((i) => i.medium === 'game').length}</em></button>
  </div>
  <p class="acg-count">${items.length} ENTRIES</p>
</div>
<div class="acg-chapters">${chapters}</div>
<section class="acg-order">
  <p class="eyebrow">WATCH / PLAY ORDER</p>
  <h2>如果只从这里开始<span>.</span></h2>
  <ol class="acg-order-list">
    <li><b>01</b><span><strong>无职转生</strong>：想先看「慢慢变好」的故事。</span></li>
    <li><b>02</b><span><strong>赛博朋克：边缘行者</strong>：只有一个晚上，想被霓虹和结局撞一下。</span></li>
    <li><b>03</b><span><strong>艾尔登法环</strong>：想把一百小时交给一张地图。</span></li>
    <li><b>04</b><span><strong>Re:Zero</strong>：想看「重来」到底要付多少代价。</span></li>
  </ol>
</section>`;

  return renderPageWrap(ctx, {
    title: 'ACG · ' + ctx.profile.site.title,
    desc: 'ACG 分区：无职转生、赛博朋克：边缘行者、艾尔登法环与 Re:Zero 的官方信息与个人记录。',
    section: 'acg',
    bodyClass: 'page-acg',
    content,
  });
}

export function privatePage(ctx) {
  const games = ctx.games || [];
  const esports = ctx.esports || {};
  const events = Array.isArray(esports.events) ? esports.events.length : 0;
  const teams = Array.isArray(esports.teams) ? esports.teams.length : 0;
  const playing = games.filter((g) => g.status === '在玩').slice(0, 3);

  const cards = [
    {
      no: '01',
      key: 'GAMES / 游戏库',
      title: '游戏库',
      desc: '评分、状态与主观记录。按类型、平台与游玩进度筛。',
      meta: `${games.length} 款 · ${playing.length ? `${playing.length} 款在玩` : '持续更新'}`,
      href: ctx.url('games', 'index.html'),
    },
    {
      no: '02',
      key: 'ESPORTS / 电竞',
      title: '电竞',
      desc: '赛事体系、战队观察与时间线。只写公开赛制与里程碑。',
      meta: `${events} 项赛事 · ${teams} 支战队`,
      href: ctx.url('esports', 'index.html'),
    },
  ].map((c) => `<a class="private-card" href="${c.href}">
      <span class="private-no">${c.no}</span>
      <div class="private-body">
        <p class="eyebrow">${c.key}</p>
        <h2>${c.title}</h2>
        <p>${c.desc}</p>
      </div>
      <span class="private-meta">${c.meta} <i aria-hidden="true">↗</i></span>
    </a>`).join('');

  const nowRows = playing.map((g) => `<a class="private-now" href="${ctx.url('games', g.slug)}.html">
      <span class="private-now-dot" style="--c:${g.accent || '#029eeb'}"></span>
      <b>${escapeHtml(g.name)}</b>
      <em>${escapeHtml(g.status || '')}</em>
      <span aria-hidden="true">→</span>
    </a>`).join('');

  const content = `
<section class="page-head private-head">
  <p class="eyebrow">PRIVATE ARCHIVE / 00</p>
  <h1>私密<span class="dot">.</span></h1>
  <p class="page-sub">游戏与电竞的私人记录，收在「私密」入口下。主站聚焦工程、项目与技术记录，这两块爱好单独放在这里。</p>
</section>
<div class="private-grid">${cards}</div>
${playing.length ? `<section class="private-now-box"><p class="eyebrow">NOW PLAYING</p><div class="private-now-list">${nowRows}</div></section>` : ''}
<p class="private-foot">入口在导航「私密」上：桌面端悬浮展开，移动端点击进入本页。它与后台的私密内容无关，只是把爱好从主站动线里抽出来。</p>`;

  return renderPageWrap(ctx, {
    title: '私密 · ' + ctx.profile.site.title,
    desc: '私密档案：游戏库与电竞观察，挂在导航「私密」入口下。',
    section: 'private',
    bodyClass: 'page-private',
    content,
  });
}

export function updatesPage(ctx) {
  const data = ctx.updates || {};
  const entries = Array.isArray(data.entries) ? data.entries.slice() : [];
  entries.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const tags = [...new Set(entries.map((e) => e.tag).filter(Boolean))];
  const latest = entries[0];
  const shortDate = (v) => String(v || '').slice(5, 10).replace('-', '.');
  const yearOf = (v) => String(v || '').slice(0, 4);

  const tabs = ['全部', ...tags].map((tag, i) => {
    const count = tag === '全部' ? entries.length : entries.filter((e) => e.tag === tag).length;
    return `<button type="button" class="log-tab${i === 0 ? ' is-active' : ''}" data-upd-filter="${escapeHtml(tag === '全部' ? '*' : tag)}" aria-pressed="${i === 0}">${escapeHtml(tag)}<em>${count}</em></button>`;
  }).join('');

  const rows = entries.map((e, i) => `
<article class="log-item" data-tag="${escapeHtml(e.tag || '')}">
  <div class="log-date">
    <time datetime="${escapeHtml(e.date || '')}">${escapeHtml(e.date || '')}</time>
    <span>${String(i + 1).padStart(2, '0')} / LOG</span>
  </div>
  <div class="log-axis" aria-hidden="true"><i></i></div>
  <div class="log-card">
    <div class="log-card-head">
      <h2>${escapeHtml(e.title || '')}</h2>
      <div class="log-badges">${i === 0 ? '<span class="log-latest">最新</span>' : ''}<span class="log-tag">${escapeHtml(e.tag || '更新')}</span></div>
    </div>
    ${e.summary ? `<p class="log-sum">${escapeHtml(e.summary)}</p>` : ''}
    ${Array.isArray(e.bullets) && e.bullets.length ? `<ul class="log-points">${e.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
  </div>
</article>`).join('');

  const playing = (ctx.games || []).filter((g) => g.status === '在玩').slice(0, 3);
  const recent = [...(ctx.notes || [])]
    .filter((n) => !n.isIndex)
    .sort((a, b) => b.mtime - a.mtime)
    .slice(0, 5);
  const stamp = (v) => {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  };

  const nowCards = `
  <div class="upd-now-grid">
    <section class="upd-card" aria-labelledby="upd-playing">
      <header class="upd-card-head"><span>NOW PLAYING</span><h3 id="upd-playing">近期在玩</h3></header>
      ${playing.length ? playing.map((g) => `<a class="upd-play" href="${ctx.url('games', g.slug)}.html" style="--upd-game:${g.accent || '#426e52'}">
        <span class="upd-play-mark" aria-hidden="true"></span>
        <span class="upd-play-body"><b>${escapeHtml(g.name)}</b><em>${escapeHtml(g.en || '')}</em></span>
        <span class="upd-play-state">${escapeHtml(g.status || '')}</span>
      </a>`).join('') : '<p class="upd-empty-line">暂时没有标记「在玩」的游戏。</p>'}
    </section>
    <section class="upd-card" aria-labelledby="upd-recent">
      <header class="upd-card-head"><span>RECENT NOTES</span><h3 id="upd-recent">最近更新</h3></header>
      ${recent.map((n) => `<a class="upd-note" href="${noteUrl(ctx, n.id)}">
        <span class="upd-note-date">${escapeHtml(stamp(n.mtime))}</span>
        <b>${escapeHtml(n.title)}</b>
        <em>${escapeHtml(n.folder || '根目录')}</em>
      </a>`).join('')}
    </section>
  </div>`;

  const content = `
<div class="log-page">
  <header class="log-head">
    <p class="log-kicker">SITE LOG / UPDATE HISTORY</p>
    <h1>网站更新日志</h1>
    <p class="log-sub">记录站点的功能、内容与体验改进。所有变更只做新增与修正，把每一次迭代都留在时间线里。</p>
    <div class="log-meta"><span>${entries.length} 条记录</span><span>LAST UPDATE ${escapeHtml(latest ? String(latest.date || '').replace(/-/g, '.') : '—')}</span></div>
  </header>
  <nav class="log-tabs" aria-label="按类型筛选更新">${tabs}</nav>
  <div class="log-timeline">${rows}</div>
  <p class="log-noresult" hidden>这个分类下还没有记录。</p>
  <section class="log-now" aria-labelledby="log-now-title">
    <div class="log-now-head">
      <div><p class="log-kicker">02 / NOW</p><h2 id="log-now-title">最近在做什么</h2></div>
      <a class="log-more" href="${ctx.url('games', 'index.html')}">去游戏库 <span aria-hidden="true">→</span></a>
    </div>
    ${nowCards}
  </section>
  <footer class="log-quote">
    <p>把项目、技术记录与工程判断，收进一个可回溯的档案。</p>
    <span>THE ARCHIVE CONTINUES · ${escapeHtml(yearOf(latest && latest.date))}</span>
  </footer>
</div>`;

  return renderPageWrap(ctx, {
    title: '更新公告 · ' + ctx.profile.site.title,
    desc: '站点更新公告：功能、内容与体验改进的时间线，以及最近在玩与最近更新。',
    section: 'updates',
    bodyClass: 'page-updates',
    content,
  });
}

export function graphPage(ctx) {
  const rel = ctx.relations;
  const graph = rel ? rel.graph : { nodes: [], edges: [] };
  const stats = rel ? rel.stats : { notes: 0, projects: 0, links: 0, backlinked: 0 };
  const projectEdges = graph.edges.filter((e) => e.kind === 'project').length;
  const data = JSON.stringify(graph).replace(/</g, '\\u003c');
  const folderSections = ctx.folders.map((f) => {
    const notes = f.notes.filter((n) => !n.isIndex);
    if (!notes.length) return '';
    return `<section class="graph-folder">
      <h3>${f.indexId ? `<a href="${noteUrl(ctx, f.indexId)}">${escapeHtml(f.label)}</a>` : escapeHtml(f.label)} <em>${notes.length}</em></h3>
      <div class="mini-links">${notes.map((n) => `<a href="${noteUrl(ctx, n.id)}">${escapeHtml(n.base)}</a>`).join('')}</div>
    </section>`;
  }).join('');
  const content = `
<section class="graph-page">
  <header class="graph-head">
    <p class="eyebrow">CONTENT MAP / 内容图谱</p>
    <h1>内容图谱</h1>
    <p class="page-sub">把 ${stats.notes} 篇笔记、${stats.projects} 个项目与 ${stats.links} 条双链放进同一张图。节点按分区聚类，连线代表双链或技术栈命中；悬停查看关系，点击直接进入内容。</p>
    <div class="graph-stats">
      <span><b>${stats.notes}</b> 篇笔记</span>
      <span><b>${stats.projects}</b> 个项目</span>
      <span><b>${stats.links}</b> 条双链</span>
      <span><b>${projectEdges}</b> 条技术关联</span>
    </div>
  </header>
  <div class="graph-stage">
    <canvas id="graph-canvas" role="img" aria-label="知识库与项目关联图，可点击节点跳转">知识库与项目关联图。浏览器不支持 Canvas 时，请使用下方按分区浏览。</canvas>
    <div class="graph-tip" id="graph-tip" hidden></div>
    <div class="graph-toolbar">
      <div class="graph-filters" role="group" aria-label="图谱筛选">
        <button type="button" class="is-active" data-graph-filter="all">全部</button>
        <button type="button" data-graph-filter="wiki">双链</button>
        <button type="button" data-graph-filter="project">项目关联</button>
      </div>
      <div class="graph-legend"><span><i class="is-note"></i>笔记</span><span><i class="is-folder"></i>分区</span><span><i class="is-project"></i>项目</span></div>
    </div>
    <div class="graph-hint">滚轮缩放 · 拖拽平移 · 点击节点跳转 · 双击复位</div>
  </div>
  <details class="graph-fallback">
    <summary>按分区浏览全部笔记</summary>
    <div class="graph-folders">${folderSections}</div>
  </details>
  <script type="application/json" id="graph-data">${data}</script>
</section>`;
  return renderPageWrap(ctx, {
    title: '内容图谱 · ' + ctx.profile.site.title,
    desc: `以图谱浏览 ${stats.notes} 篇技术笔记与 ${stats.projects} 个项目之间的双链和技术关联。`,
    section: 'knowledge',
    bodyClass: 'page-graph',
    content,
    scripts: [ctx.url('assets', 'graph.js')],
  });
}

export function notFoundPage(ctx) {
  const p = ctx.profile;
  const entries = [
    ['首页', ctx.url(), '回到主视觉与最新更新'],
    ['知识库', ctx.url('knowledge', 'index.html'), '按语言、后端、数据库与工程实践组织'],
    ['项目档案', ctx.url('projects', 'index.html'), '交付记录与工程判断'],
    ['档案库', ctx.url('archive.html'), '按时间与分区归档'],
  ].map(([label, href, note]) => `<a class="card" href="${href}">
      <div class="card-eyebrow">GO TO</div>
      <h2 class="card-title">${label}</h2>
      <p class="card-desc">${note}</p>
    </a>`).join('');
  const content = `
<section class="page-head">
  <p class="eyebrow"><span aria-hidden="true">✦</span> 404 / NOT FOUND</p>
  <h1>这页没有档案</h1>
  <p class="page-sub">链接可能改名了，或者这条记录还没有公开。从下面任意入口重新开始。</p>
</section>
<div class="grid grid-2">${entries}</div>`;
  return renderPageWrap(ctx, {
    title: `页面未找到 · ${p.site.title}`,
    desc: '页面不存在，可从首页、知识库、项目档案或档案库继续浏览。',
    section: '404',
    content,
    noindex: true,
  });
}

export function accountPage(ctx) {
  const content = `
<section class="page-head account-head">
  <p class="eyebrow">ACCOUNT / 账号中心</p>
  <h1>个人中心<span class="dot">.</span></h1>
  <p class="page-sub">管理你的头像、昵称、简介与登录密码。</p>
</section>
<div class="account-layout">
  <section class="account-card account-profile-card">
    <div class="account-profile-head">
      <img class="account-avatar" id="account-avatar" src="${ctx.url('assets', 'avatar', 'default.svg')}" alt="账号头像" width="88" height="88">
      <div>
        <p class="eyebrow">SIGNED IN</p>
        <h2 id="account-name">加载中…</h2>
        <p class="account-email" id="account-email"></p>
        <p class="account-joined" id="account-joined"></p>
        <span class="account-role" id="account-role"></span>
      </div>
    </div>
    <form class="account-form" id="profile-form">
      <div class="account-field"><label for="account-name-input">昵称</label><input id="account-name-input" name="name" maxlength="32" autocomplete="nickname" required></div>
      <div class="account-field"><label for="account-bio">简介</label><textarea id="account-bio" name="bio" maxlength="160" rows="3" placeholder="介绍一下自己…"></textarea></div>
      <div class="account-actions"><button class="btn btn-primary" type="submit">保存资料</button><p class="account-msg" id="profile-msg" role="status" hidden></p></div>
    </form>
  </section>
  <section class="account-card account-security-card">
    <h2>账号安全</h2>
    <p class="account-hint">修改密码后当前设备会保持登录，其他设备需要重新登录。</p>
    <form class="account-form" id="password-form">
      <div class="account-field"><label>当前密码</label><input name="currentPassword" type="password" minlength="8" autocomplete="current-password" required></div>
      <div class="account-field"><label>新密码</label><input name="newPassword" type="password" minlength="8" autocomplete="new-password" required></div>
      <div class="account-actions"><button class="btn btn-primary" type="submit">修改密码</button><p class="account-msg" id="password-msg" role="status" hidden></p></div>
    </form>
    <button class="account-logout" type="button" id="account-logout">退出登录</button>
  </section>
</div>`;
  return renderPageWrap(ctx, {
    title: '个人中心 · ' + ctx.profile.site.title,
    desc: '管理账号资料、头像与密码。',
    section: 'account',
    bodyClass: 'page-account',
    content,
    noindex: true,
  });
}

export function authPage(ctx, mode = 'login') {
  const isReg = mode === 'register';
  const content = `
<section class="page-head"><h1>${isReg ? '注册账号' : '登录'}</h1><p class="page-sub">${isReg ? '注册后即可留言与使用后台；首个注册账号自动获得管理员权限。' : '使用邮箱与密码登录，管理员可进入后台管理。'}</p></section>
<div class="auth-panel">
  <form class="auth-form" id="auth-form" data-mode="${mode}">
    ${isReg ? '<label>昵称<input name="name" maxlength="40" autocomplete="nickname" placeholder="怎么称呼你"></label>' : ''}
    <label>邮箱<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
    <label>密码<input name="password" type="password" required minlength="8" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="至少 8 位"></label>
    <button class="btn btn-primary" type="submit">${isReg ? '注册' : '登录'}</button>
    <p class="auth-alt">${isReg ? `已有账号？<a href="${ctx.url('login.html')}">去登录</a>` : `还没有账号？<a href="${ctx.url('register.html')}">注册一个</a>`}</p>
    <p class="auth-error" id="auth-error" role="alert" hidden></p>
  </form>
</div>`;
  return renderPageWrap(ctx, {
    title: isReg ? '注册' : '登录',
    section: 'account',
    content,
    scripts: [`${ctx.url('assets', 'auth.js')}?v=${ctx.assetVersion ? ctx.assetVersion('src/client/auth.js') : '0'}`],
    bodyClass: 'page-auth',
    noindex: true,
    layers: false,
  });
}

export function adminPage(ctx) {
  const content = `
<section class="page-head"><h1>后台管理</h1><p class="page-sub">登录状态：<b id="admin-user">—</b> · <button type="button" class="linklike" id="admin-logout">退出登录</button></p></section>
<nav class="admin-tabs" aria-label="后台分区">
  <button type="button" class="admin-tab is-active" data-tab="overview">概览</button>
  <button type="button" class="admin-tab" data-tab="inbox">留言</button>
  <button type="button" class="admin-tab" data-tab="config">站点配置</button>
  <button type="button" class="admin-tab" data-tab="build">构建</button>
  <button type="button" class="admin-tab" data-tab="data">数据</button>
</nav>
<section class="admin-panel" data-panel="overview">
  <div class="admin-stats">
    <div><span>产物文件</span><b id="stat-files">—</b></div>
    <div><span>产物体积</span><b id="stat-size">—</b></div>
    <div><span>搜索索引</span><b id="stat-index">—</b></div>
    <div><span>留言</span><b id="stat-inbox">—</b></div>
    <div><span>账号</span><b id="stat-users">—</b></div>
    <div><span>最近构建</span><b id="stat-built">—</b></div>
    <div><span>服务运行</span><b id="stat-uptime">—</b></div>
    <div><span>构建状态</span><b id="stat-build">—</b></div>
  </div>
</section>
<section class="admin-panel" data-panel="inbox" hidden>
  <div class="admin-list" id="inbox-list"><p class="admin-empty">加载中…</p></div>
</section>
<section class="admin-panel" data-panel="config" hidden>
  <form class="admin-form" id="config-form">
    <label>站点标题<input name="site.title" maxlength="60"></label>
    <label>副标题<input name="site.tagline" maxlength="120"></label>
    <label>站点描述<textarea name="site.description" rows="3" maxlength="200"></textarea></label>
    <label>你的名字<input name="person.name" maxlength="40"></label>
    <label>一句话介绍<input name="person.role" maxlength="120"></label>
    <label>所在地<input name="person.location" maxlength="60"></label>
    <label>站点地址<input name="siteUrl" maxlength="200" placeholder="https://example.com"></label>
    <button class="btn btn-primary" type="submit">保存配置</button>
    <p class="auth-ok" id="config-msg" hidden></p>
  </form>
</section>
<section class="admin-panel" data-panel="build" hidden>
  <p class="admin-hint">触发一次完整构建，日志实时回显；构建状态：<b id="build-status">待命</b></p>
  <button class="btn btn-primary" type="button" id="build-run">重新构建</button>
  <pre class="admin-log" id="build-log"></pre>
</section>
<section class="admin-panel" data-panel="data" hidden>
  <p class="admin-hint">访问统计来自前端上报（<code>/api/visit</code>），只记录路径与次数，不记录访客身份。</p>
  <div class="admin-stats">
    <div><span>累计访问</span><b id="visit-total">—</b></div>
    <div><span>近 14 天</span><b id="visit-days">—</b></div>
  </div>
  <h2 class="admin-sub">热门页面</h2>
  <div class="admin-list" id="visit-top"><p class="admin-empty">加载中…</p></div>
  <h2 class="admin-sub">数据导出</h2>
  <p class="admin-hint">打包站点数据（配置、说说、留言、回应、访问与搜索统计），不含账号口令哈希与会话密钥。</p>
  <button class="btn btn-primary" type="button" id="export-run">导出 JSON</button>
  <p class="auth-ok" id="export-msg" hidden></p>
  <h2 class="admin-sub">外链巡检</h2>
  <p class="admin-hint">在仓库目录执行 <code>npm run check:external</code> 后刷新本页，可查看最近一次巡检结果。</p>
  <div class="admin-list" id="link-health"><p class="admin-empty">加载中…</p></div>
</section>`;
  return renderPageWrap(ctx, {
    title: '后台管理',
    section: 'account',
    content,
    scripts: [`${ctx.url('assets', 'admin.js')}?v=${ctx.assetVersion ? ctx.assetVersion('src/client/admin.js') : '0'}`],
    bodyClass: 'page-admin',
    noindex: true,
    layers: false,
  });
}

export function momentsPage(ctx) {
  const data = ctx.moments || {};
  const list = [...(data.moments || [])].sort((a, b) => b.id - a.id);
  const author = data.author || { name: 'TURBO SPARK', initials: 'TS' };
  const status = data.status || {};
  const todos = data.todos || [];
  const doneCount = todos.filter((t) => t.done).length;

  const adminUi = !ctx.staticMode;
  const cards = list.map((m) => {
    const images = (m.images || [])
      .map((src) => `<img src="${ctx.url(...String(src).split('/').filter(Boolean))}" alt="说说配图" loading="lazy" decoding="async">`)
      .join('');
    const tags = (m.tags || []).map((t) => `<span class="moment-tag">${escapeHtml(t)}</span>`).join('');
    return `<article class="moment-card" data-moment-id="${m.id}">
  <header class="moment-head">
    <div class="moment-author">
      <span class="moment-avatar" aria-hidden="true">${escapeHtml(author.initials || 'TS')}</span>
      <span class="moment-name">${escapeHtml(author.name)}</span>
    </div>
    <div class="moment-meta"><time datetime="${escapeHtml(m.date)}">${escapeHtml(m.date)}</time><span class="moment-id">#${m.id}</span></div>
  </header>
  <p class="moment-text">${escapeHtml(m.text)}</p>
  ${images ? `<div class="moment-images">${images}</div>` : ''}
  ${tags ? `<div class="moment-tags">${tags}</div>` : ''}
  <div class="moment-reactions" data-react-target="moment:${m.id}"></div>
  ${adminUi ? `<div class="moment-actions" data-moment-actions hidden>
    <button type="button" class="moment-act" data-moment-edit>编辑</button>
    <button type="button" class="moment-act moment-act-danger" data-moment-delete>删除</button>
  </div>` : ''}
</article>`;
  }).join('');

  const todoItems = todos.map((t, index) => `<li class="${t.done ? 'is-done' : ''}" data-todo-index="${index}">
    ${adminUi
      ? `<button class="todo-box" type="button" data-todo-toggle aria-label="${t.done ? '标记为未完成' : '标记为完成'}" aria-pressed="${t.done}" disabled></button>`
      : '<span class="todo-box" aria-hidden="true"></span>'}
    <span class="todo-text">${escapeHtml(t.text)}</span>
    ${adminUi ? '<button class="todo-del" type="button" data-todo-delete aria-label="删除待办" hidden>×</button>' : ''}
  </li>`).join('');

  const content = `
<section class="moments-hero">
  <p class="eyebrow">THIS IS MOMENT</p>
  <h1>MOMENT<span class="moments-hero-cn">说说</span></h1>
  <p class="moments-sub">一些碎碎念，随手记。</p>
</section>
${adminUi ? `<div class="moments-admin-bar" data-moments-admin hidden>
  <div><b>管理员模式</b><span>在页面上直接编辑，保存后自动重建</span></div>
  <span class="moments-admin-status" data-admin-status hidden></span>
  <button class="btn btn-primary" type="button" data-moment-new>写说说</button>
</div>` : ''}
<div class="moments-layout">
  <div class="moments-feed">${cards}</div>
  <aside class="moments-side">
    <section class="side-card status-card">
      <h3 class="side-card-title">我的状态</h3>
      <p class="status-online"><span class="status-dot${status.online ? ' is-on' : ''}"></span>${escapeHtml(status.label || '在线')}</p>
      <dl class="status-list">
        <div><dt>心情</dt><dd>${escapeHtml(status.mood || '—')}</dd></div>
        <div><dt>在做</dt><dd>${escapeHtml(status.doing || '—')}</dd></div>
      </dl>
    </section>
    <section class="side-card todo-card">
      <h3 class="side-card-title">待办 (${todos.length})</h3>
      <p class="todo-progress">已完成 ${doneCount} / ${todos.length}</p>
      <ul class="todo-list">${todoItems}</ul>
      ${adminUi ? `<form class="todo-add" data-todo-add hidden>
        <input type="text" name="todo" maxlength="200" placeholder="新增待办…" aria-label="新增待办">
        <button type="submit" class="btn btn-ghost">添加</button>
      </form>` : ''}
    </section>
    <section class="side-card about-card">
      <h3 class="side-card-title">关于这里</h3>
      <p>记录一些不想写成正式笔记的碎片：今天改了什么、学到什么、玩了什么。管理员登录后可直接在页面上编辑，保存后自动重建。</p>
    </section>
  </aside>
</div>
${adminUi ? `<div class="moment-editor" id="moment-editor" hidden>
  <div class="moment-editor-box" role="dialog" aria-modal="true" aria-labelledby="moment-editor-title">
    <header class="moment-editor-head">
      <h2 id="moment-editor-title">写说说</h2>
      <button type="button" class="moment-editor-close" data-editor-close aria-label="关闭">×</button>
    </header>
    <form class="moment-editor-form" id="moment-form">
      <label class="moment-field">内容<textarea name="text" rows="6" maxlength="1000" required placeholder="此刻想记录点什么…"></textarea></label>
      <div class="moment-editor-row">
        <label class="moment-field">日期<input type="text" name="date" maxlength="40" placeholder="2026/12/02 20:00:00"></label>
        <label class="moment-field">标签<input type="text" name="tags" maxlength="200" placeholder="建站, 生活"></label>
      </div>
      <label class="moment-field">配图路径<input type="text" name="images" maxlength="300" placeholder="assets/moments/xxx.png，多张用逗号分隔"></label>
      <p class="moment-editor-msg" data-editor-msg hidden></p>
      <footer class="moment-editor-actions">
        <button type="button" class="btn btn-ghost" data-editor-cancel>取消</button>
        <button type="submit" class="btn btn-primary" data-editor-save>发布</button>
      </footer>
    </form>
  </div>
</div>` : ''}`;

  return renderPageWrap(ctx, {
    title: '说说 · ' + ctx.profile.site.title,
    desc: '一些碎碎念，随手记。',
    section: 'moments',
    bodyClass: 'page-moments',
    content,
  });
}

/* ---------- HTML 站点地图 ---------- */
export function siteMapPage(ctx) {
  const url = ctx.url;
  const notes = ctx.orderedNotes || ctx.notes || [];
  const byTop = new Map();
  for (const n of notes) {
    const top = n.folder ? n.folder.split('/')[0] : '未分区';
    if (!byTop.has(top)) byTop.set(top, []);
    byTop.get(top).push(n);
  }
  const fixed = [
    ['站点', [
      [url(), '主页'],
      [url('about') + '.html', '关于'],
      [url('archive') + '.html', '档案库'],
      [url('updates') + '.html', '更新日志'],
      [url('sitemap') + '.html', '站点地图'],
      [url('tags') + '/', '标签云'],
    ]],
    ['内容', [
      [url('knowledge') + '/', '知识库'],
      [url('graph') + '/', '知识图谱'],
      [url('tutorials') + '/', '教程'],
      [url('projects') + '/', '项目档案'],
    ]],
    ['个人', [
      [url('games') + '/', '游戏库'],
      [url('esports') + '/', '电竞百科'],
      [url('esports', 'calendar') + '.html', '赛事日历'],
      [url('achievements') + '/', '游戏成就'],
      [url('acg') + '/', 'ACG'],
      [url('private') + '.html', '个人页'],
    ]],
    ['互动', [
      [url('links') + '/', '友链与参考'],
      [url('messages') + '/', '留言板'],
      [url('moments') + '/', '说说'],
    ]],
  ];
  const fixedHtml = fixed.map(([title, links]) => `
<section class="band">
  <h2 class="band-title">${escapeHtml(title)}</h2>
  <ul class="sitemap-list">${links.map(([href, label]) => `<li><a href="${href}">${escapeHtml(label)}</a></li>`).join('')}</ul>
</section>`).join('');

  const notesHtml = byTop.size
    ? [...byTop.entries()].map(([top, list]) => `
<section class="band">
  <h2 class="band-title">笔记 · ${escapeHtml(top)}<span class="sitemap-count">${list.length}</span></h2>
  <ul class="sitemap-list">${list.map((n) => `<li><a href="${noteUrl(ctx, n.id)}">${escapeHtml(n.title || n.base)}</a></li>`).join('')}</ul>
</section>`).join('')
    : '<section class="band"><h2 class="band-title">笔记</h2><p class="band-sub">当前为无笔记模式：配置知识库后重新构建，这里会列出全部笔记。</p></section>';

  const projects = ctx.projects || [];
  const projectsHtml = projects.length ? `
<section class="band">
  <h2 class="band-title">项目<span class="sitemap-count">${projects.length}</span></h2>
  <ul class="sitemap-list">${projects.map((p) => `<li><a href="${url('projects', p.slug)}.html">${escapeHtml(p.display || p.name)}</a></li>`).join('')}</ul>
</section>` : '';

  const games = ctx.games || [];
  const gamesHtml = games.length ? `
<section class="band">
  <h2 class="band-title">游戏<span class="sitemap-count">${games.length}</span></h2>
  <ul class="sitemap-list sitemap-list--dense">${games.map((g) => `<li><a href="${g.href}">${escapeHtml(g.name)}</a></li>`).join('')}</ul>
</section>` : '';

  const content = `
<section class="page-head">
  <p class="eyebrow">SITEMAP / 站点地图</p>
  <h1>站点地图</h1>
  <p class="page-sub">站内全部页面的扁平索引，方便快速跳转与检索引擎抓取。机器可读版本见 <a href="${url('sitemap.xml')}">sitemap.xml</a>。</p>
</section>
${fixedHtml}
${notesHtml}
${projectsHtml}
${gamesHtml}`;
  return renderPageWrap(ctx, {
    title: '站点地图 · ' + ctx.profile.site.title,
    desc: '站内全部页面索引。',
    section: 'sitemap',
    bodyClass: 'page-sitemap',
    content,
  });
}

/* ---------- 标签云 ---------- */
export function tagsPage(ctx) {
  const notes = ctx.orderedNotes || ctx.notes || [];
  const map = new Map();
  for (const n of notes) {
    for (const t of (n.tags || [])) {
      if (String(t).startsWith('图谱/')) continue;
      if (!map.has(t)) map.set(t, []);
      map.get(t).push(n);
    }
  }
  const tags = [...map.entries()].sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0]), 'zh'));
  const max = tags.length ? tags[0][1].length : 1;

  const cloud = tags.length ? `<div class="tag-cloud">${tags.map(([tag, list]) => {
    const weight = 1 + Math.round((list.length / max) * 4);
    return `<a class="tag-cloud-item" href="#tag-${encodeURIComponent(tag)}" style="--tag-weight:${weight}">${escapeHtml(tag)}<span>${list.length}</span></a>`;
  }).join('')}</div>` : '';

  const groups = tags.map(([tag, list]) => `
<section class="band tag-band" id="tag-${encodeURIComponent(tag)}">
  <h2 class="band-title">${escapeHtml(tag)}<span class="sitemap-count">${list.length}</span></h2>
  <ul class="sitemap-list">${list.map((n) => `<li><a href="${noteUrl(ctx, n.id)}">${escapeHtml(n.title || n.base)}</a><em>${escapeHtml(n.folder || '')}</em></li>`).join('')}</ul>
</section>`).join('');

  const content = `
<section class="page-head">
  <p class="eyebrow">TAGS / 标签</p>
  <h1>标签云</h1>
  <p class="page-sub">${tags.length ? `共 ${tags.length} 个标签、${notes.length} 篇笔记；字号越大代表笔记越多。` : '当前为无笔记模式：配置知识库后重新构建，这里会按标签汇总全部笔记。'}</p>
</section>
${cloud ? `<section class="band">${cloud}</section>` : ''}
${groups}`;
  return renderPageWrap(ctx, {
    title: '标签云 · ' + ctx.profile.site.title,
    desc: '按标签汇总的笔记索引。',
    section: 'tags',
    bodyClass: 'page-tags',
    content,
  });
}

/* ---------- 赛事日历 ---------- */
/** 从赛事周期文案里解析月份：支持「每年 10–11 月」「每年 5 月」「每年夏季」。 */
export function eventMonths(cycle) {
  const text = String(cycle || '');
  if (/全年/.test(text)) return [];
  if (/夏季/.test(text)) return [6, 7, 8];
  if (/冬季/.test(text)) return [12, 1];
  const range = text.match(/(\d{1,2})\s*[–\-~至]\s*(\d{1,2})\s*月/);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      const out = [];
      for (let m = a; m !== b; m = (m % 12) + 1) out.push(m);
      out.push(b);
      return out;
    }
  }
  const single = text.match(/(\d{1,2})\s*月/);
  if (single) {
    const m = Number(single[1]);
    if (m >= 1 && m <= 12) return [m];
  }
  return [];
}

export function calendarPage(ctx) {
  const e = ctx.esports || { titles: [], events: [] };
  const titleByKey = new Map((e.titles || []).map((t) => [t.key, t]));
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const buckets = new Map(months.map((m) => [m, []]));
  const undated = [];
  for (const ev of e.events || []) {
    const ms = eventMonths(ev.cycle);
    if (!ms.length) { undated.push(ev); continue; }
    for (const m of ms) buckets.get(m).push(ev);
  }
  const rows = months.map((m) => {
    const list = buckets.get(m);
    if (!list.length) return '';
    return `
<section class="band cal-band">
  <h2 class="band-title">${m} 月<span class="sitemap-count">${list.length}</span></h2>
  <div class="cal-grid">${list.map((ev) => {
    const t = titleByKey.get(ev.title);
    return `<article class="cal-card">
      <div class="cal-top"><span class="cal-tier">${escapeHtml(ev.tier || '-')}</span><span class="cal-title">${escapeHtml(t ? t.name : ev.title)}</span></div>
      <h3>${escapeHtml(ev.name)}</h3>
      <p class="cal-cycle">${escapeHtml(ev.cycle || '')}</p>
      <p class="cal-desc">${escapeHtml(ev.desc || '')}</p>
    </article>`;
  }).join('')}</div>
</section>`;
  }).join('');

  const undatedHtml = undated.length ? `
<section class="band">
  <h2 class="band-title">全年 / 未定期<span class="sitemap-count">${undated.length}</span></h2>
  <div class="cal-grid">${undated.map((ev) => {
    const t = titleByKey.get(ev.title);
    return `<article class="cal-card">
      <div class="cal-top"><span class="cal-tier">${escapeHtml(ev.tier || '-')}</span><span class="cal-title">${escapeHtml(t ? t.name : ev.title)}</span></div>
      <h3>${escapeHtml(ev.name)}</h3>
      <p class="cal-cycle">${escapeHtml(ev.cycle || '')}</p>
      <p class="cal-desc">${escapeHtml(ev.desc || '')}</p>
    </article>`;
  }).join('')}</div>
</section>` : '';

  const content = `
<section class="page-head">
  <p class="eyebrow">CALENDAR / 赛事日历</p>
  <h1>赛事日历</h1>
  <p class="page-sub">按月份排布的赛事周期一览。月份由「赛事周期」文案解析得到，<strong>为估算值，非官方赛程</strong>；可下载 <a href="${ctx.url('esports', 'calendar.ics')}">calendar.ics</a> 导入日历应用。</p>
</section>
${rows}
${undatedHtml}`;
  return renderPageWrap(ctx, {
    title: '赛事日历 · ' + ctx.profile.site.title,
    desc: '按月份排布的电竞赛事周期一览。',
    section: 'calendar',
    bodyClass: 'page-calendar',
    content,
  });
}

function renderPageWrap(ctx, opts) {
  return ctx.renderPage(opts);
}

export { MAINLINE, PROJECT_FOLDERS, isProjectFolder };
