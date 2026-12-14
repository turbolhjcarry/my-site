/**
 * 游戏库合并：手写精选（data/games.json）+ Steam 全库快照（data/steam-library.json）。
 * 匹配顺序：精确名 → 压缩名（去空格与符号）→ 前缀（仅唯一候选时）；
 * 命中后时长/成就/封面取 Steam 真实数据，评分与评测保留精选条目。
 */
import crypto from 'node:crypto';

/**
 * 游戏库合并：手写精选（data/games.json）+ Steam 全库快照（data/steam-library.json）。
 * 精选条目按名称匹配到 Steam 后，保留评分/评测/状态，时长与最近游玩取 Steam 真实数据。
 */

const PALETTE = ['#2f7fe0', '#c6a15b', '#d99b34', '#ff4655', '#4fd1a5', '#7fd4ff', '#b08b52', '#c0483a', '#7f9fc4', '#4f9e6b', '#b23b30', '#e08a5c'];

export function normName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[《》「」【】[\]()（）:：'’"“”,，.。!！?？_\-—–·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const compact = (value) => normName(value).replace(/\s+/g, '');

const GENRE_ALIAS = { '角色扮演': 'RPG', '动作角色扮演': '动作RPG', '平台': '平台跳跃' };
const normGenres = (list) => [...new Set((list || []).map((x) => GENRE_ALIAS[x] || x))];

function hashOf(value) {
  return crypto.createHash('sha1').update(String(value)).digest('hex');
}

function autoShort(name) {
  const latin = String(name).replace(/[^A-Za-z0-9 &':-]/g, ' ').trim();
  if (latin && /[A-Za-z]/.test(latin)) {
    const words = latin.split(/\s+/).filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 5).toUpperCase();
    return words.slice(0, 4).map((w) => w[0]).join('').toUpperCase();
  }
  return String(name).replace(/[《》「」·:：\s]/g, '').slice(0, 4) || 'GAME';
}

function playDepth(hours) {
  if (hours >= 200) return '主力';
  if (hours >= 50) return '常玩';
  if (hours > 0) return '浅玩';
  return '未启动';
}

function accentOf(name, given) {
  if (given) return given;
  const h = parseInt(hashOf(normName(name)).slice(0, 8), 16);
  return PALETTE[h % PALETTE.length];
}

export function buildGameLibrary(curatedGames = [], steamGames = []) {
  const steam = steamGames.map((g) => {
    const id = g.appid || null;
    const cover = g.cover || (id ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg` : '');
    const coverPortrait = id ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg` : '';
    const slug = id ? `steam-${id}` : `steam-${hashOf(normName(g.name)).slice(0, 10)}`;
    const hours = Number(g.hours) || 0;
    const minutes = Number(g.minutes) || 0;
    const playLabel = minutes && minutes < 60 ? `${minutes} 分钟` : `${hours.toLocaleString('en')} 小时`;
    return {
      slug,
      name: g.name,
      en: g.name,
      short: g.short || autoShort(g.name),
      genres: Array.isArray(g.genres) && g.genres.length ? g.genres : ['未分类'],
      platforms: ['PC'],
      year: '',
      developer: 'Steam',
      status: playDepth(hours),
      rating: null,
      hours,
      minutes,
      lastPlayed: g.lastPlayed || '',
      achievements: g.achievements || null,
      size: g.size || '',
      accent: accentOf(g.name, g.accent),
      cover,
      coverPortrait,
      appid: id,
      link: id ? `https://store.steampowered.com/app/${id}` : '',
      steamLink: id ? `https://store.steampowered.com/app/${id}` : '',
      desc: hours
        ? `Steam 库内累计 ${playLabel}${g.lastPlayed ? `，最近一次启动 ${g.lastPlayed}` : ''}。`
        : '已入库，尚未启动。',
      review: '',
      featured: false,
      source: 'steam',
    };
  });

  const byName = new Map();
  const byCompact = new Map();
  for (const game of steam) {
    byName.set(normName(game.name), game);
    byCompact.set(compact(game.name), game);
  }

  const matched = new Set();
  const curatedMerged = curatedGames.map((raw) => {
    const keys = [raw.name, raw.en].filter(Boolean);
    let hit = null;
    for (const key of keys) {
      hit = byName.get(normName(key)) || byCompact.get(compact(key)) || null;
      if (hit) break;
      const ck = compact(key);
      if (ck.length >= 6) {
        // 仅当前缀匹配唯一时合并，避免「本体/资料片/续作」多个候选时错配。
        const candidates = [...byCompact].filter(([name]) => name.startsWith(ck));
        if (candidates.length === 1) hit = candidates[0][1];
      }
      if (hit) break;
    }
    const base = {
      ...raw,
      genres: Array.isArray(raw.genres) ? raw.genres : ['未分类'],
      platforms: Array.isArray(raw.platforms) && raw.platforms.length ? raw.platforms : ['PC'],
      accent: accentOf(raw.name, raw.accent),
      achievements: raw.achievements || null,
      minutes: raw.minutes || 0,
      lastPlayed: raw.lastPlayed || '',
      size: raw.size || '',
      steamLink: '',
      cover: raw.cover || '',
      coverPortrait: raw.coverPortrait || '',
      featured: true,
      source: 'curated',
      rating: typeof raw.rating === 'number' ? raw.rating : null,
    };
    if (!hit) return base;
    matched.add(hit.slug);
    return {
      ...base,
      hours: hit.hours,
      minutes: hit.minutes || base.minutes,
      lastPlayed: hit.lastPlayed,
      achievements: hit.achievements || base.achievements,
      size: hit.size || base.size,
      cover: base.cover || hit.cover,
      coverPortrait: base.coverPortrait || hit.coverPortrait,
      appid: hit.appid,
      steamLink: hit.steamLink,
      desc: base.desc || hit.desc,
      en: base.en || hit.en,
      short: base.short || hit.short,
    };
  });

  const rest = steam.filter((g) => !matched.has(g.slug));
  const games = [...curatedMerged, ...rest];
  for (const g of games) g.genres = normGenres(g.genres);

  const totalHours = Math.round(steamGames.reduce((n, g) => n + (Number(g.hours) || 0), 0) * 10) / 10;
  const played = steamGames.filter((g) => Number(g.hours) > 0).length;
  const idle = steamGames.length - played;
  const perfect = steamGames.filter((g) => g.achievements && g.achievements.total > 0 && g.achievements.earned === g.achievements.total).length;

  return {
    games,
    meta: {
      total: games.length,
      steamTotal: steamGames.length,
      curatedTotal: curatedGames.length,
      matched: matched.size,
      totalHours,
      played,
      idle,
      perfect,
    },
  };
}
