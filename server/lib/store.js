/* 轻量 JSON 存储（表情回应 / 访问统计 / 搜索热度 / 书签 / 巡检报告），格式见文件头注释。 */
import fs from 'node:fs';
import path from 'node:path';

/**
 * 轻量 JSON 存储：表情回应、访问统计、搜索热度、书签。
 * 全部落在 data/ 下的小文件里（均已 gitignore 或为纯计数数据），不引入数据库。
 *
 * 文件格式：
 *   reactions.json     { "<target>": { "👍": 3, "❤️": 1 } }   target 形如 moment:12 / msg:ab34cd
 *   visits.json        { total, byPath: { "/games/": 12 }, byDay: { "2026-12-14": 40 } }
 *   search-stats.json  { queries: { "关键词": 5 } }
 *   bookmarks.json     { "<userId>": [{ url, title, at }] }
 *   link-health.json   由 scripts/check-external-links.js 写入，本模块只读
 */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DATA = path.join(ROOT, 'data');

function fileOf(name) {
  return path.join(DATA, name);
}

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(fileOf(name), 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(name, data) {
  fs.mkdirSync(DATA, { recursive: true });
  const abs = fileOf(name);
  const tmp = `${abs}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  fs.renameSync(tmp, abs);
}

/* ---------- 表情回应 ---------- */
// 只允许白名单表情，避免客户端塞任意字符串把计数文件写乱。
const REACTIONS = 'reactions.json';
const EMOJIS = ['👍', '❤️', '🎉', '🤔'];

export function reactionCounts(target) {
  const all = readJson(REACTIONS, {});
  return { emojis: EMOJIS, counts: all[target] || {} };
}

export function addReaction(target, emoji) {
  if (!EMOJIS.includes(emoji)) throw Object.assign(new Error('不支持的表情'), { status: 400 });
  const all = readJson(REACTIONS, {});
  const bucket = all[target] || {};
  bucket[emoji] = Math.min((bucket[emoji] || 0) + 1, 99999);
  all[target] = bucket;
  // 防止被刷成无限增长：目标数超过上限时丢弃最早的键。
  const keys = Object.keys(all);
  if (keys.length > 5000) delete all[keys[0]];
  writeJson(REACTIONS, all);
  return { emojis: EMOJIS, counts: bucket };
}

/* ---------- 访问统计 ---------- */
// 只记路径与次数，不记 IP / UA，避免把统计做成隐私风险。
const VISITS = 'visits.json';

export function recordVisit(pathname) {
  const clean = String(pathname || '/').slice(0, 200);
  const stats = readJson(VISITS, { total: 0, byPath: {}, byDay: {} });
  stats.total = (stats.total || 0) + 1;
  stats.byPath[clean] = (stats.byPath[clean] || 0) + 1;
  const day = new Date().toISOString().slice(0, 10);
  stats.byDay[day] = (stats.byDay[day] || 0) + 1;
  // 只保留最近 60 天与前 500 个路径，避免文件无限膨胀。
  const days = Object.keys(stats.byDay).sort();
  while (days.length > 60) delete stats.byDay[days.shift()];
  const paths = Object.keys(stats.byPath);
  if (paths.length > 500) {
    const sorted = paths.sort((a, b) => stats.byPath[a] - stats.byPath[b]);
    for (const p of sorted.slice(0, paths.length - 500)) delete stats.byPath[p];
  }
  writeJson(VISITS, stats);
  return stats.total;
}

export function visitStats(limit = 15) {
  const stats = readJson(VISITS, { total: 0, byPath: {}, byDay: {} });
  const top = Object.entries(stats.byPath || {}).sort((a, b) => b[1] - a[1]).slice(0, limit)
    .map(([p, n]) => ({ path: p, count: n }));
  const days = Object.entries(stats.byDay || {}).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 14)
    .map(([day, n]) => ({ day, count: n }));
  return { total: stats.total || 0, top, days };
}

/* ---------- 搜索热度 ---------- */
// 低于 2 个字符的查询多半是误触，不入统计；上限 32 字符防止超长串撑大文件。
const SEARCHES = 'search-stats.json';

export function recordSearch(query) {
  const q = String(query || '').trim().toLowerCase().slice(0, 32);
  if (q.length < 2) return;
  const stats = readJson(SEARCHES, { queries: {} });
  stats.queries[q] = (stats.queries[q] || 0) + 1;
  const keys = Object.keys(stats.queries);
  if (keys.length > 1000) {
    const sorted = keys.sort((a, b) => stats.queries[a] - stats.queries[b]);
    for (const k of sorted.slice(0, keys.length - 1000)) delete stats.queries[k];
  }
  writeJson(SEARCHES, stats);
}

export function popularSearches(limit = 8) {
  const stats = readJson(SEARCHES, { queries: {} });
  return Object.entries(stats.queries || {}).sort((a, b) => b[1] - a[1]).slice(0, limit)
    .map(([q, count]) => ({ q, count }));
}

/* ---------- 书签（按用户） ---------- */
// 只接受站内绝对路径，拒绝 //evil.com 这类协议相对地址，避免存成开放跳转。
const BOOKMARKS = 'bookmarks.json';
const MAX_BOOKMARKS = 200;

function cleanItem(item) {
  const url = String(item?.url || '').trim().slice(0, 300);
  if (!url || !url.startsWith('/') || url.startsWith('//')) return null;
  return {
    url,
    title: String(item?.title || '').trim().slice(0, 120) || url,
    at: new Date().toISOString(),
  };
}

export function getBookmarks(userId) {
  const all = readJson(BOOKMARKS, {});
  return Array.isArray(all[userId]) ? all[userId] : [];
}

export function toggleBookmark(userId, item) {
  const clean = cleanItem(item);
  if (!clean) throw Object.assign(new Error('书签地址必须是站内路径'), { status: 400 });
  const all = readJson(BOOKMARKS, {});
  const list = Array.isArray(all[userId]) ? all[userId] : [];
  const at = list.findIndex((b) => b.url === clean.url);
  let added = true;
  if (at >= 0) { list.splice(at, 1); added = false; }
  else { list.unshift(clean); if (list.length > MAX_BOOKMARKS) list.length = MAX_BOOKMARKS; }
  all[userId] = list;
  writeJson(BOOKMARKS, all);
  return { added, bookmarks: list };
}

/* ---------- 外链巡检报告 ---------- */
export function linkHealth() {
  return readJson('link-health.json', null);
}
