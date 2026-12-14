/* 游戏库岛屿：搜索、类型/平台/状态筛选、排序与分页。 */
import { useEffect, useMemo, useState } from 'react';

const SORTS = [
  { key: 'hours', label: '时长' },
  { key: 'lastPlayed', label: '最近' },
  { key: 'rating', label: '评分' },
  { key: 'name', label: '名称' },
];

const PAGE_SIZE = 72;

const statusKey = (s) => ({
  '已通关': 'clear',
  '在玩': 'playing',
  '偶尔玩': 'casual',
  '想玩': 'wish',
  '主力': 'main',
  '常玩': 'frequent',
  '浅玩': 'light',
  '未启动': 'idle',
}[s] || 'other');

const playLabel = (g) => {
  if (g.minutes && g.minutes < 60) return `${g.minutes} 分钟`;
  if (g.hours) return `${g.hours.toLocaleString('en')} 小时`;
  return '未启动';
};

function Chips({ label, items, value, onChange }) {
  return (
    <div className="filter-group">
      <span className="filter-label">{label}</span>
      <div className="filter-chips">
        {['全部', ...items].map((item) => (
          <button
            key={item}
            type="button"
            className={`filter-chip${value === item ? ' is-active' : ''}`}
            onClick={() => onChange(item)}
            aria-pressed={value === item}
          >{item}</button>
        ))}
      </div>
    </div>
  );
}

function Cover({ game }) {
  const [state, setState] = useState(game.cover ? 'loading' : 'none');
  return (
    <div className={`game-cover${state === 'loaded' ? ' has-image' : ''}`}>
      {state === 'none' ? null : (
        <img
          className="game-cover-img"
          src={game.cover}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setState('loaded')}
          onError={() => setState('none')}
        />
      )}
      <span className="game-cover-glow" aria-hidden="true" />
      <span className="game-cover-short">{game.short}</span>
      {game.year ? <span className="game-cover-year">{game.year}</span> : null}
      {game.featured ? <span className="game-cover-featured">精选</span> : null}
      <span className={`game-status game-status--${statusKey(game.status)}`}>{game.status}</span>
    </div>
  );
}

export default function GameLibrary({ games, genres, platforms, statuses, meta }) {
  const [q, setQ] = useState('');
  const [genre, setGenre] = useState('全部');
  const [platform, setPlatform] = useState('全部');
  const [status, setStatus] = useState('全部');
  const [sort, setSort] = useState('hours');
  const [desc, setDesc] = useState(true);
  const [view, setView] = useState('grid');
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => { setLimit(PAGE_SIZE); }, [q, genre, platform, status, sort, desc]);

  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = games.filter((g) => {
      if (query) {
        const hay = [g.name, g.en, g.short, g.developer, g.status, ...g.genres, ...g.platforms].join(' ').toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (genre !== '全部' && !g.genres.includes(genre)) return false;
      if (platform !== '全部' && !g.platforms.includes(platform)) return false;
      if (status !== '全部' && g.status !== status) return false;
      return true;
    });
    return list.sort((a, b) => {
      let r = 0;
      if (sort === 'name') r = a.name.localeCompare(b.name, 'zh');
      else if (sort === 'lastPlayed') r = String(a.lastPlayed || '').localeCompare(String(b.lastPlayed || ''));
      else if (sort === 'rating') r = (a.rating ?? -1) - (b.rating ?? -1);
      else r = (a.hours || 0) - (b.hours || 0);
      return desc ? -r : r;
    });
  }, [games, q, genre, platform, status, sort, desc]);

  const visible = shown.slice(0, limit);
  const totalHours = shown.reduce((n, g) => n + (g.hours || 0), 0);
  const played = shown.filter((g) => g.hours > 0).length;
  const resetAll = () => { setQ(''); setGenre('全部'); setPlatform('全部'); setStatus('全部'); };

  return (
    <div className="game-library">
      <div className="game-toolbar">
        <label className="game-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`搜索 ${games.length} 款游戏：名称、类型、状态…`}
            aria-label="搜索游戏库"
            autoComplete="off"
            spellCheck="false"
          />
          {q ? <button type="button" className="game-clear" onClick={() => setQ('')} aria-label="清空搜索">×</button> : null}
        </label>
        <div className="game-view-switch" role="group" aria-label="切换视图">
          <button type="button" className={view === 'grid' ? 'is-active' : ''} aria-pressed={view === 'grid'} onClick={() => setView('grid')} aria-label="网格视图">▦</button>
          <button type="button" className={view === 'list' ? 'is-active' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')} aria-label="列表视图">☰</button>
        </div>
      </div>

      <div className="game-filters">
        <Chips label="类型" items={genres} value={genre} onChange={setGenre} />
        <Chips label="状态" items={statuses} value={status} onChange={setStatus} />
        <Chips label="平台" items={platforms} value={platform} onChange={setPlatform} />
      </div>

      <div className="game-summary">
        <span>命中 <b>{shown.length}</b> / {games.length} 款</span>
        <span>累计 <b>{totalHours.toLocaleString('en', { maximumFractionDigits: 1 })}</b> 小时</span>
        <span>玩过 <b>{played}</b> 款</span>
        {meta && meta.updated ? <span className="game-summary-note">Steam 同步 {meta.updated}</span> : null}
        <div className="game-sorts">
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              className={`game-sort${sort === s.key ? ' is-active' : ''}`}
              aria-pressed={sort === s.key}
              onClick={() => { if (sort === s.key) setDesc(!desc); else { setSort(s.key); setDesc(true); } }}
            >{s.label}{sort === s.key ? (desc ? ' ↓' : ' ↑') : ''}</button>
          ))}
        </div>
      </div>

      {shown.length ? (
        <>
          <div className={`game-grid game-grid--${view}`}>
            {visible.map((g) => (
              <a
                key={g.slug}
                className="game-card"
                href={g.href}
                style={{ '--game-accent': g.accent }}
              >
                <Cover game={g} />
                <div className="game-info">
                  <div className="game-title-row">
                    <h3>{g.name}</h3>
                    {typeof g.rating === 'number'
                      ? <span className="game-rating">{g.rating.toFixed(1)}</span>
                      : g.achievements && g.achievements.total
                        ? <span className="game-ach">{g.achievements.earned}/{g.achievements.total}</span>
                        : null}
                  </div>
                  <p className="game-en">{g.en !== g.name ? g.en : (g.developer && g.developer !== 'Steam' ? g.developer : (g.size || ''))}</p>
                  <div className="game-tags">
                    {g.genres.filter((x) => x !== '未分类').slice(0, 3).map((x) => <span key={x}>{x}</span>)}
                  </div>
                  <div className="game-foot">
                    <span>{playLabel(g)}</span>
                    <span>{g.lastPlayed || '—'}</span>
                  </div>
                </div>
              </a>
            ))}
          </div>
          {shown.length > visible.length ? (
            <div className="game-more">
              <button type="button" onClick={() => setLimit(limit + PAGE_SIZE * 2)}>
                加载更多（还有 {shown.length - visible.length} 款）
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="game-empty">
          <span aria-hidden="true">◌</span>
          <p>没有匹配的游戏，换个筛选条件试试。</p>
          <button type="button" onClick={resetAll}>重置筛选</button>
        </div>
      )}
    </div>
  );
}
